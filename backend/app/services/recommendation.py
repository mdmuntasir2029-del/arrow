import json
import logging
import re

from sqlalchemy.orm import Session
from typing import List, Dict
from app.models import Subject, SubjectPrerequisite
from app.schemas import (
    RecommendationRequest, RecommendationResponse, StressBreakdown,
    PrerequisiteAlert, EquivalenceResult, FuturePathwaysMap,
    UniversityGuide, UniversityOption, RelatedScholarship,
)
from app.services import llama_service

logger = logging.getLogger(__name__)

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
            "name": "KUET",
            "program": "B.Sc. Engineering (Public)",
            "notes": "Khulna University of Engineering & Technology — strong public engineering university, admission via national test.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.kuet.ac.bd",
        },
        {
            "name": "RUET",
            "program": "B.Sc. Engineering (Public)",
            "notes": "Rajshahi University of Engineering & Technology — reputable public engineering university in northern Bangladesh.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.ruet.ac.bd",
        },
        {
            "name": "CUET",
            "program": "B.Sc. Engineering (Public)",
            "notes": "Chittagong University of Engineering & Technology — gateway to engineering careers in Chittagong's industrial corridor.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.cuet.ac.bd",
        },
        {
            "name": "BRAC University",
            "program": "B.Sc. Engineering (Private)",
            "notes": "Merit-based private engineering programs in Dhaka. Scholarships available for high A Level achievers.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.bracu.ac.bd",
        },
        {
            "name": "North South University (NSU)",
            "program": "B.Sc. Engineering (Private)",
            "notes": "One of Bangladesh's largest private universities with strong engineering and technology programs.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.northsouth.edu",
        },
        {
            "name": "Independent University, Bangladesh (IUB)",
            "program": "B.Sc. Engineering (Private)",
            "notes": "Accredited private engineering programs with practical focus and good industry placement.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.iub.edu.bd",
        },
    ],
    "Engineering|UK": [
        {
            "name": "University of Oxford",
            "program": "MEng Engineering Science",
            "notes": "Requires A*AA. PAT entrance test required. Broad 4-year MEng covering all engineering disciplines. Among the most competitive globally.",
            "al_req": [("9709","A*"), ("9702","A*")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.ox.ac.uk",
        },
        {
            "name": "University of Cambridge",
            "program": "MEng Engineering",
            "notes": "Requires A*A*A. STEP or ENGAA test required. Rigorous 4-year integrated MEng. Exceptional research and graduate employment.",
            "al_req": [("9709","A*"), ("9702","A*")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.cam.ac.uk",
        },
        {
            "name": "Imperial College London",
            "program": "MEng Engineering",
            "notes": "Requires A*AA. One of the world's top engineering institutions. Strong industry partnerships and graduate employment.",
            "al_req": [("9709","A*"), ("9702","A*")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.imperial.ac.uk",
        },
        {
            "name": "University College London (UCL)",
            "program": "BEng / MEng Engineering",
            "notes": "AAA entry. Broad engineering programs with strong research links and excellent London industry connections.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.ucl.ac.uk",
        },
        {
            "name": "University of Manchester",
            "program": "BEng / MEng Engineering",
            "notes": "AAA–AAB entry. Top Russell Group engineering with strong industrial partnerships. Wide range of specialisations.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.manchester.ac.uk",
        },
        {
            "name": "University of Edinburgh",
            "program": "BEng / MEng Engineering",
            "notes": "AAA entry. Scotland's leading engineering school with strong ties to Edinburgh's growing tech sector.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.ed.ac.uk",
        },
        {
            "name": "University of Sheffield",
            "program": "BEng Engineering",
            "notes": "ABB–BBB entry. Particularly strong in Mechanical, Civil and Aerospace Engineering. Good graduate employment.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": [],
            "website_url": "https://www.sheffield.ac.uk",
        },
        {
            "name": "University of Nottingham",
            "program": "BEng Engineering",
            "notes": "ABB–BBB entry. Wide range of engineering specialisations. Strong overseas campuses in Malaysia and China.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": [],
            "website_url": "https://www.nottingham.ac.uk",
        },
        {
            "name": "University of Bristol",
            "program": "BEng / MEng Engineering",
            "notes": "ABB–AAB entry. Strong in Aerospace, Electrical and Civil Engineering. Excellent graduate employment and industry links.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": [],
            "website_url": "https://www.bristol.ac.uk",
        },
    ],
    "Engineering|US": [
        {
            "name": "MIT",
            "program": "B.S. Engineering",
            "notes": "Holistic admissions. A Level A*/A in Maths and Physics expected alongside exceptional extracurriculars, research and SAT. #1 engineering school in the world.",
            "al_req": [("9709","A*"), ("9702","A*")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://web.mit.edu",
        },
        {
            "name": "Caltech",
            "program": "B.S. Engineering / Applied Science",
            "notes": "Extremely selective (3% acceptance). Very strong Maths, Physics and Chemistry A Levels expected. Deep focus on pure science and research.",
            "al_req": [("9709","A*"), ("9702","A*")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.caltech.edu",
        },
        {
            "name": "Stanford University",
            "program": "B.S. Engineering",
            "notes": "Holistic admissions. A Level A*/A expected alongside strong SAT, essays and extracurriculars. Exceptional Silicon Valley industry and startup ecosystem access.",
            "al_req": [("9709","A*"), ("9702","A*")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.stanford.edu",
        },
        {
            "name": "Purdue University",
            "program": "B.S. Engineering",
            "notes": "Top-10 US engineering school. A Level grades evaluated alongside SAT/ACT. Particularly strong in Aeronautics, Mechanical and Electrical Engineering.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": [],
            "website_url": "https://www.purdue.edu",
        },
        {
            "name": "Georgia Institute of Technology",
            "program": "B.S. Engineering",
            "notes": "Top-5 US public engineering school. A Level grades alongside SAT. Very strong computer and electrical engineering programs.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": [],
            "website_url": "https://www.gatech.edu",
        },
        {
            "name": "University of Michigan, Ann Arbor",
            "program": "B.S. Engineering",
            "notes": "Top US public university for engineering. A Level scores alongside SAT/ACT. Strong automotive and aerospace engineering heritage.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": [],
            "website_url": "https://www.umich.edu",
        },
    ],
    "Medicine|Bangladesh": [
        {
            "name": "Dhaka Medical College",
            "program": "MBBS (Public Medical College)",
            "notes": "Bangladesh's most prestigious public medical college. Admission via national MBBS test (BMDC). Biology A and Chemistry A required. Extremely competitive.",
            "al_req": [("9700","A"), ("9701","A"), ("9702","B")],
            "ol_strong": ["Biology","Chemistry","Physics"],
            "website_url": "https://dmc.gov.bd",
        },
        {
            "name": "Chittagong Medical College",
            "program": "MBBS (Public Medical College)",
            "notes": "One of Bangladesh's leading public medical colleges. Admission via national BMDC test. Strong clinical training facilities.",
            "al_req": [("9700","A"), ("9701","A"), ("9702","B")],
            "ol_strong": ["Biology","Chemistry","Physics"],
        },
        {
            "name": "Bangabandhu Sheikh Mujib Medical University (BSMMU)",
            "program": "MBBS / Postgraduate Medicine",
            "notes": "Bangladesh's only public medical university — the highest postgraduate medical institution. Accepts A Level graduates. Biology and Chemistry at A required.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.bsmmu.edu.bd",
        },
        {
            "name": "Private Medical Colleges, Bangladesh",
            "program": "MBBS (Private)",
            "notes": "Numerous BMDC-approved private medical colleges accept A Level graduates. Biology and Chemistry at B or above mandatory. Tuition ~BDT 20–30 lakh total.",
            "al_req": [("9700","B"), ("9701","B")],
            "ol_strong": ["Biology","Chemistry"],
        },
    ],
    "Medicine|UK": [
        {
            "name": "University of Oxford",
            "program": "BM BCh Medicine",
            "notes": "Requires A*AA. Chemistry compulsory. UCAT + interview. Pre-clinical/clinical split. Extremely competitive — one of the world's most rigorous medical degrees.",
            "al_req": [("9701","A*"), ("9700","A"), ("9702","A")],
            "ol_strong": ["Chemistry","Biology","Physics"],
            "website_url": "https://www.ox.ac.uk",
        },
        {
            "name": "University of Cambridge",
            "program": "MB BChir Medicine",
            "notes": "Requires A*AA. Chemistry compulsory. UCAT required. Pre-clinical science focus for first 3 years. World's most cited medical school.",
            "al_req": [("9701","A*"), ("9700","A"), ("9702","A")],
            "ol_strong": ["Chemistry","Biology","Physics"],
            "website_url": "https://www.cam.ac.uk",
        },
        {
            "name": "University College London (UCL)",
            "program": "MBBS Medicine",
            "notes": "AAA entry. Chemistry compulsory. UCAT required. Integrated PBL-based curriculum. Strong clinical training at UCLH and partner hospitals.",
            "al_req": [("9701","A"), ("9700","A")],
            "ol_strong": ["Chemistry","Biology"],
            "website_url": "https://www.ucl.ac.uk",
        },
        {
            "name": "King's College London",
            "program": "MBBS Medicine",
            "notes": "AAA entry. Chemistry compulsory. UCAT required. Integrated curriculum with early clinical exposure at Guy's and St Thomas' hospitals.",
            "al_req": [("9701","A"), ("9700","A")],
            "ol_strong": ["Chemistry","Biology"],
            "website_url": "https://www.kcl.ac.uk",
        },
        {
            "name": "University of Edinburgh",
            "program": "MBChB Medicine",
            "notes": "AAA entry. Chemistry compulsory. UCAT required. 6-year MBChB. Strong research culture and global reputation.",
            "al_req": [("9701","A"), ("9700","A")],
            "ol_strong": ["Chemistry","Biology"],
            "website_url": "https://www.ed.ac.uk",
        },
        {
            "name": "University of Bristol",
            "program": "MBBS Medicine",
            "notes": "AAA–ABB entry. Chemistry compulsory. UCAT required. Strong PBL curriculum with early patient contact.",
            "al_req": [("9701","B"), ("9700","B")],
            "ol_strong": [],
            "website_url": "https://www.bristol.ac.uk",
        },
        {
            "name": "University of Sheffield",
            "program": "MBChB Medicine",
            "notes": "AAA–ABB entry. Chemistry compulsory. UCAT required. Problem-based learning with excellent clinical training.",
            "al_req": [("9701","B"), ("9700","B")],
            "ol_strong": [],
            "website_url": "https://www.sheffield.ac.uk",
        },
        {
            "name": "University of Birmingham",
            "program": "MBChB Medicine",
            "notes": "AAA–ABB entry. Chemistry required. UCAT required. Good international student intake with strong NHS hospital placements.",
            "al_req": [("9701","B"), ("9700","B")],
            "ol_strong": [],
            "website_url": "https://www.birmingham.ac.uk",
        },
    ],
    "Computer Science|Bangladesh": [
        {
            "name": "BUET",
            "program": "B.Sc. CSE / EEE",
            "notes": "Top CS/EEE destination in Bangladesh. Math A and strong logical reasoning essential. Admission via BUET entrance test.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.buet.ac.bd",
        },
        {
            "name": "BRAC University",
            "program": "B.Sc. CSE",
            "notes": "Strong private CS program with active research labs and industry partnerships. Scholarships for top A Level achievers.",
            "al_req": [("9709","B")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.bracu.ac.bd",
        },
        {
            "name": "North South University (NSU)",
            "program": "B.Sc. CSE",
            "notes": "Large private CS program with good placement. One of the most popular CS destinations for private university applicants.",
            "al_req": [("9709","B")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.northsouth.edu",
        },
        {
            "name": "Independent University, Bangladesh (IUB)",
            "program": "B.Sc. CSE",
            "notes": "ABET-seeking CSE program with practical curriculum. Good option for students targeting software careers in Dhaka.",
            "al_req": [("9709","B")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.iub.edu.bd",
        },
    ],
    "Computer Science|UK": [
        {
            "name": "University of Oxford",
            "program": "B.A. Computer Science",
            "notes": "A*AA required. Mathematics compulsory. MAT entrance test required. Theoretical and applied focus. Elite global outcomes.",
            "al_req": [("9709","A*"), ("9618","A")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.ox.ac.uk",
        },
        {
            "name": "University of Cambridge",
            "program": "B.A. Computer Science (Tripos)",
            "notes": "A*A*A required. Mathematics compulsory. Broad curriculum covering theory, AI, systems and software. STEP recommended.",
            "al_req": [("9709","A*"), ("9618","A")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.cam.ac.uk",
        },
        {
            "name": "Imperial College London",
            "program": "B.Eng / MEng Computing",
            "notes": "A*AA required. Mathematics compulsory. One of Europe's top CS schools with outstanding industry placement.",
            "al_req": [("9709","A*"), ("9618","A")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.imperial.ac.uk",
        },
        {
            "name": "University College London (UCL)",
            "program": "B.Sc. Computer Science",
            "notes": "AAA–AAB. Mathematics strongly preferred. Strong AI and machine learning research. Excellent London tech ecosystem access.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.ucl.ac.uk",
        },
        {
            "name": "University of Edinburgh",
            "program": "B.Sc. Computer Science",
            "notes": "AAA. World-leading AI and informatics school. Home of the Informatics Forum — one of Europe's top CS research centres.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.ed.ac.uk",
        },
        {
            "name": "University of Warwick",
            "program": "B.Sc. Computer Science",
            "notes": "AAA–AAB. Mathematics required. Strong theoretical CS foundation with excellent industry placements. Part of the Midlands tech corridor.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.warwick.ac.uk",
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
            "name": "BRAC University Business School",
            "program": "BBA",
            "notes": "Good private business program in Dhaka. A Level Economics or Business preferred but not mandatory.",
            "al_req": [],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.bracu.ac.bd",
        },
        {
            "name": "North South University (NSU)",
            "program": "BBA",
            "notes": "Popular private BBA program. Flexible entry for A Level holders. Strong alumni network in Bangladesh's corporate sector.",
            "al_req": [],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.northsouth.edu",
        },
    ],
    "Business|UK": [
        {
            "name": "London School of Economics (LSE)",
            "program": "B.Sc. Economics / Management",
            "notes": "AAA. Economics and Mathematics A Levels strongly preferred. Globally ranked top-5 for social sciences. Strong City of London finance placement.",
            "al_req": [("9708","A"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.lse.ac.uk",
        },
        {
            "name": "University of Warwick",
            "program": "B.Sc. Accounting and Finance / Management",
            "notes": "AAA. Warwick Business School is one of the UK's highest-ranked. Mathematics A Level preferred. Excellent corporate placements.",
            "al_req": [("9708","A"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.warwick.ac.uk",
        },
        {
            "name": "University of Bath",
            "program": "B.Sc. Business Administration",
            "notes": "AAA. Bath School of Management is renowned for its industry placement year (The Bath Year). Strong links with FTSE 500 companies.",
            "al_req": [("9708","A"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.bath.ac.uk",
        },
        {
            "name": "University of Manchester",
            "program": "B.Sc. Business Management",
            "notes": "ABB–AAB. Alliance Manchester Business School is triple-accredited. Good placement year opportunities across industries.",
            "al_req": [("9708","B")],
            "ol_strong": [],
            "website_url": "https://www.manchester.ac.uk",
        },
        {
            "name": "University of Birmingham",
            "program": "B.Com Business",
            "notes": "ABB–AAB. Birmingham Business School has a strong corporate network. Good placement year options.",
            "al_req": [("9708","B")],
            "ol_strong": [],
            "website_url": "https://www.birmingham.ac.uk",
        },
        {
            "name": "University of Exeter",
            "program": "B.Sc. Business and Management",
            "notes": "ABB–AAB. Exeter Business School ranked highly for student satisfaction. Strong sustainability and innovation focus.",
            "al_req": [("9708","B")],
            "ol_strong": [],
            "website_url": "https://www.exeter.ac.uk",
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
            "name": "BRAC University School of Law",
            "program": "LL.B.",
            "notes": "Private law program with good bar passage rates and moot court culture. English proficiency critical.",
            "al_req": [],
            "ol_strong": ["English Language"],
            "website_url": "https://www.bracu.ac.bd",
        },
        {
            "name": "North South University (NSU)",
            "program": "LL.B.",
            "notes": "Private law program with active legal aid clinics. Flexible entry for A Level holders.",
            "al_req": [],
            "ol_strong": ["English Language"],
            "website_url": "https://www.northsouth.edu",
        },
    ],
    "Law|UK": [
        {
            "name": "University of Oxford",
            "program": "BA Law (Jurisprudence)",
            "notes": "A*AA. No specific subjects required but essay-based A Levels preferred. LNAT required. BCL is the world's leading postgraduate law degree.",
            "al_req": [("9093","A")],
            "ol_strong": ["English Language","History"],
            "website_url": "https://www.ox.ac.uk",
        },
        {
            "name": "University of Cambridge",
            "program": "BA Law (Tripos)",
            "notes": "A*AA. Essay subjects preferred. No LNAT — uses own interview process. Exceptionally rigorous legal education.",
            "al_req": [("9093","A")],
            "ol_strong": ["English Language","History"],
            "website_url": "https://www.cam.ac.uk",
        },
        {
            "name": "University College London (UCL)",
            "program": "LL.B.",
            "notes": "AAA. LNAT required. Strong international and comparative law focus. Excellent London legal market connections.",
            "al_req": [],
            "ol_strong": ["English Language"],
            "website_url": "https://www.ucl.ac.uk",
        },
        {
            "name": "King's College London",
            "program": "LL.B.",
            "notes": "AAA–AAB. LNAT required. Strong commercial law and human rights specialisms. Located in London's legal district.",
            "al_req": [],
            "ol_strong": ["English Language"],
            "website_url": "https://www.kcl.ac.uk",
        },
        {
            "name": "Durham University",
            "program": "LL.B.",
            "notes": "AAA–AAB. No LNAT required. High quality teaching with strong mooting culture. Popular with international students.",
            "al_req": [],
            "ol_strong": ["English Language"],
            "website_url": "https://www.durham.ac.uk",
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
            "name": "BRAC University",
            "program": "BA / B.Sc.",
            "notes": "Flexible liberal arts and sciences programs. Good option for A Level holders still exploring career paths.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://www.bracu.ac.bd",
        },
        {
            "name": "North South University (NSU)",
            "program": "BA / B.Sc.",
            "notes": "Wide range of arts and sciences programs. One of the most accessible private universities for A Level graduates.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://www.northsouth.edu",
        },
        {
            "name": "Independent University, Bangladesh (IUB)",
            "program": "BA / B.Sc.",
            "notes": "Flexible undergraduate programs with a liberal arts approach. Good campus life and student activities.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://www.iub.edu.bd",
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
            "name": "University of Toronto",
            "program": "B.Eng Engineering Science",
            "notes": "QS top-20 globally. A Level Maths and Physics at A or above. Engineering Science is one of Canada's most rigorous programs with strong research links.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.utoronto.ca",
        },
        {
            "name": "University of British Columbia (UBC)",
            "program": "B.ASc Engineering",
            "notes": "Canada's #2 ranked university. A Level Maths and Physics at A. Strong Applied Science faculty. Excellent co-op and industry placement.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.ubc.ca",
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
            "name": "University of British Columbia (UBC)",
            "program": "B.Sc. Computer Science",
            "notes": "Excellent CS program with strong AI and software research. A Level Mathematics required at A. Great co-op program with BC's tech sector.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.ubc.ca",
        },
        {
            "name": "University of Toronto",
            "program": "B.Sc. Computer Science",
            "notes": "World-class CS faculty. A Level Mathematics required at A. Home to the Vector Institute for AI — exceptional research opportunities.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.utoronto.ca",
        },
    ],
    "Medicine|Canada": [
        {
            "name": "University of Toronto",
            "program": "MD (Doctor of Medicine)",
            "notes": "Canada's top medical school. Most Canadian MD programs require a completed undergraduate degree first. A Level Biology and Chemistry at A needed for the pre-med science pathway.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.utoronto.ca",
        },
        {
            "name": "McGill University",
            "program": "MD (Doctor of Medicine)",
            "notes": "One of Canada's oldest medical schools with global reputation. MCAT required for MD entry. Strong bilingual environment. A Level Biology and Chemistry at A required for pre-med pathway.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.mcgill.ca",
        },
    ],
    "Business|Canada": [
        {
            "name": "Ivey Business School (Western University)",
            "program": "HBA",
            "notes": "Canada's premier case-method business school. Competitive entry after 2 years of undergraduate study. Mathematics A Level preferred. Strong Wall Street and Bay Street recruitment.",
            "al_req": [("9708","B"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.ivey.uwo.ca",
        },
        {
            "name": "Rotman School of Management (University of Toronto)",
            "program": "BBA",
            "notes": "Canada's highest-ranked business school. Strong finance, consulting and tech management programs. Mathematics A Level preferred.",
            "al_req": [("9708","B"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.rotman.utoronto.ca",
        },
    ],
    # ── Australia ───────────────────────────────────────────────────────────────
    "Engineering|Australia": [
        {
            "name": "University of Melbourne",
            "program": "B.Eng (Honours)",
            "notes": "Go8 — Australia's top-ranked university. A Level Maths and Physics at A required. ATAR equivalent ~96+. 3-year B.Sc. + 2-year M.Eng pathway widely used.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.unimelb.edu.au",
        },
        {
            "name": "University of New South Wales (UNSW Sydney)",
            "program": "B.Eng (Honours)",
            "notes": "Go8 — leading engineering school in Sydney. Strong industry ties with Australia's mining, tech and finance sectors. A Level Maths and Physics at A.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.unsw.edu.au",
        },
        {
            "name": "Monash University",
            "program": "B.Eng (Honours)",
            "notes": "Go8 — strong engineering with excellent industry partnerships. Particularly noted for Mechanical, Chemical and Civil Engineering. A Level Maths at B+.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.monash.edu",
        },
        {
            "name": "University of Queensland (UQ)",
            "program": "B.Eng (Honours)",
            "notes": "Go8 — strong mining, chemical and electrical engineering. Brisbane's tech sector growing rapidly. A Level Maths and Physics at B.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.uq.edu.au",
        },
        {
            "name": "University of Adelaide",
            "program": "B.Eng (Honours)",
            "notes": "Go8 — strong defence, petroleum and mining engineering programs. Good scholarship opportunities for international students. A Level Maths at B.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.adelaide.edu.au",
        },
    ],
    "Computer Science|Australia": [
        {
            "name": "University of Melbourne",
            "program": "B.Sc. Computing and Software Systems",
            "notes": "Top-ranked Australian CS. Mathematics A Level required at A. Strong AI and software engineering research. 3+2 B.Sc./M.CS pathway highly regarded.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.unimelb.edu.au",
        },
        {
            "name": "Australian National University (ANU)",
            "program": "B.Sc. Computing",
            "notes": "Highly ranked for cybersecurity and theoretical CS. Mathematics A Level required. Strong research culture — many students publish undergraduate research.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.anu.edu.au",
        },
        {
            "name": "University of New South Wales (UNSW Sydney)",
            "program": "B.CS Computer Science",
            "notes": "Strong industry-oriented CS with deep links to Sydney's fintech and startup ecosystem. A Level Mathematics at B.",
            "al_req": [("9709","B")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.unsw.edu.au",
        },
        {
            "name": "Queensland University of Technology (QUT)",
            "program": "B.IT Information Technology",
            "notes": "Known as 'Australia's university of technology'. Strong industry project-based CS curriculum. Good tech placement in Brisbane's growing sector.",
            "al_req": [("9709","B")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.qut.edu.au",
        },
    ],
    "Medicine|Australia": [
        {
            "name": "University of Melbourne",
            "program": "MD (Doctor of Medicine)",
            "notes": "Highly competitive graduate-entry MD. A Level Biology and Chemistry at A* required. GAMSAT also required. One of Australia's most prestigious medical schools.",
            "al_req": [("9700","A*"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.unimelb.edu.au",
        },
        {
            "name": "Monash University",
            "program": "MBBS Medicine",
            "notes": "One of Australia's oldest and most respected medical schools. Undergraduate and graduate entry available. UCAT-ANZ required. A Level Biology and Chemistry at A.",
            "al_req": [("9700","A*"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.monash.edu",
        },
    ],
    "Business|Australia": [
        {
            "name": "University of Melbourne",
            "program": "B.Com",
            "notes": "Highly regarded Australian business degree. Strong global alumni networks. Go8 triple-accredited business school.",
            "al_req": [("9708","B")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.unimelb.edu.au",
        },
        {
            "name": "University of New South Wales (UNSW Sydney)",
            "program": "B.Com",
            "notes": "UNSW Business School is AACSB-accredited with strong finance and accounting programs. Good placement in Sydney's corporate sector.",
            "al_req": [("9708","B")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.unsw.edu.au",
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
            "website_url": "https://www.nus.edu.sg",
        },
        {
            "name": "Nanyang Technological University (NTU)",
            "program": "B.Eng Engineering",
            "notes": "Asia's second-ranked engineering university. Strong focus on applied engineering and sustainability. Maths and Physics at A required.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.ntu.edu.sg",
        },
    ],
    "Computer Science|Singapore": [
        {
            "name": "NUS School of Computing",
            "program": "B.Comp Computer Science",
            "notes": "Asia's top CS school. Internationally recognised — alumni in top Silicon Valley companies. A Level Mathematics at A*. Very competitive.",
            "al_req": [("9709","A*"), ("9618","A")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.nus.edu.sg",
        },
        {
            "name": "NTU College of Computing and Data Science",
            "program": "B.Eng Computer Engineering",
            "notes": "Strong applied CS and AI programs. Mathematics at A required. Generous scholarship schemes for international students.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.ntu.edu.sg",
        },
    ],
    "Medicine|Singapore": [
        {
            "name": "NUS Yong Loo Lin School of Medicine",
            "program": "MBBS",
            "notes": "Asia's top medical school. Extremely competitive — Biology and Chemistry at A* expected. Interview and selection tests required.",
            "al_req": [("9700","A*"), ("9701","A*")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.nus.edu.sg",
        },
    ],
    "Business|Singapore": [
        {
            "name": "NUS Business School",
            "program": "B.Biz / BBA",
            "notes": "Asia's top business school with strong global rankings and excellent finance/consulting placement.",
            "al_req": [("9708","A"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.nus.edu.sg",
        },
    ],
    # ── Germany ─────────────────────────────────────────────────────────────────
    "Engineering|Germany": [
        {
            "name": "Technical University of Munich (TUM)",
            "program": "B.Sc. Engineering",
            "notes": "QS #28 globally, Europe's top technical university. Near-zero tuition (~€150/semester). English-taught programmes available. Outstanding industry links with BMW, Siemens, MAN.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.tum.de",
        },
        {
            "name": "RWTH Aachen University",
            "program": "B.Sc. Engineering",
            "notes": "Europe's largest technical university. World-class Mechanical and Electrical Engineering. Near-zero tuition. German B2 for most programmes; English tracks expanding.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.rwth-aachen.de",
        },
        {
            "name": "Karlsruhe Institute of Technology (KIT)",
            "program": "B.Sc. Engineering",
            "notes": "Top German engineering university in Karlsruhe. Strong in Electrical, Mechanical and Civil Engineering. Near-zero tuition. English-taught tracks available.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.kit.edu",
        },
        {
            "name": "TU Berlin",
            "program": "B.Sc. Engineering",
            "notes": "Berlin's leading technical university. Strong industry links with Germany's capital city tech and startup ecosystem. Several English-taught programmes. Near-zero tuition.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.tu.berlin",
        },
    ],
    "Computer Science|Germany": [
        {
            "name": "Technical University of Munich (TUM)",
            "program": "B.Sc. Computer Science",
            "notes": "Europe's top CS school. Strong AI and systems research. English-taught BSc Computer Science available. Near-zero tuition. Top recruitment by Google, Microsoft, Amazon.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.tum.de",
        },
        {
            "name": "Saarland University",
            "program": "B.Sc. Computer Science",
            "notes": "CS department is world-renowned — home to the Max Planck Institute for Software Systems and CISPA cybersecurity centre. Near-zero tuition. English-taught tracks available.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.uni-saarland.de",
        },
    ],
    "Medicine|Germany": [
        {
            "name": "Heidelberg University",
            "program": "M.D. (Medizin)",
            "notes": "Germany's oldest university and top medical school. German-taught — C1 German required. Near-zero tuition. Admissions via numerus clausus (NC) — equivalent of A*AA needed.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.uni-heidelberg.de",
        },
        {
            "name": "Charité – Universitätsmedizin Berlin",
            "program": "M.D. (Medizin)",
            "notes": "Europe's largest university hospital and medical school. German-taught — C1 German required. Near-zero tuition. World-class research and clinical training.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.charite.de",
        },
    ],

    # ── Japan ─────────────────────────────────────────────────────────────────
    "Engineering|Japan": [
        {
            "name": "University of Tokyo (UTokyo)",
            "program": "B.Eng / Faculty of Engineering",
            "notes": "Japan's highest-ranked university (QS #28 globally). English-taught PEAK and MERIT programmes available. National university tuition ~¥535,800/year (~$3,500). MEXT Scholarship covers full fees + living allowance.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.u-tokyo.ac.jp/en/",
        },
        {
            "name": "Kyoto University",
            "program": "B.Eng Engineering",
            "notes": "QS #38 globally. Japan's second most prestigious university. Growing English-taught programmes in engineering. MEXT Scholarship covers full fees + living allowance.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.kyoto-u.ac.jp/en",
        },
        {
            "name": "Institute of Science Tokyo (formerly Tokyo Tech)",
            "program": "B.Eng Engineering",
            "notes": "QS top-100. Renamed from Tokyo Institute of Technology in 2024. English-medium programs for international students. MEXT Scholarship available. Exceptional engineering research.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.isct.ac.jp/en",
        },
        {
            "name": "Osaka University",
            "program": "B.Eng Engineering",
            "notes": "Top-10 Japanese university with English-medium engineering programmes. JASSO scholarships available. Strong semiconductor, medical devices and robotics research.",
            "al_req": [("9709","B"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.osaka-u.ac.jp/en",
        },
        {
            "name": "Tohoku University",
            "program": "B.Eng Engineering",
            "notes": "Top Japanese engineering research university. Strong materials science, robotics and electrical engineering. English-medium programmes available. JASSO scholarships.",
            "al_req": [("9709","B"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.tohoku.ac.jp/en/",
        },
    ],
    "Computer Science|Japan": [
        {
            "name": "University of Tokyo (UTokyo)",
            "program": "B.Sc. Information Science",
            "notes": "Japan's #1 university. PEAK programme and CS English tracks accept international students. Near-zero tuition at national universities. World-leading AI and systems research.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.u-tokyo.ac.jp/en/",
        },
        {
            "name": "Institute of Science Tokyo (formerly Tokyo Tech)",
            "program": "B.Sc. Computer Science",
            "notes": "Renamed from Tokyo Institute of Technology in 2024. English-medium CS tracks for international students. Strong AI, robotics and software systems research.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.isct.ac.jp/en",
        },
        {
            "name": "Waseda University",
            "program": "B.Sc. Computer Science and Engineering",
            "notes": "Leading private university in Tokyo with fully English-medium international programmes. Tuition ~¥1.4M/year. Merit scholarships available. Strong industry links with Sony, NEC, Fujitsu.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.waseda.jp/top/en",
        },
    ],
    "Medicine|Japan": [
        {
            "name": "University of Tokyo (UTokyo) — Faculty of Medicine",
            "program": "M.D. Medicine (6 years)",
            "notes": "Japan's most prestigious medical school. Japanese-taught — N2/N1 Japanese proficiency required. Extremely competitive admission. MEXT Scholarship covers all fees for qualifying international students.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.u-tokyo.ac.jp/en/",
        },
        {
            "name": "Kyoto University — Faculty of Medicine",
            "program": "M.D. Medicine (6 years)",
            "notes": "Japan's second most prestigious medical school. Japanese-taught — N2 Japanese required. World-class research hospitals. MEXT Scholarship available.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.kyoto-u.ac.jp/en",
        },
    ],
    "Business|Japan": [
        {
            "name": "Hitotsubashi University",
            "program": "B.Com Business/Economics",
            "notes": "Japan's premier business and economics university. Strong Japanese corporate recruitment. English-taught ICS programme available for international students.",
            "al_req": [("9708","B"), ("9609","C")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.hit-u.ac.jp/eng/",
        },
        {
            "name": "Keio University",
            "program": "B.B.A. / Faculty of Policy Management",
            "notes": "Japan's top private university for business. English-taught Faculty of Policy Management available. Strong corporate recruitment networks domestically and regionally.",
            "al_req": [("9708","B"), ("9609","C")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.keio.ac.jp/en/",
        },
    ],

    # ── South Korea ───────────────────────────────────────────────────────────
    "Engineering|South Korea": [
        {
            "name": "KAIST (Korea Advanced Institute of Science & Technology)",
            "program": "B.Sc. Engineering",
            "notes": "South Korea's #1 science/tech university (QS top-70). Fully English-taught. KAIST Scholarship covers full tuition + ₩3.5M/semester stipend. Outstanding STEM research.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.kaist.ac.kr/en/",
        },
        {
            "name": "Seoul National University (SNU)",
            "program": "B.Eng Engineering",
            "notes": "South Korea's most prestigious university (QS #33 globally). KGSP covers full tuition + stipend + Korean language training. English-medium courses expanding.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://en.snu.ac.kr",
        },
        {
            "name": "POSTECH",
            "program": "B.Sc. Engineering",
            "notes": "Highly selective research university in Pohang (QS #136). Scholarships for international students. Very strong ties with Samsung, LG, POSCO. Small cohort = high faculty ratio.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.postech.ac.kr/eng/",
        },
        {
            "name": "UNIST (Ulsan National Institute of Science & Technology)",
            "program": "B.Sc. Engineering",
            "notes": "Science/technology-focused national university in Ulsan. Scholarships for international students. Strong industry connections with Korean energy and manufacturing sectors.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.unist.ac.kr/",
        },
    ],
    "Computer Science|South Korea": [
        {
            "name": "KAIST",
            "program": "B.Sc. Computer Science / AI",
            "notes": "World-ranked CS and AI programmes. Fully English-taught. KAIST Scholarship covers full tuition + stipend. Top pipeline to Korea's tech giants (Samsung, Kakao, Naver).",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.kaist.ac.kr/en/",
        },
        {
            "name": "Seoul National University (SNU)",
            "program": "B.Sc. Computer Science and Engineering",
            "notes": "South Korea's most prestigious CS programme. Highly competitive. KGSP scholarship available. Strong AI and semiconductor R&D ecosystem.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://en.snu.ac.kr",
        },
        {
            "name": "Yonsei University",
            "program": "B.Sc. Computer Science",
            "notes": "Part of the SKY university group. Underwood International College offers fully English-medium degrees. Merit scholarships available. Strong fintech and startup ecosystem in Seoul.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.yonsei.ac.kr/en_sc/",
        },
    ],
    "Medicine|South Korea": [
        {
            "name": "Seoul National University (SNU) — College of Medicine",
            "program": "M.D. Medicine (6 years)",
            "notes": "South Korea's top medical school. SNU Hospital is the leading tertiary care centre. Korean-medium instruction — Korean language proficiency required. KGSP covers full costs for qualifying international students.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://en.snu.ac.kr",
        },
        {
            "name": "Yonsei University — Severance College of Medicine",
            "program": "M.D. Medicine (6 years)",
            "notes": "Yonsei's Severance Hospital is one of Korea's top medical centres. Korean-medium. KGSP and institutional scholarships available for international students.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.yonsei.ac.kr/en_sc/",
        },
    ],
    "Business|South Korea": [
        {
            "name": "Seoul National University (SNU)",
            "program": "B.B.A. Business Administration",
            "notes": "Korea's most prestigious business school. Dominates top Korean corporate recruiting. English-medium tracks available. KGSP scholarship covers full costs.",
            "al_req": [("9708","B"), ("9609","C")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://en.snu.ac.kr",
        },
        {
            "name": "Yonsei University",
            "program": "B.B.A. Business Administration",
            "notes": "Part of the SKY group. Underwood International College offers English-medium tracks. Strong fintech/consulting placement. Institutional scholarships available.",
            "al_req": [("9708","B"), ("9609","C")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.yonsei.ac.kr/en_sc/",
        },
        {
            "name": "Korea University",
            "program": "B.B.A. Business Administration",
            "notes": "Part of the SKY group. Korea University Business School is AACSB-accredited. English-medium international programmes. Strong alumni networks in Korean finance and industry.",
            "al_req": [("9708","B"), ("9609","C")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.korea.ac.kr/mbshome/mbs/eng/",
        },
    ],

    # ── New Zealand ───────────────────────────────────────────────────────────
    "Engineering|New Zealand": [
        {
            "name": "University of Auckland",
            "program": "B.Eng (Hons) Engineering",
            "notes": "New Zealand's #1 university (QS top-100). Strong engineering in Civil, Mechanical, Electrical, Biomedical. International tuition ~NZD 38,000/year. Post-Study Work Visa up to 3 years.",
            "al_req": [("9709","B"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.auckland.ac.nz",
        },
        {
            "name": "University of Canterbury",
            "program": "B.Eng (Hons) Engineering",
            "notes": "Renowned for earthquake and software engineering. Christchurch tech sector growing rapidly. International tuition ~NZD 33,000/year. Strong practical focus and industry placements.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.canterbury.ac.nz",
        },
        {
            "name": "Victoria University of Wellington (Te Herenga Waka)",
            "program": "B.Eng (Hons) Engineering",
            "notes": "Wellington's leading engineering school with strong networks in New Zealand's government and technology sectors. International tuition ~NZD 35,000/year.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.wgtn.ac.nz",
        },
    ],
    "Computer Science|New Zealand": [
        {
            "name": "University of Auckland",
            "program": "B.Sc. Computer Science",
            "notes": "NZ's highest ranked CS programme. Post-Study Work Visa up to 3 years. Strong AI, software engineering and data science research. International tuition ~NZD 38,000/year.",
            "al_req": [("9709","C"), ("9618","C")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.auckland.ac.nz",
        },
        {
            "name": "Victoria University of Wellington (Te Herenga Waka)",
            "program": "B.Sc. Computer Science",
            "notes": "Strong AI and software engineering school. Wellington's links to NZ's growing tech sector. Post-Study Work Visa up to 3 years. International tuition ~NZD 33,000/year.",
            "al_req": [("9709","C"), ("9618","C")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.wgtn.ac.nz",
        },
    ],
    "Medicine|New Zealand": [
        {
            "name": "University of Auckland",
            "program": "M.B.Ch.B. Medicine (6 years)",
            "notes": "One of only two NZ medical schools. Extremely competitive — entry via Health Sciences First Year. International tuition ~NZD 90,000/year. Graduates eligible for NZ Medical Council registration.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.auckland.ac.nz",
        },
        {
            "name": "University of Otago",
            "program": "M.B.Ch.B. Medicine (6 years)",
            "notes": "New Zealand's oldest and only other medical school. Entry via First Year Health Sciences. Dunedin campus with world-class clinical training facilities. International tuition ~NZD 90,000/year.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.otago.ac.nz",
        },
    ],
    "Business|New Zealand": [
        {
            "name": "University of Auckland Business School",
            "program": "B.Com / B.B.A.",
            "notes": "AACSB and EQUIS double-accredited. Strong finance and marketing programmes. International tuition ~NZD 35,000/year. Post-Study Work Visa 1-3 years after graduation.",
            "al_req": [("9708","C"), ("9609","C")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.auckland.ac.nz",
        },
        {
            "name": "Victoria University of Wellington (Te Herenga Waka)",
            "program": "B.Com Business",
            "notes": "Strong in public policy, economics and finance. Wellington location gives direct access to New Zealand's government and financial sector employers. Tuition ~NZD 30,000/year.",
            "al_req": [("9708","D"), ("9609","D")],
            "ol_strong": ["Economics"],
            "website_url": "https://www.wgtn.ac.nz",
        },
        {
            "name": "Massey University",
            "program": "B.Com Business",
            "notes": "Strong agribusiness, entrepreneurship and aviation management programs. Multiple campuses across NZ. Lower tuition ~NZD 28,000/year. Good option for students targeting NZ's primary industries.",
            "al_req": [("9708","D"), ("9609","D")],
            "ol_strong": ["Economics"],
            "website_url": "https://www.massey.ac.nz",
        },
    ],

    # ── Malaysia ──────────────────────────────────────────────────────────────
    "Engineering|Malaysia": [
        {
            "name": "Universiti Malaya (UM)",
            "program": "B.Eng Engineering",
            "notes": "Malaysia's top university (QS #65). Accepts A Level holders directly. Affordable international tuition ~RM 20,000/year. Petronas and government scholarships available.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.um.edu.my",
        },
        {
            "name": "Universiti Teknologi Malaysia (UTM)",
            "program": "B.Eng Engineering",
            "notes": "Malaysia's premier engineering-focused university. Strong industry links with Malaysia's construction and tech sectors. International tuition ~RM 18,000–25,000/year.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.utm.my",
        },
        {
            "name": "Monash University Malaysia",
            "program": "B.Eng Engineering",
            "notes": "Australian-franchised campus awarding a globally recognised Monash degree. English-medium. Tuition ~RM 45,000–55,000/year. Strong graduate employment in manufacturing and O&G.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.monash.edu.my",
        },
        {
            "name": "Heriot-Watt University Malaysia",
            "program": "B.Eng Engineering",
            "notes": "Scottish-franchised campus awarding a UK Heriot-Watt degree. English-medium. Strong in Petroleum, Chemical and Electrical Engineering. Tuition ~RM 40,000–50,000/year.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.hw.ac.uk/malaysia",
        },
        {
            "name": "Taylor's University",
            "program": "B.Eng Engineering",
            "notes": "Strong UK dual-award engineering links. Good scholarships for A Level high achievers. Tuition ~RM 35,000–45,000/year.",
            "al_req": [("9709","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://university.taylors.edu.my",
        },
        {
            "name": "Asia Pacific University (APU)",
            "program": "B.Eng Engineering",
            "notes": "Ranked among the world's top young universities with 130+ nationalities. UK dual-award from Staffordshire University. Tuition ~RM 28,000–38,000/year.",
            "al_req": [("9709","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.apu.edu.my",
        },
    ],
    "Computer Science|Malaysia": [
        {
            "name": "Universiti Malaya (UM)",
            "program": "B.Sc. Computer Science",
            "notes": "Malaysia's highest ranked CS faculty. Affordable public university tuition. Strong links with Malaysia's Digital Economy and MSC tech corridor.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.um.edu.my",
        },
        {
            "name": "Universiti Putra Malaysia (UPM)",
            "program": "B.Sc. Computer Science",
            "notes": "Strong public CS programme. Affordable tuition. Known for data science and systems engineering research.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.upm.edu.my",
        },
        {
            "name": "Asia Pacific University (APU)",
            "program": "B.Sc. Computer Science / Software Engineering",
            "notes": "UK dual-award from Staffordshire University. Strong internship pipeline to Cyberjaya tech multinationals. 130+ nationalities on campus. Tuition ~RM 30,000–38,000/year.",
            "al_req": [("9709","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.apu.edu.my",
        },
        {
            "name": "Sunway University",
            "program": "B.Sc. Computer Science",
            "notes": "Partners with Lancaster University (UK). Strong industry project placements in Malaysia's fintech and e-commerce sector. Tuition ~RM 28,000–35,000/year.",
            "al_req": [("9709","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.sunway.edu.my",
        },
        {
            "name": "Taylor's University",
            "program": "B.Sc. Computer Science",
            "notes": "Strong UK dual-award CS programs. Good scholarships for A Level high achievers. Active coding clubs and hackathon culture. Tuition ~RM 28,000–35,000/year.",
            "al_req": [("9709","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://university.taylors.edu.my",
        },
    ],
    "Medicine|Malaysia": [
        {
            "name": "Universiti Malaya (UM)",
            "program": "MBBS (5 years)",
            "notes": "Malaysia's top medical school (QS top-100 for Clinical Medicine). A Level Biology and Chemistry at A required. Very competitive for international applicants. Tuition ~RM 18,000/year (public).",
            "al_req": [("9700","A"), ("9701","A"), ("9702","B")],
            "ol_strong": ["Biology","Chemistry","Physics"],
            "website_url": "https://www.um.edu.my",
        },
        {
            "name": "Universiti Kebangsaan Malaysia (UKM)",
            "program": "MBBS (5 years)",
            "notes": "National University of Malaysia — excellent clinical training at UKM Medical Centre. A Level Biology and Chemistry at A required. Affordable public university tuition.",
            "al_req": [("9700","A"), ("9701","A"), ("9702","B")],
            "ol_strong": ["Biology","Chemistry","Physics"],
            "website_url": "https://www.ukm.my",
        },
        {
            "name": "RCSI & UCD Malaysia",
            "program": "MBBS (5 years)",
            "notes": "Irish-affiliated MBBS recognised worldwide. Same degree as Dublin RCSI. A Level Biology and Chemistry at B. Total tuition ~RM 100,000–130,000.",
            "al_req": [("9700","B"), ("9701","B")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.rcsiucd.edu.my",
        },
        {
            "name": "Monash University Malaysia — Medicine",
            "program": "MBBS (5 years)",
            "notes": "Awards the same Monash University MBBS as the Australian campus. Globally recognised. A Level Biology and Chemistry at B. Total tuition ~RM 140,000–150,000.",
            "al_req": [("9700","B"), ("9701","B")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.monash.edu.my",
        },
    ],
    "Business|Malaysia": [
        {
            "name": "Universiti Malaya (UM)",
            "program": "BBA / B.Acc Business Administration",
            "notes": "Malaysia's most prestigious business and economics faculty. Low public university tuition (~RM 10,000–15,000/year).",
            "al_req": [("9708","C"), ("9709","C")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.um.edu.my",
        },
        {
            "name": "Universiti Teknologi MARA (UiTM)",
            "program": "BBA / B.Acc Business Administration",
            "notes": "Southeast Asia's largest university. Strong accounting and business programs. Very affordable public university tuition. Active ACCA and ICAEW partnership.",
            "al_req": [("9708","C"), ("9709","C")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.uitm.edu.my",
        },
        {
            "name": "Sunway University",
            "program": "BBA / B.Com",
            "notes": "Partners with Lancaster University (UK) for dual-award degrees. Excellent corporate links in Malaysia's financial sector. Strong ACCA pathway. Tuition ~RM 28,000–35,000/year.",
            "al_req": [],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.sunway.edu.my",
        },
        {
            "name": "Taylor's University",
            "program": "BBA / B.Com",
            "notes": "Strong ACCA and CFA pathways. Good scholarships for A Level graduates. Excellent industry links in Malaysia's growing financial sector. Tuition ~RM 25,000–32,000/year.",
            "al_req": [],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://university.taylors.edu.my",
        },
    ],
    "Law|Malaysia": [
        {
            "name": "Universiti Malaya (UM) Law Faculty",
            "program": "LL.B.",
            "notes": "Malaysia's most prestigious law school, producing graduates for the Malaysian Bar and regional legal markets. English-medium. A Level English Language strongly recommended.",
            "al_req": [("9093","B")],
            "ol_strong": ["English Language","History"],
            "website_url": "https://www.um.edu.my",
        },
    ],
    "General|Malaysia": [
        {
            "name": "Universiti Malaya (UM)",
            "program": "Various B.Sc. / B.A.",
            "notes": "Malaysia's top public university offers broad arts and science degrees. English-medium for most programmes. Affordable tuition ~RM 10,000–18,000/year.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://www.um.edu.my",
        },
        {
            "name": "Universiti Kebangsaan Malaysia (UKM)",
            "program": "Various B.Sc. / B.A.",
            "notes": "Strong humanities, social sciences and sciences programmes. Malaysia's national university with affordable public tuition and active student life.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://www.ukm.my",
        },
        {
            "name": "Universiti Sains Malaysia (USM)",
            "program": "Various B.Sc. / B.A.",
            "notes": "Malaysia's first APEX university. Strong in humanities, social sciences and applied sciences. Penang campus offers excellent quality of life at affordable cost.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://www.usm.my",
        },
    ],

    # ── UAE ───────────────────────────────────────────────────────────────────
    "Engineering|UAE": [
        {
            "name": "Khalifa University",
            "program": "B.Sc. Engineering",
            "notes": "Abu Dhabi's top research university (QS ~200). Full scholarships for high achievers. English-medium. Strong links with ADNOC, Mubadala and Abu Dhabi's aerospace sector.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.ku.ac.ae",
        },
        {
            "name": "UAE University (UAEU)",
            "program": "B.Sc. Engineering",
            "notes": "UAE's national university in Al Ain. English-medium. Strong in petroleum, civil and electrical engineering. Affordable tuition with scholarships available.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.uaeu.ac.ae",
        },
        {
            "name": "American University of Sharjah (AUS)",
            "program": "B.Sc. Engineering",
            "notes": "ABET-accredited US-style engineering degrees. English-medium. Strong in Civil, Mechanical and Electrical Engineering. Tuition ~AED 50,000–65,000/year.",
            "al_req": [("9709","B"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.aus.edu",
        },
        {
            "name": "Abu Dhabi University",
            "program": "B.Sc. Engineering",
            "notes": "Strong industry links in the Gulf construction and energy sectors. English-medium. Accredited programmes. Tuition ~AED 40,000–55,000/year.",
            "al_req": [("9709","B"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.adu.ac.ae",
        },
        {
            "name": "Heriot-Watt University Dubai",
            "program": "B.Eng Engineering",
            "notes": "UK-franchised Dubai campus awarding a Heriot-Watt degree. Strong in Petroleum, Chemical and Mechanical Engineering. English-medium. Tuition ~AED 50,000–60,000/year.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.hw.ac.uk/dubai",
        },
        {
            "name": "University of Wollongong in Dubai",
            "program": "B.Eng Engineering",
            "notes": "Australian-franchised campus awarding an Australian UoW degree. Strong graduate employment in UAE's infrastructure and technology sectors. Tuition ~AED 48,000–55,000/year.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.uowdubai.ac.ae",
        },
    ],
    "Computer Science|UAE": [
        {
            "name": "Khalifa University",
            "program": "B.Sc. Computer Science / AI",
            "notes": "Abu Dhabi's top research university. Strong CS and AI programs. Full scholarships for high achievers. English-medium. Excellent industry links with UAE's AI and tech sector.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.ku.ac.ae",
        },
        {
            "name": "NYU Abu Dhabi (NYUAD)",
            "program": "B.Sc. Computer Science",
            "notes": "One of the world's most selective universities — full-need scholarship policy. Globally recognised NYU degree. English-medium. Exceptional research and liberal arts environment.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://nyuad.nyu.edu",
        },
        {
            "name": "American University of Sharjah (AUS)",
            "program": "B.Sc. Computer Science",
            "notes": "US-accredited CS programmes. Dubai Silicon Oasis internship pipeline. English-medium. Merit scholarships available for A Level high achievers. Tuition ~AED 50,000/year.",
            "al_req": [("9709","C"), ("9618","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.aus.edu",
        },
        {
            "name": "University of Sharjah",
            "program": "B.Sc. Computer Science",
            "notes": "Affordable CS programme in a growing tech hub. English-medium. Strong internship connections in Sharjah and Dubai's tech corridor. Tuition ~AED 38,000–45,000/year.",
            "al_req": [("9709","C"), ("9618","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.sharjah.ac.ae",
        },
        {
            "name": "American University in Dubai (AUD)",
            "program": "B.Sc. Computer Science",
            "notes": "US-style ABET-accredited CS programme in central Dubai. Strong tech sector internship opportunities. Tuition ~AED 50,000–55,000/year. Merit scholarships available.",
            "al_req": [("9709","C"), ("9618","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.aud.edu",
        },
    ],
    "Medicine|UAE": [
        {
            "name": "UAE University (UAEU) — College of Medicine",
            "program": "MBBS Medicine",
            "notes": "UAE's leading public medical school in Al Ain. English-medium. Biology and Chemistry at A required. Clinical training in world-class UAE hospitals.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry","Physics"],
            "website_url": "https://www.uaeu.ac.ae",
        },
        {
            "name": "Mohammed Bin Rashid University of Medicine (MBRU)",
            "program": "MD Medicine",
            "notes": "Dubai's state-of-the-art medical university affiliated with Hamdan Bin Mohammed Smart University. Modern facilities with Mediclinic City Hospital clinical training. Biology and Chemistry at A required.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry","Physics"],
            "website_url": "https://www.mbru.ac.ae",
        },
        {
            "name": "Gulf Medical University",
            "program": "MBBS (5.5 years)",
            "notes": "Private UAE medical university with students from 80+ countries. WHO-listed and WFME-accredited. Popular among South Asian students. Tuition ~AED 80,000–95,000/year.",
            "al_req": [("9700","B"), ("9701","B")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.gmu.ac.ae",
        },
        {
            "name": "RAK Medical & Health Sciences University (RAKMHSU)",
            "program": "MBBS (5.5 years)",
            "notes": "WHO-listed private medical university in Ras Al Khaimah. Internationally recognised MBBS. Very popular among Bangladeshi and South Asian applicants. Tuition ~AED 70,000–85,000/year.",
            "al_req": [("9700","B"), ("9701","B")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.rakmhsu.ac.ae",
        },
    ],
    "Business|UAE": [
        {
            "name": "American University in Dubai (AUD)",
            "program": "BBA Business Administration",
            "notes": "AACSB-accredited US-model business programme in the Gulf's financial hub. Strong banking, retail and logistics sector connections. English-medium. Tuition ~AED 50,000–55,000/year.",
            "al_req": [("9708","C")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.aud.edu",
        },
        {
            "name": "American University of Sharjah (AUS) — School of Business",
            "program": "BBA Business Administration",
            "notes": "AACSB-accredited US-style business programme. Strong networking with UAE banking and logistics sectors. English-medium. Tuition ~AED 45,000–55,000/year.",
            "al_req": [("9708","C")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.aus.edu",
        },
        {
            "name": "SP Jain School of Global Management (Dubai campus)",
            "program": "BBA Global Management (Dubai–Singapore–Sydney)",
            "notes": "Unique tri-city programme giving real international exposure across three campuses. Strong entrepreneurship and fintech focus. Popular among South Asian students targeting Gulf + Asia careers.",
            "al_req": [("9708","C"), ("9709","C")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.spjain.org",
        },
    ],
    "Law|UAE": [
        {
            "name": "University of Sharjah — College of Law",
            "program": "LL.B.",
            "notes": "Combines civil law and common law foundations. English-medium. Graduates can pursue UAE Bar qualification or regional LLM programmes. Growing arbitration market in Dubai.",
            "al_req": [],
            "ol_strong": ["English Language"],
            "website_url": "https://www.sharjah.ac.ae",
        },
        {
            "name": "American University of Sharjah (AUS) — Law",
            "program": "LL.B.",
            "notes": "US-accredited law programme with international and comparative law focus. English-medium. Strong alumni networks across Gulf legal markets.",
            "al_req": [],
            "ol_strong": ["English Language"],
            "website_url": "https://www.aus.edu",
        },
    ],
    "General|UAE": [
        {
            "name": "American University of Sharjah (AUS)",
            "program": "Various B.A. / B.Sc.",
            "notes": "Liberal arts and science degrees on an internationally diverse campus. Strong GCC alumni networks. English-medium throughout.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://www.aus.edu",
        },
        {
            "name": "Abu Dhabi University",
            "program": "Various B.A. / B.Sc.",
            "notes": "Broad range of programmes in Abu Dhabi's growing education hub. English-medium. Strong industry links across the UAE's diversifying economy.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://www.adu.ac.ae",
        },
    ],

    # ── Netherlands ───────────────────────────────────────────────────────────
    "Engineering|Netherlands": [
        {
            "name": "TU Delft (Delft University of Technology)",
            "program": "B.Sc. Engineering",
            "notes": "Europe's top engineering university (QS #47). Non-EU tuition ~€20,000/year. Holland Scholarship (€5,000) available. Some English BSc tracks; English-taught Master's widely available.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.tudelft.nl",
        },
        {
            "name": "Eindhoven University of Technology (TU/e)",
            "program": "B.Sc. Engineering",
            "notes": "Home to Philips and ASML — exceptional semiconductor and electrical engineering. Several English-medium BSc tracks. Near-zero tuition for EU; ~€20,000/year non-EU.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.tue.nl",
        },
        {
            "name": "University of Twente",
            "program": "B.Sc. Engineering",
            "notes": "Strong entrepreneurial engineering culture. Many English-medium BSc tracks in Electrical, Mechanical and Civil Engineering. Tuition ~€19,000/year. Holland Scholarship available.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.utwente.nl",
        },
        {
            "name": "Wageningen University & Research",
            "program": "B.Sc. Applied Sciences / Environmental Engineering",
            "notes": "World's #1 for Agricultural and Environmental Sciences. Multiple English-taught programmes. Holland Scholarship available. Near-zero tuition for EU; ~€19,000/year non-EU.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.wur.nl",
        },
        {
            "name": "University of Groningen",
            "program": "B.Sc. Engineering / Applied Sciences",
            "notes": "Strong in chemical engineering and life sciences. Multiple English-taught programmes. Holland Scholarship available. Tuition ~€19,000/year non-EU.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.rug.nl",
        },
    ],
    "Computer Science|Netherlands": [
        {
            "name": "University of Amsterdam (UvA)",
            "program": "B.Sc. Computer Science",
            "notes": "Informatics Institute internationally recognised for AI and machine learning. English-medium BSc available. Non-EU tuition ~€20,000/year. Holland Scholarship available.",
            "al_req": [("9709","B"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.uva.nl",
        },
        {
            "name": "TU Delft",
            "program": "B.Sc. Computer Science",
            "notes": "Strong software engineering and distributed systems research. Many Dutch-medium BSc tracks; English MSc widely available. Non-EU tuition ~€19,000/year.",
            "al_req": [("9709","B"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.tudelft.nl",
        },
        {
            "name": "Utrecht University",
            "program": "B.Sc. Computing Science",
            "notes": "Internationally accredited CS programme. English-taught track available. Holland Scholarship available. Strong in software verification and games & media technology. Tuition ~€17,000/year.",
            "al_req": [("9709","C"), ("9618","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.uu.nl",
        },
        {
            "name": "Radboud University",
            "program": "B.Sc. Computing Science",
            "notes": "Strong in AI, logic and cybersecurity. English-taught CS programme available. Holland Scholarship available. Nijmegen is an affordable, student-friendly city. Tuition ~€17,000/year.",
            "al_req": [("9709","C"), ("9618","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.ru.nl",
        },
    ],
    "Medicine|Netherlands": [
        {
            "name": "University of Amsterdam (AMC)",
            "program": "M.D. (Geneeskunde, 6 years)",
            "notes": "Dutch-taught — NT2 Dutch language diploma required. Amsterdam UMC is a world-class medical centre. Tuition ~€2,500/year EEA; ~€15,000 non-EU. Europe's best-value medical degree.",
            "al_req": [("9700","A"), ("9701","A"), ("9702","A")],
            "ol_strong": ["Biology","Chemistry","Physics"],
            "website_url": "https://www.uva.nl",
        },
        {
            "name": "Leiden University (LUMC)",
            "program": "M.D. (Geneeskunde, 6 years)",
            "notes": "LUMC (Leiden University Medical Center) is world-class. Dutch-taught — NT2 required. Netherlands' oldest university. Tuition ~€2,500/year EEA; ~€15,000 non-EU.",
            "al_req": [("9700","A"), ("9701","A"), ("9702","A")],
            "ol_strong": ["Biology","Chemistry","Physics"],
            "website_url": "https://www.universiteitleiden.nl",
        },
    ],
    "Business|Netherlands": [
        {
            "name": "Erasmus University Rotterdam (RSM)",
            "program": "B.Sc. Business Administration / Economics",
            "notes": "RSM ranked Europe's #1 business school by the Financial Times. Fully English-medium. Strong finance, economics and consulting. Tuition ~€14,000–18,000/year. Holland Scholarship available.",
            "al_req": [("9708","B"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.rsm.nl",
        },
        {
            "name": "University of Amsterdam (UvA) — Economics and Business",
            "program": "B.Sc. Economics and Business",
            "notes": "Strong economics and finance programme. Fully English-medium. Amsterdam's financial centre gives excellent internship access. Tuition ~€13,000–17,000/year. Holland Scholarship available.",
            "al_req": [("9708","B"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.uva.nl",
        },
        {
            "name": "Maastricht University",
            "program": "B.Sc. International Business",
            "notes": "Innovative Problem-Based Learning (PBL). Fully English-medium. International student majority. Tuition ~€14,000–16,000/year.",
            "al_req": [("9708","C"), ("9709","C")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.maastrichtuniversity.nl",
        },
        {
            "name": "Tilburg University",
            "program": "B.Sc. Economics / Business",
            "notes": "Netherlands' top economics university. Fully English-medium BSc programmes. Strong in econometrics and data-driven business. Tuition ~€12,000–15,000/year.",
            "al_req": [("9708","C"), ("9709","C")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.tilburguniversity.edu",
        },
    ],
    "Law|Netherlands": [
        {
            "name": "Leiden University",
            "program": "LL.B. Law",
            "notes": "Europe's oldest law school (est. 1575). English-medium LL.B. with international and EU law focus. QS top-50 for law. Tuition ~€13,000–16,000/year.",
            "al_req": [("9093","B")],
            "ol_strong": ["English Language","History"],
            "website_url": "https://www.universiteitleiden.nl",
        },
        {
            "name": "University of Amsterdam (UvA)",
            "program": "LL.B. Law",
            "notes": "QS top-50 for law. English-medium LL.B. with strong international and human rights law tracks. Amsterdam's cosmopolitan legal market is excellent for internships. Tuition ~€12,000–16,000/year.",
            "al_req": [("9093","B")],
            "ol_strong": ["English Language","History"],
            "website_url": "https://www.uva.nl",
        },
    ],
    "General|Netherlands": [
        {
            "name": "University of Groningen",
            "program": "Various B.Sc. / B.A.",
            "notes": "Comprehensive research university with many English-medium programmes in sciences, humanities and social sciences. Excellent quality of life. Holland Scholarship available.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://www.rug.nl",
        },
        {
            "name": "Utrecht University",
            "program": "Various B.Sc. / B.A.",
            "notes": "University College Utrecht offers a unique interdisciplinary liberal arts degree. Wide range of English-medium programmes. Consistently ranked Netherlands' #2 university.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://www.uu.nl",
        },
    ],

    # ── Ireland ───────────────────────────────────────────────────────────────
    "Engineering|Ireland": [
        {
            "name": "Trinity College Dublin (TCD)",
            "program": "B.A.I. Engineering",
            "notes": "Ireland's #1 university (QS top-100). Highly regarded engineering school. International tuition ~€22,000–25,000/year. Government of Ireland Scholarship available.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.tcd.ie",
        },
        {
            "name": "University College Dublin (UCD)",
            "program": "B.Eng Engineering",
            "notes": "Ireland's largest research university (QS top-200). Strong engineering across Civil, Mechanical and Electronic disciplines. International tuition ~€20,000–24,000/year.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.ucd.ie",
        },
        {
            "name": "University of Galway",
            "program": "B.Eng Engineering",
            "notes": "Strong biomedical and electronic engineering. Graduates highly sought by Ireland's pharma sector (Pfizer, Boston Scientific). Tuition ~€18,000–20,000/year. Third Level Graduate Programme 12–24 months post-study work.",
            "al_req": [("9709","B"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.universityofgalway.ie",
        },
        {
            "name": "University College Cork (UCC)",
            "program": "B.Eng Engineering",
            "notes": "Strong in environmental, chemical and electrical engineering. Cork hosts AstraZeneca, J&J, Apple EMEA — excellent graduate placement. Tuition ~€17,000–20,000/year.",
            "al_req": [("9709","B"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.ucc.ie",
        },
        {
            "name": "Dublin City University (DCU)",
            "program": "B.Eng Engineering",
            "notes": "Ireland's innovation university with strong Big Tech industry links (Google, Meta, LinkedIn nearby). Excellent graduate employment pipeline. Tuition ~€14,000–18,000/year.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.dcu.ie",
        },
        {
            "name": "University of Limerick (UL)",
            "program": "B.Eng Engineering",
            "notes": "Renowned co-op programme — students graduate with 18 months industry experience. Strong in materials and structural engineering. Tuition ~€13,000–17,000/year.",
            "al_req": [("9709","C"), ("9702","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.ul.ie",
        },
    ],
    "Computer Science|Ireland": [
        {
            "name": "Trinity College Dublin (TCD)",
            "program": "B.Sc. Computer Science",
            "notes": "Ireland's #1 CS programme (Europe top-50). Google, Meta, Apple, Microsoft EMEA HQs in Dublin make graduates extremely employable. International tuition ~€24,000/year.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.tcd.ie",
        },
        {
            "name": "University College Dublin (UCD)",
            "program": "B.Sc. Computer Science",
            "notes": "Strong CS programme with excellent Big Tech recruitment pipeline. UCD's science campus houses several tech company R&D centres. International tuition ~€22,000–25,000/year.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.ucd.ie",
        },
        {
            "name": "Dublin City University (DCU)",
            "program": "B.Sc. Computing",
            "notes": "Exceptional Big Tech recruitment pipeline in Dublin's Silicon Docks. Strong data analytics and cybersecurity specialisations. Tuition ~€14,000–18,000/year.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.dcu.ie",
        },
        {
            "name": "University of Limerick (UL)",
            "program": "B.Sc. Computer Science",
            "notes": "Co-op programme — graduates with 18 months industry experience. One of Ireland's highest CS employment rates. TLGP visa gives 12–24 months post-graduation work rights. Tuition ~€13,000–16,000/year.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.ul.ie",
        },
    ],
    "Medicine|Ireland": [
        {
            "name": "RCSI University of Medicine & Health Sciences",
            "program": "MB BCh BAO Medicine (5 years)",
            "notes": "Ranked #1 in Ireland for medicine, world top-250 for clinical medicine. English-medium. Excellent Beaumont and Connolly Hospital training. International tuition ~€52,000–55,000/year.",
            "al_req": [("9700","A"), ("9701","A*")],
            "ol_strong": ["Biology","Chemistry","Physics"],
            "website_url": "https://www.rcsi.com",
        },
        {
            "name": "Trinity College Dublin (TCD) — School of Medicine",
            "program": "MB BCh BAO Medicine (5 years)",
            "notes": "Ireland's oldest medical school. World-class teaching hospitals (St James's, St Vincent's). English-medium. International tuition ~€50,000–53,000/year.",
            "al_req": [("9700","A"), ("9701","A*")],
            "ol_strong": ["Biology","Chemistry","Physics"],
            "website_url": "https://www.tcd.ie",
        },
        {
            "name": "University College Dublin (UCD)",
            "program": "MB BCh BAO Medicine (5 years)",
            "notes": "Well-regarded public medical school with world-class teaching hospitals. English-medium. International tuition ~€49,000–52,000/year.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.ucd.ie",
        },
        {
            "name": "University of Galway",
            "program": "MB BCh BAO Medicine (5 years)",
            "notes": "Well-regarded medical school with strong clinical training at University Hospital Galway. English-medium. International tuition ~€47,000–50,000/year.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.universityofgalway.ie",
        },
    ],
    "Business|Ireland": [
        {
            "name": "UCD Michael Smurfit Graduate Business School",
            "program": "BComm Business",
            "notes": "Ireland's top-ranked business school (Financial Times). Dublin's fintech capital status gives excellent placement. International tuition ~€22,000–25,000/year.",
            "al_req": [("9708","B"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.smurfitschool.ie",
        },
        {
            "name": "Trinity Business School (TCD)",
            "program": "B.Sc. Business",
            "notes": "AACSB-accredited. Benefits from TCD's global brand and Dublin's corporate tech hub. Strong finance and management programmes. International tuition ~€20,000–23,000/year.",
            "al_req": [("9708","B"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.tcd.ie",
        },
    ],
    "Law|Ireland": [
        {
            "name": "Trinity College Dublin (TCD) — Law School",
            "program": "LL.B. Law",
            "notes": "Ireland's top law school. Common law system (same as UK/Australia). Excellent for EU law and international arbitration careers. International tuition ~€20,000–23,000/year.",
            "al_req": [("9093","B")],
            "ol_strong": ["English Language","History"],
            "website_url": "https://www.tcd.ie",
        },
        {
            "name": "UCD Sutherland School of Law",
            "program": "LL.B. Law",
            "notes": "Ireland's leading law school by research output. Strong in human rights, EU and commercial law. English-medium. International tuition ~€18,000–22,000/year.",
            "al_req": [("9093","B")],
            "ol_strong": ["English Language","History"],
            "website_url": "https://www.ucd.ie",
        },
    ],
    "General|Ireland": [
        {
            "name": "University College Cork (UCC)",
            "program": "Various B.A. / B.Sc.",
            "notes": "Broad liberal arts and science programmes in Ireland's second city. Strong pharma and biotech industry links. Excellent student quality of life in Cork.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://www.ucc.ie",
        },
        {
            "name": "Maynooth University",
            "program": "Various B.A. / B.Sc.",
            "notes": "Particularly strong in humanities, social sciences and computer science. Affordable and student-friendly campus. Located near Dublin with strong tech sector links.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://www.maynoothuniversity.ie",
        },
    ],

    # ── Hong Kong ─────────────────────────────────────────────────────────────
    "Engineering|Hong Kong": [
        {
            "name": "Hong Kong University of Science & Technology (HKUST)",
            "program": "B.Sc. Engineering",
            "notes": "QS #47 globally, #1 in Asia for Engineering/Technology. Fully English-medium. International tuition ~HKD 145,000/year. HKUST Scholarship for top international students. IANG visa allows 24 months job search post-graduation.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.hkust.edu.hk",
        },
        {
            "name": "University of Hong Kong (HKU)",
            "program": "B.Eng Engineering",
            "notes": "QS #26 globally. World-class English-medium university. Strong international alumni networks. Tuition ~HKD 145,000/year. Merit scholarships for international applicants.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.hku.hk",
        },
        {
            "name": "Chinese University of Hong Kong (CUHK)",
            "program": "B.Eng Engineering",
            "notes": "QS ~50 globally. English-medium with strong bilingual culture. Excellent engineering research. Tuition ~HKD 140,000/year. Merit scholarships available.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.cuhk.edu.hk",
        },
        {
            "name": "Hong Kong Polytechnic University (PolyU)",
            "program": "B.Eng Engineering",
            "notes": "World-ranked applied engineering university. High employability rates. Strong in Civil, Mechanical and Electronic Engineering. English-medium. Scholarships available.",
            "al_req": [("9709","B"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.polyu.edu.hk",
        },
        {
            "name": "City University of Hong Kong (CityU)",
            "program": "B.Eng Engineering",
            "notes": "QS #70 globally with growing research output. Strong in Electrical, Biomedical and Computer Engineering. English-medium. Scholarships available for international students.",
            "al_req": [("9709","B"), ("9702","C")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.cityu.edu.hk",
        },
    ],
    "Computer Science|Hong Kong": [
        {
            "name": "HKUST — School of Engineering",
            "program": "B.Sc. Computer Science",
            "notes": "World-class CS with strong Silicon Valley and mainland China connections. English-medium. Top graduate employment in Hong Kong's finance and fintech sector.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.hkust.edu.hk",
        },
        {
            "name": "University of Hong Kong (HKU)",
            "program": "B.Sc. Computer Science",
            "notes": "Growing AI research centres. English-medium. Excellent graduate employment in Hong Kong's fintech and banking sector. IANG visa gives 24 months job-search post-graduation.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.hku.hk",
        },
        {
            "name": "Chinese University of Hong Kong (CUHK)",
            "program": "B.Sc. Computer Science",
            "notes": "Strong in AI and image processing research. English-medium. Excellent industry links with Hong Kong's tech and finance sectors. Tuition ~HKD 140,000/year.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.cuhk.edu.hk",
        },
        {
            "name": "Hong Kong Polytechnic University (PolyU)",
            "program": "B.Sc. Computing",
            "notes": "High CS graduate employment rates. Strong in data analytics, cybersecurity and software engineering. English-medium. Tuition ~HKD 130,000/year.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.polyu.edu.hk",
        },
        {
            "name": "City University of Hong Kong (CityU)",
            "program": "B.Sc. Computer Science",
            "notes": "Excellent fintech industry links. Strong in data science, AI and cybersecurity. English-medium. Tuition ~HKD 130,000/year.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.cityu.edu.hk",
        },
    ],
    "Medicine|Hong Kong": [
        {
            "name": "University of Hong Kong (HKU) — Li Ka Shing Faculty of Medicine",
            "program": "MBBS (5 years)",
            "notes": "Asia's top medical school. QS #26 globally for Medicine. Biology and Chemistry at A* required. Graduates internationally recognised. IANG visa gives 24 months for employment.",
            "al_req": [("9700","A*"), ("9701","A*")],
            "ol_strong": ["Biology","Chemistry","Physics"],
            "website_url": "https://www.hku.hk",
        },
        {
            "name": "Chinese University of Hong Kong (CUHK) — Faculty of Medicine",
            "program": "MBChB Medicine (5 years)",
            "notes": "Asia's top-tier medical school. Equally prestigious to HKU. Biology and Chemistry at A* required. Prince of Wales Hospital clinical training. IANG visa applies.",
            "al_req": [("9700","A*"), ("9701","A*")],
            "ol_strong": ["Biology","Chemistry","Physics"],
            "website_url": "https://www.cuhk.edu.hk",
        },
    ],
    "Business|Hong Kong": [
        {
            "name": "HKU Business School",
            "program": "BBA",
            "notes": "Top-ranked Asian business school. Hong Kong's position as Asia's financial centre makes this degree highly valuable. English-medium. Tuition ~HKD 150,000/year.",
            "al_req": [("9708","A"), ("9709","A")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.hku.hk",
        },
        {
            "name": "HKUST Business School",
            "program": "BBA / B.Sc. Quantitative Finance",
            "notes": "QS Asia's top business school. Business + Technology combined programme is unique globally. Strong finance and AI placement in HK's financial sector. English-medium. Tuition ~HKD 145,000/year.",
            "al_req": [("9708","A"), ("9709","A")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.hkust.edu.hk",
        },
        {
            "name": "CUHK Business School",
            "program": "BBA Business Administration",
            "notes": "Consistently ranked Asia's best business school (QS). Strong finance, accounting and management programmes. Scholarships available. English-medium. Tuition ~HKD 140,000/year.",
            "al_req": [("9708","B"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.cuhk.edu.hk",
        },
        {
            "name": "City University of Hong Kong (CityU) — College of Business",
            "program": "BBA Business Administration",
            "notes": "Strong fintech and data analytics specialisations. Scholarships available. English-medium. Good placement in HK's financial services sector. Tuition ~HKD 130,000/year.",
            "al_req": [("9708","B"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.cityu.edu.hk",
        },
    ],
    "Law|Hong Kong": [
        {
            "name": "University of Hong Kong (HKU) — Faculty of Law",
            "program": "LL.B. Law",
            "notes": "Asia's top common law school, globally ranked top 30. English-medium. HK's common law system means degrees are recognised worldwide. Strong gateway to mainland China legal work.",
            "al_req": [("9093","B")],
            "ol_strong": ["English Language","History"],
            "website_url": "https://www.hku.hk",
        },
        {
            "name": "Chinese University of Hong Kong (CUHK) — Faculty of Law",
            "program": "LL.B. Law",
            "notes": "Asia's top common law school. English-medium. Strong bilingual Chinese/English legal training. Excellent for students targeting Greater China legal markets.",
            "al_req": [("9093","B")],
            "ol_strong": ["English Language","History"],
            "website_url": "https://www.cuhk.edu.hk",
        },
    ],
    "General|Hong Kong": [
        {
            "name": "Lingnan University",
            "program": "B.A. / B.Soc.Sc.",
            "notes": "Hong Kong's liberal arts university with a strong tradition in humanities and social sciences. English-medium. More affordable tuition than HKU/HKUST. IANG visa applies.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://www.ln.edu.hk",
        },
        {
            "name": "Hong Kong Baptist University (HKBU)",
            "program": "B.A. / B.Soc.Sc.",
            "notes": "Strong arts, communications, social sciences and business programmes. English-medium. Affordable compared to HKU/HKUST. IANG visa applies to all HK graduates.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://www.hkbu.edu.hk",
        },
    ],

    # ── Sweden ────────────────────────────────────────────────────────────────
    "Engineering|Sweden": [
        {
            "name": "KTH Royal Institute of Technology",
            "program": "M.Sc. Engineering (5-year integrated)",
            "notes": "Scandinavia's leading technical university (QS #98). Non-EU tuition ~SEK 180,000/year. Swedish Institute Scholarship covers full tuition + €1,500/month. Excellent graduate employment at Spotify, Ericsson, ABB.",
            "al_req": [("9709","A"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.kth.se/en",
        },
        {
            "name": "Chalmers University of Technology",
            "program": "M.Sc. Engineering",
            "notes": "World-class sustainable engineering and automotive research (Volvo, SKF, Saab partnerships). Non-EU tuition ~SEK 165,000/year. Swedish Institute Scholarship available.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.chalmers.se/en",
        },
        {
            "name": "Linköping University (LiU)",
            "program": "M.Sc. Engineering",
            "notes": "Strong in embedded systems, aerospace and biomedical engineering. Good Saab and aerospace industry connections. Non-EU tuition ~SEK 155,000/year. Swedish Institute Scholarship available.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.liu.se/en",
        },
    ],
    "Computer Science|Sweden": [
        {
            "name": "KTH Royal Institute of Technology",
            "program": "M.Sc. Computer Science",
            "notes": "Europe's top CS school for AI, cybersecurity and distributed systems. English-medium Master's. Sweden's startup scene (world's highest unicorn per-capita rate) creates exceptional graduate employment.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.kth.se/en",
        },
        {
            "name": "Stockholm University",
            "program": "B.Sc. / M.Sc. Computer Science",
            "notes": "Strong in data science and theoretical CS. English-medium programmes available. Located in Sweden's tech capital. Swedish Institute Scholarship available.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.su.se/english/",
        },
        {
            "name": "Uppsala University",
            "program": "B.Sc. Computer Science",
            "notes": "Scandinavia's oldest university. English-taught CS programme. Swedish Institute Scholarship available. Non-EU tuition ~SEK 145,000/year.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.uu.se/en",
        },
        {
            "name": "Lund University",
            "program": "B.Sc. Computer Science",
            "notes": "Strong in embedded systems and machine learning. English-taught CS programme. Swedish Institute Scholarship available. Non-EU tuition ~SEK 140,000/year.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.lu.se/en",
        },
    ],
    "Medicine|Sweden": [
        {
            "name": "Karolinska Institute (KI)",
            "program": "M.D. (Medicine, 5.5 years)",
            "notes": "QS #6 globally for Medicine. Home institution of the Nobel Prize in Physiology or Medicine. Swedish-taught — C1 Swedish required. Non-EU tuition ~SEK 200,000/year. Globally prestigious.",
            "al_req": [("9700","A*"), ("9701","A*")],
            "ol_strong": ["Biology","Chemistry","Physics"],
            "website_url": "https://ki.se/en",
        },
        {
            "name": "Uppsala University",
            "program": "M.D. (Läkarprogrammet, 5.5 years)",
            "notes": "Sweden's oldest medical school with world-class research hospitals. Swedish-medium — Swedish proficiency required. Competitive admissions. Non-EU tuition ~SEK 165,000/year.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.uu.se/en",
        },
        {
            "name": "Lund University",
            "program": "M.D. (Läkarprogrammet, 5.5 years)",
            "notes": "One of Sweden's oldest and most respected medical schools. Swedish-medium — Swedish proficiency required. Competitive admissions. Non-EU tuition ~SEK 160,000/year.",
            "al_req": [("9700","A"), ("9701","A")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.lu.se/en",
        },
    ],
    "Business|Sweden": [
        {
            "name": "Stockholm School of Economics (SSE)",
            "program": "B.Sc. Economics and Business",
            "notes": "Northern Europe's leading business school. SSE graduates are among the highest-earning in Europe. Highly selective (<10% acceptance). English-medium Master's; BSc with English tracks. Non-EU tuition ~SEK 165,000/year.",
            "al_req": [("9708","A"), ("9709","A")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.hhs.se",
        },
        {
            "name": "Uppsala University",
            "program": "B.Sc. Business and Economics",
            "notes": "One of Sweden's largest business departments. English-taught programmes available. Swedish Institute Scholarship available. Non-EU tuition ~SEK 135,000/year.",
            "al_req": [("9708","C"), ("9709","C")],
            "ol_strong": ["Economics"],
            "website_url": "https://www.uu.se/en",
        },
        {
            "name": "Lund University",
            "program": "B.Sc. Business and Economics",
            "notes": "Strong in entrepreneurship and innovation management. English-taught business programmes. Swedish Institute Scholarship available. Non-EU tuition ~SEK 130,000/year.",
            "al_req": [("9708","C"), ("9709","C")],
            "ol_strong": ["Economics"],
            "website_url": "https://www.lu.se/en",
        },
    ],
    "Law|Sweden": [
        {
            "name": "Stockholm University",
            "program": "LL.M. International Law",
            "notes": "Sweden's top law school by research. Swedish-medium LL.B.; English-taught LL.M. widely available. Strong in international law and human rights. Non-EU tuition ~SEK 135,000/year.",
            "al_req": [("9093","C")],
            "ol_strong": ["English Language"],
            "website_url": "https://www.su.se/english/",
        },
        {
            "name": "Uppsala University",
            "program": "LL.M. International Law",
            "notes": "Sweden's oldest law faculty. Swedish-medium LL.B.; English-taught LL.M. available. Strong EU law and commercial law focus. Non-EU tuition ~SEK 130,000/year.",
            "al_req": [("9093","C")],
            "ol_strong": ["English Language"],
            "website_url": "https://www.uu.se/en",
        },
    ],
    "General|Sweden": [
        {
            "name": "Uppsala University",
            "program": "Various B.A. / B.Sc.",
            "notes": "Wide range of English-medium programmes in sciences, humanities and social sciences. One of Europe's most beautiful university settings. Swedish Institute Scholarship available.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://www.uu.se/en",
        },
        {
            "name": "Stockholm University",
            "program": "Various B.A. / B.Sc.",
            "notes": "Broad liberal arts and sciences programmes in Sweden's capital. English-medium options widely available. Swedish Institute Scholarship available for outstanding applicants.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://www.su.se/english/",
        },
    ],

    # ── China ─────────────────────────────────────────────────────────────────
    "Engineering|China": [
        {
            "name": "Tsinghua University",
            "program": "B.Eng Engineering",
            "notes": "QS Engineering #3 globally, Asia's #1. CSC Scholarship covers full tuition + CNY 3,500/month living allowance. English-medium international programmes available. Extremely competitive — equivalent of A*AA minimum expected.",
            "al_req": [("9709","A*"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.tsinghua.edu.cn/en/",
        },
        {
            "name": "Peking University (PKU)",
            "program": "B.Eng Engineering",
            "notes": "China's most prestigious university. English-medium international tracks. CSC Scholarship covers all costs. Strong in materials science, environmental and chemical engineering.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://english.pku.edu.cn",
        },
        {
            "name": "Shanghai Jiao Tong University (SJTU)",
            "program": "B.Eng Engineering",
            "notes": "QS #53 globally for Engineering. C9 League. Excels in Naval Architecture, Aerospace and Mechanical Engineering. English-medium international tracks. CSC Scholarship available.",
            "al_req": [("9709","A"), ("9702","A")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://en.sjtu.edu.cn",
        },
        {
            "name": "Zhejiang University",
            "program": "B.Sc. Engineering",
            "notes": "C9 League. Excels in Electrical, Computer and Chemical Engineering. English-medium tracks for international students. CSC and university scholarships. Tuition ~CNY 30,000/year.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.zju.edu.cn/english/",
        },
        {
            "name": "Fudan University",
            "program": "B.Sc. Engineering",
            "notes": "C9 League. Strong in biomedical, information and environmental engineering. English-medium tracks for international students. CSC Scholarship available. Tuition ~CNY 28,000/year.",
            "al_req": [("9709","B"), ("9702","B")],
            "ol_strong": ["Mathematics","Physics"],
            "website_url": "https://www.fudan.edu.cn/en/",
        },
    ],
    "Computer Science|China": [
        {
            "name": "Tsinghua University",
            "program": "B.Sc. Computer Science",
            "notes": "QS #1 in Asia for CS. IIIS is world-famous for CS theory and AI. English-medium international tracks. CSC Scholarship covers all costs. Top pipeline to Baidu, Alibaba, Tencent, Huawei, ByteDance.",
            "al_req": [("9709","A*"), ("9618","A")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.tsinghua.edu.cn/en/",
        },
        {
            "name": "Peking University (PKU)",
            "program": "B.Sc. Computer Science",
            "notes": "World-class CS faculty. Strong in AI, algorithms and software systems. English-medium international tracks. CSC Scholarship covers all costs.",
            "al_req": [("9709","A*"), ("9618","A")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://english.pku.edu.cn",
        },
        {
            "name": "Shanghai Jiao Tong University (SJTU)",
            "program": "B.Sc. Computer Science & Technology",
            "notes": "World top-50 for CS. Strong AI and data science programs. English-medium international programmes. CSC Scholarship available. Strong pipeline to Chinese and global tech companies.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://en.sjtu.edu.cn",
        },
        {
            "name": "Fudan University",
            "program": "B.Sc. Computer Science",
            "notes": "Excellent AI and data science programs. English-medium international tracks. CSC Scholarship available. Strong internship pipeline in Shanghai's tech ecosystem.",
            "al_req": [("9709","A"), ("9618","B")],
            "ol_strong": ["Mathematics","Computer Science"],
            "website_url": "https://www.fudan.edu.cn/en/",
        },
        {
            "name": "Zhejiang University",
            "program": "B.Sc. Computer Science",
            "notes": "Top-5 in China. Hub for AI, IoT and software engineering. English-medium tracks for international students. CSC scholarship near-zero tuition. Strong Alibaba and DJI industry links.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.zju.edu.cn/english/",
        },
        {
            "name": "University of Science and Technology of China (USTC)",
            "program": "B.Sc. Computer Science",
            "notes": "Globally ranked for CS and physics research. CSC scholarship recipients pay near-zero tuition. Strong academic research culture. Excellent for students targeting graduate research careers.",
            "al_req": [("9709","B"), ("9618","C")],
            "ol_strong": ["Mathematics"],
            "website_url": "https://www.ustc.edu.cn/en/",
        },
    ],
    "Medicine|China": [
        {
            "name": "Peking Union Medical College (PUMC)",
            "program": "MBBS / M.D. (8 years)",
            "notes": "China's most prestigious medical institution. English-medium MBBS for international students. WHO-listed and globally recognised. CSC Scholarship covers full costs.",
            "al_req": [("9700","A"), ("9701","A"), ("9702","A")],
            "ol_strong": ["Biology","Chemistry","Physics"],
            "website_url": "https://www.pumc.edu.cn",
        },
        {
            "name": "Fudan University Shanghai Medical College",
            "program": "MBBS / M.D. (5–6 years)",
            "notes": "QS top-100 for Medicine. English-medium MBBS for international students. WHO-listed and globally recognised. CSC Scholarship available.",
            "al_req": [("9700","A"), ("9701","A"), ("9702","A")],
            "ol_strong": ["Biology","Chemistry","Physics"],
            "website_url": "https://www.fudan.edu.cn/en/",
        },
        {
            "name": "Sun Yat-sen University",
            "program": "MBBS (6 years, English-medium)",
            "notes": "English-medium MBBS for international students. WHO-listed and widely recognised. Guangzhou campus with strong clinical training. Tuition ~CNY 40,000/year. Popular among South Asian students.",
            "al_req": [("9700","B"), ("9701","B")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://www.sysu.edu.cn/en/",
        },
        {
            "name": "Wuhan University",
            "program": "MBBS (5 years, English-medium)",
            "notes": "English-medium MBBS for international students. WHO-listed and widely recognised. Affordable tuition ~CNY 35,000/year. Renmin Hospital provides strong clinical training.",
            "al_req": [("9700","B"), ("9701","B")],
            "ol_strong": ["Biology","Chemistry"],
            "website_url": "https://en.whu.edu.cn",
        },
    ],
    "Business|China": [
        {
            "name": "Tsinghua University — School of Economics and Management (SEM)",
            "program": "B.Sc. Economics / Business Administration",
            "notes": "China's top business school. English-medium international programme. Strong recruitment by Alibaba, Huawei, DiDi and global multinationals. CSC Scholarship available.",
            "al_req": [("9708","A"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://www.sem.tsinghua.edu.cn/en/",
        },
        {
            "name": "Peking University — Guanghua School of Management",
            "program": "B.Sc. Business Administration",
            "notes": "PKU's top-ranked business school. English-medium international programme. Strong finance and consulting placement. CSC Scholarship available.",
            "al_req": [("9708","A"), ("9709","B")],
            "ol_strong": ["Economics","Mathematics"],
            "website_url": "https://en.gsm.pku.edu.cn/",
        },
        {
            "name": "SJTU Antai College of Economics and Management",
            "program": "B.Sc. Business / International Business",
            "notes": "Strong undergraduate business with English tracks. Great for students targeting China's growing consumer and tech markets. Affordable tuition. Strong industry mentorship.",
            "al_req": [("9708","B"), ("9709","C")],
            "ol_strong": ["Economics"],
            "website_url": "https://www.acem.sjtu.edu.cn/en/",
        },
        {
            "name": "Fudan University — School of Management",
            "program": "B.Sc. Business / International Business",
            "notes": "Fudan SOM is one of China's oldest and most respected management schools. English tracks for international students. Strong alumni in Shanghai's financial and corporate sector.",
            "al_req": [("9708","B"), ("9709","C")],
            "ol_strong": ["Economics"],
            "website_url": "https://fdsm.fudan.edu.cn/en/",
        },
    ],
    "Law|China": [
        {
            "name": "Peking University Law School",
            "program": "LL.B. / LL.M. Law",
            "notes": "China's most prestigious law school. Growing English-medium LL.M. in Chinese Law and international trade. Ideal for students targeting China's expanding legal market or Asia arbitration careers.",
            "al_req": [("9093","B")],
            "ol_strong": ["English Language","History"],
            "website_url": "https://english.pku.edu.cn",
        },
        {
            "name": "Tsinghua University Law School",
            "program": "LL.B. / LL.M. Law",
            "notes": "China's top law school by research. English-medium LL.M. in international economic law. Strong international law faculty and growing global reputation.",
            "al_req": [("9093","B")],
            "ol_strong": ["English Language","History"],
            "website_url": "https://www.tsinghua.edu.cn/en/",
        },
    ],
    "General|China": [
        {
            "name": "Fudan University",
            "program": "Various B.A. / B.Sc.",
            "notes": "Broad humanities, social sciences and sciences programmes with English-medium tracks for international students. Shanghai campus. CSC Scholarship available.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://www.fudan.edu.cn/en/",
        },
        {
            "name": "Renmin University of China",
            "program": "Various B.A. / B.Sc.",
            "notes": "China's top social sciences university. Strong in economics, law, humanities and public policy. English-medium tracks for international students. CSC Scholarship available.",
            "al_req": [],
            "ol_strong": [],
            "website_url": "https://en.ruc.edu.cn",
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


def _compute_likelihood_fallback(uni: Dict, al_grade_map: Dict[str, str]) -> tuple:
    """
    Deterministic 4-tier UCAS-based eligibility classifier, used only if the
    Llama call is unavailable/fails.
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


_QS_NAME_STOPWORDS = {"of", "and", "the", "&", "for", "at"}

def _qs_normalize(name: str) -> str:
    import re
    # Replace punctuation with a space (not delete) so "University,Bangladesh"
    # (no space after comma — a QS source-data quirk) still normalizes to
    # "university bangladesh", matching "University, Bangladesh" elsewhere.
    collapsed = re.sub(r"[^\w\s]", " ", name)
    return re.sub(r"\s+", " ", collapsed).strip().lower()

def _qs_acronym(name: str) -> str:
    import re
    words = re.split(r"[\s,\-]+", name)
    return "".join(w[0].upper() for w in words if w and w[0].isalpha() and w.lower() not in _QS_NAME_STOPWORDS)

def _lookup_qs_rank(db: Session, university_name: str):
    """
    Best-effort name match against the QS World University Rankings directory.
    Returns the QS rank string (e.g. "144", "601-610", "1401+") or None if the
    university isn't in the top-1501 QS-ranked list.

    Tries, in order: exact (normalized) match, match after stripping a trailing
    "(NSU)"-style parenthetical, then an acronym match (e.g. "BUET" against
    "Bangladesh University of Engineering and Technology") — handles the many
    entries in the recommendation database that use a short/abbreviated name.
    """
    import re
    from app.models import QsUniversity

    name = (university_name or "").strip()
    if not name:
        return None

    stripped = re.sub(r"\s*\([^)]*\)\s*$", "", name).strip()
    norm_candidates = {_qs_normalize(name), _qs_normalize(stripped)}

    rows = db.query(QsUniversity.name, QsUniversity.rank).all()

    def _qs_forms(qs_name: str) -> set:
        # QS writes "The University of Manchester" and "UCL (University College London)"; try the name with and
        # without its leading "The", without the bracket, and the bracket's own contents.
        forms = {qs_name, re.sub(r"\s*\([^)]*\)\s*$", "", qs_name)}
        inner = re.search(r"\(([^)]*)\)\s*$", qs_name)
        if inner:
            forms.add(inner.group(1))
        forms |= {re.sub(r"^the\s+", "", f, flags=re.I) for f in list(forms)}
        return {_qs_normalize(f) for f in forms if f.strip()}

    norm_candidates |= {re.sub(r"^the ", "", c) for c in norm_candidates}
    for qs_name, qs_rank in rows:
        if _qs_forms(qs_name) & norm_candidates:
            return qs_rank

    target_acronym = stripped.replace(" ", "").upper()
    if target_acronym.isalpha() and 2 <= len(target_acronym) <= 8:
        for qs_name, qs_rank in rows:
            if _qs_acronym(qs_name) == target_acronym:
                return qs_rank

    return None


_UNI_LIKELIHOOD_SYSTEM_PROMPT = """You are an expert Cambridge A Level university admissions advisor. \
Given a student's A Level grades (subject code -> grade) and a list of candidate universities each with \
their required A Level subjects/minimum grades, judge the ADMISSION LIKELIHOOD TIER for each university: \
"Safety" (comfortably exceeds requirements), "Match" (meets requirements with little margin), "Reach" \
(has taken every required subject but falls short of at least one minimum grade), or "Ineligible" \
(missing a required subject entirely). Use judgment on borderline cases rather than a rigid formula — \
e.g. a student who narrowly misses one grade on an otherwise strong profile might still be "Match" rather \
than "Reach" if the overall application would be competitive. For each university list which requirements \
are met and which are missing/falling short, phrased naturally, e.g. "9702: you achieved B, minimum is A" \
for a grade gap, or "A Level 9701 not taken (minimum required: B)" for a subject never taken. Respond with \
ONLY a JSON object: {"results": [{"name": "<university name, copied exactly>", \
"tier": "Safety"|"Match"|"Reach"|"Ineligible", "met": ["..."], "missing": ["..."], "hard_missing": ["..."]}, \
...]}. "hard_missing" lists only the requirements for subjects not taken at all (a subset of "missing")."""


def _llama_university_likelihoods(unis: List[dict], al_grade_map: Dict[str, str]) -> Dict[str, dict]:
    user_prompt = json.dumps({"student_a_level_grades": al_grade_map, "universities": unis})
    result = llama_service.ask_json(_UNI_LIKELIHOOD_SYSTEM_PROMPT, user_prompt, max_tokens=2500)
    return {r["name"]: r for r in result.get("results", []) if "name" in r}


_GRADE_WORDS = {1: "one grade", 2: "two grades", 3: "three grades", 4: "four grades", 5: "five grades"}


def _plain_requirement(text: str, code_to_name: Dict[str, str]) -> str:
    """Turn a requirement line ("9709: you achieved C, minimum is A") into words a
    student reads at a glance ("Mathematics at A; you have C, two grades under"),
    and swap any other bare subject code for the subject's name."""
    s = (text or "").strip()
    name = lambda c: code_to_name.get(c, c)

    m = re.match(r"^(\d{4}):\s*you achieved\s*([A-Z]\*?),\s*minimum is\s*([A-Z]\*?)\.?$", s, re.I)
    if m:
        code, have, need = m.group(1), m.group(2).upper(), m.group(3).upper()
        gap = GRADE_RANK.get(need, 0) - GRADE_RANK.get(have, 0)
        under = f", {_GRADE_WORDS.get(gap, f'{gap} grades')} under" if gap > 0 else ""
        return f"{name(code)} at {need}; you have {have}{under}"

    m = re.match(r"^A Level (\d{4}) not taken \(minimum required:\s*([A-Z]\*?)\)\.?$", s, re.I)
    if m:
        return f"{name(m.group(1))} at {m.group(2).upper()} (you don't take it)"

    m = re.match(r"^(\d{4}):\s*([A-Z]\*?)\s*✓\s*(?:\((.*)\))?$", s)
    if m:
        detail = (m.group(3) or "").replace("exactly meets minimum", "exactly their minimum")
        detail = re.sub(r"\+(\d+) grade bands? above minimum",
                        lambda g: f"{_GRADE_WORDS.get(int(g.group(1)), g.group(1) + ' grades')} above their minimum", detail)
        return f"{name(m.group(1))} at {m.group(2)}" + (f", {detail}" if detail else "")

    return re.sub(r"\b(\d{4})\b", lambda g: name(g.group(1)), s)


def build_university_guide(request: RecommendationRequest, db: Session) -> UniversityGuide:
    import json as _json
    from app.models import UniversityEntry, Subject as SubjectModel

    career      = request.career_track
    destination = request.destination_country

    # In the University Checker flow, middle_school_history carries {code: grade}.
    al_grade_map: Dict[str, str] = {
        k.strip(): v.strip() for k, v in request.middle_school_history.items()
    }

    # Resolve subject codes → names for display (the student's subjects and every
    # subject a candidate university asks for, so no bare code reaches the page)
    codes = list(al_grade_map.keys())
    for _entry in db.query(UniversityEntry).filter_by(career_track=career).all():
        codes.extend(str(r[0]) for r in _json.loads(_entry.al_req_json or "[]"))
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

    # Judge admission likelihood for every candidate university in a single batched
    # Llama call (falls back to the deterministic classifier per-university if the
    # call is unavailable or a given university is missing from its response).
    entry_al_req: Dict[str, list] = {
        entry.name: [tuple(r) for r in _json.loads(entry.al_req_json)] for entry in entries
    }
    llama_likelihoods: Dict[str, dict] = {}
    if entries:
        try:
            llama_likelihoods = _llama_university_likelihoods(
                [
                    {
                        "name": entry.name, "program": entry.program,
                        "al_req": [{"code": c, "min_grade": g} for c, g in entry_al_req[entry.name]],
                    }
                    for entry in entries
                ],
                al_grade_map,
            )
        except Exception:
            logger.warning("Llama university-likelihood scoring failed, using deterministic fallback", exc_info=True)

    tier_level_map = {"Safety": 3, "Match": 2, "Reach": 1, "Ineligible": 0}

    recommendations = []
    raw_missing_by_uni: Dict[str, List[str]] = {}
    for entry in entries:
        al_req = entry_al_req[entry.name]
        llama_r = llama_likelihoods.get(entry.name)
        if llama_r:
            tier_label = llama_r.get("tier", "Match")
            tier_level = tier_level_map.get(tier_label, 2)
            met = llama_r.get("met", [])
            missing = llama_r.get("missing", [])
            hard_missing = llama_r.get("hard_missing", [])
            ucas_stu = sum(_ucas(g) for g in al_grade_map.values())
            ucas_req = sum(_ucas(g) for _, g in al_req)
        else:
            uni = {"al_req": al_req, "ol_strong": _json.loads(entry.ol_strong_json)}
            tier_label, tier_level, met, missing, hard_missing, ucas_stu, ucas_req = \
                _compute_likelihood_fallback(uni, al_grade_map)

        raw_missing_by_uni[entry.name] = list(missing)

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
            requirements_met=[_plain_requirement(m, code_to_name) for m in met],
            requirements_missing=[_plain_requirement(m, code_to_name) for m in missing],
            notes=notes,
            tier=tier_label,
            tier_level=tier_level,
            ucas_student=ucas_stu,
            ucas_required=ucas_req,
            missing_subjects=[_plain_requirement(m, code_to_name) for m in hard_missing],
            website_url=entry.website_url or None,
            qs_rank=_lookup_qs_rank(db, entry.name),
        ))

    # Sort: Safety first, Ineligible last
    recommendations.sort(key=lambda r: r.tier_level, reverse=True)

    # Enrich weak list: add subjects where grade falls short of at least one
    # university's minimum requirement (even if the grade is B/A — i.e. a Reach gap).
    # Format of grade_gaps entries: "{code}: you achieved {actual}, minimum is {min_grade}"
    req_gap_entries: List[str] = []
    for rec in recommendations:
        for gap_str in raw_missing_by_uni.get(rec.name, []):
            if ": you achieved" in gap_str and "minimum is" in gap_str:
                gap_code = gap_str.split(":")[0].strip()
                min_grade = gap_str.split("minimum is")[-1].strip()
                if gap_code in al_grade_map and gap_code not in weak_codes:
                    actual_grade = al_grade_map[gap_code]
                    req_gap_entries.append(
                        f"{code_to_name.get(gap_code, gap_code)} "
                        f"({actual_grade} — top options ask for {min_grade if min_grade == 'A*' else min_grade + ' or above'})"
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
        gap += f"The main thing missing: {'; '.join(top_missing[:2])}." if top_missing else ""
    else:
        top_missing = recommendations[0].requirements_missing
        if top_missing:
            gap += f"To meet their grades: {'; '.join(top_missing[:2])}."

    # Cross-link scholarships offered by the same destination country — the
    # Scholarship Finder and University Guide were previously fully disconnected.
    from app.models import Scholarship
    related_scholarships = [
        RelatedScholarship(
            id=s.id, name=s.name, provider=s.provider, deadline_note=s.deadline_note,
            deadline_date=s.deadline_date.isoformat() if s.deadline_date else None,
            official_url=s.official_url,
        )
        for s in db.query(Scholarship).filter(Scholarship.country == destination).all()
    ]

    return UniversityGuide(
        career_track=career,
        strong_subjects=strong,
        weak_subjects=weak,
        recommendations=recommendations,
        gap_analysis=gap,
        total_ucas=total_ucas,
        related_scholarships=related_scholarships,
    )


# ── Compatibility score ───────────────────────────────────────────────────────
def _calculate_compatibility_score_fallback(selected_subjects: List[Subject], request: RecommendationRequest) -> float:
    """Deterministic formula, used only if the Llama call is unavailable/fails."""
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


_COMPAT_SYSTEM_PROMPT = """You are an expert Cambridge O/A Level academic advisor. Given a student's \
selected subjects, their interest profile (1-5 sliders), and their target career track, judge how \
well this specific subject combination fits that student — considering interest alignment, career-subject \
alignment, and overall coherence of the combination. Be discerning: a combination that ignores a stated \
interest or is missing subjects core to the career track should score noticeably lower than one that \
fits well. Respond with ONLY a JSON object: {"score": <number 0-100>, "reasoning": "<one sentence>"}."""


def calculate_compatibility_score(selected_subjects: List[Subject], request: RecommendationRequest) -> float:
    if not selected_subjects:
        return 0.0

    subjects_payload = [
        {
            "name": s.name, "category": s.category,
            "practical_workload": s.practical_workload,
            "reading_writing_load": s.reading_writing_load,
            "content_density": s.content_density,
        }
        for s in selected_subjects
    ]
    user_prompt = json.dumps({
        "level": request.level,
        "career_track": request.career_track,
        "selected_subjects": subjects_payload,
        "interests": request.interests.model_dump(),
    })

    try:
        result = llama_service.ask_json(_COMPAT_SYSTEM_PROMPT, user_prompt, max_tokens=200)
        score = float(result["score"])
        return max(0.0, min(100.0, score))
    except Exception:
        logger.warning("Llama compatibility scoring failed, using deterministic fallback", exc_info=True)
        return _calculate_compatibility_score_fallback(selected_subjects, request)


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

        # "math" prerequisites (Mathematics D, Further Mathematics, etc.) should be satisfied
        # by ANY record that mentions math in some form (e.g. a transcript entry simply named
        # "Mathematics", not the exact syllabus name) — plain substring containment of the full
        # prerequisite name misses that, since "mathematics" isn't a substring of "mathematics d".
        prereq_name_lower = prereq_name.lower()
        is_math_prereq = "math" in prereq_name_lower

        def _matches_prereq(k: str) -> bool:
            k_lower = k.lower()
            if prereq_code in k or prereq_name_lower in k_lower:
                return True
            return is_math_prereq and "math" in k_lower

        has_prereq = any(_matches_prereq(k) for k in history)
        if not has_prereq:
            alerts.append(PrerequisiteAlert(subject_code=sub_code, subject_name=target_sub.name,
                rule_type=p["rule_type"],
                message=f"No {prereq_name} record found. {p['message']}"))
        else:
            grade = next((v for k, v in history.items() if _matches_prereq(k)), "")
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
            message="Your subjects include everything these courses usually ask for."))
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
        # SSC equivalence asks for five O Level passes including English and Mathematics. The science subjects a
        # career asks for are what the HSC science group and universities want, so they are advice, not part of
        # the equivalence check.
        n = len(selected_subjects)
        missing = []
        if "1123" not in selected_codes: missing.append("English Language")
        if "4024" not in selected_codes: missing.append("Mathematics D")
        if n + len(missing) < 5:
            more = 5 - n - len(missing)
            missing.append(f"{more} more subject{'s' if more > 1 else ''}")
        career = request.career_track.lower()
        career_needs = []
        if career in ["engineering", "medicine", "computer science"]:
            if "5054" not in selected_codes: career_needs.append("Physics")
            if "5070" not in selected_codes: career_needs.append("Chemistry")
            if "5090" not in selected_codes and "2210" not in selected_codes:
                career_needs.append("Biology or Computer Science")
        is_el = not missing
        msg = ("Five O Level passes including English and Mathematics count as SSC-equivalent in Bangladesh."
               + ("" if is_el else f" You have chosen {n}."))
        if career_needs:
            msg += f" For {request.career_track}, the HSC science group and universities will also ask for: {', '.join(career_needs)}."
        return EquivalenceResult(country="Bangladesh", is_eligible=is_el,
            missing_mandatory=missing, mandatory_count_satisfied=n,
            mandatory_count_required=5, message=msg)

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
        # Bangladesh treats two or more Cambridge A Level passes as HSC-equivalent. That is all equivalence
        # decides; the subjects a career asks for are university requirements, so they are advice here, not a
        # failed equivalence check.
        career_needs = []
        if career in ["engineering", "computer science", "medicine"]:
            needs = {"engineering": [("9709", "Mathematics"), ("9702", "Physics")],
                     "computer science": [("9709", "Mathematics")],
                     "medicine": [("9700", "Biology"), ("9701", "Chemistry")]}[career]
            career_needs = [name for code, name in needs if code not in selected_codes]
        is_el = n >= 2
        if is_el:
            msg = "Two or more A Level passes count as HSC-equivalent in Bangladesh."
        else:
            msg = f"Bangladesh counts two or more A Level passes as HSC-equivalent. You have chosen {n}."
        if career_needs:
            msg += f" For {request.career_track}, universities will also ask for: {', '.join(career_needs)}."
        return EquivalenceResult(country="Bangladesh", is_eligible=is_el,
            missing_mandatory=[] if is_el else [f"{2 - n} more A Level subject{'s' if 2 - n > 1 else ''}"],
            mandatory_count_satisfied=n, mandatory_count_required=2, message=msg)

    else:
        is_el = n >= 2
        return EquivalenceResult(country="International", is_eligible=is_el,
            missing_mandatory=[], mandatory_count_satisfied=n, mandatory_count_required=2,
            message=("Most universities abroad ask for at least two A Levels; each course sets its own subjects and grades."
                     if is_el else "Most universities abroad ask for at least two A Levels."))


# ── Future pathways ───────────────────────────────────────────────────────────
# A Level subject code -> (unlocked degree/pathway name, reason shown when locked)
# Each degree appears once, with every A Level it usually needs (all of them), so a degree can never be listed
# as both open and closed. An empty tuple means no particular A Level is needed.
_AL_DEGREES = [
    ("Engineering", ("9709", "9702")),
    ("Mathematics", ("9709",)),
    ("Physics", ("9702", "9709")),
    ("Chemistry", ("9701",)),
    ("Chemical Engineering", ("9701", "9709")),
    ("Medicine and Dentistry", ("9700", "9701")),
    ("Biology and Biomedical Sciences", ("9700",)),
    ("Computer Science", ("9709",)),
    ("Economics", ("9709",)),
    ("Accounting and Finance", ("9709",)),
    ("Business and Management", ()),
    ("Law", ()),
]
_AL_NAMES = {"9709": "Mathematics", "9702": "Physics", "9701": "Chemistry", "9700": "Biology"}
# Kept for the pathway prompt's reference table shape: (code, pathway, reason)
_AL_PATHWAYS_MAP = [(",".join(codes), name, f"Needs A Level {' and '.join(_AL_NAMES[c] for c in codes)}" if codes else "")
                    for name, codes in _AL_DEGREES]

# O Level subject code -> (A Level it bridges into, reason shown when locked)
_OL_TO_AL_BRIDGES = [
    ("4024","A Level Mathematics","Requires O Level Mathematics D (4024)"),
    ("4037","A Level Further Mathematics","Requires O Level Additional Mathematics (4037)"),
    ("5054","A Level Physics","Requires O Level Physics (5054)"),
    ("5070","A Level Chemistry","Requires O Level Chemistry (5070)"),
    ("5090","A Level Biology","Requires O Level Biology (5090)"),
    ("2210","A Level Computer Science","Requires O Level Computer Science (2210)"),
    ("2281","A Level Economics","Requires O Level Economics (2281)"),
    ("7707","A Level Accounting","Requires O Level Accounting (7707)"),
]


def _check_future_pathways_fallback(selected_subjects: List[Subject], request: RecommendationRequest) -> FuturePathwaysMap:
    """Deterministic table-driven pathway mapping, used only if the Llama call is unavailable/fails."""
    selected_codes = {s.code for s in selected_subjects}
    career = request.career_track.lower()
    is_al = request.level == "A"

    if is_al:
        unlocked, locked = [], []
        for name, codes in _AL_DEGREES:
            lacking = [c for c in codes if c not in selected_codes]
            if not lacking:
                unlocked.append(name)
            else:
                locked.append({"a_level": name, "reason": f"Needs A Level {' and '.join(_AL_NAMES[c] for c in lacking)}"})

        career_status = "Eligible"
        if career == "medicine" and ("9700" not in selected_codes or "9701" not in selected_codes):
            career_status = "Blocked"
        elif career == "engineering" and ("9709" not in selected_codes or "9702" not in selected_codes):
            career_status = "Blocked"
        elif career == "computer science" and "9709" not in selected_codes:
            career_status = "Blocked"
        return FuturePathwaysMap(unlocked_a_levels=unlocked, locked_a_levels=locked, career_status=career_status)

    unlocked = ["A Level General Studies", "A Level English Language"]
    locked = []
    for ol_code, al_name, reason in _OL_TO_AL_BRIDGES:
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


_PATHWAYS_SYSTEM_PROMPT = """You are an expert Cambridge O/A Level academic advisor. Given a student's \
selected subjects, their target career track, and a reference table of subject -> pathway/degree \
mappings, decide which pathways are UNLOCKED (the student's subjects support pursuing them) and which are \
LOCKED (with a short reason), and whether the student's chosen career track is currently "Eligible" or \
"Blocked" given their subject choices. Use the reference table as grounding for what each subject enables, \
but apply judgment — e.g. a student missing one closely-related subject but strong elsewhere may still \
warrant "Eligible" with a caveat, and combinations not literally in the table should still be reasoned \
about sensibly. Respond with ONLY a JSON object: {"unlocked": ["<pathway name>", ...], \
"locked": [{"a_level": "<pathway name>", "reason": "<short reason>"}, ...], \
"career_status": "Eligible"|"Blocked"}."""


def check_future_pathways(selected_subjects: List[Subject], request: RecommendationRequest) -> FuturePathwaysMap:
    # Which degrees or A Levels a set of subjects opens is a table lookup, and the AI version could list one
    # degree as both open and closed. Use the table.
    return _check_future_pathways_fallback(selected_subjects, request)


def _check_future_pathways_llama(selected_subjects: List[Subject], request: RecommendationRequest) -> FuturePathwaysMap:
    is_al = request.level == "A"
    reference_table = _AL_PATHWAYS_MAP if is_al else _OL_TO_AL_BRIDGES
    baseline_unlocked = (
        ["Foundation Year (any discipline)", "International Foundation Programme"] if is_al
        else ["A Level General Studies", "A Level English Language"]
    )

    user_prompt = json.dumps({
        "level": request.level,
        "career_track": request.career_track,
        "selected_subjects": [{"code": s.code, "name": s.name, "category": s.category} for s in selected_subjects],
        "always_unlocked_baseline": baseline_unlocked,
        "reference_table": [
            {"code": code, "pathway": name, "reason_if_locked": reason}
            for code, name, reason in reference_table
        ],
    })

    try:
        result = llama_service.ask_json(_PATHWAYS_SYSTEM_PROMPT, user_prompt, max_tokens=1200)
        return FuturePathwaysMap(
            unlocked_a_levels=result["unlocked"],
            locked_a_levels=result["locked"],
            career_status=result["career_status"],
        )
    except Exception:
        logger.warning("Llama future-pathways mapping failed, using deterministic fallback", exc_info=True)
        return _check_future_pathways_fallback(selected_subjects, request)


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

    # University guide only when the grades are A Level results (University Checker sends A Level codes). The A Level
    # Advisor sends O Level grades, which can't stand in for A Levels or UCAS points, so it gets no guide.
    has_al_grades = any(re.fullmatch(r"9\d{3}", (k or "").strip()) for k in request.middle_school_history)
    uni_guide = build_university_guide(request, db) if request.level == "A" and has_al_grades else None

    names = [s.name for s in selected_subjects]
    plan = ("a general plan, with no particular degree chosen," if request.career_track.lower().startswith("general")
            else f"your {request.career_track} plan")
    explanation = (f"The {request.level} Level subjects you chose ({', '.join(names)}) fit {plan} "
                   f"at {compat:.0f}%. ")
    if level_str in ("High", "Critical"):
        explanation += (f"The workload is {stress_val:.1f} out of 10, on the heavy side, so a steady revision plan "
                        f"will help.")
    else:
        explanation += "Your workload has a healthy balance of practical and written components."
    if not equiv.is_eligible:
        explanation += " Equivalence needs a little more; the Equivalence card says what."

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
