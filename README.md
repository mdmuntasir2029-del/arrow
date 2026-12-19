<p align="center">
  <img src="frontend/img/arrow-logo.png" alt="Arrow" height="64">
</p>

<h3 align="center">the direction you needed.</h3>

<p align="center">
  An AI-native study space for Cambridge O Level and AS &amp; A Level students: past papers, practice, marking and
  study planning in one place.
</p>

<p align="center">
  <a href="https://myarrow.study/"><strong>Live site →</strong></a>
  &nbsp;·&nbsp;
  <a href="docs/FEATURE_GUIDE.md"><strong>Feature guide</strong></a>
</p>

<p align="center">
  <img src="docs/screenshot.png" alt="Arrow landing page" width="760">
</p>

> **Status:** this repository is public for portfolio and reference purposes. It is **not** open for external
> contributions and is not licensed for reuse or redistribution. See [`LICENSE`](LICENSE).

## Contents

- [What is Arrow?](#what-is-arrow)
- [Features at a glance](#features-at-a-glance)
- [Pages and URLs](#pages-and-urls)
- [How it's built](#how-its-built)
- [AI model routing](#ai-model-routing)
- [Data sources](#data-sources)
- [Security and privacy](#security-and-privacy)
- [Running it locally](#running-it-locally)
- [Configuration](#configuration)
- [External services and API keys](#external-services-and-api-keys)
- [Limits and quotas](#limits-and-quotas)
- [Known quirks and gotchas](#known-quirks-and-gotchas)
- [Deployment](#deployment)
- [Project structure](#project-structure)
- [License](#license)

## What is Arrow?

Students preparing for Cambridge exams usually juggle a dozen separate sites: one for past papers, another
for subject advice, a chatbot for explanations, a spreadsheet for university requirements. Arrow brings that
into one platform, built on real curriculum data rather than generic content. It follows a student through
the whole journey:

**Advise → Practise → Apply**

Each step is a set of tools that share the same account, the same grade records and the same results history,
so what a student enters in one place carries through to the next.

> **What's on the live site today (Dec 2026).** The study tools are live: Overview, Subject Analytics, Past Papers,
> Test Yourself, Scripted, Notes → Questions, the Arrow AI chat, My Profile and Help. The advice tools (the O Level,
> A Level Advisors, University Checker and Scholarship Finder) are being redesigned from verdicts into
> comparisons. Until then they run only on staging and local copies; on the live site their pages, links and API
> routes don't exist (see [The hidden advice tools](#the-hidden-advice-tools)). They're marked *staging only* below.

## Features at a glance

A step-by-step guide to every page is in **[`docs/FEATURE_GUIDE.md`](docs/FEATURE_GUIDE.md)**.

### Advise

| Feature | What it does |
|---|---|
| **O Level Advisor** *(staging only)* | Four steps (your school grades, what you enjoy, where you're heading, your O Levels) and a results step with a fit score, a workload score, prerequisite alerts and the reasoning behind them. |
| **A Level Advisor** *(staging only)* | The same flow from O Level results: fit, workload, HSC equivalence and the degrees your A Levels open. Universities are University Checker's job. |
| **Subject Analytics** | Official Cambridge grade distributions and entry trends for every subject, with a detail page per subject. |

### Practise

| Feature | What it does |
|---|---|
| **Past Papers** | Question papers, mark schemes, examiner reports and grade thresholds for 106 O Level and AS &amp; A Level subjects, back to 2002. Search by the code printed on the paper (a code with a wrong variant, paper, session or order gets a tip with the right code, checked against the archive), browse with tick-box filters, and read papers in an in-site viewer with an answer pad beside the paper: write an answer, select it, and have it marked in Scripted or ask Arrow AI about it. |
| **Test Yourself** | Topical practice questions written in the Cambridge style (O Level Physics 5054 so far; not past-paper questions), saved after every answer; AI-generated tests aimed at the topics a student keeps getting wrong; and full timed mock papers with AI marking of written answers (shown only once the bank has one). **Hard Mode** (a remembered switch) turns a topic into a timed test of its harder questions (each question is tagged difficulty 1–3; Hard Mode draws 2–3, topped up to 10 with a note), asks the weak-topic test for multi-step questions, and gives 60 seconds a mark (at least 5 minutes); results are marked `hard`. |
| **Scripted** | Upload a photo of a handwritten exam answer, optionally with the mark scheme. The AI gives marks where the paper or mark scheme shows them, the marking points earned and missed, and separates concept gaps from missing keywords. |
| **Notes → Questions** | Photograph up to four pages of handwritten notes and get an original practice quiz (multiple choice and short answer), with the short answers marked by AI. |

### Apply

| Feature | What it does |
|---|---|
| **University Checker** *(staging only)* | Checks Cambridge A Level grades against university requirements, each checked against the university's own admissions page (Nov 2026), and a browsable directory of 1,501 QS-ranked universities. |
| **Scholarship Finder** *(staging only)* | Matches a student's profile against a curated directory of real, named international undergraduate scholarships, and emails a reminder 14 days before a chosen deadline. |

### Across the platform

- **Today** (`/today`, once Overview): signed out, three lines on what Arrow does. A new account gets **Start here**:
  pick subjects (with exam dates and current grades), add a first task, see the first plan. After that, Today shows
  **Today's plan**, what's due this week (tick it off there), exam countdowns and the latest practice result.
- **Today's plan** (the study planner): choose the time you have (30 to 120 minutes). Arrow ranks what to work on in
  code (overdue and due-soon work, exams within 60 days, weak topics, subjects with no study time this week) and
  Claude Haiku arranges the top 8 into blocks, each with its minutes, the reason it's there and one line of advice.
  Arrow checks the AI used only items from the list and kept to the time; if it fails, the ranked list becomes the
  plan and says so. One plan a day, saved; remaking it replaces it.
- **My Subjects:** a card per subject (Cambridge codes only): exam countdown, grade now and target, latest full-paper
  score, open tasks, and links to that subject's past papers, practice and tasks. Add, edit and remove.
- **My Work:** homework, tests, exams and revision, grouped Overdue, This week and Later, with a Done list, a
  subject filter, and add, edit, tick off and delete.
- **Focus Mode:** a timer for one subject, and optionally a task or a block of today's plan, for 25, 45 or 60
  minutes or a custom 5–120. While it runs the menu and chat button step aside, the time left shows in the tab
  title, and it can be paused or stopped. The server starts the sitting and keeps the smaller of the minutes claimed
  and the time that passed; under a minute isn't logged. A run survives a reload (`localStorage.arrow_focus_run`).
  Plan blocks and subject cards have a **Focus** button that fills it in. Minutes feed Progress and the planner.
- **Parents and teachers:** Create account asks who the account is for. A student gets a code from Profile →
  Account → **Share my progress** (8 characters, 7 days, works once) and gives it to a parent or teacher, whose
  account then shows **My students**: each subject's grade now and estimated range, work overdue and due this week,
  work done and focus minutes this week, recent scores and topic strength. Read-only, never uploads, chats or notes.
  Either side can end the link. A parent or teacher account sees only My students, Profile and Help.
- **Display:** text size (100%, 115% or 130%) and high contrast (black or white text, thicker borders, underlined
  links), from the Display menu under Dark mode or Profile → Account, remembered in the browser.
- **Progress:** scores over time (full past papers and practice tests as separate lines, Hard Mode points marked),
  topic strength weakest first, focus minutes per subject per week, and tasks done per week, each chart with a
  text summary. The **Grade Tracker** shows each subject's grade now, its full papers, the latest one's grade and an
  estimated range. Grades come from code only: Cambridge's published thresholds for complete Physics 5054 papers
  (`grade_thresholds.py`, sessions w22 to s26), and the range is a line fitted to the last 3–5 graded papers,
  labelled as an estimate. Practice tests show a percentage, never a grade. **Log my score** on a past paper's
  result card records a full paper's mark (`GET /api/progress`, `GET /api/paper-scores/paper`).
- **My Learning:** a row per subject linking to Past Papers, practice questions, the weak-topic test, Notes →
  Questions and Scripted, each opened on that subject.
- **AI notice:** every AI output carries "Arrow's AI can make mistakes…" with a **How this works** link to that
  feature's rule (`_aiNotice` / `_AI_RULES` in `app.js`). Marked test results flag AI-marked answers with
  `marked_by_ai`.
- **Arrow AI chat:** an assistant available on every page for signed-in students. On the live site it's told only
  about the live tools (`_LIVE_SYSTEM_PROMPT`).
- **My Profile:** uploaded files, an Account tab (change name, change password with an emailed code, address
  details, **Delete my account**), Notes quizzes and an activity log; on staging, also an AI-written overview of the
  student's grades.
- **Download as image:** mock-test results (and, on staging, advisor results and the grades overview) can be saved
  as a clean report card (PNG).
- **Help page and quick tour:** `/help` explains every tool and what it needs, lists the keyboard shortcuts, and starts
  a quick tour of every tool (the features page's "Sign in to go on a quick tour" does the same after sign-in).
- **Keyboard shortcuts:** `/` jumps to the paper code box, `?` opens help, and `g` then a letter opens a tool.
- **Every page has its own URL**, so pages can be bookmarked and shared, and the browser's Back/Forward buttons work.
- **Send us a message:** a link at the foot of every page (the app, the homepage and the features page) opens a short
  form for ideas and problems. Messages are kept for the admin panel; nothing is emailed.
- **Admin panel:** user management, messages from students, question-bank import and editing, a university-requirements editor, and usage analytics (named features with a most-used pie chart) that keep the team's own activity separate from real visitors.

## Pages and URLs

| Page | Path | Sign-in | Live site |
|---|---|---|---|
| Homepage | `/` | — | Yes |
| Features (every tool, with live demos) | `/features` | — | Yes |
| Sign in, Create account | `/sign-in`, `/create-account` | — | Yes |
| Today (was Overview; `/overview` redirects here) | `/today` | — | Yes |
| My Subjects | `/subjects` | Required | Yes |
| My Work | `/work` | Required | Yes |
| Focus Mode | `/focus` | Required | Yes |
| My students (parent or teacher accounts) | `/students` | Required | Yes |
| Progress | `/progress` | Required | Yes |
| My Learning | `/learning` | Required | Yes |
| Help and shortcuts | `/help` | — | Yes |
| Subject Analytics | `/subject-analytics` | — | Yes |
| Past Papers | `/past-papers` | — | Yes |
| Scripted | `/scripted` | Required | Yes |
| Notes → Questions | `/notes-to-questions` | Required | Yes |
| Test Yourself | `/test-yourself` (modes: `/topical`, `/weak-topics`, `/mock-papers` under it) | Required | Yes |
| My Profile | `/profile` | Required | Yes |
| Admin Panel | `/admin-panel` | Admin only | Yes |
| O Level Advisor | `/o-level-advisor` | — | Staging only |
| A Level Advisor | `/a-level-advisor` | — | Staging only |
| University Checker | `/university-checker` | Required | Staging only |
| Scholarship Finder | `/scholarship-finder` | Required | Staging only |

Signed-out visitors who open a sign-in page see a prompt to sign in or create a free account. Anyone who
isn't an admin and opens `/admin-panel` is sent to the Overview. An unknown address, or a staging-only page on the
live site, gets the 404 page (`frontend/404.html`).

## How it's built

| Layer | Technology |
|---|---|
| Backend | Python 3.12, [FastAPI](https://fastapi.tiangolo.com/), SQLAlchemy 2, Pydantic 2 |
| Frontend | A single-page app in plain HTML, CSS and JavaScript. No framework and no build step; the backend serves it directly. Charts use Chart.js, icons use Lucide. |
| Database | PostgreSQL in production; SQLite locally (created and seeded automatically) |
| AI | Anthropic Claude and GPT-OSS 120B via Groq (see [routing](#ai-model-routing)), with a local Tesseract OCR fallback |
| Email | Brevo, SendGrid or SMTP, whichever is configured first |
| Hosting | [Railway](https://railway.app), built with Nixpacks |

The two marketing pages are their own files: the homepage at `/` (`landing.html`) and the features page at
`/features` (`features.html`), where every tool sits beside a small live demo (`js/demos.js`, `css/demos.css`; no
screenshots, by the owner's rule). They're built on a design kit copied into `frontend/assets/`. The app is
separate: it handles navigation itself, each page being a section of `index.html` with its own path
(`/past-papers`, `/test-yourself`, …), and the backend returns the app for each of those paths so direct links and
refreshes work. "Send us a message" (`js/feedback.js`, `css/feedback.css`) is one self-contained dialog shared by all
three.

Both have a light and a dark theme. `js/theme.js`, loaded in each page's `<head>`, puts the saved choice
(`localStorage.arrow_theme`) on `<html data-theme>` before the first paint and runs every `[data-theme-toggle]`
button. Dark is the default until a visitor picks light. The app's colours are CSS tokens in `style.css`, and the
dark theme only redefines them. Everything is set in Geist, with Geist Mono for paper codes and figures.

### The hidden advice tools

The six advice tools are hidden on the live site while they're redesigned. `_verdict_tools_on()` in `main.py`
turns them on for a staging or local address, or as `VERDICT_TOOLS=on/off` says. When they're off:
- the server adds `data-verdict="off"` to `<html>`, and CSS hides every `[data-verdict-tool]` element (sidebar entries,
  Overview cards, Help rows, homepage and features copy); copy that counts tools or boards has a
  `data-verdict-live` twin shown only on the live site, and `_LIVE_HEAD_TEXT` rewrites the page `<head>` text;
- `_VERDICT_TABS` in `app.js` keeps search, keyboard shortcuts, the tour and direct addresses away from them;
- their page addresses give the 404 page, their API routes answer 404 (`Depends(_verdict_only)`), share links to
  their results are 404, and Profile leaves out their activity, files and the Grades overview tab;
- the chat assistant uses `_LIVE_SYSTEM_PROMPT`, which names only the live tools.

Scholarship deadline reminders that students already asked for are still emailed (production sets `REMINDER_EMAILS=on`).

## AI model routing

Each AI feature uses the model that fits the task, not one general-purpose model for everything:

| Task | Model |
|---|---|
| Anything that reads an image or document: Scripted's script diagnosis, transcript and grade-sheet reading, Notes → Questions, and extracting questions from uploaded papers in the admin panel | **Claude Sonnet 4.6** (Anthropic) |
| Light text-only writing: the Arrow AI chat assistant and the Grades Overview commentary | **Claude Haiku 4.5** (Anthropic) |
| Judgement, scoring and generation: subject compatibility and future-pathway analysis, university admission likelihood, scholarship matching, marking written mock-test and quiz answers, and generating weakness-targeted questions | **GPT-OSS 120B** (via Groq) |

If the vision API is unavailable, a local **Tesseract OCR** fallback keeps script and transcript reading working.
Blank uploads are detected locally first, so they never use an API call.

## Data sources

| Data | Source |
|---|---|
| Subject grade distributions and entry statistics | Cambridge International's published results statistics |
| University rankings | QS World University Rankings (1,501 universities, bundled in `backend/app/data/qs_rankings.json`) |
| University admission requirements | `backend/app/services/university_data.py`: every entry checked against the university's own admissions page (Nov 2026, `source_url`). The seed rewrites them on every start, so edits made in the admin editor don't survive a restart |
| Scholarships | A curated directory of real, named international undergraduate scholarships |
| Practice questions | Written for Arrow in the Cambridge style (O Level Physics 5054, one chapter so far), refreshed from `backend/app/data` on every start |
| Past papers | Linked from [PapaCambridge](https://pastpapers.papacambridge.com/). Arrow hosts no papers and isn't affiliated with Cambridge International. |

**About the past papers:** Arrow builds the standard Cambridge filename (for example `9702_s23_qp_22.pdf`), checks
that the file exists, and links to or embeds PapaCambridge's copy. To browse many sessions at once, it reads
PapaCambridge's listing pages and caches them.

## Security and privacy

Found a vulnerability? Please report it privately, as [`SECURITY.md`](SECURITY.md) describes, not in a public issue.

- **Two-factor sign-in:** every sign-in requires a 6-digit code sent by email, valid for 10 minutes with 5 attempts.
- **Confirmed sign-up:** creating an account emails a 6-digit code first; the account exists (and is signed in) only once
  it's entered, so nobody can claim an address they can't read. Admin rights also need a confirmed address.
- **Password reset** codes expire after 15 minutes, and the reset form never reveals whether an email is registered.
- **Rate limits** on sign-in, registration, password reset and the past-paper endpoints, and a daily allowance on
  every AI feature so no single account can run up the AI bill. See [Limits and quotas](#limits-and-quotas).
- **Passwords** are hashed, a minimum strength is enforced, signed-out sessions are revoked on the server, and a password
  reset signs the account out everywhere.
- **Upload size** is capped at 10 MB per file. Cross-origin requests are limited to the site's own origins.
- **Headers:** every page carries a Content-Security-Policy (`_CSP` in `main.py`: Arrow's own files, Google Fonts,
  the unpkg and jsDelivr scripts, Google's document viewer in a frame), plus HSTS, nosniff and frame protection.
  Versioned static files (`?v=N`) are cached for a year; others for an hour. An unknown address gets a page
  (`frontend/404.html`) with links back into Arrow.
- **Accounts** can be suspended, banned or deleted from the admin panel, and students can delete their own (Profile →
  Account, with their password). Both deletions go through `_erase_user`, which removes everything tied to the
  account and logs only the account number and dates.
- **Analytics are first-party.** Events go to Arrow's own database, not a third-party tracker. Each browser gets a
  random visitor ID so the admin's own browsing can be kept apart from real visitors and repeat visits can be counted
  once. It contains nothing personal, but events logged while signed in store it next to the account, so a browser that
  has signed in can be tied to that account.

## Running it locally

Requirements: Python 3.12 and Git. Tesseract is optional; it's used only for the OCR fallback.

```bash
git clone https://github.com/mdmuntasir2029-del/arrow.git
cd arrow

python -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt

cp .env.example .env              # add the AI keys for the features you want to try
uvicorn app.main:app --app-dir backend --reload
```

Open **http://localhost:8000**. The first run creates and seeds a local SQLite database (subjects, statistics,
universities, scholarships and sample questions). No separate setup step is needed.

To run the backend tests, install the test tools too (no keys or network needed; the tests use their own
throwaway database):

```bash
pip install -r requirements-dev.txt
python -m pytest
```

## Configuration

Every environment variable is documented in [`.env.example`](.env.example). The app degrades gracefully
without most of them:

| Variable | Used for | If it's missing |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection | Falls back to a local SQLite file |
| `SECRET_KEY` | Signing sign-in tokens | A random key per start (everyone is signed out on each restart). **Always set it in production.** |
| `ANTHROPIC_API_KEY` | Claude features (image/document reading, chat, grades overview) | Those features return an error; OCR falls back to Tesseract where it can |
| `GROQ_API_KEY` | Llama features (scoring, matching, marking, question generation) | Rule-based fallbacks are used where they exist |
| `BREVO_API_KEY` / `SENDGRID_API_KEY` / `SMTP_*` / `FROM_EMAIL` | Sign-up and sign-in codes, password resets and scholarship reminders | Emails are printed to the server log instead of being sent |
| `REMINDER_EMAILS` | `on` lets scholarship deadline reminders be emailed. **Set it on production only** | No reminders are emailed (staging, demo copies and local runs) |
| `VERDICT_TOOLS` | `on` or `off` forces the advice tools on or off | On for staging and local addresses, off everywhere else (see [The hidden advice tools](#the-hidden-advice-tools)) |
| `ENABLE_API_DOCS` | Serving the interactive API docs at `/docs` | No API docs |

## External services and API keys

Every third-party service Arrow talks to. **Key values are never stored in the repo.** They live in Railway's
service variables (separately for staging and production) and, for local work, in an untracked `.env`. To view or
rotate one, open the provider's dashboard, then update the variable in Railway (*service → Variables*). Railway
redeploys automatically.

### Backend (needs a key)

| Service | What Arrow uses it for | Model / endpoint | Key variable | Where the key is managed |
|---|---|---|---|---|
| **Anthropic** (Claude) | Reading images and documents: Scripted, transcript and grade-sheet OCR, Notes → Questions, admin question import | `claude-sonnet-4-6` | `ANTHROPIC_API_KEY` | console.anthropic.com → API Keys |
| **Anthropic** (Claude) | Text only: Arrow AI chat, Today's plan and the Grades Overview commentary | `claude-haiku-4-5-20251001` | `ANTHROPIC_API_KEY` (same key) | as above |
| **Groq** (Llama) | Scoring, matching, marking and question generation: advisors' compatibility and pathways, university admission likelihood, scholarship matching, mock-test and quiz marking, weakness tests | `openai/gpt-oss-120b` via `llama_service.ask_json()` (`GROQ_MODEL` overrides) | `GROQ_API_KEY` | console.groq.com → API Keys |
| **Brevo** | Transactional email (first choice if set) | `api.brevo.com/v3/smtp/email` | `BREVO_API_KEY`, `FROM_EMAIL` | app.brevo.com → SMTP & API |
| **SendGrid** | Transactional email (used if Brevo isn't set) | `api.sendgrid.com/v3/mail/send` | `SENDGRID_API_KEY`, `FROM_EMAIL` | app.sendgrid.com → Settings → API Keys |
| **SMTP** (e.g. Gmail) | Transactional email (last resort) | `SMTP_HOST:SMTP_PORT` | `SMTP_USER`, `SMTP_PASS`, `FROM_EMAIL` | the mail provider (for Gmail, an app password) |
| **PostgreSQL** (Railway) | The production and staging databases | — | `DATABASE_URL` | Railway → the Postgres service → Variables |
| **Arrow itself** | Signing sign-in tokens (JWT) | — | `SECRET_KEY` | any long random string; changing it signs everyone out |

### Backend (no key)

| Service | Used for |
|---|---|
| **PapaCambridge** | Past papers. Files are HEAD-checked (`/api/past-papers/check`) and listing pages are read for browse mode (`/api/past-papers/browse`). PDFs are linked or embedded, never downloaded or re-served. |
| **Tesseract OCR** | Local OCR fallback when the Claude vision call fails. Installed by `nixpacks.toml`; not an external API. |

### Frontend (loaded from CDNs, no key)

| Library | Source | Pinned? |
|---|---|---|
| Google Fonts (Geist, Geist Mono) | fonts.googleapis.com | — |
| Lucide icons | `unpkg.com/lucide@1.78.0` | Yes |
| Chart.js | `cdn.jsdelivr.net/npm/chart.js@4.6.1` | Yes |
| html2canvas (Download as image) | `cdn.jsdelivr.net/npm/html2canvas@1.4.1` | Yes |
| flag-icons | `cdn.jsdelivr.net/npm/flag-icons@7.6.0` | Yes |

A new outside source must also be added to the Content-Security-Policy (`_CSP` in `main.py`), or browsers block it.

The loading-screen font (DM Serif Display Italic) is self-hosted in `frontend/fonts/`.

## Hackathon demo data

On `hackathon-works`, `backend/app/demo_seed.py` fills one fictional student, "Ayaan Karim (sample student)", with
four weeks of history (subjects, tasks, focus sessions, complete papers and practice results, dated from today) and
can link a fictional parent. It runs only where `ARROW_ENV=demo`:

```bash
cd backend && ARROW_ENV=demo python -m app.demo_seed --email <a demo inbox> --guardian-email <another> --reset
```

On the hackathon Railway environment, `ARROW_ENV=demo` and `DEMO_STUDENT_EMAIL` make startup seed it once
(`DEMO_SEED_RESET=on` rewrites it on every start). A new account gets a random password: set one with
**Forgot password**, which also proves the inbox. The AI features in the demo still run live.

## Limits and quotas

### Arrow's own limits

| What | Limit | Counted by | Where it's set |
|---|---|---|---|
| Each AI feature (see below) | **None on `hackathon-works`** (`AI_LIMITS_ON = False`); 10 uses a day on `main` | account, separately per feature | `AI_DAILY_LIMIT` and `AI_LIMITS_ON` in `backend/app/services/ai_quota_service.py` |
| Register | 5 an hour | IP address | `@limiter.limit` in `main.py` |
| Sign in / verify 2FA code | 10 a minute each | IP address | `main.py` |
| Forgot password | 5 an hour | IP address | `main.py` |
| Reset password | 10 an hour | IP address | `main.py` |
| Past papers: check files / browse | 30 a minute / 20 a minute | IP address | `main.py` |
| Send us a message | 5 an hour, up to 2,000 characters each | IP address | `main.py` |
| Delete my account | 10 tries an hour, needs the password | IP address | `main.py` |
| 2FA sign-in code | valid 10 minutes, 5 attempts | — | `main.py` |
| Password-reset code | valid 15 minutes | — | `main.py` |
| Upload size | 10 MB per file | — | `MAX_UPLOAD_BYTES` |
| Notes → Questions | up to 4 pages per quiz | — | frontend |
| Chat memory | last 20 messages, cleared on reload | — | frontend |
| Answer pad | a picture of up to 2 MB sent to Arrow AI; pads kept for the latest 30 papers, in the browser | — | `main.py` (`/api/chat`), `app.js` (`PAD_KEEP`) |
| Past-paper check | up to 16 files per request | — | `main.py` |
| Past-paper browse | up to 36 sessions per request | — | `main.py` |

**The AI daily allowance.** Each AI feature has its own allowance per account:

| Feature key | Endpoint |
|---|---|
| `chat` | `POST /api/chat` |
| `scripted` | `POST /api/parser/diagnostics` |
| `transcript` | `POST /api/parser/transcript` |
| `notes_quiz` | `POST /api/notes/generate-questions` |
| `notes_answer_check` | `POST /api/notes/check-answer` |
| `mock_marking` | `POST /api/mocktests/submit` |
| `weakness_test` | `POST /api/mocktests/weakness-test` |
| `planner` | `POST /api/planner/today` (Today's plan) |
| `advisor` *(staging only)* | `POST /api/recommend` (O and A Level Advisors) |
| `university_check` *(staging only)* | `POST /api/recommend` (University Checker) |
| `scholarship_match` *(staging only)* | `POST /api/scholarships/match` |
| `grades_overview` | `GET /api/profile/grades-overview` |

How it works:
- **Window:** the 24 hours start at an account's first use of a feature. The allowance isn't reset at midnight.
- **Headers:** every AI response carries `X-AI-Limit`, `X-AI-Remaining` and `X-AI-Reset` (a Unix time).
- **Warning:** the frontend shows a small notice once 3 or fewer uses are left, saying when the allowance resets.
- **Limit reached:** the endpoint answers `429`, and the frontend says in the user's local time when the
  allowance comes back.
- The admin panel's question import isn't limited.

Things to know about the allowance:
- **Counts are in memory.** Every deploy or restart gives everyone a fresh allowance. Making them strict would
  mean storing them in Postgres or Redis.
- **Failed calls don't count.** A use is counted when the request is accepted and given back if the call fails
  (an AI error, a blank page, bad input), or when a fallback answers instead of the AI (the chat's "isn't available"
  reply included).
- **Some features use more than one at a time:**
  - Scripted counts each page of a multi-page upload.
  - Notes → Questions counts each short-answer check.
  - The O Level and A Level Advisors share the `advisor` allowance; University Checker has its own
    (`university_check`), chosen in `_recommend_quota` by whether A Level grades were sent. Signed out, or once the
    `advisor` allowance is used up, the advisors still answer on the same rules without the AI.
  - Transcript uploads share `transcript` across every page that offers them.
- **Only AI work counts.** Multiple-choice answers are marked against the key, so topical practice (saved after
  every answer) and multiple-choice mock papers never use `mock_marking`; only a submission with written answers does.
  Grades Overview uses one only when the grades changed and Claude writes a new commentary; opening it again
  doesn't, and at the limit the grades still show, without a new commentary.

### The providers' limits

Anthropic and Groq each cap requests and tokens per minute according to the account's tier (see each console's
*Limits* page). Groq's free tier is the tighter of the two. Arrow doesn't retry when a provider returns
"too many requests"; the feature simply fails with its usual error message.

## Known quirks and gotchas

Small things that are easy to trip over.

**Past papers**
- Papers without variants are `qp_1`, not `qp_11`. Some subjects zero-pad (`qp_01` alongside `ms_1`); Arrow
  treats 1 and 01 as the same paper.
- PapaCambridge redirects a missing file to its homepage (302), which is why every file is HEAD-checked first.
- O Level grade thresholds only exist from about 2015 onwards.
- caiefinder.com and gceguide.com were found redirecting to a gambling-spam site (Oct 2026). Don't link them.
- The 106 past-paper subjects (`PP_SUBJECTS` in `app.js`) are a separate list from the 48 advisor subjects in
  the database.

**Frontend**
- Page ids in the code don't match the names users see:

  | Page id | Name users see |
  |---|---|
  | `diagnostics` | Scripted |
  | `mocktests` | Test Yourself |
  | `dashboard` | Subject Analytics |
  | `home` | Today |
- **Cache busting:** `index.html` loads `style.css?v=N` and `app.js?v=N`. Bump `N` on every change to either,
  or returning users keep the old file.
- **Page paths:** a new page path must be added to both `TAB_PATHS` (`app.js`) and `APP_PAGE_PATHS` (`main.py`).
- **Admin lists:** `ADMIN_EMAILS` (`main.py`) controls access. `VISIT_ADMIN_EMAILS` (`main.py`) only decides which
  visits count as "Admin" in the analytics. The frontend has no list of its own.

**Admin panel: accounts and access**
- **Who can open it:** the panel needs one of the two addresses in `ADMIN_EMAILS` (`main.py`). `VISIT_ADMIN_EMAILS` has
  a third address, whose activity counts as "Admin" in the analytics but which gets a `403` on the panel itself.
- **The browser only gets a flag:** sign-in and `/api/auth/me` return `is_admin`, which shows the nav button and opens
  `/admin-panel`, so the admin addresses aren't in the public page source. The list in the panel's note comes from
  `/admin/analytics`, which only admins can call. Faking the flag only reveals an empty panel, as the API checks for itself.
- **Admin accounts are protected:** the panel can't ban, suspend, delete or set a password for an address in
  `ADMIN_EMAILS`, so an admin can't lock themselves or the other admin out. Lifting an existing ban or suspension is
  still allowed. Admins change their own password through *Forgot password*. The third analytics address isn't protected.
- **Ban and suspend** are toggles that apply on the user's next request, even if they're already signed in. Each
  asks for confirmation first; lifting one doesn't. Banning
  clears a suspension, and unbanning doesn't bring it back. A banned user can't be suspended until they're unbanned.
- **Password resets end sessions:** Set PW and *Forgot password* both sign the account out on every device, using
  `users.tokens_valid_after`. The user sees a sign-in prompt on their next page load. Set PW doesn't email them, so tell
  them yourself.
- **Delete** is permanent and goes through `_erase_user`, which also deletes the user's activity, results, saved
  grades, messages, reminders and generated weak-topic questions, so analytics totals can go down. A new table with a
  `user_id` must be added there. Any signed-out
  visits from their browsers stay, but they lose the link to the account and count as separate visitors.
- **Deletions are logged** (`deleted_accounts`): the account's number, when it joined, when it was deleted and which
  admin deleted it, never the person's name or email. The users table's # is a row count (it matches the user count);
  hovering it shows the account ID. IDs are never reused, so "Missing account IDs" under the table explains every gap:
  a logged deletion, or "no record" for one from before the
  log began (or a sign-up that failed at its last step, which also uses up a number in Postgres). A student's own
  deletion is logged as deleted by "the account holder".
- **Messages** (`feedback_messages`, from "Send us a message", `js/feedback.js`): signed-in senders are known by their
  account; signed-out ones may leave an email to reply to. A hidden field catches bots, which are told it was sent but
  aren't stored. Nothing is emailed. Deleting an account also deletes its messages.
- **Refreshing:** user and analytics data load when the panel opens or when you press its refresh button. The
  External/Admin switch only redraws what's already loaded.
- **`/admin/debug`** has no button of its own. The panel uses it to show the masked database URL beside the user count,
  and it also returns the number of pending password-reset codes.

**Admin panel: university editor**
- It's at `/admin.html`, linked from the top of the panel, and uses your Arrow sign-in, so there's no separate key.
  Anyone can load the page itself, but without an admin sign-in it only shows a message and the API refuses them.
- **Edits don't last:** the seed rewrites every entry's requirements, programme, notes and source from
  `university_data.py` on each start, so a change made here is lost at the next deploy. Change the file instead, and
  only with an official source.

**Admin panel: question banks**
- **File types:** imports take a PDF, Markdown or plain text file of up to 10 MB. Images aren't accepted.
- **Review before saving:** extraction saves nothing. You see every question, can correct an answer or untick a row, and
  then press Import. Leaving the page before that discards the extraction, and the AI call has already been paid for.
- **Check the flagged answers:** if the file has no mark scheme, Claude works out the answers and explanations itself,
  and those rows are marked "AI answer: check this". Explanations can be edited only after import, through the API.
- **Duplicates are skipped:** a question already in that subject's bank, ignoring case and spacing, can't be imported.
  Two genuinely different questions with identical wording can't both be in one bank.
- **Large files:** a file with too many questions can run out of AI output and fail with a message to split it. The
  import is exempt from the daily AI allowance, so every upload costs API credit.
- **Removing questions:** **Clear All** wipes a whole bank after one confirmation, with no undo. **Manage Topical Bank**
  can rename or remove a subject, chapter or topic, but only for Topical Training; the panel's only removal option for
  Mock Tests is Clear All. Weakness Practice questions are generated per user and aren't managed from the panel.

**Admin panel: analytics**

Visits and unique visitors:
- A **visit** is one page load, so reloads count. Switching tabs inside the app doesn't.
- **Unique visitors** works out who each page load belongs to and counts each person once, using the first rule that
  applies:

  | Page load | Belongs to |
  |---|---|
  | Signed in | That account |
  | Signed out, on a browser that has only ever signed in to one account | That account, even if the sign-in came later |
  | Signed out, on a browser with a visitor ID (never signed in, or used by several accounts) | That browser |
  | Signed out, no visitor ID (before 26 Oct 2026, or storage blocked) | Nobody: not counted, and shown in a note on the card |

- **Example:** Sara loads the site on a laptop signed in and then reloads, and loads it on a phone signed out
  before signing in there later. A tablet that never signs in loads it twice. One more load has no visitor ID. That's
  6 visits and 2 unique visitors (Sara and the tablet), with 1 visit that can't be identified.
- **It's an estimate:** it recognises browsers and accounts, not people. Signed-out use of two devices, a new incognito
  window, cleared browser data and bots all add extra visitors. People sharing a browser, and the visits with no ID,
  mean some aren't counted.
- **A shared computer** counts one visitor per account, plus one more if it also has signed-out visits. Accounts aren't
  merged just because they used the same browser, so one school computer can't collapse its users into one person.
- **Each period is counted on its own,** so someone who came in September and November counts once in all time.
  External and Admin are counted separately too, so one person can appear in both.
- **History:** visits have been logged since 1 Sep 2026 and visitor IDs since 26 Oct 2026, and nothing is backfilled.
  Staging and production have separate databases, so their numbers are unrelated.

External or Admin:
- **The label isn't stored.** It's worked out each time the panel loads, using the visitor ID and account on each
  event. A browser's first admin sign-in therefore moves its earlier signed-out activity from External to Admin, while
  the stored rows and the ID itself stay the same.
- **Shared browsers:** once an admin signs in on a browser, everything from that browser counts as Admin from then on,
  including other people and other accounts. Only clearing that browser's data ends this.
- **Separate sites:** browser storage is per site, so signing in as an admin on production doesn't label your visits
  to staging.

Other figures:
- **Logged by the browser:** events are sent from the page, so anything that blocks the script goes uncounted. Simple
  crawlers don't count, but bots that run JavaScript do.
- **Events can be faked:** `/api/analytics/event` accepts events without signing in, and the visitor ID isn't verified.
  This only affects the analytics, not anyone's permissions.
- **Feature usage** adds up page opens and actions, so features that log actions score higher for the same traffic. The
  A Level Advisor, Subject Analytics and the Scholarship Finder only log page opens; A Level transcript
  uploads aren't logged. Site visits, opens of Overview, Profile and the Admin Panel, and `uni_search` aren't counted as
  feature use. An event type with no name in `_FEATURE_EVENTS` (`main.py`) still appears, with a name made from its ID.
- **Pie colours follow rank,** so a feature can change colour when you switch audience. The top five get a colour and
  the rest share grey, because there are more features than colours that stay distinct.
- **Top Universities Searched is misnamed:** it counts universities that appeared in University Checker *results*
  (`uni_search` fires once per result), not names people typed.
- **Geographic Distribution** comes from the signed-in user's profile when the event was logged, not their IP address.
  Signed-out activity and profiles with no country aren't included, and older rows keep the old country if a user moves.
- **Short lists:** Geographic Distribution and Top Universities show their top 12. Feature usage shows everything.
- **Periods:** days are UTC, so a Bangladesh evening can land on the next day. The weekly pie uses Monday-start weeks
  while the 8-week tiles are a rolling 56 days, so their totals can differ. Website Visits covers the periods shown on
  it, while the Usage Analytics lists cover everything in the database.
- **Empty pies:** the visit pies draw equal slices when there's no data, and only the tooltip says there are no visits.

**Backend and deployment**
- **Postgres driver:** `DATABASE_URL` is rewritten to `postgresql+psycopg2://` because SQLAlchemy 2.1+ defaults to
  psycopg3, which isn't installed. An unpinned rebuild once took production down this way, so `requirements.txt`
  now pins every package to the version production runs. Upgrade on purpose: change the pin, run the tests, and
  try it on staging first. Test tools are in `requirements-dev.txt`.
- **Migrations:** `create_all` never alters existing tables. New columns go in `_run_column_migrations()`, in both
  the Postgres and the SQLite list, and must be safe to run on every startup.
- **NULL handling:** production is Postgres, so `!=` and `NOT IN` filters silently drop NULL rows. Add explicit
  `IS NOT NULL` guards (see `_admin_activity_filter`).
- **IP-based limits on Railway:** every request reaches the app from Railway's proxy, so the limits key on the last
  `X-Forwarded-For` entry, the one the proxy adds (`_client_ip` in `main.py`). Earlier entries can be typed by the
  client and are ignored.
- **`SECRET_KEY`:** without it, the app makes a random key at each start, so sign-ins end on every deploy. It must always be set in Railway.
- **`ENABLE_API_DOCS`:** set it to serve the interactive API docs at `/docs`; they're off otherwise.
- **Deploys:** Railway deploys are sometimes slow or don't start, especially on staging. Check that the site serves
  the new `app.js?v=N`; if it doesn't, use *Deployments → Deploy latest commit* in the dashboard.
- **Testing:** the backend tests in `tests/` (pytest) cover sign-in and sign-up codes, who may call what, the hidden
  advice tools, the AI allowance, account deletion, and the public pages and headers. They use a throwaway SQLite
  database and never call the AI providers or send email. There are no frontend tests.
- **Line endings:** the working copy is CRLF (`core.autocrlf=true`). Scripted edits must keep CRLF or the whole
  file shows as changed.

## Deployment

Arrow runs on Railway with a PostgreSQL database attached. Configuration is in [`railway.toml`](railway.toml)
and [`nixpacks.toml`](nixpacks.toml), which installs Tesseract.

There are two environments, one per branch:

| Branch | Environment | Purpose |
|---|---|---|
| `staging` | Staging | Every change lands here first for testing |
| `main` | Production (the live site) | Updated only once staging has been checked |

Pushing to a branch redeploys its environment. Database schema changes are applied automatically on startup by
idempotent migrations, so a deploy needs no manual database step. GitHub Actions runs a compile check on the
backend, the backend tests and a syntax check on `app.js` for every push and pull request to `staging` and `main`.

## Project structure

```
backend/
  app/
    main.py               # FastAPI app: routes, startup migrations, static serving
    models.py             # SQLAlchemy models
    schemas.py            # Pydantic request/response schemas
    seed.py               # First-run seed data
    core/database.py      # Engine and session setup (PostgreSQL / SQLite)
    services/             # Business logic, one module per feature area
      recommendation.py         # Advisors: compatibility, prerequisites, pathways, universities
      university_data.py        # Checked university requirements (rewritten into the database on every start)
      ocr_service.py            # Transcript reading and Scripted diagnosis (Claude + Tesseract)
      notes_service.py          # Notes → Questions
      mock_test_service.py      # Topical training, mock tests, weakness tests, marking
      scholarship_service.py    # Scholarship matching
      chat_service.py           # Arrow AI chat
      ai_quota_service.py       # The daily AI allowance
      email_service.py          # Brevo / SendGrid / SMTP delivery
      ...
    data/                 # Bundled data (QS rankings, practice questions)
frontend/
  landing.html            # Homepage, served at /
  features.html           # Features page, served at /features
  404.html                # Page for unknown addresses
  assets/                 # Design kit used by the marketing pages (cut down to the files they load)
  index.html              # Single-page app shell (every page is a section)
  admin.html              # University-requirements editor
  js/app.js               # All client-side logic
  js/theme.js             # Light / dark theme switch, shared by every page
  js/demos.js             # The features page's live tool demos (with css/demos.css)
  js/feedback.js          # "Send us a message" dialog (with css/feedback.css)
  css/style.css
  img/, fonts/            # Logo, favicons, self-hosted loading-screen font
docs/
  FEATURE_GUIDE.md        # Full guide to every page
tests/                    # Backend tests (pytest), run from the repo root
```

## License

See [`LICENSE`](LICENSE). All rights reserved. This repository is shared publicly to read and reference, not to
fork, reuse or redistribute.
