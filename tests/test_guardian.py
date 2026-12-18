"""The read-only parent or teacher view: invite codes, links, and what a guardian can and can't read."""
from datetime import date, datetime, timedelta, timezone

from app.models import GuardianInvite, PaperScore, StudentSubject, Task
from conftest import PASSWORD, unique_email


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


def _pair(make_user):
    student, s_tok = make_user(name="Sami Student")
    guardian, g_tok = make_user(name="Rina Parent", role="guardian")
    return student, s_tok, guardian, g_tok


def _link(client, s_tok, g_tok):
    code = client.post("/api/guardian/invite", headers=_auth(s_tok)).json()["code"]
    res = client.post("/api/guardian/link", json={"code": code.lower()[:4] + "-" + code[4:]}, headers=_auth(g_tok))
    assert res.status_code == 200, res.text
    return res.json()


def test_sign_up_as_a_parent_or_teacher(client, db, outbox):
    email = unique_email()
    res = client.post("/api/auth/register", json={"name": "Rina Parent", "email": email, "password": PASSWORD,
                                                  "role": "guardian"})
    assert res.status_code == 200
    res = client.post("/api/auth/register/verify", json={"email": email, "code": outbox["register"][email]})
    assert res.json()["role"] == "guardian"
    me = client.get("/api/auth/me", headers=_auth(res.json()["token"])).json()
    assert me["role"] == "guardian"
    bad = client.post("/api/auth/register", json={"name": "X Y", "email": unique_email(), "password": PASSWORD,
                                                  "role": "admin"})
    assert bad.status_code == 422


def test_a_code_links_once_and_the_guardian_sees_scores_but_not_notes(client, db, make_user):
    student, s_tok, guardian, g_tok = _pair(make_user)
    db.add(StudentSubject(user_id=student.id, code="5054", name="Physics", level="O", current_grade="B"))
    db.add(Task(user_id=student.id, title="Moments worksheet", kind="homework", subject_code="5054",
                due_date=date.today() - timedelta(days=1), notes="private: ask Ms Khan"))
    db.add(PaperScore(user_id=student.id, subject_code="5054", paper_file="5054_s23_qp_12.pdf", session="s23",
                      component="12", marks=29, total=40, sat_on=date.today()))
    db.commit()

    linked = _link(client, s_tok, g_tok)
    assert linked["name"] == "Sami Student"
    students = client.get("/api/guardian/students", headers=_auth(g_tok)).json()
    assert [s["student_id"] for s in students] == [student.id]

    view = client.get(f"/api/guardian/students/{student.id}/progress", headers=_auth(g_tok))
    assert view.status_code == 200
    body = view.json()
    assert body["subjects"][0]["current_grade"] == "B"
    assert body["overdue"][0]["title"] == "Moments worksheet"
    assert body["recent"][0]["percent"] == 72.5
    assert "private" not in view.text          # task notes never reach a guardian

    # The code is spent.
    other, o_tok = make_user(role="guardian")
    code = db.query(GuardianInvite).filter(GuardianInvite.student_id == student.id).first().code
    assert client.post("/api/guardian/link", json={"code": code}, headers=_auth(o_tok)).status_code == 400


def test_no_link_or_a_removed_link_is_a_404(client, db, make_user):
    student, s_tok, guardian, g_tok = _pair(make_user)
    url = f"/api/guardian/students/{student.id}/progress"
    assert client.get(url, headers=_auth(g_tok)).status_code == 404
    assert client.get("/api/guardian/students/999999/progress", headers=_auth(g_tok)).status_code == 404

    _link(client, s_tok, g_tok)
    sharing = client.get("/api/guardian/sharing", headers=_auth(s_tok)).json()
    assert [g["name"] for g in sharing["guardians"]] == ["Rina Parent"]
    link_id = sharing["guardians"][0]["link_id"]

    stranger, x_tok = make_user()
    assert client.delete(f"/api/guardian/links/{link_id}", headers=_auth(x_tok)).status_code == 404
    assert client.delete(f"/api/guardian/links/{link_id}", headers=_auth(s_tok)).status_code == 204
    assert client.get(url, headers=_auth(g_tok)).status_code == 404


def test_roles_are_kept_apart_and_expired_codes_fail(client, db, make_user):
    student, s_tok, guardian, g_tok = _pair(make_user)
    # A student can't follow anyone; a guardian can't share.
    assert client.post("/api/guardian/link", json={"code": "ABCDEFGH"}, headers=_auth(s_tok)).status_code == 403
    assert client.post("/api/guardian/invite", headers=_auth(g_tok)).status_code == 403
    assert client.get(f"/api/guardian/students/{student.id}/progress", headers=_auth(s_tok)).status_code == 403

    code = client.post("/api/guardian/invite", headers=_auth(s_tok)).json()["code"]
    inv = db.query(GuardianInvite).filter(GuardianInvite.code == code).first()
    inv.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db.commit()
    assert client.post("/api/guardian/link", json={"code": code}, headers=_auth(g_tok)).status_code == 400

    # A new code replaces the old unused one.
    first = client.post("/api/guardian/invite", headers=_auth(s_tok)).json()["code"]
    second = client.post("/api/guardian/invite", headers=_auth(s_tok)).json()["code"]
    assert client.post("/api/guardian/link", json={"code": first}, headers=_auth(g_tok)).status_code == 400
    assert client.post("/api/guardian/link", json={"code": second}, headers=_auth(g_tok)).status_code == 200


def test_signed_out_gets_401(client):
    for method, path in (("post", "/api/guardian/invite"), ("get", "/api/guardian/students"),
                         ("get", "/api/guardian/sharing"), ("get", "/api/guardian/students/1/progress")):
        assert getattr(client, method)(path).status_code == 401
