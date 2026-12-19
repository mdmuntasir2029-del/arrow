from pydantic import BaseModel, Field, EmailStr, field_validator
from typing import List, Dict, Optional
from datetime import date

# Passwords people pick first, refused whatever their length (kept in step with _COMMON_PASSWORDS in app.js).
_COMMON_PASSWORDS = {
    "password", "password1", "password123", "passw0rd", "12345678", "123456789", "1234567890", "qwerty123",
    "qwertyuiop", "iloveyou", "11111111", "abc12345", "abcd1234", "letmein1", "welcome1", "admin123",
    "football", "baseball", "sunshine", "princess", "dragon123", "monkey123", "bangladesh", "cambridge",
}


def _validate_password_strength(v: str) -> str:
    """Shared policy: 8+ characters, at least 5 distinct, not a common password, and letters with a digit or symbol."""
    if len(v) < 8:
        raise ValueError("Password must be at least 8 characters long.")
    if len(set(v)) < 5:
        raise ValueError("Password must include at least 5 different characters.")
    if v.lower() in _COMMON_PASSWORDS:
        raise ValueError("That password is one of the most common ones. Choose something less guessable.")
    if not (any(c.isalpha() for c in v) and any(not c.isalpha() for c in v)):
        raise ValueError("Use letters and at least one number or symbol.")
    return v

# ── Subject stats ─────────────────────────────────────────────────────────────
class SubjectStatsSchema(BaseModel):
    year: int
    region: str
    entry_count: int
    grade_a_star_pct: float
    grade_a_pct: float
    grade_b_pct: float
    grade_c_pct: float
    grade_d_pct: float
    grade_e_pct: float
    pass_rate_pct: float

    class Config:
        from_attributes = True

class SubjectSchema(BaseModel):
    code: str
    name: str
    level: str = "O"   # "O" = O Level, "A" = A Level
    category: str
    practical_workload: int
    reading_writing_load: int
    content_density: int
    description: Optional[str] = None
    stats: List[SubjectStatsSchema] = []

    class Config:
        from_attributes = True

# ── Advisor request ───────────────────────────────────────────────────────────
class InterestAssessment(BaseModel):
    theoretical_vs_practical: float = Field(3.0, ge=1.0, le=5.0)
    computation_focus: float = Field(3.0, ge=1.0, le=5.0)
    humanities_focus: float = Field(3.0, ge=1.0, le=5.0)
    languages_focus: float = Field(3.0, ge=1.0, le=5.0)
    business_focus: float = Field(3.0, ge=1.0, le=5.0)

class RecommendationRequest(BaseModel):
    level: str = "O"   # "O" = O Level advisor, "A" = A Level advisor
    middle_school_history: Dict[str, str] = Field(default_factory=dict)
    interests: InterestAssessment
    career_track: str = "General"
    destination_country: str = "Bangladesh"
    selected_subjects: List[str]

# ── Advisor response ──────────────────────────────────────────────────────────
# Lightweight scholarship reference used to cross-link matching scholarships
# into the University Guide (not the full match-scoring shape in the
# Scholarship finder section below).
class RelatedScholarship(BaseModel):
    id: int
    name: str
    provider: str
    deadline_note: str
    deadline_date: Optional[str] = None
    official_url: str

class PrerequisiteAlert(BaseModel):
    subject_code: str
    subject_name: str
    rule_type: str
    message: str

class EquivalenceResult(BaseModel):
    country: str
    is_eligible: bool
    missing_mandatory: List[str]
    mandatory_count_satisfied: int
    mandatory_count_required: int
    message: str

class FuturePathwaysMap(BaseModel):
    unlocked_a_levels: List[str]
    locked_a_levels: List[Dict[str, str]]
    career_status: str
    # The subjects the chosen career needs that aren't chosen (empty when it stays open).
    career_missing: List[str] = []

class StressBreakdown(BaseModel):
    practical_workload: float
    reading_writing_load: float
    content_density: float

# ── University guide ──────────────────────────────────────────────────────────
class UniversityOption(BaseModel):
    name: str
    country: str
    program: str
    # Legacy fields kept for backward-compat with AL advisor tab
    likelihood: str        # "Safety" | "Match" | "Reach" | "Ineligible"
    likelihood_level: int  # 3=Safety, 2=Match, 1=Reach, 0=Ineligible
    requirements_met: List[str]
    requirements_missing: List[str]
    notes: str
    # New structured fields
    tier: str = "Match"
    tier_level: int = 2
    ucas_student: int = 0
    ucas_required: int = 0
    missing_subjects: List[str] = []
    website_url: Optional[str] = None
    qs_rank: Optional[str] = None  # e.g. "144", "601-610", "1401+", or None if unranked
    # How the university decides ("subjects", "no_set_subjects", "graduate_entry", "unconfirmed") and the official
    # page its requirement was checked against.
    admission: str = "subjects"
    source_url: Optional[str] = None
    # The overall offer, whether the student's best grades meet it, the tests the course requires, and a note.
    typical_offer: Optional[str] = None
    offer_met: Optional[bool] = None
    best_grades: Optional[str] = None
    tests: List[str] = []
    offer_note: str = ""
    # Each subject the course names: {"subject": name, "min": their minimum, "have": the student's grade or None}.
    asks: List[Dict[str, Optional[str]]] = []

class UniversityGuide(BaseModel):
    career_track: str
    strong_subjects: List[str]
    weak_subjects: List[str]
    recommendations: List[UniversityOption]
    gap_analysis: str
    total_ucas: int = 0
    related_scholarships: List[RelatedScholarship] = []
    # When Arrow has no checked entries for this subject area and country: the nearest pairs it does have,
    # [{"career_track": ..., "destination": ..., "count": n}], same country first, then the same subject area.
    nearby: List[Dict[str, object]] = []

class RecommendationResponse(BaseModel):
    compatibility_score: float
    stress_index: float
    stress_level: str
    stress_breakdown: StressBreakdown
    prerequisite_alerts: List[PrerequisiteAlert]
    equivalence_results: EquivalenceResult
    pathways_map: FuturePathwaysMap
    university_guide: Optional[UniversityGuide] = None
    ai_explanation: str
    saved_result_id: Optional[int] = None

# ── Admin: University CRUD ────────────────────────────────────────────────────
class UniversityEntrySchema(BaseModel):
    id: int
    career_track: str
    destination: str
    name: str
    program: str
    notes: str
    al_req_json: str
    ol_strong_json: str
    website_url: Optional[str] = None

    class Config:
        from_attributes = True

class UniversityEntryCreate(BaseModel):
    career_track: str
    destination: str
    name: str
    program: str
    notes: str = ""
    al_req_json: str = "[]"
    ol_strong_json: str = "[]"
    website_url: Optional[str] = None

# ── QS World University Rankings directory ────────────────────────────────────
class QsUniversitySchema(BaseModel):
    rank: str
    name: str
    country: str

    class Config:
        from_attributes = True

class QsCountryCount(BaseModel):
    country: str
    count: int

class QsUniversityListResponse(BaseModel):
    total: int
    results: List[QsUniversitySchema]
    countries: List[QsCountryCount]

# ── Scholarship finder ───────────────────────────────────────────────────────
class ScholarshipSchema(BaseModel):
    id: int
    name: str
    country: str
    provider: str
    level: str
    coverage: str
    eligibility_summary: str
    deadline_note: str
    deadline_date: Optional[str] = None   # only set for scholarships with one real fixed date — see seed.py
    official_url: str

    class Config:
        from_attributes = True

class ScholarshipMatchRequest(BaseModel):
    nationality: str
    career_track: str = "General"
    destination_country: str = "Any"
    academic_strength: str = "Strong (mostly A/B)"
    ecas: List[str] = Field(default_factory=list)
    eca_detail: Optional[str] = None
    financial_need: str = "Somewhat important"

class ScholarshipMatch(BaseModel):
    id: Optional[int] = None
    name: str
    country: str
    provider: str
    coverage: str
    deadline_note: str
    deadline_date: Optional[str] = None
    official_url: str
    fit_score: int
    match_reason: str

class ScholarshipMatchResponse(BaseModel):
    matches: List[ScholarshipMatch]
    summary: str

class ScholarshipReminderCreate(BaseModel):
    scholarship_id: int

class ScholarshipReminderSchema(BaseModel):
    id: int
    scholarship_id: int
    scholarship_name: str
    deadline_date: Optional[str] = None
    sent_at: Optional[str] = None

# ── Script diagnostics ────────────────────────────────────────────────────────
class DiagnosticResult(BaseModel):
    question_context: str = ""
    question_type: Optional[str] = None    # "MCQ" | "Structured"
    total_questions: Optional[int] = None
    # MCQ papers: list of {question_no, question_text, options, correct_answer, explanation}
    mcq_analysis: Optional[List] = None
    # Structured papers: list of {question_no, question_topic, student_answer,
    #                              command_word, gap_type, explanation, remediation_tips}
    structured_analysis: Optional[List] = None
    # Set when the AI analysis was unavailable and a local OCR fallback extracted
    # raw text instead — the frontend shows a distinct "text only" view for this.
    ocr_fallback: bool = False
    raw_text: Optional[str] = None
    # True when the student also uploaded an official mark scheme and it was
    # actually used to grade this page (vs. the model's general subject knowledge).
    mark_scheme_used: bool = False
    # Set when a mark scheme was asked for by its PapaCambridge address but couldn't be opened, so the page was
    # marked without it: says so in words the student can act on.
    mark_scheme_note: Optional[str] = None

# ── Notes → practice questions ─────────────────────────────────────────────────
class NotesQuestionsResult(BaseModel):
    topic_summary: str = ""
    questions: List[Dict] = []  # {question_no, question_type, question_text, options, correct_answer, explanation}
    ocr_fallback: bool = False
    raw_text: Optional[str] = None

class NotesAnswerCheckRequest(BaseModel):
    question_text: str
    correct_answer: str
    explanation: str = ""
    student_answer: str = Field(..., min_length=1)

class NotesAnswerCheckResult(BaseModel):
    verdict: str  # "Correct" | "Partially Correct" | "Incorrect"
    feedback: str

# ── Mock Tests ────────────────────────────────────────────────────────────────
class MockSubjectTopic(BaseModel):
    topic: str
    chapter: str = ""   # broader syllabus unit this topic belongs under, e.g. "Measurement and Physical Quantities"
    count: int
    mcq_count: int = 0
    structured_count: int = 0

class MockSubjectChapter(BaseModel):
    chapter: str
    count: int

class MockSubjectInfo(BaseModel):
    subject_code: str
    subject_name: str
    total_questions: int
    topics: List[MockSubjectTopic]
    chapters: List[MockSubjectChapter] = []   # broader syllabus units, so a student can test on "all of Motion" rather than one narrow topic

class MockStartRequest(BaseModel):
    subject_code: str
    mode: str               # "topical" | "full"
    topic: Optional[str] = None
    chapter: Optional[str] = None   # whole-chapter topical test (e.g. "Motion") — set instead of `topic`, not alongside it
    kind: str = "topical"   # which bank to draw from: "topical" (curated, browsable) | "mock" (randomized-only practice) | "weakness" (AI-generated, scoped to the requesting user)
    hard: bool = False      # Hard Mode: harder questions (difficulty 2-3) and less time

class MockQuestionPublic(BaseModel):
    id: int
    question_type: str
    question_text: str
    options: Optional[Dict[str, str]] = None
    marks: int

class MockFlashcardQuestion(BaseModel):
    """
    Unlike MockQuestionPublic (used for timed tests, where the answer key is
    deliberately withheld until submit), Topical Training is self-paced
    practice — the correct answer/explanation ship with the question so
    "View answer" and instant per-question feedback need no extra round trip.
    """
    id: int
    question_type: str
    question_text: str
    options: Optional[Dict[str, str]] = None
    correct_answer: str
    explanation: str
    marks: int

class MockStartResponse(BaseModel):
    subject_code: str
    subject_name: str
    mode: str
    topic: Optional[str] = None
    chapter: Optional[str] = None
    duration_seconds: int
    questions: List[MockQuestionPublic]
    max_score: int
    hard: bool = False
    note: Optional[str] = None   # Hard Mode: says so when everyday questions filled the test

class MockSubmitRequest(BaseModel):
    subject_code: str
    answers: Dict[str, str]   # {question_id (as string): student_answer}
    # Topical practice is saved as it goes: each save sends the session's answers so far and replaces the
    # result its first save made, so one session is one saved result.
    replaces_result_id: Optional[int] = None
    hard: bool = False   # taken in Hard Mode; Progress marks it

class MockQuestionResult(BaseModel):
    id: int
    question_text: str
    student_answer: str
    correct_answer: str
    explanation: str
    marks: int
    marks_awarded: int
    verdict: str             # "Correct" | "Partially Correct" | "Incorrect" | "Not Answered" | "Not marked"
    feedback: str
    topic: str = ""
    marked_by_ai: bool = False   # a structured answer the AI marked (shows the AI notice); MCQs are marked in code

class MockSubmitResponse(BaseModel):
    subject_code: Optional[str] = None   # so a saved snapshot can be attributed to a subject for performance aggregation
    score: int
    max_score: int
    percentage: float
    results: List[MockQuestionResult]
    saved_result_id: Optional[int] = None
    hard: bool = False

class MockTopicPerformance(BaseModel):
    topic: str
    subject_code: str
    attempts: int
    wrong_count: int
    accuracy_pct: float

class MockPerformanceResponse(BaseModel):
    topics: List[MockTopicPerformance]   # sorted weakest-first
    has_history: bool

class MockWeaknessTestRequest(BaseModel):
    subject_code: str
    hard: bool = False

# ── Mock Tests: admin management ────────────────────────────────────────────────
class MockQuestionSchema(BaseModel):
    id: int
    subject_code: str
    kind: str = "topical"
    chapter: str = ""
    topic: str = ""
    paper: str = ""
    question_type: str
    question_text: str
    options_json: Optional[str] = None
    correct_answer: str
    explanation: str = ""
    marks: int = 1
    source: str = ""

    class Config:
        from_attributes = True

class MockQuestionCreate(BaseModel):
    subject_code: str
    kind: str = "topical"          # "topical" | "mock" | "weakness"
    chapter: str = ""
    topic: str = ""
    paper: str = ""
    question_type: str            # "MCQ" | "Structured"
    question_text: str
    options_json: Optional[str] = None
    correct_answer: str
    explanation: str = ""
    marks: int = 1
    source: str = ""

    @field_validator("question_type")
    @classmethod
    def _valid_question_type(cls, v):
        if v not in ("MCQ", "Structured"):
            raise ValueError('question_type must be "MCQ" or "Structured"')
        return v

class MockQuestionBulkImportRequest(BaseModel):
    questions: List[MockQuestionCreate]

class MockQuestionBulkImportResult(BaseModel):
    added: int
    errors: List[str]
    duplicates: int = 0            # rows skipped because the bank already has that question

class MockQuestionPreview(MockQuestionCreate):
    answer_from_ai: bool = True    # no mark scheme backed this answer, so a person should check it
    duplicate: bool = False        # already in this bank, or repeated earlier in the same file

class MockQuestionParsePreview(BaseModel):
    questions: List[MockQuestionPreview]
    errors: List[str]

class MockQuestionBulkDeleteResult(BaseModel):
    deleted: int

class MockCategoryRenameRequest(BaseModel):
    kind: str
    subject_code: str
    scope: str                      # "chapter" | "topic"
    chapter: Optional[str] = None   # required when scope="topic" — which chapter the topic belongs to, so renaming "Density" under one chapter can't touch a same-named topic under another
    old_name: str
    new_name: str

class MockCategoryRenameResult(BaseModel):
    updated: int

# ── Auth ──────────────────────────────────────────────────────────────────────
# Emails are stored and compared lower-case, so ZED@x.com and zed@x.com are one account.
def _lower_email(v):
    return v.strip().lower() if isinstance(v, str) else v


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    _email = field_validator("email", mode="before")(_lower_email)
    password: str = Field(..., min_length=8, max_length=128)
    country: str = Field("", max_length=80)
    city: str = Field("", max_length=80)
    role: str = Field("student", pattern="^(student|guardian)$")   # guardian: a parent or teacher (read-only view)

    _check_password = field_validator("password")(_validate_password_strength)

class AdminSetPasswordRequest(BaseModel):
    new_password: str = Field(..., min_length=8, max_length=128)

    _check_password = field_validator("new_password")(_validate_password_strength)

class UpdateProfileRequest(BaseModel):
    name: Optional[str] = Field(None, max_length=120)      # left out: unchanged
    country: Optional[str] = Field(None, max_length=80)
    city: Optional[str] = Field(None, max_length=80)

    @field_validator("name")
    @classmethod
    def _real_name(cls, v):
        if v is None:
            return v
        v = " ".join(v.split())
        if len(v) < 2:
            raise ValueError("Enter your name, at least 2 characters.")
        return v

class DeleteAccountRequest(BaseModel):
    password: str = Field(..., min_length=1, max_length=128)

class LoginRequest(BaseModel):
    email: EmailStr
    password: str
    _email = field_validator("email", mode="before")(_lower_email)

class LoginOtpRequiredResponse(BaseModel):
    otp_required: bool = True
    email: str

class LoginVerifyRequest(BaseModel):
    email: EmailStr
    code: str = Field(..., min_length=6, max_length=6)
    _email = field_validator("email", mode="before")(_lower_email)

class AuthResponse(BaseModel):
    token: str
    name: str
    email: str
    is_admin: bool = False         # shows the admin nav; the admin API still checks for itself
    role: str = "student"          # "guardian": the app shows only My students, Profile and Help

class GuardianLinkRequest(BaseModel):
    code: str = Field(..., min_length=4, max_length=20)

class ForgotPasswordRequest(BaseModel):
    email: EmailStr
    _email = field_validator("email", mode="before")(_lower_email)

class ResetPasswordRequest(BaseModel):
    email: EmailStr
    code: str = Field(..., min_length=6, max_length=6)
    _email = field_validator("email", mode="before")(_lower_email)
    new_password: str = Field(..., min_length=8, max_length=128)

    _check_password = field_validator("new_password")(_validate_password_strength)

# ── Persistent academic profile ─────────────────────────────────────────────────
# Grades any of Arrow's tables can save: Cambridge letters (A* to U), Bangladesh letters (A+, A-) and 9 to 1.
_GRADE_RE = r"^(A\*|A\+|A-|[A-GU]|[1-9])$"


class AcademicRecordItem(BaseModel):
    level: str = Field(..., pattern=r"^[MOA]$")   # "M" (middle school) | "O" (O-Level) | "A" (A-Level)
    subject_name: str = Field(..., min_length=1, max_length=80)
    subject_code: Optional[str] = Field(None, max_length=10)
    grade: str = Field(..., pattern=_GRADE_RE)

    @field_validator("grade", mode="before")
    @classmethod
    def _upper_grade(cls, v):
        return v.strip().upper() if isinstance(v, str) else v

class AcademicProfileResponse(BaseModel):
    records: List[AcademicRecordItem]

class AcademicProfileReplaceRequest(BaseModel):
    level: str = Field(..., pattern=r"^[MOA]$")   # scopes the replace to just this bucket
    records: List[AcademicRecordItem] = Field(..., max_length=40)

class GradesOverviewResponse(BaseModel):
    records: List[AcademicRecordItem]
    commentary: str
    generated_at: Optional[str] = None

# ── Saved results / share links ─────────────────────────────────────────────────
class ShareResponse(BaseModel):
    share_slug: str
    share_url: str

class SharedResultResponse(BaseModel):
    kind: str
    payload: dict
    created_at: Optional[str] = None

class SavedResultListItem(BaseModel):
    id: int
    kind: str
    payload: dict
    share_slug: Optional[str] = None
    created_at: Optional[str] = None

class NotesQuizSaveRequest(BaseModel):
    saved_result_id: Optional[int] = None   # if set and owned by the caller, updates that row instead of creating a new one
    topic_summary: str = ""
    questions: List[Dict]   # each item merges the generated question with student_answer/verdict/feedback

class NotesQuizSaveResponse(BaseModel):
    saved_result_id: int

class OverviewResponse(BaseModel):
    recommendation: Optional[SavedResultListItem] = None
    mock_result: Optional[SavedResultListItem] = None
    scholarship_match: Optional[SavedResultListItem] = None

# ── Analytics ─────────────────────────────────────────────────────────────────
class AnalyticsEventRequest(BaseModel):
    event_type: str = Field(..., max_length=60)
    event_data: Optional[Dict] = None
    visitor_id: Optional[str] = Field(None, pattern=r"^[A-Za-z0-9-]{8,64}$")

class VisitBucket(BaseModel):
    label: str    # e.g. "2026-08-30" for a day, "Week of Aug 24" for a week
    count: int
    unique: int   # distinct visitors in this bucket (see get_visit_analytics)

class VisitSeries(BaseModel):
    daily: List[VisitBucket]     # last 7 days
    weekly: List[VisitBucket]    # last 8 weeks
    visits_all_time: int         # page loads, reloads included
    unique_visitors_all_time: int
    total_visits: int            # last 8 weeks
    unique_visitors: int         # last 8 weeks
    visits_7d: int
    unique_visitors_7d: int
    visits_unattributed: int     # all time: signed out with no visitor_id, so left out of every unique count

class VisitAnalyticsResponse(BaseModel):
    external: VisitSeries        # real visitors
    admin: VisitSeries           # the admin's own visits (see VISIT_ADMIN_EMAILS)

# ── Chat ──────────────────────────────────────────────────────────────────────
class ChatTurn(BaseModel):
    role: str  # "user" | "assistant"
    content: str

class DemoSignInRequest(BaseModel):
    who: str = Field(..., pattern="^(student|guardian)$")

class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    history: List[ChatTurn] = []
    # From Past Papers' answer pad ("Ask Arrow AI"), on this message only: a PNG of the student's working
    # (base64), the question paper's PapaCambridge file name and the question it's for.
    image: Optional[str] = Field(None, max_length=2_800_000)
    paper_file: Optional[str] = Field(None, max_length=40)
    question: Optional[str] = Field(None, max_length=20)

class ChatResponse(BaseModel):
    reply: str

# ── Feedback ("Send us a message" in every footer) ────────────────────────────
class FeedbackRequest(BaseModel):
    message: str = Field(..., max_length=2000)
    email: Optional[EmailStr] = None        # optional reply address, for signed-out senders
    page: str = Field("", max_length=120)   # the path it was sent from
    website: str = Field("", max_length=200)  # left empty by people; bots that fill every field are dropped
    _email = field_validator("email", mode="before")(lambda v: (_lower_email(v) or None) if isinstance(v, str) else v)

    @field_validator("message")
    @classmethod
    def _real_message(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 3:
            raise ValueError("Write a few words first.")
        return v


# ── Study space (hackathon-works): My Subjects, My Work, Focus, paper scores ──
_GRADE = r"^(A\*|[A-EU])$"
_TASK_KINDS = r"^(homework|test|exam|revision)$"


class StudentSubjectCreate(BaseModel):
    code: str = Field(..., pattern=r"^\d{4}$")
    exam_date: Optional[date] = None
    current_grade: Optional[str] = Field(None, pattern=_GRADE)
    target_grade: Optional[str] = Field(None, pattern=_GRADE)


class StudentSubjectUpdate(BaseModel):
    exam_date: Optional[date] = None
    current_grade: Optional[str] = Field(None, pattern=_GRADE)
    target_grade: Optional[str] = Field(None, pattern=_GRADE)


class TaskCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    kind: str = Field("homework", pattern=_TASK_KINDS)
    subject_code: Optional[str] = Field(None, pattern=r"^\d{4}$")
    due_date: Optional[date] = None
    notes: str = Field("", max_length=2000)

    @field_validator("title")
    @classmethod
    def _title(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Give the task a name.")
        return v


class TaskUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    kind: Optional[str] = Field(None, pattern=_TASK_KINDS)
    subject_code: Optional[str] = Field(None, pattern=r"^\d{4}$")
    due_date: Optional[date] = None
    notes: Optional[str] = Field(None, max_length=2000)
    done: Optional[bool] = None


class FocusStartRequest(BaseModel):
    subject_code: Optional[str] = Field(None, pattern=r"^\d{4}$")
    task_id: Optional[int] = None
    planned_minutes: int = Field(25, ge=5, le=120)


class FocusFinishRequest(BaseModel):
    minutes: int = Field(..., ge=0, le=180)


class PlannerRequest(BaseModel):
    minutes: int = Field(60)
    day: Optional[str] = Field(None, max_length=10)   # the student's own date, YYYY-MM-DD

    @field_validator("minutes")
    @classmethod
    def _budget(cls, v):
        if v not in (30, 60, 90, 120):
            raise ValueError("minutes must be 30, 60, 90 or 120")
        return v


class PaperScoreCreate(BaseModel):
    paper_file: str = Field(..., max_length=80)
    marks: int = Field(..., ge=0, le=500)
    total: int = Field(..., ge=1, le=500)
    sat_on: Optional[date] = None
    source: str = Field("logged", pattern=r"^(logged|scripted)$")
