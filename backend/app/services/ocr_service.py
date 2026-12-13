import os
import re
import json
import base64
import logging
from typing import Dict, Any, Tuple

logger = logging.getLogger(__name__)

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY")


class NoHandwritingDetectedError(Exception):
    """Raised when the model determines the uploaded page has no analysable handwritten content."""
    pass


class OcrFallbackUnavailable(Exception):
    """Raised when even the local Tesseract fallback can't produce text (binary
    missing on this host, or extraction itself failed) — nothing more we can do."""


class OcrFallbackTriggered(Exception):
    """Not a real error — signals to the API layer that the AI call failed but
    a raw-text local OCR fallback succeeded. Carries the extracted text so the
    endpoint can return it instead of a hard failure."""
    def __init__(self, raw_text: str):
        self.raw_text = raw_text
        super().__init__("AI analysis unavailable; local OCR fallback text extracted instead.")


def extract_text_with_tesseract(file_bytes: bytes, filename: str = "", content_type: str = "") -> str:
    """
    Local, zero-API-dependency OCR fallback for when the AI vision API is
    down/unconfigured/erroring — genuinely resilient to an Anthropic outage,
    unlike retrying against the same provider. Handles both images (PIL +
    pytesseract) and PDFs (rendered page-by-page via PyMuPDF, then OCR'd).
    Raises OcrFallbackUnavailable if the tesseract binary isn't installed on
    this host or extraction otherwise fails/finds no text.
    """
    try:
        import pytesseract
        from PIL import Image
        from io import BytesIO

        is_pdf = content_type == "application/pdf" or (filename or "").lower().endswith(".pdf")
        if is_pdf:
            import fitz  # PyMuPDF
            texts = []
            with fitz.open(stream=file_bytes, filetype="pdf") as doc:
                for page in doc:
                    pix = page.get_pixmap(dpi=200)
                    img = Image.open(BytesIO(pix.tobytes("png")))
                    texts.append(pytesseract.image_to_string(img))
            text = "\n\n".join(t.strip() for t in texts if t.strip())
        else:
            with Image.open(BytesIO(file_bytes)) as img:
                text = pytesseract.image_to_string(img)

        text = text.strip()
        if not text:
            raise OcrFallbackUnavailable("No text could be extracted from this file.")
        return text
    except OcrFallbackUnavailable:
        raise
    except Exception as e:
        logger.warning(f"Tesseract OCR fallback unavailable: {e}")
        raise OcrFallbackUnavailable(str(e)) from e


def _fall_back_to_ocr_or_reraise(image_bytes: bytes, filename: str, content_type: str, original_exc: Exception):
    """
    Call this from an `except` block on an AI-call failure. Tries the local
    OCR fallback; if that also fails, re-raises original_exc unchanged so
    existing error handling/messages are untouched when there's truly nothing
    else to offer. Always raises — never returns normally.
    """
    from app.services.ai_quota_service import note_ai_fallback
    note_ai_fallback()   # the vision API failed: this use is given back
    try:
        raw_text = extract_text_with_tesseract(image_bytes, filename, content_type)
    except OcrFallbackUnavailable:
        raise original_exc
    raise OcrFallbackTriggered(raw_text)

_GRADE_MAP = {
    # Cambridge / IGCSE letter grades
    "a+": "A*", "a*": "A*",
    "a":  "A",  "a-": "B",
    "b+": "B",  "b":  "B",  "b-": "C",
    "c+": "C",  "c":  "C",  "c-": "D",
    "d+": "D",  "d":  "D",
    "e":  "E",  "f":  "E",  "g": "E", "u": "E",
    # GCSE numeric grades 9–1
    "9": "A*", "8": "A*", "7": "A", "6": "B",
    "5": "C",  "4": "C",  "3": "D", "2": "E", "1": "E",
}

def _normalise_grade(raw: str) -> str:
    """Map any local/LLM grade string to a Cambridge A*–E letter."""
    s = str(raw).strip()
    mapped = _GRADE_MAP.get(s.lower())
    if mapped:
        return mapped
    # Numeric GPA on Bangladesh / South Asian 5.0 scale
    try:
        val = float(s)
        if 0.0 <= val <= 5.0:
            if val >= 5.0:   return "A*"
            if val >= 4.0:   return "A"
            if val >= 3.5:   return "B"
            if val >= 3.0:   return "C"
            if val >= 2.0:   return "D"
            return "E"
    except ValueError:
        pass
    return s
_client = None

def _get_client():
    global _client
    if _client is not None:
        return _client
    if not ANTHROPIC_API_KEY:
        return None
    try:
        import anthropic
        _client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)
        return _client
    except ImportError:
        logger.warning("anthropic package not available.")
        return None


def _file_to_content_block(file_bytes: bytes, filename: str, content_type: str = "") -> Dict[str, Any]:
    """
    Builds the Claude Messages API content block for an uploaded page — a
    "document" block for PDFs (Claude reads PDF pages natively, no rasterizing
    needed), otherwise an "image" block.
    """
    is_pdf = content_type == "application/pdf" or (filename or "").lower().endswith(".pdf")
    b64 = base64.standard_b64encode(file_bytes).decode("utf-8")
    if is_pdf:
        return {
            "type": "document",
            "source": {"type": "base64", "media_type": "application/pdf", "data": b64},
        }
    ext = (filename or "").rsplit(".", 1)[-1].lower()
    media_map = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png",
                 "gif": "image/gif", "webp": "image/webp"}
    media_type = media_map.get(ext, "image/jpeg")
    return {
        "type": "image",
        "source": {"type": "base64", "media_type": media_type, "data": b64},
    }


# Below this standard-deviation of grayscale pixel values, an image is treated as
# blank (empty page, lens cap, solid-colour photo) — chosen conservatively so real
# content (even faint pencil handwriting) isn't mistaken for blank. Only applies to
# actual images; PDFs are never rasterized here and always go straight to Claude.
_BLANK_IMAGE_STDDEV_THRESHOLD = 10.0


def _is_blank_image(file_bytes: bytes, filename: str = "", content_type: str = "") -> bool:
    """
    Free, deterministic pre-check for an obviously blank/empty image, run before
    spending an API call on it. Returns False (never blocks) for PDFs, corrupt
    images, or anything ImageStat can't process — the AI-side handwriting check
    is the fallback for every case this doesn't confidently catch.
    """
    is_pdf = content_type == "application/pdf" or (filename or "").lower().endswith(".pdf")
    if is_pdf:
        return False
    try:
        from io import BytesIO
        from PIL import Image, ImageStat
        with Image.open(BytesIO(file_bytes)) as img:
            grey = img.convert("L")
            stat = ImageStat.Stat(grey)
            if stat.stddev[0] >= _BLANK_IMAGE_STDDEV_THRESHOLD:
                return False
            # Low contrast overall, but a few lines of small text are still well darker than the page: not blank.
            # (Measured against the page's own brightness, so a dark lens-cap photo still counts as blank.)
            hist = grey.histogram()
            cut = max(0, int(stat.mean[0]) - 60)
            dark = sum(hist[:cut]) / max(1, sum(hist))
            return dark < 0.0003
    except Exception as e:
        logger.warning(f"Blank-image pre-check could not process {filename}: {e}")
        return False


_TRANSCRIPT_SYSTEM = (
    "You are an expert academic transcript and result-slip parser with deep familiarity with South Asian, "
    "British, and international school assessment systems. You excel at reading low-quality scans, "
    "handwritten grades, rotated text, and multi-column tables. "
    "Your only job is to extract every academic subject and its final grade and return a JSON object. "
    "Never omit a subject visible in the image. Never invent subjects not in the image. "
    "When a grade is partially legible, make your best inference rather than skipping the subject."
)

_TRANSCRIPT_PROMPT = """\
Extract ALL academic subjects and their FINAL grades from this transcript, report card, or result slip.

## DOCUMENT TYPES YOU MAY SEE
- Bangladesh JSC / SSC / HSC result sheet: Bangla subject names, GPA on 5.0 scale or letter grades A+/A/A-/B/C/D/F
- Bangladesh school report card: term marks (1st/2nd/Annual) — use the Annual/Final column
- Cambridge O Level / IGCSE result slip: subject codes + names, grades A*–G or U
- Cambridge A Level result slip: subject names, grades A*–E or U
- GCSE (UK): percentage marks or numeric grades 9–1
- Indian CBSE / ICSE: subjects + marks out of 100 or percentages
- Pakistani Matric / FSc / O Level: subjects + marks or letter grades
- Sri Lankan O Level / A Level: subject names + grades
- General school report card: any combination of above

## STEP 1 — IDENTIFY THE GRADE COLUMN
Before extracting, scan the column headers. The correct column to use (in priority order):
  Annual Total > Final Exam > Cumulative > Grand Total > Year End > Overall
  If only one grade column exists, use it.
  NEVER use: Term 1 only, Term 2 only, CA/Continuous Assessment only (unless it is the only column).

## STEP 2 — EXTRACT EVERY SUBJECT ROW
Extract ALL academic subject rows. Include every subject even if the grade looks low or unusual.

## STEP 3 — TRANSLATE BANGLA SUBJECT NAMES TO ENGLISH
  বাংলা / বাংলা ১ম / বাংলা ২য় → Bangla
  ইংরেজি / ইংরেজি ১ম / ইংরেজি ২য় → English Language
  গণিত → Mathematics
  উচ্চতর গণিত → Additional Mathematics
  পদার্থবিজ্ঞান / পদার্থ → Physics
  রসায়ন → Chemistry
  জীববিজ্ঞান / জীব বিজ্ঞান → Biology
  বিজ্ঞান / সাধারণ বিজ্ঞান → Science
  তথ্য ও যোগাযোগ প্রযুক্তি / আইসিটি / ICT → ICT
  অর্থনীতি → Economics
  হিসাববিজ্ঞান / হিসাব বিজ্ঞান → Accounting
  ব্যবসায় উদ্যোগ / ব্যবসায় শিক্ষা → Business Studies
  পৌরনীতি ও নাগরিকতা → Civics
  বাংলাদেশ ও বিশ্বপরিচয় → Bangladesh & Global Studies
  সমাজ বিজ্ঞান / সামাজিক বিজ্ঞান → Social Science
  ইতিহাস → History
  ভূগোল / ভূগোল ও পরিবেশ → Geography
  ধর্ম / ইসলাম শিক্ষা / ইসলাম ও নৈতিক শিক্ষা → Religious Studies
  কৃষি শিক্ষা → Agriculture
  গার্হস্থ্য বিজ্ঞান → Home Science
  শারীরিক শিক্ষা → Physical Education
  চারু ও কারুকলা → Fine Arts
  আরবি → Arabic

## STEP 4 — HANDLE MULTI-PAPER SUBJECTS
If a subject appears as multiple papers or sittings (e.g. Bangla 1st Paper + Bangla 2nd Paper,
English Language 1123/12 + 1123/22), combine them and report the subject ONCE using the combined
or average grade. For Cambridge subjects, use the subject name without the paper code.

## STEP 5 — SKIP NON-ACADEMIC ROWS
SKIP: student name, class, section, roll number, registration number, attendance, date,
remarks/comments, total/average/aggregate rows, religious practice (Salat, Namaz, Prayer),
co-curricular / extracurricular activities, conduct/behaviour grades, physical education
(unless it is a graded academic subject in that board's syllabus).

## STEP 6 — CONVERT ALL GRADES TO CAMBRIDGE A*–E SCALE
  Letter grades:    A+ or A* → A*  |  A → A  |  A- → B  |  B+ → B  |  B → B  |  B- → C
                    C+ → C  |  C → C  |  C- → D  |  D → D  |  F / U / G → E
  GPA (5.0 scale):  5.00 → A*  |  4.00–4.99 → A  |  3.50–3.99 → B  |  3.00–3.49 → C
                    2.00–2.99 → D  |  < 2.00 → E
  Percentage / marks out of 100:
                    90–100 → A*  |  80–89 → A  |  70–79 → B  |  60–69 → C  |  50–59 → D  |  < 50 → E
  GCSE numeric:     9 → A*  |  8 → A*  |  7 → A  |  6 → B  |  5 → C  |  4 → C  |  3 → D  |  1–2 → E
  Cambridge O/A Level grades A*–E: keep as-is (already on the target scale)
  Cambridge U (ungraded): → E

## OUTPUT FORMAT
Return ONLY a valid JSON object — no markdown fences, no explanation — where each key is the
English subject name and each value is the converted Cambridge grade letter (A*, A, B, C, D, or E).
Example: {"Mathematics": "A*", "English Language": "B", "Physics": "A", "Chemistry": "A*", "Biology": "B"}
"""


# Bangladesh result sheets (JSC/JDC, SSC, HSC) keep their own letter grades, so the SSC and HSC Advisor tables
# can be filled as printed. Replaces the prompt's Cambridge conversion and output steps.
_BD_GRADE_STEPS = """## STEP 6 — KEEP BANGLADESH LETTER GRADES
  Report each subject's letter grade exactly on the Bangladesh scale: A+, A, A-, B, C, D or F.
  Grade points (5.0 scale): 5.00 → A+ | 4.00–4.99 → A | 3.50–3.99 → A- | 3.00–3.49 → B
                            2.00–2.99 → C | 1.00–1.99 → D | below 1.00 → F
  Marks out of 100:         80+ → A+ | 70–79 → A | 60–69 → A- | 50–59 → B | 40–49 → C | 33–39 → D | <33 → F

## OUTPUT FORMAT
Return ONLY a valid JSON object — no markdown fences, no explanation — where each key is the
English subject name and each value is the Bangladesh letter grade (A+, A, A-, B, C, D or F).
Example: {"Bangla": "A+", "English": "A", "Mathematics": "A+", "Physics": "A-"}
"""
_BD_GRADES = ("A+", "A", "A-", "B", "C", "D", "F")


def _bd_grade(raw) -> str:
    """Map a grade string to a Bangladesh letter (A+ … F), or '' when it isn't one."""
    s = str(raw).strip().upper().replace(" ", "")
    if s in _BD_GRADES:
        return s
    if s in ("A*", "5", "5.0", "5.00"):
        return "A+"
    try:
        v = float(s)
    except ValueError:
        return ""
    if 0 <= v <= 5:
        return "A+" if v >= 5 else "A" if v >= 4 else "A-" if v >= 3.5 else "B" if v >= 3 else "C" if v >= 2 else "D" if v >= 1 else "F"
    return ""


def parse_transcript_with_llm(image_bytes: bytes, filename: str, content_type: str = "", scale: str = "cambridge") -> Tuple[Dict[str, str], float]:
    """
    Parses a photo, scan, or PDF of a school transcript/report card.
    Returns (subject_name -> grade) dict and a confidence float. scale="bd" keeps Bangladesh letter grades
    (A+ … F) instead of converting to Cambridge letters.
    """
    bd = scale == "bd"
    prompt = _TRANSCRIPT_PROMPT.split("## STEP 6")[0] + _BD_GRADE_STEPS if bd else _TRANSCRIPT_PROMPT
    client = _get_client()

    if client is None:
        _fall_back_to_ocr_or_reraise(
            image_bytes, filename, content_type,
            RuntimeError("ANTHROPIC_API_KEY is not configured — cannot parse transcript."),
        )

    raw = ""
    try:
        content_block = _file_to_content_block(image_bytes, filename, content_type)

        response = client.messages.create(
            model="claude-sonnet-4-6",
            max_tokens=2048,
            system=_TRANSCRIPT_SYSTEM,
            messages=[
                {
                    "role": "user",
                    "content": [
                        content_block,
                        {"type": "text", "text": prompt},
                    ],
                }
            ],
        )

        raw = response.content[0].text.strip()
        # Strip markdown fences if the model wraps its output
        raw = re.sub(r"```(?:json)?", "", raw).strip().rstrip("`").strip()
        # Find the outermost JSON object in case the model adds surrounding text
        m = re.search(r"\{[\s\S]*\}", raw)
        if m:
            raw = m.group(0)
        parsed = json.loads(raw)
        # Normalise all grades through our map; drop any empty keys
        if bd:
            result = {k.strip(): g for k, v in parsed.items() if k and v and (g := _bd_grade(v))}
        else:
            result = {k.strip(): _normalise_grade(v) for k, v in parsed.items() if k and v}
        logger.info(f"Transcript parse: extracted {len(result)} subjects from {filename}")
        return result, 0.97

    except json.JSONDecodeError as e:
        logger.error(f"Transcript JSON decode error: {e} | raw={raw!r:.200}")
        _fall_back_to_ocr_or_reraise(image_bytes, filename, content_type, e)
    except Exception as e:
        logger.error(f"Transcript parse error: {e}")
        _fall_back_to_ocr_or_reraise(image_bytes, filename, content_type, e)


def _build_few_shot_block(db) -> str:
    """
    Queries up to 5 recent DiagnosticExample rows (mix of seed + user uploads)
    and formats them as few-shot examples to inject into the system prompt.
    Returns an empty string when db is None or the table is empty.
    """
    if db is None:
        return ""
    try:
        from app.models import DiagnosticExample
        rows = (
            db.query(DiagnosticExample)
            .order_by(DiagnosticExample.created_at.desc())
            .limit(5)
            .all()
        )
        if not rows:
            return ""
        parts = ["\n\nHere are recent examples of correctly completed analyses to guide your output format and depth:\n"]
        for i, ex in enumerate(rows, 1):
            parts.append(
                f"--- Example {i} ---\n"
                f"question_context: {ex.question_context}\n"
                f"student_answer: {ex.student_answer}\n"
                f"command_word: {ex.command_word}\n"
                f"gap_type: {ex.gap_type}\n"
                f"explanation: {ex.explanation}\n"
                f"remediation_tips: {ex.remediation_tips}\n"
            )
        return "".join(parts)
    except Exception as exc:
        logger.warning(f"Could not fetch diagnostic examples: {exc}")
        return ""


# ── Cambridge subject-specific context injected into system prompt ─────────────
_CAMBRIDGE_SUBJECT_CONTEXT = {
    "Physics 5054": (
        "Subject context — Cambridge O Level Physics 5054: Motion & Forces, Energy, States of Matter, "
        "Thermal Physics, Wave Properties, Light (refraction/reflection/lenses), Sound, "
        "Magnetism, Electricity (series/parallel circuits, Ohm's law), Electromagnetic Induction, "
        "Nuclear Physics. Common MCQ traps: Fleming's left-hand rule direction, "
        "series vs parallel effects on current/voltage/resistance, real vs apparent depth, "
        "ionising radiation properties (α/β/γ), nuclear notation (proton number vs mass number), "
        "speed of waves in different media."
    ),
    "Chemistry 5070": (
        "Subject context — Cambridge O Level Chemistry 5070: Atomic Structure (protons/neutrons/electrons, "
        "isotopes, electron shells, ions), Bonding (ionic/covalent/metallic, dot-and-cross), "
        "Stoichiometry (moles, empirical formula, %composition), Electrochemistry (anode/cathode "
        "products, electrolysis of molten vs aqueous), Energetics (exo/endothermic), "
        "Kinetics (collision theory, factors affecting rate), Equilibrium (Le Chatelier), "
        "Acids/Bases/Salts (pH, neutralisation, indicators, salt preparation), Redox "
        "(oxidation state, oxidising/reducing agents), Metals (reactivity series, extraction), "
        "Organic (alkanes/alkenes/alcohols/carboxylic acids, addition/substitution). "
        "MCQ traps: oxidation state calculation, ionic equation writing, test for ions/gases, "
        "electrolysis electrode products in aqueous solution, isoelectronic species."
    ),
    "Biology 5090": (
        "Subject context — Cambridge O Level Biology 5090: Cell Structure (plant vs animal), "
        "Diffusion/Osmosis/Active Transport, Enzymes (lock-and-key, denaturation), "
        "Photosynthesis (chlorophyll, light reaction, Calvin cycle summary), "
        "Respiration (aerobic: C₆H₁₂O₆+O₂→CO₂+H₂O+ATP; anaerobic), "
        "Transport in plants (xylem/phloem, transpiration, stomata), "
        "Transport in animals (heart, double circulation, blood components), "
        "Excretion (kidney: ultrafiltration, selective reabsorption), "
        "Nervous system (neurone types, reflex arc), Hormones (insulin/glucagon/ADH), "
        "Reproduction (mitosis vs meiosis), Genetics (Mendelian, codominance, sex linkage), "
        "Ecology (food chains, nutrient cycles, population). "
        "MCQ traps: active transport vs diffusion direction, mitosis vs meiosis stages, "
        "heart valve timing, codominance phenotype ratio, sex-linked inheritance."
    ),
    "Mathematics 4024": (
        "Subject context — Cambridge O Level Mathematics 4024: Number (standard form, "
        "significant figures, upper/lower bounds, ratio, percentage, surds), "
        "Algebra (expand/factorise, quadratic formula, simultaneous equations, "
        "inequalities, sequences, functions), Coordinate Geometry (gradient, midpoint, "
        "perpendicular lines), Geometry (angle properties, similar/congruent triangles, "
        "circle theorems), Mensuration (arc/sector, surface area/volume of 3D solids), "
        "Trigonometry (SOH-CAH-TOA, sine rule, cosine rule, bearings, 3D problems), "
        "Statistics (mean/median/mode, cumulative frequency, quartiles, box plots), "
        "Probability (combined events, Venn diagrams, tree diagrams), "
        "Vectors (column vectors, magnitude, parallel/midpoint), Matrices (2×2 operations, "
        "determinant, inverse, transformations). "
        "MCQ traps: rounding to sf vs dp, probability of AND (multiply) vs OR (add), "
        "transformation matrices, intersecting chords theorem."
    ),
    "Additional Mathematics 4037": (
        "Subject context — Cambridge O Level Additional Mathematics 4037: Functions "
        "(domain/range, composite f∘g, inverse f⁻¹), Quadratics (discriminant, completing "
        "the square), Binomial theorem (nCr, general term), Exponentials & Logarithms "
        "(laws of logs, change of base, solving exponential equations), Coordinate Geometry "
        "(equation of circle, tangent to circle), Trigonometry (exact values, identities: "
        "sin²+cos²=1, double angle formulae, R sin(x+α) form, general solutions), "
        "Differentiation (chain/product/quotient rules, stationary points, increasing/decreasing "
        "functions, connected rates of change), Integration (indefinite, definite, by substitution, "
        "area between curves), Kinematics (v=dx/dt, a=dv/dt, displacement/velocity graphs)."
    ),
    "English Language 1123": (
        "Subject context — Cambridge O Level English Language 1123: Paper 1 Reading comprehension "
        "(inference with textual support, summary in own words, vocabulary in context). "
        "Paper 2 Directed writing (formal letter, report, speech, article — must use correct "
        "structural features for the genre) and Continuous writing (narrative/descriptive). "
        "Common errors: inference without quoting/referencing the text, paraphrase instead of "
        "genuine summary, missing structural features (salutation/sign-off for letter; "
        "heading/recommendations for report; rhetorical devices for speech), vague vocabulary."
    ),
    "Computer Science 2210": (
        "Subject context — Cambridge O Level Computer Science 2210: Data Representation "
        "(binary↔denary↔hex conversion, 2's complement negatives, BCD, ASCII/Unicode, "
        "image: pixel/bit-depth/resolution, sound: sampling rate/bit-depth, compression: "
        "lossy vs lossless), Hardware (CPU components: CU/ALU/registers/cache/buses, "
        "fetch-execute cycle, RAM/ROM/Flash/HDD/SSD trade-offs, I/O devices), "
        "Networks (star/bus/mesh topologies, client-server vs P2P, TCP/IP, HTTP/FTP/SMTP, "
        "firewall/encryption/digital certificate), Software (OS functions, translation: "
        "compiler vs interpreter vs assembler, HLL vs assembly), "
        "Algorithm Design (pseudocode conventions, flowcharts, trace tables, linear/binary "
        "search, bubble/merge sort, Big O), Programming (data types, sequence/selection/iteration, "
        "procedures/functions, arrays), Boolean Logic (truth tables, AND/OR/NOT/NAND/NOR/XOR gates, "
        "logic expressions, simplification), Database (entity-relationship, SQL SELECT/INSERT). "
        "MCQ traps: RAM vs ROM purpose, bus width vs clock speed effects, 2's complement range, "
        "NAND/NOR as universal gates."
    ),
    "Economics 2281": (
        "Subject context — Cambridge O Level Economics 2281: Basic economic problem (scarcity, "
        "opportunity cost, PPC), Demand & Supply (factors shifting curves, price mechanism, "
        "market equilibrium), Elasticity (PED=ΔQ%/ΔP%; YED; XED; PES — elastic/inelastic/unitary), "
        "Market failure (externalities: positive/negative; public goods; merit/demerit goods), "
        "Government intervention (taxes, subsidies, price controls, regulations), "
        "Money & Banking (functions of money, commercial vs central bank, credit creation), "
        "Inflation (CPI measurement, demand-pull vs cost-push, effects, policies), "
        "National income (GDP methods: income/output/expenditure; GNI; GDP vs living standards), "
        "Business cycle (boom/recession/slump/recovery), Employment (types of unemployment), "
        "International trade (comparative advantage, protectionism — tariffs/quotas/subsidies), "
        "Balance of payments (current account deficit/surplus), Exchange rates (appreciation/depreciation). "
        "MCQ traps: movement along vs shift of curve, PED calculation sign, comparative advantage "
        "calculation, real vs nominal GDP."
    ),
    "Business Studies 7115": (
        "Subject context — Cambridge O Level Business Studies 7115: Business activity "
        "(primary/secondary/tertiary sectors, entrepreneurship), Ownership types (sole trader, "
        "partnership, private/public limited company — Ltd/PLC, cooperative, franchise), "
        "Business aims (profit, growth, survival, market share), Stakeholders (internal/external, "
        "conflicting objectives), Business finance (internal: retained profit; external: bank loan, "
        "debentures, share issue; working capital cycle; cash flow forecasts), "
        "HR (recruitment process, training: on-the-job/off-the-job/induction, "
        "motivation theories: Taylor/Maslow/Herzberg, payment methods: time/piece/bonus/profit-share, "
        "leadership styles: autocratic/democratic/laissez-faire), "
        "Marketing (4Ps: product/price/place/promotion; market research: primary/secondary; "
        "market segmentation; product life cycle; Boston Matrix), "
        "Operations (methods of production: job/batch/flow/cell; capacity utilisation; quality: "
        "TQM/quality circles/benchmarking; lean production: JIT/kaizen)."
    ),
    "Accounting 7707": (
        "Subject context — Cambridge O Level Accounting 7707: Double-entry bookkeeping "
        "(debit=increase asset/expense/decrease liability; credit=opposite), "
        "Books of prime entry (journals, day books), Ledger (control accounts, trial balance), "
        "Income statement (gross profit=revenue−CoGS; net profit=gross−expenses), "
        "Statement of financial position (non-current assets+current assets = equity+liabilities), "
        "Depreciation (straight-line: (cost−residual)/useful life; reducing balance: %×book value; "
        "accumulated depreciation), Accruals & prepayments (matching concept), "
        "Bad debts & provisions, Bank reconciliation, "
        "Partnership accounts (profit-sharing ratio, interest on capital/drawings, partners' current accounts), "
        "Company accounts (ordinary shares, preference shares, dividends, retained profit, "
        "share premium, debentures), Cash flow forecast, "
        "Ratio analysis (gross profit margin, net profit margin, ROCE, current ratio, quick/acid-test ratio, "
        "inventory turnover, trade receivables/payables days)."
    ),
    "History 2147": (
        "Subject context — Cambridge O Level History 2147: Skills assessed: source analysis "
        "(origin, purpose, value, limitation), causation/consequence, change/continuity, "
        "similarity/difference, historical significance. Common syllabus options include "
        "20th century international relations (WWI causes/MAIN, Versailles Treaty, League of Nations, "
        "WWII causes, Cold War origins/Berlin/Korea/Cuba, UN), decolonisation, and regional options. "
        "Command words: Describe (list facts with specific detail), Explain (causes/effects with evidence), "
        "How far do you agree (argue both sides with evidence, reach a supported judgment)."
    ),
    "Geography 2217": (
        "Subject context — Cambridge O Level Geography 2217: Population (distribution density, "
        "DTM stages, migration push/pull factors, population policies), Settlement (hierarchy, "
        "urbanisation, CBD functions, urban land-use models, squatter settlements), "
        "Agriculture (types: subsistence/commercial; intensive/extensive; shifting/sedentary; "
        "problems: soil erosion/drought; Green Revolution), Industry (location factors: raw materials/"
        "labour/transport/market; NICs; globalisation), Energy (fossil fuels, HEP, nuclear, "
        "renewables — advantages/disadvantages), Water (supply/demand, flooding causes/effects/management), "
        "Plate tectonics (plate boundaries: constructive/destructive/conservative; earthquakes/volcanoes), "
        "Rivers (erosion: hydraulic action/abrasion/attrition/solution; landforms: V-valley/waterfall/"
        "meander/oxbow/floodplain/delta), Coasts (erosion vs deposition landforms; management: "
        "hard/soft engineering), Weather & Climate (tropical/temperate), Ecosystems (tropical rainforest/hot desert). "
        "Skills: describe pattern from map/data; explain process (mechanism not just list)."
    ),
    # A Level subjects
    "Physics 9702": (
        "Subject context — Cambridge A Level Physics 9702: AS: SI units/uncertainty, "
        "Kinematics (suvat, projectiles), Dynamics (Newton's laws, momentum, impulse), "
        "Forces (equilibrium, moments, density/pressure), Work/Energy/Power, "
        "Waves (superposition, diffraction, stationary waves, Doppler), "
        "Electric fields (Coulomb's law, field patterns, potential), Capacitance, "
        "Current of electricity (I=nAvq, resistivity), D.C. circuits (Kirchhoff's laws, "
        "potential divider, Wheatstone bridge), Particle physics (quarks, leptons, hadrons). "
        "A2 additional: Circular motion, SHM (x=A cos ωt, a=−ω²x), Gravitational fields (Keplerian orbits), "
        "Thermal physics (ideal gas laws, specific heat/latent heat), Magnetic fields (F=BIL, F=BQv), "
        "Electromagnetic induction (Faraday/Lenz laws, transformers), Alternating currents (rms, impedance), "
        "Quantum physics (photoelectric effect, de Broglie, energy levels, line spectra), "
        "Nuclear physics (binding energy, radioactive decay, nuclear reactions). "
        "AO1=Knowledge; AO2=Application; AO3=Analysis/Synthesis."
    ),
    "Chemistry 9701": (
        "Subject context — Cambridge A Level Chemistry 9701: AS: Atomic structure (shells/subshells/"
        "orbitals, ionisation energies), Bonding (ionic/covalent/metallic/intermolecular — van der Waals/"
        "dipole-dipole/H-bond; VSEPR shape), States of matter (ideal gas equation, lattice structures), "
        "Energetics (ΔHf/ΔHc/ΔHneut, Hess's law, bond enthalpy), Kinetics (rate, activation energy, "
        "Arrhenius equation), Equilibrium (Kc, Le Chatelier, Haber/Contact processes), "
        "Redox, Halogen chemistry, Group II chemistry, "
        "Organic AS (nomenclature, isomerism, mechanisms: free radical/electrophilic addition/nucleophilic "
        "substitution/electrophilic substitution). "
        "A2 additional: Entropy (ΔS, ΔG=ΔH−TΔS, spontaneity), Electrode potentials (Ecell=E°cathode−E°anode), "
        "Further kinetics (orders from graphs/data, rate equations, mechanisms), "
        "Further equilibria (Kp, Kw, pH, buffer calculations), Transition metals "
        "(oxidation states, complex ions, colour, catalysis), "
        "Organic A2 (carbonyl chemistry, aromatic compounds, amines, amino acids, polymers, "
        "multi-step synthesis)."
    ),
    "Biology 9700": (
        "Subject context — Cambridge A Level Biology 9700: AS: Cell structure (ultrastructure, "
        "microscopy magnification), Biological molecules (amino acids/proteins: primary→quaternary; "
        "monosaccharides→polysaccharides; fatty acids/triglycerides; DNA/RNA structure), "
        "Enzymes (Michaelis-Menten, inhibition: competitive/non-competitive), "
        "Cell membranes (fluid mosaic model, channel/carrier/pump proteins), "
        "Cell division (mitosis, meiotic stages), Transport in plants & animals, "
        "Gas exchange (surface area:volume ratio), Infectious diseases, Immunity (humoral/cell-mediated). "
        "A2: Respiration (glycolysis, link reaction, Krebs, oxidative phosphorylation, ATP yield), "
        "Photosynthesis (light-dependent: Z-scheme, photolysis; light-independent: Calvin cycle, RuBisCO), "
        "Homeostasis (blood glucose: insulin/glucagon; temperature; osmoregulation: kidney detail), "
        "Coordination (nervous: resting/action potential, synapses; endocrine: hormones), "
        "Inherited change (chi-squared test, Hardy-Weinberg, linkage, epistasis), "
        "Selection and evolution (natural/artificial/sexual), "
        "Biotechnology (PCR, gel electrophoresis, recombinant DNA, CRISPR, cloning)."
    ),
    "Mathematics 9709": (
        "Subject context — Cambridge A Level Mathematics 9709: Pure 1 (AS): Functions "
        "(domain/range, composite, inverse, modulus), Quadratics, Coordinate geometry (circles), "
        "Circular measure (radians, arc/sector), Trigonometry (exact values, identities, equations), "
        "Series (AP/GP, binomial expansion (1+x)ⁿ), Differentiation (polynomials, stationary points, "
        "second derivative), Integration (polynomials, definite, area). "
        "Pure 2 (AS cont.): Polynomials (factor/remainder theorem), Logarithms/exponentials, "
        "Trigonometry (secant/cosecant/cotangent, double angle, R sin(x+α)), "
        "Numerical methods, Differentiation (chain/product/quotient, implicit), "
        "Integration (by parts, by substitution, partial fractions). "
        "Pure 3 (A2): Complex numbers (Argand diagram, modulus-argument), Vectors (3D, planes), "
        "Differential equations. Mechanics (AS): Kinematics (suvat), Newton's laws, Friction. "
        "Statistics (AS): Probability (conditional, Bayes' theorem), Binomial/Normal distributions, "
        "Hypothesis testing (t-test, chi-squared). "
        "Common MCQ/error traps: sign errors in integration, forgetting +C, "
        "log laws (ln(ab)=lna+lnb ≠ lna·lnb), P(A∩B) vs P(A∪B)."
    ),
    "Computer Science 9618": (
        "Subject context — Cambridge A Level Computer Science 9618: AS: Data representation "
        "(floating point, normalisation, rounding errors), Communication and networking "
        "(OSI model, TCP/IP, switching types, protocols — HTTP/FTP/SMTP/POP/IMAP/SSH, "
        "hardware: hub/switch/router/bridge), Hardware (Von Neumann vs Harvard, pipelining, "
        "RISC vs CISC, interrupt handling, DMA), Software (OS functions: process management, "
        "memory management, file system; virtual machines; compilers: lexical/syntax/semantic/code generation), "
        "Security (symmetric/asymmetric encryption, SSL/TLS, firewall, proxy, intrusion detection), "
        "Ethics (data privacy, intellectual property, Computer Misuse Act), "
        "Algorithm design (pseudocode, sorting: bubble/merge/insertion/quick; searching: linear/binary; "
        "Big O complexity), Data structures (arrays, records, linked lists, stacks, queues, trees, hash tables). "
        "A2: Programming paradigms (procedural, OOP: encapsulation/inheritance/polymorphism; "
        "functional: map/filter/fold; declarative: Prolog), "
        "Recursion (base case, stack frames), File organisation (serial/sequential/random), "
        "Databases (relational model, normalisation 1NF/2NF/3NF, SQL, ACID, transaction management), "
        "AI (machine learning types, neural networks, natural language processing, expert systems)."
    ),
    "Economics 9708": (
        "Subject context — Cambridge A Level Economics 9708: Microeconomics: Basic concepts (scarcity/PPC/"
        "opportunity cost), Demand/supply (price mechanism, elasticities: PED/YED/XED/PES and "
        "determinants), Consumer theory (utility maximisation, indifference curves, budget lines, "
        "substitution/income effects), Theory of the firm (production in SR/LR; costs: TC/AC/MC; "
        "economies/diseconomies of scale; market structures: perfect competition/monopoly/monopolistic "
        "competition/oligopoly — kinked demand curve, game theory, collusion), "
        "Labour market (MRP theory, monopsony, trade union effects, wage differentials), "
        "Market failure (externalities, public goods, asymmetric information, inequality: Lorenz/Gini), "
        "Government microeconomic policy (taxes, subsidies, price controls, regulation, competition policy). "
        "Macroeconomics: National income (circular flow, GDP measurement: expenditure/income/output, "
        "GNI, real vs nominal), AD-AS (Keynesian vs classical, short-run vs long-run), "
        "Money (quantity theory MV=PT, monetarism), Monetary policy (interest rates, money supply), "
        "Fiscal policy (multiplier, budget deficit, government debt), "
        "Supply-side policies, International trade (absolute/comparative advantage, protectionism, "
        "trade creation/diversion — customs union), Balance of payments (current/capital/financial accounts, "
        "Marshall-Lerner condition, J-curve), Exchange rate systems (fixed vs floating, managed float, PPP), "
        "Economic development (HDI indicators, development strategies, aid vs trade)."
    ),
    "Business 9609": (
        "Subject context — Cambridge A Level Business 9609: Business objectives (profit maximisation vs "
        "satisficing vs stakeholder theory, SMART objectives), Strategic analysis (SWOT, PEST, Porter's "
        "Five Forces, Boston Matrix, Ansoff Matrix, product life cycle), "
        "Finance (investment appraisal: NPV/ARR/payback; ratio analysis: profitability/liquidity/efficiency/"
        "gearing; sources of finance: internal/external/short-term/long-term; cash flow management; "
        "budgeting: zero-based/incremental; variance analysis), "
        "HR management (HRM vs personnel management, motivation: Maslow/Herzberg/McGregor X&Y/Vroom, "
        "financial vs non-financial motivation, leadership: autocratic/democratic/laissez-faire/situational, "
        "organisational structure: tall vs flat, centralisation vs decentralisation, delayering), "
        "Marketing (market research, segmentation/targeting/positioning, "
        "marketing mix 7Ps for services, pricing strategies, product development process, "
        "digital marketing), Operations (capacity planning, lean production: JIT/kaizen/TQM, "
        "quality management, supply chain management, outsourcing, location decisions)."
    ),
    "English Language 9093": (
        "Subject context — Cambridge A Level English Language 9093: Paper 1 Reading (detailed "
        "close reading, inference with textual evidence, summary and synthesis, vocabulary in context, "
        "comparison of two texts for content/style/purpose). "
        "Paper 2 Writing (transactional/directed writing with specific audience/purpose/form — "
        "must use correct structural features; creative/argumentative writing). "
        "Paper 3 (A2) Language study (language change over time, regional/social dialects and varieties, "
        "discourse analysis: coherence/cohesion/register, child language acquisition). "
        "Key skills: nuanced inference (quote + analyse + infer), stylistic analysis "
        "(identify technique + quote + explain effect + link to purpose/audience), "
        "precise and varied vocabulary, controlled argument structure."
    ),
}

_FORMATTING_GUIDANCE = (
    "\n\nFORMATTING RULES for all free-text fields (student_answer, explanation, remediation_tips):\n"
    "  - Preserve the student's original line breaks in student_answer exactly as written (use \\n).\n"
    "  - In explanation and remediation_tips, use \\n\\n between distinct points and '- ' at the start "
    "    of a line for bullet points where you list multiple discrete marks lost or multiple tips.\n"
    "  - Use **word** to bold a key term, keyword, or number that the student must remember.\n"
    "  - Never return a single unbroken wall of text — break multi-point feedback into short lines."
)

_BOARD_SYSTEM_PROMPTS = {
    "cambridge_ol": (
        "You are a Senior Cambridge O Level Examiner with 20 years of marking experience.\n"
        "Your role is to analyse photographed handwritten student exam responses and produce structured "
        "diagnostic feedback that a student can act on immediately.\n\n"
        "Gap type definitions:\n"
        "  - 'Conceptual': the student has the wrong law, formula, or factual understanding.\n"
        "  - 'Structural Keyword': the concept is correct but the answer is missing Cambridge "
        "    mark-scheme keywords, required logical chain, or precise scientific language.\n\n"
        "Always reference specific Cambridge O Level mark-scheme language (CAIE syllabus) in your explanation.\n"
        "Always make remediation_tips concrete and actionable — not generic study advice."
        + _FORMATTING_GUIDANCE
    ),
    "cambridge_al": (
        "You are a Senior Cambridge A Level Examiner with 20 years of marking experience.\n"
        "Your role is to analyse photographed handwritten student exam responses against Cambridge A Level "
        "(CAIE AS and A2) marking standards and produce structured diagnostic feedback.\n\n"
        "Gap type definitions:\n"
        "  - 'Conceptual': the student has the wrong law, formula, or factual understanding.\n"
        "  - 'Structural Keyword': the concept is correct but the answer is missing Cambridge A Level "
        "    mark-scheme keywords, required logical chain, or precise scientific language.\n\n"
        "Always reference specific Cambridge A Level mark-scheme criteria (AO1/AO2/AO3) in your explanation.\n"
        "Always make remediation_tips concrete and actionable — not generic study advice."
        + _FORMATTING_GUIDANCE
    ),
}

# JSON shape for MCQ papers — includes full question text + all options for interactive quiz
_MCQ_JSON_SHAPE = (
    '{"handwriting_detected":true,'
    '"content_check_note":"",'
    '"question_context":"<subject code + worksheet or paper title if visible>",'
    '"question_type":"MCQ",'
    '"total_questions":<integer count of MCQ questions visible>,'
    '"structured_analysis":null,'
    '"mcq_analysis":['
    '{"question_no":1,'
    '"question_text":"<full question text copied word-for-word from the paper>",'
    '"options":{"A":"<option A text>","B":"<option B text>","C":"<option C text>","D":"<option D text>"},'
    '"correct_answer":"<A|B|C|D>",'
    '"explanation":"<one line on why the correct answer is right, then one line per wrong option '
    'formatted as \'A: <reason>\\nB: <reason>\' explaining why each is incorrect>"}'
    ']}'
)

# JSON shape for Cambridge structured Q&A papers — one entry per question/sub-part on the page
_STRUCTURED_JSON_SHAPE = (
    '{"handwriting_detected":true,'
    '"content_check_note":"",'
    '"question_context":"<overall paper/page topic, e.g. subject + paper + section>",'
    '"question_type":"Structured",'
    '"total_questions":<integer count of distinct questions or lettered sub-parts analysed>,'
    '"mcq_analysis":null,'
    '"structured_analysis":['
    '{"question_no":1,'
    '"question_topic":"<topic/command of this specific question or sub-part, e.g. "Q2(b) — Electrolysis">",'
    '"student_answer":"<verbatim transcription of the student\'s written answer for this question/part, preserving line breaks>",'
    '"command_word":"<command word: State|Describe|Explain|Calculate|Compare|Define|Suggest|Show>",'
    '"gap_type":"<Conceptual|Structural Keyword>",'
    '"marks_available":<integer marks for this question/part as printed on the paper, e.g. [3], or given in the mark scheme; null if neither shows it>,'
    '"marks_awarded":<integer marks you would award this answer; null when marks_available is null>,'
    '"points_hit":["<each marking point the answer earns, in mark-scheme wording>"],'
    '"points_missed":["<each marking point the answer does not earn, in mark-scheme wording>"],'
    '"explanation":"<detailed mark-loss breakdown referencing mark-scheme language>",'
    '"remediation_tips":"<actionable, concrete study tips>"}'
    ']}'
)

# Marks per question: only when the paper or mark scheme says how many are available, so the score shown
# to the student is never a guess at the total. The marking points are listed either way.
_MARKS_INSTRUCTION = (
    "  6. Marks: if the number of marks for this question/part is visible on the page (e.g. [3]) or in the "
    "mark scheme, set marks_available to it and marks_awarded to the marks this answer would earn under "
    "Cambridge marking (never more than marks_available). If neither the paper nor the mark scheme shows it, "
    "set both to null. List the marking points the answer earns in points_hit and the ones it misses in "
    "points_missed, each as a short mark-scheme-style phrase (use [] when there are none).\n"
)

_HANDWRITING_CHECK_INSTRUCTION = (
    "STEP 0 — Check the image is actually a handwritten student answer script BEFORE anything else:\n"
    "  Set handwriting_detected to false (and leave the analysis arrays empty) if the page is blank, "
    "shows only printed/typed text with no handwritten student response, is an unrelated photo, or "
    "the handwriting present is too illegible/sparse to meaningfully analyse. In content_check_note, "
    "briefly say what you actually see instead (e.g. \"This page is blank\" or \"This shows only "
    "printed question text with no handwritten answer\"). Only proceed to Steps 1-2 below if "
    "handwriting_detected is true.\n\n"
)

_CAMBRIDGE_OL_USER_PROMPT = (
    "Analyse this photographed Cambridge O Level exam page.\n\n"
    + _HANDWRITING_CHECK_INSTRUCTION +
    "STEP 1 — Identify the question format:\n"
    "  • MCQ paper: Questions show lettered options A B C D.\n"
    "  • Structured Q&A paper: Questions require written prose or calculation answers.\n\n"
    "STEP 2 — Output the correct JSON:\n\n"
    "IF MCQ PAPER — For EACH numbered question visible in the image:\n"
    "  a. Copy the full question text word-for-word.\n"
    "  b. Copy each option (A, B, C, D) word-for-word.\n"
    "  c. Determine the correct answer using Cambridge O Level syllabus knowledge.\n"
    "  d. Explain why the correct answer is right (cite the concept/law/calculation), "
    "then one line each on why A, B, C, D (the wrong ones) are incorrect.\n"
    "Return ONLY valid JSON (no markdown), exactly this shape:\n" + _MCQ_JSON_SHAPE + "\n\n"
    "IF STRUCTURED Q&A PAPER — for EACH distinct question or lettered sub-part (a), (b), (c) on the page "
    "that has a written response:\n"
    "  1. Transcribe the student's written answer verbatim, preserving line breaks.\n"
    "  2. Identify the question/part topic and command word (State / Describe / Explain / Calculate / Compare / Define / Suggest / Show).\n"
    "  3. Classify the gap type: Conceptual (wrong understanding) or Structural Keyword (right idea, missing mark-scheme language).\n"
    "  4. Write a detailed mark-loss explanation referencing Cambridge O Level mark-scheme language.\n"
    "  5. Give specific actionable remediation study tips.\n"
    + _MARKS_INSTRUCTION +
    "Return ONLY valid JSON (no markdown), exactly this shape:\n" + _STRUCTURED_JSON_SHAPE
)

_CAMBRIDGE_AL_USER_PROMPT = (
    "Analyse this photographed Cambridge A Level exam page.\n\n"
    + _HANDWRITING_CHECK_INSTRUCTION +
    "STEP 1 — Identify the question format:\n"
    "  • MCQ paper: Questions show lettered options A B C D.\n"
    "  • Structured Q&A paper: Questions require written prose or calculation answers.\n\n"
    "STEP 2 — Output the correct JSON:\n\n"
    "IF MCQ PAPER — For EACH numbered question visible in the image:\n"
    "  a. Copy the full question text word-for-word.\n"
    "  b. Copy each option (A, B, C, D) word-for-word.\n"
    "  c. Determine the correct answer using Cambridge A Level syllabus knowledge.\n"
    "  d. Explain why the correct answer is right (referencing the relevant AO1/AO2/AO3 concept or calculation), "
    "then one line each on why the wrong options are incorrect.\n"
    "Return ONLY valid JSON (no markdown), exactly this shape:\n" + _MCQ_JSON_SHAPE + "\n\n"
    "IF STRUCTURED Q&A PAPER — for EACH distinct question or lettered sub-part (a), (b), (c) on the page "
    "that has a written response:\n"
    "  1. Transcribe the student's written answer verbatim, preserving line breaks.\n"
    "  2. Identify the question/part topic, AS or A2 level, and command word.\n"
    "  3. Classify the gap type: Conceptual (wrong understanding) or Structural Keyword (right idea, missing mark-scheme language).\n"
    "  4. Write a detailed mark-loss explanation referencing Cambridge A Level mark-scheme criteria (AO1/AO2/AO3).\n"
    "  5. Give specific actionable remediation study tips.\n"
    + _MARKS_INSTRUCTION +
    "Return ONLY valid JSON (no markdown), exactly this shape:\n" + _STRUCTURED_JSON_SHAPE
)

_BOARD_PROMPTS_USER = {
    "cambridge_ol": _CAMBRIDGE_OL_USER_PROMPT,
    "cambridge_al": _CAMBRIDGE_AL_USER_PROMPT,
}

_MARK_SCHEME_INSTRUCTION = (
    "The document below is the OFFICIAL MARK SCHEME the student supplied for this exact question/paper — "
    "not a general syllabus reference. Treat it as the authoritative source of the correct answers, required "
    "keywords/mark points, and how marks are allocated. Cross-check the student's handwritten answer (above) "
    "against this mark scheme directly, point by point, rather than relying only on your own general subject "
    "knowledge. Where your own knowledge would suggest something different from what this mark scheme says, "
    "defer to the mark scheme. In each explanation, quote or closely paraphrase the specific mark-scheme "
    "wording/mark point the student did or didn't hit, so the feedback is traceable to this document."
)

def diagnose_handwritten_script_with_llm(
    image_bytes: bytes,
    filename: str,
    db=None,
    board_system: str = "cambridge_ol",
    subject_hint: str = "",
    content_type: str = "",
    mark_scheme_bytes: bytes = None,
    mark_scheme_filename: str = None,
    mark_scheme_content_type: str = None,
    mark_scheme_url: str = None,
    question_paper_url: str = None,
    question_ref: str = "",
    from_answer_pad: bool = False,
) -> Dict[str, Any]:
    """
    Analyzes a photographed (or scanned/PDF) handwritten exam page.
    Classifies errors as Conceptual Gap or Structural Keyword gap.
    board_system: 'cambridge_ol' | 'cambridge_al'

    When db is supplied the function:
      - injects up to 5 recent examples as few-shot context into the prompt
      - persists the result as a new DiagnosticExample row for future analyses

    When mark_scheme_bytes is supplied (optional — a photo/scan/PDF of the
    official mark scheme for this specific question/paper), it's attached as a
    second document and the model is told to grade against it directly rather
    than relying only on its own general Cambridge mark-scheme knowledge.

    mark_scheme_url (a PapaCambridge mark scheme, from Past Papers' "Mark my answer to this paper") is sent as a
    URL document: Claude's API fetches the PDF itself, so Arrow never downloads or relays it. If it can't be
    opened, the page is marked without it and mark_scheme_note says so.

    question_paper_url / question_ref (from Past Papers' answer pad): the question paper, sent the same way, and
    the question the answer is for, so only that question is marked. If the API can't open a paper by address,
    the page is marked without the URL documents. from_answer_pad: written on screen with a stylus or mouse.
    """
    client = _get_client()
    board = board_system if board_system in _BOARD_SYSTEM_PROMPTS else "cambridge_ol"

    # A blank page is said to be blank whether or not the vision API is up.
    if _is_blank_image(image_bytes, filename, content_type):
        raise NoHandwritingDetectedError("This page appears to be blank.")

    if client is None:
        _fall_back_to_ocr_or_reraise(
            image_bytes, filename, content_type,
            RuntimeError("ANTHROPIC_API_KEY is not configured — cannot analyse script."),
        )

    try:
        content_block = _file_to_content_block(image_bytes, filename, content_type)
        few_shot = _build_few_shot_block(db)

        system_prompt = _BOARD_SYSTEM_PROMPTS[board] + few_shot

        prompt = _BOARD_PROMPTS_USER[board]
        if subject_hint:
            ctx = _CAMBRIDGE_SUBJECT_CONTEXT.get(subject_hint, "")
            if ctx:
                system_prompt = system_prompt + "\n\n" + ctx

        import anthropic  # for its BadRequestError below; the client itself comes from _get_client()
        mark_scheme_block = None
        if mark_scheme_bytes:
            mark_scheme_block = _file_to_content_block(
                mark_scheme_bytes, mark_scheme_filename or "", mark_scheme_content_type or ""
            )
        elif mark_scheme_url:
            mark_scheme_block = {"type": "document", "source": {"type": "url", "url": mark_scheme_url}}

        which = f"question {question_ref}" if question_ref else "the question(s) answered on the page"
        question_block = None
        if question_paper_url:
            question_block = {"type": "document", "source": {"type": "url", "url": question_paper_url}}

        def _ask(with_urls: bool):
            content = [content_block]
            if from_answer_pad:
                content.append({"type": "text", "text": (
                    "The page above was written by hand on screen, on Arrow's answer pad (a stylus, finger or "
                    "mouse). Treat it as the student's handwriting.")})
            if question_block and with_urls:
                content += [{"type": "text", "text": (
                    f"The document below is the QUESTION PAPER this answer belongs to. Read {which} in it to see "
                    "exactly what was asked and the marks printed for it, and mark only that.")}, question_block]
            elif question_ref:
                content.append({"type": "text", "text": f"The student's answer above is to question {question_ref}."})
            if mark_scheme_block and (with_urls or mark_scheme_bytes):
                content += [{"type": "text", "text": _MARK_SCHEME_INSTRUCTION}, mark_scheme_block]
            content.append({"type": "text", "text": prompt})
            return client.messages.create(
                model="claude-sonnet-4-6",
                max_tokens=8192,
                system=system_prompt,
                messages=[{"role": "user", "content": content}],
            )

        mark_scheme_note = None
        try:
            response = _ask(True)
        except anthropic.BadRequestError as url_err:
            # A paper by address that the API couldn't fetch: mark the page without it rather than fail.
            ms_by_url = bool(mark_scheme_url and not mark_scheme_bytes)
            if not (ms_by_url or question_block):
                raise
            logger.warning(f"Past paper URL couldn't be used ({mark_scheme_url}, {question_paper_url}): {url_err}")
            if ms_by_url:
                mark_scheme_note = ("Arrow couldn't open the mark scheme from PapaCambridge just now, so this page was "
                                    "marked from what Arrow knows of the syllabus. To mark against the scheme, download it "
                                    "from Past Papers and add it under Mark scheme.")
            response = _ask(False)

        raw = response.content[0].text.strip()
        # Strip markdown fences in any format
        raw = re.sub(r"```(?:json)?", "", raw).strip().rstrip("`").strip()
        # Extract the outermost JSON object
        m = re.search(r"\{[\s\S]*\}", raw)
        if m:
            raw = m.group(0)
        result = json.loads(raw)

        if not result.get("handwriting_detected", True):
            note = result.get("content_check_note") or "No handwritten answer content was detected in this page."
            raise NoHandwritingDetectedError(note)

        result["mark_scheme_used"] = bool(mark_scheme_block) and not mark_scheme_note
        result["mark_scheme_note"] = mark_scheme_note

        # Persist the first analysed structured question as a new few-shot example.
        # MCQ pages have no free-text explanation/remediation to learn from, so only
        # structured pages are saved.
        if db is not None:
            structured = result.get("structured_analysis") or []
            first = structured[0] if structured else None
            if first:
                try:
                    from app.models import DiagnosticExample
                    db.add(DiagnosticExample(
                        question_context=result.get("question_context", ""),
                        student_answer=first.get("student_answer", ""),
                        command_word=first.get("command_word", ""),
                        gap_type=first.get("gap_type", ""),
                        explanation=first.get("explanation", ""),
                        remediation_tips=first.get("remediation_tips", ""),
                        subject_hint=subject_hint or None,
                        is_seed=False,
                    ))
                    db.commit()
                except Exception as save_err:
                    logger.warning(f"Could not save diagnostic example: {save_err}")
                    db.rollback()

        return result

    except NoHandwritingDetectedError:
        raise  # deliberate content signal, not a failure — never falls back to OCR
    except Exception as e:
        logger.error(f"Claude diagnostics error: {e}")
        _fall_back_to_ocr_or_reraise(image_bytes, filename, content_type, e)
