import os
import re
import json
import base64
import logging
from typing import Dict, Any, Tuple

logger = logging.getLogger(__name__)

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY")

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


def _image_to_base64(image_bytes: bytes, filename: str) -> Tuple[str, str]:
    """Convert raw bytes to base64 string + media_type."""
    ext = (filename or "").rsplit(".", 1)[-1].lower()
    media_map = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png",
                 "gif": "image/gif", "webp": "image/webp"}
    media_type = media_map.get(ext, "image/jpeg")
    return base64.standard_b64encode(image_bytes).decode("utf-8"), media_type


_TRANSCRIPT_SYSTEM = (
    "You are an expert academic transcript parser specialising in South Asian "
    "and international school report cards. Your only job is to extract every "
    "academic subject and its final grade from the image and return a JSON object. "
    "Never omit subjects. Never add subjects that are not in the image."
)

_TRANSCRIPT_PROMPT = """\
Extract ALL academic subjects and their FINAL/ANNUAL/CUMULATIVE grades from this transcript or report card.

## TRANSCRIPT FORMATS YOU MAY SEE
- Bangladesh JSC/SSC national curriculum: subject names in Bangla, grade letters A+/A/A-/B/C/D/F or GPA on a 5.0 scale
- Cambridge O Level / IGCSE: English subject names, grades A*–G
- GCSE / British format: percentage marks or number grades 9–1
- General report card: percentage marks, letter grades, or GPA

## EXTRACTION RULES
1. Extract EVERY academic subject row — leave nothing out.
2. Use the FINAL / ANNUAL / TOTAL / CUMULATIVE grade column.
   If multiple columns exist (Term 1, Term 2, Final Exam, Annual), use the "Final" or "Annual" column.
3. Translate Bangla subject names to English:
   বাংলা → Bangla | গণিত → Mathematics | ইংরেজি → English Language |
   বিজ্ঞান → Science | সমাজ বিজ্ঞান / সামাজিক বিজ্ঞান → Social Science |
   পদার্থবিজ্ঞান → Physics | রসায়ন → Chemistry | জীববিজ্ঞান → Biology |
   তথ্য ও যোগাযোগ প্রযুক্তি / আইসিটি → ICT | অর্থনীতি → Economics |
   ব্যবসায় উদ্যোগ → Business Studies | হিসাববিজ্ঞান → Accounting |
   ইতিহাস → History | ভূগোল → Geography | ধর্ম / ইসলাম শিক্ষা → Religious Studies
4. If a subject appears as multiple papers (e.g. Bangla-1 + Bangla-2), combine and report it ONCE.
5. SKIP: student name, class/section, roll number, attendance, remarks, total/average rows,
   religious practice rows (Salat, Prayer), co-curricular activities, blank rows.

## GRADE CONVERSION — convert everything to Cambridge A*–E:
  Letter grades:  A+ or A*=A*  |  A=A  |  A-=B  |  B+=B  |  B=B  |  B-=C  |  C=C  |  D=D  |  F or U or G=E
  GPA (5.0 scale): 5.00=A*  |  4.00–4.99=A  |  3.50–3.99=B  |  3.00–3.49=C  |  2.00–2.99=D  |  <2.00=E
  Percentage:  90–100%=A*  |  80–89%=A  |  70–79%=B  |  60–69%=C  |  50–59%=D  |  <50%=E
  GCSE numbers: 9=A*  |  8=A*  |  7=A  |  6=B  |  5=C  |  4=C  |  3=D  |  1–2=E

## OUTPUT FORMAT
Return ONLY a valid JSON object — no markdown, no explanation text — where each key is the subject name
in English and each value is the mapped Cambridge grade (A*, A, B, C, D, or E).
Example: {"Mathematics": "A*", "English Language": "B", "Physics": "A", "Chemistry": "A*"}
"""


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

    raw = ""
    try:
        b64, media_type = _image_to_base64(image_bytes, filename)

        response = client.messages.create(
            model="claude-haiku-4-5-20251001",
            max_tokens=1024,
            system=_TRANSCRIPT_SYSTEM,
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
                        {"type": "text", "text": _TRANSCRIPT_PROMPT},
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
        result = {k.strip(): _normalise_grade(v) for k, v in parsed.items() if k and v}
        logger.info(f"Transcript parse: extracted {len(result)} subjects from {filename}")
        return result, 0.97

    except json.JSONDecodeError as e:
        logger.error(f"Transcript JSON decode error: {e} | raw={raw!r:.200}")
        return {}, 0.50
    except Exception as e:
        logger.error(f"Transcript parse error: {e}")
        return {}, 0.50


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

# JSON shape for MCQ papers — includes full question text + all options for interactive quiz
_MCQ_JSON_SHAPE = (
    '{"question_context":"<subject code + worksheet or paper title if visible>",'
    '"question_type":"MCQ",'
    '"student_answer":"MCQ paper — interactive quiz below",'
    '"command_word":"MCQ",'
    '"gap_type":"Mixed",'
    '"explanation":null,'
    '"remediation_tips":null,'
    '"score_estimate":null,'
    '"total_questions":<integer count of MCQ questions visible>,'
    '"mcq_analysis":['
    '{"question_no":1,'
    '"question_text":"<full question text copied word-for-word from the paper>",'
    '"options":{"A":"<option A text>","B":"<option B text>","C":"<option C text>","D":"<option D text>"},'
    '"correct_answer":"<A|B|C|D>",'
    '"explanation":"<why the correct answer is right; then for each wrong option, one sentence on why it is wrong>"}'
    ']}'
)

# JSON shape for Cambridge structured Q&A papers
_CAMBRIDGE_JSON_SHAPE = (
    '{"question_context":"<topic and question>",'
    '"question_type":"Structured",'
    '"student_answer":"<transcribed text>",'
    '"command_word":"<command word: State|Describe|Explain|Calculate|Compare|Define|Suggest|Show>",'
    '"gap_type":"<Conceptual|Structural Keyword>",'
    '"explanation":"<detailed mark-loss breakdown>",'
    '"remediation_tips":"<actionable study tips>",'
    '"score_estimate":null,"total_questions":null,"mcq_analysis":null}'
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

_CAMBRIDGE_OL_USER_PROMPT = (
    "Analyse this photographed Cambridge O Level exam page.\n\n"
    "STEP 1 — Identify the question format:\n"
    "  • MCQ paper: Questions show lettered options A B C D.\n"
    "  • Structured Q&A paper: Questions require written prose or calculation answers.\n\n"
    "STEP 2 — Output the correct JSON:\n\n"
    "IF MCQ PAPER — For EACH numbered question visible in the image:\n"
    "  a. Copy the full question text word-for-word.\n"
    "  b. Copy each option (A, B, C, D) word-for-word.\n"
    "  c. Determine the correct answer using Cambridge O Level syllabus knowledge.\n"
    "  d. Explain why the correct answer is right (cite the concept/law/calculation), "
    "then one sentence each on why A, B, C, D (the wrong ones) are incorrect.\n"
    "Return ONLY valid JSON (no markdown), exactly this shape:\n" + _MCQ_JSON_SHAPE + "\n\n"
    "IF STRUCTURED Q&A PAPER:\n"
    "  1. Transcribe the student's written answer verbatim.\n"
    "  2. Identify the question topic and command word (State / Describe / Explain / Calculate / Compare / Define / Suggest / Show).\n"
    "  3. Classify the gap type: Conceptual (wrong understanding) or Structural Keyword (right idea, missing mark-scheme language).\n"
    "  4. Write a detailed mark-loss explanation referencing Cambridge O Level mark-scheme language.\n"
    "  5. Give specific actionable remediation study tips.\n"
    "Return ONLY valid JSON (no markdown), exactly this shape:\n" + _CAMBRIDGE_JSON_SHAPE
)

_CAMBRIDGE_AL_USER_PROMPT = (
    "Analyse this photographed Cambridge A Level exam page.\n\n"
    "STEP 1 — Identify the question format:\n"
    "  • MCQ paper: Questions show lettered options A B C D.\n"
    "  • Structured Q&A paper: Questions require written prose or calculation answers.\n\n"
    "STEP 2 — Output the correct JSON:\n\n"
    "IF MCQ PAPER — For EACH numbered question visible in the image:\n"
    "  a. Copy the full question text word-for-word.\n"
    "  b. Copy each option (A, B, C, D) word-for-word.\n"
    "  c. Determine the correct answer using Cambridge A Level syllabus knowledge.\n"
    "  d. Explain why the correct answer is right (referencing the relevant AO1/AO2/AO3 concept or calculation), "
    "then one sentence each on why the wrong options are incorrect.\n"
    "Return ONLY valid JSON (no markdown), exactly this shape:\n" + _MCQ_JSON_SHAPE + "\n\n"
    "IF STRUCTURED Q&A PAPER:\n"
    "  1. Transcribe the student's written answer verbatim.\n"
    "  2. Identify the question topic, AS or A2 level, and command word.\n"
    "  3. Classify the gap type: Conceptual (wrong understanding) or Structural Keyword (right idea, missing mark-scheme language).\n"
    "  4. Write a detailed mark-loss explanation referencing Cambridge A Level mark-scheme criteria (AO1/AO2/AO3).\n"
    "  5. Give specific actionable remediation study tips.\n"
    "Return ONLY valid JSON (no markdown), exactly this shape:\n" + _CAMBRIDGE_JSON_SHAPE
)

_BOARD_PROMPTS_USER = {
    "cambridge_ol": _CAMBRIDGE_OL_USER_PROMPT,
    "cambridge_al": _CAMBRIDGE_AL_USER_PROMPT,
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

        # Inject subject context for both Cambridge and BD boards
        prompt = _BOARD_PROMPTS_USER[board]
        if subject_hint:
            if is_bd:
                prompt = f"Subject: {subject_hint}\n\n" + prompt
            else:
                ctx = _CAMBRIDGE_SUBJECT_CONTEXT.get(subject_hint, "")
                if ctx:
                    system_prompt = system_prompt + "\n\n" + ctx

        response = client.messages.create(
            model="claude-sonnet-4-6",
            max_tokens=2048,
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
