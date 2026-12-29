"""Deleting an account (_erase_user): a student's own Delete my account and the admin panel's Delete both clear
every row that points at the user and log the deletion."""
from app.core.database import Base
from datetime import date, datetime

from app.models import (AcademicRecord, ActivityLog, AiAllowance, AiUsage, DailyActivity, DeletedAccount,
                        FeedbackMessage, GradesCommentaryCache, MockQuestion, SavedResult, Scholarship,
                        ScholarshipReminder, User)
from conftest import PASSWORD, bearer

# Every table with a column pointing at users.id, and that column. _erase_user must clear each one.
USER_ROWS = {
    "activity_logs": (ActivityLog, "user_id"),
    "feedback_messages": (FeedbackMessage, "user_id"),
    "academic_records": (AcademicRecord, "user_id"),
    "saved_results": (SavedResult, "user_id"),
    "scholarship_reminders": (ScholarshipReminder, "user_id"),
    "grades_commentary_cache": (GradesCommentaryCache, "user_id"),
    "mock_questions": (MockQuestion, "owner_user_id"),
    "ai_allowance": (AiAllowance, "user_id"),
    "daily_activity": (DailyActivity, "user_id"),
    "ai_usage": (AiUsage, "user_id"),   # kept for the cost totals, with the link to the account removed
}


def test_every_table_that_points_at_users_is_known_here():
    """A new table with a user_id must be added to _erase_user in main.py, and then to USER_ROWS above."""
    pointing_at_users = {fk.parent.table.name for table in Base.metadata.sorted_tables
                         for fk in table.foreign_keys if fk.column.table.name == "users"}
    assert pointing_at_users == set(USER_ROWS)


def _fill_every_table(db, user):
    scholarship = db.query(Scholarship).first()
    db.add_all([
        ActivityLog(user_id=user.id, event_type="site_visit"),
        FeedbackMessage(user_id=user.id, message="The past papers page is great."),
        AcademicRecord(user_id=user.id, level="O", subject_name="Physics", grade="A"),
        SavedResult(user_id=user.id, kind="mock_result", payload_json="{}"),
        ScholarshipReminder(user_id=user.id, scholarship_id=scholarship.id),
        GradesCommentaryCache(user_id=user.id, fingerprint="x", commentary="Steady."),
        MockQuestion(subject_code="5054", kind="weakness", owner_user_id=user.id, question_type="MCQ",
                     question_text="Which is a vector?", correct_answer="A"),
        AiAllowance(user_id=user.id, feature="chat", window_start=0.0, uses=1),
        DailyActivity(user_id=user.id, day=date(2026, 12, 29), tool="chat", uses=1, answers=0),
        AiUsage(user_id=user.id, created_at=datetime(2026, 12, 29), feature="chat", provider="anthropic",
                model="claude-haiku-4-5-20251001", ok=True, input_tokens=10, cache_read_tokens=0,
                cache_write_tokens=0, output_tokens=5),
    ])
    db.commit()


def _rows_left(db, user_id):
    db.expire_all()
    left = {name: db.query(model).filter(getattr(model, column) == user_id).count()
            for name, (model, column) in USER_ROWS.items()}
    return {name: n for name, n in left.items() if n}


def test_deleting_my_account_removes_everything_tied_to_it(client, make_user, db):
    user, token = make_user()
    uid = user.id
    _fill_every_table(db, user)
    assert len(_rows_left(db, uid)) == len(USER_ROWS)

    res = client.request("DELETE", "/api/auth/account", json={"password": PASSWORD}, headers=bearer(token))
    assert res.status_code == 200

    assert db.query(User).filter(User.id == uid).first() is None
    assert _rows_left(db, uid) == {}
    assert db.query(AiUsage).filter(AiUsage.user_id.is_(None), AiUsage.feature == "chat").count() == 1
    log = db.query(DeletedAccount).filter(DeletedAccount.former_user_id == uid).one()
    assert log.deleted_by == "the account holder"
    assert client.get("/api/auth/me", headers=bearer(token)).status_code == 401


def test_deleting_my_account_needs_the_right_password(client, make_user, db):
    user, token = make_user()
    res = client.request("DELETE", "/api/auth/account", json={"password": "Not-the-password-9"},
                         headers=bearer(token))
    assert res.status_code == 403
    db.expire_all()
    assert db.query(User).filter(User.id == user.id).first() is not None


def test_an_admin_account_cannot_delete_itself(client, admin, db):
    user, token = admin
    res = client.request("DELETE", "/api/auth/account", json={"password": PASSWORD}, headers=bearer(token))
    assert res.status_code == 400
    db.expire_all()
    assert db.query(User).filter(User.id == user.id).first() is not None


def test_admin_delete_removes_everything_and_logs_who_did_it(client, admin, make_user, db):
    _, admin_token = admin
    user, _ = make_user()
    uid = user.id
    _fill_every_table(db, user)

    res = client.delete(f"/admin/users/{uid}", headers=bearer(admin_token))
    assert res.status_code == 200
    assert db.query(User).filter(User.id == uid).first() is None
    assert _rows_left(db, uid) == {}
    assert db.query(DeletedAccount).filter(DeletedAccount.former_user_id == uid).one().deleted_by == admin[0].email
