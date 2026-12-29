"""The advice tools are hidden on the live site (CLAUDE.md, "Advice tools hidden on the live site") and leave no
trace there: pages, API routes and share links all answer 404. Staging, local runs and VERDICT_TOOLS=on show them."""
import re
from pathlib import Path

import pytest

from app.services.results_service import save_result
from conftest import LIVE, STAGING, bearer

RECOMMEND_BODY = {"level": "O", "interests": {}, "selected_subjects": ["5054"]}


def _scholarships(client, token, headers):
    return client.get("/api/scholarships", headers={**headers, **bearer(token)})


def test_live_site_hides_the_advice_tools_api(client, make_user):
    _, token = make_user()
    assert _scholarships(client, token, LIVE).status_code == 404
    assert client.post("/api/recommend", json=RECOMMEND_BODY, headers=LIVE).status_code == 404
    assert client.get("/api/bd/admissions", headers=LIVE).status_code == 404
    assert client.get("/api/universities/pairs", headers=LIVE).status_code == 404


def test_hidden_routes_answer_404_even_signed_out(client):
    """A 401 would admit the route exists."""
    assert client.get("/api/scholarships", headers=LIVE).status_code == 404


def test_staging_shows_the_advice_tools_api(client, make_user):
    _, token = make_user()
    assert _scholarships(client, token, STAGING).status_code == 200
    assert client.get("/api/bd/admissions", headers=STAGING).status_code == 200


def test_verdict_tools_setting_turns_them_on_for_the_live_address(client, make_user, monkeypatch):
    monkeypatch.setenv("VERDICT_TOOLS", "on")
    _, token = make_user()
    assert _scholarships(client, token, LIVE).status_code == 200
    assert client.post("/api/recommend", json=RECOMMEND_BODY, headers=LIVE).status_code != 404


def test_verdict_tools_setting_can_turn_them_off_on_staging(client, monkeypatch):
    monkeypatch.setenv("VERDICT_TOOLS", "off")
    assert client.get("/api/bd/admissions", headers=STAGING).status_code == 404


@pytest.mark.parametrize("path", ["/o-level-advisor", "/hsc-advisor", "/university-checker", "/scholarship-finder/"])
def test_live_site_answers_the_advice_tool_pages_with_the_404_page(client, path):
    live = client.get(path, headers=LIVE)
    assert live.status_code == 404
    assert live.headers["content-type"].startswith("text/html")
    assert client.get(path, headers=STAGING).status_code == 200


def test_live_site_marks_pages_with_verdict_off(client):
    assert 'data-verdict="off"' in client.get("/overview", headers=LIVE).text
    assert 'data-verdict="off"' not in client.get("/overview", headers=STAGING).text


@pytest.mark.parametrize("path", ["/", "/features", "/overview", "/past-papers", "/help", "/profile", "/sign-in"])
def test_live_pages_leave_out_the_hidden_tools(client, path):
    """CSS hid this copy and the tools' own pages from visitors, but AI answer tools and crawlers that read the HTML
    still saw it. ("Bangladesh" stays in the app's country lists and as the Bangladesh Studies subject.)"""
    live = client.get(path, headers=LIVE).text
    assert "data-verdict-tool" not in live.partition("</head>")[2]   # the <head>'s CSS still names it
    assert "<!--" not in live
    for hidden in ("SSC", "HSC", "/hsc-advisor", "#o-level", "Scholarship Finder", "University Checker",
                   "O Level Advisor", "A Level Advisor", 'id="tab-advisor"', 'id="tab-scholarships"'):
        assert hidden not in live, hidden
    if path in ("/", "/features"):
        assert "Bangladesh" not in live
    assert "data-verdict-live" in live
    assert live.rstrip().endswith("</html>")
    staging = client.get(path, headers=STAGING).text
    assert "data-verdict-tool" in staging.partition("</head>")[2] and "SSC" in staging


@pytest.mark.parametrize("path", ["/js/advice-tools.js", "/js/advice-tools.js?v=1", "/js//advice-tools.js",
                                  "/js/./advice-tools.js", "/JS/Advice-Tools.js", "/css/advice-tools.css",
                                  "/css/advice-tools.css?v=1", "/css//advice-tools.css", "/CSS/Advice-Tools.CSS"])
def test_the_hidden_tools_code_is_never_sent_to_the_live_site(client, path):
    assert client.get(path, headers=LIVE).status_code == 404
    assert "advice-tools" not in client.get("/overview", headers=LIVE).text


def test_staging_loads_the_hidden_tools_code(client):
    assert client.get("/js/advice-tools.js", headers=STAGING).status_code == 200
    assert client.get("/css/advice-tools.css", headers=STAGING).status_code == 200
    page = client.get("/overview", headers=STAGING).text
    assert '<script data-verdict-tool src="/js/advice-tools.js' in page
    assert '<link data-verdict-tool rel="stylesheet" href="/css/advice-tools.css' in page.partition("</head>")[0]


@pytest.mark.parametrize("file", ["js/app.js", "css/style.css"])
def test_public_files_name_none_of_the_hidden_tools(file):
    """Everything of theirs is in advice-tools.js and advice-tools.css, which the live site never sends;
    app.js and style.css are public there."""
    text = (Path(__file__).resolve().parents[1] / "frontend" / file).read_text(encoding="utf-8")
    for name in ("SSC", "HSC", "Advisor", "advisor", "University Checker", "uni-checker", "Scholarship Finder",
                 "scholarship", "/o-level-advisor"):
        assert name not in text, name


def test_the_app_shell_marks_every_hidden_tools_page():
    """Each hidden tool's whole page (its tab section) is marked, so the live site is sent without it."""
    index = (Path(__file__).resolve().parents[1] / "frontend" / "index.html").read_text(encoding="utf-8")
    for tab in ("advisor", "al-advisor", "ssc-advisor", "new-ssc-advisor", "uni-checker", "scholarships"):
        assert f'<section id="tab-{tab}" class="tab-section" data-verdict-tool>' in index, tab


def test_live_homepage_counts_only_the_tools_it_shows(client):
    live = client.get("/", headers=LIVE).text
    assert "<b>5</b><span>tools on one free account" in live
    assert "tools on one free account" not in live.replace("<b>5</b><span>tools on one free account", "")
    assert "<b>11</b><span>tools on one free account" in client.get("/", headers=STAGING).text


def test_dropping_hidden_tool_markup_handles_nesting_and_leaves_the_rest():
    from app.main import _drop_verdict_tool_markup as drop
    page = ('<p>a</p><div data-verdict-tool><div>x</div><div>y</div></div><p data-verdict-tools>b</p>'
            '<img data-verdict-tool src="z.png"><span data-verdict-live>c</span>')
    assert drop(page) == '<p>a</p><p data-verdict-tools>b</p><span data-verdict-live>c</span>'
    unclosed = '<p>a</p><div data-verdict-tool><div>x</div>'
    assert drop(unclosed) == unclosed


def test_share_links_to_advice_results_are_404_on_the_live_site(client, make_user, db):
    user, token = make_user()
    hidden = save_result(db, user.id, "scholarship_match", {"matches": []})
    shown = save_result(db, user.id, "mock_result", {"score": 1})
    slugs = {}
    for row in (hidden, shown):
        res = client.post(f"/api/results/{row.id}/share", headers=bearer(token))
        assert res.status_code == 200
        slugs[row.kind] = res.json()["share_slug"]

    assert client.get(f"/api/share/{slugs['scholarship_match']}", headers=LIVE).status_code == 404
    assert client.get(f"/share/{slugs['scholarship_match']}", headers=LIVE).status_code == 404
    assert client.get(f"/api/share/{slugs['scholarship_match']}", headers=STAGING).status_code == 200
    assert client.get(f"/api/share/{slugs['mock_result']}", headers=LIVE).status_code == 200


# ── Mock papers: shown only once the question bank holds one, on every address ──
MOCK_WORDS = ("Mock papers", "mock papers", "Timed mock", "Open Mock papers", "#mock-papers")


def _mock_copy(text):
    return [w for w in MOCK_WORDS if w in text.partition("</head>")[2]]


@pytest.mark.parametrize("headers", [LIVE, STAGING])
def test_pages_promise_no_mock_papers_while_the_bank_has_none(client, db, headers):
    from app.models import MockQuestion
    assert db.query(MockQuestion).filter(MockQuestion.kind == "mock").count() == 0
    for path in ("/features", "/overview", "/test-yourself", "/help"):
        page = client.get(path, headers=headers).text
        assert not re.search(r"<[a-z][^>]*\sdata-needs-mock", page), path
        assert not _mock_copy(page), (path, _mock_copy(page))
    assert client.get("/test-yourself/mock-papers", headers=headers).status_code == 404


def test_the_first_mock_paper_brings_the_copy_back(client, db):
    from app.models import MockQuestion
    row = MockQuestion(subject_code="5054", kind="mock", question_type="MCQ", question_text="Test question",
                       options_json='{"A":"1","B":"2","C":"3","D":"4"}', correct_answer="A")
    db.add(row); db.commit()
    try:
        for headers in (LIVE, STAGING):
            assert "Open Mock papers" in client.get("/features", headers=headers).text
            assert "Timed mock papers, marked for you" in client.get("/overview", headers=headers).text
            assert client.get("/test-yourself/mock-papers", headers=headers).status_code == 200
    finally:
        db.delete(row); db.commit()
