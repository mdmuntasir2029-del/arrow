# CLAUDE.md

Context for AI coding agents working on Arrow. The README explains what the product is; this file covers how to work
on it safely and the decisions that aren't visible in the code.

## What Arrow is

An AI academic platform for Cambridge O Level / AS & A Level students and Bangladesh's SSC/HSC curriculum: subject
advisors, past papers, practice tests, script and notes analysis, university matching and scholarships.
- **Production:** https://arrow-production-a2fd.up.railway.app (deployed from `main`)
- **Staging:** https://arrow-staging.up.railway.app (deployed from `staging`)
- **Docs:** user-facing features are documented in `README.md` and `docs/FEATURE_GUIDE.md`. Update both when a
  feature changes.

## Workflow rules (from the owner, not negotiable)

- **Staging before production.** Commit work on the `staging` branch and push it there first. Push or merge to
  `main` only when the owner explicitly says so. `main` is the live site, and every push to it deploys production.
  Keep `main` a fast-forward of `staging` (`git push origin staging:main`). Don't cherry-pick, so the branches
  never diverge.
- **Ask before committing or pushing** unless the request already said to. A push to `main` always needs its own go-ahead.
- **Never commit** `download.png`, `pitch-deck/`, `.env`, databases (`*.db`) or `venv/`. They are local only.
- **Commit messages** explain *why*, in the existing style. See `git log`.

## Run, check, test

```bash
# from the repo root (Windows: venv/Scripts/python.exe)
venv/Scripts/python.exe -m uvicorn app.main:app --app-dir backend --port 8765
```
- Locally, the app uses SQLite (`arrow.db`, created and seeded on first run) unless `DATABASE_URL` is set. To test
  without touching that file, point `DATABASE_URL=sqlite:///<some temp path>.db` at a throwaway database.
- **There is no test suite.** CI (`.github/workflows/ci.yml`, on pushes and pull requests to `main`) only runs:
  - `python -m compileall -q backend/app`
  - `node --check frontend/js/app.js`

  Run both before every push.
- **Backend:** test with `fastapi.testclient.TestClient(app)`. Create users with
  `User(name=..., email=..., password_hash=hash_password(...))` and tokens with `create_token(user.id)`
  (`app.services.auth_service`).
- **Frontend:** Playwright isn't installed and pip has failed with SSL errors here. Drive headless Edge
  (`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe --headless=new --remote-debugging-port=N`)
  over the DevTools protocol using the `websockets` package that's already in the venv. Headless Edge can't render
  PDFs, so check PDF viewing by its headers instead.
- **Signing in during tests:** set `localStorage.arrow_auth = {token, name, email}` with a token from `create_token`.
  Real sign-in needs an emailed 2FA code.
- **Windows console:** print UTF-8 (`sys.stdout.reconfigure(encoding="utf-8")`). Page titles contain "→", which
  crashes cp1252.

## Architecture

- **Backend:** FastAPI, all routes in one file, `backend/app/main.py`. Business logic lives in
  `backend/app/services/`, one module per feature. Models are in `models.py` and schemas in `schemas.py`.
- **Frontend:** a single-page app, `frontend/index.html` (every page is a `<section id="tab-…">`), plus
  `frontend/js/app.js` (all logic, about 7k lines) and `frontend/css/style.css`. No framework and no build step.
  FastAPI serves `frontend/` as static files from `/`.
- **Landing page:** `frontend/landing.html`, served at `/` by `read_root` (the app paths still serve `index.html`).
  - **How it was built:** with the `design-taste-frontend` skill. Its kit is copied into `frontend/assets/`, cut down
    to the files the page loads. Don't edit kit files; page-specific CSS goes in `landing.html`'s own `<style>`.
  - **Links into the app:** "Create a free account" and "Sign in" go to `/create-account` and `/sign-in`. Leaving
    the app (sidebar logo, Back to `/`) is a full page load to `/`.
  - **Screens on it:** the Past Papers section is a real screenshot (`frontend/img/app-past-papers.jpg`, taken
    signed out so no account shows). The Scripted, practice and advisor pictures are still drawn mock-ups: they need
    the AI to produce real results. Retake the screenshot when the Past Papers page changes.
  - **No loading screen:** the landing page doesn't have one; the loader below is the app's.
- **Sign in / Create account pages:** `/sign-in` and `/create-account` (in `APP_PAGE_PATHS`) serve the app shell;
  `openModal(panel)` in `app.js` shows `#auth-modal` as a full page over the app and puts its path in the address bar
  (`AUTH_PATHS`), `closeModal()` returns to the page underneath, and the popstate handler keeps Back/Forward in step.
  The old `/overview#sign-in` and `#create-account` links still work (`_openAuthFromHash`).
- **Tab ids don't match the visible names:**

  | Tab id | Visible name |
  |---|---|
  | `ssc-advisor` | **HSC** Advisor |
  | `new-ssc-advisor` | **SSC** Advisor |
  | `diagnostics` | Scripted |
  | `mocktests` | Test Yourself |
  | `dashboard` | Subject Analytics |
  | `home` | Overview |

- **Page URLs:** every page has a path (`/past-papers`, `/hsc-advisor`, …). Two lists must stay in sync:
  `TAB_PATHS` in `app.js` and `APP_PAGE_PATHS` in `main.py` (which serves the app shell for each path, plus its
  trailing-slash form). Add a new page to both.
- **Cache busting:** `index.html` loads `/css/style.css?v=N` and `/js/app.js?v=N`. **Bump N whenever you change
  either file,** or users keep the old version. `index.html` itself is served `no-cache`.
- **Database migrations:** `Base.metadata.create_all` doesn't alter existing tables. A new column needs an entry in
  `_run_column_migrations()` in `main.py`, in **both** lists (Postgres: `ADD COLUMN IF NOT EXISTS`; SQLite: plain
  `ADD COLUMN`). Statements must be idempotent, because they run on every startup. Production is Postgres; watch
  out for NULL semantics in SQL filters (see `_admin_activity_filter`).
- **Line endings:** `core.autocrlf=true` and the working copy is CRLF. When editing with a script, read the file,
  convert `\r\n` to `\n`, edit, then write it back with `\r\n`. Otherwise multi-line matches fail or the whole
  file's line endings change.

## AI

| Model | Used for | Where |
|---|---|---|
| `claude-sonnet-4-6` | Anything that reads an image or document: Scripted, transcript OCR, Notes → Questions, admin question import | `ocr_service.py`, `notes_service.py`, `mock_question_import_service.py` |
| `claude-haiku-4-5-20251001` | The chat assistant and the Grades Overview commentary | `chat_service.py`, `grades_overview_service.py` |
| `llama-3.3-70b-versatile` (Groq) | Scoring, matching, marking and question generation | `llama_service.ask_json()`, used from `recommendation.py`, `scholarship_service.py`, `mock_test_service.py`, `notes_service.py` |

Tesseract OCR is the fallback when the vision API fails. Blank images are filtered out locally before any API call.

**AI daily allowance:** each AI endpoint signs the user in with `Depends(ai_quota("<feature>"))` instead of
`Depends(get_current_user)` (`backend/app/services/ai_quota_service.py`, `AI_DAILY_LIMIT = 10`). The allowance is
per account, per feature, and lasts 24 hours from the first use; it isn't a calendar day.
- **Every new AI endpoint** must use this dependency.
- **Responses** carry `X-AI-Limit`, `X-AI-Remaining` and `X-AI-Reset`. Once the allowance is used up, the endpoint
  answers 429.
- **Frontend:** `_aiQuotaWarn` and `_showAiLimitReached` in `app.js` read those headers. They're called from
  `apiFetch`, `apiUpload`, and the raw fetches in chat and Notes → Questions.
- **Storage:** counts are in memory, so they reset on every deploy or restart.
- **Other limits:** slowapi (`@limiter.limit`) is used only for the per-IP auth and past-paper limits.
- The README's "Limits and quotas" section lists every limit.

## Decisions already made (don't undo without asking)

- **Past papers are linked, never hosted.** PDFs come from PapaCambridge
  (`https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload/<file>`). Don't download or
  re-serve them (copyright), and don't proxy PDFs through Arrow.
  - **Mirrors:** don't use caiefinder.com or gceguide.com. In Oct 2026 they served or redirected to a
    gambling-spam site.
  - **Missing files:** PapaCambridge 302s a missing file to its homepage, so files are HEAD-checked
    (`/api/past-papers/check`).
  - **Browsing:** browse mode reads PapaCambridge listing pages (`/api/past-papers/browse`, cached).
  - **Filename quirks:**
    - Variant-less papers are `qp_1`, not `qp_11`.
    - Some files are zero-padded (`qp_01` with `ms_1`); treat 1 and 01 as the same paper.
    - O Level grade thresholds only exist from about 2015 onwards.
  - **Subject list:** `PP_SUBJECTS` in `app.js` is a verified list of 106 subjects, separate from the 48 advisor
    subjects in the database.
- **Admin lists** (two of them, kept separate on purpose, and both only in the backend so the public page source
  doesn't reveal the addresses):
  - `ADMIN_EMAILS` in `main.py` gates the admin panel and admin API. The frontend gets an `is_admin` flag from sign-in
    and `/api/auth/me`, which only shows the nav button and opens the page. Don't add an email list to `app.js`.
  - `VISIT_ADMIN_EMAILS` in `main.py` only decides which activity counts as "Admin" rather than "External" in the
    analytics. It also covers signed-out events from any browser (`activity_logs.visitor_id`) that has ever signed
    in to one of those accounts.
- **Colours:** white cards on the original cream page. The owner tried caramel palettes and reverted them, so don't
  restyle globally without being asked. In Nov 2026 the owner asked for a full UI restructure, starting with the
  landing page, then the whole app (Nov 2026). Both now share one look: the logo teal (`#3f8f90` for buttons and
  focus rings, with near-black labels for contrast) on a cool off-white (`#f7f9f9`), white cards on 1px hairlines,
  a light sidebar, Geist for everything and Geist Mono for codes and figures, sentence case everywhere, no
  gradients, glows or uppercase labels. The tokens are the `:root` block at the top of `style.css`; the
  "ARROW 2026" section at the end of the file overrides the older layers above it, so add new rules there.
  `PRODUCT.md` holds the product facts the design work relies on.
- **Loading screen:**
  - **Parts:** `#app-loader` in `index.html`, `_hideAppLoader` in `app.js`, and the `.app-loader*` styles in
    `style.css`.
  - **Headline:** "the direction you needed." in DM Serif Display Italic (self-hosted in `frontend/fonts/`), logo teal `#54a4a5`.
  - **Intro only:** the motion runs from an **inline script** right after the loader markup. Each visit picks one of
    six intro styles, with a randomised progress bar and duration. That variety is intentional. **No outro and no
    fade:** the owner asked for both to be removed.
  - **Timing:** it stays up for at least `LOADER_MIN_MS` (3–4.4s) and at most 8s.
- **Email** is sent in only three cases: the sign-in 2FA code, the password-reset code, and scholarship deadline
  reminders (a daily check, 14 days before the deadline). Don't add others without asking.

## Deployment (Railway)

- **Build:** Nixpacks (`railway.toml`, `nixpacks.toml`, which installs Tesseract). Start command:
  `uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port $PORT`. Each environment has its own Postgres.
- **Postgres driver:** `DATABASE_URL` is rewritten to `postgresql+psycopg2://` in `core/database.py`, because
  SQLAlchemy ≥2.1 defaults to psycopg3, which isn't installed. An unpinned rebuild once took production down this way.
- **Deploys can be slow or not start at all,** especially on staging. Confirm a deploy by fetching the site and
  checking that it serves the new `app.js?v=N`. There's no Railway CLI here; if a deploy doesn't appear, ask the
  owner to check the Railway dashboard (Deployments → Deploy latest commit).
