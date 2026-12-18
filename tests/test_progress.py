"""Progress and the Grade Tracker: grades for complete 5054 papers from Cambridge's thresholds, the predicted range
worked out in code, and the one call that feeds the Progress page."""
from datetime import date, timedelta

from app.services import grade_service
from app.services.grade_thresholds import THRESHOLDS
from conftest import bearer


def test_every_threshold_table_is_well_formed():
    for code, sessions in THRESHOLDS.items():
        for session, table in sessions.items():
            assert table["source_url"].endswith(f"{code}_{session}_gt.pdf")
            for comp, (maximum, mins) in table["components"].items():
                assert len(mins) == 5 and maximum > mins[0] and list(mins) == sorted(mins, reverse=True), (session, comp)


def test_grade_for_one_paper():
    # Summer 2024, paper 12 (max 40): A 31, B 25, C 20, D 18, E 15.
    assert grade_service.paper_grade("5054", "s24", "12", 31, 40)["grade"] == "A"
    assert grade_service.paper_grade("5054", "s24", "12", 30, 40)["grade"] == "B"
    assert grade_service.paper_grade("5054", "s24", "12", 20, 40)["grade"] == "C"
    assert grade_service.paper_grade("5054", "s24", "12", 14, 40)["grade"] == "U"
    assert grade_service.paper_grade("5054", "s24", "12", 40, 40)["point"] == 6.0
    assert grade_service.paper_grade("5054", "s24", "12", 0, 40)["point"] == 0.0
    # Halfway between C (20) and B (25) is halfway between their points.
    assert abs(grade_service.paper_grade("5054", "s24", "12", 22.5, 40)["point"] - 3.5) < 1e-9
    # No grade without a table, or when the total isn't the paper's maximum.
    assert grade_service.paper_grade("5054", "s19", "12", 30, 40) is None
    assert grade_service.paper_grade("5054", "s24", "12", 30, 50) is None
    assert grade_service.paper_grade("9702", "s24", "12", 30, 40) is None


def test_predicted_range():
    today = date(2026, 12, 18)
    exam = date(2027, 5, 20)
    two = [(today - timedelta(days=30), 3.2), (today - timedelta(days=10), 3.6)]
    assert grade_service.predicted_range(two, exam, today) == {
        "ready": False, "papers": 2, "message": "Log 3 full papers to see a predicted range."}

    steady = [(today - timedelta(days=d), 4.3) for d in (40, 20, 5)]
    r = grade_service.predicted_range(steady, exam, today)
    assert r["ready"] and r["text"] == "C to B" and r["spread"] == 0.5
    assert r["label"] == "An estimate from your last 3 papers. It isn't a Cambridge prediction."

    # A steep climb is capped at one grade above the latest paper.
    rising = [(today - timedelta(days=d), p) for d, p in ((30, 1.0), (20, 2.0), (10, 3.0))]
    r = grade_service.predicted_range(rising, exam, today)
    assert r["projected"] == 4.0

    # Only the latest five papers count.
    many = [(today - timedelta(days=100 - i), 0.5) for i in range(5)] + [(today - timedelta(days=5 - i), 5.5) for i in range(5)]
    assert grade_service.predicted_range(many, exam, today)["projected"] == 5.5


def test_scores_carry_their_grade(client, make_user):
    _, token = make_user()
    h = bearer(token)
    r = client.post("/api/paper-scores", json={"paper_file": "5054_s24_qp_12.pdf", "marks": 26, "total": 40}, headers=h)
    assert r.status_code == 201 and r.json()["grade"] == "B"
    r = client.post("/api/paper-scores", json={"paper_file": "4024_s24_qp_12.pdf", "marks": 26, "total": 80}, headers=h)
    assert r.json()["grade"] is None


def test_progress_in_one_call(client, make_user):
    _, token = make_user()
    h = bearer(token)
    assert client.get("/api/progress").status_code == 401
    empty = client.get("/api/progress", headers=h).json()
    assert empty["has_data"] is False and len(empty["weeks"]) == 8 and empty["tracker"] == []

    client.post("/api/subjects/mine", json={"code": "5054", "current_grade": "B"}, headers=h)
    client.post("/api/subjects/mine", json={"code": "4024"}, headers=h)
    today = date.today()
    for i, (paper, marks) in enumerate((("5054_s24_qp_12.pdf", 24), ("5054_w24_qp_22.pdf", 40), ("5054_s25_qp_11.pdf", 27))):
        client.post("/api/paper-scores", json={"paper_file": paper, "marks": marks, "total": 40 if "_qp_1" in paper else 80,
                                               "sat_on": (today - timedelta(days=30 - 10 * i)).isoformat()}, headers=h)
    task = client.post("/api/tasks", json={"title": "Worksheet"}, headers=h).json()
    client.patch(f"/api/tasks/{task['id']}", json={"done": True}, headers=h)

    data = client.get("/api/progress", headers=h).json()
    assert data["has_data"] and data["tasks_done"][-1] == 1
    assert [p["grade"] for p in data["papers"]] == ["C", "B", "B"]
    physics, maths = data["tracker"]
    assert physics["current_grade"] == "B" and physics["papers"] == 3
    assert physics["predicted"]["ready"] and physics["predicted"]["text"]
    assert maths["predicted"] is None          # no thresholds held for 4024: no prediction


def test_progress_is_one_students_own(client, make_user):
    _, a = make_user()
    _, b = make_user()
    client.post("/api/paper-scores", json={"paper_file": "5054_s24_qp_12.pdf", "marks": 26, "total": 40}, headers=bearer(a))
    assert client.get("/api/progress", headers=bearer(b)).json()["papers"] == []


def test_paper_facts_for_log_my_score(client, make_user):
    _, token = make_user()
    h = bearer(token)
    assert client.get("/api/paper-scores/paper?file=5054_s24_qp_12.pdf").status_code == 401
    held = client.get("/api/paper-scores/paper?file=5054_s24_qp_12.pdf", headers=h).json()
    assert held == {"paper_file": "5054_s24_qp_12.pdf", "total": 40, "graded": True}
    assert client.get("/api/paper-scores/paper?file=5054_w22_qp_22.pdf", headers=h).json()["total"] == 75
    other = client.get("/api/paper-scores/paper?file=4024_s24_qp_12.pdf", headers=h).json()
    assert other["total"] is None and other["graded"] is False
    assert client.get("/api/paper-scores/paper?file=5054_s24_ms_12.pdf", headers=h).status_code == 422


def test_progress_page_is_served(client):
    r = client.get("/progress")
    assert r.status_code == 200 and "<title>Progress" in r.text and 'id="tab-progress"' in r.text
