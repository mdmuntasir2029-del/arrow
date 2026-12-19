import asyncio
import hashlib
import json
import logging
import os
import re
import secrets
import time
from datetime import datetime, timedelta, timezone
import httpx
from fastapi import Response as FastAPIResponse
from fastapi.responses import HTMLResponse, PlainTextResponse
from html import escape as html_escape, unescape as html_unescape
from fastapi import FastAPI, Depends, File, Form, Request, UploadFile, HTTPException, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from sqlalchemy.orm import Session
from typing import Dict, List, Optional

logger = logging.getLogger(__name__)

from app.core.database import get_db, Base, engine, DATABASE_URL, SessionLocal
from app.models import Subject, SubjectStats, UniversityEntry, User, ActivityLog, QsUniversity, Scholarship, MockQuestion, AcademicRecord, SavedResult, ScholarshipReminder, MigrationFlag, DeletedAccount, FeedbackMessage, GradesCommentaryCache
from app.models import StudentSubject, Task, FocusSession, PaperScore, GuardianLink, GuardianInvite
from app.services import study_service
from app.services import planner_service
from app.services import progress_service
from app.services import grade_service
from app.services import guardian_service
from app.schemas import FeedbackRequest, DeleteAccountRequest, GuardianLinkRequest, DemoSignInRequest
from app.schemas import (StudentSubjectCreate, StudentSubjectUpdate, TaskCreate, TaskUpdate, FocusStartRequest,
                         FocusFinishRequest, PaperScoreCreate, PlannerRequest)
from app.schemas import (
    SubjectSchema, SubjectStatsSchema, RecommendationRequest,
    RecommendationResponse, DiagnosticResult,
    UniversityEntrySchema, UniversityEntryCreate,
    RegisterRequest, LoginRequest, LoginOtpRequiredResponse, LoginVerifyRequest, AuthResponse,
    ForgotPasswordRequest, ResetPasswordRequest, UpdateProfileRequest,
    AdminSetPasswordRequest, AnalyticsEventRequest, VisitBucket, VisitSeries, VisitAnalyticsResponse,
    ChatRequest, ChatResponse,
    QsUniversityListResponse,
    QsCountryCount,
    NotesQuestionsResult, NotesAnswerCheckRequest, NotesAnswerCheckResult,
    ScholarshipSchema, ScholarshipMatchRequest, ScholarshipMatchResponse,
    MockSubjectInfo, MockStartRequest, MockStartResponse, MockSubmitRequest, MockSubmitResponse,
    MockPerformanceResponse, MockFlashcardQuestion, MockWeaknessTestRequest,
    MockQuestionSchema, MockQuestionCreate, MockQuestionBulkImportRequest, MockQuestionBulkImportResult, MockQuestionBulkDeleteResult, MockQuestionParsePreview, MockQuestionPreview,
    MockCategoryRenameRequest, MockCategoryRenameResult,
    AcademicRecordItem, AcademicProfileResponse, AcademicProfileReplaceRequest,
    ShareResponse, SharedResultResponse, SavedResultListItem, OverviewResponse, GradesOverviewResponse,
    NotesQuizSaveRequest, NotesQuizSaveResponse,
    ScholarshipReminderCreate, ScholarshipReminderSchema,
)
from app.services.recommendation import get_recommendations_workflow
from app.services.ocr_service import parse_transcript_with_llm, diagnose_handwritten_script_with_llm, NoHandwritingDetectedError, OcrFallbackTriggered
from app.services.notes_service import generate_questions_from_notes, check_short_answer, NoHandwritingDetectedError as NoNotesHandwritingDetectedError
from app.services.chat_service import chat_with_llm
from app.services.scholarship_service import match_scholarships
from app.services.mock_test_service import list_mock_subjects, list_mock_bank_subjects, start_mock_test, submit_mock_test, get_performance_summary, get_topical_flashcards, generate_weakness_test
from app.services.auth_service import end_all_sessions, hash_password, verify_password, create_token, get_current_user, get_optional_user, get_current_token, revoke_token
from app.services.ai_quota_service import ai_quota, quota_use
from app.services.email_service import send_otp_email, send_login_otp_email, send_register_otp_email, send_email, build_scholarship_reminder_message, EmailDeliveryError
from app.services.results_service import save_result, replace_result, get_latest_result, list_results
from app.services.grades_overview_service import get_grades_overview, commentary_due
from app.services.mock_question_import_service import parse_mock_questions_from_file

# In-memory OTP store: email → {code, expires_at_unix, attempts_left}
_otp_store: dict = {}
OTP_MAX_ATTEMPTS = 5

# Separate store for sign-in 2FA codes (kept apart from the password-reset
# store above so the two flows can never collide if a user triggers both).
_login_otp_store: dict = {}
# Sign-ups waiting for their emailed code: nothing is created (and no address taken) until it's entered.
_register_otp_store: dict = {}
LOGIN_OTP_TTL_SECONDS = 600  # 10 minutes

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
UPLOAD_TOO_LARGE_DETAIL = "File must be no higher than 10 MB."

# hackathon-works only: auraboy161@gmail.com is the demo student here, so it isn't an admin on this branch
# (judges would see an Admin Panel in a student's app). staging and main keep it.
ADMIN_EMAILS = frozenset({"mdmuntasir.2029@gmail.com"})


def _is_admin(user: User) -> bool:
    """An admin address the owner has proved with an emailed code: registering an admin address isn't enough."""
    return bool(user) and (user.email or "").lower() in ADMIN_EMAILS and bool(getattr(user, "email_verified", False))


def verify_admin_user(current_user: User = Depends(get_current_user)) -> User:
    if not _is_admin(current_user):
        raise HTTPException(status_code=403, detail="Admin access denied.")
    return current_user

def _client_ip(request: Request) -> str:
    """The visitor's address for rate limits. Behind Railway's proxy every request comes from the proxy, which
    appends the real address to X-Forwarded-For; the last entry is the one the proxy added (earlier ones can be
    typed by the client), so that's the one used."""
    fwd = request.headers.get("x-forwarded-for", "")
    if fwd:
        return fwd.split(",")[-1].strip() or get_remote_address(request)
    return get_remote_address(request)


limiter = Limiter(key_func=_client_ip)

# The interactive API docs are off unless ENABLE_API_DOCS is set (they listed every endpoint publicly).
_docs = bool(os.getenv("ENABLE_API_DOCS"))
app = FastAPI(
    title="Cambridge Advisor API",
    description="Backend API powering the Cambridge O/A Level Advisor",
    version="1.0.0",
    docs_url="/docs" if _docs else None,
    redoc_url="/redoc" if _docs else None,
    openapi_url="/openapi.json" if _docs else None,
)
app.state.limiter = limiter
async def _too_many_tries(request: Request, exc: RateLimitExceeded):
    """The per-address limits (sign-in, sign-up, codes, past papers): a plain sentence the pages can show."""
    return JSONResponse(status_code=429, headers={"Retry-After": "60"},
                        content={"detail": "Too many tries in a short time. Wait a minute, then try again."})


app.add_exception_handler(RateLimitExceeded, _too_many_tries)


def _verdict_only(request: Request):
    """The hidden advice tools' API routes answer 404 on the live site, as if they didn't exist
    (_verdict_tools_on is defined further down; it's looked up when a request comes in)."""
    if not _verdict_tools_on(request):
        raise HTTPException(status_code=404, detail="Not Found")


# Saved results that belong to the hidden tools: their share links are 404 on the live site too.
_VERDICT_RESULT_KINDS = {"recommendation", "university_check", "scholarship_match"}


@app.exception_handler(RequestValidationError)
async def _validation_exception_handler(request: Request, exc: RequestValidationError):
    """Flattens Pydantic's structured validation errors into one plain-text message
    (e.g. password policy failures), instead of the default list-of-objects `detail`."""
    messages = [err.get("msg", "Invalid input") for err in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": "; ".join(messages)})

def _run_column_migrations():
    from sqlalchemy import text
    pg = DATABASE_URL.startswith("postgresql")
    stmts = (
        [
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS country VARCHAR(100)",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS city VARCHAR(100)",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_banned BOOLEAN NOT NULL DEFAULT FALSE",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT FALSE",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS tokens_valid_after INTEGER",
            "ALTER TABLE university_entries ADD COLUMN IF NOT EXISTS website_url VARCHAR(500)",
            "ALTER TABLE university_entries ADD COLUMN IF NOT EXISTS admission VARCHAR(30) NOT NULL DEFAULT 'subjects'",
            "ALTER TABLE university_entries ADD COLUMN IF NOT EXISTS source_url VARCHAR(500)",
            "ALTER TABLE university_entries ADD COLUMN IF NOT EXISTS typical_offer VARCHAR(12)",
            "ALTER TABLE university_entries ADD COLUMN IF NOT EXISTS tests_json TEXT NOT NULL DEFAULT '[]'",
            "ALTER TABLE university_entries ADD COLUMN IF NOT EXISTS offer_note TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE scholarships ADD COLUMN IF NOT EXISTS deadline_note TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE scholarships ADD COLUMN IF NOT EXISTS deadline_date TIMESTAMPTZ",
            "ALTER TABLE mock_questions ADD COLUMN IF NOT EXISTS chapter VARCHAR(150) NOT NULL DEFAULT ''",
            "ALTER TABLE mock_questions ADD COLUMN IF NOT EXISTS kind VARCHAR(20) NOT NULL DEFAULT 'topical'",
            "ALTER TABLE mock_questions ADD COLUMN IF NOT EXISTS owner_user_id INTEGER",
            "ALTER TABLE activity_logs ADD COLUMN IF NOT EXISTS visitor_id VARCHAR(64)",
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'student'",
            "ALTER TABLE mock_questions ADD COLUMN IF NOT EXISTS difficulty INTEGER NOT NULL DEFAULT 1",
            "CREATE INDEX IF NOT EXISTS ix_activity_logs_visitor_id ON activity_logs (visitor_id)",
        ]
        if pg
        else [
            "ALTER TABLE users ADD COLUMN country TEXT",
            "ALTER TABLE users ADD COLUMN city TEXT",
            "ALTER TABLE users ADD COLUMN is_banned INTEGER NOT NULL DEFAULT 0",
            "ALTER TABLE users ADD COLUMN is_suspended INTEGER NOT NULL DEFAULT 0",
            "ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0",
            "ALTER TABLE users ADD COLUMN tokens_valid_after INTEGER",
            "ALTER TABLE university_entries ADD COLUMN website_url TEXT",
            "ALTER TABLE university_entries ADD COLUMN admission TEXT NOT NULL DEFAULT 'subjects'",
            "ALTER TABLE university_entries ADD COLUMN source_url TEXT",
            "ALTER TABLE university_entries ADD COLUMN typical_offer TEXT",
            "ALTER TABLE university_entries ADD COLUMN tests_json TEXT NOT NULL DEFAULT '[]'",
            "ALTER TABLE university_entries ADD COLUMN offer_note TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE scholarships ADD COLUMN deadline_note TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE scholarships ADD COLUMN deadline_date TEXT",
            "ALTER TABLE mock_questions ADD COLUMN chapter TEXT NOT NULL DEFAULT ''",
            "ALTER TABLE mock_questions ADD COLUMN kind TEXT NOT NULL DEFAULT 'topical'",
            "ALTER TABLE mock_questions ADD COLUMN owner_user_id INTEGER",
            "ALTER TABLE activity_logs ADD COLUMN visitor_id TEXT",
            "ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'student'",
            "ALTER TABLE mock_questions ADD COLUMN difficulty INTEGER NOT NULL DEFAULT 1",
            "CREATE INDEX IF NOT EXISTS ix_activity_logs_visitor_id ON activity_logs (visitor_id)",
        ]
    )
    with engine.connect() as conn:
        for stmt in stmts:
            try:
                conn.execute(text(stmt))
                conn.commit()
            except Exception:
                try:
                    conn.rollback()
                except Exception:
                    pass


def _run_data_migrations():
    """
    One-time data cleanups that can't be expressed as a column ALTER (see
    _run_column_migrations above). Each migration is guarded by a MigrationFlag
    row so it applies exactly once ever, no matter how many times the app
    restarts/redeploys.
    """
    db = SessionLocal()
    try:
        KEY = "clear_ambiguous_o_bucket_pre_bucket_split"
        if not db.query(MigrationFlag).filter(MigrationFlag.key == KEY).first():
            # Before AcademicRecord had separate "M"/"O"/"A" buckets, the O Level
            # Advisor's middle-school history and the A Level Advisor's O-Level
            # results shared one "O" bucket, and PUT /api/profile/academic
            # replaces a whole bucket at once — so whichever tab a student saved
            # last silently overwrote the other tab's data with its own subjects.
            # Any "O" row still dated from before this cleanup is therefore of
            # unknown/unreliable origin (could be either tab's data). They're
            # cleared once here; both tabs now write to their own bucket, so
            # trustworthy data reappears the next time each tab is saved.
            db.query(AcademicRecord).filter(AcademicRecord.level == "O").delete()
            db.add(MigrationFlag(key=KEY))
            db.commit()

        # Backfill "chapter" on existing mock questions seeded before that
        # column existed — naturally idempotent (the WHERE clause stops
        # matching once applied), so no MigrationFlag guard needed.
        db.query(MockQuestion).filter(
            MockQuestion.subject_code == "5054", MockQuestion.topic == "Measurement", MockQuestion.chapter == ""
        ).update({MockQuestion.chapter: "Measurement and Physical Quantities"})
        db.commit()

        # Split Physics 5054's catch-all "General" bucket (chapter == "") into
        # the two real syllabus chapters its topics actually belong to — the
        # AI-extraction imports that produced these rows predate the `chapter`
        # column, so every one of them fell into the "General" fallback in the
        # topic dropdown regardless of how narrow/specific its topic already
        # was. Idempotent for the same reason as the backfill above.
        PHYSICS_5054_CHAPTER_BY_TOPIC = {
            "Measurement and Physical Quantities": [
                "Choosing the Right Instrument", "Errors, Accuracy and Precision",
                "Measuring Volume and Small Lengths", "Prefixes and Unit Conversion",
                "SI Units and Base Quantities", "Scalars and Vectors",
                "Standard Form and Significant Figures", "Taking Readings and Zero Error",
                "Time, Period and the Simple Pendulum",
            ],
            "Motion": [
                "Acceleration", "Air Resistance and Terminal Velocity",
                "Calculating Speed and Average Speed", "Distance, Displacement, Speed and Velocity",
                "Distance–Time Graphs", "Free Fall", "Uniformly Accelerated Motion",
                "Velocity–Time Graphs",
            ],
        }
        for chapter, topics in PHYSICS_5054_CHAPTER_BY_TOPIC.items():
            db.query(MockQuestion).filter(
                MockQuestion.subject_code == "5054", MockQuestion.topic.in_(topics), MockQuestion.chapter == ""
            ).update({MockQuestion.chapter: chapter}, synchronize_session=False)
        db.commit()
    finally:
        db.close()


REMINDER_WINDOW_DAYS = 14
REMINDER_CHECK_INTERVAL_SECONDS = 24 * 3600


def _reminder_emails_on() -> bool:
    """Scholarship deadline reminders go out only where REMINDER_EMAILS=on, which is set on production alone.
    Staging, demo copies and local runs share real students' addresses only by accident (a copied database, a
    test account on a real address), so they never email a reminder."""
    return (os.getenv("REMINDER_EMAILS") or "").strip().lower() == "on"


def _as_aware_utc(dt: datetime) -> datetime:
    """SQLite drops tzinfo on read (Postgres doesn't) — normalize either case
    to an aware UTC datetime so comparisons never raise naive-vs-aware errors."""
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _check_and_send_scholarship_reminders() -> None:
    """
    Sends a reminder email for any opted-in scholarship whose deadline_date
    falls within REMINDER_WINDOW_DAYS and hasn't been sent yet. Reminders for
    deadlines that have already passed by the time we check are just marked
    sent (skipped) rather than emailed — nothing useful to remind about.
    """
    db = SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        window_end = now + timedelta(days=REMINDER_WINDOW_DAYS)
        due = (
            db.query(ScholarshipReminder, Scholarship, User)
            .join(Scholarship, ScholarshipReminder.scholarship_id == Scholarship.id)
            .join(User, ScholarshipReminder.user_id == User.id)
            .filter(ScholarshipReminder.sent_at.is_(None))
            .filter(Scholarship.deadline_date.isnot(None))
            .all()
        )
        due = [row for row in due if _as_aware_utc(row[1].deadline_date) <= window_end]
        for reminder, scholarship, user in due:
            if _as_aware_utc(scholarship.deadline_date) >= now:
                try:
                    deadline_label = scholarship.deadline_date.strftime("%d %B %Y")
                    subject, plain, html = build_scholarship_reminder_message(
                        scholarship.name, deadline_label, scholarship.official_url
                    )
                    send_email(user.email, subject, plain, html, log_label="Scholarship Reminder")
                except Exception as exc:
                    logger.warning(f"Could not send scholarship reminder to {user.email}: {exc}")
                    continue  # leave sent_at unset so it's retried on the next check
            reminder.sent_at = now
        if due:
            db.commit()
    finally:
        db.close()


async def _scholarship_reminder_loop() -> None:
    while True:
        try:
            _check_and_send_scholarship_reminders()
        except Exception:
            logger.error("Scholarship reminder check failed", exc_info=True)
        await asyncio.sleep(REMINDER_CHECK_INTERVAL_SECONDS)


@app.on_event("startup")
async def on_startup():
    from app.seed import seed_database
    # Migrations first so models with new columns can be queried during seeding.
    # For fresh installs the ALTER TABLEs fail silently (tables don't exist yet);
    # create_all inside seed_database() then builds them with the full schema.
    _run_column_migrations()
    seed_database()
    _run_data_migrations()
    # The hackathon demo environment (ARROW_ENV=demo) seeds its sample student once; elsewhere this does nothing.
    from app.demo_seed import seed_on_startup, hourly_reset_on
    seed_on_startup()
    if hourly_reset_on():
        asyncio.create_task(_demo_reset_loop())
    if _reminder_emails_on():
        asyncio.create_task(_scholarship_reminder_loop())
    else:
        logger.info("Scholarship reminder emails are off here (REMINDER_EMAILS is not 'on').")

# CORS — pinned to the actual frontend origins (production + local dev), not a wildcard.
# The frontend is normally served from the same origin as this API, so this mostly matters
# for local development against a deployed backend or vice versa.
ALLOWED_ORIGINS = [
    "https://myarrow.study",
    "https://www.myarrow.study",
    "https://arrow-production-a2fd.up.railway.app",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
]
@app.middleware("http")
async def _www_to_bare_domain(request: Request, call_next):
    """www.myarrow.study sends every request on to myarrow.study, path and query kept. The browser keeps a
    sign-in, theme and answer pads per exact address, so one address means one set of them; it also gives
    search engines a single site. 301 for page loads, 308 for anything else so a POST stays a POST."""
    host = (request.headers.get("host") or "").lower()
    if host.startswith("www."):
        from fastapi.responses import RedirectResponse
        target = f"https://{host[4:]}{request.url.path}" + (f"?{request.url.query}" if request.url.query else "")
        return RedirectResponse(target, status_code=301 if request.method in ("GET", "HEAD") else 308)
    return await call_next(request)


@app.middleware("http")
async def _security_headers(request: Request, call_next):
    """Standard protective headers on every response. Arrow's pages may frame only themselves."""
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(self), microphone=(), geolocation=()")
    if request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https":
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000")
    if (response.headers.get("content-type") or "").startswith("text/html"):
        response.headers.setdefault("Content-Security-Policy", _CSP)
    path = request.url.path
    if response.status_code == 200 and path.startswith(_STATIC_PREFIXES) and "cache-control" not in response.headers:
        # A versioned file (?v=N) never changes under its address; anything else is checked again within the hour.
        response.headers["Cache-Control"] = ("public, max-age=31536000, immutable" if "v=" in request.url.query
                                             else "public, max-age=3600")
    return response


# What Arrow's pages may load: its own files, the Google fonts, the two script CDNs the app shell names (icons,
# charts, image export, flags), images from anywhere (flags, uploads shown as blob: previews), and Google's
# document viewer in a frame (past papers). Inline scripts and style attributes are part of the pages.
_CSP = "; ".join((
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://unpkg.com https://cdn.jsdelivr.net",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob:",
    "connect-src 'self'",
    "frame-src https://docs.google.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
))
_STATIC_PREFIXES = ("/css/", "/js/", "/fonts/", "/img/", "/assets/")


@app.middleware("http")
async def _ai_request_state(request: Request, call_next):
    """Opens the per-request note the AI services use to say a fallback answered (see ai_quota_service)."""
    from app.services.ai_quota_service import begin_request_state, end_request_state
    token = begin_request_state()
    try:
        return await call_next(request)
    finally:
        end_request_state(token)


app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pathlib import Path

# Resolve project root (one level up from backend/)
PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
FRONTEND_DIR = PROJECT_ROOT / "frontend"

# Ensure database tables exist
Base.metadata.create_all(bind=engine)


@app.get("/api/subjects", response_model=List[SubjectSchema])
def get_subjects(level: Optional[str] = None, db: Session = Depends(get_db)):
    """
    Fetches subjects. Pass ?level=O for O Level only, ?level=A for A Level only.
    Omit to get all subjects.
    """
    q = db.query(Subject)
    if level:
        q = q.filter(Subject.level == level.upper())
    return q.all()

@app.get("/api/stats", response_model=List[SubjectStatsSchema], dependencies=[Depends(_verdict_only)])
def get_stats(
    subject_code: Optional[str] = None,
    region: str = "Global",
    db: Session = Depends(get_db)
):
    """
    Fetches historical grade threshold statistics and entries.
    Can be filtered by subject and geographical region.
    """
    query = db.query(SubjectStats).filter(SubjectStats.region == region)
    if subject_code:
        query = query.filter(SubjectStats.subject_code == subject_code)
    
    stats = query.order_by(SubjectStats.year.asc()).all()
    return stats

@app.post("/api/parser/transcript", dependencies=[Depends(_verdict_only)])
async def upload_transcript(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _: User = Depends(ai_quota("transcript")),
):
    """
    Extracts grades and subject entities from uploaded transcripts (PDFs/Images).
    """
    if not file.content_type.startswith("image/") and file.content_type != "application/pdf":
        raise HTTPException(status_code=400, detail="Only image and PDF files are supported.")
        
    try:
        contents = await file.read()
        if len(contents) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail=UPLOAD_TOO_LARGE_DETAIL)
        parsed_grades, confidence = parse_transcript_with_llm(contents, file.filename, content_type=file.content_type)
        return {
            "success": True,
            "filename": file.filename,
            "parsed_subjects": parsed_grades,
            "confidence": confidence
        }
    except OcrFallbackTriggered as ocr:
        return {
            "success": True,
            "filename": file.filename,
            "parsed_subjects": {},
            "confidence": 0.0,
            "ocr_fallback": True,
            "raw_text": ocr.raw_text,
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Transcript processing failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Arrow couldn't read this result sheet. Try again, or upload a sharper photo or PDF.")

@app.post("/api/parser/diagnostics", response_model=DiagnosticResult)
async def upload_diagnostics(
    file: UploadFile = File(...),
    board_system: str = Form("cambridge_ol"),
    subject_hint: str = Form(""),
    mark_scheme: Optional[UploadFile] = File(None),
    mark_scheme_file: str = Form(""),
    question_paper_file: str = Form(""),
    question_ref: str = Form(""),
    from_answer_pad: bool = Form(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(ai_quota("scripted")),
):
    """
    Ingests handwritten marked script pages (image or PDF) and parses structural
    keyword gaps vs. core conceptual errors.
    board_system: cambridge_ol | cambridge_al
    subject_hint: subject name, e.g. "Physics 5054"
    mark_scheme: optional photo/scan/PDF of the official mark scheme for this
    question/paper — when present, the model grades against it directly instead
    of relying only on its own general subject knowledge.
    mark_scheme_file: or a PapaCambridge mark scheme's file name (9702_s23_ms_22.pdf), sent by Past Papers'
    "Mark my answer to this paper". The AI service fetches it from PapaCambridge; Arrow never downloads it.
    question_paper_file / question_ref: from Past Papers' answer pad, the question paper (fetched the same way)
    and the question the answer is for. from_answer_pad: the page was written on screen, not photographed.
    """
    is_pdf = file.content_type == "application/pdf"
    if not (is_pdf or file.content_type.startswith("image/")):
        raise HTTPException(status_code=400, detail="Please upload a photo/image or PDF of the handwritten script.")

    mark_scheme_bytes = None
    if mark_scheme is not None:
        if not (mark_scheme.content_type == "application/pdf" or mark_scheme.content_type.startswith("image/")):
            raise HTTPException(status_code=400, detail="Please upload a photo/image or PDF of the mark scheme.")
        mark_scheme_bytes = await mark_scheme.read()
        if len(mark_scheme_bytes) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail=UPLOAD_TOO_LARGE_DETAIL)

    mark_scheme_url = None
    if mark_scheme_bytes is None and mark_scheme_file:
        if not _MARK_SCHEME_FILE_RE.fullmatch(mark_scheme_file):
            raise HTTPException(status_code=400, detail="That mark scheme can't be used. Add it as a file instead.")
        mark_scheme_url = f"{PAST_PAPER_BASE_URL}/{mark_scheme_file}"

    question_paper_url = None
    if question_paper_file:
        if not _QUESTION_PAPER_FILE_RE.fullmatch(question_paper_file):
            raise HTTPException(status_code=400, detail="That question paper can't be used. Mark the answer without it.")
        question_paper_url = f"{PAST_PAPER_BASE_URL}/{question_paper_file}"
    question_ref = question_ref.strip()
    if question_ref and not _QUESTION_REF_RE.fullmatch(question_ref):
        raise HTTPException(status_code=400, detail="Write the question number as it's printed, such as 3(b).")

    contents = await file.read()
    if not contents:
        raise HTTPException(status_code=400, detail="This file is empty. Add the photo or PDF of the page again.")
    try:
        if len(contents) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail=UPLOAD_TOO_LARGE_DETAIL)
        analysis = diagnose_handwritten_script_with_llm(
            contents, file.filename, db=db,
            board_system=board_system, subject_hint=subject_hint,
            content_type=file.content_type,
            mark_scheme_bytes=mark_scheme_bytes,
            mark_scheme_filename=mark_scheme.filename if mark_scheme else None,
            mark_scheme_content_type=mark_scheme.content_type if mark_scheme else None,
            mark_scheme_url=mark_scheme_url,
            question_paper_url=question_paper_url,
            question_ref=question_ref,
            from_answer_pad=from_answer_pad,
        )
        return analysis
    except NoHandwritingDetectedError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except OcrFallbackTriggered as ocr:
        return DiagnosticResult(ocr_fallback=True, raw_text=ocr.raw_text)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Script diagnosis failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Arrow couldn't mark this script just now. Try again in a minute, or upload a sharper photo or PDF.")


@app.post("/api/notes/generate-questions", response_model=NotesQuestionsResult)
async def generate_questions(
    files: List[UploadFile] = File(...),
    subject_hint: str = Form(""),
    count: int = Form(8),
    _: User = Depends(ai_quota("notes_quiz")),
):
    """
    Reads one or more photographed or scanned/PDF pages of handwritten study
    notes and generates original practice questions (MCQ + short answer)
    covering that material.
    """
    if len(files) > 4:
        raise HTTPException(status_code=400, detail="Please upload at most 4 pages of notes at a time.")
    for f in files:
        if not (f.content_type == "application/pdf" or f.content_type.startswith("image/")):
            raise HTTPException(status_code=400, detail="Please upload photos/images or PDFs of your handwritten notes.")

    try:
        images = [(await f.read(), f.filename, f.content_type) for f in files]
        for contents, _, _ in images:
            if len(contents) > MAX_UPLOAD_BYTES:
                raise HTTPException(status_code=413, detail=UPLOAD_TOO_LARGE_DETAIL)
        result = generate_questions_from_notes(images, subject_hint=subject_hint, count=count)
        return result
    except NoNotesHandwritingDetectedError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except OcrFallbackTriggered as ocr:
        return NotesQuestionsResult(ocr_fallback=True, raw_text=ocr.raw_text)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Notes question generation failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Arrow couldn't write questions from these notes just now. Try again in a minute.")


@app.post("/api/notes/check-answer", response_model=NotesAnswerCheckResult)
def check_notes_answer(request: NotesAnswerCheckRequest, _: User = Depends(ai_quota("notes_answer_check"))):
    """Grades a student's typed short-answer response against the question's model answer, via Llama."""
    try:
        result = check_short_answer(
            request.question_text, request.correct_answer, request.explanation, request.student_answer,
        )
        return result
    except Exception as e:
        logger.error(f"Answer check failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Arrow couldn't check this answer just now. Try again in a minute.")


@app.post("/api/notes/save-quiz", response_model=NotesQuizSaveResponse)
def save_notes_quiz(body: NotesQuizSaveRequest, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """
    Persists the current notes-quiz session (questions + the student's answers/
    verdicts so far) so it can be reviewed later from the Profile page. Called
    after each answer is checked — updates the same row (via saved_result_id)
    instead of creating a new one each time, so nothing is lost even if the
    student doesn't finish every question.
    """
    payload = {"topic_summary": body.topic_summary, "questions": body.questions}
    if body.saved_result_id:
        row = db.query(SavedResult).filter(
            SavedResult.id == body.saved_result_id,
            SavedResult.user_id == current_user.id,
            SavedResult.kind == "notes_quiz",
        ).first()
        if row:
            row.payload_json = json.dumps(payload)
            db.commit()
            return NotesQuizSaveResponse(saved_result_id=row.id)
    saved = save_result(db, current_user.id, "notes_quiz", payload)
    return NotesQuizSaveResponse(saved_result_id=saved.id)


@app.get("/api/notes/quiz-history", response_model=List[SavedResultListItem])
def get_notes_quiz_history(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Past notes-quiz attempts for the current user, most recent first."""
    rows = list_results(db, current_user.id, "notes_quiz")
    return [
        SavedResultListItem(
            id=r.id, kind=r.kind, payload=json.loads(r.payload_json),
            share_slug=r.share_slug, created_at=r.created_at.isoformat() if r.created_at else None,
        )
        for r in rows
    ]


@app.get("/api/overview", response_model=OverviewResponse)
def get_overview(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Latest snapshot of each key result kind, for the landing-page Overview tab."""
    def _item(kind: str):
        row = get_latest_result(db, current_user.id, kind)
        if not row:
            return None
        return SavedResultListItem(
            id=row.id, kind=row.kind, payload=json.loads(row.payload_json),
            share_slug=row.share_slug, created_at=row.created_at.isoformat() if row.created_at else None,
        )
    return OverviewResponse(
        recommendation=_item("recommendation"),
        mock_result=_item("mock_result"),
        scholarship_match=_item("scholarship_match"),
    )


# ── Mock Tests (real Cambridge O Level past-paper question bank) ───────────────
@app.get("/api/mocktests/availability")
def get_mock_availability(db: Session = Depends(get_db)):
    """Public: which subjects have topical questions and which have mock papers, so the pages only offer what
    exists, signed in or out. Names and codes only."""
    short = lambda subjects: [{"subject_code": s.subject_code, "subject_name": s.subject_name} for s in subjects]
    return {"topical_subjects": short(list_mock_subjects(db, kind="topical")), "mock_subjects": short(list_mock_bank_subjects(db))}


@app.get("/api/mocktests/subjects", response_model=List[MockSubjectInfo])
def get_mock_subjects(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    """Lists O Level subjects with Topical Training content available, and their chapters/topics."""
    return list_mock_subjects(db, kind="topical")


@app.get("/api/mocktests/bank-subjects", response_model=List[MockSubjectInfo])
def get_mock_bank_subjects(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    """Lists O Level subjects with Mock Tests (randomized-only) content available."""
    return list_mock_bank_subjects(db)


@app.get("/api/mocktests/performance", response_model=MockPerformanceResponse)
def get_mock_performance(subject_code: Optional[str] = None, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Aggregate strengths/weaknesses by topic, built from every past mock-test attempt."""
    return get_performance_summary(db, current_user.id, subject_code)


@app.get("/api/mocktests/topical/flashcards", response_model=List[MockFlashcardQuestion])
def get_topical_flashcards_endpoint(
    subject_code: str, topic: str, question_type: str,
    db: Session = Depends(get_db), _: User = Depends(get_current_user),
):
    """One Topical Training tree leaf's flashcard deck (a topic's MCQ or Structured questions, answer key included)."""
    return get_topical_flashcards(db, subject_code, topic, question_type)


@app.post("/api/mocktests/weakness-test", response_model=MockStartResponse)
def generate_weakness_test_endpoint(request: MockWeaknessTestRequest, db: Session = Depends(get_db), current_user: User = Depends(ai_quota("weakness_test"))):
    try:
        return generate_weakness_test(db, current_user.id, request.subject_code, request.hard)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Weakness test generation failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Arrow couldn't build a weak-topic test just now. Try again in a minute.")


@app.post("/api/mocktests/start", response_model=MockStartResponse)
def start_mock(request: MockStartRequest, db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    try:
        return start_mock_test(request, db)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Mock test start failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Arrow couldn't start this mock paper. Try again in a minute.")


def _mock_marking_quota(request: MockSubmitRequest, response: FastAPIResponse, db: Session = Depends(get_db),
                        current_user: User = Depends(get_current_user)):
    """Multiple-choice answers are marked against the key, with no AI, so they never use the daily allowance;
    a submission with written answers (marked by the AI) does."""
    ids = [int(k) for k, a in request.answers.items() if str(k).isdigit() and (a or "").strip()]
    written = bool(ids) and db.query(MockQuestion.id).filter(MockQuestion.id.in_(ids), MockQuestion.question_type != "MCQ").first() is not None
    if written:
        yield from quota_use("mock_marking", response, current_user)
    else:
        yield current_user


@app.post("/api/mocktests/submit", response_model=MockSubmitResponse)
def submit_mock(request: MockSubmitRequest, db: Session = Depends(get_db), current_user: User = Depends(_mock_marking_quota)):
    if not any((a or "").strip() for a in request.answers.values()):
        raise HTTPException(status_code=400, detail="Answer at least one question before handing in.")
    try:
        response = submit_mock_test(request, db)
        try:
            payload = response.model_dump(exclude={"saved_result_id"})
            earlier = None
            if request.replaces_result_id:
                earlier = db.query(SavedResult).filter(SavedResult.id == request.replaces_result_id,
                                                       SavedResult.user_id == current_user.id,
                                                       SavedResult.kind == "mock_result").first()
            saved = replace_result(db, earlier, payload) if earlier else save_result(db, current_user.id, "mock_result", payload)
            response.saved_result_id = saved.id
        except Exception as exc:
            logger.warning(f"Could not save mock test result snapshot: {exc}")
        return response
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Mock test grading failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Arrow couldn't mark this mock paper just now. Your answers are still here; try again in a minute.")


def _recommend_quota(request: RecommendationRequest, response: FastAPIResponse,
                     current_user: Optional[User] = Depends(get_optional_user)):
    """University Checker (A Level grades in) has its own allowance, so checking universities never uses up the
    O and A Level Advisors' uses, or the other way round. University Checker needs an account; the advisors work
    signed out, on the same rules without the AI (so a signed-out student gets the same kind of answer)."""
    is_uc = request.level == "A" and any(re.fullmatch(r"9\d{3}", (k or "").strip()) for k in request.middle_school_history)
    if current_user is None:
        if is_uc:
            raise HTTPException(status_code=401, detail="Sign in to check universities.")
        yield (None, False)
        return
    gen = quota_use("university_check" if is_uc else "advisor", response, current_user)
    try:
        user = next(gen)
    except HTTPException as e:
        if e.status_code == 429 and not is_uc:
            response.headers["X-AI-Fallback"] = "limit"
            yield (current_user, False)
            return
        raise
    try:
        yield (user, True)
    except Exception as exc:
        try:
            gen.throw(exc)
        except StopIteration:
            pass
        raise
    else:
        try:
            next(gen)
        except StopIteration:
            pass


@app.post("/api/recommend", response_model=RecommendationResponse, dependencies=[Depends(_verdict_only)])
def get_recommendation(
    request: RecommendationRequest,
    db: Session = Depends(get_db),
    auth: tuple = Depends(_recommend_quota),
):
    """
    Core recommendations engine matching input vectors to Cambridge paths.
    """
    current_user, use_ai = auth
    if not request.selected_subjects:
        raise HTTPException(status_code=400, detail="Choose at least one subject to check.")
    try:
        response = get_recommendations_workflow(request, db, use_ai=use_ai)
        if current_user is None:
            return response
        try:
            # University Checker results are their own kind, so they never replace an advisor's "last subject check".
            kind = "university_check" if response.university_guide else "recommendation"
            saved = save_result(db, current_user.id, kind, {**response.model_dump(exclude={"saved_result_id"}), "level": getattr(request, "level", None)})
            response.saved_result_id = saved.id
        except Exception as exc:
            logger.warning(f"Could not save recommendation snapshot: {exc}")
        return response
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Recommendation computation failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Recommendation computation failed. Please try again.")


# ── QS World University Rankings directory ─────────────────────────────────────
@app.get("/api/universities/names", dependencies=[Depends(_verdict_only)])
def university_names(career: str, country: str, db: Session = Depends(get_db)):
    """The universities University Checker has entries for in one subject area and country (its target list)."""
    from app.models import UniversityEntry
    rows = db.query(UniversityEntry.name).filter_by(career_track=career, destination=country).distinct().all()
    return sorted({r[0] for r in rows})


@app.get("/api/universities/pairs", dependencies=[Depends(_verdict_only)])
def university_pairs(db: Session = Depends(get_db)):
    """Which countries University Checker has checked entries for, by subject area, so the page offers only those."""
    from app.models import UniversityEntry
    pairs: Dict[str, List[str]] = {}
    for career, dest in db.query(UniversityEntry.career_track, UniversityEntry.destination).distinct().all():
        pairs.setdefault(career, []).append(dest)
    return {k: sorted(v) for k, v in pairs.items()}


@app.get("/api/universities/qs", response_model=QsUniversityListResponse, dependencies=[Depends(_verdict_only)])
def list_qs_universities(
    search: str = "",
    country: str = "",
    limit: int = 50,
    offset: int = 0,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """
    Searches the QS World University Rankings directory (real published rank,
    name and country for every ranked institution). `countries` always lists
    every country with its total institution count, for country-first browsing.
    `limit` is capped at 1600 — enough to fetch any single country's full list
    (the largest, United States, has 192) or every ranked institution at once
    ("View All Countries", 1,501 total) in one request.
    """
    from sqlalchemy import func

    q = db.query(QsUniversity)
    if search:
        q = q.filter(QsUniversity.name.ilike(f"%{search}%"))
    if country:
        q = q.filter(QsUniversity.country == country)
    total = q.count()
    rows = (
        q.order_by(QsUniversity.rank_sort.asc(), QsUniversity.name.asc())
        .offset(max(offset, 0))
        .limit(min(max(limit, 1), 1600))
        .all()
    )
    country_counts = (
        db.query(QsUniversity.country, func.count(QsUniversity.id))
        .group_by(QsUniversity.country)
        .order_by(QsUniversity.country.asc())
        .all()
    )
    countries = [QsCountryCount(country=c, count=n) for c, n in country_counts]
    return QsUniversityListResponse(total=total, results=rows, countries=countries)


# ── Past papers (link-out) ───────────────────────────────────────────────────
# Arrow hosts no papers: it builds the standard CAIE filename and links to
# PapaCambridge's copy. PapaCambridge 302s a missing file to its homepage
# instead of 404ing, so each link is checked (HEAD, no redirects) first.
PAST_PAPER_BASE_URL = "https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload"
# qp/ms/in/ci are per paper ("_22" = paper 2 variant 2, or "_2" for papers with no variants);
# er (examiner report) and gt (grade thresholds) cover the whole session.
# A mark scheme only: the one kind of past-paper file Scripted may be pointed at by name.
_MARK_SCHEME_FILE_RE = re.compile(r"\d{4}_[smw]\d{2}_ms_\d{1,2}\.pdf")
# A question paper: sent by the answer pad, so Scripted and Arrow AI can read the question being answered.
_QUESTION_PAPER_FILE_RE = re.compile(r"\d{4}_[smw]\d{2}_qp_\d{1,2}\.pdf")
# A question number as printed on a paper: 3, 3(b), 3(b)(ii), 12 a.
_QUESTION_REF_RE = re.compile(r"[0-9A-Za-z()., -]{1,20}")
_PAST_PAPER_FILE_RE = re.compile(r"^\d{4}_[smw]\d{2}_(?:(?:qp|ms|in|ci)_\d{1,2}|gt|er)\.pdf$")
_past_paper_cache: Dict[str, tuple] = {}  # filename → (available, checked_at_unix)
PAST_PAPER_CACHE_TTL_FOUND = 7 * 24 * 3600
PAST_PAPER_CACHE_TTL_MISSING = 3600  # newly released papers should show up within the hour


async def _past_paper_available(client: httpx.AsyncClient, filename: str) -> Optional[bool]:
    cached = _past_paper_cache.get(filename)
    if cached:
        available, checked_at = cached
        ttl = PAST_PAPER_CACHE_TTL_FOUND if available else PAST_PAPER_CACHE_TTL_MISSING
        if time.time() - checked_at < ttl:
            return available
    try:
        res = await client.head(f"{PAST_PAPER_BASE_URL}/{filename}")
    except httpx.HTTPError as exc:
        logger.warning(f"Past paper check failed for {filename}: {exc}")
        return None  # unknown — don't cache
    available = res.status_code == 200 and res.headers.get("content-type", "").startswith("application/pdf")
    _past_paper_cache[filename] = (available, time.time())
    return available


@app.get("/api/past-papers/check")
@limiter.limit("30/minute")
async def check_past_papers(request: Request, files: str):
    """files: comma-separated CAIE filenames, e.g. 9702_s23_qp_22.pdf,9702_s23_ms_22.pdf"""
    names = [f.strip() for f in files.split(",") if f.strip()]
    if not names or len(names) > 16 or not all(_PAST_PAPER_FILE_RE.match(n) for n in names):
        raise HTTPException(status_code=400, detail="Invalid past paper filename.")
    async with httpx.AsyncClient(timeout=8, follow_redirects=False, headers={"User-Agent": "Mozilla/5.0 (Arrow past-paper finder)"}) as client:
        results = await asyncio.gather(*(_past_paper_available(client, n) for n in names))
    return {
        "results": [
            {"file": n, "available": ok, "url": f"{PAST_PAPER_BASE_URL}/{n}"}
            for n, ok in zip(names, results)
        ]
    }


# Browsing many sessions at once reads PapaCambridge's listing pages instead of
# HEAD-checking every possible filename: level index → subject page (lists every
# session) → one page per session (lists every file). All three are cached.
PAST_PAPER_SITE = "https://pastpapers.papacambridge.com"
_PP_LEVEL_INDEX = {"O": "o-level", "A": "as-and-a-level"}
_PP_SESSION_WORDS = {"may-june": "s", "jun": "s", "june": "s", "oct-nov": "w", "nov": "w", "feb-march": "m", "march": "m", "mar": "m"}
PAST_PAPER_MAX_SESSIONS = 36  # e.g. 12 years × 3 sessions per request
_pp_page_cache: Dict[str, tuple] = {}  # url → (parsed result, fetched_at_unix)


async def _pp_fetch_cached(client: httpx.AsyncClient, url: str, ttl: int, parse):
    cached = _pp_page_cache.get(url)
    if cached and time.time() - cached[1] < ttl:
        return cached[0]
    res = await client.get(url)
    res.raise_for_status()
    parsed = parse(res.text)
    _pp_page_cache[url] = (parsed, time.time())
    return parsed


async def _pp_subject_sessions(client: httpx.AsyncClient, level: str, code: str) -> Dict[tuple, str]:
    """(year, session letter) → session page path, for one subject."""
    prefix = _PP_LEVEL_INDEX[level]
    slugs = await _pp_fetch_cached(
        client, f"{PAST_PAPER_SITE}/papers/caie/{prefix}", 24 * 3600,
        lambda html: {m.group(2): m.group(1) for m in re.finditer(rf'papers/caie/({prefix}-[a-z0-9-]+-(\d{{4}}))"', html)},
    )
    slug = slugs.get(code)
    if not slug:
        return {}

    def parse_sessions(html: str) -> Dict[tuple, str]:
        out = {}
        for m in re.finditer(rf'papers/caie/({re.escape(slug)}-(\d{{4}})-([a-z-]+))"', html):
            letter = _PP_SESSION_WORDS.get(m.group(3))
            if letter:
                out[(int(m.group(2)), letter)] = m.group(1)
        return out

    return await _pp_fetch_cached(client, f"{PAST_PAPER_SITE}/papers/caie/{slug}", 12 * 3600, parse_sessions)


@app.get("/api/past-papers/browse")
@limiter.limit("20/minute")
async def browse_past_papers(request: Request, level: str, code: str, years: str, sessions: str = "s,w,m"):
    """Every file PapaCambridge lists for one subject across the ticked years × sessions."""
    this_year = datetime.now(timezone.utc).year
    try:
        year_list = sorted({int(y) for y in years.split(",") if y.strip()}, reverse=True)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid years.")
    session_list = [s for s in "swm" if s in set(sessions.split(","))]
    if (level not in _PP_LEVEL_INDEX or not re.fullmatch(r"\d{4}", code) or not year_list or not session_list
            or any(y < 2002 or y > this_year for y in year_list)
            or len(year_list) * len(session_list) > PAST_PAPER_MAX_SESSIONS):
        raise HTTPException(status_code=400, detail="Invalid past paper filters.")

    # PapaCambridge writes the path URL-encoded ("...%2Fupload%2F9702_s22_qp_22.pdf"), so a word boundary before the
    # code never matches (the "F" of %2F is a letter): only a digit right before it rules a match out.
    file_re = re.compile(rf"(?<!\d)({code}_[smw]\d{{2}}_(?:(?:qp|ms|in|ci)_\d{{1,2}}|gt|er)\.pdf)")
    async with httpx.AsyncClient(timeout=15, headers={"User-Agent": "Mozilla/5.0 (Arrow past-paper finder)"}) as client:
        try:
            session_pages = await _pp_subject_sessions(client, level, code)
        except httpx.HTTPError as exc:
            logger.warning(f"Past paper index fetch failed for {level} {code}: {exc}")
            raise HTTPException(status_code=502, detail="Couldn't reach the past paper archive. Please try again.")
        wanted = [(y, s) for y in year_list for s in session_list if (y, s) in session_pages]
        sem = asyncio.Semaphore(6)

        async def files_for(year: int, sess: str):
            # Old sessions never change; recent ones can still gain files (e.g. late examiner reports)
            ttl = 30 * 24 * 3600 if year < this_year - 1 else 12 * 3600
            async with sem:
                try:
                    return await _pp_fetch_cached(
                        client, f"{PAST_PAPER_SITE}/papers/caie/{session_pages[(year, sess)]}", ttl,
                        lambda html: sorted(set(file_re.findall(html))),
                    )
                except httpx.HTTPError as exc:
                    logger.warning(f"Past paper session fetch failed for {code} {sess}{year}: {exc}")
                    return None

        listings = await asyncio.gather(*(files_for(y, s) for y, s in wanted))

    return {
        "base_url": PAST_PAPER_BASE_URL,
        "indexed": bool(session_pages),
        "sessions": [
            {"year": y, "session": s, "files": files, "error": files is None}
            for (y, s), files in zip(wanted, listings)
        ],
    }


# ── Scholarship finder ───────────────────────────────────────────────────────
@app.get("/api/scholarships", response_model=List[ScholarshipSchema], dependencies=[Depends(_verdict_only)])
def list_scholarships(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    """Full directory of the real, named undergraduate scholarships used as grounding data for matching."""
    rows = db.query(Scholarship).order_by(Scholarship.name.asc()).all()
    return [ScholarshipSchema(**{**{c.name: getattr(s, c.name) for c in Scholarship.__table__.columns},
                                 "deadline_date": s.deadline_date.date().isoformat() if s.deadline_date else None}) for s in rows]


@app.post("/api/scholarships/match", response_model=ScholarshipMatchResponse, dependencies=[Depends(_verdict_only)])
def match_scholarships_endpoint(
    request: ScholarshipMatchRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(ai_quota("scholarship_match")),
):
    """Ranks the scholarship directory against a student's profile (nationality, career track, academic
    strength, ECAs, financial need) using Llama, with a match rationale per scholarship."""
    try:
        response = match_scholarships(request, db)
        try:
            if any(m.fit_score for m in response.matches):   # only a real ranking becomes "your matches"
                save_result(db, current_user.id, "scholarship_match", response.model_dump())
        except Exception as exc:
            logger.warning(f"Could not save scholarship match snapshot: {exc}")
        return response
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Scholarship matching failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Scholarship matching failed. Please try again.")


@app.post("/api/scholarships/{scholarship_id}/remind", response_model=ScholarshipReminderSchema, status_code=201, dependencies=[Depends(_verdict_only)])
def create_scholarship_reminder(scholarship_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    scholarship = db.query(Scholarship).filter(Scholarship.id == scholarship_id).first()
    if not scholarship:
        raise HTTPException(status_code=404, detail="Scholarship not found")
    if not scholarship.deadline_date:
        raise HTTPException(status_code=400, detail="This scholarship doesn't have a confirmed deadline date to remind you about.")

    existing = db.query(ScholarshipReminder).filter(
        ScholarshipReminder.user_id == current_user.id,
        ScholarshipReminder.scholarship_id == scholarship_id,
    ).first()
    reminder = existing or ScholarshipReminder(user_id=current_user.id, scholarship_id=scholarship_id)
    if not existing:
        db.add(reminder)
        db.commit()
        db.refresh(reminder)
    return ScholarshipReminderSchema(
        id=reminder.id, scholarship_id=scholarship.id, scholarship_name=scholarship.name,
        deadline_date=scholarship.deadline_date.isoformat(),
        sent_at=reminder.sent_at.isoformat() if reminder.sent_at else None,
    )


@app.delete("/api/scholarships/{scholarship_id}/remind", status_code=204)
def delete_scholarship_reminder(scholarship_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    db.query(ScholarshipReminder).filter(
        ScholarshipReminder.user_id == current_user.id,
        ScholarshipReminder.scholarship_id == scholarship_id,
    ).delete(synchronize_session=False)
    db.commit()


@app.get("/api/scholarships/reminders", response_model=List[ScholarshipReminderSchema], dependencies=[Depends(_verdict_only)])
def list_scholarship_reminders(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rows = (
        db.query(ScholarshipReminder, Scholarship)
        .join(Scholarship, ScholarshipReminder.scholarship_id == Scholarship.id)
        .filter(ScholarshipReminder.user_id == current_user.id)
        .all()
    )
    return [
        ScholarshipReminderSchema(
            id=reminder.id, scholarship_id=scholarship.id, scholarship_name=scholarship.name,
            deadline_date=scholarship.deadline_date.isoformat() if scholarship.deadline_date else None,
            sent_at=reminder.sent_at.isoformat() if reminder.sent_at else None,
        )
        for reminder, scholarship in rows
    ]


# ── Auth ──────────────────────────────────────────────────────────────────────
def _user_by_email(db: Session, email: str):
    """Case-insensitive, so accounts created before emails were lower-cased are still found."""
    from sqlalchemy import func
    return db.query(User).filter(func.lower(User.email) == (email or "").strip().lower()).first()


async def _demo_reset_loop():
    """Hackathon demo (DEMO_HOURLY_RESET=on): puts the sample accounts back to the seed at the top of every hour."""
    from app.demo_seed import reset_now
    while True:
        now = time.time()
        await asyncio.sleep(3600 - now % 3600 + 5)
        await asyncio.to_thread(reset_now)


def _no_signup_in_demo():
    """The hackathon demo has sample accounts only (the rules allow no real names): no new accounts there."""
    from app.demo_seed import demo_on
    if demo_on():
        raise HTTPException(status_code=403, detail="This demo uses sample accounts only. Use a sample account on the sign-in page.")


def _not_a_demo_account(user: User):
    from app.demo_seed import is_demo_account
    if is_demo_account(user):
        raise HTTPException(status_code=403, detail="The sample accounts can't be changed.")


@app.post("/api/auth/demo", response_model=AuthResponse)
@limiter.limit("30/minute")
def demo_sign_in(request: Request, body: DemoSignInRequest, db: Session = Depends(get_db)):
    """Hackathon demo only: signs in to the sample student or the sample parent with one click. Nothing else."""
    from app.demo_seed import demo_on, demo_emails
    email = demo_emails().get(body.who) if demo_on() else None
    user = _user_by_email(db, email) if email else None
    if not user:
        raise HTTPException(status_code=404, detail="Not found")
    return AuthResponse(token=create_token(user.id), name=user.name, email=user.email, is_admin=_is_admin(user),
                        role=user.role or "student")


@app.post("/api/auth/register", response_model=LoginOtpRequiredResponse)
@limiter.limit("5/hour")
def register(request: Request, body: RegisterRequest, db: Session = Depends(get_db)):
    """Step 1 of creating an account: email a 6-digit code to the address. The account is created, and a token
    issued, only by /api/auth/register/verify, so nobody can take an address they can't read."""
    _no_signup_in_demo()
    if _user_by_email(db, body.email):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    code = f"{secrets.randbelow(1_000_000):06d}"
    _register_otp_store[body.email] = {
        "code": code, "expires_at": time.time() + LOGIN_OTP_TTL_SECONDS, "attempts_left": OTP_MAX_ATTEMPTS,
        "name": body.name, "password_hash": hash_password(body.password),
        "country": body.country or None, "city": body.city or None, "role": body.role,
    }
    try:
        send_register_otp_email(body.email, code)
    except EmailDeliveryError as exc:
        logger.error(f"Sign-up OTP email network failure: {exc}")
        raise HTTPException(status_code=503, detail="We couldn't reach the email server due to a network issue. Please try again in a few minutes.")
    except Exception as exc:
        logger.warning(f"Sign-up OTP email send failed: {exc}")
    return LoginOtpRequiredResponse(email=body.email)


@app.post("/api/auth/register/verify", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
def register_verify(request: Request, body: LoginVerifyRequest, db: Session = Depends(get_db)):
    """Step 2 of creating an account: the emailed code. Only this creates the account and issues a token."""
    _no_signup_in_demo()
    entry = _register_otp_store.get(body.email)
    if not entry or time.time() > entry["expires_at"]:
        raise HTTPException(status_code=400, detail="Invalid or expired code. Please create your account again to get a new code.")
    if entry["code"] != body.code:
        entry["attempts_left"] -= 1
        if entry["attempts_left"] <= 0:
            _register_otp_store.pop(body.email, None)
            raise HTTPException(status_code=400, detail="Too many incorrect attempts. Please create your account again to get a new code.")
        raise HTTPException(status_code=400, detail="Incorrect code. Please try again.")
    if _user_by_email(db, body.email):
        _register_otp_store.pop(body.email, None)
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    user = User(name=entry["name"], email=body.email, password_hash=entry["password_hash"],
                country=entry["country"], city=entry["city"], email_verified=True,
                role=entry.get("role") or "student")
    db.add(user)
    db.commit()
    db.refresh(user)
    _register_otp_store.pop(body.email, None)
    return AuthResponse(token=create_token(user.id), name=user.name, email=user.email, is_admin=_is_admin(user), role=user.role or "student")


@app.post("/api/auth/login", response_model=LoginOtpRequiredResponse)
@limiter.limit("10/minute")
def login(request: Request, body: LoginRequest, db: Session = Depends(get_db)):
    """
    Step 1 of sign-in: verify the password, then email a 6-digit code instead
    of issuing a token directly — every account requires this second step
    (see /api/auth/login/verify). Re-submitting here (e.g. a "resend code"
    click) generates and emails a fresh code, overwriting any pending one.
    """
    user = _user_by_email(db, body.email)
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Incorrect email or password.")
    if user.is_banned:
        raise HTTPException(status_code=403, detail="Your account has been banned.")
    if user.is_suspended:
        raise HTTPException(status_code=403, detail="Your account has been suspended. Please contact support.")

    code = f"{secrets.randbelow(1_000_000):06d}"
    _login_otp_store[body.email] = {
        "code": code,
        "expires_at": time.time() + LOGIN_OTP_TTL_SECONDS,
        "attempts_left": OTP_MAX_ATTEMPTS,
    }
    try:
        send_login_otp_email(body.email, code)
    except EmailDeliveryError as exc:
        logger.error(f"Login OTP email network failure: {exc}")
        raise HTTPException(
            status_code=503,
            detail="We couldn't reach the email server due to a network issue. Please try again in a few minutes.",
        )
    except Exception as exc:
        logger.warning(f"Login OTP email send failed: {exc}")
    return LoginOtpRequiredResponse(email=body.email)


@app.post("/api/auth/login/verify", response_model=AuthResponse)
@limiter.limit("10/minute")
def login_verify(request: Request, body: LoginVerifyRequest, db: Session = Depends(get_db)):
    """Step 2 of sign-in: the emailed code from /api/auth/login. Only this issues a token."""
    entry = _login_otp_store.get(body.email)
    if not entry or time.time() > entry["expires_at"]:
        raise HTTPException(status_code=400, detail="Invalid or expired code. Please sign in again to get a new code.")
    if entry["code"] != body.code:
        entry["attempts_left"] -= 1
        if entry["attempts_left"] <= 0:
            _login_otp_store.pop(body.email, None)
            raise HTTPException(status_code=400, detail="Too many incorrect attempts. Please sign in again to get a new code.")
        raise HTTPException(status_code=400, detail="Incorrect code. Please try again.")

    user = _user_by_email(db, body.email)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    # Re-check ban/suspend in case status changed between step 1 and step 2.
    if user.is_banned:
        raise HTTPException(status_code=403, detail="Your account has been banned.")
    if user.is_suspended:
        raise HTTPException(status_code=403, detail="Your account has been suspended. Please contact support.")

    _login_otp_store.pop(body.email, None)
    if not user.email_verified:   # the code proves the address
        user.email_verified = True
        db.commit()
    return AuthResponse(token=create_token(user.id), name=user.name, email=user.email, is_admin=_is_admin(user), role=user.role or "student")


@app.get("/api/auth/me", response_model=AuthResponse)
def me(current_user: User = Depends(get_current_user)):
    return AuthResponse(token="", name=current_user.name, email=current_user.email, is_admin=_is_admin(current_user),
                        role=current_user.role or "student")


@app.post("/api/auth/logout")
def logout(token: str = Depends(get_current_token), _: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Revokes the current token immediately, instead of leaving it valid until its natural expiry."""
    revoke_token(token, db)
    return {"message": "Signed out."}


@app.put("/api/auth/profile")
def update_profile(body: UpdateProfileRequest, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Updates the current user's own name and country/city. A field left out is left as it is."""
    _not_a_demo_account(current_user)
    if body.name is not None:
        current_user.name = body.name
    if body.country is not None:
        current_user.country = body.country.strip() or None
    if body.city is not None:
        current_user.city = body.city.strip() or None
    db.commit()
    return {"message": "Profile updated.", "name": current_user.name, "country": current_user.country or "", "city": current_user.city or ""}


@app.delete("/api/auth/account")
@limiter.limit("10/hour")
def delete_own_account(request: Request, body: DeleteAccountRequest, token: str = Depends(get_current_token),
                       db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """A student deletes their own account and everything tied to it, after giving their password again."""
    _not_a_demo_account(current_user)
    if not verify_password(body.password, current_user.password_hash):
        raise HTTPException(status_code=403, detail="That password isn't right.")
    if (current_user.email or "").lower() in ADMIN_EMAILS:
        raise HTTPException(status_code=400, detail="Admin accounts can't be deleted here.")
    revoke_token(token, db)
    _erase_user(db, current_user, deleted_by="the account holder")
    return {"message": "Your account has been deleted."}


# ── Persistent academic profile ─────────────────────────────────────────────────
# Three genuinely separate buckets, keyed by AcademicRecord.level:
#   "M" — pre-O-Level / middle-school history (O Level Advisor's own bucket)
#   "O" — completed O-Level results (A Level Advisor's own bucket)
#   "A" — completed A-Level results (University Checker's own bucket)
# These used to share "O" between M and O-Level-results, which meant editing one
# tab's grades silently overwrote what another tab showed — split apart per
# explicit user feedback that this was wrong, not the intended design.
# M/O/A: Cambridge (middle school, O Level, A Level). Rows saved under an older level are left out of every read.
ACADEMIC_PROFILE_LEVELS = ("M", "O", "A")


@app.get("/api/profile/academic", response_model=AcademicProfileResponse)
def get_academic_profile(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Returns the user's saved subject+grade records across all three buckets,
    entered once and reused across the O/A Level Advisors and University Checker."""
    records = db.query(AcademicRecord).filter(AcademicRecord.user_id == current_user.id,
                                              AcademicRecord.level.in_(ACADEMIC_PROFILE_LEVELS)).all()
    return AcademicProfileResponse(records=[
        AcademicRecordItem(level=r.level, subject_name=r.subject_name, subject_code=r.subject_code, grade=r.grade)
        for r in records
    ])


@app.put("/api/profile/academic", response_model=AcademicProfileResponse)
def replace_academic_profile(body: AcademicProfileReplaceRequest, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    """Replaces the records for just one bucket — scoped so saving from one tab
    can't touch either of the other two buckets' data."""
    if body.level not in ACADEMIC_PROFILE_LEVELS:
        raise HTTPException(status_code=400, detail=f'level must be one of {ACADEMIC_PROFILE_LEVELS}')
    db.query(AcademicRecord).filter(
        AcademicRecord.user_id == current_user.id, AcademicRecord.level == body.level
    ).delete(synchronize_session=False)
    for item in body.records:
        db.add(AcademicRecord(
            user_id=current_user.id,
            level=body.level,
            subject_name=item.subject_name.strip(),
            subject_code=item.subject_code,
            grade=item.grade,
        ))
    db.commit()
    records = db.query(AcademicRecord).filter(AcademicRecord.user_id == current_user.id,
                                              AcademicRecord.level.in_(ACADEMIC_PROFILE_LEVELS)).all()
    return AcademicProfileResponse(records=[
        AcademicRecordItem(level=r.level, subject_name=r.subject_name, subject_code=r.subject_code, grade=r.grade)
        for r in records
    ])


def _grades_overview_quota(response: FastAPIResponse, db: Session = Depends(get_db),
                           current_user: User = Depends(get_current_user)):
    """Opening the overview uses the allowance only when the AI writes a new commentary (the grades changed).
    At the limit the grades still come back, without a new commentary."""
    if not commentary_due(db, current_user.id):
        yield (current_user, False)
        return
    gen = quota_use("grades_overview", response, current_user)
    try:
        user = next(gen)
    except HTTPException as e:
        if e.status_code == 429:
            yield (current_user, False)
            return
        raise
    try:
        yield (user, True)
    except Exception as exc:
        try:
            gen.throw(exc)
        except StopIteration:
            pass
        raise
    else:
        try:
            next(gen)
        except StopIteration:
            pass


@app.get("/api/profile/grades-overview", response_model=GradesOverviewResponse)
def get_grades_overview_endpoint(db: Session = Depends(get_db), auth: tuple = Depends(_grades_overview_quota)):
    """
    Read-only grade summary across all three buckets plus an AI commentary,
    regenerated only when the underlying grades have actually changed since
    the last generation (see grades_overview_service._fingerprint).
    """
    current_user, use_ai = auth
    result = get_grades_overview(db, current_user.id, use_ai=use_ai)
    return GradesOverviewResponse(**result)


# ── Saved results / share links ─────────────────────────────────────────────────
@app.post("/api/results/{result_id}/share", response_model=ShareResponse)
def share_result(result_id: int, request: Request, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    result = db.query(SavedResult).filter(SavedResult.id == result_id).first()
    if not result:
        raise HTTPException(status_code=404, detail="Result not found")
    if result.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="You don't own this result")
    if not result.share_slug:
        for _ in range(3):
            candidate = secrets.token_urlsafe(16)
            if not db.query(SavedResult).filter(SavedResult.share_slug == candidate).first():
                result.share_slug = candidate
                break
        db.commit()
        db.refresh(result)
    origin = str(request.base_url).rstrip("/")
    return ShareResponse(share_slug=result.share_slug, share_url=f"{origin}/share/{result.share_slug}")


@app.get("/api/share/{slug}", response_model=SharedResultResponse)
def get_shared_result(slug: str, request: Request, db: Session = Depends(get_db)):
    """Fully public, unauthenticated — anyone with the link can view this one
    snapshot. Deliberately excludes user_id/id from the response."""
    result = db.query(SavedResult).filter(SavedResult.share_slug == slug).first()
    if not result or (result.kind in _VERDICT_RESULT_KINDS and not _verdict_tools_on(request)):
        raise HTTPException(status_code=404, detail="Shared result not found")
    return SharedResultResponse(
        kind=result.kind,
        payload=json.loads(result.payload_json),
        created_at=result.created_at.isoformat() if result.created_at else None,
    )


@app.get("/share/{slug}")
def shared_result_page(slug: str, request: Request, db: Session = Depends(get_db)):
    """
    The human-facing public share URL — serves the SPA shell (same as
    read_root()) so the frontend's own router can detect the /share/{slug}
    path client-side and fetch /api/share/{slug} to render a compact,
    read-only view. Kept as a separate route/path from the JSON API above
    so opening the link in a browser shows a page, not raw JSON. A link to nothing gets the 404 page.
    """
    shared = db.query(SavedResult.kind).filter(SavedResult.share_slug == slug).first()
    if not shared or (shared.kind in _VERDICT_RESULT_KINDS and not _verdict_tools_on(request)):
        return _not_found_page()
    return _serve_app_shell(request)


@app.post("/api/auth/forgot-password")
@limiter.limit("5/hour")
def forgot_password(request: Request, body: ForgotPasswordRequest, db: Session = Depends(get_db)):
    from app.demo_seed import is_demo_account
    user = _user_by_email(db, body.email)
    if user and not is_demo_account(user):
        code = f"{secrets.randbelow(1_000_000):06d}"
        _otp_store[body.email] = {
            "code": code,
            "expires_at": time.time() + 900,  # 15-minute TTL
            "attempts_left": OTP_MAX_ATTEMPTS,
        }
        try:
            send_otp_email(body.email, code)
        except EmailDeliveryError as exc:
            logger.error(f"OTP email network failure: {exc}")
            raise HTTPException(
                status_code=503,
                detail="We couldn't reach the email server due to a network issue. Please try again in a few minutes.",
            )
        except Exception as exc:
            logger.warning(f"OTP email send failed: {exc}")
    # Always return 200 — don't reveal whether the email is registered
    return {"message": "If this email is registered, a reset code has been sent."}


@app.post("/api/auth/reset-password")
@limiter.limit("10/hour")
def reset_password(request: Request, body: ResetPasswordRequest, db: Session = Depends(get_db)):
    entry = _otp_store.get(body.email)
    if not entry or time.time() > entry["expires_at"]:
        raise HTTPException(status_code=400, detail="Invalid or expired code. Please request a new one.")
    if entry["code"] != body.code:
        entry["attempts_left"] -= 1
        if entry["attempts_left"] <= 0:
            _otp_store.pop(body.email, None)
            raise HTTPException(status_code=400, detail="Too many incorrect attempts. Please request a new code.")
        raise HTTPException(status_code=400, detail="Invalid or expired code. Please request a new one.")
    user = _user_by_email(db, body.email)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    user.password_hash = hash_password(body.new_password)
    user.email_verified = True   # the reset code proves the address
    end_all_sessions(user)  # whoever knew the old password shouldn't stay signed in
    db.commit()
    _otp_store.pop(body.email, None)
    _login_otp_store.pop(body.email, None)
    return {"message": "Password updated successfully."}


# ── Admin: Users list ─────────────────────────────────────────────────────────
@app.get("/admin/users")
def list_users(db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    users = db.query(User).order_by(User.id.asc()).all()
    return [
        {
            "id": u.id,
            "name": u.name,
            "email": u.email,
            "country": u.country or "",
            "city": u.city or "",
            "is_banned": bool(u.is_banned),
            "is_suspended": bool(u.is_suspended),
            "is_admin": _is_admin(u),
            "created_at": u.created_at.isoformat() if u.created_at else None,
        }
        for u in users
    ]


def _refuse_for_admin_account(user: User, action: str):
    """Stops an admin locking themselves or the other admin out of the panel."""
    if (user.email or "").lower() in ADMIN_EMAILS:
        raise HTTPException(status_code=400, detail=f"Admin accounts can't be {action} from the admin panel.")


@app.post("/admin/users/{user_id}/ban")
def toggle_ban(user_id: int, db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if not user.is_banned:  # lifting a ban stays allowed, so an existing one can be undone
        _refuse_for_admin_account(user, "banned")
    user.is_banned = not user.is_banned
    if user.is_banned:
        user.is_suspended = False
    db.commit()
    return {"id": user.id, "is_banned": bool(user.is_banned), "is_suspended": bool(user.is_suspended)}


@app.post("/admin/users/{user_id}/suspend")
def toggle_suspend(user_id: int, db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.is_banned:
        raise HTTPException(status_code=400, detail="Cannot suspend a banned user. Unban first.")
    if not user.is_suspended:
        _refuse_for_admin_account(user, "suspended")
    user.is_suspended = not user.is_suspended
    db.commit()
    return {"id": user.id, "is_banned": bool(user.is_banned), "is_suspended": bool(user.is_suspended)}


@app.post("/admin/users/{user_id}/set-password")
def admin_set_password(user_id: int, body: AdminSetPasswordRequest, db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    # Admins use Forgot password, which needs access to their own inbox.
    _refuse_for_admin_account(user, "given a new password")
    user.password_hash = hash_password(body.new_password)
    end_all_sessions(user)
    db.commit()
    return {"message": "Password updated."}


@app.delete("/admin/users/{user_id}")
def delete_user(user_id: int, db: Session = Depends(get_db), admin: User = Depends(verify_admin_user)):
    """Permanently deletes a user and everything tied to them. Irreversible; the deletion itself is logged."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    _refuse_for_admin_account(user, "deleted")
    _erase_user(db, user, deleted_by=(admin.email or "").lower())
    return {"message": "User permanently deleted."}


def _erase_user(db: Session, user: User, deleted_by: str):
    """Deletes a user and every row that points at them, then logs the deletion, in one transaction.
    Each table is cleared explicitly: SQLite doesn't enforce ON DELETE CASCADE, and a student's weak-topic questions
    point at them with no cascade at all, which would make the delete fail on Postgres."""
    uid = user.id
    for model, column in ((ActivityLog, ActivityLog.user_id), (FeedbackMessage, FeedbackMessage.user_id),
                          (AcademicRecord, AcademicRecord.user_id), (SavedResult, SavedResult.user_id),
                          (ScholarshipReminder, ScholarshipReminder.user_id), (GradesCommentaryCache, GradesCommentaryCache.user_id),
                          (MockQuestion, MockQuestion.owner_user_id),
                          (StudentSubject, StudentSubject.user_id), (Task, Task.user_id),
                          (FocusSession, FocusSession.user_id), (PaperScore, PaperScore.user_id),
                          (GuardianLink, GuardianLink.guardian_id), (GuardianLink, GuardianLink.student_id),
                          (GuardianInvite, GuardianInvite.student_id)):
        db.query(model).filter(column == uid).delete(synchronize_session=False)
    db.add(DeletedAccount(former_user_id=uid, joined_at=user.created_at, deleted_by=deleted_by))
    db.delete(user)
    db.commit()


# ── Study space (hackathon-works): My Subjects, My Work, Focus Mode, paper scores ─
@app.get("/api/subjects/catalog")
def subjects_catalog():
    """Every Cambridge subject My Subjects accepts (public: the picker needs it before sign-in too)."""
    return study_service.catalog()


@app.get("/api/subjects/mine")
def my_subjects(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return study_service.list_subjects(db, current_user.id)


@app.post("/api/subjects/mine", status_code=201)
def add_my_subject(body: StudentSubjectCreate, db: Session = Depends(get_db),
                   current_user: User = Depends(get_current_user)):
    return study_service.add_subject(db, current_user.id, body.model_dump())


@app.patch("/api/subjects/mine/{code}")
def update_my_subject(code: str, body: StudentSubjectUpdate, db: Session = Depends(get_db),
                      current_user: User = Depends(get_current_user)):
    return study_service.update_subject(db, current_user.id, code, body.model_dump(exclude_unset=True))


@app.delete("/api/subjects/mine/{code}")
def remove_my_subject(code: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    study_service.remove_subject(db, current_user.id, code)
    return {"message": "Subject removed."}


@app.get("/api/tasks")
def my_tasks(include_done: bool = False, db: Session = Depends(get_db),
             current_user: User = Depends(get_current_user)):
    return study_service.list_tasks(db, current_user.id, include_done)


@app.post("/api/tasks", status_code=201)
def add_my_task(body: TaskCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return study_service.add_task(db, current_user.id, body.model_dump())


@app.patch("/api/tasks/{task_id}")
def update_my_task(task_id: int, body: TaskUpdate, db: Session = Depends(get_db),
                   current_user: User = Depends(get_current_user)):
    return study_service.update_task(db, current_user.id, task_id, body.model_dump(exclude_unset=True))


@app.delete("/api/tasks/{task_id}")
def remove_my_task(task_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    study_service.remove_task(db, current_user.id, task_id)
    return {"message": "Task deleted."}


@app.post("/api/focus", status_code=201)
def start_focus(body: FocusStartRequest, db: Session = Depends(get_db),
                current_user: User = Depends(get_current_user)):
    return study_service.start_focus(db, current_user.id, body.model_dump())


@app.post("/api/focus/{session_id}/finish")
def finish_focus(session_id: int, body: FocusFinishRequest, db: Session = Depends(get_db),
                 current_user: User = Depends(get_current_user)):
    return study_service.finish_focus(db, current_user.id, session_id, body.minutes)


@app.get("/api/focus")
def my_focus(days: int = 7, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return study_service.list_focus(db, current_user.id, max(1, min(days, 120)))


@app.get("/api/paper-scores")
def my_paper_scores(subject: Optional[str] = None, db: Session = Depends(get_db),
                    current_user: User = Depends(get_current_user)):
    return study_service.list_scores(db, current_user.id, subject)


@app.get("/api/paper-scores/paper")
def paper_score_facts(file: str, current_user: User = Depends(get_current_user)):
    """What Log my score needs about one question paper: its maximum mark, where Arrow can grade it."""
    m = study_service.PAPER_FILE_RE.match((file or "").strip().lower())
    if not m:
        raise HTTPException(422, "That isn't a question paper file name (like 5054_s23_qp_12.pdf).")
    total = grade_service.paper_maximum(m.group(1), m.group(2), m.group(3))
    return {"paper_file": m.group(0), "total": total, "graded": total is not None}


@app.post("/api/paper-scores", status_code=201)
def add_my_paper_score(body: PaperScoreCreate, db: Session = Depends(get_db),
                       current_user: User = Depends(get_current_user)):
    return study_service.add_score(db, current_user.id, body.model_dump())


@app.delete("/api/paper-scores/{score_id}")
def remove_my_paper_score(score_id: int, db: Session = Depends(get_db),
                          current_user: User = Depends(get_current_user)):
    study_service.remove_score(db, current_user.id, score_id)
    return {"message": "Score deleted."}


# ── Progress: charts and the Grade Tracker, in one call ──────────────────────
@app.get("/api/progress")
def get_my_progress(day: Optional[str] = None, db: Session = Depends(get_db),
                    current_user: User = Depends(get_current_user)):
    return progress_service.build(db, current_user.id, planner_service.resolve_day(day))


# ── Parent or teacher view (guardian_service): invite codes, links, read-only progress ──
@app.post("/api/guardian/invite")
def make_guardian_invite(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return guardian_service.make_invite(db, current_user)


@app.get("/api/guardian/sharing")
def get_my_sharing(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return guardian_service.list_guardians(db, current_user)


@app.post("/api/guardian/link")
@limiter.limit("10/minute")
def link_guardian(request: Request, body: GuardianLinkRequest, db: Session = Depends(get_db),
                  current_user: User = Depends(get_current_user)):
    return guardian_service.link(db, current_user, body.code)


@app.get("/api/guardian/students")
def get_my_students(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return guardian_service.list_students(db, current_user)


@app.get("/api/guardian/students/{student_id}/progress")
def get_student_progress(student_id: int, day: Optional[str] = None, db: Session = Depends(get_db),
                         current_user: User = Depends(get_current_user)):
    return guardian_service.student_view(db, current_user, student_id, planner_service.resolve_day(day))


@app.delete("/api/guardian/links/{link_id}", status_code=204)
def delete_guardian_link(link_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    guardian_service.remove_link(db, current_user, link_id)


# ── Today's plan: ranked in code, arranged by AI (planner_service) ────────────
@app.get("/api/planner/today")
def get_todays_plan(day: Optional[str] = None, db: Session = Depends(get_db),
                    current_user: User = Depends(get_current_user)):
    """Today's saved plan, or null. Reading it doesn't use the AI."""
    return {"plan": planner_service.get_plan(db, current_user.id, planner_service.resolve_day(day))}


@app.post("/api/planner/today")
def make_todays_plan(body: PlannerRequest, db: Session = Depends(get_db),
                     current_user: User = Depends(ai_quota("planner"))):
    """Makes (or remakes) today's plan for the minutes the student has."""
    return {"plan": planner_service.make_plan(db, current_user.id, body.minutes,
                                              planner_service.resolve_day(body.day))}


# ── Feedback: "Send us a message" in every footer ─────────────────────────────
@app.post("/api/feedback", status_code=201)
@limiter.limit("5/hour")
def send_feedback(request: Request, body: FeedbackRequest, db: Session = Depends(get_db),
                  current_user: Optional[User] = Depends(get_optional_user)):
    """Stores a message for the admin panel. Signed-in senders are known by their account; others may leave an
    email to be answered at. Nothing is emailed (email goes out only in the four approved cases)."""
    if body.website:   # the hidden field: only a bot fills it. Answer as if it worked, store nothing.
        return {"message": "Thanks, your message has been sent."}
    db.add(FeedbackMessage(
        user_id=current_user.id if current_user else None,
        reply_email=None if current_user else (body.email or None),
        message=body.message, page=(body.page or "")[:120] or None,
    ))
    db.commit()
    return {"message": "Thanks, your message has been sent."}


@app.get("/admin/feedback")
def list_feedback(db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    rows = (db.query(FeedbackMessage, User).outerjoin(User, FeedbackMessage.user_id == User.id)
            .order_by(FeedbackMessage.created_at.desc(), FeedbackMessage.id.desc()).limit(500).all())
    return [
        {
            "id": m.id, "message": m.message, "page": m.page, "is_read": bool(m.is_read),
            "created_at": m.created_at.isoformat() if m.created_at else None,
            "name": u.name if u else None, "email": u.email if u else m.reply_email, "signed_in": u is not None,
        }
        for m, u in rows
    ]


@app.patch("/admin/feedback/{message_id}")
def toggle_feedback_read(message_id: int, db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    m = db.query(FeedbackMessage).filter(FeedbackMessage.id == message_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Message not found")
    m.is_read = not m.is_read
    db.commit()
    return {"is_read": m.is_read}


@app.delete("/admin/feedback/{message_id}", status_code=204)
def delete_feedback(message_id: int, db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    m = db.query(FeedbackMessage).filter(FeedbackMessage.id == message_id).first()
    if not m:
        raise HTTPException(status_code=404, detail="Message not found")
    db.delete(m)
    db.commit()


@app.get("/admin/deleted-accounts")
def list_deleted_accounts(db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    rows = db.query(DeletedAccount).order_by(DeletedAccount.former_user_id.asc()).all()
    return [
        {
            "former_user_id": r.former_user_id,
            "joined_at": r.joined_at.isoformat() if r.joined_at else None,
            "deleted_at": r.deleted_at.isoformat() if r.deleted_at else None,
            "deleted_by": r.deleted_by,
        }
        for r in rows
    ]


@app.get("/admin/debug")
def admin_debug(_: None = Depends(verify_admin_user)):
    safe_url = DATABASE_URL
    # Mask password in connection string if present
    if "@" in safe_url:
        parts = safe_url.split("@")
        safe_url = "***@" + parts[-1]
    return {"db_url": safe_url, "otp_pending": len(_otp_store)}


# ── Admin: University CRUD ────────────────────────────────────────────────────
@app.get("/admin/universities", response_model=List[UniversityEntrySchema])
def list_universities(
    career_track: Optional[str] = None,
    destination: Optional[str] = None,
    db: Session = Depends(get_db),
    _: None = Depends(verify_admin_user),
):
    q = db.query(UniversityEntry)
    if career_track:
        q = q.filter(UniversityEntry.career_track == career_track)
    if destination:
        q = q.filter(UniversityEntry.destination == destination)
    return q.order_by(UniversityEntry.career_track, UniversityEntry.destination, UniversityEntry.id).all()


@app.get("/admin/universities/{entry_id}", response_model=UniversityEntrySchema)
def get_university(entry_id: int, db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    entry = db.query(UniversityEntry).filter(UniversityEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=404, detail="University entry not found")
    return entry


@app.post("/admin/universities", response_model=UniversityEntrySchema, status_code=201)
def create_university(body: UniversityEntryCreate, db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    entry = UniversityEntry(**body.model_dump())
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry


@app.put("/admin/universities/{entry_id}", response_model=UniversityEntrySchema)
def update_university(entry_id: int, body: UniversityEntryCreate, db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    entry = db.query(UniversityEntry).filter(UniversityEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=404, detail="University entry not found")
    for field, value in body.model_dump().items():
        setattr(entry, field, value)
    db.commit()
    db.refresh(entry)
    return entry


@app.delete("/admin/universities/{entry_id}", status_code=204)
def delete_university(entry_id: int, db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    entry = db.query(UniversityEntry).filter(UniversityEntry.id == entry_id).first()
    if not entry:
        raise HTTPException(status_code=404, detail="University entry not found")
    db.delete(entry)
    db.commit()


# ── Admin: Mock Question bank ───────────────────────────────────────────────────
@app.get("/admin/mock-questions", response_model=List[MockQuestionSchema])
def list_mock_questions(
    subject_code: Optional[str] = None,
    question_type: Optional[str] = None,
    db: Session = Depends(get_db),
    _: None = Depends(verify_admin_user),
):
    q = db.query(MockQuestion)
    if subject_code:
        q = q.filter(MockQuestion.subject_code == subject_code)
    if question_type:
        q = q.filter(MockQuestion.question_type == question_type)
    return q.order_by(MockQuestion.subject_code, MockQuestion.topic, MockQuestion.id).all()


@app.get("/admin/mock-questions/{question_id}", response_model=MockQuestionSchema)
def get_mock_question(question_id: int, db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    q = db.query(MockQuestion).filter(MockQuestion.id == question_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Mock question not found")
    return q


@app.post("/admin/mock-questions", response_model=MockQuestionSchema, status_code=201)
def create_mock_question(body: MockQuestionCreate, db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    if not db.query(Subject).filter(Subject.code == body.subject_code).first():
        raise HTTPException(status_code=400, detail=f"subject_code '{body.subject_code}' not found")
    q = MockQuestion(**body.model_dump())
    db.add(q)
    db.commit()
    db.refresh(q)
    return q


@app.put("/admin/mock-questions/rename", response_model=MockCategoryRenameResult)
def rename_mock_category(body: MockCategoryRenameRequest, db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    """
    Renames a chapter or topic across every question tagged with it, in one
    call — fixing a typo or reorganizing labels without deleting and
    re-uploading. Scoped to one subject+kind so it can never touch another
    bank; a topic rename is further scoped to its chapter (`body.chapter`)
    so it can't collide with a same-named topic under a different chapter.

    Registered BEFORE update_mock_question below — /admin/mock-questions/{question_id}
    would otherwise match "rename" as a question_id first (routes are matched
    in registration order) and 422 on failing to parse it as an int.
    """
    if body.kind not in ("topical", "mock", "weakness"):
        raise HTTPException(status_code=400, detail='kind must be "topical", "mock", or "weakness"')
    if body.scope not in ("chapter", "topic"):
        raise HTTPException(status_code=400, detail='scope must be "chapter" or "topic"')
    new_name = body.new_name.strip()
    if not new_name:
        raise HTTPException(status_code=400, detail="New name cannot be empty")

    q = db.query(MockQuestion).filter(MockQuestion.kind == body.kind, MockQuestion.subject_code == body.subject_code)
    if body.scope == "chapter":
        q = q.filter(MockQuestion.chapter == body.old_name)
        updated = q.update({MockQuestion.chapter: new_name}, synchronize_session=False)
    else:
        if not body.chapter:
            raise HTTPException(status_code=400, detail="chapter is required when renaming a topic")
        q = q.filter(MockQuestion.chapter == body.chapter, MockQuestion.topic == body.old_name)
        updated = q.update({MockQuestion.topic: new_name}, synchronize_session=False)
    db.commit()
    return MockCategoryRenameResult(updated=updated)


@app.put("/admin/mock-questions/{question_id}", response_model=MockQuestionSchema)
def update_mock_question(question_id: int, body: MockQuestionCreate, db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    q = db.query(MockQuestion).filter(MockQuestion.id == question_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Mock question not found")
    for field, value in body.model_dump().items():
        setattr(q, field, value)
    db.commit()
    db.refresh(q)
    return q


@app.delete("/admin/mock-questions/bulk", response_model=MockQuestionBulkDeleteResult)
def bulk_delete_mock_questions(
    kind: str, subject_code: Optional[str] = None, chapter: Optional[str] = None, topic: Optional[str] = None,
    db: Session = Depends(get_db), _: None = Depends(verify_admin_user),
):
    """
    Deletes a whole bank, or narrowed down to one subject/chapter/topic within
    it, in one call — e.g. clearing just one mistagged chapter out of Topical
    Training without wiping the rest. `kind` is required so this can never
    accidentally hit every bank at once; each further filter narrows it more
    (chapter/topic only make sense alongside subject_code, but aren't
    enforced together — an admin scoping by chapter name alone across every
    subject is a legitimate, if unusual, use case).

    Registered BEFORE delete_mock_question below — /admin/mock-questions/{question_id}
    would otherwise match "bulk" as a question_id first (routes are matched in
    registration order) and 422 on failing to parse it as an int.
    """
    if kind not in ("topical", "mock", "weakness"):
        raise HTTPException(status_code=400, detail='kind must be "topical", "mock", or "weakness"')
    q = db.query(MockQuestion).filter(MockQuestion.kind == kind)
    if subject_code:
        q = q.filter(MockQuestion.subject_code == subject_code)
    if chapter:
        q = q.filter(MockQuestion.chapter == chapter)
    if topic:
        q = q.filter(MockQuestion.topic == topic)
    deleted = q.delete(synchronize_session=False)
    db.commit()
    return MockQuestionBulkDeleteResult(deleted=deleted)


@app.delete("/admin/mock-questions/{question_id}", status_code=204)
def delete_mock_question(question_id: int, db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    q = db.query(MockQuestion).filter(MockQuestion.id == question_id).first()
    if not q:
        raise HTTPException(status_code=404, detail="Mock question not found")
    db.delete(q)
    db.commit()


def _question_key(text: str) -> str:
    """Compares questions ignoring case and spacing, which often differ between extractions."""
    return " ".join((text or "").split()).casefold()


def _existing_question_keys(db: Session, subject_code: str, kind: str) -> set:
    rows = db.query(MockQuestion.question_text).filter(MockQuestion.subject_code == subject_code, MockQuestion.kind == kind)
    return {_question_key(text) for (text,) in rows}


def _bulk_import_mock_questions(db: Session, questions: List[MockQuestionCreate]) -> MockQuestionBulkImportResult:
    """
    Shared row-validation + insert logic for importing mock questions, used by
    both the manual JSON bulk-import endpoint and the auto-extract-from-file
    endpoint. Valid rows are still inserted even if other rows in the same
    batch fail — errors are collected per row (1-based index) instead of
    aborting the whole import. A question the bank already has is skipped and
    counted, so importing the same file twice can't double it up.
    """
    valid_codes = {s.code for s in db.query(Subject.code).all()}
    seen: Dict[tuple, set] = {}
    duplicates = 0
    added = 0
    errors: List[str] = []
    for i, item in enumerate(questions, start=1):
        if item.subject_code not in valid_codes:
            errors.append(f"Row {i}: subject_code '{item.subject_code}' not found")
            continue
        if item.question_type == "MCQ":
            if not item.options_json:
                errors.append(f"Row {i}: MCQ questions require options_json")
                continue
            try:
                parsed_options = json.loads(item.options_json)
            except (TypeError, ValueError):
                errors.append(f"Row {i}: options_json is not valid JSON")
                continue
            options_json = json.dumps(parsed_options)
        else:
            options_json = None
        if item.marks <= 0:
            errors.append(f"Row {i}: marks must be greater than 0")
            continue
        bank = (item.subject_code, item.kind)
        if bank not in seen:
            seen[bank] = _existing_question_keys(db, *bank)
        key = _question_key(item.question_text)
        if key in seen[bank]:
            duplicates += 1
            continue
        seen[bank].add(key)
        db.add(MockQuestion(
            subject_code=item.subject_code,
            kind=item.kind,
            chapter=item.chapter,
            topic=item.topic,
            paper=item.paper,
            question_type=item.question_type,
            question_text=item.question_text,
            options_json=options_json,
            correct_answer=item.correct_answer,
            explanation=item.explanation,
            marks=item.marks,
            source=item.source,
        ))
        added += 1
    db.commit()
    return MockQuestionBulkImportResult(added=added, errors=errors, duplicates=duplicates)


@app.post("/admin/mock-questions/bulk", response_model=MockQuestionBulkImportResult)
def bulk_import_mock_questions(body: MockQuestionBulkImportRequest, db: Session = Depends(get_db), _: None = Depends(verify_admin_user)):
    """Lets an admin import a JSON array of questions straight into the MockQuestion bank without editing seed.py and redeploying."""
    return _bulk_import_mock_questions(db, body.questions)


@app.post("/admin/mock-questions/parse-file", response_model=MockQuestionParsePreview)
async def parse_mock_questions_file(
    file: UploadFile = File(...),
    subject_code: str = Form(...),
    kind: str = Form("topical"),
    paper: str = Form(""),
    source: str = Form(""),
    db: Session = Depends(get_db),
    _: None = Depends(verify_admin_user),
):
    """
    Lets an admin upload a past-paper PDF or plain text/Markdown file; Claude
    extracts its questions. Nothing is saved here: the admin reviews the preview
    (answers Claude worked out itself and duplicates are flagged) and sends the
    ones they keep to the bulk import endpoint.
    """
    ct = (file.content_type or "").lower()
    name = (file.filename or "").lower()
    is_pdf = ct == "application/pdf" or name.endswith(".pdf")
    is_text = ct in ("text/plain", "text/markdown", "text/x-markdown") or name.endswith((".md", ".markdown", ".txt"))
    if not (is_pdf or is_text):
        raise HTTPException(status_code=400, detail="Please upload a PDF, Markdown (.md), or plain text (.txt) file.")

    if not db.query(Subject.code).filter(Subject.code == subject_code).first():
        raise HTTPException(status_code=400, detail=f"Unknown subject_code '{subject_code}'.")

    contents = await file.read()
    if len(contents) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail=UPLOAD_TOO_LARGE_DETAIL)

    try:
        parsed = parse_mock_questions_from_file(contents, file.filename or "", file.content_type or "")
    except ValueError as e:
        # Specific, actionable failures (e.g. "too many questions to extract
        # in one go") — surface the real reason instead of a generic message.
        raise HTTPException(status_code=422, detail=str(e))
    except Exception as e:
        logger.error(f"Mock question file parsing failed: {e}", exc_info=True)
        # This endpoint is admin-only (verify_admin_user gates it above), so
        # it's safe to surface the real exception here rather than a generic
        # message — otherwise the only way to see why a specific file failed
        # is digging through server logs.
        raise HTTPException(status_code=500, detail=f"Could not parse questions from this file: {e}")

    questions: List[MockQuestionPreview] = []
    conversion_errors: List[str] = []
    for i, item in enumerate(parsed, start=1):
        try:
            questions.append(MockQuestionPreview(
                answer_from_ai=item.get("answer_source") != "document",
                subject_code=subject_code,
                kind=kind,
                chapter=item.get("chapter", ""),
                topic=item.get("topic", ""),
                paper=paper,
                question_type=item.get("question_type", "Structured"),
                question_text=item.get("question_text", ""),
                options_json=json.dumps(item["options"]) if item.get("options") else None,
                correct_answer=item.get("correct_answer", ""),
                explanation=item.get("explanation", ""),
                marks=item.get("marks", 1),
                source=source,
            ))
        except Exception:
            conversion_errors.append(f"Extracted question {i}: could not be converted to a valid question")

    seen = _existing_question_keys(db, subject_code, kind)
    for question in questions:
        key = _question_key(question.question_text)
        question.duplicate = key in seen
        seen.add(key)
    return MockQuestionParsePreview(questions=questions, errors=conversion_errors)


# ── Chat ──────────────────────────────────────────────────────────────────────
def _chat_student_context(db: Session, user: User) -> str:
    """A short summary of a student's own study data for the chat assistant: subjects and grades, the estimated
    range where Arrow has one, the weakest practice topics and the work due. Empty for a parent or teacher."""
    from datetime import timedelta
    from app.models import Task
    if (user.role or "student") != "student":
        return ""
    today = planner_service.resolve_day(None)
    data = progress_service.build(db, user.id, today)
    lines = []
    for s in data["tracker"]:
        part = f"- {s['name']} ({s['code']}): grade now {s['current_grade'] or 'not set'}, target {s['target_grade'] or 'not set'}"
        if s.get("exam_date"):
            part += f", exam on {s['exam_date']}"
        pred = s.get("predicted") or {}
        if pred.get("ready"):
            part += f"; estimated range {pred['text']} (Arrow's estimate from {pred['papers']} logged past papers, not a Cambridge prediction)"
        if s.get("latest"):
            p = s["latest"]
            part += f"; latest past paper {p.get('paper_file', '')}: {p.get('marks')}/{p.get('total')}" + (f", grade {p['grade']}" if p.get("grade") else "")
        lines.append(part)
    if lines:
        lines.insert(0, "Subjects:")
    from app.services.mock_test_service import WEAK_MIN_ANSWERS, WEAK_BELOW_PCT
    weak = [t for t in data["topics"] if t["attempts"] >= WEAK_MIN_ANSWERS and t["accuracy_pct"] < WEAK_BELOW_PCT]
    if data["topics"]:
        lines.append("Practice topics, weakest first (as Test Yourself shows them):")
        lines += [f"- {t['topic']} ({t['subject_code']}): {t['accuracy_pct']}% over {t['attempts']} answers"
                  + (" (weak)" if t in weak else "") for t in data["topics"][:8]]
    tasks = (db.query(Task).filter(Task.user_id == user.id, Task.done.is_(False), Task.due_date.isnot(None),
                                   Task.due_date <= today + timedelta(days=7)).order_by(Task.due_date).limit(10).all())
    if tasks:
        lines.append("Work not done, due by a week from today:")
        lines += [f"- {t.title} ({t.subject_code or 'no subject'}): due {t.due_date.isoformat()}"
                  + (" (overdue)" if t.due_date < today else "") for t in tasks]
    return "\n".join(lines)


@app.post("/api/chat", response_model=ChatResponse)
def chat(
    body: ChatRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(ai_quota("chat")),
):
    history = [{"role": t.role, "content": t.content} for t in body.history]
    image_png = None
    if body.image:
        import base64, binascii
        try:
            image_png = base64.b64decode(body.image, validate=True)
        except (binascii.Error, ValueError):
            raise HTTPException(status_code=400, detail="That picture of your working couldn't be read. Select it again.")
        if not image_png.startswith(b"\x89PNG\r\n\x1a\n") or len(image_png) > 2 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="That picture of your working couldn't be read. Select a smaller part.")
    paper_url = None
    if body.paper_file:
        if not _QUESTION_PAPER_FILE_RE.fullmatch(body.paper_file):
            raise HTTPException(status_code=400, detail="That question paper can't be used.")
        paper_url = f"{PAST_PAPER_BASE_URL}/{body.paper_file}"
    question = (body.question or "").strip()
    if question and not _QUESTION_REF_RE.fullmatch(question):
        raise HTTPException(status_code=400, detail="Write the question number as it's printed, such as 3(b).")
    try:
        student_context = _chat_student_context(db, current_user)
    except Exception:   # the assistant still answers without it
        logger.warning("Chat: couldn't build the student's summary", exc_info=True)
        student_context = ""
    reply = chat_with_llm(body.message, history, live_site=not _verdict_tools_on(request),
                          image_png=image_png, paper_url=paper_url, question=question, student_context=student_context)
    return ChatResponse(reply=reply)


# ── Analytics ─────────────────────────────────────────────────────────────────
@app.post("/api/analytics/event", status_code=204)
def log_analytics_event(
    body: AnalyticsEventRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    import json as _json
    entry = ActivityLog(
        user_id=current_user.id if current_user else None,
        event_type=body.event_type,
        event_data=_json.dumps(body.event_data) if body.event_data else None,
        country=current_user.country if current_user else None,
        city=current_user.city if current_user else None,
        visitor_id=body.visitor_id,
    )
    db.add(entry)
    db.commit()


# Whose activity counts as "admin" in the analytics (kept apart from real visitors).
# Separate from ADMIN_EMAILS, which controls who can open the admin panel.
VISIT_ADMIN_EMAILS = frozenset({
    "mdmuntasir.2029@gmail.com",
    "zamanmuhammadmuntasir@gmail.com",
    "auraboy161@gmail.com",
})


def _admin_activity_filter(db: Session):
    """
    SQL condition matching activity_logs rows that are the admin's own: logged
    while signed in as an admin, or from any browser (visitor_id) that has ever
    been signed in as one, so the admin's signed-out browsing counts too,
    retroactively. Rows from before visitor ids existed can only be matched by
    user_id.
    """
    from sqlalchemy import and_, or_, false
    admin_ids = [uid for (uid,) in db.query(User.id).filter(User.email.in_(VISIT_ADMIN_EMAILS)).all()]
    if not admin_ids:
        return false()
    admin_visitors = (
        db.query(ActivityLog.visitor_id)
        .filter(ActivityLog.user_id.in_(admin_ids), ActivityLog.visitor_id.isnot(None))
        .distinct()
    )
    # Explicit IS NOT NULL guards: for anonymous rows a bare IN would evaluate to NULL rather
    # than FALSE, and NOT(NULL) would silently drop them from the external count too.
    return or_(
        and_(ActivityLog.user_id.isnot(None), ActivityLog.user_id.in_(admin_ids)),
        and_(ActivityLog.visitor_id.isnot(None), ActivityLog.visitor_id.in_(admin_visitors)),
    )


# How raw analytics events read in the admin panel: event -> (feature as named in the
# nav, what its count means). A feature's total adds up its page opens and these actions.
_FEATURE_EVENTS = {
    "chat_message": ("Arrow AI Chat", "messages sent"),
    "script_upload": ("Scripted", "scripts uploaded"),
    "transcript_upload": ("O Level Advisor", "transcripts uploaded"),
    "notes_quiz_generated": ("Notes → Questions", "quizzes generated"),
    "past_paper_search": ("Past Papers", "searches"),
    "past_paper_browse": ("Past Papers", "browses"),
    "past_paper_view": ("Past Papers", "papers viewed"),
    "uni_checker_search": ("University Checker", "searches"),
    "mock_test_submitted": ("Test Yourself", "tests submitted"),
}
# Tab ids don't match the visible names (diagnostics is Scripted, for one).
_FEATURE_TABS = {
    "dashboard": "Subject Analytics",
    "subject-detail": "Subject Analytics",
    "advisor": "O Level Advisor",
    "al-advisor": "A Level Advisor",
    "diagnostics": "Scripted",
    "notes-quiz": "Notes → Questions",
    "past-papers": "Past Papers",
    "uni-checker": "University Checker",
    "scholarships": "Scholarship Finder",
    "mocktests": "Test Yourself",
}
# Not feature use. site_visit has its own card; uni_search is logged once per university in
# a result list, so it would inflate University Checker (it feeds Top Universities instead).
_NON_FEATURE_EVENTS = frozenset({"site_visit", "uni_search"})
_NON_FEATURE_TABS = frozenset({"home", "profile", "admin"})


def _feature_usage(event_counts, tab_visit_counts) -> list:
    """Group raw (event_type, n) and (tab_visit event_data, n) rows into named features, most used first."""
    import json as _json

    features: Dict[str, Dict[str, int]] = {}

    def add(feature: str, action: str, n: int):
        actions = features.setdefault(feature, {})
        actions[action] = actions.get(action, 0) + n

    for event, n in event_counts:
        if not event or event == "tab_visit" or event in _NON_FEATURE_EVENTS:
            continue
        # An event added later still shows up, just with a plainer name, until it's mapped above.
        feature, action = _FEATURE_EVENTS.get(event, (event.replace("_", " ").capitalize(), "uses"))
        add(feature, action, n)

    for data, n in tab_visit_counts:
        try:
            tab = _json.loads(data or "{}").get("detail")
        except Exception:
            continue
        if not tab or tab in _NON_FEATURE_TABS:
            continue
        add(_FEATURE_TABS.get(tab, str(tab).replace("-", " ").title()), "page opens", n)

    usage = [
        {
            "feature": feature,
            "count": sum(actions.values()),
            "breakdown": [
                {"action": a, "count": c}
                for a, c in sorted(actions.items(), key=lambda x: (-x[1], x[0]))
            ],
        }
        for feature, actions in features.items()
    ]
    return sorted(usage, key=lambda x: (-x["count"], x["feature"]))


@app.get("/admin/analytics")
def get_analytics_summary(
    db: Session = Depends(get_db),
    _: User = Depends(verify_admin_user),
):
    import json as _json
    from sqlalchemy import func, desc, not_

    is_admin = _admin_activity_filter(db)

    def summary(audience):
        feature_usage = (
            db.query(ActivityLog.event_type, func.count(ActivityLog.id).label("cnt"))
            .filter(audience)
            .group_by(ActivityLog.event_type)
            .order_by(desc("cnt"))
            .all()
        )
        # Grouped on the raw JSON, so one row per tab rather than one per visit.
        tab_visits = (
            db.query(ActivityLog.event_data, func.count(ActivityLog.id))
            .filter(audience, ActivityLog.event_type == "tab_visit")
            .group_by(ActivityLog.event_data)
            .all()
        )
        geo_dist = (
            db.query(ActivityLog.country, func.count(ActivityLog.id).label("cnt"))
            .filter(audience, ActivityLog.country.isnot(None))
            .group_by(ActivityLog.country)
            .order_by(desc("cnt"))
            .limit(30)
            .all()
        )
        uni_counts: dict = {}
        for (data,) in db.query(ActivityLog.event_data).filter(audience, ActivityLog.event_type == "uni_search").all():
            try:
                name = _json.loads(data or "{}").get("name", "")
                if name:
                    uni_counts[name] = uni_counts.get(name, 0) + 1
            except Exception:
                pass
        return {
            "total_events": db.query(func.count(ActivityLog.id)).filter(audience).scalar(),
            "feature_usage": _feature_usage(feature_usage, tab_visits),
            "geo_distribution": [{"country": c, "count": n} for c, n in geo_dist],
            "top_universities": sorted(
                [{"name": n, "count": c} for n, c in uni_counts.items()],
                key=lambda x: -x["count"],
            )[:20],
        }

    return {
        "external": summary(not_(is_admin)),
        "admin": summary(is_admin),
        "admin_accounts": sorted(VISIT_ADMIN_EMAILS),  # sent to admins only, so the page source doesn't list them
    }


@app.get("/admin/analytics/visits", response_model=VisitAnalyticsResponse)
def get_visit_analytics(db: Session = Depends(get_db), _: User = Depends(verify_admin_user)):
    """
    Daily (last 7 days) and weekly (last 8 weeks) pageview counts, from the
    'site_visit' event logged once per page load (frontend DOMContentLoaded) —
    distinct from 'tab_visit', which fires on every in-app tab switch and
    would otherwise wildly overcount actual visits.

    Split into external visitors and the admin's own visits (see
    _admin_activity_filter), so testing and browsing the site doesn't inflate
    the real numbers but is still visible.

    'site_visit' fires on every page load, so reloads count as visits. The unique
    figures count visitors once each: browsers signed in to the same account merge
    into one, and a browser that has never been signed in counts as one. Signed-out
    rows with no visitor_id can't be told apart and are left out of them.

    Bucketed in Python rather than a DB date-trunc function so this works
    identically on SQLite (dev) and Postgres (prod) without dialect-specific SQL.
    """
    from sqlalchemy import not_

    is_admin = _admin_activity_filter(db)
    cutoff = datetime.now(timezone.utc) - timedelta(weeks=8)
    today = datetime.now(timezone.utc).date()
    week_starts = [today - timedelta(days=today.weekday() + 7 * i) for i in range(7, -1, -1)]  # Monday-start weeks, oldest first

    # Which accounts each browser has been signed in to, from any event, so a visit made
    # signed out still counts towards the person who later signed in on that browser.
    accounts_by_browser: Dict[str, set] = {}
    for visitor_id, user_id in (
        db.query(ActivityLog.visitor_id, ActivityLog.user_id)
        .filter(ActivityLog.visitor_id.isnot(None), ActivityLog.user_id.isnot(None))
        .distinct()
    ):
        accounts_by_browser.setdefault(visitor_id, set()).add(user_id)

    def visitor_key(visitor_id, user_id) -> Optional[str]:
        """Who a visit belongs to, or None if it can't be told apart from any other."""
        if user_id:
            return f"user:{user_id}"
        accounts = accounts_by_browser.get(visitor_id, ())
        # A shared browser stays one visitor rather than being credited to any one account,
        # which also stops one school computer chaining its users together into one person.
        if len(accounts) == 1:
            return f"user:{next(iter(accounts))}"
        return f"browser:{visitor_id}" if visitor_id else None

    def series(audience) -> VisitSeries:
        rows = (
            db.query(ActivityLog.created_at, ActivityLog.visitor_id, ActivityLog.user_id)
            .filter(ActivityLog.event_type == "site_visit", audience)
            .all()
        )
        day_counts: Dict[str, int] = {(today - timedelta(days=i)).isoformat(): 0 for i in range(6, -1, -1)}
        week_counts: Dict[str, int] = {ws.isoformat(): 0 for ws in week_starts}
        day_visitors = {d: set() for d in day_counts}
        week_visitors = {w: set() for w in week_counts}
        recent_visitors = set()
        all_visitors = set()
        recent_visits = 0
        unattributed = 0
        for ts, visitor_id, user_id in rows:
            ts = ts if ts.tzinfo else ts.replace(tzinfo=timezone.utc)
            key = visitor_key(visitor_id, user_id)
            # A set can't hold "unknown", so these are kept apart and reported as a count.
            seen = {key} if key else set()
            if not key:
                unattributed += 1
            all_visitors |= seen
            if ts < cutoff:
                continue
            recent_visits += 1
            recent_visitors |= seen
            d = ts.date()
            if d.isoformat() in day_counts:
                day_counts[d.isoformat()] += 1
                day_visitors[d.isoformat()] |= seen
            wkey = (d - timedelta(days=d.weekday())).isoformat()  # Monday of that day's week
            if wkey in week_counts:
                week_counts[wkey] += 1
                week_visitors[wkey] |= seen
        return VisitSeries(
            daily=[VisitBucket(label=d, count=c, unique=len(day_visitors[d])) for d, c in day_counts.items()],
            # "%-d"/"%#d" (no leading zero) aren't portable across platforms, so build the day number directly
            weekly=[
                VisitBucket(label=f"Week of {datetime.fromisoformat(w).strftime('%b')} {datetime.fromisoformat(w).day}", count=c, unique=len(week_visitors[w]))
                for w, c in week_counts.items()
            ],
            visits_all_time=len(rows),
            unique_visitors_all_time=len(all_visitors),
            total_visits=recent_visits,
            unique_visitors=len(recent_visitors),
            visits_7d=sum(day_counts.values()),
            unique_visitors_7d=len(set().union(*day_visitors.values())),
            visits_unattributed=unattributed,
        )

    return VisitAnalyticsResponse(external=series(not_(is_admin)), admin=series(is_admin))


# ── Frontend ──────────────────────────────────────────────────────────────────
_NO_CACHE = {"Cache-Control": "no-cache, no-store, must-revalidate", "Pragma": "no-cache"}


# The advice tools (O Level and A Level Advisors, University Checker, Scholarship Finder) are being
# redesigned (owner, Nov 2026): they stay on staging and local runs, and are hidden on the live site. VERDICT_TOOLS
# ("on"/"off") overrides; otherwise they're on only for a staging or local address.
def _verdict_tools_on(request: Request) -> bool:
    # hackathon-works: the study space is the whole app, so the advice tools and Subject Analytics are hidden on
    # every address (staging and local runs too) unless VERDICT_TOOLS=on.
    return (os.getenv("VERDICT_TOOLS") or "").strip().lower() == "on"


# A page's <head> (description and share tags) can't be hidden with CSS, so where it names the hidden tools the
# live site is sent this wording instead. Visible copy uses data-verdict-tool / data-verdict-live pairs.
_LIVE_HEAD_TEXT = (
    ("practice on your weak topics, and advice on subjects, universities and scholarships.",
     "practice on your weak topics, and the results statistics for each subject."),
    ("Scripted, Past Papers, Notes to Questions, Test Yourself, Subject Analytics, the O Level and A Level Advisors, "
     "University Checker and Scholarship Finder, each running live.",
     "Scripted, Past Papers, Notes to Questions, Test Yourself and Subject Analytics, each running live."),
)


# The live site's own address. It's also reachable at its Railway address; canonical links, share tags, the
# sitemap and the structured data all name this one, so search engines list one Arrow, not two.
SITE_URL = (os.getenv("SITE_URL") or "https://myarrow.study").rstrip("/")


def _site_origin(request: Request) -> str:
    """The address to name in canonical links, share pictures and the sitemap: SITE_URL on the live site,
    otherwise this copy's own address (Railway's proxy sends it in X-Forwarded-Host / -Proto)."""
    if _search_indexable(request):
        return SITE_URL
    host = request.headers.get("x-forwarded-host") or request.headers.get("host") or "localhost"
    proto = request.headers.get("x-forwarded-proto") or request.url.scheme or "https"
    return f"{proto.split(',')[0].strip()}://{host.split(',')[0].strip()}"


def _search_indexable(request: Request) -> bool:
    """Only the live site goes in search results: staging and local runs are copies of it, so they answer
    with noindex and a robots.txt that shuts everything (SEARCH_INDEX=on/off overrides)."""
    setting = (os.getenv("SEARCH_INDEX") or "").strip().lower()
    if setting in ("on", "off"):
        return setting == "on"
    host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").lower()
    return not ("staging" in host or host.startswith(("localhost", "127.0.0.1", "testserver")))


# Every app page is the same file (index.html), so a crawler or a link preview that doesn't run app.js would see
# "Arrow" and an empty heading on all of them. Each path gets its own title (as app.js sets it), description
# and heading as it's served. Titles follow TAB_NAMES / TY_MODE_NAMES in app.js; keep them in step.
_APP_PAGE_HEAD = {
    "/today": ("Today", "Your study day for Cambridge O Level and A Level: what's due this week, a countdown to each exam and a plan for the time you have."),
    "/subjects": ("My Subjects", "Your Cambridge subjects in one place: exam dates, your grade now, your latest past-paper score and each subject's papers and practice."),
    "/work": ("My Work", "Homework, tests, exams and revision in one list, sorted by when they are due."),
    "/focus": ("Focus Mode", "A study timer for one subject or task at a time, with the minutes kept in your Progress and daily plan."),
    "/students": ("My students", "Follow your students' Cambridge grades, scores, work due and study time, read-only, once they share a code with you."),
    "/progress": ("Progress", "Your past-paper and practice scores over time, topic strength, study time, and a grade tracker for each Cambridge subject."),
    "/learning": ("My Learning", "Every Arrow study tool for each of your Cambridge subjects: past papers, practice questions, notes quizzes and answer marking."),
    "/past-papers": ("Past Papers", "Any Cambridge O Level or A Level past paper, found by its code or subject and opened beside its mark scheme. Free, no account needed."),
    "/subject-analytics": ("Subject Analytics", "Grade distributions and pass rates for Cambridge O Level and A Level subjects. Free, no account needed."),
    "/scripted": ("Scripted", "Photograph your answer to an exam question and see which marking points it earned and which it missed, checked against the mark scheme."),
    "/notes-to-questions": ("Notes → Questions", "Turn photos of your notes into a quiz, then answer it and get your short answers marked."),
    "/test-yourself": ("Test Yourself", "Topical questions and weak-topic practice for Cambridge O Level, written in the Cambridge style and marked as you answer."),
    "/test-yourself/topical": ("Topical questions", "Practise Cambridge O Level questions one topic at a time, written in the Cambridge style and marked as you answer."),
    "/test-yourself/weak-topics": ("Weak-topic test", "A practice test built from the topics you've been getting wrong, so your revision goes where it's needed."),
    "/test-yourself/mock-papers": ("Mock papers", "Mock papers in the Cambridge style, to sit as practice."),
    "/help": ("Help and shortcuts", "What each Arrow tool does, what it needs, which tools need an account, and the keyboard shortcuts."),
    "/sign-in": ("Sign in", "Sign in to Arrow to keep your results, files and practice in one place."),
    "/create-account": ("Create an account", "Create a free Arrow account to mark your answers, turn notes into questions and practise your weak topics."),
    "/o-level-advisor": ("O Level Advisor", "Check your O Level subject choice against the degree you want."),
    "/a-level-advisor": ("A Level Advisor", "From your O Level results to the A Levels that suit you."),
    "/university-checker": ("University Checker", "Your grades against real university entry requirements."),
    "/scholarship-finder": ("Scholarship Finder", "Real international undergraduate scholarships, ranked by how well you fit."),
    "/profile": ("My profile", "Your activity, files and details on Arrow."),
    "/profile/account": ("My profile", "Your Arrow account settings."),
    "/admin-panel": ("Admin Panel", "Arrow's admin panel."),
}
AUTH_PAGE_PATHS = {"/sign-in", "/create-account"}
# Personal or staff pages: reachable, but never a search result (noindex; robots.txt leaves them open so
# search engines can read that).
_NOINDEX_PATHS = {"/profile", "/profile/account", "/admin-panel"}
# The public pages listed in sitemap.xml (the hidden advice tools are added where they're on).
_SITEMAP_PATHS = ("/", "/features", "/today", "/past-papers", "/scripted",
                  "/notes-to-questions", "/test-yourself", "/help", "/create-account")


def _attr(text: str) -> str:
    return html_escape(text, quote=True)


def _serve_page(path, request: Request):
    """Sends an HTML page with <html data-verdict="off"> when the advice tools are hidden here, and with the
    head a search engine or link preview needs for its address (title, description, canonical, share tags)."""
    html = path.read_text(encoding="utf-8")
    head, sep, body = html.partition("</head>")
    page_path = request.url.path.rstrip("/") or "/"
    origin = _site_origin(request)

    page = _APP_PAGE_HEAD.get(page_path) if path.name == "index.html" else None
    if page:
        name, description = page
        head = re.sub(r"<title>[^<]*</title>", f"<title>{_attr(name)} — Arrow</title>", head, count=1)
        head = re.sub(r'(<meta name="description" content=")[^"]*(")', lambda m: m.group(1) + _attr(description) + m.group(2), head, count=1)
        if page_path not in AUTH_PAGE_PATHS:  # the sign-in pages have their own heading
            body = body.replace('<h1 id="page-title"></h1>', f'<h1 id="page-title">{_attr(name)}</h1>', 1)

    # Share tags: index.html has none of its own; every page's picture needs a full address.
    title = re.search(r"<title>([^<]*)</title>", head)
    description = re.search(r'<meta name="description" content="([^"]*)"', head)
    address = origin + ("/" if page_path == "/" else page_path)
    extra = [f'<link rel="canonical" href="{address}">', f'<meta property="og:url" content="{address}">']
    if 'property="og:title"' not in head:
        extra += ['<meta property="og:type" content="website">',
                  f'<meta property="og:title" content="{title.group(1) if title else "Arrow"}">',
                  f'<meta property="og:description" content="{description.group(1) if description else ""}">',
                  '<meta property="og:image" content="share.jpg">',
                  '<meta name="twitter:card" content="summary_large_image">']
    extra.append('<meta property="og:site_name" content="Arrow">')
    if not _search_indexable(request) or page_path in _NOINDEX_PATHS:
        extra.append('<meta name="robots" content="noindex">')
    head = head.rstrip() + "\n" + "\n".join(extra) + "\n"
    head = head.replace('content="share.jpg"', f'content="{origin}/share.jpg"')

    if not _verdict_tools_on(request):
        head = head.replace("<html", '<html data-verdict="off"', 1)
    from app.demo_seed import demo_on
    if demo_on():   # hackathon demo: the sign-in page offers the sample accounts, and sign-up is hidden
        head = head.replace("<html", '<html data-demo="on"', 1)
        for old, new in _LIVE_HEAD_TEXT:
            head = head.replace(old, new)

    if page_path == "/" and path.name == "landing.html":
        # Who Arrow is, for search engines and AI answers. Built after the live wording swap, so it names only
        # the tools this site shows.
        description = re.search(r'<meta name="description" content="([^"]*)"', head)
        data = {
            "@context": "https://schema.org",
            "@graph": [
                {"@type": "WebSite", "@id": f"{origin}/#website", "name": "Arrow", "url": f"{origin}/",
                 "inLanguage": "en", "publisher": {"@id": f"{origin}/#organization"}},
                {"@type": "Organization", "@id": f"{origin}/#organization", "name": "Arrow", "url": f"{origin}/",
                 "logo": f"{origin}/img/apple-touch-icon.png"},
                {"@type": "WebApplication", "name": "Arrow", "url": f"{origin}/today",
                 "applicationCategory": "EducationalApplication", "operatingSystem": "Any web browser",
                 "description": html_unescape(description.group(1)) if description else "",
                 "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
                 "publisher": {"@id": f"{origin}/#organization"}},
            ],
        }
        head += '<script type="application/ld+json">' + json.dumps(data, ensure_ascii=False).replace("</", "<\\/") + "</script>\n"

    headers = dict(_NO_CACHE)
    if not _search_indexable(request):
        headers["X-Robots-Tag"] = "noindex"
    return HTMLResponse(head + sep + body, headers=headers)


@app.get("/robots.txt", include_in_schema=False)
def robots_txt(request: Request):
    if not _search_indexable(request):
        return PlainTextResponse("User-agent: *\nDisallow: /\n", headers={"X-Robots-Tag": "noindex"})
    origin = _site_origin(request)
    return PlainTextResponse(
        "User-agent: *\nAllow: /\nDisallow: /api/\n\n"
        f"Sitemap: {origin}/sitemap.xml\n")


@app.get("/sitemap.xml", include_in_schema=False)
def sitemap_xml(request: Request):
    origin = _site_origin(request)
    paths = list(_SITEMAP_PATHS)
    if _verdict_tools_on(request):
        paths += sorted(_VERDICT_PAGE_PATHS)
    urls = "".join(f"  <url><loc>{origin}{'' if p == '/' else p}{'/' if p == '/' else ''}</loc></url>\n" for p in paths)
    xml = ('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
           f"{urls}</urlset>\n")
    headers = {} if _search_indexable(request) else {"X-Robots-Tag": "noindex"}
    return FastAPIResponse(xml, media_type="application/xml", headers=headers)


def _not_found_page():
    """The site's 404 page (frontend/404.html), for addresses that don't exist or that the live site hides."""
    missing = FRONTEND_DIR / "404.html"
    if missing.exists():
        return HTMLResponse(missing.read_text(encoding="utf-8"), status_code=404, headers=_NO_CACHE)
    raise HTTPException(status_code=404, detail="Not found")


# The hidden tools' own pages (TAB_PATHS in app.js): on the live site they don't exist, so the 404 page answers.
_VERDICT_PAGE_PATHS = {"/o-level-advisor", "/a-level-advisor", "/university-checker", "/scholarship-finder", "/subject-analytics"}


def _serve_app_shell(request: Request):
    index_path = FRONTEND_DIR / "index.html"
    if index_path.exists():
        return _serve_page(index_path, request)
    return {"status": "healthy", "service": "Cambridge O Level Advisor API"}


@app.api_route("/", methods=["GET", "HEAD"])
def read_root(request: Request):
    # The homepage (what Arrow is) is its own file; every tool lives in the app shell (index.html)
    # under its own path, and its sign-in pages are /sign-in and /create-account.
    landing_path = FRONTEND_DIR / "landing.html"
    if landing_path.exists():
        return _serve_page(landing_path, request)
    return _serve_app_shell(request)


# The page files by their own names would come straight from the static mount, without the live site's
# data-verdict="off" (so the hidden tools would show): send them to their real addresses instead.
_PAGE_FILE_ADDRESSES = {"/index.html": "/today", "/landing.html": "/", "/features.html": "/features"}


def _page_file_redirect(request: Request):
    from fastapi.responses import RedirectResponse
    return RedirectResponse(_PAGE_FILE_ADDRESSES[request.url.path], status_code=301)


for _file_path in _PAGE_FILE_ADDRESSES:
    app.add_api_route(_file_path, _page_file_redirect, methods=["GET", "HEAD"], include_in_schema=False)


@app.api_route("/features", methods=["GET", "HEAD"])
@app.api_route("/features/", methods=["GET", "HEAD"])
def read_features(request: Request):
    # Every tool shown working, one section each (features.html); "Sign in to go on a quick tour" starts
    # the app's guided tour after sign-in.
    features_path = FRONTEND_DIR / "features.html"
    if features_path.exists():
        return _serve_page(features_path, request)
    return _serve_app_shell(request)

# Every page of the single-page app has its own URL (/past-papers, /o-level-advisor, …),
# so opening, refreshing or sharing one of those paths must return the SPA shell —
# the frontend router (TAB_PATHS in app.js) then shows the right page. Listed
# explicitly rather than as a catch-all so real static files (/favicon.ico, /img/…)
# are never shadowed. Keep in sync with TAB_PATHS.
APP_PAGE_PATHS = (
    "/today", "/subjects", "/work", "/focus", "/progress", "/students", "/learning", "/subject-analytics", "/o-level-advisor", "/a-level-advisor", "/scripted",
    "/notes-to-questions", "/past-papers", "/university-checker",
    "/scholarship-finder", "/test-yourself", "/admin-panel", "/profile", "/profile/account", "/help",
    "/sign-in", "/create-account",  # the auth pages, drawn by app.js over the app shell
    # Test Yourself's three modes (TY_MODE_PATHS in app.js)
    "/test-yourself/topical", "/test-yourself/weak-topics", "/test-yourself/mock-papers",
)


def serve_app_page(request: Request):
    if request.url.path.rstrip("/") in _VERDICT_PAGE_PATHS and not _verdict_tools_on(request):
        return _not_found_page()
    return _serve_app_shell(request)


def _overview_redirect(request: Request):
    """Today was called Overview, at /overview: old links and bookmarks move to /today (a fragment such as
    #sign-in stays on in the browser)."""
    from fastapi.responses import RedirectResponse
    query = f"?{request.url.query}" if request.url.query else ""
    return RedirectResponse(f"/today{query}", status_code=301)


for _p in ("/overview", "/overview/"):
    app.add_api_route(_p, _overview_redirect, methods=["GET", "HEAD"], include_in_schema=False)

for _page_path in APP_PAGE_PATHS:
    # trailing-slash form too: the static mount below would otherwise 404 it before any redirect
    for _p in (_page_path, _page_path + "/"):
        app.add_api_route(_p, serve_app_page, methods=["GET", "HEAD"], include_in_schema=False)

# Mount the frontend directory static files at root.
# Registered last so it doesn't shadow the /api/* routes above.
if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
