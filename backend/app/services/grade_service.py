"""
The Grade Tracker's numbers, worked out in code (never by the AI).

- A grade for one complete past paper: the highest grade whose threshold for that session and component is at or
  below the mark. Cambridge grades the whole syllabus on weighted totals, so this is "on this paper alone,
  approximate". Only sessions in grade_thresholds.py get one.
- A point on one scale (U=0, E=1 ... A=5, the top of A 6), reading the mark linearly between that session's
  thresholds, so papers from different sessions and components can be compared.
- A predicted range: a straight line through the most recent papers (at least MIN_PAPERS), projected to the exam
  date, its rise capped at one grade above the latest paper, widened by the papers' spread around the line (at
  least half a grade either way).
"""
import math
from datetime import date
from typing import Dict, List, Optional

from app.services.grade_thresholds import THRESHOLDS

GRADES = ("A", "B", "C", "D", "E")            # the columns of a component table, best first
SCALE = ("U", "E", "D", "C", "B", "A", "A*")  # point 0 .. 6
MIN_PAPERS = 3
RECENT_PAPERS = 5
ESTIMATE_LABEL = "An estimate from your last {n} papers. It isn't a Cambridge prediction."


def _component(code: str, session: str, component: str):
    table = THRESHOLDS.get(code, {}).get(session)
    if not table:
        return None
    return table["components"].get(component) or table["components"].get(component.lstrip("0"))


def has_thresholds(code: str) -> bool:
    return code in THRESHOLDS


def paper_maximum(code: str, session: str, component: str) -> Optional[int]:
    """A complete paper's maximum mark, where Arrow holds its thresholds (Log my score fills it in)."""
    entry = _component(code, session, component)
    return entry[0] if entry else None


def paper_grade(code: str, session: str, component: str, marks: int, total: int) -> Optional[Dict]:
    """{"grade", "point"} for one complete paper, or None when Arrow holds no thresholds for it, or the total the
    student entered isn't that paper's maximum (the mark then can't be read against the table)."""
    entry = _component(code, session, component)
    if not entry:
        return None
    maximum, mins = entry
    if total != maximum or not 0 <= marks <= maximum:
        return None
    grade = next((g for g, m in zip(GRADES, mins) if marks >= m), "U")
    return {"grade": grade, "point": round(_point(marks, maximum, mins), 3)}


def _point(marks: int, maximum: int, mins) -> float:
    a, b, c, d, e = mins
    # (mark, point) anchors, lowest first: 0 marks is U at 0, each threshold is its grade, full marks the top of A.
    anchors = [(0, 0.0), (e, 1.0), (d, 2.0), (c, 3.0), (b, 4.0), (a, 5.0), (maximum, 6.0)]
    for (m0, p0), (m1, p1) in zip(anchors, anchors[1:]):
        if marks <= m1:
            return p0 + (p1 - p0) * (marks - m0) / (m1 - m0) if m1 > m0 else p1
    return 6.0


def letter(point: float) -> str:
    return SCALE[min(6, max(0, math.floor(point + 1e-9)))]


def predicted_range(points: List[tuple], exam_date: Optional[date], today: date) -> Dict:
    """points: (date the paper was sat, point), any order. Returns {"ready": False, "message"} below MIN_PAPERS,
    else the range as letters and the numbers behind it."""
    pts = sorted(points, key=lambda p: p[0])[-RECENT_PAPERS:]
    if len(pts) < MIN_PAPERS:
        return {"ready": False, "papers": len(pts),
                "message": f"Log {MIN_PAPERS} full papers to see a predicted range."}
    first = pts[0][0]
    xs = [(d - first).days for d, _ in pts]
    ys = [p for _, p in pts]
    n = len(pts)
    mx, my = sum(xs) / n, sum(ys) / n
    sxx = sum((x - mx) ** 2 for x in xs)
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sxx if sxx else 0.0
    intercept = my - slope * mx
    target = max(xs[-1], (exam_date - first).days if exam_date and exam_date > today else (today - first).days)
    projected = intercept + slope * target
    projected = min(projected, ys[-1] + 1.0)          # never more than a grade above the latest paper
    projected = max(0.0, min(6.0, projected))
    spread = math.sqrt(sum((y - (intercept + slope * x)) ** 2 for x, y in zip(xs, ys)) / n)
    half = max(0.5, spread)
    low, high = letter(projected - half), letter(min(6.0, projected + half))
    return {"ready": True, "papers": n, "low": low, "high": high,
            "text": low if low == high else f"{low} to {high}",
            "projected": round(projected, 2), "spread": round(half, 2),
            "label": ESTIMATE_LABEL.format(n=n)}
