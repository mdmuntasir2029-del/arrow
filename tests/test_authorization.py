"""Who may call what: signed-in pages, the admin API, banned and suspended accounts."""
import pytest

from conftest import ADMIN_EMAIL, bearer


SIGNED_IN_ONLY = [
    ("GET", "/api/auth/me"),
    ("POST", "/api/auth/logout"),
    ("GET", "/api/profile/academic"),
    ("GET", "/api/overview"),
    ("GET", "/api/notes/quiz-history"),
    ("GET", "/api/mocktests/subjects"),
    ("GET", "/api/mocktests/performance"),
]


@pytest.mark.parametrize("method,path", SIGNED_IN_ONLY)
def test_signed_in_endpoints_refuse_a_request_without_a_token(client, method, path):
    assert client.request(method, path).status_code == 401


def test_a_forged_token_is_refused(client, make_user):
    _, token = make_user()
    header, payload, signature = token.split(".")
    forged = f"{header}.{payload}.{signature[::-1]}"
    assert client.get("/api/auth/me", headers=bearer(forged)).status_code == 401


ADMIN_ONLY = ["/admin/users", "/admin/feedback", "/admin/analytics", "/admin/deleted-accounts"]


@pytest.mark.parametrize("path", ADMIN_ONLY)
def test_admin_endpoints_refuse_a_student(client, make_user, path):
    _, token = make_user()
    assert client.get(path, headers=bearer(token)).status_code == 403


@pytest.mark.parametrize("path", ADMIN_ONLY)
def test_admin_endpoints_refuse_a_request_without_a_token(client, path):
    assert client.get(path).status_code == 401


def test_admin_address_without_a_proved_email_is_not_an_admin(client, db, make_user):
    from app.models import User
    existing = db.query(User).filter(User.email == ADMIN_EMAIL).first()
    if existing:
        db.delete(existing)
        db.commit()
    user, token = make_user(ADMIN_EMAIL, verified=False)
    try:
        assert client.get("/admin/users", headers=bearer(token)).status_code == 403
        assert client.get("/api/auth/me", headers=bearer(token)).json()["is_admin"] is False
    finally:
        db.delete(user)
        db.commit()


def test_verified_admin_can_open_the_admin_api(client, admin):
    _, token = admin
    assert client.get("/admin/users", headers=bearer(token)).status_code == 200
    assert client.get("/api/auth/me", headers=bearer(token)).json()["is_admin"] is True


def test_admin_cannot_ban_an_admin_account(client, admin):
    user, token = admin
    assert client.post(f"/admin/users/{user.id}/ban", headers=bearer(token)).status_code == 400


@pytest.mark.parametrize("flag", ["is_banned", "is_suspended"])
def test_banned_or_suspended_accounts_lose_their_existing_sessions(client, make_user, flag):
    _, token = make_user(**{flag: True})
    assert client.get("/api/auth/me", headers=bearer(token)).status_code == 403
