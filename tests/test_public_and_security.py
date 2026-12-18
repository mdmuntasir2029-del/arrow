"""Public pages and endpoints, the protective headers, search indexing and the upload size cap."""
import pytest

from app import main
from conftest import LIVE, STAGING, bearer


@pytest.mark.parametrize("path", ["/api/subjects", "/api/mocktests/availability"])
def test_public_api_endpoints_answer_signed_out(client, path):
    res = client.get(path)
    assert res.status_code == 200
    assert res.json()


def test_subjects_can_be_filtered_by_level(client):
    levels = {s["level"] for s in client.get("/api/subjects?level=a").json()}
    assert levels == {"A"}


def test_availability_lists_the_seeded_question_bank(client):
    topical = client.get("/api/mocktests/availability").json()["topical_subjects"]
    assert {"subject_code": "5054", "subject_name": "Physics"} in topical


@pytest.mark.parametrize("path", ["/", "/features", "/today", "/subjects", "/work", "/learning", "/past-papers", "/help",
                                  "/sign-in"])
def test_pages_are_served(client, path):
    res = client.get(path, headers=LIVE)
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/html")


def test_an_unknown_address_gets_the_404_page(client):
    res = client.get("/no-such-page-here")
    assert res.status_code == 404
    assert res.headers["content-type"].startswith("text/html")


def test_page_files_redirect_to_their_real_addresses(client):
    res = client.get("/index.html", follow_redirects=False)
    assert res.status_code == 301 and res.headers["location"] == "/today"


def test_www_redirects_to_the_bare_domain(client):
    res = client.get("/past-papers?code=5054", headers={"host": "www.myarrow.study"}, follow_redirects=False)
    assert res.status_code == 301
    assert res.headers["location"] == "https://myarrow.study/past-papers?code=5054"
    post = client.post("/api/feedback", headers={"host": "www.myarrow.study"}, follow_redirects=False)
    assert post.status_code == 308


def test_pages_carry_the_protective_headers(client):
    res = client.get("/", headers={**LIVE, "x-forwarded-proto": "https"})
    assert res.headers["Content-Security-Policy"] == main._CSP
    assert "frame-ancestors 'self'" in res.headers["Content-Security-Policy"]
    assert res.headers["X-Content-Type-Options"] == "nosniff"
    assert res.headers["X-Frame-Options"] == "SAMEORIGIN"
    assert res.headers["Strict-Transport-Security"].startswith("max-age=")
    assert res.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"


def test_api_responses_carry_nosniff_too(client):
    res = client.get("/api/subjects")
    assert res.headers["X-Content-Type-Options"] == "nosniff"
    assert res.headers["X-Frame-Options"] == "SAMEORIGIN"


def test_only_the_live_site_is_indexable(client):
    assert "Disallow: /\n" not in client.get("/robots.txt", headers=LIVE).text
    assert "Disallow: /" in client.get("/robots.txt", headers=STAGING).text
    assert "noindex" not in client.get("/today", headers=LIVE).text.split("</head>")[0]
    assert "noindex" in client.get("/today", headers=STAGING).text.split("</head>")[0]


def test_api_docs_are_off_by_default(client):
    assert client.get("/openapi.json").status_code == 404
    assert client.get("/docs").status_code == 404


def test_past_paper_check_rejects_a_bad_file_name(client):
    assert client.get("/api/past-papers/check?files=../../etc/passwd").status_code == 400


def test_past_paper_check_reports_availability_without_downloading(client, monkeypatch):
    async def available(_client, name):
        return name.endswith("_qp_22.pdf")
    monkeypatch.setattr(main, "_past_paper_available", available)
    res = client.get("/api/past-papers/check?files=9702_s23_qp_22.pdf,9702_s23_ms_22.pdf")
    assert res.status_code == 200
    assert [(r["file"], r["available"]) for r in res.json()["results"]] == [
        ("9702_s23_qp_22.pdf", True), ("9702_s23_ms_22.pdf", False)]
    assert res.json()["results"][0]["url"].startswith(main.PAST_PAPER_BASE_URL)


def test_an_upload_over_10_mb_is_refused_before_the_ai_is_called(client, make_user, monkeypatch):
    from app.services import ai_quota_service
    monkeypatch.setattr(ai_quota_service, "AI_LIMITS_ON", True)   # off on the hackathon branch; this checks the refund
    called = []
    monkeypatch.setattr(main, "diagnose_handwritten_script_with_llm", lambda *a, **k: called.append(1))
    user, token = make_user()
    too_big = b"\x89PNG\r\n\x1a\n" + b"\0" * main.MAX_UPLOAD_BYTES
    res = client.post("/api/parser/diagnostics", headers=bearer(token),
                      files={"file": ("page.png", too_big, "image/png")})
    assert res.status_code == 413
    assert res.json()["detail"] == main.UPLOAD_TOO_LARGE_DETAIL
    assert called == []
    assert ai_quota_service._windows[(user.id, "scripted")][1] == 0  # the refused upload gave its use back


def test_notes_uploads_over_10_mb_are_refused(client, make_user, monkeypatch):
    called = []
    monkeypatch.setattr(main, "generate_questions_from_notes", lambda *a, **k: called.append(1))
    _, token = make_user()
    too_big = b"%PDF-1.4\n" + b"\0" * main.MAX_UPLOAD_BYTES
    res = client.post("/api/notes/generate-questions", headers=bearer(token),
                      files=[("files", ("notes.pdf", too_big, "application/pdf"))])
    assert res.status_code == 413
    assert called == []


def test_feedback_from_a_bot_is_not_stored(client, db):
    from app.models import FeedbackMessage
    before = db.query(FeedbackMessage).count()
    res = client.post("/api/feedback", json={"message": "Buy cheap watches today", "website": "http://spam.example"})
    assert res.status_code == 201
    assert db.query(FeedbackMessage).count() == before


def test_overview_moved_to_today(client):
    res = client.get("/overview?x=1", follow_redirects=False)
    assert res.status_code == 301 and res.headers["location"] == "/today?x=1"
    assert client.get("/overview/", follow_redirects=False).headers["location"] == "/today"


def test_app_shell_has_the_display_controls(client):
    """Text size and high contrast are offered in the sidebar's Display menu and in Profile → Account."""
    html = client.get("/today").text
    assert html.count("data-contrast-toggle") == 2
    assert html.count('value="130" data-text-size-pick') == 2
    assert 'id="display-menu-btn"' in html
