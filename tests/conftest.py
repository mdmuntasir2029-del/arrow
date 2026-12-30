"""
Shared setup for Arrow's backend tests.

Everything here runs before `app.main` is imported, because the app reads its settings at import time:
- DATABASE_URL points at a throwaway SQLite file in a temp folder (never the developer's arrow.db). The app's
  startup seeds it, exactly as on a fresh local run.
- Every AI and email key is blank, so no client is ever built, and email codes go to stdout. The tests also
  capture the codes by replacing the send functions (see `outbox`).
- Real network access is refused: an httpx transport or SMTP connection raises instead of leaving the machine.
"""
import os
import shutil
import smtplib
import tempfile
import uuid
from pathlib import Path

import pytest

_TMP_DIR = Path(tempfile.mkdtemp(prefix="arrow-tests-"))

# ARROW_TEST_DATABASE_URL runs the suite on another database, such as a throwaway local Postgres (it must be empty
# and disposable: the app seeds it and the tests write to it).
os.environ["DATABASE_URL"] = (os.environ.get("ARROW_TEST_DATABASE_URL")
                              or f"sqlite:///{(_TMP_DIR / 'test.db').as_posix()}")
os.environ["SECRET_KEY"] = "test-only-secret-key-not-used-anywhere-else"
for _key in ("ANTHROPIC_API_KEY", "GROQ_API_KEY", "BREVO_API_KEY", "SENDGRID_API_KEY", "SMTP_USER", "SMTP_PASS"):
    os.environ[_key] = ""  # blank, not missing, so a stray load_dotenv() can't fill them in either
for _key in ("VERDICT_TOOLS", "SEARCH_INDEX", "SITE_URL", "ENABLE_API_DOCS", "REMINDER_EMAILS"):
    os.environ.pop(_key, None)

import httpx  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import main  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.models import AiAllowance, AiUsage, DailyActivity, User  # noqa: E402
from app.services import ai_quota_service  # noqa: E402
from app.services.auth_service import create_token, hash_password  # noqa: E402

# Hosts the app tells apart (see _verdict_tools_on and _search_indexable in main.py). TestClient's own host,
# "testserver", counts as a local run.
LIVE = {"host": "myarrow.study"}
STAGING = {"host": "arrow-staging.up.railway.app"}

PASSWORD = "Quiet-river-42"
ADMIN_EMAIL = sorted(main.ADMIN_EMAILS)[0]


def _refuse_network(*args, **kwargs):
    raise RuntimeError("Tests must not reach the network: mock the call instead.")


@pytest.fixture(scope="session", autouse=True)
def _no_network():
    patch = pytest.MonkeyPatch()
    patch.setattr(httpx.HTTPTransport, "handle_request", _refuse_network)
    patch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", _refuse_network)
    patch.setattr(smtplib.SMTP, "connect", _refuse_network)
    yield
    patch.undo()


@pytest.fixture(scope="session")
def client(_no_network):
    """One app for the whole run: startup (migrations and the seed) runs once."""
    with TestClient(main.app) as test_client:
        yield test_client
    shutil.rmtree(_TMP_DIR, ignore_errors=True)


@pytest.fixture(autouse=True)
def _fresh_state(monkeypatch):
    """In-memory state that would otherwise leak between tests: rate limits, pending codes, AI allowances."""
    main.limiter.reset()
    for store in (main._otp_store, main._login_otp_store, main._register_otp_store):
        store.clear()
    ai_quota_service._windows.clear()
    with SessionLocal() as session:   # the allowance and the Usage card's records live in the database now
        for model in (AiAllowance, AiUsage, DailyActivity):
            session.query(model).delete()
        session.commit()
    for key in ("VERDICT_TOOLS", "SEARCH_INDEX", "REMINDER_EMAILS"):
        monkeypatch.delenv(key, raising=False)
    yield


@pytest.fixture
def db():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


def unique_email(prefix: str = "student") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}@example.com"


@pytest.fixture
def make_user(client, db):
    """Creates an account straight in the database and returns (user, token).

    Ids are never reused: SQLite would hand a deleted account's id to the next one, and a token for the same id
    in the same second is byte-for-byte the token a deletion test just revoked."""
    def _make(email: str = None, *, verified: bool = True, **fields):
        from sqlalchemy import func
        from app.models import DeletedAccount
        next_id = 1 + max(db.query(func.max(User.id)).scalar() or 0,
                          db.query(func.max(DeletedAccount.former_user_id)).scalar() or 0)
        user = User(id=next_id, name=fields.pop("name", "Test Student"), email=(email or unique_email()).lower(),
                    password_hash=hash_password(fields.pop("password", PASSWORD)), email_verified=verified, **fields)
        db.add(user)
        db.commit()
        if db.get_bind().dialect.name == "postgresql":   # an explicit id doesn't move Postgres's sequence on
            from sqlalchemy import text
            db.execute(text("SELECT setval(pg_get_serial_sequence('users', 'id'), (SELECT MAX(id) FROM users))"))
            db.commit()
        db.refresh(user)
        return user, create_token(user.id)
    return _make


@pytest.fixture
def admin(make_user, db):
    """The admin account (an ADMIN_EMAILS address, proved by a code). Removed afterwards so other tests can
    create it again, unverified."""
    existing = db.query(User).filter(User.email == ADMIN_EMAIL).first()
    if existing:
        db.delete(existing)
        db.commit()
    user, token = make_user(ADMIN_EMAIL, verified=True, name="Admin")
    yield user, token
    db.delete(user)
    db.commit()


def bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def outbox(monkeypatch):
    """Captures every emailed code instead of sending it: {"register"|"login"|"reset": {email: code}}."""
    sent = {"register": {}, "login": {}, "reset": {}}

    def recorder(kind):
        def send(email, code):
            sent[kind][email] = code
        return send

    monkeypatch.setattr(main, "send_register_otp_email", recorder("register"))
    monkeypatch.setattr(main, "send_login_otp_email", recorder("login"))
    monkeypatch.setattr(main, "send_otp_email", recorder("reset"))
    return sent
