import hashlib
import logging
import os

from sqlalchemy.orm import Session

from app.models import AcademicRecord, GradesCommentaryCache
from app.services.ai_quota_service import note_ai_fallback

logger = logging.getLogger(__name__)

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY")

_BUCKET_LABELS = {"M": "School grades before O Level", "O": "O Level results", "A": "A Level results"}

_SYSTEM_PROMPT = """You are an encouraging, specific Cambridge O/A Level academic advisor writing a short \
commentary on a student's grade record for a read-only report they'll keep or share with a parent/guardian. \
Look at the actual grades given — call out real strengths (e.g. a run of A*/A grades, a strong science \
combination) and real gaps (e.g. a weak grade in a foundational subject, an unusually thin subject spread) \
specific to what's actually there. Do not restate the grades back verbatim; add insight. Keep it to 3-5 \
sentences, warm but substantive — not generic praise. If a bucket (school grades / O Level / A Level) has no \
grades yet, don't comment on it. Respond with plain text only, no markdown, no JSON."""


def _fingerprint(records: list[AcademicRecord]) -> str:
    """Deterministic hash of the exact grade set — order-independent, so
    re-saving the same grades in a different order doesn't invalidate the cache."""
    parts = sorted(f"{r.level}|{r.subject_name.strip().lower()}|{r.grade.strip().upper()}" for r in records)
    return hashlib.sha256("\n".join(parts).encode("utf-8")).hexdigest()


def commentary_due(db: Session, user_id: int) -> bool:
    """True when opening the overview would ask the AI for a new commentary: there are grades, and they changed
    since the last one. Only then does the request count against the daily allowance."""
    records = db.query(AcademicRecord).filter(AcademicRecord.user_id == user_id,
                                              AcademicRecord.level.in_(tuple(_BUCKET_LABELS))).all()
    if not records:
        return False
    cache = db.query(GradesCommentaryCache).filter(GradesCommentaryCache.user_id == user_id).first()
    return not (cache and cache.fingerprint == _fingerprint(records))


def _generate_commentary(records: list[AcademicRecord]) -> "str | None":
    """The AI's commentary, or None when it couldn't be written (nothing is cached then, so the next open tries again)."""
    if not ANTHROPIC_API_KEY:
        return None

    try:
        import anthropic
        client = anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)

        by_bucket: dict[str, list[str]] = {}
        for r in records:
            by_bucket.setdefault(r.level, []).append(f"{r.subject_name}: {r.grade}")
        summary = "\n\n".join(
            f"{_BUCKET_LABELS.get(level, level)}:\n" + "\n".join(f"- {line}" for line in lines)
            for level, lines in by_bucket.items()
        )

        resp = client.messages.create(
            model="claude-haiku-4-5-20251001",
            max_tokens=400,
            system=_SYSTEM_PROMPT,
            messages=[{"role": "user", "content": summary}],
        )
        return resp.content[0].text.strip()
    except Exception:
        logger.exception("Grades overview commentary generation failed")
        return None


def get_grades_overview(db: Session, user_id: int, use_ai: bool = True) -> dict:
    """
    Returns {records, commentary, generated_at}. Regenerates the Claude
    commentary only when the student's grades have actually changed since the
    last generation — reused as-is otherwise, per the "once per grade change"
    requirement. With use_ai False (the day's allowance is used up) the grades
    come back with the last commentary, or a note, and nothing is generated.
    """
    records = db.query(AcademicRecord).filter(AcademicRecord.user_id == user_id,
                                              AcademicRecord.level.in_(tuple(_BUCKET_LABELS))).all()
    fp = _fingerprint(records)

    cache = db.query(GradesCommentaryCache).filter(GradesCommentaryCache.user_id == user_id).first()
    generated_at = None
    if not records:
        commentary = "Add some grades to get a commentary here."
    elif cache and cache.fingerprint == fp:
        commentary, generated_at = cache.commentary, cache.generated_at
    elif not use_ai:
        commentary = ("You've used today's commentaries. Your grades are all here; the commentary catches up "
                      "with them once your daily allowance resets.")
    elif (commentary := _generate_commentary(records)) is None:
        note_ai_fallback()   # the use is given back
        commentary = "Arrow couldn't write a commentary just now. Your grades are all here; open this tab later for one."
    else:
        if cache:
            cache.fingerprint = fp
            cache.commentary = commentary
        else:
            cache = GradesCommentaryCache(user_id=user_id, fingerprint=fp, commentary=commentary)
            db.add(cache)
        db.commit()
        db.refresh(cache)
        generated_at = cache.generated_at

    return {
        "records": [
            {"level": r.level, "subject_name": r.subject_name, "subject_code": r.subject_code, "grade": r.grade}
            for r in records
        ],
        "commentary": commentary,
        "generated_at": generated_at.isoformat() if generated_at else None,
    }
