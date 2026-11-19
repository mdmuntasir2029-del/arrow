import hashlib
import logging
import os

from sqlalchemy.orm import Session

from app.models import AcademicRecord, GradesCommentaryCache

logger = logging.getLogger(__name__)

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY")

_BUCKET_LABELS = {"M": "Middle School / Pre-O-Level History", "O": "O-Level Results", "A": "A-Level Results",
                  "J": "8th Grade (JSC/JDC) Results", "S": "SSC Results", "H": "HSC Results"}

_SYSTEM_PROMPT = """You are an encouraging, specific Cambridge O/A Level academic advisor writing a short \
commentary on a student's grade record for a read-only report they'll keep or share with a parent/guardian. \
Look at the actual grades given — call out real strengths (e.g. a run of A*/A grades, a strong science \
combination) and real gaps (e.g. a weak grade in a foundational subject, an unusually thin subject spread) \
specific to what's actually there. Do not restate the grades back verbatim; add insight. Keep it to 3-5 \
sentences, warm but substantive — not generic praise. If a bucket (middle school / O-Level / A-Level) has no \
grades yet, don't comment on it. Respond with plain text only, no markdown, no JSON."""


def _fingerprint(records: list[AcademicRecord]) -> str:
    """Deterministic hash of the exact grade set — order-independent, so
    re-saving the same grades in a different order doesn't invalidate the cache."""
    parts = sorted(f"{r.level}|{r.subject_name.strip().lower()}|{r.grade.strip().upper()}" for r in records)
    return hashlib.sha256("\n".join(parts).encode("utf-8")).hexdigest()


def _generate_commentary(records: list[AcademicRecord]) -> str:
    if not records:
        return "Add some grades above to get a personalised commentary here."
    if not ANTHROPIC_API_KEY:
        return "AI commentary is not configured right now — showing your grades without it."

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
        return "Commentary is temporarily unavailable — please try again in a moment."


def get_grades_overview(db: Session, user_id: int) -> dict:
    """
    Returns {records, commentary, generated_at}. Regenerates the Claude
    commentary only when the student's grades have actually changed since the
    last generation — reused as-is otherwise, per the "once per grade change"
    requirement.
    """
    records = db.query(AcademicRecord).filter(AcademicRecord.user_id == user_id).all()
    fp = _fingerprint(records)

    cache = db.query(GradesCommentaryCache).filter(GradesCommentaryCache.user_id == user_id).first()
    if cache and cache.fingerprint == fp:
        commentary, generated_at = cache.commentary, cache.generated_at
    else:
        commentary = _generate_commentary(records)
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
