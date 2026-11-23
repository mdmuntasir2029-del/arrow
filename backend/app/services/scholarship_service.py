import json
import logging
from datetime import date
from typing import Dict

from sqlalchemy.orm import Session

from app.models import Scholarship
from app.schemas import ScholarshipMatchRequest, ScholarshipMatch, ScholarshipMatchResponse
from app.services import llama_service

logger = logging.getLogger(__name__)

_SYSTEM_PROMPT = """You are an expert international scholarships advisor. Given today's date, a student's \
profile (nationality, intended field of study, preferred study destination, academic strength, \
extracurricular activities, and how essential financial support is to them) and a directory of real named \
undergraduate scholarships, judge which scholarships are actually worth the student applying to and rank \
them best-fit first. Pay close attention to hard eligibility constraints in each scholarship's \
eligibility_summary and tags (e.g. nationality restrictions, excluded fields of study, \
"automatic-consideration" vs a separate application) — do not recommend a scholarship the student is \
plainly ineligible for. Weigh how well the student's extracurriculars and academic strength match what each \
scholarship rewards (e.g. leadership- or community-engagement-focused awards suit strong ECAs; need-based \
awards suit students who marked financial need as essential). Also use each scholarship's deadline_note \
together with today's date to flag urgency in the match_reason — e.g. note if a deadline is coming up soon, \
if this cycle has very likely already closed and the student should aim for next year's cycle, or if it's \
rolling/automatic so timing isn't a concern. Give every scholarship in the directory a fit_score (0-100) and \
a one-two sentence match_reason explaining the score in terms specific to this student, even scholarships \
that score low (explain why they're a poor fit, e.g. a nationality mismatch). Respond with ONLY a JSON \
object: {"matches": [{"name": "<exact scholarship name>", "fit_score": <0-100>, \
"match_reason": "<specific to this student, mentioning timing where relevant>"}, ...], \
"summary": "<2-3 sentence overview of the student's strongest opportunities, including any near-term deadlines "
"worth prioritizing>"}."""


_COUNTRY_NAMES = {"UK": "United Kingdom", "US": "United States", "UAE": "United Arab Emirates"}


def _for_destination(scholarships, destination: str):
    """The scholarships for the country the student chose ("Any" keeps them all). Returns (list, matched): when
    none is for that country, every scholarship comes back with matched=False so the page can say so."""
    if not destination or destination.lower().startswith("any"):
        return list(scholarships), True
    want = _COUNTRY_NAMES.get(destination, destination).lower()
    picked = [s for s in scholarships if (s.country or "").lower() == want]
    return (picked, True) if picked else (list(scholarships), False)


def _fallback_response(scholarships, note: str = "") -> ScholarshipMatchResponse:
    return ScholarshipMatchResponse(
        matches=[
            ScholarshipMatch(
                id=s.id, name=s.name, country=s.country, provider=s.provider, coverage=s.coverage,
                deadline_note=s.deadline_note, deadline_date=s.deadline_date.isoformat() if s.deadline_date else None,
                official_url=s.official_url, fit_score=0,
                match_reason="Automatic matching is unavailable just now, so this isn't ranked. Check eligibility "
                              "on the official page.",
            )
            for s in scholarships
        ],
        summary=(note + " " if note else "") + "Automatic matching is unavailable just now, so these are shown "
                "unranked.",
    )


def match_scholarships(request: ScholarshipMatchRequest, db: Session) -> ScholarshipMatchResponse:
    scholarships = db.query(Scholarship).all()
    if not scholarships:
        return ScholarshipMatchResponse(matches=[], summary="No scholarships are in the directory yet.")
    scholarships, matched = _for_destination(scholarships, request.destination_country)
    dest_note = "" if matched else (f"Arrow has no scholarships for {_COUNTRY_NAMES.get(request.destination_country, request.destination_country)} "
                                    "yet, so these are for other countries.")

    by_name = {s.name: s for s in scholarships}
    user_prompt = json.dumps({
        "today": date.today().isoformat(),
        "student": {
            "nationality": request.nationality,
            "career_track": request.career_track,
            "preferred_destination": request.destination_country,
            "academic_strength": request.academic_strength,
            "extracurriculars": request.ecas,
            "extracurricular_detail": request.eca_detail,
            "financial_need": request.financial_need,
        },
        "scholarships": [
            {
                "name": s.name, "country": s.country, "provider": s.provider,
                "coverage": s.coverage, "eligibility_summary": s.eligibility_summary,
                "deadline_note": s.deadline_note,
                "deadline_date": s.deadline_date.date().isoformat() if s.deadline_date else None,
                "tags": json.loads(s.tags_json),
            }
            for s in scholarships
        ],
    })

    try:
        result = llama_service.ask_json(_SYSTEM_PROMPT, user_prompt, max_tokens=3500)
        matches_by_name: Dict[str, ScholarshipMatch] = {}
        for m in result["matches"]:
            s = by_name.get(m.get("name"))
            if not s or s.name in matches_by_name:
                continue
            try:
                fit_score = int(m["fit_score"])
            except (KeyError, TypeError, ValueError):
                fit_score = 50
            match_reason = m.get("match_reason") or m.get("reason") or m.get("match_score") or ""
            if not isinstance(match_reason, str) or not match_reason:
                continue
            matches_by_name[s.name] = ScholarshipMatch(
                id=s.id, name=s.name, country=s.country, provider=s.provider, coverage=s.coverage,
                deadline_note=s.deadline_note, deadline_date=s.deadline_date.isoformat() if s.deadline_date else None,
                official_url=s.official_url,
                fit_score=fit_score, match_reason=match_reason,
            )
        if not matches_by_name:
            raise ValueError("Llama response contained no usable scholarship matches")
        matches = sorted(matches_by_name.values(), key=lambda m: m.fit_score, reverse=True)
        return ScholarshipMatchResponse(matches=matches, summary=(dest_note + " " if dest_note else "") + result.get("summary", ""))
    except Exception:
        logger.warning("Llama scholarship matching failed, returning unranked directory", exc_info=True)
        return _fallback_response(scholarships, dest_note)
