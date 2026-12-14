"""Sign-up, sign-in and password reset: every token comes only after an emailed code."""
import time
from datetime import datetime, timedelta, timezone

import pytest
from jose import jwt

from app import main
from app.models import User
from app.services import auth_service
from conftest import PASSWORD, bearer, unique_email


def _register(client, email, password=PASSWORD):
    return client.post("/api/auth/register", json={"name": "Nadia Rahman", "email": email, "password": password})


def test_register_needs_the_emailed_code_before_an_account_exists(client, db, outbox):
    email = unique_email()
    res = _register(client, email)
    assert res.status_code == 200
    assert res.json() == {"otp_required": True, "email": email}
    assert "token" not in res.json()
    assert db.query(User).filter(User.email == email).first() is None  # nothing created yet

    res = client.post("/api/auth/register/verify", json={"email": email, "code": outbox["register"][email]})
    assert res.status_code == 201
    assert res.json()["token"]
    user = db.query(User).filter(User.email == email).first()
    assert user is not None and user.email_verified


def test_register_stores_the_email_lower_case(client, db, outbox):
    email = unique_email()
    _register(client, email.upper())
    res = client.post("/api/auth/register/verify", json={"email": email.upper(), "code": outbox["register"][email]})
    assert res.status_code == 201
    assert res.json()["email"] == email


def test_register_refuses_a_wrong_code(client, db, outbox):
    email = unique_email()
    _register(client, email)
    wrong = "000000" if outbox["register"][email] != "000000" else "111111"
    res = client.post("/api/auth/register/verify", json={"email": email, "code": wrong})
    assert res.status_code == 400
    assert db.query(User).filter(User.email == email).first() is None


def test_register_code_stops_working_after_five_wrong_tries(client, db, outbox):
    email = unique_email()
    _register(client, email)
    code = outbox["register"][email]
    wrong = "000000" if code != "000000" else "111111"
    for attempt in range(1, main.OTP_MAX_ATTEMPTS + 1):
        res = client.post("/api/auth/register/verify", json={"email": email, "code": wrong})
        assert res.status_code == 400
        if attempt < main.OTP_MAX_ATTEMPTS:
            assert res.json()["detail"] == "Incorrect code. Please try again."
    assert "Too many incorrect attempts" in res.json()["detail"]
    # Even the right code is no good now: the pending sign-up was dropped.
    res = client.post("/api/auth/register/verify", json={"email": email, "code": code})
    assert res.status_code == 400
    assert db.query(User).filter(User.email == email).first() is None


def test_register_refuses_an_address_that_already_has_an_account(client, make_user, outbox):
    user, _ = make_user()
    assert _register(client, user.email).status_code == 409
    assert user.email not in outbox["register"]


def test_register_refuses_a_common_password(client, outbox):
    res = _register(client, unique_email(), password="password123")
    assert res.status_code == 422


def test_login_needs_the_emailed_code(client, make_user, outbox):
    user, _ = make_user()
    res = client.post("/api/auth/login", json={"email": user.email, "password": PASSWORD})
    assert res.status_code == 200
    assert res.json() == {"otp_required": True, "email": user.email}

    res = client.post("/api/auth/login/verify", json={"email": user.email, "code": outbox["login"][user.email]})
    assert res.status_code == 200
    token = res.json()["token"]
    me = client.get("/api/auth/me", headers=bearer(token))
    assert me.status_code == 200 and me.json()["email"] == user.email


def test_login_with_a_wrong_password_sends_no_code(client, make_user, outbox):
    user, _ = make_user()
    res = client.post("/api/auth/login", json={"email": user.email, "password": "Not-the-password-9"})
    assert res.status_code == 401
    assert user.email not in outbox["login"]


def test_login_gives_the_same_answer_for_an_unknown_address(client, make_user):
    user, _ = make_user()
    wrong_password = client.post("/api/auth/login", json={"email": user.email, "password": "Not-the-password-9"})
    no_account = client.post("/api/auth/login", json={"email": unique_email(), "password": "Not-the-password-9"})
    assert wrong_password.status_code == no_account.status_code == 401
    assert wrong_password.json() == no_account.json()


def test_login_code_stops_working_after_five_wrong_tries(client, make_user, outbox):
    user, _ = make_user()
    client.post("/api/auth/login", json={"email": user.email, "password": PASSWORD})
    code = outbox["login"][user.email]
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(main.OTP_MAX_ATTEMPTS):
        res = client.post("/api/auth/login/verify", json={"email": user.email, "code": wrong})
        assert res.status_code == 400
    res = client.post("/api/auth/login/verify", json={"email": user.email, "code": code})
    assert res.status_code == 400


def test_banned_account_cannot_sign_in(client, make_user, outbox):
    user, _ = make_user(is_banned=True)
    res = client.post("/api/auth/login", json={"email": user.email, "password": PASSWORD})
    assert res.status_code == 403
    assert user.email not in outbox["login"]


def test_forgot_password_does_not_reveal_whether_an_account_exists(client, make_user, outbox):
    user, _ = make_user()
    known = client.post("/api/auth/forgot-password", json={"email": user.email})
    unknown = client.post("/api/auth/forgot-password", json={"email": unique_email()})
    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json()
    assert list(outbox["reset"]) == [user.email]  # only a real account is emailed


@pytest.mark.xfail(strict=True, reason=(
    "Bug report: when the email server can't be reached, forgot-password answers 503 for a registered "
    "address but 200 for an unknown one, so an outage reveals which addresses have accounts (main.py, "
    "forgot_password)."))
def test_forgot_password_stays_silent_when_email_delivery_fails(client, make_user, monkeypatch):
    def unreachable(email, code):
        raise main.EmailDeliveryError("network down")
    monkeypatch.setattr(main, "send_otp_email", unreachable)
    user, _ = make_user()
    known = client.post("/api/auth/forgot-password", json={"email": user.email})
    unknown = client.post("/api/auth/forgot-password", json={"email": unique_email()})
    assert known.status_code == unknown.status_code


def test_logout_revokes_the_token(client, make_user):
    _, token = make_user()
    assert client.get("/api/auth/me", headers=bearer(token)).status_code == 200
    assert client.post("/api/auth/logout", headers=bearer(token)).status_code == 200
    assert client.get("/api/auth/me", headers=bearer(token)).status_code == 401


def _token_issued_at(user_id: int, issued: datetime) -> str:
    return jwt.encode({"sub": str(user_id), "iat": issued, "exp": issued + timedelta(days=30)},
                      auth_service.SECRET_KEY, algorithm=auth_service.ALGORITHM)


def test_password_reset_signs_out_every_other_session(client, make_user, outbox):
    user, _ = make_user()
    earlier = _token_issued_at(user.id, datetime.now(timezone.utc) - timedelta(minutes=5))
    assert client.get("/api/auth/me", headers=bearer(earlier)).status_code == 200

    client.post("/api/auth/forgot-password", json={"email": user.email})
    res = client.post("/api/auth/reset-password", json={
        "email": user.email, "code": outbox["reset"][user.email], "new_password": "Brand-new-path-77"})
    assert res.status_code == 200

    assert client.get("/api/auth/me", headers=bearer(earlier)).status_code == 401
    # The new password works (and still needs its code).
    assert client.post("/api/auth/login", json={"email": user.email, "password": "Brand-new-path-77"}).status_code == 200
    assert client.post("/api/auth/login", json={"email": user.email, "password": PASSWORD}).status_code == 401


@pytest.mark.xfail(strict=True, reason=(
    "Bug report: end_all_sessions stores whole seconds and _session_ended compares with '<', so a token issued "
    "earlier in the same second as a password reset keeps working (auth_service.py)."))
def test_password_reset_also_ends_a_token_from_the_same_second(client, make_user, db, monkeypatch):
    user, _ = make_user()  # `user` belongs to the `db` session
    second = int(time.time()) - 60
    token = _token_issued_at(user.id, datetime.fromtimestamp(second, tz=timezone.utc))
    with monkeypatch.context() as clock:
        clock.setattr(auth_service.time, "time", lambda: second + 0.9)  # the reset, 0.9 s after the sign-in
        auth_service.end_all_sessions(user)
    db.commit()
    assert client.get("/api/auth/me", headers=bearer(token)).status_code == 401


def test_reset_code_stops_working_after_five_wrong_tries(client, make_user, outbox):
    user, _ = make_user()
    client.post("/api/auth/forgot-password", json={"email": user.email})
    code = outbox["reset"][user.email]
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(main.OTP_MAX_ATTEMPTS):
        res = client.post("/api/auth/reset-password",
                          json={"email": user.email, "code": wrong, "new_password": "Brand-new-path-77"})
        assert res.status_code == 400
    res = client.post("/api/auth/reset-password",
                      json={"email": user.email, "code": code, "new_password": "Brand-new-path-77"})
    assert res.status_code == 400
