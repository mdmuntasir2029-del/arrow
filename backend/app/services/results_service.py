import json
from typing import List, Optional

from sqlalchemy.orm import Session

from app.models import SavedResult

MAX_PAYLOAD_BYTES = 200_000


def save_result(db: Session, user_id: int, kind: str, payload: dict) -> SavedResult:
    """
    Persists a JSON snapshot for a feature result (recommendation, mock test,
    notes quiz, etc). Used later both as the source for "latest result"
    lookups (Overview tab) and as what a Share link points at.
    """
    payload_str = json.dumps(payload)
    if len(payload_str) > MAX_PAYLOAD_BYTES:
        raise ValueError("Result payload too large to save.")
    row = SavedResult(user_id=user_id, kind=kind, payload_json=payload_str)
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def get_latest_result(db: Session, user_id: int, kind: str) -> Optional[SavedResult]:
    return (
        db.query(SavedResult)
        .filter(SavedResult.user_id == user_id, SavedResult.kind == kind)
        .order_by(SavedResult.created_at.desc())
        .first()
    )


def replace_result(db: Session, row: SavedResult, payload: dict) -> SavedResult:
    """Overwrites a saved snapshot's payload (a practice session saved again with more answers)."""
    payload_str = json.dumps(payload)
    if len(payload_str) > MAX_PAYLOAD_BYTES:
        raise ValueError("Result payload too large to save.")
    row.payload_json = payload_str
    db.commit()
    db.refresh(row)
    return row


def list_results(db: Session, user_id: int, kind: str, limit: int = 50) -> List[SavedResult]:
    return (
        db.query(SavedResult)
        .filter(SavedResult.user_id == user_id, SavedResult.kind == kind)
        .order_by(SavedResult.created_at.desc())
        .limit(limit)
        .all()
    )
