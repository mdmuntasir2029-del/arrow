from sqlalchemy import Column, String, Integer, Float, ForeignKey, Text, Boolean, DateTime, Date, UniqueConstraint, Index
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.core.database import Base

class Subject(Base):
    __tablename__ = "subjects"

    code = Column(String, primary_key=True, index=True) # e.g. '5054'
    name = Column(String, nullable=False) # e.g. 'Physics'
    level = Column(String, nullable=False, default="O") # 'O' = O Level, 'A' = A Level
    category = Column(String, nullable=False) # e.g. 'Sciences', 'Mathematics', 'Humanities', 'Languages', 'Business'
    practical_workload = Column(Integer, default=5) # 1-10 scale
    reading_writing_load = Column(Integer, default=5) # 1-10 scale
    content_density = Column(Integer, default=5) # 1-10 scale
    description = Column(Text, nullable=True)

    stats = relationship("SubjectStats", back_populates="subject", cascade="all, delete-orphan")
    prerequisites = relationship("SubjectPrerequisite", back_populates="subject", cascade="all, delete-orphan", foreign_keys="[SubjectPrerequisite.subject_code]")

class SubjectStats(Base):
    __tablename__ = "subject_stats"

    id = Column(Integer, primary_key=True, index=True)
    subject_code = Column(String, ForeignKey("subjects.code"), nullable=False)
    year = Column(Integer, nullable=False)
    region = Column(String, nullable=False, default="Global") # e.g. 'Global', 'Pakistan', 'Middle East'
    entry_count = Column(Integer, nullable=False)
    
    # Cumulative or separate percentage distribution
    grade_a_star_pct = Column(Float, default=0.0)
    grade_a_pct = Column(Float, default=0.0)
    grade_b_pct = Column(Float, default=0.0)
    grade_c_pct = Column(Float, default=0.0)
    grade_d_pct = Column(Float, default=0.0)
    grade_e_pct = Column(Float, default=0.0)
    pass_rate_pct = Column(Float, default=0.0)

    subject = relationship("Subject", back_populates="stats")

class SubjectPrerequisite(Base):
    __tablename__ = "subject_prerequisites"

    id = Column(Integer, primary_key=True, index=True)
    subject_code = Column(String, ForeignKey("subjects.code"), nullable=False)
    prerequisite_subject_code = Column(String, nullable=False)
    min_grade = Column(String, default="C") # e.g., 'C' in Math D needed for Add Math
    rule_type = Column(String, default="warning") # 'warning' or 'compulsory'
    message = Column(Text, nullable=True)

    subject = relationship("Subject", back_populates="prerequisites", foreign_keys=[subject_code])

class EquivalenceRule(Base):
    __tablename__ = "equivalence_rules"

    id = Column(Integer, primary_key=True, index=True)
    country = Column(String, nullable=False) # e.g. 'Pakistan'
    stream_name = Column(String, nullable=False) # e.g. 'Science', 'Humanities'
    mandatory_count = Column(Integer, default=8)
    required_subjects = Column(String, default="[]") # JSON list of subject codes/keywords: e.g. '["1123", "3247", "2059", "2058"]'
    min_grade = Column(String, default="E")

class UniversityPathway(Base):
    __tablename__ = "university_pathways"

    id = Column(Integer, primary_key=True, index=True)
    career_track = Column(String, nullable=False)
    destination_country = Column(String, nullable=False)
    required_o_levels = Column(String, default="[]")
    locked_a_levels = Column(String, default="[]")


class UniversityEntry(Base):
    """Editable university database — managed via /admin panel."""
    __tablename__ = "university_entries"

    id = Column(Integer, primary_key=True, autoincrement=True, index=True)
    career_track = Column(String, nullable=False)   # e.g. "Engineering"
    destination  = Column(String, nullable=False)   # e.g. "Bangladesh"
    name         = Column(String, nullable=False)
    program      = Column(String, nullable=False)
    notes        = Column(Text,   nullable=False, default="")
    website_url  = Column(String, nullable=True)
    # JSON-encoded arrays:
    #   al_req_json  → [["9709","A"], ["9702","B"]]
    #   ol_strong_json → ["Mathematics","Physics"]
    al_req_json   = Column(Text, nullable=False, default="[]")
    ol_strong_json = Column(Text, nullable=False, default="[]")
    # How the university decides: "subjects" (al_req), "no_set_subjects", "graduate_entry" or "unconfirmed".
    admission     = Column(String(30), nullable=False, default="subjects")
    # The official page the requirement was checked against.
    source_url    = Column(String(500), nullable=True)
    # The standard overall A Level offer, best grades first ("A*A*A"), the admissions tests it requires (JSON list),
    # and one plain sentence for students.
    typical_offer = Column(String(12), nullable=True)
    tests_json    = Column(Text, nullable=False, default="[]")
    offer_note    = Column(Text, nullable=False, default="")


class QsUniversity(Base):
    """Global university directory sourced from the QS World University Rankings."""
    __tablename__ = "qs_universities"

    id        = Column(Integer, primary_key=True, autoincrement=True)
    rank      = Column(String(20), nullable=False)     # e.g. "1", "601-610", "1401+"
    rank_sort = Column(Integer, nullable=False, index=True)
    name      = Column(String(300), nullable=False, index=True)
    country   = Column(String(100), nullable=False, index=True)


class Scholarship(Base):
    """Curated directory of real, named undergraduate scholarships (global, not
    Bangladesh-specific), used as grounding data for the Llama-driven scholarship
    matching feature."""
    __tablename__ = "scholarships"

    id                  = Column(Integer, primary_key=True, autoincrement=True)
    name                = Column(String(200), nullable=False)
    country             = Column(String(100), nullable=False)
    provider            = Column(String(150), nullable=False)   # e.g. "Government of Japan"
    level               = Column(String(50), nullable=False, default="Undergraduate")
    coverage            = Column(Text, nullable=False)          # what it pays for/how much
    eligibility_summary = Column(Text, nullable=False)
    deadline_note       = Column(Text, nullable=False, default="")  # typical annual application window
    deadline_date       = Column(DateTime(timezone=True), nullable=True)  # next confirmed occurrence, only set when the
                                                                            # scholarship has one real fixed date (not
                                                                            # embassy/institution-variable) — see seed.py
    tags_json           = Column(Text, nullable=False, default="[]")  # e.g. ["merit","STEM","developing-country-nationals"]
    official_url        = Column(String(300), nullable=False)


class MockQuestion(Base):
    """
    Real Cambridge O Level past-paper questions, supplied and curated by the
    site owner (not AI-generated) — the bank mock tests are assembled from.
    Also holds AI-generated weakness-practice questions (kind="weakness"),
    which are the one case where content isn't site-owner-curated.
    """
    __tablename__ = "mock_questions"

    id             = Column(Integer, primary_key=True, autoincrement=True)
    subject_code   = Column(String(10), ForeignKey("subjects.code"), nullable=False, index=True)
    kind           = Column(String(20), nullable=False, default="topical")  # "topical" (curated bank, browsable by chapter/topic) | "mock" (randomized-only practice papers) | "weakness" (AI-generated on the spot for one student)
    owner_user_id  = Column(Integer, ForeignKey("users.id"), nullable=True) # set only for kind="weakness" rows — null for the shared topical/mock banks
    chapter        = Column(String(150), nullable=False, default="")   # broad syllabus unit, e.g. "Measurement and Physical Quantities"; "" if untagged
    topic          = Column(String(150), nullable=False, default="")   # narrow sub-topic within the chapter, e.g. "Time"; "" if untagged
    paper          = Column(String(50), nullable=False, default="")    # e.g. "Paper 1", "Paper 2"
    question_type  = Column(String(20), nullable=False)                # "MCQ" | "Structured"
    question_text  = Column(Text, nullable=False)
    options_json   = Column(Text, nullable=True)                       # {"A":..,"B":..,"C":..,"D":..} for MCQ
    correct_answer = Column(Text, nullable=False)                      # letter for MCQ, model answer for Structured
    explanation    = Column(Text, nullable=False, default="")
    marks          = Column(Integer, nullable=False, default=1)
    source         = Column(String(200), nullable=False, default="")   # e.g. "4024/12 May/June 2023, Q7"
    difficulty     = Column(Integer, nullable=False, default=1)        # 1 recall, 2 apply, 3 multi-step (Hard Mode draws 2–3)


class DiagnosticExample(Base):
    """
    Stores every completed script diagnostic as a few-shot training example.
    On each new upload the most recent diverse examples are injected into the
    Claude prompt, letting the model learn from past analyses without retraining.
    """
    __tablename__ = "diagnostic_examples"

    id               = Column(Integer, primary_key=True, autoincrement=True)
    question_context = Column(Text, nullable=False)
    student_answer   = Column(Text, nullable=False)
    command_word     = Column(String(50), nullable=False)
    gap_type         = Column(String(50), nullable=False)   # "Conceptual" | "Structural Keyword"
    explanation      = Column(Text, nullable=False)
    remediation_tips = Column(Text, nullable=False)
    subject_hint     = Column(String(100), nullable=True)   # "Physics", "Chemistry", etc.
    is_seed          = Column(Boolean, default=False)       # True = built-in example; False = user-uploaded
    created_at       = Column(DateTime(timezone=True), server_default=func.now())


class User(Base):
    __tablename__ = "users"
    __table_args__ = (UniqueConstraint("email", name="uq_users_email"),)

    id            = Column(Integer, primary_key=True, autoincrement=True)
    name          = Column(String(120), nullable=False)
    email         = Column(String(254), nullable=False, index=True)
    password_hash = Column(String(256), nullable=False)
    country       = Column(String(100), nullable=True)
    city          = Column(String(100), nullable=True)
    is_banned     = Column(Boolean, default=False, nullable=False)
    is_suspended  = Column(Boolean, default=False, nullable=False)
    # True once the owner has proved the address with an emailed code (sign-up, sign-in or password reset).
    # Admin rights need it, so an admin address can't be claimed by registering it first.
    email_verified = Column(Boolean, default=False, nullable=False)
    # Unix time: sign-in tokens issued before this are rejected (see end_all_sessions).
    tokens_valid_after = Column(Integer, nullable=True)
    # "student" (default) or "guardian": a guardian sees linked students' progress read-only (see GuardianLink).
    role          = Column(String(20), nullable=False, default="student")
    created_at    = Column(DateTime(timezone=True), server_default=func.now())

    activity_logs = relationship("ActivityLog", back_populates="user", cascade="all, delete-orphan")


class RevokedToken(Base):
    """
    Tokens invalidated before their natural JWT expiry (e.g. on sign-out).
    Stores a hash of the token, not the token itself, so a DB read alone
    can't be used to authenticate. expires_at mirrors the JWT's own "exp"
    claim, so rows can be pruned once they're no longer checkable anyway.
    """
    __tablename__ = "revoked_tokens"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    token_hash = Column(String(64), nullable=False, unique=True, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    revoked_at = Column(DateTime(timezone=True), server_default=func.now())


class DeletedAccount(Base):
    """
    One row per account removed from the admin panel, so a gap in the user numbers can be explained.
    Keeps the account's number and dates and the admin who deleted it, never the person's name or email:
    deleting an account removes their personal data.
    """
    __tablename__ = "deleted_accounts"

    id              = Column(Integer, primary_key=True, autoincrement=True)
    former_user_id  = Column(Integer, nullable=False, index=True)
    joined_at       = Column(DateTime(timezone=True), nullable=True)
    deleted_by      = Column(String(254), nullable=False)   # the admin's email
    deleted_at      = Column(DateTime(timezone=True), server_default=func.now())


class FeedbackMessage(Base):
    """A message sent from the "Send us a message" button in every page's footer. Read in the admin panel."""
    __tablename__ = "feedback_messages"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    user_id     = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)  # None: signed out
    reply_email = Column(String(254), nullable=True)   # optional, given by a signed-out sender
    message     = Column(Text, nullable=False)
    page        = Column(String(120), nullable=True)   # the path it was sent from
    is_read     = Column(Boolean, default=False, nullable=False)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())


class ActivityLog(Base):
    """Server-side analytics: every significant user action is recorded here."""
    __tablename__ = "activity_logs"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    user_id    = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    event_type = Column(String(60), nullable=False, index=True)
    event_data = Column(Text, nullable=True)   # JSON string with context (e.g. country searched, university name)
    country    = Column(String(100), nullable=True)  # denormalised from user at log time
    city       = Column(String(100), nullable=True)
    # Anonymous per-browser id (random, kept in the visitor's localStorage) — lets
    # signed-out events be tied to a browser that has signed in as an admin.
    visitor_id = Column(String(64), nullable=True, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    user = relationship("User", back_populates="activity_logs")


class AcademicRecord(Base):
    """
    A user's persistent subject+grade profile, entered once and reused instead
    of being retyped per tab. Three genuinely independent buckets, keyed by
    `level`: "M" (pre-O-Level/middle-school history — O Level Advisor's own),
    "O" (completed O-Level results — A Level Advisor's own), "A" (completed
    A-Level results — University Checker's own). subject_code is only
    populated when the row came from a real Subject dropdown (University
    Checker); the advisor tabs use free-text subject names, so it's left null
    there.
    """
    __tablename__ = "academic_records"
    __table_args__ = (UniqueConstraint("user_id", "level", "subject_name", name="uq_academic_record_user_level_subject"),)

    id           = Column(Integer, primary_key=True, autoincrement=True)
    user_id      = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    level        = Column(String(1), nullable=False)          # M/O/A (Cambridge) or J/S/H (Bangladesh)
    subject_name = Column(String(120), nullable=False)
    subject_code = Column(String(10), ForeignKey("subjects.code"), nullable=True)
    grade        = Column(String(2), nullable=False)
    updated_at   = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class SavedResult(Base):
    """
    Generic per-user JSON snapshot, reused across features: advisor "Share"
    buttons, the mock-test results dashboard, the notes-quiz review screen,
    and the Overview tab's "latest result" lookups. `kind` discriminates the
    payload shape, interpreted by the frontend renderer, not enforced here.
    share_slug stays null until the user explicitly shares a result — only
    then does the (otherwise private) payload become reachable, unauthenticated,
    via GET /share/{slug}.
    """
    __tablename__ = "saved_results"

    id           = Column(Integer, primary_key=True, autoincrement=True)
    user_id      = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    kind         = Column(String(40), nullable=False, index=True)
    payload_json = Column(Text, nullable=False)
    share_slug   = Column(String(32), nullable=True, unique=True, index=True)
    created_at   = Column(DateTime(timezone=True), server_default=func.now())


Index("ix_saved_results_user_kind_created", SavedResult.user_id, SavedResult.kind, SavedResult.created_at)


class ScholarshipReminder(Base):
    """
    A user's opt-in to get an email reminder ahead of a scholarship's deadline.
    Only meaningful for scholarships with a real deadline_date — there's
    nothing to schedule a reminder against otherwise. sent_at is set once the
    reminder has actually gone out, so the daily scheduler doesn't re-send it.
    """
    __tablename__ = "scholarship_reminders"
    __table_args__ = (UniqueConstraint("user_id", "scholarship_id", name="uq_scholarship_reminder_user_scholarship"),)

    id             = Column(Integer, primary_key=True, autoincrement=True)
    user_id        = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    scholarship_id = Column(Integer, ForeignKey("scholarships.id", ondelete="CASCADE"), nullable=False, index=True)
    sent_at        = Column(DateTime(timezone=True), nullable=True)
    created_at     = Column(DateTime(timezone=True), server_default=func.now())


class GradesCommentaryCache(Base):
    """
    One cached AI commentary per user on their full grades overview
    (AcademicRecord across all three buckets). `fingerprint` is a hash of the
    exact grade set the commentary was generated from — regenerated only when
    the fingerprint no longer matches the user's current grades, so it's
    generated once per grade change and reused until the next one, not on
    every page view.
    """
    __tablename__ = "grades_commentary_cache"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    user_id     = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    fingerprint = Column(String(64), nullable=False)
    commentary  = Column(Text, nullable=False)
    generated_at = Column(DateTime(timezone=True), server_default=func.now())


class MigrationFlag(Base):
    """
    Marks a one-time data migration (as opposed to a schema/column migration,
    see _run_column_migrations in main.py) as already applied, so it runs
    exactly once across all restarts/redeploys instead of repeating forever.
    See _run_data_migrations in main.py for the migrations that check this.
    """
    __tablename__ = "migration_flags"

    id         = Column(Integer, primary_key=True, autoincrement=True)
    key        = Column(String(80), nullable=False, unique=True)
    applied_at = Column(DateTime(timezone=True), server_default=func.now())


# ── Study space (hackathon-works, Dec 2026) ──────────────────────────────────

class StudentSubject(Base):
    """One subject a student is taking (a Cambridge code from data/cambridge_subjects.py), with the exam date
    and the grade they think they're at now. Feeds Today, the planner and the Grade Tracker."""
    __tablename__ = "student_subjects"
    __table_args__ = (UniqueConstraint("user_id", "code", name="uq_student_subjects_user_code"),)

    id            = Column(Integer, primary_key=True, autoincrement=True)
    user_id       = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    code          = Column(String(10), nullable=False)
    level         = Column(String(1), nullable=False)             # "O" or "A"
    name          = Column(String(120), nullable=False)
    exam_date     = Column(Date, nullable=True)
    current_grade = Column(String(2), nullable=True)              # A*, A–E or U, entered by the student
    target_grade  = Column(String(2), nullable=True)
    created_at    = Column(DateTime(timezone=True), server_default=func.now())


class Task(Base):
    """Homework, a test, an exam or a revision item with an optional due date (My Work)."""
    __tablename__ = "tasks"

    id           = Column(Integer, primary_key=True, autoincrement=True)
    user_id      = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title        = Column(String(200), nullable=False)
    kind         = Column(String(20), nullable=False, default="homework")   # homework | test | exam | revision
    subject_code = Column(String(10), nullable=True)
    due_date     = Column(Date, nullable=True)
    notes        = Column(Text, nullable=False, default="")
    done         = Column(Boolean, nullable=False, default=False)
    done_at      = Column(DateTime(timezone=True), nullable=True)
    created_at   = Column(DateTime(timezone=True), server_default=func.now())


class FocusSession(Base):
    """One Focus Mode sitting. Started on the server, so minutes can't be claimed beyond the time that passed."""
    __tablename__ = "focus_sessions"

    id           = Column(Integer, primary_key=True, autoincrement=True)
    user_id      = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    subject_code = Column(String(10), nullable=True)
    task_id      = Column(Integer, nullable=True)
    planned_minutes = Column(Integer, nullable=False, default=25)
    minutes      = Column(Integer, nullable=True)                  # set on finish
    started_at   = Column(DateTime(timezone=True), server_default=func.now())
    finished_at  = Column(DateTime(timezone=True), nullable=True)


class PaperScore(Base):
    """A mark the student logged for one complete past paper (Past Papers' Log my score, or Scripted).
    Only these feed the Grade Tracker's thresholds; topical and mixed practice never do."""
    __tablename__ = "paper_scores"

    id           = Column(Integer, primary_key=True, autoincrement=True)
    user_id      = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    subject_code = Column(String(10), nullable=False)
    paper_file   = Column(String(80), nullable=False)              # e.g. 5054_s23_qp_12.pdf
    component    = Column(String(4), nullable=False)               # e.g. "12"
    session      = Column(String(4), nullable=False)               # e.g. "s23"
    marks        = Column(Integer, nullable=False)
    total        = Column(Integer, nullable=False)
    sat_on       = Column(Date, nullable=True)
    source       = Column(String(20), nullable=False, default="logged")   # logged | scripted
    created_at   = Column(DateTime(timezone=True), server_default=func.now())


class GuardianLink(Base):
    """A read-only link from a guardian account to a student's. Made when the guardian enters the student's
    invite code; the student can remove it."""
    __tablename__ = "guardian_links"
    __table_args__ = (UniqueConstraint("guardian_id", "student_id", name="uq_guardian_links_pair"),)

    id          = Column(Integer, primary_key=True, autoincrement=True)
    guardian_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id  = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())


class GuardianInvite(Base):
    """An 8-character code a student shares with a guardian; valid 7 days, used once."""
    __tablename__ = "guardian_invites"

    id          = Column(Integer, primary_key=True, autoincrement=True)
    student_id  = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    code        = Column(String(12), nullable=False, unique=True)
    expires_at  = Column(DateTime(timezone=True), nullable=False)
    used_at     = Column(DateTime(timezone=True), nullable=True)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())
