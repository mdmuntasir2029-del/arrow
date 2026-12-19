import contextvars
import json
import logging
import random
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from app.models import MockQuestion, Subject
from app.schemas import (
    MockSubjectInfo, MockSubjectTopic, MockSubjectChapter, MockStartRequest, MockStartResponse,
    MockQuestionPublic, MockFlashcardQuestion, MockSubmitRequest, MockSubmitResponse, MockQuestionResult,
    MockTopicPerformance, MockPerformanceResponse,
)
from app.services import llama_service
from app.services.results_service import list_results

logger = logging.getLogger(__name__)

# Every AI-written weak-topic question and the independent check's verdict, one line each, so the questions students
# saw (and the ones dropped) can be read back from the logs. Its own handler: without one, INFO never reaches them.
check_log = logging.getLogger("arrow.question_check")
if not check_log.handlers:
    _h = logging.StreamHandler(sys.stdout)
    _h.setFormatter(logging.Formatter("%(name)s %(message)s"))
    check_log.addHandler(_h)
    check_log.setLevel(logging.INFO)
    check_log.propagate = False

_SECONDS_PER_MARK = 90       # ~1.5 min/mark, a rough Cambridge-paper-style pace
_MIN_DURATION = 20 * 60
_MAX_DURATION = 150 * 60
_FULL_MODE_CAP = 40          # safety cap if a subject's bank grows very large
# Hard Mode: less time, and only questions tagged difficulty 2 or 3 (one step of working, or several). A test with
# fewer than HARD_MIN of those is filled up from difficulty 1, and says so.
_HARD_SECONDS_PER_MARK = 60
_HARD_MIN_DURATION = 5 * 60
HARD_MIN = 10
_HARD_CAP = 20


def list_mock_subjects(db: Session, kind: str = "topical") -> List[MockSubjectInfo]:
    rows = db.query(MockQuestion).filter(MockQuestion.kind == kind).all()
    by_subject: Dict[str, List[MockQuestion]] = {}
    for r in rows:
        by_subject.setdefault(r.subject_code, []).append(r)

    if not by_subject:
        return []

    subjects = {s.code: s.name for s in db.query(Subject).filter(Subject.code.in_(by_subject.keys())).all()}

    out = []
    for code, qs in by_subject.items():
        topic_counts: Dict[str, int] = {}
        topic_type_counts: Dict[str, Dict[str, int]] = {}   # topic -> {"MCQ": n, "Structured": n} — feeds the Topical Training tree's two leaves per topic
        # A topic should belong to exactly one chapter, but tag it defensively
        # per-topic (not globally) in case of inconsistent tagging across rows —
        # majority chapter wins for that topic.
        topic_chapter_counts: Dict[str, Dict[str, int]] = {}
        for q in qs:
            key = q.topic or "General"
            topic_counts[key] = topic_counts.get(key, 0) + 1
            type_counts = topic_type_counts.setdefault(key, {})
            type_counts[q.question_type] = type_counts.get(q.question_type, 0) + 1
            chapter = q.chapter or "General"
            chapter_counts = topic_chapter_counts.setdefault(key, {})
            chapter_counts[chapter] = chapter_counts.get(chapter, 0) + 1
        topics = [
            MockSubjectTopic(
                topic=t,
                chapter=max(topic_chapter_counts[t].items(), key=lambda kv: kv[1])[0],
                count=c,
                mcq_count=topic_type_counts[t].get("MCQ", 0),
                structured_count=topic_type_counts[t].get("Structured", 0),
            )
            for t, c in sorted(topic_counts.items())
        ]
        # Chapter-level totals, so a student can pick "all of Motion" instead
        # of one narrow sub-topic — sums each topic's count into its
        # (majority-vote) chapter, matching what `topics` above already used.
        chapter_counts: Dict[str, int] = {}
        for t in topics:
            chapter_counts[t.chapter] = chapter_counts.get(t.chapter, 0) + t.count
        chapters = [MockSubjectChapter(chapter=c, count=n) for c, n in sorted(chapter_counts.items())]
        out.append(MockSubjectInfo(
            subject_code=code,
            subject_name=subjects.get(code, code),
            total_questions=len(qs),
            topics=topics,
            chapters=chapters,
        ))
    return sorted(out, key=lambda s: s.subject_name)


def get_topical_flashcards(db: Session, subject_code: str, topic: str, question_type: str) -> List[MockFlashcardQuestion]:
    """
    Topical Training's flashcard deck for one tree leaf (a topic's MCQ or
    Structured questions). Unlike start_mock_test, this ships the answer key
    with each question — self-paced practice, not a timed/gradable exam.
    """
    questions = (
        db.query(MockQuestion)
        .filter(
            MockQuestion.kind == "topical",
            MockQuestion.subject_code == subject_code,
            MockQuestion.topic == topic,
            MockQuestion.question_type == question_type,
        )
        .all()
    )
    random.shuffle(questions)
    return [
        MockFlashcardQuestion(
            id=q.id, question_type=q.question_type, question_text=q.question_text,
            options=json.loads(q.options_json) if q.options_json else None,
            correct_answer=q.correct_answer, explanation=q.explanation, marks=q.marks,
        )
        for q in questions
    ]


def list_mock_bank_subjects(db: Session) -> List[MockSubjectInfo]:
    """
    Subject + question-count listing for the "Mock Tests" (kind="mock")
    bank — unlike list_mock_subjects, no chapter/topic breakdown is needed
    since this mode has no topic picker (always a randomized full paper).
    """
    rows = db.query(MockQuestion).filter(MockQuestion.kind == "mock").all()
    by_subject: Dict[str, int] = {}
    for r in rows:
        by_subject[r.subject_code] = by_subject.get(r.subject_code, 0) + 1
    if not by_subject:
        return []
    subjects = {s.code: s.name for s in db.query(Subject).filter(Subject.code.in_(by_subject.keys())).all()}
    out = [
        MockSubjectInfo(subject_code=code, subject_name=subjects.get(code, code), total_questions=count, topics=[], chapters=[])
        for code, count in by_subject.items()
    ]
    return sorted(out, key=lambda s: s.subject_name)


def _duration_for(questions: List[MockQuestion], hard: bool = False) -> int:
    total_marks = sum(q.marks for q in questions) or len(questions)
    if hard:
        return max(_HARD_MIN_DURATION, min(_MAX_DURATION, total_marks * _HARD_SECONDS_PER_MARK))
    return max(_MIN_DURATION, min(_MAX_DURATION, total_marks * _SECONDS_PER_MARK))


def _hard_pick(questions: List[MockQuestion]) -> tuple:
    """Hard Mode's questions: difficulty 2-3 first, filled up to HARD_MIN from difficulty 1. Returns the questions
    and a note when everyday ones were needed (or None)."""
    hard = [q for q in questions if (q.difficulty or 1) >= 2]
    easy = [q for q in questions if (q.difficulty or 1) < 2]
    random.shuffle(hard)
    random.shuffle(easy)
    picked = hard[:_HARD_CAP]
    note = None
    if len(picked) < HARD_MIN:
        fill = easy[:HARD_MIN - len(picked)]
        if fill:
            note = (f"Only {len(picked)} harder question{'' if len(picked) == 1 else 's'} here so far, "
                    f"so {len(fill)} everyday one{'' if len(fill) == 1 else 's'} fill{'s' if len(fill) == 1 else ''} the test.")
        picked += fill
        random.shuffle(picked)
    return picked, note


def start_mock_test(request: MockStartRequest, db: Session) -> MockStartResponse:
    q = db.query(MockQuestion).filter(
        MockQuestion.subject_code == request.subject_code, MockQuestion.kind == request.kind
    )
    chapter_selected = False
    if request.mode == "topical":
        if request.chapter and not request.topic:
            # Whole-chapter test — e.g. "give me an exam on all of Motion"
            # rather than one narrow sub-topic within it.
            q = q.filter(MockQuestion.chapter == request.chapter)
            chapter_selected = True
        elif request.topic:
            q = q.filter(MockQuestion.topic == request.topic)
        else:
            raise ValueError("A topic or chapter is required for a topical mock test.")
    questions = q.all()
    if not questions:
        raise ValueError("No mock test questions are available for this subject/topic yet.")

    note = None
    if request.hard:
        questions, note = _hard_pick(questions)
    random.shuffle(questions)
    if request.mode == "full" or chapter_selected:
        # A whole chapter can span many narrow topics (and so many more
        # questions than a single-topic test) — cap it the same way "full
        # paper" mode is capped, to keep it a reasonably-timed exam.
        questions = questions[:_FULL_MODE_CAP]

    subject = db.query(Subject).filter(Subject.code == request.subject_code).first()
    duration = _duration_for(questions, request.hard)

    return MockStartResponse(
        subject_code=request.subject_code,
        subject_name=subject.name if subject else request.subject_code,
        mode=request.mode,
        topic=request.topic,
        chapter=request.chapter if chapter_selected else None,
        duration_seconds=duration,
        max_score=sum(q.marks for q in questions),
        hard=request.hard, note=note,
        questions=[
            MockQuestionPublic(
                id=q.id, question_type=q.question_type, question_text=q.question_text,
                options=json.loads(q.options_json) if q.options_json else None, marks=q.marks,
            )
            for q in questions
        ],
    )


_GRADE_SYSTEM_PROMPT = """You are grading structured exam-style answers against real Cambridge O Level mark \
schemes. For each question you are given the question text, the mark scheme/model answer, the total marks \
available, and the student's written answer. Award marks_awarded as a whole number from 0 to marks, giving \
partial credit for answers that capture some but not all mark-scheme points — do not require exact wording, \
just the same substance. Give a short, specific feedback sentence per question. Respond with ONLY a JSON \
object: {"results": [{"id": <question id>, "marks_awarded": <0..marks>, "feedback": "<specific to what the \
student wrote>"}, ...]}."""


def _verdict_from_marks(awarded: int, total: int) -> str:
    if awarded <= 0:
        return "Incorrect"
    if awarded >= total:
        return "Correct"
    return "Partially Correct"


def submit_mock_test(request: MockSubmitRequest, db: Session) -> MockSubmitResponse:
    question_ids = [int(k) for k in request.answers.keys()]
    questions = db.query(MockQuestion).filter(MockQuestion.id.in_(question_ids)).all()
    by_id = {q.id: q for q in questions}

    results: List[MockQuestionResult] = []
    structured_to_grade = []  # (question, student_answer)

    for qid_str, student_answer in request.answers.items():
        q = by_id.get(int(qid_str))
        if not q:
            continue
        student_answer = (student_answer or "").strip()

        if not student_answer:
            results.append(MockQuestionResult(
                id=q.id, question_text=q.question_text, student_answer="", correct_answer=q.correct_answer,
                explanation=q.explanation, marks=q.marks, marks_awarded=0,
                verdict="Not Answered", feedback="No answer submitted.", topic=q.topic or "General",
            ))
        elif q.question_type == "MCQ":
            correct = student_answer.strip().upper() == (q.correct_answer or "").strip().upper()
            results.append(MockQuestionResult(
                id=q.id, question_text=q.question_text, student_answer=student_answer,
                correct_answer=q.correct_answer, explanation=q.explanation, marks=q.marks,
                marks_awarded=q.marks if correct else 0,
                verdict="Correct" if correct else "Incorrect",
                feedback="Correct." if correct else f"The correct answer is {q.correct_answer}.",
                topic=q.topic or "General",
            ))
        else:
            structured_to_grade.append((q, student_answer))

    if structured_to_grade:
        try:
            payload = json.dumps({
                "questions": [
                    {
                        "id": q.id, "question": q.question_text, "mark_scheme": q.correct_answer,
                        "marks": q.marks, "student_answer": ans,
                    }
                    for q, ans in structured_to_grade
                ]
            })
            graded = llama_service.ask_json(_GRADE_SYSTEM_PROMPT, payload, max_tokens=4000)
            by_gid = {int(r["id"]): r for r in graded.get("results", []) if "id" in r}
        except Exception:
            logger.warning("Llama mock-test structured grading failed, awarding 0 with a fallback note", exc_info=True)
            by_gid = {}

        for q, ans in structured_to_grade:
            g = by_gid.get(q.id)
            if g:
                try:
                    awarded = max(0, min(q.marks, int(g["marks_awarded"])))
                except (KeyError, TypeError, ValueError):
                    awarded = 0
                feedback = g.get("feedback") or "Compare your answer against the model answer below."
            else:
                awarded = 0
                feedback = "Arrow couldn't mark this answer just now, so it isn't counted: compare it with the model answer below."
            results.append(MockQuestionResult(
                id=q.id, question_text=q.question_text, student_answer=ans, correct_answer=q.correct_answer,
                explanation=q.explanation, marks=q.marks, marks_awarded=awarded,
                verdict=_verdict_from_marks(awarded, q.marks) if g else "Not marked", feedback=feedback,
                topic=q.topic or "General", marked_by_ai=bool(g),
            ))

    results.sort(key=lambda r: r.id)
    marked = [r for r in results if r.verdict != "Not marked"]
    score = sum(r.marks_awarded for r in marked)
    max_score = sum(r.marks for r in marked)
    percentage = round(100 * score / max_score, 1) if max_score else 0.0

    return MockSubmitResponse(
        subject_code=request.subject_code, score=score, max_score=max_score, percentage=percentage, results=results,
        hard=request.hard,
    )


_WRONG_VERDICTS = {"Incorrect", "Not Answered", "Partially Correct"}


def get_performance_summary(db: Session, user_id: int, subject_code: Optional[str] = None) -> MockPerformanceResponse:
    """
    Aggregates strengths/weaknesses by topic across every mock-test attempt a
    student has ever submitted (any kind — topical, mock, weakness), sourced
    from the SavedResult(kind="mock_result") snapshots already persisted by
    /api/mocktests/submit. No separate performance table needed.
    """
    rows = list_results(db, user_id, "mock_result", limit=200)
    by_topic: Dict[str, Dict[str, float]] = {}
    for row in rows:
        try:
            payload = json.loads(row.payload_json)
        except (TypeError, ValueError):
            continue
        if subject_code and payload.get("subject_code") != subject_code:
            continue
        for r in payload.get("results", []):
            if r.get("verdict") == "Not marked":   # the AI couldn't mark it: not evidence either way
                continue
            topic = r.get("topic") or "General"
            stats = by_topic.setdefault(topic, {"attempts": 0, "wrong": 0, "earned": 0, "total": 0, "subject_code": payload.get("subject_code") or ""})
            stats["attempts"] += 1
            stats["earned"] += r.get("marks_awarded", 0)
            stats["total"] += r.get("marks", 0) or 0
            if r.get("verdict") in _WRONG_VERDICTS:
                stats["wrong"] += 1

    topics = [
        MockTopicPerformance(
            topic=t,
            subject_code=s["subject_code"],
            attempts=s["attempts"],
            wrong_count=s["wrong"],
            accuracy_pct=round(100 * s["earned"] / s["total"], 1) if s["total"] else 0.0,
        )
        for t, s in by_topic.items()
    ]
    topics.sort(key=lambda t: (t.accuracy_pct, -t.wrong_count))
    return MockPerformanceResponse(topics=topics, has_history=len(rows) > 0)


_WEAKNESS_SYSTEM_PROMPT = (
    "You are an expert Cambridge O Level exam question setter. Generate original multiple-choice "
    "practice questions that test understanding of one specific topic within a named subject, at "
    "the standard and style of a real Cambridge O Level exam. Every question needs exactly 4 "
    "plausible options (A-D), a correct_answer letter, and a clear explanation a student can learn "
    "from — including briefly why the wrong options are wrong where useful.\n\n"
    "QUALITY RULES (every question must meet all of them):\n"
    "- Stay inside the syllabus you are given. Never make a question harder by using content beyond it.\n"
    "- Give every value the question needs, so it can be answered from the question alone. State any "
    "constant it uses (g, a density, atmospheric pressure) with its standard value.\n"
    "- Describe one clear, physically possible situation: say which face, side, direction or position "
    "matters, so there is only one reading.\n"
    "- Work the answer out step by step before writing the options. Exactly one option is correct; the "
    "others come from common mistakes (a wrong unit conversion, a missed step, a formula upside down).\n"
    "- For numerical answers, give the correct value to 2 or 3 significant figures and space the options "
    "so rounding cannot make a second one right. Check the correct option equals your worked answer.\n\n"
    "In the explanation, refer to options by their value or wording, never by letter: the options are "
    "shuffled before students see them.\n\n"
    "FORMATTING for the explanation field: use \\n\\n between distinct points and '- ' at the start "
    "of a line for bullet points where useful; use **word** to bold a key term the student should "
    "remember. Keep explanations concise and concrete.\n\n"
    'Return ONLY valid JSON (no markdown fences, no commentary), exactly this shape: '
    '{"questions":[{"question_text":"...","options":{"A":"...","B":"...","C":"...","D":"..."},'
    '"correct_answer":"A","explanation":"..."}]}'
)

_WEAKNESS_TOPICS_PER_TEST = 3
_WEAKNESS_QUESTIONS_PER_TOPIC = 3     # at most this many kept per topic
_WEAKNESS_CANDIDATES = 4              # written per round, so a dropped question still leaves enough
_WEAKNESS_MIN_KEPT = 2                # fewer survive the check: write a second round once
_WEAKNESS_EFFORT = "medium"           # reasoning effort for writing and checking (marking stays low)

# What each subject's syllabus leaves out, so the writer can't make a question "hard" with content from a later
# course. Subjects without an entry get the general rule only.
_WEAKNESS_SYLLABUS = {
    "5054": ("Cambridge O Level Physics 5054. Moments are force x perpendicular distance from the pivot, the "
             "principle of moments, and centre of gravity and stability: no angular acceleration, angular "
             "velocity, moment of inertia, torque = I x alpha or any rotational dynamics. Pressure is p = F/A and "
             "p = rho x g x h, including manometers and barometers. No calculus. State g in the question "
             "(g = 9.8 N/kg) and use standard data: water 1000 kg/m3, mercury 13 600 kg/m3, atmospheric "
             "pressure about 1.0 x 10^5 Pa. Pressure questions use the pressure at one depth, or force = pressure x "
             "area where the pressure is the same over the whole area (a horizontal surface): never the total force "
             "on a vertical or sloping surface such as a dam wall or a gate, where pressure changes with depth."),
}

_WEAKNESS_CHECK_PROMPT = (
    "You are a careful Cambridge O Level examiner checking draft multiple-choice questions before students "
    "see them. For each question, solve it yourself from the question alone, step by step, and choose the "
    "one correct option. Mark it invalid if no option is correct, more than one could be correct, a value it "
    "needs is missing, the situation is ambiguous or physically impossible, or it needs content beyond the "
    "syllabus you are given.\n\n"
    'Return ONLY JSON, one entry per question in the order given: '
    '{"checks":[{"index":0,"answer":"B","valid":true,"problem":""}]}'
)
_WEAKNESS_REPEAT_MISTAKE_THRESHOLD = 2   # a topic counts as a "repeated mistake" once wrong at least this many times
# A topic is weak only on enough evidence: at least this many answers, and under this share of its marks.
# (app.js uses the same two numbers, _WEAK_MIN_ANSWERS and _WEAK_BELOW_PCT.)
WEAK_MIN_ANSWERS = 5
WEAK_BELOW_PCT = 70


def _usable(item) -> Optional[dict]:
    """A generated question in the shape the test needs (text, 2+ options, a key that is one of them), or None."""
    if not isinstance(item, dict):
        return None
    options = item.get("options")
    key = str(item.get("correct_answer") or "").strip().upper()[:1]
    if not (item.get("question_text") and isinstance(options, dict) and len(options) >= 2 and key in options):
        return None
    return {**item, "correct_answer": key}


_LETTER_REF = re.compile(r"\b(option|options|answer|choice)\s+([A-D])\b|\(([A-D])\)|\b([A-D])(?= is\b| would\b| gives\b)",
                         re.IGNORECASE)


def _shuffle_options(q: dict, rng=random) -> dict:
    """
    The writer tends to put the right answer at A. Deals the option texts to the letters at random and moves the
    key with them, so the right letter varies; letter references left in the explanation are moved too.
    """
    letters = sorted(q["options"])
    texts = [q["options"][k] for k in letters]
    order = list(range(len(letters)))
    rng.shuffle(order)
    options = {letters[i]: texts[order[i]] for i in range(len(letters))}
    new_letter = {letters[order[i]]: letters[i] for i in range(len(letters))}   # old letter -> new letter

    def move(m):
        word, a, b, c = m.group(1), m.group(2), m.group(3), m.group(4)
        if a:
            return f"{word} {new_letter.get(a.upper(), a)}"
        if b:
            return f"({new_letter.get(b.upper(), b)})"
        return new_letter.get(c.upper(), c)

    return {**q, "options": options, "correct_answer": new_letter[q["correct_answer"]],
            "explanation": _LETTER_REF.sub(move, q.get("explanation") or "")}


def _write_checked_questions(subject_code: str, subject_name: str, syllabus: str, topic: str, hard: bool) -> List[dict]:
    """
    Writes candidate questions on one topic, then has a second call solve each one without its key. A question is
    kept only if that answer matches the key and the check finds nothing wrong (no correct option, two right, a
    missing value, off the syllabus). Fewer than _WEAKNESS_MIN_KEPT survive: one more round. Never returns a
    question that failed the check; may return none.
    """
    kept: List[dict] = []
    for round_no in (1, 2):
        user_prompt = (
            f'Syllabus: {syllabus}\n\n'
            f'Generate {_WEAKNESS_CANDIDATES} original multiple-choice questions for Cambridge O Level '
            f'"{subject_name}", specifically on the topic "{topic}".'
            + (" Make them hard within this syllabus: each needs two or more steps of working, for example "
               "using one formula from the topic to find a value and a second to finish, like the harder "
               "questions at the end of a Cambridge O Level paper. Hard means more steps, never content from "
               "a later course." if hard else "")
        )
        generated = llama_service.ask_json(_WEAKNESS_SYSTEM_PROMPT, user_prompt, max_tokens=4000,
                                           reasoning_effort=_WEAKNESS_EFFORT)
        candidates = [q for q in (_usable(i) for i in (generated.get("questions") or [])) if q]
        seen = {q["question_text"].strip().lower() for q in kept}
        candidates = [q for q in candidates if q["question_text"].strip().lower() not in seen]
        if not candidates:
            continue
        drafts = "\n\n".join(
            f"Question {i}: {q['question_text']}\n" + "\n".join(f"{k}. {v}" for k, v in sorted(q["options"].items()))
            for i, q in enumerate(candidates))
        checked = llama_service.ask_json(
            _WEAKNESS_CHECK_PROMPT, f"Syllabus: {syllabus}\nTopic: {topic}\n\n{drafts}",
            max_tokens=3000, reasoning_effort=_WEAKNESS_EFFORT)
        verdicts = {}
        for c in (checked.get("checks") or []):
            if isinstance(c, dict) and isinstance(c.get("index"), int):
                verdicts[c["index"]] = c
        for i, q in enumerate(candidates):
            v = verdicts.get(i) or {}
            answer = str(v.get("answer") or "").strip().upper()[:1]
            ok = v.get("valid") is True and answer == q["correct_answer"]
            check_log.info(json.dumps({
                "subject": subject_code, "topic": topic, "hard": hard, "round": round_no,
                "kept": ok and len(kept) < _WEAKNESS_QUESTIONS_PER_TOPIC, "key": q["correct_answer"],
                "checked_answer": answer, "valid": v.get("valid"), "problem": v.get("problem") or "",
                "question": q["question_text"], "options": q["options"]}, ensure_ascii=False))
            if ok and len(kept) < _WEAKNESS_QUESTIONS_PER_TOPIC:
                kept.append(_shuffle_options(q))
        if len(kept) >= _WEAKNESS_MIN_KEPT:
            break
    return kept


def generate_weakness_test(db: Session, user_id: int, subject_code: str, hard: bool = False) -> MockStartResponse:
    """
    Looks at a student's past mock-test mistakes for one subject, picks their
    weakest topics, and generates brand-new MCQ practice questions on the
    spot via LLM — persisted as real MockQuestion rows (kind="weakness",
    scoped to this user) so the existing submit/grade pipeline (and the
    performance dashboard, once submitted) works completely unchanged.
    """
    performance = get_performance_summary(db, user_id, subject_code)
    if not performance.topics:
        raise ValueError("Take a few mock or topical tests first so Arrow can learn your weak spots.")

    # Only topics with enough answers and under the bar count as weak (performance.topics is sorted weakest-first);
    # one wrong answer, or 25 of 27 right, isn't a weakness.
    weak_topics = [t for t in performance.topics
                   if t.attempts >= WEAK_MIN_ANSWERS and t.accuracy_pct < WEAK_BELOW_PCT][:_WEAKNESS_TOPICS_PER_TEST]
    if not weak_topics:
        raise ValueError(f"No weak topics yet: Arrow needs at least {WEAK_MIN_ANSWERS} answers on a topic, "
                         f"and picks the ones under {WEAK_BELOW_PCT}% of the marks.")

    subject = db.query(Subject).filter(Subject.code == subject_code).first()
    subject_name = subject.name if subject else subject_code

    new_rows: List[MockQuestion] = []
    errors: List[str] = []
    syllabus = _WEAKNESS_SYLLABUS.get(subject_code, f'Cambridge O Level "{subject_name}"')

    def one_topic(topic: str) -> List[dict]:
        return _write_checked_questions(subject_code, subject_name, syllabus, topic, hard)

    # Topics are written side by side (each is two to four AI calls), in copies of this request's context so a
    # failed call still gives back its AI use. The database is only touched here, in this thread.
    with ThreadPoolExecutor(max_workers=len(weak_topics)) as pool:
        futures = [(t, pool.submit(contextvars.copy_context().run, one_topic, t.topic)) for t in weak_topics]
    for t, fut in futures:
        try:
            for item in fut.result():
                new_rows.append(MockQuestion(
                    subject_code=subject_code, kind="weakness", owner_user_id=user_id,
                    chapter="", topic=t.topic, paper="", question_type="MCQ",
                    question_text=item["question_text"], options_json=json.dumps(item["options"]),
                    correct_answer=item["correct_answer"], explanation=item.get("explanation", ""),
                    marks=1, difficulty=3 if hard else 1, source="ai-generated-weakness",
                ))
        except Exception as exc:
            errors.append(f"{t.topic}: {type(exc).__name__}: {exc}")
            logger.warning(f"Weakness question generation failed for topic '{t.topic}'", exc_info=True)

    if not new_rows:
        # One topic failing is a warning; every topic failing means the tool is down for this student (a retired
        # model, a missing key), so it's logged as an error with the cause, where the logs' error filter shows it.
        logger.error(
            f"Weak-topic test: no questions for {subject_code} from {len(weak_topics)} topic(s); "
            + ("; ".join(errors)[:1000] if errors else "the replies held no usable questions"))
        raise ValueError("Could not generate weakness questions right now. Please try again.")

    db.add_all(new_rows)
    db.commit()
    for row in new_rows:
        db.refresh(row)

    duration = _duration_for(new_rows, hard)
    return MockStartResponse(
        subject_code=subject_code, subject_name=subject_name, mode="weakness",
        topic=None, chapter=None, duration_seconds=duration,
        max_score=sum(q.marks for q in new_rows), hard=hard,
        questions=[
            MockQuestionPublic(id=q.id, question_type=q.question_type, question_text=q.question_text,
                                options=json.loads(q.options_json), marks=q.marks)
            for q in new_rows
        ],
    )
