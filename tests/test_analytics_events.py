"""/api/analytics/event: anyone can call it, so it stores only the site's own event names, in small amounts, and
never what a student typed or a file's name."""
import json
import re
import uuid
from pathlib import Path

from app import main
from app.models import ActivityLog

from conftest import bearer

FRONTEND_JS = Path(__file__).resolve().parent.parent / "frontend" / "js"


def _post(client, event_type, event_data=None, token=None):
    visitor = uuid.uuid4().hex
    resp = client.post("/api/analytics/event", headers=bearer(token) if token else {},
                       json={"event_type": event_type, "event_data": event_data, "visitor_id": visitor})
    return resp, visitor


def _stored(db, visitor):
    db.expire_all()
    return db.query(ActivityLog).filter(ActivityLog.visitor_id == visitor).all()


def test_every_event_the_pages_send_is_accepted():
    sent = set()
    for path in FRONTEND_JS.glob("*.js"):
        sent |= set(re.findall(r"activityLog\(\s*'([a-z_]+)'", path.read_text(encoding="utf-8")))
    assert sent, "found no activityLog calls"
    assert sent <= main._BROWSER_EVENTS, f"add to _BROWSER_EVENTS: {sorted(sent - main._BROWSER_EVENTS)}"


def test_a_known_event_is_stored_against_the_account(client, db, make_user):
    user, token = make_user()
    resp, visitor = _post(client, "past_paper_view", {"detail": "5054_s23_qp_12.pdf"}, token)
    assert resp.status_code == 204
    [row] = _stored(db, visitor)
    assert row.user_id == user.id and json.loads(row.event_data) == {"detail": "5054_s23_qp_12.pdf"}


def test_an_unknown_event_is_refused(client, db):
    resp, visitor = _post(client, "made_up_event", {"detail": "x"})
    assert resp.status_code == 400
    assert _stored(db, visitor) == []


def test_large_event_data_is_refused(client, db):
    resp, visitor = _post(client, "tab_visit", {"detail": "x" * 5000})
    assert resp.status_code == 400
    assert _stored(db, visitor) == []


def test_chat_text_and_file_names_are_not_kept(client, db, make_user):
    _, token = make_user()
    for event, detail in (("chat_message", "my name is Ali and I live at"), ("script_upload", "Ali Khan physics.jpg"),
                          ("transcript_upload", "Ali Khan results.pdf")):
        resp, visitor = _post(client, event, {"detail": detail}, token)
        assert resp.status_code == 204
        [row] = _stored(db, visitor)
        assert row.event_data is None, event
        assert "Ali" not in (row.event_data or "")


def test_events_are_rate_limited(client):
    codes = [_post(client, "site_visit")[0].status_code for _ in range(121)]
    assert codes[:120] == [204] * 120
    assert codes[120] == 429


def test_text_older_versions_kept_is_cleared_at_startup(client, db, make_user):
    user, _ = make_user()
    rows = {
        "chat_message": ActivityLog(user_id=user.id, event_type="chat_message", event_data='{"detail": "my name is Ali"}'),
        "script_upload": ActivityLog(user_id=user.id, event_type="script_upload", event_data='{"detail": "Ali Khan.jpg"}'),
        "transcript_upload": ActivityLog(user_id=user.id, event_type="transcript_upload",
                                         event_data='{"detail": "Ali Khan results.pdf"}'),
        "past_paper_view": ActivityLog(user_id=user.id, event_type="past_paper_view",
                                       event_data='{"detail": "5054_s23_qp_12.pdf"}'),
    }
    db.add_all(rows.values())
    db.commit()
    ids = {event: row.id for event, row in rows.items()}

    main._run_data_migrations()
    main._run_data_migrations()   # and again: nothing left to clear, nothing breaks

    db.expire_all()
    kept = {event: db.get(ActivityLog, row_id) for event, row_id in ids.items()}
    for event in ("chat_message", "script_upload", "transcript_upload"):
        assert kept[event] is not None, f"{event}: the row (and so the count) stays"
        assert kept[event].event_data is None, f"{event}: its text goes"
    assert json.loads(kept["past_paper_view"].event_data) == {"detail": "5054_s23_qp_12.pdf"}
