import json
import logging
import re

from sqlalchemy.orm import Session
from typing import List, Dict, Optional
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
# al_req: list of (code, min_grade) pairs needed at A Level. A code can name alternatives, "9700|9702|9709": any one
# of them at that grade meets it (a course asking for "Biology, Physics or Mathematics").
# ol_req: list of (name_fragment, min_grade) pairs matched against history.
# University entry data lives in its own module, checked against each university's admissions page.
from app.services.university_data import UNIVERSITY_DB  # noqa: E402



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


def _best_of(code: str, grades: Dict[str, str]) -> Optional[str]:
    """The student's best grade among a requirement's alternatives ("9702|9701"), or None if they take none."""
    taken = [grades[c] for c in str(code).split("|") if c in grades]
    return max(taken, key=lambda g: GRADE_RANK.get(g.upper(), 0)) if taken else None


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
        actual = _best_of(code, al_grade_map)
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
            GRADE_RANK.get((_best_of(c, al_grade_map) or "U").upper(), 0) - GRADE_RANK.get(mg.upper(), 0)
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
    name = lambda c: " or ".join(code_to_name.get(x, x) for x in str(c).split("|"))

    m = re.match(r"^([\d|]+):\s*you achieved\s*([A-Z]\*?),\s*minimum is\s*([A-Z]\*?)\.?$", s, re.I)
    if m:
        code, have, need = m.group(1), m.group(2).upper(), m.group(3).upper()
        gap = GRADE_RANK.get(need, 0) - GRADE_RANK.get(have, 0)
        under = f", {_GRADE_WORDS.get(gap, f'{gap} grades')} under" if gap > 0 else ""
        return f"{name(code)} at {need}; you have {have}{under}"

    m = re.match(r"^A Level ([\d|]+) not taken \(minimum required:\s*([A-Z]\*?)\)\.?$", s, re.I)
    if m:
        return f"{name(m.group(1))} at {m.group(2).upper()} (you don't take it)"

    m = re.match(r"^([\d|]+):\s*([A-Z]\*?)\s*✓\s*(?:\((.*)\))?$", s)
    if m:
        detail = (m.group(3) or "").replace("exactly meets minimum", "exactly their minimum")
        detail = re.sub(r"\+(\d+) grade bands? above minimum",
                        lambda g: f"{_GRADE_WORDS.get(int(g.group(1)), g.group(1) + ' grades')} above their minimum", detail)
        return f"{name(m.group(1))} at {m.group(2)}" + (f", {detail}" if detail else "")

    return re.sub(r"\b(\d{4}(?:\|\d{4})*)\b", lambda g: name(g.group(1)), s)


def _offer_check(offer: Optional[str], grades: Dict[str, str]):
    """Compare a student's best grades with a course's overall offer ("A*A*A" or "AAB").
    Returns (met, best) where best is the student's best grades written the same way, or (None, "") with no offer."""
    if not offer:
        return None, ""
    need = re.findall(r"A\*|[A-E]", offer.upper())
    have = sorted((g.upper() for g in grades.values() if g.upper() in GRADE_RANK), key=lambda g: -GRADE_RANK[g])
    best = "".join(have[:len(need)])
    if len(have) < len(need):
        return False, best
    met = all(GRADE_RANK[h] >= GRADE_RANK[n] for h, n in zip(have, sorted(need, key=lambda g: -GRADE_RANK[g])))
    return met, best


# A course that runs its own selection (a test, numerus fixus, places to the highest grades) is never "Safety":
# meeting the minimum doesn't make a place likely.
_SELECTIVE_RE = re.compile(r"numerus|selection|competitive|strongest grades|highest grades|far higher|aptitude|"
                           r"admission test|entrance test|own exam|very limited|places are limited|range", re.I)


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
        codes.extend(c for r in _json.loads(_entry.al_req_json or "[]") for c in str(r[0]).split("|"))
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

    # Only this subject area in this country (or entries marked Global). Never another country's list: a
    # fallback to Bangladesh's once showed Dhaka universities labelled "US".
    entries = _q(career, destination) or _q(career, "Global")
    nearby: List[Dict[str, object]] = []
    if not entries:
        from sqlalchemy import func
        pairs = db.query(UniversityEntry.career_track, UniversityEntry.destination, func.count(UniversityEntry.id)) \
            .group_by(UniversityEntry.career_track, UniversityEntry.destination).all()
        same_country = sorted((p for p in pairs if p[1] == destination), key=lambda p: -p[2])[:4]
        same_area = sorted((p for p in pairs if p[0] == career and p[1] != destination), key=lambda p: -p[2])[:4]
        nearby = [{"career_track": c, "destination": d, "count": n} for c, d, n in same_country + same_area]

    # Judge admission likelihood for every candidate university in a single batched
    # Llama call (falls back to the deterministic classifier per-university if the
    # call is unavailable or a given university is missing from its response).
    entry_al_req: Dict[str, list] = {
        entry.name: [tuple(r) for r in _json.loads(entry.al_req_json)] for entry in entries
    }
    llama_likelihoods: Dict[str, dict] = {}
    # Only courses with named subject requirements are judged; the others get their own group below.
    # Courses with "any of" requirements are judged by the rules alone (the model can't be relied on to read them).
    subject_entries = [e for e in entries if (getattr(e, "admission", None) or "subjects") == "subjects"
                       and not any("|" in str(c) for c, _ in entry_al_req[e.name])]
    if subject_entries:
        try:
            llama_likelihoods = _llama_university_likelihoods(
                [
                    {
                        "name": entry.name, "program": entry.program,
                        "al_req": [{"code": c, "min_grade": g} for c, g in entry_al_req[entry.name]],
                    }
                    for entry in subject_entries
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
        admission = getattr(entry, "admission", None) or "subjects"
        if admission != "subjects":
            # No named A Level subject to compare against (whole-application, graduate-entry or unpublished):
            # these get their own group instead of a Safety/Match verdict nobody can back up.
            recommendations.append(UniversityOption(
                name=entry.name, country=destination, program=entry.program,
                likelihood="No set subjects", likelihood_level=-1,
                requirements_met=[], requirements_missing=[], notes=entry.notes,
                tier="No set subjects", tier_level=-1,
                ucas_student=sum(_ucas(g) for g in al_grade_map.values()), ucas_required=0,
                missing_subjects=[], website_url=entry.website_url or None,
                qs_rank=_lookup_qs_rank(db, entry.name),
                admission=admission, source_url=getattr(entry, "source_url", None),
                typical_offer=getattr(entry, "typical_offer", None),
                tests=_json.loads(getattr(entry, "tests_json", None) or "[]"),
                offer_note=getattr(entry, "offer_note", "") or "",
            ))
            continue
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

        # The overall offer: a course whose named subjects are met but whose overall offer isn't is below their
        # grades, not a match (e.g. A*AAA against Cambridge's A*A*A).
        offer = getattr(entry, "typical_offer", None)
        offer_met, best = _offer_check(offer, al_grade_map)
        if offer_met is False and tier_level >= 2:
            tier_label, tier_level = "Reach", 1
        if offer_met is False:
            missing = list(missing) + [f"Typical offer {offer}; your best grades are {best or 'not enough A Levels yet'}"]
        tests = _json.loads(getattr(entry, "tests_json", None) or "[]")
        offer_note = getattr(entry, "offer_note", "") or ""
        if tier_level == 3 and (tests or not offer or _SELECTIVE_RE.search(f"{offer_note} {entry.notes or ''}")):
            tier_label, tier_level = "Match", 2
        # What the course names, subject by subject, straight from the data (the met/missing lines are worded
        # by the model and carry the student's grade, not the minimum).
        asks = [{"subject": " or ".join(code_to_name.get(x, x) for x in str(c).split("|")), "min": g,
                 "have": _best_of(c, al_grade_map)} for c, g in al_req]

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
            admission="subjects",
            source_url=getattr(entry, "source_url", None),
            typical_offer=offer, offer_met=offer_met, best_grades=best or None,
            tests=tests, offer_note=offer_note, asks=asks,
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
        gap += f"Arrow doesn't have checked {career} requirements for {destination} yet."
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
        nearby=nearby,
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


def calculate_compatibility_score(selected_subjects: List[Subject], request: RecommendationRequest, use_ai: bool = True) -> float:
    if not selected_subjects:
        return 0.0
    if not use_ai:
        return _calculate_compatibility_score_fallback(selected_subjects, request)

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


# What each career needs at this level. One table decides career_status, the alerts and the page's first line,
# so they can't disagree (Medicine without Chemistry was once a "Reasonable fit" with "nothing else you need").
_CAREER_NEEDS = {
    ("medicine", True): [("9700", "A Level Biology"), ("9701", "A Level Chemistry")],
    ("engineering", True): [("9709", "A Level Mathematics"), ("9702", "A Level Physics")],
    ("computer science", True): [("9709", "A Level Mathematics")],
    ("medicine", False): [("5090", "O Level Biology"), ("5070", "O Level Chemistry")],
    ("engineering", False): [("4024", "O Level Mathematics"), ("5054", "O Level Physics")],
    ("computer science", False): [("4024", "O Level Mathematics")],
}


def _career_missing(career: str, is_al: bool, selected_codes) -> List[str]:
    return [name for code, name in _CAREER_NEEDS.get((career.lower(), is_al), []) if code not in selected_codes]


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
        if not has_prereq and prereq_code in selected_codes:
            continue   # taking it alongside (no earlier grade to check): nothing contradicts the choice
        if not has_prereq:
            alerts.append(PrerequisiteAlert(subject_code=sub_code, subject_name=target_sub.name,
                rule_type=p["rule_type"],
                message=f"No {prereq_name} grade among your results. {p['message']}" if history else p["message"]))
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
    for code, name in _CAREER_NEEDS.get((career, is_al), []):
        if code not in selected_codes:
            why = ("universities ask for it" if is_al
                   else f"universities ask for {name.replace('O Level', 'A Level')}, which schools start from {name}")
            alerts.append(PrerequisiteAlert(subject_code=code, subject_name=name, rule_type="warning",
                message=f"{request.career_track} needs {name}: {why}."))
    # A Level sciences and Mathematics usually build on a pass at O Level: say so when the O Level grade was low.
    if is_al:
        for code, al_name, ol_word in [("9709", "Mathematics", "math"), ("9702", "Physics", "physics"),
                                       ("9701", "Chemistry", "chemistry"), ("9700", "Biology", "biology")]:
            if code not in selected_codes:
                continue
            ol = next((g for k, g in history.items() if ol_word in k.lower()), None)
            if ol and GRADE_RANK.get(ol.strip().upper(), 0) < GRADE_RANK["C"]:
                alerts.append(PrerequisiteAlert(subject_code=code, subject_name=f"A Level {al_name}", rule_type="warning",
                    message=f"Your O Level {al_name} grade is {ol.strip().upper()}. Most schools ask for a B or better "
                            f"before A Level {al_name}; talk to your school about it."))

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
        n = len(selected_subjects)
        if n + len(missing) < 5:
            more = 5 - n - len(missing)
            missing.append(f"{more} more subject{'s' if more > 1 else ''}")
        is_el = len(missing) == 0 and n >= 5
        return EquivalenceResult(country="Global Standard", is_eligible=is_el,
            missing_mandatory=missing, mandatory_count_satisfied=n,
            mandatory_count_required=5,
            message="Eligible for international secondary equivalence." if is_el else f"Still needed: {', '.join(missing)}.")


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

# O Level subject code -> (A Level it leads into, what to say when it isn't taken). Cambridge sets no O Level
# prerequisite for any A Level; these are what most schools ask for before admitting a student to the A Level.
# Subjects schools commonly start from scratch (Computer Science, Economics, Accounting) aren't listed.
_OL_TO_AL_BRIDGES = [
    ("4024","A Level Mathematics","Most schools ask for O Level Mathematics first"),
    ("4037","A Level Further Mathematics","Most schools ask for O Level Additional Mathematics first"),
    ("5054","A Level Physics","Most schools ask for O Level Physics first"),
    ("5070","A Level Chemistry","Most schools ask for O Level Chemistry first"),
    ("5090","A Level Biology","Most schools ask for O Level Biology first"),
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

        missing = _career_missing(career, True, selected_codes)
        return FuturePathwaysMap(unlocked_a_levels=unlocked, locked_a_levels=locked,
                                 career_status="Blocked" if missing else "Eligible", career_missing=missing)

    unlocked, locked = [], []
    for ol_code, al_name, reason in _OL_TO_AL_BRIDGES:
        if ol_code in selected_codes:
            unlocked.append(al_name)
        else:
            locked.append({"a_level": al_name, "reason": reason})
    # Open to anyone, so they come after the ones these subjects open.
    unlocked += ["A Level English Language", "A Level Computer Science", "A Level Economics", "A Level Accounting"]

    missing = _career_missing(career, False, selected_codes)
    return FuturePathwaysMap(unlocked_a_levels=unlocked, locked_a_levels=locked,
                             career_status="Blocked" if missing else "Eligible", career_missing=missing)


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
        else ["A Level English Language"]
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
def get_recommendations_workflow(request: RecommendationRequest, db: Session, use_ai: bool = True) -> RecommendationResponse:
    selected_subjects = db.query(Subject).filter(Subject.code.in_(request.selected_subjects)).all()

    if selected_subjects:
        p = sum(s.practical_workload for s in selected_subjects) / len(selected_subjects)
        r = sum(s.reading_writing_load for s in selected_subjects) / len(selected_subjects)
        c = sum(s.content_density for s in selected_subjects) / len(selected_subjects)
        stress_val = (p + r + c) / 3.0
        # More subjects than usual is more work: each A Level beyond three, or O Level beyond eight, adds to it.
        usual = 3 if request.level == "A" else 8
        extra = max(0, len(selected_subjects) - usual)
        stress_val = min(10.0, stress_val + extra * (1.2 if request.level == "A" else 0.4))
    else:
        p = r = c = stress_val = 0.0

    level_str = "Low" if stress_val <= 4.0 else "Medium" if stress_val <= 6.5 else "High" if stress_val <= 8.5 else "Critical"

    alerts  = check_prerequisites(selected_subjects, request, db)
    equiv   = check_equivalence(selected_subjects, request, db)
    paths   = check_future_pathways(selected_subjects, request)
    compat  = calculate_compatibility_score(selected_subjects, request, use_ai=use_ai)
    # A grade below what the path asks for (an alert names it) can't sit beside a "Strong fit".
    if any(a.rule_type == "warning" and "grade" in a.message.lower() for a in alerts):
        compat = min(compat, 60.0)

    # University guide only when the grades are A Level results (University Checker sends A Level codes). The A Level
    # Advisor sends O Level grades, which can't stand in for A Levels or UCAS points, so it gets no guide.
    has_al_grades = any(re.fullmatch(r"9\d{3}", (k or "").strip()) for k in request.middle_school_history)
    uni_guide = build_university_guide(request, db) if request.level == "A" and has_al_grades else None

    names = [s.name for s in selected_subjects]
    plan = ("a general plan, with no particular degree chosen," if request.career_track.lower().startswith("general")
            else f"your {request.career_track} plan")
    # Fit and workload in words: the numbers are Arrow's estimates, shown only behind "Why".
    how = "strongly" if compat >= 75 else "reasonably well" if compat >= 50 else "less well"
    if paths.career_status == "Blocked":
        # Say the same as the page's first line: these subjects leave out what the chosen career asks for.
        explanation = (f"The {request.level} Level subjects you chose ({', '.join(names)}) leave out what "
                       f"{request.career_track} asks for: {' and '.join(paths.career_missing)}. Adding "
                       f"{'it' if len(paths.career_missing) == 1 else 'them'} keeps that path open. ")
    else:
        explanation = f"The {request.level} Level subjects you chose ({', '.join(names)}) fit {plan} {how}. "
    if level_str in ("High", "Critical"):
        explanation += 'The workload is on the heavy side, so a steady revision plan will help.'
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
