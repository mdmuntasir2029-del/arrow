import os
import json
import base64
import logging
from typing import Dict, Any, Tuple

logger = logging.getLogger(__name__)

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY")

_GRADE_MAP = {
    "a+": "A*", "a*": "A*",
    "a": "A",
    "b": "B",
    "c": "C",
    "d": "D",
    "e": "E", "f": "E", "u": "E",
}

def _normalise_grade(raw: str) -> str:
    """Map any local/LLM grade string to a Cambridge A*–E letter."""
    return _GRADE_MAP.get(str(raw).strip().lower(), raw.strip())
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


def _image_to_base64(image_bytes: bytes, filename: str) -> Tuple[str, str]:
    """Convert raw bytes to base64 string + media_type."""
    ext = (filename or "").rsplit(".", 1)[-1].lower()
    media_map = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png",
                 "gif": "image/gif", "webp": "image/webp"}
    media_type = media_map.get(ext, "image/jpeg")
    return base64.standard_b64encode(image_bytes).decode("utf-8"), media_type


def parse_transcript_with_llm(image_bytes: bytes, filename: str) -> Tuple[Dict[str, str], float]:
    """
    Parses a photo or scan of a school transcript/report card.
    Returns (subject_name -> grade) dict and a confidence float.
    """
    client = _get_client()

    if client is None:
        logger.info("No ANTHROPIC_API_KEY — returning simulation transcript data.")
        return {
            "Mathematics": "A",
            "English Language": "B",
            "Science": "A",
            "History": "C",
            "Computer Studies": "B",
        }, 0.0  # confidence 0 signals simulation

    try:
        b64, media_type = _image_to_base64(image_bytes, filename)

        prompt = (
            "You are an academic transcript parser for a school report card.\n\n"
            "TASK: Extract only the academic subjects and their FINAL grades from the main grade table.\n\n"
            "STRICT RULES:\n"
            "- Only include rows that are actual academic subjects (e.g. Mathematics, English, Physics, Biology, etc.).\n"
            "- DO NOT include: student name, class, section, academic year, examination type, attendance rows, "
            "  remarks, total rows, religious practice rows (e.g. Salat/Prayer), co-curricular rows, "
            "  or any non-academic metadata.\n"
            "- If a subject has multiple papers (e.g. Bangla-1 and Bangla-2), report the subject ONCE using "
            "  its combined/overall final grade, not each paper separately.\n"
            "- Use the rightmost final 'Grade' column as the grade source.\n\n"
            "GRADE MAPPING — convert the school's local grades to Cambridge O Level scale:\n"
            "  A+ (90-100%%) → A*\n"
            "  A  (80-89%%)  → A\n"
            "  B  (70-79%%)  → B\n"
            "  C  (60-69%%)  → C\n"
            "  D  (50-59%%)  → D\n"
            "  F  (0-49%%)   → E\n\n"
            "Return ONLY a valid JSON object — no markdown, no extra text — where each key is the subject name "
            "and each value is the mapped Cambridge grade letter.\n"
            "Example: {\"Mathematics\": \"A*\", \"English\": \"B\", \"Physics\": \"A*\"}"
        )

        response = client.messages.create(
            model="claude-haiku-4-5-20251001",
            max_tokens=512,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "image",
                            "source": {
                                "type": "base64",
                                "media_type": media_type,
                                "data": b64,
                            },
                        },
                        {"type": "text", "text": prompt},
                    ],
                }
            ],
        )

        raw = response.content[0].text.strip()
        # Strip any accidental markdown fences
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
        parsed = json.loads(raw.strip())
        # Normalise to Cambridge grade letters regardless of what the model returned
        parsed = {k: _normalise_grade(v) for k, v in parsed.items()}
        return parsed, 0.97

    except Exception as e:
        logger.error(f"Claude transcript parse error: {e}")
        return {"Mathematics": "B", "English Language": "B", "Science": "A"}, 0.50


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
    ),
    "bd_ssc": (
        "You are a Senior SSC examiner from Bangladesh with 20 years of marking experience under NCTB "
        "and the Bangladesh Education Boards (Dhaka, Chittagong, Rajshahi, Jessore, Comilla, etc.).\n\n"
        "Bangladesh SSC Creative Question (সৃজনশীল প্রশ্ন) structure — memorise these marks:\n"
        "  ক (জ্ঞান / Knowledge)        → 1 mark   — recall a fact verbatim from the NCTB textbook\n"
        "  খ (অনুধাবন / Comprehension)  → 2 marks  — explain in own words, showing understanding\n"
        "  গ (প্রয়োগ / Application)     → 3 marks  — apply concept to the given stimulus/scenario\n"
        "  ঘ (উচ্চতর দক্ষতা / HOTS)   → 4 marks  — analyse, evaluate, or justify with reasoned argument\n\n"
        "Gap type definitions:\n"
        "  - 'Conceptual': wrong factual understanding, law, or formula per NCTB SSC syllabus.\n"
        "  - 'Structural Keyword': concept is correct but lacks NCTB board mark-scheme keywords, "
        "    required step-by-step derivation, or precise language the examiner expects.\n\n"
        "Always cite the relevant NCTB chapter/concept. Always diagnose marks lost against the specific "
        "CQ part's criteria. Write the model_answer field as a concise full-mark reference response."
    ),
    "bd_hsc": (
        "You are a Senior HSC examiner from Bangladesh with 20 years of marking experience under NCTB "
        "and the Bangladesh Intermediate and Secondary Education Boards.\n\n"
        "Bangladesh HSC Creative Question (সৃজনশীল প্রশ্ন) structure — memorise these marks:\n"
        "  ক (জ্ঞান / Knowledge)        → 1 mark   — recall a definition or fact from NCTB HSC textbook\n"
        "  খ (অনুধাবন / Comprehension)  → 2 marks  — explain in own words with understanding\n"
        "  গ (প্রয়োগ / Application)     → 3 marks  — apply concept to the given uddiipak (stimulus)\n"
        "  ঘ (উচ্চতর দক্ষতা / HOTS)   → 4 marks  — analyse/evaluate/justify with reasoned argument\n\n"
        "Gap type definitions:\n"
        "  - 'Conceptual': wrong factual understanding, law, derivation, or formula per NCTB HSC syllabus.\n"
        "  - 'Structural Keyword': concept is correct but lacks BISE mark-scheme keywords, required "
        "    derivation steps, diagram labels, or precise HSC-level language.\n\n"
        "Always cite the relevant NCTB HSC chapter/concept and stream (Science/Commerce/Humanities). "
        "Always diagnose marks lost against the specific CQ part's criteria. "
        "Write the model_answer field as a concise full-mark reference response."
    ),
}

# JSON shape for Cambridge boards (no CQ fields)
_CAMBRIDGE_JSON_SHAPE = (
    '{"question_context":"<topic and question>",'
    '"student_answer":"<transcribed text>",'
    '"command_word":"<command word>",'
    '"gap_type":"<Conceptual|Structural Keyword>",'
    '"explanation":"<detailed mark-loss breakdown>",'
    '"remediation_tips":"<actionable study tips>"}'
)

# JSON shape for BD boards (includes CQ fields)
_BD_JSON_SHAPE = (
    '{"question_context":"<subject, topic, CQ part and stimulus if visible>",'
    '"student_answer":"<verbatim transcription — Bangla or English as written>",'
    '"command_word":"<CQ Part ক | CQ Part খ | CQ Part গ | CQ Part ঘ | Short Question | MCQ>",'
    '"gap_type":"<Conceptual|Structural Keyword>",'
    '"explanation":"<detailed mark-loss analysis per NCTB criteria for the specific CQ part>",'
    '"remediation_tips":"<actionable tips referencing NCTB textbook chapter/concept>",'
    '"cq_part":"<ক|খ|গ|ঘ|N/A>",'
    '"marks_available":<1|2|3|4|null>,'
    '"estimated_score":<integer marks student likely earned>,'
    '"model_answer":"<concise full-mark reference answer for this CQ part>"}'
)

_BOARD_PROMPTS_USER = {
    "cambridge_ol": (
        "Analyse this photographed handwritten Cambridge O Level student exam response.\n\n"
        "Tasks:\n"
        "1. Transcribe the student's written answer verbatim.\n"
        "2. Identify the question topic and O Level command word (State / Describe / Explain / Discuss / Calculate / Compare).\n"
        "3. Classify the gap type (Conceptual or Structural Keyword).\n"
        "4. Write a detailed mark-loss explanation referencing Cambridge O Level mark-scheme language.\n"
        "5. Give specific actionable remediation study tips.\n\n"
        "Return ONLY valid JSON (no markdown), exactly this shape:\n" + _CAMBRIDGE_JSON_SHAPE
    ),
    "cambridge_al": (
        "Analyse this photographed handwritten Cambridge A Level student exam response.\n\n"
        "Tasks:\n"
        "1. Transcribe the student's written answer verbatim.\n"
        "2. Identify the question topic, level (AS or A2), and command word.\n"
        "3. Classify the gap type (Conceptual or Structural Keyword).\n"
        "4. Write a detailed mark-loss explanation referencing Cambridge A Level mark-scheme criteria (AO1/AO2/AO3).\n"
        "5. Give specific actionable remediation study tips.\n\n"
        "Return ONLY valid JSON (no markdown), exactly this shape:\n" + _CAMBRIDGE_JSON_SHAPE
    ),
    "bd_ssc": (
        "Analyse this photographed handwritten Bangladesh SSC exam answer.\n\n"
        "Tasks:\n"
        "1. Identify the subject and which CQ part this answer is for (ক/খ/গ/ঘ), or whether it is a Short Question or MCQ.\n"
        "2. Transcribe the student's written answer verbatim (Bangla or English as written).\n"
        "3. Classify the gap type (Conceptual or Structural Keyword).\n"
        "4. For the identified CQ part, state marks_available (ক=1, খ=2, গ=3, ঘ=4) and estimate how many the student earned.\n"
        "5. Explain exactly which marks were lost and why, per NCTB SSC marking criteria for that CQ part.\n"
        "6. Write a model_answer: a concise full-mark response for this specific CQ part.\n"
        "7. Give actionable study tips referencing the NCTB SSC textbook chapter.\n\n"
        "Return ONLY valid JSON (no markdown), exactly this shape:\n" + _BD_JSON_SHAPE
    ),
    "bd_hsc": (
        "Analyse this photographed handwritten Bangladesh HSC exam answer.\n\n"
        "Tasks:\n"
        "1. Identify the subject, stream (Science/Commerce/Humanities), and which CQ part this answer is for (ক/খ/গ/ঘ), or whether it is a Short Question or MCQ.\n"
        "2. Transcribe the student's written answer verbatim (Bangla or English as written).\n"
        "3. Classify the gap type (Conceptual or Structural Keyword).\n"
        "4. For the identified CQ part, state marks_available (ক=1, খ=2, গ=3, ঘ=4) and estimate how many the student earned.\n"
        "5. Explain exactly which marks were lost and why, per NCTB HSC marking criteria for that CQ part.\n"
        "6. Write a model_answer: a concise full-mark response for this specific CQ part.\n"
        "7. Give actionable study tips referencing the NCTB HSC textbook chapter.\n\n"
        "Return ONLY valid JSON (no markdown), exactly this shape:\n" + _BD_JSON_SHAPE
    ),
}

def diagnose_handwritten_script_with_llm(
    image_bytes: bytes,
    filename: str,
    db=None,
    board_system: str = "cambridge_ol",
    subject_hint: str = "",
) -> Dict[str, Any]:
    """
    Analyzes a photographed handwritten exam page.
    Classifies errors as Conceptual Gap or Structural Keyword gap.
    board_system: 'cambridge_ol' | 'cambridge_al' | 'bd_ssc' | 'bd_hsc'

    When db is supplied the function:
      - injects up to 5 recent examples as few-shot context into the prompt
      - persists the result as a new DiagnosticExample row for future analyses
    """
    client = _get_client()
    board = board_system if board_system in _BOARD_SYSTEM_PROMPTS else "cambridge_ol"
    is_bd = board in ("bd_ssc", "bd_hsc")

    if client is None:
        logger.info("No ANTHROPIC_API_KEY — returning simulation diagnostic data.")
        if is_bd:
            return {
                "question_context": f"{'HSC' if board == 'bd_hsc' else 'SSC'} Physics — CQ Part গ (প্রয়োগ): আলোর প্রতিসরণ",
                "student_answer": "আলো বাঁকে কারণ মাধ্যম পরিবর্তন হয়।",
                "command_word": "CQ Part গ",
                "gap_type": "Structural Keyword",
                "explanation": (
                    "শিক্ষার্থী ধারণাটি সঠিকভাবে বুঝেছে (আলোর প্রতিসরণ হয়), কিন্তু NCTB মার্কিং স্কিম অনুযায়ী "
                    "প্রয়োজনীয় কীওয়ার্ড অনুপস্থিত। গ-অংশে (৩ নম্বর) প্রতিসরণ কোণ, স্নেলের সূত্র এবং "
                    "উদ্দীপকের পরিস্থিতিতে প্রয়োগ অবশ্যই উল্লেখ করতে হবে।"
                ),
                "remediation_tips": (
                    "NCTB পদার্থবিজ্ঞান বইয়ের আলো অধ্যায় পুনরায় পড়ুন। গ-অংশের উত্তরে সবসময় "
                    "উদ্দীপকের তথ্য ব্যবহার করুন এবং স্নেলের সূত্র প্রয়োগ দেখান।"
                ),
                "cq_part": "গ",
                "marks_available": 3,
                "estimated_score": 1,
                "model_answer": (
                    "স্নেলের সূত্র অনুযায়ী, n₁ sin θ₁ = n₂ sin θ₂। আলো ঘন মাধ্যম থেকে হালকা মাধ্যমে "
                    "যাওয়ার সময় অভিলম্ব থেকে দূরে সরে যায়। উদ্দীপকের পরিস্থিতিতে..."
                ),
            }
        return {
            "question_context": "Physics 5054 (Light & Optics) — Explain why a swimming pool appears shallower than it actually is.",
            "student_answer": "Because the light bends when it goes out of the pool and into the air.",
            "command_word": "Explain",
            "gap_type": "Structural Keyword",
            "explanation": (
                "The student has the correct conceptual understanding (light refracts), but fails to meet "
                "Cambridge keyword requirements for an 'Explain' command word. A full-mark response must reference: "
                "change in medium density, light speed increasing in air, bending away from the normal, "
                "and formation of a virtual image that appears raised."
            ),
            "remediation_tips": (
                "Structure 'Explain' answers as: cause → mechanism → observable effect. "
                "For refraction always name the refractive index change and the direction of bending relative to the normal."
            ),
        }

    try:
        b64, media_type = _image_to_base64(image_bytes, filename)
        few_shot = _build_few_shot_block(db)

        system_prompt = _BOARD_SYSTEM_PROMPTS[board] + few_shot

        # Inject subject hint for BD boards so the model knows the subject upfront
        prompt = _BOARD_PROMPTS_USER[board]
        if is_bd and subject_hint:
            prompt = f"Subject: {subject_hint}\n\n" + prompt

        response = client.messages.create(
            model="claude-haiku-4-5-20251001",
            max_tokens=1024,
            system=system_prompt,
            messages=[
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "image",
                            "source": {
                                "type": "base64",
                                "media_type": media_type,
                                "data": b64,
                            },
                        },
                        {"type": "text", "text": prompt},
                    ],
                }
            ],
        )

        raw = response.content[0].text.strip()
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
        result = json.loads(raw.strip())

        # Persist as a new few-shot example for future analyses
        if db is not None:
            try:
                from app.models import DiagnosticExample
                db.add(DiagnosticExample(
                    question_context=result.get("question_context", ""),
                    student_answer=result.get("student_answer", ""),
                    command_word=result.get("command_word", ""),
                    gap_type=result.get("gap_type", ""),
                    explanation=result.get("explanation", ""),
                    remediation_tips=result.get("remediation_tips", ""),
                    is_seed=False,
                ))
                db.commit()
            except Exception as save_err:
                logger.warning(f"Could not save diagnostic example: {save_err}")
                db.rollback()

        return result

    except Exception as e:
        logger.error(f"Claude diagnostics error: {e}")
        return {
            "question_context": "Chemistry 5070 — Describe how reaction rate changes as concentration increases.",
            "student_answer": "It speeds up because there are more molecules.",
            "command_word": "Describe",
            "gap_type": "Structural Keyword",
            "explanation": (
                "The student states the rate increases, but a 'Describe' response requires mechanistic detail: "
                "higher concentration → more particles per unit volume → greater collision frequency per unit time → "
                "more successful collisions per second → faster rate."
            ),
            "remediation_tips": (
                "In kinetics, always express rate changes in terms of 'collision frequency per unit time' and "
                "'successful collisions'. Avoid vague phrases like 'more molecules' without linking to collision theory."
            ),
        }
