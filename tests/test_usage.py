"""The AI allowance kept in the database, the Usage card's records (ai_usage, daily_activity), its report and
prices. No AI is called: the Claude and Groq clients are replaced by fakes that report token counts."""
import json
import threading
from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

import anthropic
import pytest
from sqlalchemy import inspect

from app import ai_prices, main
from app.core.database import engine
from app.models import AiAllowance, AiUsage, DailyActivity, MockQuestion
from app.services import ai_quota_service, chat_service, llama_service, usage_service
from conftest import bearer

SECRET = "my-private-answer-7731"   # typed by the student; must never reach the usage tables


def _now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


class _FakeClaude:
    """Stands in for anthropic.Anthropic: replies, or raises, and reports usage like the Messages API."""
    fail = None
    usage = SimpleNamespace(input_tokens=1200, output_tokens=300, cache_read_input_tokens=0,
                            cache_creation_input_tokens=0)

    def __init__(self, *a, **k):
        self.messages = self

    def create(self, **kwargs):
        if _FakeClaude.fail:
            raise _FakeClaude.fail
        return SimpleNamespace(content=[SimpleNamespace(text="Try resolving the forces first.")],
                               usage=_FakeClaude.usage)


@pytest.fixture
def fake_claude(monkeypatch):
    _FakeClaude.fail = None
    monkeypatch.setattr(chat_service, "ANTHROPIC_API_KEY", "test-key")
    monkeypatch.setattr(anthropic, "Anthropic", _FakeClaude)
    return _FakeClaude


def _chat(client, token, message=SECRET):
    return client.post("/api/chat", json={"message": message, "history": []}, headers=bearer(token))


def _usage_rows(db):
    db.expire_all()
    return db.query(AiUsage).order_by(AiUsage.id).all()


# ── The allowance ────────────────────────────────────────────────────────────

def test_the_allowance_survives_a_restart(client, make_user, fake_claude):
    user, token = make_user()
    assert _chat(client, token).headers["X-AI-Remaining"] == str(ai_quota_service.AI_DAILY_LIMIT - 1)
    ai_quota_service._windows.clear()          # what a deploy did to the old in-memory counts
    assert _chat(client, token).headers["X-AI-Remaining"] == str(ai_quota_service.AI_DAILY_LIMIT - 2)
    assert ai_quota_service.uses_now(user.id, "chat") == 2


def _one_use_left(db, user_id, feature="chat"):
    db.add(AiAllowance(user_id=user_id, feature=feature, window_start=_now().replace(tzinfo=timezone.utc).timestamp(),
                       uses=ai_quota_service.AI_DAILY_LIMIT - 1))
    db.commit()


def test_two_simultaneous_requests_cannot_both_take_the_last_use(make_user, db):
    """The check itself, run from two threads released at the same moment, twenty times over."""
    for _ in range(20):
        user, _token = make_user()
        uid = user.id                             # read here: the test's session isn't shared with the threads
        _one_use_left(db, uid)
        start, results = threading.Barrier(2), []

        def take():
            start.wait()
            results.append(ai_quota_service._consume(uid, "chat", _now().timestamp())[0])

        threads = [threading.Thread(target=take) for _ in range(2)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        assert sorted(results) == [False, True]
        assert ai_quota_service.uses_now(uid, "chat") == ai_quota_service.AI_DAILY_LIMIT


def test_two_simultaneous_chat_requests_with_one_use_left_get_one_answer(client, make_user, db, fake_claude):
    """The same through the app: one request answers, the other gets 429."""
    user, token = make_user()
    _one_use_left(db, user.id)
    start, codes = threading.Barrier(2), []

    def ask():
        start.wait()
        codes.append(_chat(client, token).status_code)

    threads = [threading.Thread(target=ask) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(codes) == [200, 429]


def test_the_allowance_still_works_if_the_database_cannot_be_used(client, make_user, fake_claude, monkeypatch):
    def broken(*a, **k):
        raise RuntimeError("database unavailable")
    monkeypatch.setattr(ai_quota_service, "_db_consume", broken)
    user, token = make_user()
    res = _chat(client, token)
    assert res.status_code == 200
    assert res.headers["X-AI-Remaining"] == str(ai_quota_service.AI_DAILY_LIMIT - 1)   # counted in memory


def test_a_new_window_starts_once_the_old_one_is_over(make_user, db):
    user, _token = make_user()
    db.add(AiAllowance(user_id=user.id, feature="chat", window_start=_now().timestamp() - 25 * 3600,
                       uses=ai_quota_service.AI_DAILY_LIMIT))
    db.commit()
    allowed, remaining, _reset, _start = ai_quota_service._consume(user.id, "chat", _now().timestamp())
    assert allowed and remaining == ai_quota_service.AI_DAILY_LIMIT - 1


# ── Recording AI calls ───────────────────────────────────────────────────────

def test_a_claude_call_is_recorded_with_its_tokens_and_nothing_the_student_typed(client, make_user, db, fake_claude):
    user, token = make_user()
    assert _chat(client, token).status_code == 200
    [row] = _usage_rows(db)
    assert (row.user_id, row.feature, row.provider, row.model, row.ok) == (
        user.id, "chat", "anthropic", "claude-haiku-4-5-20251001", True)
    assert (row.input_tokens, row.output_tokens, row.cache_read_tokens, row.cache_write_tokens) == (1200, 300, 0, 0)
    with engine.connect() as conn:
        for table in ("ai_usage", "daily_activity", "ai_allowance"):
            for values in conn.exec_driver_sql(f"SELECT * FROM {table}"):
                assert not any(SECRET in str(v) for v in values), table


def test_the_usage_tables_have_no_column_that_could_hold_content():
    columns = {t: {c["name"] for c in inspect(engine).get_columns(t)} for t in ("ai_usage", "daily_activity")}
    assert columns["ai_usage"] == {"id", "created_at", "user_id", "feature", "provider", "model", "ok",
                                   "input_tokens", "cache_read_tokens", "cache_write_tokens", "output_tokens"}
    assert columns["daily_activity"] == {"id", "user_id", "day", "tool", "uses", "answers"}


def test_a_failed_call_has_unknown_tokens_not_zero(client, make_user, db, fake_claude):
    user, token = make_user()
    fake_claude.fail = anthropic.APITimeoutError(request=None)
    res = _chat(client, token)
    assert res.status_code == 200                 # the chat's own "couldn't answer" reply
    [row] = _usage_rows(db)
    assert row.ok is False
    assert (row.input_tokens, row.output_tokens) == (None, None)
    assert ai_quota_service.uses_now(user.id, "chat") == 0      # and the use was given back


def test_a_reply_without_usage_is_recorded_as_unknown(client, make_user, db, fake_claude, monkeypatch):
    _user, token = make_user()
    monkeypatch.setattr(_FakeClaude, "usage", None)
    _chat(client, token)
    [row] = _usage_rows(db)
    assert row.ok is True and row.input_tokens is None and row.output_tokens is None


class _FakeGroq:
    def __init__(self, replies):
        self.replies = list(replies)
        self.chat = SimpleNamespace(completions=self)

    def create(self, **kwargs):
        usage = SimpleNamespace(prompt_tokens=500, completion_tokens=80,
                                prompt_tokens_details=SimpleNamespace(cached_tokens=200))
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=self.replies.pop(0)))],
                               usage=usage)


def test_each_groq_attempt_is_recorded_with_cached_tokens_split_out(client, make_user, db, monkeypatch):
    user, token = make_user()
    good = json.dumps({"verdict": "Correct", "feedback": "Yes."})
    monkeypatch.setattr(llama_service, "_get_client", lambda: _FakeGroq(["not json", good]))
    res = client.post("/api/notes/check-answer", headers=bearer(token), json={
        "question_text": "Define speed.", "correct_answer": "Distance per unit time.", "explanation": "",
        "student_answer": SECRET})
    assert res.status_code == 200
    rows = _usage_rows(db)
    assert len(rows) == 2                         # the retry cost as much as the first try
    for row in rows:
        assert (row.feature, row.provider, row.model, row.user_id) == (
            "notes_answer_check", "groq", llama_service.MODEL, user.id)
        assert (row.input_tokens, row.cache_read_tokens, row.output_tokens) == (300, 200, 80)
    db.expire_all()
    [day] = db.query(DailyActivity).filter(DailyActivity.user_id == user.id).all()
    assert (day.tool, day.answers) == ("notes", 1)


def test_if_recording_fails_the_tool_still_answers(client, make_user, db, fake_claude, monkeypatch):
    def broken(*a, **k):
        raise RuntimeError("database unavailable")
    monkeypatch.setattr(usage_service, "_write", broken)
    _user, token = make_user()
    res = _chat(client, token)
    assert res.status_code == 200
    assert res.json()["reply"] == "Try resolving the forces first."
    assert _usage_rows(db) == []


# ── Tool activity ────────────────────────────────────────────────────────────

def test_past_papers_counts_as_activity_when_signed_in_only(client, make_user, db, monkeypatch):
    async def available(_client, _name):
        return True
    monkeypatch.setattr(main, "_past_paper_available", available)
    user, token = make_user()
    url = "/api/past-papers/check?files=5054_s23_qp_12.pdf"
    assert client.get(url, headers=bearer(token)).status_code == 200
    assert client.get(url).status_code == 200      # signed out: works, and isn't recorded
    db.expire_all()
    rows = db.query(DailyActivity).all()
    assert [(r.user_id, r.tool, r.uses) for r in rows] == [(user.id, "past_papers", 1)]


def test_topical_practice_counts_each_answer_once(client, make_user, db):
    _user, token = make_user()
    questions = db.query(MockQuestion).filter(MockQuestion.subject_code == "5054", MockQuestion.question_type == "MCQ",
                                              MockQuestion.owner_user_id.is_(None)).limit(3).all()
    answers = {}
    saved = None
    for q in questions:                           # saved after every answer, resending the answers so far
        answers[str(q.id)] = q.correct_answer
        res = client.post("/api/mocktests/submit", headers=bearer(token),
                          json={"subject_code": "5054", "answers": answers, "replaces_result_id": saved})
        saved = res.json()["saved_result_id"]
    db.expire_all()
    [day] = db.query(DailyActivity).all()
    assert (day.tool, day.uses, day.answers) == ("test_yourself", 3, 3)


# ── Prices ───────────────────────────────────────────────────────────────────

def test_each_call_is_costed_at_the_price_in_force_when_it_was_made(monkeypatch):
    monkeypatch.setitem(ai_prices.PRICES, "test-model", [
        (date(2027, 3, 1), {"input": 2.0, "cache_write": 2.0, "cache_read": 0.2, "output": 10.0}),
        (date(2027, 1, 1), {"input": 1.0, "cache_write": 1.0, "cache_read": 0.1, "output": 5.0}),
    ])
    million = 1_000_000
    assert ai_prices.call_cost("test-model", datetime(2026, 12, 31), million, 0, 0, 0) is None   # before any price
    assert ai_prices.call_cost("test-model", datetime(2027, 2, 28, 23), million, 0, 0, million) == 6.0
    assert ai_prices.call_cost("test-model", datetime(2027, 3, 1), million, million, 0, million) == 12.2
    assert ai_prices.call_cost("test-model", datetime(2027, 3, 1), None, 0, 0, None) is None      # unknown tokens


def test_every_model_arrow_calls_has_a_price():
    import re
    from pathlib import Path
    services = Path(main.__file__).parent / "services"
    called = set(re.findall(r'model="([^"]+)"', "".join(p.read_text(encoding="utf-8") for p in services.glob("*.py"))))
    called.add(llama_service.MODEL)
    assert called <= set(ai_prices.PRICES), called - set(ai_prices.PRICES)


# ── The Usage card ───────────────────────────────────────────────────────────

def _call(db, user_id, *, feature="chat", ok=True, tokens=(1_000_000, 0), model="claude-haiku-4-5-20251001",
          when=None):
    db.add(AiUsage(user_id=user_id, created_at=when or _now() - timedelta(hours=1), feature=feature,
                   provider="anthropic", model=model, ok=ok, input_tokens=tokens[0], cache_read_tokens=0,
                   cache_write_tokens=0, output_tokens=tokens[1]))


def test_the_usage_card_is_for_the_admin_only(client, make_user, admin):
    _user, token = make_user()
    assert client.get("/admin/usage").status_code == 401
    assert client.get("/admin/usage", headers=bearer(token)).status_code == 403
    assert client.get("/admin/usage", headers=bearer(admin[1])).status_code == 200


def test_the_card_leaves_out_excluded_accounts_except_in_the_all_accounts_line(client, make_user, admin, db,
                                                                              monkeypatch):
    student, _ = make_user()
    tester, _ = make_user()
    monkeypatch.setenv("USAGE_EXCLUDED_EMAILS", f" {tester.email.upper()} ")
    _call(db, student.id)                                   # $1.00 of Haiku input
    _call(db, student.id, ok=False, tokens=(None, None))    # failed, tokens unknown
    _call(db, tester.id)
    _call(db, admin[0].id)
    _call(db, None, feature="admin_import")
    db.commit()
    report = client.get("/admin/usage", headers=bearer(admin[1])).json()
    week = report["periods"]["7"]
    assert (week["calls"], week["failed"], week["unknown_tokens"], week["cost"]) == (2, 1, 1, 1.0)
    assert [(f["name"], f["calls"], f["failed"]) for f in week["by_feature"]] == [("chat", 2, 1)]
    everyone = report["all_accounts"]["last_30_days"]
    assert (everyone["calls"], everyone["cost"]) == (5, 4.0)
    assert report["excluded_accounts"] >= 2
    assert SECRET not in json.dumps(report) and student.email not in json.dumps(report)


def test_the_five_numbers(client, make_user, admin, db):
    today = _now().date()
    joined = _now() - timedelta(days=10)
    # Three accounts that joined 10 days ago: one had an answer marked and came back, one only came back,
    # one never came back. A fourth, older account was only active this week, on Past Papers.
    marked, returned, idle = (make_user(created_at=joined)[0] for _ in range(3))
    regular, _ = make_user(created_at=_now() - timedelta(days=90))
    day0 = joined.date()
    db.add_all([
        DailyActivity(user_id=marked.id, day=day0, tool="scripted", uses=1, answers=1),
        DailyActivity(user_id=marked.id, day=day0 + timedelta(days=3), tool="test_yourself", uses=2, answers=12),
        DailyActivity(user_id=returned.id, day=day0, tool="past_papers", uses=1, answers=0),
        DailyActivity(user_id=returned.id, day=day0 + timedelta(days=2), tool="past_papers", uses=1, answers=0),
        DailyActivity(user_id=idle.id, day=day0, tool="chat", uses=1, answers=0),
        DailyActivity(user_id=regular.id, day=today, tool="past_papers", uses=4, answers=0),
        DailyActivity(user_id=marked.id, day=today - timedelta(days=1), tool="scripted", uses=1, answers=1),
        DailyActivity(user_id=admin[0].id, day=today, tool="scripted", uses=9, answers=9),   # excluded
    ])
    _call(db, marked.id)        # $1.00
    _call(db, regular.id)       # $1.00
    db.commit()
    head = client.get("/admin/usage", headers=bearer(admin[1])).json()["headline"]
    assert head["weekly_active_users"] == 2                   # Past Papers alone counts
    assert head["activated"] == {"count": 1, "of": 3}
    assert head["week1_return"] == {"count": 2, "of": 3}
    assert head["answers_marked"] == {"total": 1, "scripted": 1, "test_yourself": 0, "notes": 0}
    assert head["ai_cost_per_active_user"]["cost"] == 1.0


def test_old_records_are_deleted_and_recent_ones_kept(make_user, db):
    user, _ = make_user()
    old = _now() - timedelta(days=400)
    _call(db, user.id, when=old)
    _call(db, user.id)
    db.add_all([DailyActivity(user_id=user.id, day=old.date(), tool="chat", uses=1, answers=0),
                DailyActivity(user_id=user.id, day=_now().date(), tool="chat", uses=1, answers=0)])
    db.commit()
    gone = usage_service.purge_old()
    assert (gone["usage"], gone["activity"]) == (1, 1)
    db.expire_all()
    assert db.query(AiUsage).count() == 1 and db.query(DailyActivity).count() == 1


def test_page_and_tool_events_older_than_12_months_are_deleted(make_user, db):
    from app.models import ActivityLog
    user, _ = make_user()
    old = datetime.now(timezone.utc) - timedelta(days=366)
    recent = datetime.now(timezone.utc) - timedelta(days=300)
    db.add_all([ActivityLog(user_id=user.id, event_type="site_visit", created_at=old),
                ActivityLog(user_id=None, event_type="site_visit", visitor_id="v-old", created_at=old),
                ActivityLog(user_id=user.id, event_type="tab_visit", created_at=recent),
                ActivityLog(user_id=user.id, event_type="tab_visit")])          # now, from the server's clock
    db.commit()
    gone = usage_service.purge_old()
    assert gone["events"] == 2
    db.expire_all()
    left = db.query(ActivityLog).filter((ActivityLog.user_id == user.id) | (ActivityLog.visitor_id == "v-old")).all()
    assert sorted(e.event_type for e in left) == ["tab_visit", "tab_visit"]


def test_the_cleanup_runs_daily(monkeypatch):
    import asyncio
    runs, sleeps = [], []

    async def fake_sleep(seconds):
        sleeps.append(seconds)
        if len(sleeps) == 2:
            raise asyncio.CancelledError
    monkeypatch.setattr(usage_service, "purge_old", lambda: runs.append(1) or {"usage": 0, "activity": 0, "events": 0})
    monkeypatch.setattr(main.asyncio, "sleep", fake_sleep)
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(main._usage_cleanup_loop())
    assert runs == [1, 1] and sleeps == [24 * 60 * 60] * 2
