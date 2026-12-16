"""The advice tools and Subject Analytics are hidden (CLAUDE.md, "Advice tools hidden on the live site") and leave no
trace: pages, API routes and share links all answer 404. On hackathon-works that holds on every address, staging and
local runs included; only VERDICT_TOOLS=on shows them."""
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
    assert client.get("/api/stats", headers=LIVE).status_code == 404
    assert client.get("/api/universities/pairs", headers=LIVE).status_code == 404


def test_hidden_routes_answer_404_even_signed_out(client):
    """A 401 would admit the route exists."""
    assert client.get("/api/scholarships", headers=LIVE).status_code == 404


def test_staging_and_local_runs_hide_them_too(client, make_user):
    _, token = make_user()
    assert _scholarships(client, token, STAGING).status_code == 404
    assert _scholarships(client, token, {}).status_code == 404
    assert client.get("/api/stats", headers=STAGING).status_code == 404


def test_verdict_tools_setting_turns_them_on_for_the_live_address(client, make_user, monkeypatch):
    monkeypatch.setenv("VERDICT_TOOLS", "on")
    _, token = make_user()
    assert _scholarships(client, token, LIVE).status_code == 200
    assert client.post("/api/recommend", json=RECOMMEND_BODY, headers=LIVE).status_code != 404


def test_verdict_tools_setting_on_shows_subject_analytics(client, monkeypatch):
    monkeypatch.setenv("VERDICT_TOOLS", "on")
    assert client.get("/api/stats", headers=STAGING).status_code == 200
    assert client.get("/subject-analytics", headers=STAGING).status_code == 200


@pytest.mark.parametrize("path", ["/o-level-advisor", "/a-level-advisor", "/university-checker", "/scholarship-finder/",
                                  "/subject-analytics"])
def test_live_site_answers_the_advice_tool_pages_with_the_404_page(client, path):
    live = client.get(path, headers=LIVE)
    assert live.status_code == 404
    assert live.headers["content-type"].startswith("text/html")
    assert client.get(path, headers=STAGING).status_code == 404


def test_live_site_marks_pages_with_verdict_off(client):
    assert 'data-verdict="off"' in client.get("/overview", headers=LIVE).text
    assert 'data-verdict="off"' in client.get("/overview", headers=STAGING).text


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
    assert client.get(f"/api/share/{slugs['scholarship_match']}", headers=STAGING).status_code == 404
    assert client.get(f"/api/share/{slugs['mock_result']}", headers=LIVE).status_code == 200
