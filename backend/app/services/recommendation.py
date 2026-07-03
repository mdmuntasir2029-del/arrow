from sqlalchemy.orm import Session
from typing import List, Dict
from app.models import Subject, SubjectPrerequisite
from app.schemas import (
    RecommendationRequest, RecommendationResponse, StressBreakdown,
    PrerequisiteAlert, EquivalenceResult, FuturePathwaysMap,
    UniversityGuide, UniversityOption
)

# ── Grade hierarchy ───────────────────────────────────────────────────────────
GRADE_RANK = {"A*": 6, "A": 5, "B": 4, "C": 3, "D": 2, "E": 1, "U": 0}

# UK UCAS Tariff Points (A Level)
UCAS_TARIFF = {"A*": 56, "A": 48, "B": 40, "C": 32, "D": 24, "E": 16, "U": 0}

def _ucas(grade: str) -> int:
    return UCAS_TARIFF.get(grade.upper().strip(), 0)

# Bridge suggestions for common missing A Level subjects
_BRIDGES = {
    "9709": "resitting A Level Mathematics in the next Cambridge session or enrolling in a Science Foundation Year",
    "9702": "completing A Level Physics privately or via a Foundation Year in Engineering",
    "9701": "taking A Level Chemistry in the next exam cycle or a Pre-Medical Foundation Programme",
    "9700": "adding A Level Biology or enrolling in a Healthcare Foundation Year",
    "9618": "completing A Level Computer Science or an intensive coding bootcamp accepted by CS departments",
    "9708": "adding A Level Economics in the next Cambridge session",
}

# ── University requirements database ─────────────────────────────────────────
# Requirements keyed by (career_track, destination_country).
# al_req: list of (code, min_grade) pairs needed at A Level.
# ol_req: list of (name_fragment, min_grade) pairs matched against history.
UNIVERSITY_DB: Dict[str, List[Dict]] = {
    "Engineering|Bangladesh": [
        {
            "name": "BUET",
            "program": "B.Sc. Engineering",
            "notes": "Bangladesh's most competitive engineering institution. Admission via BUET entrance test. A Level holders apply directly.",
            "al_req": [("9709","A"), ("9702","B"), ("9701","B")],
            "ol_strong": ["Mathematics","Physics","Chemistry"],
            "website_url": "https://www.buet.ac.bd",
        },
        {
            "name": "KUET / RUET / CUET",
            "program": "B.Sc. Engineering (Public)",
            "notes": "Public engineering universities with admission tests. Strong A Level science scores improve chances significantly.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "BRAC University / NSU / IUB",
            "program": "B.Sc. Engineering (Private)",
            "notes": "Merit-based private engineering programs with scholarship opportunities for high achievers.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics"],
        },
    ],
    "Engineering|UK": [
        {
            "name": "Oxford / Cambridge / Imperial",
            "program": "MEng Engineering",
            "notes": "Requires A*AA–A*A*A. MAT or PAT entrance test also required. Among the most competitive in the world.",
            "al_req": [("9709","A*"), ("9702","A*")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "Russell Group (UCL / Manchester / Edinburgh)",
            "program": "BEng / MEng Engineering",
            "notes": "Typically require AAA–AAB. Strong research environment and industry links.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "UK Mid-Tier (Sheffield / Nottingham / Bristol)",
            "program": "BEng Engineering",
            "notes": "ABB–BBB entry. Wide range of engineering specialisations. Good graduate employment outcomes.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": [],
        },
    ],
    "Engineering|US": [
        {
            "name": "MIT / Caltech / Stanford",
            "program": "B.S. Engineering",
            "notes": "Holistic admissions. A Level A*/A in Maths and Physics expected. Research, projects and SAT critical.",
            "al_req": [("9709","A*"), ("9702","A*")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "Top 50 US Universities (Purdue / Georgia Tech / Michigan)",
            "program": "B.S. Engineering",
            "notes": "A Level grades evaluated alongside SAT/ACT scores. GPA equivalent mapping used.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": [],
        },
    ],
    "Medicine|Bangladesh": [
        {
            "name": "Dhaka Medical / Chittagong Medical College",
            "program": "MBBS (Public Medical College)",
            "notes": "Admission via national MBBS test (BMDC). A Level holders need Biology A, Chemistry A. Extremely competitive.",
            "al_req": [("9700","A"), ("9701","A"), ("9702","B")],
            "ol_strong": ["Biology","Chemistry","Physics"],
        },
        {
            "name": "BSMMU / Private Medical Colleges",
            "program": "MBBS (Private)",
            "notes": "Private medical colleges accept A Level graduates. Biology and Chemistry are mandatory at grade B or above.",
            "al_req": [("9700","B"), ("9701","B")],
            "ol_strong": ["Biology","Chemistry"],
        },
    ],
    "Medicine|UK": [
        {
            "name": "Oxford / Cambridge Medicine",
            "program": "Bachelor of Medicine (BM BCh / MB BChir)",
            "notes": "Requires A*AA. Chemistry compulsory. Requires BMAT/UCAT + interview. Extremely competitive globally.",
            "al_req": [("9701","A*"), ("9700","A"), ("9702","A")],
            "ol_strong": ["Chemistry","Biology","Physics"],
        },
        {
            "name": "Russell Group Medical Schools (UCL / Kings / Edinburgh)",
            "program": "MBBS / MBChB",
            "notes": "AAA entry. Chemistry compulsory, Biology strongly preferred. UCAT required. Strong personal statement essential.",
            "al_req": [("9701","A"), ("9700","A")],
            "ol_strong": ["Chemistry","Biology"],
        },
        {
            "name": "UK Mid-Tier Medical Schools",
            "program": "MBBS / MBChB",
            "notes": "ABB–AAB entry. Chemistry required. Good option for international students with strong motivation.",
            "al_req": [("9701","B"), ("9700","B")],
            "ol_strong": [],
        },
    ],
    "Computer Science|Bangladesh": [
        {
            "name": "BUET CSE / EEE",
            "program": "B.Sc. CSE / EEE",
            "notes": "Top CS destination in Bangladesh. Math A and strong logical reasoning essential. Entrance test required.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
        {
            "name": "BRAC / NSU / IUB CSE",
            "program": "B.Sc. CSE",
            "notes": "Strong private CS programs. Scholarship opportunities available for top A Level achievers.",
            "al_req": [("9709","B")],
            "ol_strong": ["Mathematics"],
        },
    ],
    "Computer Science|UK": [
        {
            "name": "Oxford / Cambridge / Imperial CS",
            "program": "B.A./M.Eng Computer Science",
            "notes": "A*AA required. Mathematics compulsory. Admission test (MAT/TMUA) required. Elite global outcomes.",
            "al_req": [("9709","A*"), ("9618","A")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
        {
            "name": "Russell Group CS (UCL / Edinburgh / Warwick)",
            "program": "B.Sc. Computer Science",
            "notes": "AAA–AAB. Mathematics strongly preferred or required. Industry placements widely available.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics"],
        },
    ],
    "Business|Bangladesh": [
        {
            "name": "IBA, University of Dhaka",
            "program": "BBA / MBA",
            "notes": "Bangladesh's most prestigious business school. Highly competitive IBA admission test. English and Math critical.",
            "al_req": [("9708","B"), ("9093","B")],
            "ol_strong": ["Economics","English Language","Mathematics"],
            "website_url": "https://www.iba-du.edu",
        },
        {
            "name": "BRAC Business School / NSU BBA",
            "program": "BBA",
            "notes": "Good private business programs. A Level Economics or Business preferred but not mandatory.",
            "al_req": [],
            "ol_strong": ["Economics","Mathematics"],
        },
    ],
    "Business|UK": [
        {
            "name": "LSE / Warwick / Bath Business",
            "program": "B.Sc. Economics / Management",
            "notes": "AAA. Economics and Mathematics A Levels strongly preferred at LSE. Research intensive with strong City links.",
            "al_req": [("9708","A"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
        },
        {
            "name": "Russell Group Business (Manchester / Birmingham / Exeter)",
            "program": "B.Sc. Business / Management",
            "notes": "ABB–AAB. Broad business foundation. Good placement year opportunities.",
            "al_req": [("9708","B")],
            "ol_strong": [],
        },
    ],
    "Law|Bangladesh": [
        {
            "name": "University of Dhaka — Law Faculty",
            "program": "LL.B.",
            "notes": "DU Law is the gold standard for law in Bangladesh. Strong humanities background and English essential.",
            "al_req": [("9093","B")],
            "ol_strong": ["English Language","History"],
        },
        {
            "name": "BRAC / NSU Law Programs",
            "program": "LL.B.",
            "notes": "Private law programs with good bar passage rates. English proficiency critical.",
            "al_req": [],
            "ol_strong": ["English Language"],
        },
    ],
    "Law|UK": [
        {
            "name": "Oxford / Cambridge Law",
            "program": "Bachelor of Civil Law / Law (BA)",
            "notes": "A*AA. No specific A Level subjects required, but essay-based subjects preferred. LNAT required.",
            "al_req": [("9093","A")],
            "ol_strong": ["English Language","History"],
        },
        {
            "name": "Russell Group Law (UCL / King's / Durham)",
            "program": "LL.B.",
            "notes": "AAA–AAB. LNAT required for most. Strong critical thinking and writing skills essential.",
            "al_req": [],
            "ol_strong": ["English Language"],
        },
    ],
    "General|Bangladesh": [
        {
            "name": "University of Dhaka (General Programs)",
            "program": "Various BA / B.Sc.",
            "notes": "Wide range of faculty options based on subject combination and A Level performance.",
            "al_req": [],
            "ol_strong": [],
        },
        {
            "name": "BRAC / NSU / IUB (Liberal Arts)",
            "program": "BA / B.Sc.",
            "notes": "Flexible entry for A Level holders. Good option for students still exploring career paths.",
            "al_req": [],
            "ol_strong": [],
        },
    ],
    # ── Canada ──────────────────────────────────────────────────────────────────
    "Engineering|Canada": [
        {
            "name": "University of Waterloo",
            "program": "B.Eng Engineering",
            "notes": "Ranked #1 in Canada for Engineering/CS. Strong co-op program. A Level Mathematics and Physics required. AIF (Admission Information Form) is critical.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://uwaterloo.ca",
        },
        {
            "name": "University of Toronto / UBC",
            "program": "B.Eng / B.ASc Engineering",
            "notes": "Top-ranked global universities. A Level Maths and Physics at A or above. Competitive cut-offs — high school average equivalent of 90%+ expected.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "McGill University",
            "program": "B.Eng Engineering",
            "notes": "Strong Montreal-based university with global recognition. A Level Maths and Physics at B minimum. Bilingual environment (English + French).",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.mcgill.ca",
        },
    ],
    "Computer Science|Canada": [
        {
            "name": "University of Waterloo CS",
            "program": "B.CS Computer Science",
            "notes": "Arguably the top CS school in Canada — world-class co-op placements at Google/Meta/Amazon. Mathematics A Level near-mandatory. Very competitive.",
            "al_req": [("9709","A*"), ("9618","A")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://uwaterloo.ca",
        },
        {
            "name": "UBC / University of Toronto CS",
            "program": "B.Sc. Computer Science",
            "notes": "Excellent CS programs with strong research and industry connections. A Level Mathematics required at A or above.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics"],
        },
    ],
    "Medicine|Canada": [
        {
            "name": "University of Toronto / McGill Medicine",
            "program": "MD (Doctor of Medicine)",
            "notes": "Most Canadian MD programs require a completed undergraduate degree. A Level Biology and Chemistry at A needed for competitive undergraduate science pathway.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
        },
    ],
    "Business|Canada": [
        {
            "name": "Ivey Business School (UWO) / Rotman (UofT)",
            "program": "HBA / BBA",
            "notes": "Canada's leading business schools. Competitive entry. Mathematics A Level preferred. Strong high school average (90%+) required.",
            "al_req": [("9708","B"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
        },
    ],
    # ── Australia ───────────────────────────────────────────────────────────────
    "Engineering|Australia": [
        {
            "name": "University of Melbourne / UNSW",
            "program": "B.Eng (Honours)",
            "notes": "Group of Eight (Go8) universities — Australia's most prestigious. A Level Maths and Physics required. ATAR equivalent ~95+ expected.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "Monash / Queensland / Adelaide",
            "program": "B.Eng Engineering",
            "notes": "Strong Go8 engineering programs with excellent industry partnerships and graduate employment. A Level Maths required at B+.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
    ],
    "Computer Science|Australia": [
        {
            "name": "University of Melbourne / ANU",
            "program": "B.Sc. Computing",
            "notes": "Top-ranked Australian CS programs. Mathematics A Level required. ANU is particularly strong in cybersecurity and theoretical CS.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
        {
            "name": "UNSW / QUT",
            "program": "B.CS Computer Science",
            "notes": "Strong industry-oriented CS programs in Sydney and Brisbane. Good tech ecosystem placement rates.",
            "al_req": [("9709","B")],
            "ol_strong": ["Mathematics"],
        },
    ],
    "Medicine|Australia": [
        {
            "name": "University of Melbourne / Monash Medicine",
            "program": "MBBS / MD",
            "notes": "Highly competitive graduate-entry and undergraduate medicine. A Level Biology and Chemistry at A* or A. UCAT-ANZ or GAMSAT also required.",
            "al_req": [("9700","A*"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
        },
    ],
    "Business|Australia": [
        {
            "name": "University of Melbourne / UNSW Business",
            "program": "B.Com / BCom",
            "notes": "Highly regarded Australian business programs with strong global alumni networks.",
            "al_req": [("9708","B")],
            "ol_strong": ["Economics","Mathematics"],
        },
    ],
    # ── Singapore ───────────────────────────────────────────────────────────────
    "Engineering|Singapore": [
        {
            "name": "National University of Singapore (NUS)",
            "program": "B.Eng Engineering",
            "notes": "Ranked Asia's top university. Highly competitive. A Level Maths and Physics at A or A*. Strong industry collaboration with global tech firms.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "Nanyang Technological University (NTU)",
            "program": "B.Eng Engineering",
            "notes": "Asia's second-ranked engineering university. Strong focus on applied engineering and sustainability. Maths and Physics at A required.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
        },
    ],
    "Computer Science|Singapore": [
        {
            "name": "NUS School of Computing",
            "program": "B.Comp Computer Science",
            "notes": "Asia's top CS school. Internationally recognised — alumni in top Silicon Valley companies. A Level Mathematics at A*. Very competitive.",
            "al_req": [("9709","A*"), ("9618","A")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
        {
            "name": "NTU College of Computing",
            "program": "B.Eng Computer Engineering",
            "notes": "Strong applied CS and AI programs. Mathematics at A required. Generous scholarship schemes for international students.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics"],
        },
    ],
    "Medicine|Singapore": [
        {
            "name": "NUS Yong Soo Lin School of Medicine",
            "program": "MBBS",
            "notes": "Asia's top medical school. Extremely competitive — Biology and Chemistry at A* expected. Interview and selection tests required.",
            "al_req": [("9700","A*"), ("9701","A*")],
            "ol_strong": ["Biology","Chemistry"],
        },
    ],
    "Business|Singapore": [
        {
            "name": "NUS Business School",
            "program": "B.Biz / BBA",
            "notes": "Asia's top business school with strong global rankings and excellent finance/consulting placement.",
            "al_req": [("9708","A"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
        },
    ],
    # ── Germany ─────────────────────────────────────────────────────────────────
    "Engineering|Germany": [
        {
            "name": "TU Munich / RWTH Aachen",
            "program": "B.Sc. Engineering",
            "notes": "Two of Europe's top engineering universities. Tuition is nearly free (semester contribution ~€100-300). A Level Maths and Physics at B+. German language proficiency (B2) required for German-taught programmes; English-taught programmes available.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "KIT / TU Berlin",
            "program": "B.Sc. Engineering",
            "notes": "Highly regarded German engineering universities with strong research profiles. Multiple English-taught programmes available at undergraduate level.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
    ],
    "Computer Science|Germany": [
        {
            "name": "TU Munich / Saarland University (CS)",
            "program": "B.Sc. Computer Science",
            "notes": "Saarland's CS department is world-renowned for AI research. TU Munich has strong industry CS links. English-taught BSc programmes available. Near-zero tuition.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
    ],
    "Medicine|Germany": [
        {
            "name": "Heidelberg / Charité Berlin Medicine",
            "program": "M.D. (Medizin)",
            "notes": "Germany's top medical institutions. Almost all programmes are German-taught; C1 German required. Near-zero tuition. Admissions via numerus clausus (NC) — equivalent of A*AA typically needed.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
        },
    ],

    # ── Japan ─────────────────────────────────────────────────────────────────
    "Engineering|Japan": [
        {
            "name": "University of Tokyo (UTokyo)",
            "program": "B.Eng / Faculty of Engineering",
            "notes": "Japan's highest-ranked university (QS #28 globally). English-taught PEAK and MERIT programmes available. National university tuition ~¥535,800/year (~$3,500). MEXT Scholarship covers full fees + living allowance. Strong research infrastructure.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "Kyoto University / Tokyo Institute of Technology",
            "program": "B.Eng Engineering",
            "notes": "Kyoto University (QS #38) and Tokyo Tech (QS #58) are world-class engineering universities with growing English-taught programmes. Tokyo Tech's Academy for Global Leadership (AGL) is highly regarded for international students.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "Osaka University / Tohoku University",
            "program": "B.Eng Engineering",
            "notes": "Both are top-10 Japanese universities with English-medium programmes. JASSO scholarships available. Lower tuition than Western counterparts. Strong semiconductor, robotics and materials engineering departments.",
            "al_req": [("9709","B"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
        },
    ],
    "Computer Science|Japan": [
        {
            "name": "University of Tokyo / Tokyo Tech",
            "program": "B.Sc. Computer Science / Information Science",
            "notes": "Top destinations for CS in Japan. UTokyo's PEAK programme and Tokyo Tech's English-medium tracks accept international students. Near-zero tuition at national universities. Strong AI, robotics and systems research.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
        {
            "name": "Waseda University",
            "program": "B.Sc. Computer Science and Engineering",
            "notes": "Leading private university in Tokyo with a fully English-medium School of International Liberal Studies. Tuition ~¥1.4M/year. Waseda offers merit scholarships covering 50–100% of fees. Strong industry links with Sony, NEC, Fujitsu.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
    ],
    "Medicine|Japan": [
        {
            "name": "UTokyo / Kyoto Medical School",
            "program": "M.D. Medicine (6 years)",
            "notes": "Japan's most prestigious medical schools. All programmes are Japanese-taught; N2/N1 Japanese proficiency required. National Medical University admission is extremely competitive. MEXT Scholarship covers all fees for qualifying international students. Very low crime, world-class hospitals.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
        },
    ],
    "Business|Japan": [
        {
            "name": "Hitotsubashi University / Keio University",
            "program": "B.Com / B.B.A.",
            "notes": "Hitotsubashi is Japan's premier business/economics university. Keio is Japan's top private university for business. English-taught programmes at Keio's Faculty of Policy Management available. Strong corporate recruitment networks domestically and regionally.",
            "al_req": [("9708","B"), ("9609","C")],
            "ol_strong": ["Economics","Mathematics"],
        },
    ],

    # ── South Korea ───────────────────────────────────────────────────────────
    "Engineering|South Korea": [
        {
            "name": "KAIST (Korea Advanced Institute of Science & Technology)",
            "program": "B.Sc. Engineering",
            "notes": "South Korea's #1 science/tech university (QS #65 globally). Fully English-taught undergraduate programmes. Tuition ~₩7M/year (~$5,200). KAIST Scholarship covers full tuition + ₩3.5M/semester stipend. Outstanding STEM research facilities.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "Seoul National University (SNU)",
            "program": "B.Eng Engineering",
            "notes": "South Korea's most prestigious university (QS #33 globally). Competitive admissions. Korean Government Scholarship Program (KGSP) covers full tuition + monthly stipend + Korean language training. English-medium courses expanding rapidly.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "POSTECH / UNIST",
            "program": "B.Sc. Engineering",
            "notes": "POSTECH (QS #136) is a highly selective research university in Pohang. UNIST focuses on science/technology in Ulsan. Both offer scholarships for international students. Very strong industry connections with Samsung, LG, POSCO.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
    ],
    "Computer Science|South Korea": [
        {
            "name": "KAIST / SNU Computer Science",
            "program": "B.Sc. Computer Science",
            "notes": "KAIST's CS and AI programmes are world-ranked. SNU's Department of Computer Science and Engineering is highly competitive. KGSP scholarship for SNU; KAIST Scholarship available. Strong AI and semiconductor R&D ecosystem.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
        {
            "name": "Yonsei University",
            "program": "B.Sc. Computer Science",
            "notes": "Part of the prestigious SKY university group. Yonsei's Underwood International College offers fully English-medium degrees. Tuition ~₩8M/year. Merit scholarships available. Strong fintech and startup ecosystem in Seoul.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
    ],
    "Medicine|South Korea": [
        {
            "name": "Seoul National University / Yonsei Medicine",
            "program": "M.D. Medicine (6 years)",
            "notes": "South Korea's top medical schools. SNU Hospital and Severance Hospital (Yonsei) are tertiary care centres. Most instruction in Korean; Korean language proficiency strongly recommended. KGSP covers full costs for qualifying international students.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
        },
    ],
    "Business|South Korea": [
        {
            "name": "SNU / Yonsei / Korea University (SKY)",
            "program": "B.B.A. / B.Com Business Administration",
            "notes": "SKY universities dominate Korean corporate recruiting. Yonsei and Korea University both have large international programmes. English-medium tracks available. Tuition ~₩6-8M/year. KGSP and institutional scholarships offered.",
            "al_req": [("9708","B"), ("9609","C")],
            "ol_strong": ["Economics","Mathematics"],
        },
    ],

    # ── New Zealand ───────────────────────────────────────────────────────────
    "Engineering|New Zealand": [
        {
            "name": "University of Auckland",
            "program": "B.Eng (Hons) Engineering",
            "notes": "New Zealand's #1 university (QS #68 globally). Strong engineering programmes in Civil, Mechanical, Electrical, Biomedical. International tuition ~NZD 38,000/year. NZ Development Scholarship and University of Auckland International Scholarships available. Post-Study Work Visa up to 3 years.",
            "al_req": [("9709","B"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "University of Canterbury / Victoria University Wellington",
            "program": "B.Eng (Hons) Engineering",
            "notes": "Canterbury is renowned for its earthquake engineering and software engineering programmes. Victoria Wellington excels in computer and network engineering. International tuition ~NZD 32,000-36,000/year. Strong practical focus and industry placement programmes.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
        },
    ],
    "Computer Science|New Zealand": [
        {
            "name": "University of Auckland / Victoria University Wellington",
            "program": "B.Sc. Computer Science",
            "notes": "University of Auckland's Faculty of Science is NZ's highest ranked CS programme. Victoria's School of Engineering and Computer Science is particularly strong in AI and software. Both qualify for the Post-Study Work Visa (up to 3 years). International tuition ~NZD 32,000-38,000/year.",
            "al_req": [("9709","C"), ("9618","C")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
    ],
    "Medicine|New Zealand": [
        {
            "name": "University of Auckland / University of Otago",
            "program": "M.B.Ch.B. Medicine (6 years)",
            "notes": "Only two medical schools in New Zealand; both are highly regarded internationally. Extremely competitive admissions; entry via Health Sciences First Year (Auckland) or First Year Health Sciences (Otago). International tuition ~NZD 90,000/year. Graduates eligible for NZ Medical Council registration.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
        },
    ],
    "Business|New Zealand": [
        {
            "name": "University of Auckland Business School",
            "program": "B.Com / B.B.A.",
            "notes": "AACSB and EQUIS double-accredited. Strong finance and marketing programmes. International tuition ~NZD 35,000/year. Multiple merit scholarships available for international students. Post-Study Work Visa permits 1-3 years work experience after graduation.",
            "al_req": [("9708","C"), ("9609","C")],
            "ol_strong": ["Economics","Mathematics"],
        },
        {
            "name": "Victoria University / Massey University",
            "program": "B.Com Business",
            "notes": "Victoria's business school is strong in public policy, economics and finance. Massey University's business programmes have strong agribusiness and entrepreneurship tracks. Lower tuition than Auckland (~NZD 28,000-32,000/year).",
            "al_req": [("9708","D"), ("9609","D")],
            "ol_strong": ["Economics"],
        },
    ],

    # ── Malaysia ──────────────────────────────────────────────────────────────
    "Engineering|Malaysia": [
        {
            "name": "Universiti Malaya (UM) / UTM",
            "program": "B.Eng Engineering",
            "notes": "UM (QS #65) is Malaysia's top university. UTM is the premier engineering institution. Both accept A Level holders directly. Affordable international tuition ~RM 18,000–30,000/year. Petronas and government scholarships available.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "Monash University Malaysia / Heriot-Watt Malaysia",
            "program": "B.Eng Engineering",
            "notes": "Internationally franchised campuses awarding globally recognised degrees. English-medium throughout. Tuition ~RM 40,000–55,000/year. Strong graduate employment in Malaysia's manufacturing and oil-and-gas sectors.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "Taylor's University / Asia Pacific University (APU)",
            "program": "B.Eng Engineering",
            "notes": "APU is ranked among the world's top young universities with 130+ nationalities on campus. Taylor's has strong UK dual-award links. Tuition ~RM 28,000–38,000/year. Good scholarships for A Level high achievers.",
            "al_req": [("9709","C")],
            "ol_strong": ["Mathematics"],
        },
    ],
    "Computer Science|Malaysia": [
        {
            "name": "Universiti Malaya (UM) / Universiti Putra Malaysia (UPM)",
            "program": "B.Sc. Computer Science",
            "notes": "UM's Faculty of Computer Science is Malaysia's highest ranked. Affordable public university tuition. Strong links with Malaysia's Digital Economy initiative and MSC Malaysia tech corridor.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
        {
            "name": "APU / Sunway University / Taylor's University",
            "program": "B.Sc. Computer Science / Software Engineering",
            "notes": "Leading private CS programs with high graduate employment. APU offers UK dual-award degrees from Staffordshire University. Tuition ~RM 28,000–38,000/year. Strong internship pipeline to multinationals in Cyberjaya tech hub.",
            "al_req": [("9709","C")],
            "ol_strong": ["Mathematics"],
        },
    ],
    "Medicine|Malaysia": [
        {
            "name": "Universiti Malaya (UM) / UKM Medicine",
            "program": "MBBS (5 years)",
            "notes": "UM Medicine is QS top 100 for Clinical Medicine. UKM has excellent clinical training facilities. A Level Biology and Chemistry at A required. Very competitive for international applicants. Tuition ~RM 18,000/year (public).",
            "al_req": [("9700","A"), ("9701","A"), ("9702","B")],
            "ol_strong": ["Biology","Chemistry","Physics"],
        },
        {
            "name": "RCSI & UCD Malaysia / Monash Malaysia Medicine",
            "program": "MBBS (5 years)",
            "notes": "RCSI Malaysia's Irish-affiliated MBBS is recognised worldwide. Monash Malaysia awards the same degree as its Australian campus. Tuition ~RM 100,000–150,000 total. A Level Biology and Chemistry at B required.",
            "al_req": [("9700","B"), ("9701","B")],
            "ol_strong": ["Biology","Chemistry"],
        },
    ],
    "Business|Malaysia": [
        {
            "name": "Universiti Malaya / UITM Business",
            "program": "BBA / B.Acc Business Administration",
            "notes": "UM's Faculty of Business and Economics is Malaysia's most prestigious. UITM is Southeast Asia's largest university. Low public university tuition (~RM 8,000–15,000/year).",
            "al_req": [("9708","C"), ("9709","C")],
            "ol_strong": ["Economics","Mathematics"],
        },
        {
            "name": "Sunway University / Taylor's University Business",
            "program": "BBA / B.Com",
            "notes": "Sunway partners with Lancaster University (UK) for dual-award degrees. Taylor's offers strong ACCA and CFA pathways. Both have excellent corporate links in Malaysia's growing financial sector.",
            "al_req": [],
            "ol_strong": ["Economics","Mathematics"],
        },
    ],
    "Law|Malaysia": [
        {
            "name": "Universiti Malaya (UM) Law Faculty",
            "program": "LL.B.",
            "notes": "Malaysia's most prestigious law school, producing graduates for the Malaysian Bar and regional legal markets. English-medium. A Level English Language strongly recommended.",
            "al_req": [("9093","B")],
            "ol_strong": ["English Language","History"],
        },
    ],
    "General|Malaysia": [
        {
            "name": "Universiti Malaya / UKM / USM",
            "program": "Various B.Sc. / B.A.",
            "notes": "Malaysia's top public universities offer broad arts and science degrees at highly affordable tuition. All are English-medium for most programmes. Strong campus life and graduate networks.",
            "al_req": [],
            "ol_strong": [],
        },
    ],

    # ── UAE ───────────────────────────────────────────────────────────────────
    "Engineering|UAE": [
        {
            "name": "Khalifa University / UAEU",
            "program": "B.Sc. Engineering",
            "notes": "Khalifa University (QS #196) is Abu Dhabi's top research university with full scholarships for high achievers. UAEU is the national university. English-medium. Strong links with ADNOC, Mubadala, and Abu Dhabi's aerospace sector.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "American University of Sharjah (AUS) / Abu Dhabi University",
            "program": "B.Sc. Engineering",
            "notes": "AUS is ABET-accredited offering US-style engineering degrees. ADU has strong industry links in the Gulf construction and energy sectors. English-medium. Tuition ~AED 40,000–65,000/year.",
            "al_req": [("9709","B"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "Heriot-Watt Dubai / University of Wollongong Dubai",
            "program": "B.Eng Engineering",
            "notes": "British- and Australian-franchised campuses in Dubai offering globally recognised degrees. Strong graduate employment in UAE's infrastructure and technology sectors. Tuition ~AED 48,000–60,000/year.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics"],
        },
    ],
    "Computer Science|UAE": [
        {
            "name": "Khalifa University / NYU Abu Dhabi (NYUAD)",
            "program": "B.Sc. Computer Science",
            "notes": "NYUAD is one of the world's most selective universities with a full-need scholarship policy. Khalifa's CS and AI programs are strong. Both English-medium and internationally recognised. Very competitive admissions.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
        {
            "name": "AUS / University of Sharjah / American University in Dubai (AUD)",
            "program": "B.Sc. Computer Science",
            "notes": "US-accredited CS programmes in a fast-growing tech market. Dubai Silicon Oasis provides strong internship opportunities. Tuition ~AED 38,000–55,000/year. Merit scholarships available for A Level high achievers.",
            "al_req": [("9709","C"), ("9618","C")],
            "ol_strong": ["Mathematics"],
        },
    ],
    "Medicine|UAE": [
        {
            "name": "UAE University College of Medicine / Mohammed Bin Rashid University",
            "program": "MBBS / MD Medicine",
            "notes": "UAEU Medical College is the UAE's leading public medical school. MBRU (Dubai) is a new state-of-the-art institution affiliated with Hamdan Bin Mohammed University. Biology and Chemistry at A required. Clinical training in world-class UAE hospitals.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry","Physics"],
        },
        {
            "name": "Gulf Medical University / RAK Medical & Health Sciences University",
            "program": "MBBS (5.5 years)",
            "notes": "Private UAE medical universities with international student intake from 80+ countries. WHO-listed and WFME-accredited. Popular among South Asian students. Tuition ~AED 80,000–100,000/year.",
            "al_req": [("9700","B"), ("9701","B")],
            "ol_strong": ["Biology","Chemistry"],
        },
    ],
    "Business|UAE": [
        {
            "name": "American University of Dubai (AUD) / AUS Business School",
            "program": "BBA Business Administration",
            "notes": "AACSB-accredited US-model business programmes in the Gulf's financial hub. Strong networking with UAE banking, retail and logistics sectors. English-medium. Tuition ~AED 45,000–55,000/year.",
            "al_req": [("9708","C")],
            "ol_strong": ["Economics","Mathematics"],
        },
        {
            "name": "SP Jain School of Global Management (Dubai campus)",
            "program": "BBA Global Management (Dubai–Singapore–Sydney)",
            "notes": "Unique tri-city programme giving real international exposure across three campuses. Strong entrepreneurship and fintech focus. Popular among South Asian students targeting Gulf + Asia careers.",
            "al_req": [("9708","C"), ("9709","C")],
            "ol_strong": ["Economics","Mathematics"],
        },
    ],
    "Law|UAE": [
        {
            "name": "University of Sharjah / AUS Law",
            "program": "LL.B.",
            "notes": "UAE law programmes combine civil law and common law foundations. English-medium. Graduates can pursue UAE Bar qualification or regional LLM programmes. Growing demand as Dubai establishes itself as a global arbitration hub.",
            "al_req": [],
            "ol_strong": ["English Language"],
        },
    ],
    "General|UAE": [
        {
            "name": "American University of Sharjah / Abu Dhabi University",
            "program": "Various B.A. / B.Sc.",
            "notes": "Liberal arts and science degrees in an internationally diverse campus environment. Strong alumni networks across the GCC region. English-medium throughout.",
            "al_req": [],
            "ol_strong": [],
        },
    ],

    # ── Netherlands ───────────────────────────────────────────────────────────
    "Engineering|Netherlands": [
        {
            "name": "TU Delft (Delft University of Technology)",
            "program": "B.Sc. Engineering",
            "notes": "Europe's top engineering university (QS #47). Non-EU tuition ~€20,000/year. Holland Scholarship (€5,000) and Orange Tulip Scholarship available. Many BSc programmes are Dutch-medium; English-taught Master's and some BSc tracks available.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "Eindhoven University of Technology (TU/e) / University of Twente",
            "program": "B.Sc. Engineering",
            "notes": "TU/e is in Philips and ASML's home city — exceptional industry partnerships in semiconductors. Twente has a strong entrepreneurial engineering culture. Several English-medium BSc tracks. Tuition ~€19,000–21,000/year.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "Wageningen University / Delft / Groningen (Applied Sciences)",
            "program": "B.Sc. Applied Sciences",
            "notes": "Wageningen is the world's top university for Agricultural and Environmental Sciences. University of Groningen offers strong chemical engineering. Multiple English-taught programmes. Holland Scholarship available.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics"],
        },
    ],
    "Computer Science|Netherlands": [
        {
            "name": "University of Amsterdam (UvA) / TU Delft CS",
            "program": "B.Sc. Computer Science",
            "notes": "UvA's Informatics Institute is internationally recognised for AI and machine learning. TU Delft CS offers strong software engineering. Most BSc programmes in Dutch; English MSc widely available. Non-EU tuition ~€17,000–20,000/year.",
            "al_req": [("9709","B"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
        {
            "name": "Utrecht University / Radboud University CS",
            "program": "B.Sc. Computing Science",
            "notes": "Utrecht's Computing Science is internationally accredited. Radboud is strong in AI, logic and cybersecurity. Both offer English-taught tracks. Holland Scholarship available. Tuition ~€17,000/year.",
            "al_req": [("9709","C"), ("9618","C")],
            "ol_strong": ["Mathematics"],
        },
    ],
    "Medicine|Netherlands": [
        {
            "name": "University of Amsterdam / Leiden University Medicine",
            "program": "M.D. (Geneeskunde, 6 years)",
            "notes": "Dutch medical programmes are taught in Dutch. Students need NT2 Dutch language diploma. AMC (Amsterdam) and LUMC (Leiden) are world-class centres. Tuition ~€2,500/year for EEA; ~€15,000 non-EU. Among Europe's best-value medical degrees.",
            "al_req": [("9700","A"), ("9701","A"), ("9702","A")],
            "ol_strong": ["Biology","Chemistry","Physics"],
        },
    ],
    "Business|Netherlands": [
        {
            "name": "Erasmus University Rotterdam (RSM) / University of Amsterdam",
            "program": "B.Sc. Business Administration / Economics",
            "notes": "Erasmus Business School (RSM) is ranked Europe's #1 by the Financial Times. Fully English-medium. Strong finance, economics and consulting programmes. Tuition ~€12,000–18,000/year. Holland Scholarship available.",
            "al_req": [("9708","B"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
        },
        {
            "name": "Maastricht University / Tilburg University",
            "program": "B.Sc. International Business / Economics",
            "notes": "Maastricht uses innovative Problem-Based Learning (PBL). Tilburg is the Netherlands' top economics university. Both offer fully English-medium programmes. Tuition ~€12,000–16,000/year.",
            "al_req": [("9708","C"), ("9709","C")],
            "ol_strong": ["Economics","Mathematics"],
        },
    ],
    "Law|Netherlands": [
        {
            "name": "Leiden University / University of Amsterdam Law",
            "program": "LL.B. Law",
            "notes": "Leiden is one of Europe's oldest and most prestigious law schools (est. 1575). UvA Law is internationally ranked in the top 50. Both offer English-medium LL.B. programmes. Strong focus on international and EU law. Tuition ~€12,000–16,000/year.",
            "al_req": [("9093","B")],
            "ol_strong": ["English Language","History"],
        },
    ],
    "General|Netherlands": [
        {
            "name": "University of Groningen / Utrecht University",
            "program": "Various B.Sc. / B.A.",
            "notes": "Both are comprehensive research universities with many English-medium Liberal Arts and Sciences programmes. Utrecht's University College Utrecht offers a unique interdisciplinary liberal arts degree. Excellent quality of life in the Netherlands.",
            "al_req": [],
            "ol_strong": [],
        },
    ],

    # ── Ireland ───────────────────────────────────────────────────────────────
    "Engineering|Ireland": [
        {
            "name": "Trinity College Dublin (TCD) / University College Dublin (UCD)",
            "program": "B.A.I. / B.Eng Engineering",
            "notes": "Ireland's two highest-ranked universities (QS top 200). TCD's School of Engineering is highly regarded. UCD is Ireland's largest research university. International tuition ~€20,000–24,000/year. Government of Ireland Scholarship available.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "University of Galway / University College Cork (UCC)",
            "program": "B.Eng Engineering",
            "notes": "Both strong in biomedical, environmental and electronic engineering. UCC graduates are highly sought by Ireland's pharma sector (Pfizer, J&J, AstraZeneca). Tuition ~€17,000–20,000/year. Third Level Graduate Programme gives 12–24 months post-study work.",
            "al_req": [("9709","B"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "Dublin City University (DCU) / University of Limerick (UL)",
            "program": "B.Eng Engineering",
            "notes": "DCU is Ireland's innovation university with strong Big Tech industry links. UL is renowned for its cooperative education (co-op) work placement programme — students graduate with 18 months of work experience. Tuition ~€13,000–18,000/year.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics"],
        },
    ],
    "Computer Science|Ireland": [
        {
            "name": "Trinity College Dublin / UCD Computer Science",
            "program": "B.Sc. Computer Science",
            "notes": "Ireland's tech hub status (Google, Meta, Apple, Microsoft EMEA HQs in Dublin) makes CS graduates extremely employable. TCD's CS programme is ranked among Europe's top 50. International tuition ~€22,000–25,000/year.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
        {
            "name": "Dublin City University (DCU) / University of Limerick",
            "program": "B.Sc. Computing",
            "notes": "DCU has exceptional Big Tech recruitment pipeline. UL's CS graduates have one of Ireland's highest employment rates thanks to the co-op programme. Tuition ~€13,000–18,000/year. TLGP visa gives 12–24 months post-graduation work rights.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics"],
        },
    ],
    "Medicine|Ireland": [
        {
            "name": "RCSI University of Medicine & Health Sciences / TCD Medicine",
            "program": "MBBS / MB BCh BAO (5–6 years)",
            "notes": "RCSI is ranked #1 in Ireland for medicine and world top-250 for clinical medicine. TCD School of Medicine is Ireland's oldest. Both English-medium. International tuition ~€50,000–55,000/year. Globally recognised degrees.",
            "al_req": [("9700","A"), ("9701","A*")],
            "ol_strong": ["Biology","Chemistry","Physics"],
        },
        {
            "name": "University College Dublin / University of Galway Medicine",
            "program": "MB BCh BAO Medicine",
            "notes": "Well-regarded public medical schools with world-class teaching hospitals. Good option for EU access post-qualification. International tuition ~€47,000–52,000/year.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
        },
    ],
    "Business|Ireland": [
        {
            "name": "UCD Michael Smurfit / Trinity Business School",
            "program": "BComm / B.Sc. Business",
            "notes": "Smurfit is Ireland's top-ranked business school (Financial Times). Trinity Business School is AACSB-accredited. Both benefit from Dublin's fintech capital status. International tuition ~€20,000–23,000/year.",
            "al_req": [("9708","B"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
        },
    ],
    "Law|Ireland": [
        {
            "name": "Trinity College Dublin / UCD Sutherland School of Law",
            "program": "LL.B. Law",
            "notes": "TCD Law and UCD Sutherland are Ireland's top law schools. Common law system (same as UK/Australia). Excellent for students targeting EU law and international arbitration careers. English-medium. International tuition ~€18,000–23,000/year.",
            "al_req": [("9093","B")],
            "ol_strong": ["English Language","History"],
        },
    ],
    "General|Ireland": [
        {
            "name": "University College Cork / Maynooth University",
            "program": "Various B.A. / B.Sc.",
            "notes": "UCC and Maynooth offer broad liberal arts and science programmes. Maynooth is particularly strong in humanities and social sciences. Both are in Ireland's vibrant university towns with excellent quality of life.",
            "al_req": [],
            "ol_strong": [],
        },
    ],

    # ── Hong Kong ─────────────────────────────────────────────────────────────
    "Engineering|Hong Kong": [
        {
            "name": "Hong Kong University of Science & Technology (HKUST)",
            "program": "B.Sc. Engineering",
            "notes": "QS #47 globally, #1 in Asia for Engineering/Technology. Fully English-medium. International tuition ~HKD 145,000/year. HKUST Scholarship for top international students. Strong links with mainland China's tech sector. IANG visa allows 24 months job search post-graduation.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "University of Hong Kong (HKU) / CUHK Engineering",
            "program": "B.Eng Engineering",
            "notes": "HKU (QS #26) and CUHK (QS #47) are world-class English-medium universities. HKU Engineering has strong international alumni networks. Tuition ~HKD 140,000–150,000/year. Both offer merit scholarships for international applicants.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "Hong Kong Polytechnic University (PolyU) / City University (CityU)",
            "program": "B.Eng Engineering",
            "notes": "Both are strong applied engineering universities with high employability. PolyU is world-ranked in Engineering. CityU (QS #70) has growing research output. Scholarships available. English-medium.",
            "al_req": [("9709","B"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
        },
    ],
    "Computer Science|Hong Kong": [
        {
            "name": "HKUST / HKU Computer Science",
            "program": "B.Sc. Computer Science",
            "notes": "HKUST CS is world-class with strong Silicon Valley and mainland China connections. HKU CS has new AI research centres. English-medium. Top graduate employment in Hong Kong's finance and fintech sector.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
        {
            "name": "CUHK / PolyU / CityU Computer Science",
            "program": "B.Sc. Computer Science / Information Technology",
            "notes": "CUHK is strong in AI and image processing. CityU has excellent fintech industry links. PolyU computing graduates have high employment rates. All English-medium. Tuition ~HKD 130,000–145,000/year.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics"],
        },
    ],
    "Medicine|Hong Kong": [
        {
            "name": "University of Hong Kong (HKU) Medicine / CUHK Medicine",
            "program": "MBBS / MBChB (5 years)",
            "notes": "Asia's top medical schools. HKU Medicine is QS #26 globally. CUHK's Faculty of Medicine equally prestigious. Biology and Chemistry at A* or A required. Graduates internationally recognised and IANG visa gives 24 months to find employment.",
            "al_req": [("9700","A*"), ("9701","A*")],
            "ol_strong": ["Biology","Chemistry","Physics"],
        },
    ],
    "Business|Hong Kong": [
        {
            "name": "HKU Business School / HKUST Business School",
            "program": "BBA / B.Sc. Quantitative Finance",
            "notes": "Top-ranked Asian business schools. Hong Kong's position as Asia's financial centre makes these degrees highly valuable. HKUST's Business + Technology combined programme is unique. English-medium. Tuition ~HKD 140,000–150,000/year.",
            "al_req": [("9708","A"), ("9709","A")],
            "ol_strong": ["Economics","Mathematics"],
        },
        {
            "name": "CUHK Business School / CityU College of Business",
            "program": "BBA Business Administration",
            "notes": "CUHK Business School is consistently ranked Asia's best (QS). CityU has strong data analytics and fintech specialisations. Scholarships available. English-medium. Tuition ~HKD 130,000–140,000/year.",
            "al_req": [("9708","B"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
        },
    ],
    "Law|Hong Kong": [
        {
            "name": "University of Hong Kong (HKU) Faculty of Law / CUHK Law",
            "program": "LL.B. Law",
            "notes": "HKU and CUHK are Asia's top common law schools. HKU Law is ranked globally top 30. Both English-medium. Hong Kong's common law system (same as UK) means degrees are recognised worldwide. Strong gateway to mainland China legal work.",
            "al_req": [("9093","B")],
            "ol_strong": ["English Language","History"],
        },
    ],
    "General|Hong Kong": [
        {
            "name": "Lingnan University / HKBU (Hong Kong Baptist University)",
            "program": "Various B.A. / B.Soc.Sc.",
            "notes": "Lingnan is renowned for its liberal arts tradition. HKBU has strong arts, communications and social sciences programmes. Both English-medium with affordable tuition compared to HKU/HKUST. IANG visa applies to all HK graduates.",
            "al_req": [],
            "ol_strong": [],
        },
    ],

    # ── Sweden ────────────────────────────────────────────────────────────────
    "Engineering|Sweden": [
        {
            "name": "KTH Royal Institute of Technology",
            "program": "M.Sc. Engineering (5-year integrated)",
            "notes": "Scandinavia's leading technical university (QS #98). Non-EU tuition ~SEK 180,000/year. Swedish Institute Scholarship (SISGP) covers full tuition + €1,500/month for outstanding students. Excellent graduate employment at Spotify, Ericsson, SSAB, ABB.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "Chalmers University of Technology / Linköping University (LiU)",
            "program": "M.Sc. Engineering",
            "notes": "Chalmers is world-class for sustainable engineering and automotive (Volvo, SKF, Saab). LiU is strong in embedded systems and aerospace. Non-EU tuition ~SEK 155,000–175,000/year. Swedish Institute Scholarship available.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
    ],
    "Computer Science|Sweden": [
        {
            "name": "KTH Royal Institute of Technology / Stockholm University",
            "program": "M.Sc. Computer Science",
            "notes": "KTH is Europe's top CS school for AI, cybersecurity and distributed systems. Stockholm University is strong in data science. Both offer English-medium Master's. Sweden's startup scene (world's highest unicorn per-capita rate) creates strong graduate employment.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
        {
            "name": "Uppsala University / Lund University CS",
            "program": "B.Sc. Computer Science",
            "notes": "Uppsala is Scandinavia's oldest university. Lund is strong in embedded systems and machine learning. Both offer English-taught CS programmes. Swedish Institute Scholarship available. Non-EU tuition ~SEK 135,000–160,000/year.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics"],
        },
    ],
    "Medicine|Sweden": [
        {
            "name": "Karolinska Institute (KI)",
            "program": "M.D. (Medicine, 5.5 years)",
            "notes": "QS #6 globally for Medicine. Awards the Nobel Prize in Physiology or Medicine. Swedish-taught programmes — international students need C1 Swedish proficiency. Non-EU tuition ~SEK 200,000/year. Highly selective and globally prestigious.",
            "al_req": [("9700","A*"), ("9701","A*")],
            "ol_strong": ["Biology","Chemistry","Physics"],
        },
        {
            "name": "Uppsala University / Lund University Medicine",
            "program": "M.D. (Läkarprogrammet, 5.5 years)",
            "notes": "Sweden's oldest medical schools with world-class research hospitals. Swedish-medium instruction. Competitive admissions. Non-EU tuition ~SEK 165,000/year. Highly regarded internationally.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
        },
    ],
    "Business|Sweden": [
        {
            "name": "Stockholm School of Economics (SSE)",
            "program": "B.Sc. Economics and Business",
            "notes": "Northern Europe's leading business school. SSE graduates are among the highest-earning in Europe. Highly selective (<10% acceptance). English-medium Master's; Swedish BSc with English tracks. Non-EU tuition ~SEK 165,000/year.",
            "al_req": [("9708","A"), ("9709","A")],
            "ol_strong": ["Economics","Mathematics"],
        },
        {
            "name": "Uppsala University / Lund University Business",
            "program": "B.Sc. Business and Economics",
            "notes": "Respected business degrees with English-taught programmes. Uppsala's Department of Business Studies is one of Sweden's largest. Lund is strong in entrepreneurship and innovation management. Non-EU tuition ~SEK 120,000–145,000/year.",
            "al_req": [("9708","C"), ("9709","C")],
            "ol_strong": ["Economics"],
        },
    ],
    "Law|Sweden": [
        {
            "name": "Stockholm University / Uppsala University Law",
            "program": "LL.M. (Swedish Law / International Law)",
            "notes": "Sweden's top law schools. Primarily Swedish-medium for LL.B.; English-taught LL.M. programmes widely available. Strong in international law and human rights. Non-EU tuition ~SEK 135,000/year for English programmes.",
            "al_req": [("9093","C")],
            "ol_strong": ["English Language"],
        },
    ],
    "General|Sweden": [
        {
            "name": "Uppsala University / Stockholm University",
            "program": "Various B.A. / B.Sc.",
            "notes": "Both offer a wide range of English-medium programmes in sciences, humanities and social sciences. Uppsala has one of Europe's most beautiful university settings. Swedish Institute Scholarship available for outstanding applicants.",
            "al_req": [],
            "ol_strong": [],
        },
    ],

    # ── China ─────────────────────────────────────────────────────────────────
    "Engineering|China": [
        {
            "name": "Tsinghua University",
            "program": "B.Eng Engineering",
            "notes": "QS Engineering #3 globally, Asia's #1. Chinese Government Scholarship (CSC) covers full tuition + CNY 3,500/month living allowance. English-medium international programmes available. Extremely competitive — equivalent of A*AA minimum expected.",
            "al_req": [("9709","A*"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "Peking University (PKU) / Shanghai Jiao Tong University (SJTU)",
            "program": "B.Eng Engineering",
            "notes": "Two of China's most prestigious universities. SJTU's Engineering School is among the world's best (QS #53). English-medium international tracks. CSC Scholarship covers all costs. SJTU excels in Naval Architecture, Aerospace and Mechanical Engineering.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
        },
        {
            "name": "Zhejiang University / Fudan University",
            "program": "B.Sc. Engineering",
            "notes": "Both are C9 League (China's Ivy League) universities. Zhejiang excels in Electrical and Computer Engineering. English-medium tracks for international students. CSC and university scholarships available. Very affordable tuition ~CNY 28,000–35,000/year.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
        },
    ],
    "Computer Science|China": [
        {
            "name": "Tsinghua University / Peking University CS",
            "program": "B.Sc. Computer Science",
            "notes": "QS #1 in Asia for CS. Tsinghua's IIIS is world-famous for CS theory and AI. English-medium international tracks. CSC Scholarship covers all costs. Top recruitment pipeline to Baidu, Alibaba, Tencent, Huawei and ByteDance.",
            "al_req": [("9709","A*"), ("9618","A")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
        {
            "name": "Shanghai Jiao Tong University / Fudan University CS",
            "program": "B.Sc. Computer Science & Technology",
            "notes": "SJTU CS is consistently ranked world top 50. Fudan has excellent AI and data science programs. English-medium international programmes. CSC scholarship available. Strong internship pipeline to Chinese and global tech companies.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
        },
        {
            "name": "Zhejiang University / USTC CS",
            "program": "B.Sc. Computer Science",
            "notes": "Zhejiang University is top-5 in China and a hub for AI, IoT and software. USTC (University of Science & Technology of China) is globally ranked for physics and CS research. CSC scholarship recipients pay near-zero tuition. Strong academic research culture.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics"],
        },
    ],
    "Medicine|China": [
        {
            "name": "Peking Union Medical College (PUMC) / Fudan Shanghai Medical College",
            "program": "MBBS / M.D. (5–8 years)",
            "notes": "PUMC is China's most prestigious medical institution. Fudan SMC is QS top 100 for Medicine. English-medium MBBS programmes available for international students. WHO-listed and globally recognised. CSC Scholarship covers full costs.",
            "al_req": [("9700","A"), ("9701","A"), ("9702","A")],
            "ol_strong": ["Biology","Chemistry","Physics"],
        },
        {
            "name": "Sun Yat-sen University / Wuhan University Medical School",
            "program": "MBBS (5–6 years, English-medium)",
            "notes": "Both offer English-medium MBBS specifically designed for international students. WHO-listed and widely recognised for medical registration. Affordable tuition ~CNY 35,000–45,000/year. Popular among South and Southeast Asian students with good clinical training.",
            "al_req": [("9700","B"), ("9701","B")],
            "ol_strong": ["Biology","Chemistry"],
        },
    ],
    "Business|China": [
        {
            "name": "Tsinghua SEM / Peking University Guanghua School",
            "program": "B.Sc. Economics / Business Administration",
            "notes": "Tsinghua SEM and PKU Guanghua are China's top business schools. English-medium international programmes. Strong recruitment by Alibaba, Huawei, DiDi, and global multinationals. CSC Scholarship available. Exceptional value compared to Western alternatives.",
            "al_req": [("9708","A"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
        },
        {
            "name": "SJTU Antai College / Fudan School of Management",
            "program": "B.Sc. Business / International Business",
            "notes": "SJTU Antai and Fudan SOM offer strong undergraduate business with English tracks. Great for students wanting exposure to China's rapidly growing consumer and tech markets. Affordable tuition. Strong industry mentorship programmes.",
            "al_req": [("9708","B"), ("9709","C")],
            "ol_strong": ["Economics"],
        },
    ],
    "Law|China": [
        {
            "name": "Peking University Law School / Tsinghua Law School",
            "program": "LL.B. / LL.M. Law",
            "notes": "China's two most prestigious law schools. Growing English-medium LL.M. programmes in Chinese Law and international trade law. Useful for students targeting China's expanding legal market or international arbitration careers in Asia.",
            "al_req": [("9093","B")],
            "ol_strong": ["English Language","History"],
        },
    ],
    "General|China": [
        {
            "name": "Fudan University / Renmin University of China",
            "program": "Various B.A. / B.Sc.",
            "notes": "Fudan is China's Harvard — broad humanities, social sciences and sciences programmes with English-medium tracks for international students. Renmin (People's University) is China's top social sciences university. CSC Scholarship available.",
            "al_req": [],
            "ol_strong": [],
        },
    ],
}


def _grade_strength(history: Dict[str, str]) -> tuple:
    """Returns (strong_subjects, weak_subjects) from {name: grade} O Level history."""
    strong, weak = [], []
    for subj, grade in history.items():
        rank = GRADE_RANK.get(grade.upper().strip(), 0)
        if rank >= 5:
            strong.append(f"{subj} ({grade})")
        elif rank <= 2:
            weak.append(f"{subj} ({grade})")
    return strong, weak


def _compute_likelihood(uni: Dict, al_grade_map: Dict[str, str]) -> tuple:
    """
    4-tier UCAS-based eligibility classifier.
    al_grade_map: {subject_code: actual_grade} from student input.
    Returns (tier_label, tier_level, met, missing, hard_missing, ucas_student, ucas_required)
    Tiers: Safety=3, Match=2, Reach=1, Ineligible=0
    """
    al_req = uni.get("al_req", [])  # [(code, min_grade), ...]

    hard_missing: List[str] = []  # required subject not taken at all
    grade_gaps:   List[str] = []  # taken but below required grade
    met:          List[str] = []

    for code, min_grade in al_req:
        actual = al_grade_map.get(code)
        if actual is None:
            hard_missing.append(f"A Level {code} not taken (minimum required: {min_grade})")
        elif GRADE_RANK.get(actual.upper(), 0) < GRADE_RANK.get(min_grade.upper(), 0):
            grade_gaps.append(f"{code}: you achieved {actual}, minimum is {min_grade}")
        else:
            surplus = GRADE_RANK.get(actual.upper(), 0) - GRADE_RANK.get(min_grade.upper(), 0)
            suffix = f" (+{surplus} grade band{'s' if surplus > 1 else ''} above minimum)" if surplus else " (exactly meets minimum)"
            met.append(f"{code}: {actual} ✓{suffix}")

    ucas_student  = sum(_ucas(g) for g in al_grade_map.values())
    ucas_required = sum(_ucas(g) for _, g in al_req)

    if hard_missing:
        return "Ineligible", 0, met, hard_missing + grade_gaps, hard_missing, ucas_student, ucas_required

    if grade_gaps:
        return "Reach", 1, met, grade_gaps, [], ucas_student, ucas_required

    # All requirements satisfied — classify by comfort margin
    if al_req:
        avg_surplus = sum(
            GRADE_RANK.get(al_grade_map.get(c, "U").upper(), 0) - GRADE_RANK.get(mg.upper(), 0)
            for c, mg in al_req
        ) / len(al_req)
        tier = ("Safety", 3) if avg_surplus >= 1.5 else ("Match", 2)
    else:
        # No hard requirements — classify by overall UCAS score
        tier = ("Safety", 3) if ucas_student >= 120 else ("Match", 2)

    return tier[0], tier[1], met, [], [], ucas_student, ucas_required


def build_university_guide(request: RecommendationRequest, db: Session) -> UniversityGuide:
    import json as _json
    from app.models import UniversityEntry, Subject as SubjectModel

    career      = request.career_track
    destination = request.destination_country

    # In the University Checker flow, middle_school_history carries {code: grade}.
    al_grade_map: Dict[str, str] = {
        k.strip(): v.strip() for k, v in request.middle_school_history.items()
    }

    # Resolve subject codes → names for display
    codes = list(al_grade_map.keys())
    subj_rows = db.query(SubjectModel).filter(SubjectModel.code.in_(codes)).all()
    code_to_name = {s.code: s.name for s in subj_rows}

    # Strong subjects: A* or A
    strong = [
        f"{code_to_name.get(c, c)} ({g})"
        for c, g in al_grade_map.items()
        if GRADE_RANK.get(g.upper(), 0) >= 5
    ]
    # Initial weak list: C or below (catches grades that limit options broadly)
    weak_codes: set = {
        c for c, g in al_grade_map.items()
        if GRADE_RANK.get(g.upper(), 0) <= 3
    }

    total_ucas = sum(_ucas(g) for g in al_grade_map.values())

    # Query university DB with progressive fallbacks
    def _q(ct: str, dest: str):
        return db.query(UniversityEntry).filter_by(career_track=ct, destination=dest).all()

    entries = (
        _q(career, destination)
        or _q(career, "Global")
        or _q("General", destination)
        or _q("General", "Bangladesh")
    )

    recommendations = []
    for entry in entries:
        uni = {
            "al_req":   [tuple(r) for r in _json.loads(entry.al_req_json)],
            "ol_strong": _json.loads(entry.ol_strong_json),
        }
        tier_label, tier_level, met, missing, hard_missing, ucas_stu, ucas_req = \
            _compute_likelihood(uni, al_grade_map)

        # Bridge suggestions for missing subjects
        bridge_codes = [m.split()[2] for m in hard_missing if len(m.split()) >= 3]
        bridge_hints = [_BRIDGES.get(c, "") for c in bridge_codes if _BRIDGES.get(c)]

        notes = entry.notes
        if bridge_hints:
            notes += " | Bridge: " + "; or ".join(bridge_hints) + "."

        recommendations.append(UniversityOption(
            name=entry.name,
            country=destination,
            program=entry.program,
            likelihood=tier_label,
            likelihood_level=tier_level,
            requirements_met=met,
            requirements_missing=missing,
            notes=notes,
            tier=tier_label,
            tier_level=tier_level,
            ucas_student=ucas_stu,
            ucas_required=ucas_req,
            missing_subjects=hard_missing,
            website_url=entry.website_url or None,
        ))

    # Sort: Safety first, Ineligible last
    recommendations.sort(key=lambda r: r.tier_level, reverse=True)

    # Enrich weak list: add subjects where grade falls short of at least one
    # university's minimum requirement (even if the grade is B/A — i.e. a Reach gap).
    # Format of grade_gaps entries: "{code}: you achieved {actual}, minimum is {min_grade}"
    req_gap_entries: List[str] = []
    for rec in recommendations:
        for gap_str in (rec.requirements_missing or []):
            if ": you achieved" in gap_str and "minimum is" in gap_str:
                gap_code = gap_str.split(":")[0].strip()
                min_grade = gap_str.split("minimum is")[-1].strip()
                if gap_code in al_grade_map and gap_code not in weak_codes:
                    actual_grade = al_grade_map[gap_code]
                    req_gap_entries.append(
                        f"{code_to_name.get(gap_code, gap_code)} "
                        f"({actual_grade} — need {min_grade}+ for top options)"
                    )
                    weak_codes.add(gap_code)

    # Build final weak list: C-or-below entries first, then requirement-gap entries
    weak = [
        f"{code_to_name.get(c, c)} ({al_grade_map[c]})"
        for c in weak_codes
        if c in al_grade_map and c not in {e.split(" (")[0] for e in req_gap_entries}
            and GRADE_RANK.get(al_grade_map[c].upper(), 0) <= 3
    ] + req_gap_entries

    # Gap analysis text
    if strong:
        gap = f"Your strongest A Levels are {', '.join(strong[:3])} — total UCAS score: {total_ucas} pts. "
    else:
        gap = f"Total UCAS score: {total_ucas} pts. Aim for A/A* grades to strengthen your profile. "

    if weak:
        gap += f"Consider improving {', '.join(weak[:2])}. "

    if not recommendations:
        gap += f"No university data for {career} in {destination}. Try a different filter or add entries via the Admin panel."
    elif recommendations[0].tier_level == 3:
        gap += f"{recommendations[0].name} is a strong Safety option for your profile."
    elif recommendations[0].tier_level == 0:
        top_missing = recommendations[0].missing_subjects
        gap += f"Critical gap: {'; '.join(top_missing[:2])}." if top_missing else ""
    else:
        top_missing = recommendations[0].requirements_missing
        if top_missing:
            gap += f"To move from Reach to Match: {'; '.join(top_missing[:2])}."

    return UniversityGuide(
        career_track=career,
        strong_subjects=strong,
        weak_subjects=weak,
        recommendations=recommendations,
        gap_analysis=gap,
        total_ucas=total_ucas,
    )


# ── Compatibility score ───────────────────────────────────────────────────────
def calculate_compatibility_score(selected_subjects: List[Subject], request: RecommendationRequest) -> float:
    if not selected_subjects:
        return 0.0
    score = 70.0
    interests = request.interests
    selected_codes = {s.code for s in selected_subjects}

    prac = [s for s in selected_subjects if s.practical_workload > 6]
    theo = [s for s in selected_subjects if s.practical_workload <= 4 and s.category in ["Humanities","Mathematics"]]
    math_cs = [s for s in selected_subjects if s.category in ["Mathematics","Computer Science"]]
    humanities = [s for s in selected_subjects if s.category == "Humanities"]
    languages = [s for s in selected_subjects if s.category == "Languages"]
    business = [s for s in selected_subjects if s.category == "Business"]

    if interests.theoretical_vs_practical >= 4.0:
        score += len(prac) * 3 - len(theo) * 2
    elif interests.theoretical_vs_practical <= 2.0:
        score += len(theo) * 3 - len(prac) * 2

    score += len(math_cs) * 5 if interests.computation_focus >= 4.0 else -len(math_cs) * 3 if interests.computation_focus <= 2.0 else 0
    score += len(humanities) * 5 if interests.humanities_focus >= 4.0 else -len(humanities) * 3 if interests.humanities_focus <= 2.0 else 0
    score += len(languages) * 5 if interests.languages_focus >= 4.0 else 0
    score += len(business) * 5 if interests.business_focus >= 4.0 else 0

    career = request.career_track.lower()
    is_al = request.level == "A"

    if career == "engineering":
        math = "9709" if is_al else "4024"
        phys = "9702" if is_al else "5054"
        chem = "9701" if is_al else "5070"
        for code in [math, phys, chem]:
            if code not in selected_codes: score -= 15
        if ("9231" if is_al else "4037") in selected_codes: score += 10
    elif career == "medicine":
        bio  = "9700" if is_al else "5090"
        chem = "9701" if is_al else "5070"
        phys = "9702" if is_al else "5054"
        for code in [bio, chem, phys]:
            if code not in selected_codes: score -= 15
    elif career == "computer science":
        cs   = "9618" if is_al else "2210"
        math = "9709" if is_al else "4024"
        if cs   in selected_codes: score += 10
        else: score -= 10
        if math in selected_codes: score += 5
    elif career in ("business", "commerce"):
        if not any(s.category == "Business" for s in selected_subjects): score -= 10
        else: score += 10
    elif career == "law":
        if len(humanities) >= 2: score += 10
        else: score -= 5

    return max(0.0, min(100.0, score))


# ── Prerequisites ─────────────────────────────────────────────────────────────
def check_prerequisites(selected_subjects: List[Subject], request: RecommendationRequest, db: Session) -> List[PrerequisiteAlert]:
    alerts = []
    selected_codes = {s.code for s in selected_subjects}
    history = request.middle_school_history
    is_al = request.level == "A"

    prereqs = db.query(SubjectPrerequisite).all()
    default_prereqs = [
        {"subject_code": p.subject_code, "prerequisite_subject_code": p.prerequisite_subject_code,
         "min_grade": p.min_grade, "rule_type": p.rule_type, "message": p.message}
        for p in prereqs
    ] if prereqs else [
        {"subject_code":"4037","prerequisite_subject_code":"4024","min_grade":"B","rule_type":"warning",
         "message":"Additional Mathematics requires a strong Math D foundation (grade B or above)."},
        {"subject_code":"9231","prerequisite_subject_code":"9709","min_grade":"A","rule_type":"warning",
         "message":"Further Mathematics requires an A in A Level Mathematics."},
    ]

    for p in default_prereqs:
        sub_code = p["subject_code"]
        if sub_code not in selected_codes:
            continue
        prereq_code = p["prerequisite_subject_code"]
        prereq_sub = db.query(Subject).filter(Subject.code == prereq_code).first()
        prereq_name = prereq_sub.name if prereq_sub else prereq_code
        target_sub = next(s for s in selected_subjects if s.code == sub_code)

        has_prereq = any(prereq_code in k or prereq_name.lower() in k.lower() for k in history)
        if not has_prereq:
            alerts.append(PrerequisiteAlert(subject_code=sub_code, subject_name=target_sub.name,
                rule_type=p["rule_type"],
                message=f"No {prereq_name} record found. {p['message']}"))
        else:
            grade = next((v for k, v in history.items() if prereq_code in k or prereq_name.lower() in k.lower()), "")
            if GRADE_RANK.get(grade.upper(), 0) < GRADE_RANK.get(p["min_grade"], 3):
                alerts.append(PrerequisiteAlert(subject_code=sub_code, subject_name=target_sub.name,
                    rule_type="warning",
                    message=f"Your {prereq_name} grade ({grade}) is below the recommended {p['min_grade']} for {target_sub.name}."))

    career = request.career_track.lower()
    if career == "engineering":
        rec = ("9231","Further Mathematics","A Level") if is_al else ("4037","Additional Mathematics","O Level")
        if rec[0] not in selected_codes:
            alerts.append(PrerequisiteAlert(subject_code=rec[0], subject_name=rec[1], rule_type="warning",
                message=f"{rec[1]} is strongly recommended for Engineering pathways at competitive universities."))
    elif career == "medicine":
        bio_code = "9700" if is_al else "5090"
        bio_name = "Biology" if is_al else "Biology (5090)"
        if bio_code not in selected_codes:
            alerts.append(PrerequisiteAlert(subject_code=bio_code, subject_name=bio_name, rule_type="warning",
                message="Biology is required for pre-medical university admission pathways globally."))

    if not alerts:
        alerts.append(PrerequisiteAlert(subject_code="-", subject_name="-", rule_type="success",
            message="All prerequisite checks passed. No mandatory conflicts detected."))
    return alerts


# ── Equivalence ───────────────────────────────────────────────────────────────
def check_equivalence(selected_subjects: List[Subject], request: RecommendationRequest, db: Session) -> EquivalenceResult:
    country = request.destination_country
    selected_codes = {s.code for s in selected_subjects}
    is_al = request.level == "A"

    if is_al:
        return _al_equivalence(selected_subjects, selected_codes, country, request)

    # O Level equivalence
    if country.lower() == "bangladesh":
        missing = []
        if "1123" not in selected_codes: missing.append("English Language (1123)")
        if "4024" not in selected_codes: missing.append("Mathematics D (4024)")
        if "7094" not in selected_codes and "3204" not in selected_codes:
            missing.append("Bangladesh Studies (7094) or Bengali (3204)")
        career = request.career_track.lower()
        if career in ["engineering","medicine","computer science"]:
            if "5054" not in selected_codes: missing.append("Physics (5054)")
            if "5070" not in selected_codes: missing.append("Chemistry (5070)")
            if "5090" not in selected_codes and "2210" not in selected_codes:
                missing.append("Biology (5090) or Computer Science (2210)")
        is_el = len(missing) == 0 and len(selected_subjects) >= 5
        msg = ("Your subjects comply with Bangladesh Equivalence Committee SSC-equivalence requirements." if is_el
               else f"Equivalence warning: Requires ≥5 subjects. Missing: {', '.join(missing)}.")
        return EquivalenceResult(country="Bangladesh (Equivalence Committee)", is_eligible=is_el,
            missing_mandatory=missing, mandatory_count_satisfied=len(selected_subjects),
            mandatory_count_required=5, message=msg)

    elif country.lower() == "pakistan":
        missing = []
        for code, name in [("1123","English Language"),("4024","Mathematics D"),("2058","Islamiyat"),("2059","Pakistan Studies")]:
            if code not in selected_codes: missing.append(f"{name} ({code})")
        if "3247" not in selected_codes and "3248" not in selected_codes:
            missing.append("Urdu (3247/3248)")
        career = request.career_track.lower()
        if career in ["engineering","medicine","computer science"]:
            if "5054" not in selected_codes: missing.append("Physics (5054)")
            if "5070" not in selected_codes: missing.append("Chemistry (5070)")
            if "5090" not in selected_codes and "2210" not in selected_codes:
                missing.append("Biology (5090) or Computer Science (2210)")
        is_el = len(missing) == 0 and len(selected_subjects) >= 8
        msg = ("Your subjects comply with Pakistan IBCC equivalence requirements." if is_el
               else f"Equivalence warning: Requires ≥8 subjects. Missing: {', '.join(missing)}.")
        return EquivalenceResult(country="Pakistan (IBCC)", is_eligible=is_el,
            missing_mandatory=missing, mandatory_count_satisfied=len(selected_subjects),
            mandatory_count_required=8, message=msg)

    else:
        missing = []
        if "1123" not in selected_codes: missing.append("English Language")
        if "4024" not in selected_codes: missing.append("Mathematics D")
        is_el = len(missing) == 0 and len(selected_subjects) >= 5
        return EquivalenceResult(country="Global Standard", is_eligible=is_el,
            missing_mandatory=missing, mandatory_count_satisfied=len(selected_subjects),
            mandatory_count_required=5,
            message="Eligible for international secondary equivalence." if is_el else f"Missing: {', '.join(missing)}")


def _al_equivalence(selected_subjects, selected_codes, country, request) -> EquivalenceResult:
    """A Level HSC equivalence (Bangladesh) or A Level entry requirements."""
    n = len(selected_subjects)
    career = request.career_track.lower()

    if country.lower() == "bangladesh":
        # Bangladesh recognises Cambridge A Level as equivalent to HSC.
        # Minimum: 2 A Level passes. Career-stream subjects are mandatory for university entry.
        missing = []
        if career in ["engineering","computer science"] and "9709" not in selected_codes:
            missing.append("Mathematics (9709) required for Engineering/CS")
        if career == "engineering":
            if "9702" not in selected_codes: missing.append("Physics (9702)")
            if "9701" not in selected_codes: missing.append("Chemistry (9701)")
        if career == "medicine":
            if "9700" not in selected_codes: missing.append("Biology (9700)")
            if "9701" not in selected_codes: missing.append("Chemistry (9701)")
        is_el = n >= 2 and len(missing) == 0
        msg = ("Your A Level combination satisfies Bangladesh HSC-equivalence and university entry requirements." if is_el
               else f"HSC equivalence requires ≥2 A Levels. Stream gaps: {', '.join(missing)}." if missing
               else f"Select at least 2 A Level subjects (you have {n}).")
        return EquivalenceResult(country="Bangladesh (HSC Equivalence / University Entry)", is_eligible=is_el,
            missing_mandatory=missing, mandatory_count_satisfied=n, mandatory_count_required=2, message=msg)

    elif country.lower() == "pakistan":
        missing = []
        if career in ["engineering","computer science"] and "9709" not in selected_codes:
            missing.append("Mathematics (9709)")
        if career == "engineering" and "9702" not in selected_codes:
            missing.append("Physics (9702)")
        if career == "medicine":
            if "9700" not in selected_codes: missing.append("Biology (9700)")
            if "9701" not in selected_codes: missing.append("Chemistry (9701)")
        is_el = n >= 2 and len(missing) == 0
        msg = ("A Level combination meets Pakistan IBCC A Level equivalence." if is_el
               else f"IBCC A Level equivalence gap: {', '.join(missing)}.")
        return EquivalenceResult(country="Pakistan (IBCC A Level)", is_eligible=is_el,
            missing_mandatory=missing, mandatory_count_satisfied=n, mandatory_count_required=2, message=msg)

    else:
        is_el = n >= 2
        return EquivalenceResult(country="International University Entry", is_eligible=is_el,
            missing_mandatory=[], mandatory_count_satisfied=n, mandatory_count_required=2,
            message="Eligible for international university entry." if is_el else "Select at least 2 A Level subjects.")


# ── Future pathways ───────────────────────────────────────────────────────────
def check_future_pathways(selected_subjects: List[Subject], request: RecommendationRequest) -> FuturePathwaysMap:
    selected_codes = {s.code for s in selected_subjects}
    career = request.career_track.lower()
    is_al = request.level == "A"

    if is_al:
        # A Level → University degree pathways
        unlocked, locked = ["Foundation Year (any discipline)", "International Foundation Programme"], []
        uni_map = [
            ("9709","University Mathematics / Engineering","Requires A Level Mathematics"),
            ("9702","Physics / Engineering degrees","Requires A Level Physics"),
            ("9701","Chemistry / Medicine / Chemical Engineering","Requires A Level Chemistry"),
            ("9700","Medicine / Biology / Biomedical Sciences","Requires A Level Biology"),
            ("9618","Computer Science / Software Engineering degrees","Requires A Level Computer Science"),
            ("9708","Economics / Finance / Business degrees","Requires A Level Economics"),
            ("9706","Accounting / Finance / Actuarial Science","Requires A Level Accounting"),
            ("9084","Law degrees (LLB)","Requires A Level Law or strong humanities"),
        ]
        for code, unlocked_name, locked_reason in uni_map:
            if code in selected_codes:
                unlocked.append(unlocked_name)
            else:
                locked.append({"a_level": unlocked_name, "reason": locked_reason})

        career_status = "Eligible"
        if career == "medicine" and ("9700" not in selected_codes or "9701" not in selected_codes):
            career_status = "Blocked"
        elif career == "engineering" and ("9709" not in selected_codes or "9702" not in selected_codes):
            career_status = "Blocked"
        elif career == "computer science" and "9709" not in selected_codes:
            career_status = "Blocked"
        return FuturePathwaysMap(unlocked_a_levels=unlocked, locked_a_levels=locked, career_status=career_status)

    # O Level → A Level pathways
    unlocked = ["A-Level General Studies", "A-Level English Language"]
    locked = []
    bridges = [
        ("4024","A-Level Mathematics (9709)","Requires O Level Mathematics D (4024)"),
        ("4037","A-Level Further Mathematics (9231)","Requires O Level Additional Mathematics (4037)"),
        ("5054","A-Level Physics (9702)","Requires O Level Physics (5054)"),
        ("5070","A-Level Chemistry (9701)","Requires O Level Chemistry (5070)"),
        ("5090","A-Level Biology (9700)","Requires O Level Biology (5090)"),
        ("2210","A-Level Computer Science (9618)","Requires O Level Computer Science (2210)"),
        ("2281","A-Level Economics (9708)","Requires O Level Economics (2281)"),
        ("7707","A-Level Accounting (9706)","Requires O Level Accounting (7707)"),
    ]
    for ol_code, al_name, reason in bridges:
        if ol_code in selected_codes:
            unlocked.append(al_name)
        else:
            locked.append({"a_level": al_name, "reason": reason})

    career_status = "Eligible"
    if career == "medicine" and ("5070" not in selected_codes or "5090" not in selected_codes):
        career_status = "Blocked"
    elif career == "engineering" and ("4024" not in selected_codes or "5054" not in selected_codes):
        career_status = "Blocked"
    elif career == "computer science" and "4024" not in selected_codes:
        career_status = "Blocked"
    return FuturePathwaysMap(unlocked_a_levels=unlocked, locked_a_levels=locked, career_status=career_status)


# ── Main workflow ─────────────────────────────────────────────────────────────
def get_recommendations_workflow(request: RecommendationRequest, db: Session) -> RecommendationResponse:
    selected_subjects = db.query(Subject).filter(Subject.code.in_(request.selected_subjects)).all()

    if selected_subjects:
        p = sum(s.practical_workload for s in selected_subjects) / len(selected_subjects)
        r = sum(s.reading_writing_load for s in selected_subjects) / len(selected_subjects)
        c = sum(s.content_density for s in selected_subjects) / len(selected_subjects)
        stress_val = (p + r + c) / 3.0
    else:
        p = r = c = stress_val = 0.0

    level_str = "Low" if stress_val <= 4.0 else "Medium" if stress_val <= 6.5 else "High" if stress_val <= 8.5 else "Critical"

    alerts  = check_prerequisites(selected_subjects, request, db)
    equiv   = check_equivalence(selected_subjects, request, db)
    paths   = check_future_pathways(selected_subjects, request)
    compat  = calculate_compatibility_score(selected_subjects, request)

    # University guide only for A Level requests
    uni_guide = build_university_guide(request, db) if request.level == "A" else None

    names = [s.name for s in selected_subjects]
    explanation = (f"Your {request.level} Level subject combination ({', '.join(names)}) has a compatibility of "
                   f"{compat:.1f}% with your {request.career_track} target. ")
    if level_str in ("High", "Critical"):
        explanation += f"Stress Index is {stress_val:.1f} ({level_str}) — excellent time-management will be essential."
    else:
        explanation += "Your workload has a healthy balance of practical and written components."
    if not equiv.is_eligible:
        explanation += f" Note: This combination does not fully satisfy {equiv.country} equivalence requirements."

    return RecommendationResponse(
        compatibility_score=round(compat, 1),
        stress_index=round(stress_val, 1),
        stress_level=level_str,
        stress_breakdown=StressBreakdown(practical_workload=round(p,1), reading_writing_load=round(r,1), content_density=round(c,1)),
        prerequisite_alerts=alerts,
        equivalence_results=equiv,
        pathways_map=paths,
        university_guide=uni_guide,
        ai_explanation=explanation,
    )
