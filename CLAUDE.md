# CLAUDE.md

Context for AI coding agents working on Arrow. The README explains what the product is; this file covers how to work
on it safely and the decisions that aren't visible in the code.

## What Arrow is

An AI academic platform for Cambridge O Level / AS & A Level students and Bangladesh's SSC/HSC curriculum: subject
advisors, past papers, practice tests, script and notes analysis, university matching and scholarships.
- **Production:** https://myarrow.study (deployed from `main`; also answers at its Railway address,
  https://arrow-production-a2fd.up.railway.app, but canonical links, share tags and the sitemap name `SITE_URL`,
  https://myarrow.study). `www.myarrow.study` is a Railway custom domain too, but `_www_to_bare_domain` in `main.py`
  redirects every request on it to `myarrow.study` (301, or 308 for a POST), because sign-in and saved data live
  in the browser per exact address.
- **Staging:** https://arrow-staging.up.railway.app (deployed from `staging`)
- **Docs:** user-facing features are documented in `README.md` and `docs/FEATURE_GUIDE.md`. Update both when a
  feature changes.

## Workflow rules (from the owner, not negotiable)

- **Staging before production.** Commit work on the `staging` branch and push it there first. Push or merge to
  `main` only when the owner explicitly says so. `main` is the live site, and every push to it deploys production.
  Keep `main` a fast-forward of `staging` (`git push origin staging:main`). Don't cherry-pick, so the branches
  never diverge.
- **Ask before committing or pushing** unless the request already said to. A push to `main` always needs its own go-ahead.
- **Never commit** `notes/` (the owner's prompts, feature ideas and `download.png`), `pitch-deck/`, `.env`, databases
  (`*.db`) or `venv/`. They are local only, and `.gitignore` keeps them out.
- **Commit messages** explain *why*, in the existing style. See `git log`.
- **Every commit updates every doc it affects, in that same commit** (owner, Dec 2026). Before committing, go
  through each of these and decide for each whether the change touches it:
  - `README.md` and `docs/FEATURE_GUIDE.md`: anything a student or admin sees or does, and every limit (the
    README's "Limits and quotas").
  - `CLAUDE.md`: any new mechanism, rule, file, setting, decision or gotcha a later agent needs, infrastructure and
    workflow included (domains, Railway, DNS, search consoles).
  - `CHANGELOG.md` under `[Unreleased]`, for changes notable to people using Arrow.
  - The app's own help: the /help page (`#help-<tab>`), `_PAGE_HELP_EXTRA`, the tour (`TOUR_STEPS`) and the
    features page.
  - `PRODUCT.md` and `DESIGN.md`, when product facts or the design system change.

  A doc that needs nothing is fine, but decide it doc by doc rather than skipping the check. Say in the report which
  docs were updated. A doc found missing after a commit gets its own follow-up commit straight away.
- **Tool counts stay true (owner, Dec 2026).** Whenever a tool is added, removed, renamed into or out of being a
  tool, or hidden or shown on the live site, check every count of tools the site states (today the homepage's
  "N tools on one free account" pair: the `data-verdict-tool` number with the tools shown, the `data-verdict-live`
  one on the live site) and update it in the same commit. `tests/test_tool_counts.py` works the true numbers out
  from `TAB_NAMES` in `app.js` plus the hidden tools `advice-tools.js` adds (minus `NOT_TOOLS` pages, and minus
  those hidden tools for the live site) and fails
  CI until every "N tools" on the homepage, features page, Today and Help matches. A new page that isn't a tool goes
  in `NOT_TOOLS` with its reason. Test Yourself counts as one tool. A count written another way (in words inside a
  sentence, on a new page) needs adding to that test.

## Skills and their files

The design skills (impeccable, design-taste-frontend, apple-design and the rest) are installed for the user in
`~/.claude/skills/<name>/`: Claude Code only finds a skill one level deep there, so they can't be grouped further.
What they keep in this repo stays where each tool looks for it:
- `.impeccable/`: impeccable's config (`config.json`, tracked: detector ignores such as Geist, the owner's font) and its
  local critique snapshots, hook cache and live-mode state.
- `.taste-skill/`: design-taste-frontend's deal history and checks (ignored).
- `.claude/agents/`: subagents: `arrow-researcher` and `arrow-evidence-reviewer` (on Sonnet) and impeccable's four
  (ignored, like the rest of `.claude/`).
- `frontend/assets/`: design-taste-frontend's kit, cut down to the files the marketing pages load (don't edit).
- `.claude/skills/arrow-release-check/`: the pre-release checklist (ignored, local only). Run it before every push of
  `staging` to `main`; it reports, and the push still needs the owner's go-ahead.
- `.claude/skills/arrow-hide-feature/`: how to hide a feature so the live site sends no trace of it (ignored, local
  only): hidden by the owner's decision (`data-verdict-tool`) or until its content exists (`data-needs-mock`),
  out of the HTML, public JS and CSS and its addresses, with tests, browser checks and scripts. Use it whenever
  something is to be hidden, and show the owner the change before deploying.

## Run, check, test

```bash
# from the repo root (Windows: venv/Scripts/python.exe)
venv/Scripts/python.exe -m uvicorn app.main:app --app-dir backend --port 8765
```
- Locally, the app uses SQLite (`arrow.db`, created and seeded on first run) unless `DATABASE_URL` is set. To test
  without touching that file, point `DATABASE_URL=sqlite:///<some temp path>.db` at a throwaway database.
- **Checks to run before every push** (CI, `.github/workflows/ci.yml`, runs the same):
  - `python -m compileall -q backend/app`
  - `node --check frontend/js/app.js` and `node --check frontend/js/advice-tools.js`
  - `python -m pytest` (from the repo root; `pytest.ini` puts `backend/` on the path)
- **Backend tests** live in `tests/`, one file per area (auth, authorization, the hidden advice tools, the AI
  allowance, account deletion, public pages and headers, the site's tool counts). `tests/conftest.py` sets a throwaway SQLite
  `DATABASE_URL` and blank AI and email keys *before* importing `app.main`, refuses real network calls, and resets
  the rate limiter, the code stores and the AI allowance before each test. Its fixtures: `client` (one
  `TestClient(app)` per run, so the seed runs once), `make_user` (returns `(user, token)`), `admin` (a proved
  `ADMIN_EMAILS` address), `outbox` (captures emailed codes) and `db`. Requests with `headers=LIVE` act as the
  live site (advice tools hidden); TestClient's own host counts as a local run. Mock every AI call by patching the
  name `main` imported (`monkeypatch.setattr(main, "check_short_answer", ...)`) or `llama_service.ask_json`.
  `ARROW_TEST_DATABASE_URL` points the suite at another empty, throwaway database (a local Postgres 18 from the
  portable Windows binaries, for checks that SQLite can't make, like two requests at once).
  A test that shows a real bug is marked `xfail(strict=True)` with the reason, and the product fix is its own
  commit (it then flips to a pass, and strict makes that fail until the mark comes off).
- **Writing your own checks:** use `fastapi.testclient.TestClient(app)`. Create users with
  `User(name=..., email=..., password_hash=hash_password(...))` and tokens with `create_token(user.id)`
  (`app.services.auth_service`). An admin test user also needs `email_verified=True`: admin rights need an
  address proved by an emailed code (`_is_admin` in `main.py`), and emails are stored lower-case.
- **A new table with a `user_id`** goes in `_erase_user` and in `USER_ROWS` in `tests/test_account_deletion.py`;
  a test fails until both know it.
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
  The hidden advice tools' code and styles are their own files, `frontend/js/advice-tools.js` and
  `frontend/css/advice-tools.css` (see the hidden-tools decision).
  FastAPI serves `frontend/` as static files from `/`.
- **Marketing pages** (built with the `design-taste-frontend` skill; its kit is copied into `frontend/assets/`, cut
  down to the files the pages load. Don't edit kit files; page CSS goes in each page's own `<style>`):
  - **Homepage:** `frontend/landing.html`, served at `/` by `read_root`. Only about what Arrow is: the "Success is
    this way" hero (an SVG path scene, drawn and paused by its own script; class `is-way-paused`, because the kit's
    `.is-still` is added after every hero entrance), a statement, three jobs with small live demos, the facts and a
    close. No section nav, no close-word, no loading screen (the loader below is the app's). The statement, facts
    and close size to their content, not the kit's one screen (owner, Dec 2026, in the page's own `<style>`); so
    does the features page's hero. The hero and the tool demos keep a full screen.
  - **Features page:** `frontend/features.html` at `/features` (`read_features`). One section per tool, each beside a
    live demo. Owner rule: **no static images or screenshots** of the tools; every picture is a demo.
  - **Demos:** `js/demos.js` + `css/demos.css` (`?v=N`, bump on change). A `.dm[data-loop]` is a small HTML copy of a
    tool that plays a scripted run: `data-at`, `data-out`, `data-on`, `data-type`, `data-count`, `data-press`,
    `data-down`, documented at the top of `demos.js`. Every demo has a `.dm-pause` button and rests in its finished
    state under reduced motion.
  - **Signed-in state:** both pages swap `[data-signed-in]` / `[data-signed-out]` items from `localStorage.arrow_auth`.
    The features page's "Sign in to go on a quick tour" (`/sign-in?tour=1`) shows only signed out.
  - **Links into the app:** "Create a free account" and "Sign in" go to `/create-account` and `/sign-in`. Leaving
    the app (sidebar logo, Back to `/`) is a full page load to `/`.
- **Quick tour:** `TOUR_STEPS` / `startTour()` in `app.js` walk every tool. `?tour=1` (or the Help page button, signed
  out) sets `sessionStorage.arrow_tour = 'pending'`, and `authUpdateUI` starts the tour once the user is signed in.
  Steps switch tabs with `replaceState`, so the tour doesn't fill the Back history. A new tool needs a tour step.
  The tour never moves by itself (owner, Nov 2026); its bar shows progress through the steps.
- **Send us a message:** `js/feedback.js` + `css/feedback.css` (self-contained, so one dialog serves the app, the
  homepage and the features page; `?v=N`, bump on change). Any `[data-feedback-open]` button opens it. It posts to
  `/api/feedback` (5 an hour per IP, hidden `website` field for bots) into `feedback_messages`, read in the admin panel's
  Messages card. Never emailed (see Email below).
- **Deleting an account:** the admin panel's Delete and a student's own **Delete my account** (Profile → Account,
  `DELETE /api/auth/account`, password required, not for admin addresses) both go through `_erase_user` in `main.py`,
  which clears every table that points at the user explicitly (SQLite ignores cascades; weak-topic questions have
  none) and logs the deletion in `deleted_accounts`. A new table with a `user_id` goes in that list.
- **Answer pad (Dec 2026):** Past Papers' viewer has a canvas pad beside the paper (`_pad`, `_wireAnswerPad` in
  `app.js`; shown only when the paper has a question paper). Strokes are kept per paper in
  `localStorage.arrow_pad_<qp file>` (latest 30). A selection is sent as a PNG crop, never the PDF (it's a
  cross-origin gview frame, and Arrow mustn't proxy papers): **Check my answer** puts it in Scripted's first slot
  (`file._arrowPad` adds `question_paper_file`, `question_ref`, `from_answer_pad` to that page's upload), and
  **Ask Arrow AI** attaches it to the chat (`window.arrowChatAttach`; `/api/chat` takes `image`, `paper_file`,
  `question` for that message only). Both send the question paper as a Claude URL document, and retry without it
  if it can't be fetched.
- **Help page:** `/help` (tab `help`, opened from the Help button beside Dark mode). It lists every tool, what it
  needs and whether it needs an account, plus the keyboard shortcuts. Update it when a tool is added or renamed.
- **Step-by-step tools:** the HSC Advisor, SSC Advisor and University Checker are wizards like the O Level Advisor:
  a `[data-wizard]` with a step bar and `.wizard-step[data-wstep]` panels, moved by `_wizGo()`. Buttons with
  `data-wiz-go="n"` change step, after the `_WIZ_CHECKS` test named in `data-wiz-check`. University Checker has two
  sets of steps 2–4 (`[data-wmode]`), chosen by the wizard's `data-mode`; the step labels come from
  `data-label-cambridge` / `data-label-national`. Each tool's calculate handler calls `_wizGo` to its last step.
- **Results lead on:** each wizard's last step ends in a primary `[data-next-tool]` button (SSC → HSC Advisor →
  University Checker's HSC mode with the SSC GPA filled in → Scholarship Finder). Fit and eligibility words use
  the calm ink/teal styles in the "Round 7" CSS block; never red, amber or green.
- **Phones (≤768px):** the sidebar is an icon strip; its footer (account, Help, Dark mode) opens as a sheet from the
  menu button (`_sidebarSheet`). Nav buttons are named by `aria-label`; the hover/focus tooltip is `#nav-tip`
  (laptop layout only), filled from `TAB_SUBTITLES`.
- **Search and page help:** `openSearch()` (Ctrl K, `#open-search-btn` in every page header) searches
  `TAB_NAMES`/`TAB_SUBTITLES` plus `_SEARCH_EXTRA`, and `_searchQueryItems()` turns a paper code or subject (from
  `PP_SUBJECTS`) into results that open the paper, the subject's papers or its statistics. `#page-help-btn` shows the
  `#help-<tab>` entry in the notice dialog, plus `_PAGE_HELP_EXTRA[tab]`, with **All of Help** to open /help there.
  Things that change without a page load are announced through `_announce()` (`#sr-status`).
- **Grade tables:** every one has class `grade-table` (one look, in the style.css block of that name).
  The Cambridge rows come from `_appendGradeRow()`. `_wirePasteGrades()` adds **Paste a list of grades** above each
  table (`_parseGradeList` / `_fillGradeTable`).
- **Notice dialog extras:** `showNoticeModal(text, title, { steps, actions, html, cancel })`. AI failures use
  `_aiFailNotice()`, so they say what to try and offer **Try again**. Questions go through `_askConfirm` /
  `_askText`, never `confirm()`/`prompt()`: they read **Cancel**, then the action. Pass `danger: true` for anything
  that can't be undone (an ink outline, never teal or red, with focus on Cancel). `_askText`'s `submit(value)` runs
  with the dialog open and keeps it open on an error, shown under the field (Delete my account uses it).
- **Remembered picks:** `select[data-remember]` saves its value to `localStorage.arrow_pick_<id>`; Scripted's board too.
- **Keyboard shortcuts:** `/` (paper code), `?` (help), and `g` then a letter for every tool (`_SHORTCUT_TABS`;
  listed on /help and in the sidebar tooltips). They're
  ignored while typing, with a modifier, or while a dialog, the sign-in page or the tour is open.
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

- **Page URLs:** every page has a path (`/past-papers`, `/hsc-advisor`, `/help`, …). Two lists must stay in sync:
  `TAB_PATHS` in `app.js` and `APP_PAGE_PATHS` in `main.py` (which serves the app shell for each path, plus its
  trailing-slash form). Add a new page to both. Test Yourself's three modes have paths too (`TY_MODE_PATHS` in
  `app.js`, also listed in `APP_PAGE_PATHS`), and so does Profile's Account tab (`/profile/account`,
  `PROFILE_ACCOUNT_PATH`).
- **Search and link previews (Dec 2026):** every app page is the same `index.html`, so `_serve_page` in `main.py`
  writes each path's title, description and heading from `_APP_PAGE_HEAD` (titles match `TAB_NAMES`), plus a
  canonical link and share tags with full addresses. A new page needs an entry there, and a public one goes in
  `_SITEMAP_PATHS`. `/robots.txt` and `/sitemap.xml` are routes in `main.py`. Only the live site is indexable:
  staging and local runs answer with `noindex` and a robots.txt that shuts everything (`_search_indexable`;
  `SEARCH_INDEX=on/off` overrides). Profile and the admin panel are `noindex` everywhere. The homepage carries
  JSON-LD (WebSite, Organization, WebApplication), built after the live wording swap.
  **Google Search Console** verifies `https://myarrow.study/` (a URL-prefix property) by the
  `google-site-verification` meta tag in `landing.html`'s `<head>`. Keep that tag through any homepage rebuild, or
  Search Console loses the site. A DNS (Domain property) check can't work: `myarrow.study` is a CNAME to Railway, so
  it can't also hold a TXT record. The sitemap was submitted there in Dec 2026.
- **Signing in or out without a reload:** `authUpdateUI()` refreshes every lock screen (`PROTECTED_TABS`) and reruns
  the open page's setup, because a locked page skips its account-only setup when it opens. A new account-only page
  goes in `PROTECTED_TABS`.
- **Cache busting:** `index.html` loads `/css/style.css?v=N`, `/js/app.js?v=N`, `/js/advice-tools.js?v=N` and
  `/css/advice-tools.css?v=N`.
  **Bump N whenever you change one of them,** or users keep the old version. `index.html` itself is served `no-cache`.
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
| `openai/gpt-oss-120b` (Groq; `GROQ_MODEL` overrides) | Scoring, matching, marking and question generation | `llama_service.ask_json()`, used from `recommendation.py`, `scholarship_service.py`, `mock_test_service.py`, `notes_service.py` |

Tesseract OCR is the fallback when the vision API fails. Blank images are filtered out locally before any API call.

**AI daily allowance:** each AI endpoint signs the user in with `Depends(ai_quota("<feature>"))` instead of
`Depends(get_current_user)` (`backend/app/services/ai_quota_service.py`, `AI_DAILY_LIMIT = 10`). The allowance is
per account, per feature, and lasts 24 hours from the first use; it isn't a calendar day.
- **Every new AI endpoint** must use this dependency. Admin-only endpoints (the question import) are exempt for
  now (owner, Dec 2026).
- **Responses** carry `X-AI-Limit`, `X-AI-Remaining` and `X-AI-Reset`. Once the allowance is used up, the endpoint
  answers 429.
- **Frontend:** `_aiQuotaWarn` and `_showAiLimitReached` in `app.js` read those headers. They're called from
  `apiFetch`, `apiUpload`, and the raw fetches in chat and Notes → Questions.
- **Security:** sign-in tokens never use a default secret (a random one if `SECRET_KEY` is unset: set it on Railway);
  rate limits key on the last `X-Forwarded-For` entry (Railway's proxy); API docs only with `ENABLE_API_DOCS`.
- **Failures:** a call that raises (an AI error, a blank page, bad input) gives its use back (`quota_use`).
- **Storage:** counts are in the `ai_allowance` table, taken by one atomic `UPDATE ... WHERE uses < limit` (so two
  requests can't both take the last use; `tests/test_usage.py` checks it). If the database fails, that request is
  counted in memory (`_mem_consume`) and the tool still works.
- **Other limits:** slowapi (`@limiter.limit`) is used only for the per-IP auth and past-paper limits.
- The README's "Limits and quotas" section lists every limit.

## Decisions already made (don't undo without asking)

- **Advice tools hidden on the live site (owner, Nov 2026):** the O Level, A Level, SSC and HSC Advisors, University
  Checker and Scholarship Finder are being redesigned from verdicts into comparisons. They stay on staging and local
  runs and are hidden on the live site: the server adds `data-verdict="off"` to `<html>` on index, landing and
  features pages (`_verdict_tools_on` in `main.py`: on for a staging or local address, or set `VERDICT_TOOLS=on/off`),
  CSS hides every `[data-verdict-tool]`, and `_VERDICT_TABS` keeps search (`_SEARCH_EXTRA` entries
  carry a `tab`), shortcuts, the tour and direct addresses away from them. Mark any new entry point to these tools
  with `data-verdict-tool`. Copy that mentions them (SSC/HSC, tool and board counts) comes in pairs: the
  `data-verdict-tool` wording beside a `data-verdict-live` one, which shows only on the live site. Text in a page's
  `<head>` can't be hidden, so `_LIVE_HEAD_TEXT` in `main.py` swaps it as the page is served. **Nothing of them is
  sent to the live site at all (owner, Dec 2026: no risk from crawlers):** `_serve_page` sends every page without
  its `data-verdict-tool` elements (`_drop_verdict_tool_markup`) and without HTML comments, so AI answer tools and
  crawlers that ignore CSS never read the hidden copy, "11 tools" beside "5", or links to 404 pages. The six tools'
  own pages are marked too (`<section id="tab-…" class="tab-section" data-verdict-tool>`). The stripping counts
  nesting per tag name, so mark whole elements, never a bare text run. **So `app.js` must cope with those elements
  being absent:** anything that touches one at load or from a shared path (startup, `loadSubjects`, Today's cards,
  tab switching) uses `?.` or a null check, or the first throw stops the whole script on the live site. After
  changing that code, load every live page in headless Edge (`VERDICT_TOOLS=off`), signed out and signed in, and
  check for script errors. Staging keeps the markup, so it doesn't show these errors. **Their code isn't sent
  either (Dec 2026):** everything of the six tools lives in `frontend/js/advice-tools.js`, loaded by a
  `data-verdict-tool` script tag (so the live page never names it), and the server answers 404 for that file
  wherever the tools are off (`_advice_tools_files_only_where_on`). It registers the tools in `app.js`'s tables
  as it loads (`TAB_NAMES`, `TAB_PATHS`, `_VERDICT_TABS`, the tour, search, shortcuts, sidebar labels, keeping their
  order) and plugs into shared code through `arrowAdviceTools` hooks, which `app.js` calls with `_advice(hook, …)`
  (tab opens, subjects and saved grades loaded, Today's cards, shared results, downloads, Profile panels, the chat
  greeting). Without the file every hook does nothing. New code for these tools goes in `advice-tools.js`, never
  `app.js`; `tests/test_verdict_tools.py` fails if `app.js` names one of them. **Their styles likewise** live in
  `frontend/css/advice-tools.css` (a `data-verdict-tool` link in `<head>`, which the server strips there too, and
  404 where the tools are off), loaded after `style.css`, so a rule there beats a shared rule of equal
  specificity in `style.css`; the same test fails if `style.css` names a tool. New CSS for these tools goes in
  that file. The chat assistant
  gets `_LIVE_SYSTEM_PROMPT` (`chat_service.py`), which names only the live tools; Profile's Grades overview tab is
  hidden there too. On the live site the hidden tools leave no trace: their page addresses answer with the 404 page
  (`_VERDICT_PAGE_PATHS`), their API routes answer 404 (`Depends(_verdict_only)`; add it to any new route of theirs),
  share links to their results are 404 (`_VERDICT_RESULT_KINDS`), and Profile leaves out their activity and files.
  Scholarship deadline reminders already asked for are still emailed (they link the scholarship's own page).

- **Test Yourself's question bank (Nov 2026):** O Level Physics 5054, one chapter of practice MCQs written in the
  Cambridge style (not past-paper questions; say so). `/api/mocktests/availability` (public) lists the subjects with
  questions and with mock papers; anything about mock papers carries `data-needs-mock` and shows only when
  `html.has-mock` is set. While the bank has no mock paper (`_has_mock_papers` in `main.py`, on every address),
  `_serve_page` sends pages without those elements (the mock mode's own screen included, so `app.js` touches it
  with `?.`) and `/test-yourself/mock-papers` answers 404; the first imported paper brings them back on the next
  page load. Never mark the admin panel's mock-paper import with it, or the first paper can't be added. Topical practice saves after every answer, replacing its session's one result
  (`replaces_result_id`). The seed refreshes existing questions from the data file on every start, so a corrected
  key reaches production. Multiple-choice marking never uses the AI allowance.
- **Content-Security-Policy:** `_CSP` in `main.py`. A new outside script, style, font or frame source must be added
  there, or the browser blocks it.
- **Past papers are linked, never hosted.** PDFs come from PapaCambridge
  (`https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload/<file>`). Don't download or
  re-serve them (copyright), and don't proxy PDFs through Arrow.
  - **Viewing in the app:** PapaCambridge's Cloudflare refuses to be framed (a 403 challenge with
    `X-Frame-Options: SAMEORIGIN`), so the viewer loads `docs.google.com/gview?embedded=true&url=<pdf>` (owner's
    choice, Nov 2026) with an "Open it in a new tab" fallback; phones open the PDF directly.
  - **Marking against a paper's mark scheme (Dec 2026):** Past Papers' "Mark my answer to this paper" carries the
    mark scheme's file name into Scripted (`mark_scheme_file`, only `*_ms_*.pdf`). The server sends Claude its
    PapaCambridge address as a URL document, so Claude's API fetches it and Arrow never downloads or relays the PDF.
    If it can't be fetched, the page is marked without it and `mark_scheme_note` says so.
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
    subjects in the database. Subjects are seeded once; a code corrected later needs an entry in `_SUBJECT_RECODES`
    (`seed.py`), which moves the subject and everything that points at it on the next start.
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
  "ARROW 2026" section at the end of the file overrides the older layers above it, so add new rules there
  (rules for the hidden advice tools go in `css/advice-tools.css`).
- **Dark mode (Nov 2026, owner request):**
  - **Default:** dark (owner, Nov 2026); light once the user switches to it (`arrow_theme = 'light'`).
  - **Mechanism:** `js/theme.js` (in `<head>` of `index.html` and `landing.html`, no defer) sets
    `<html data-theme>` from `localStorage.arrow_theme` before paint, handles every `[data-theme-toggle]` button,
    and swaps `img[data-dark-src]` (the logo). It's loaded as `theme.js?v=N`; bump N in both pages when it changes.
  - **Colours:** use the tokens (`var(--bg-card)`, `var(--text-primary)`, `rgb(var(--ink-rgb) / .1)` for ink
    tints …), never literal colours, or the colour won't change in dark mode. The dark values are the
    `html[data-theme="dark"]` block at the end of `style.css`.
  - **Exports stay light:** `.keep-light` restores the light tokens inside an element (the download card).
  - **Charts:** read their colours through `_cssVar()` and redraw on the `arrow:themechange` event.
  - **Landing:** the dark palette is its `--p-*` override. The kit's lit picture grounds stay lit on purpose.
  `PRODUCT.md` holds the product facts the design work relies on.
- **Loading screen:**
  - **Parts:** `#app-loader` in `index.html`, `_hideAppLoader` in `app.js`, and the `.app-loader*` styles in
    `style.css`.
  - **Headline:** "the direction you needed." in DM Serif Display Italic (self-hosted in `frontend/fonts/`), logo teal `#54a4a5`.
  - **Intro only:** the motion runs from an **inline script** right after the loader markup. Each visit picks one of
    six intro styles, with a randomised progress bar and duration. That variety is intentional. **No outro and no
    fade:** the owner asked for both to be removed.
  - **Timing:** it stays up for at least `LOADER_MIN_MS` (3–4.4s) and at most 8s.
  - **Once per visit (owner, Nov 2026):** it plays on the first load of a browser session only
    (`sessionStorage.arrow_intro_seen`); a head script adds `html.no-intro` before paint on later loads.
- **Analytics events (Dec 2026):** `activityLog()` in `app.js` posts to `/api/analytics/event` (open to anyone, 120 a
  minute per IP), which stores only names in `_BROWSER_EVENTS` (`main.py`; a new event name goes there, and
  `tests/test_analytics_events.py` fails until it does) and keeps no detail for `_DETAIL_NOT_KEPT` (chat text, file
  names); `_run_data_migrations` clears that detail from older rows on every start. Never log what a student typed
  or wrote, a file name, a name or an email, in events or in the server's logs. The app's `logger.info` lines don't
  reach Railway's logs (only warnings and errors, and `print`): log a count you need to see as a warning.
- **Usage card (Dec 2026, `usage_service.py`, `GET /admin/usage`):** every Claude or Groq call goes through
  `claude_create`, `claude_stream_final` or `groq_create` (never `client.messages.create` directly), which note the
  call's model and token counts in the request's state; the middleware writes them to `ai_usage` after the endpoint
  has answered, and a failure there is only a warning. Token counts a call didn't report are null ("unknown"), never
  0. A tool's endpoints call `note_activity(user, tool, answers=n)` on success (`daily_activity`, one row per account,
  day and tool); a new tool needs one, or its users don't count as active. Prices live only in `ai_prices.py`, each
  with its start date: add a new entry for a change, never edit an old one; a new model needs a price (a test fails
  without one). Owner, staff and test accounts (`ADMIN_EMAILS`, `VISIT_ADMIN_EMAILS`, `USAGE_EXCLUDED_EMAILS` on
  Railway) are left out of all but the all-accounts line. Both tables, and `activity_logs` (page and tool events),
  keep 12 months (`purge_old`, daily), so the analytics' "all time" figures mean the last 12 months. Never add a
  column that could hold content.
- **Scripted's examples:** the marking prompt carries Arrow's built-in examples only (`diagnostic_examples` rows
  with `is_seed`). Never save a student's answer there or anywhere shared: older versions did, and sent it with other
  students' marking, and `_run_data_migrations` deletes any non-seed row on every start.
- **Messages to the user (Nov 2026):** no `alert()`. Something the student can fix (no file, no subject, an empty
  grade) uses `showFieldError(anchor, text)`, which shows the message next to that control and clears it on the next
  edit. Server failures and admin confirmations use `showNoticeModal(text, title)`.
- **Scripted marks:** the prompt (`_MARKS_INSTRUCTION` in `ocr_service.py`) asks for `marks_available`,
  `marks_awarded`, `points_hit` and `points_missed` per question. Marks stay null unless the paper or mark scheme
  shows the total, so the UI never shows a guessed score. Every report carries the "AI marking can be wrong" line.
- **Result-sheet uploads:** `/api/parser/transcript` converts grades to Cambridge letters unless the form field
  `scale=bd` is sent; then it keeps Bangladesh letters (A+ … F, `_bd_grade` in `ocr_service.py`). The SSC and HSC
  Advisors send `scale=bd` (`_wireBdSheetUpload` in `app.js`) and match sheet subjects to table rows loosely
  (`_BD_SUBJECT_ALIASES`).
- **Saved grades (`academic_records`):** one bucket per `level`: M, O, A (Cambridge: middle school, O Level, A Level)
  and J, S, H (Bangladesh: 8th grade, SSC, HSC). Each tool saves its own bucket when the student calculates and
  fills its table from it (`_hydrateBdTable` for the Bangladesh tables). Scholarship Finder's academic strength comes
  from them too (`_tierFromSavedGrades`). Add a new grade tool to `ACADEMIC_PROFILE_LEVELS` in `main.py`.
- **University data (University Checker):** `backend/app/services/university_data.py` holds every entry, checked
  against each university's own admissions page in Nov 2026 (`source_url`). `al_req` lists only subjects a course
  *requires* at a minimum grade; `typical_offer` is the standard overall offer ("A*A*A", or a published minimum
  such as CCC), checked against the student's best grades by `_offer_check()` (a course whose subjects are met but
  whose offer isn't is "Below their grades"); `tests` are required admissions tests; `offer_note` is one plain
  sentence for students.
  `admission` is `subjects`, `no_set_subjects` (whole application), `graduate_entry` or `unconfirmed` (nothing
  published); anything but `subjects` is shown in a "No set subjects" group and never given an "Above their typical offer"/Match verdict (the API still calls tier 3 "Safety").
  The seed rewrites requirements, programme, notes, admission and source on every start, so **edits made in the
  admin panel's university editor are replaced by this file on the next restart**. Taken-out entries go in
  `REMOVED_UNIVERSITY_ENTRIES`, which the seed deletes. Don't add a requirement without an official source.
- **Bangladesh admissions (HSC Advisor colleges, University Checker's HSC mode):** `backend/app/services/bd_admissions.py`,
  served at `/api/bd/admissions`, checked against each college's or university's official 2026-27 notice in Nov 2026
  (`source_url`, `session`, `verdict`; unverified ones show without a verdict). GPA follows the boards' rule in
  `_bdResult` (`app.js`): an F in a counted subject is a fail with no GPA, the 4th subject adds its points above 2.
  Groups are Science, Business Studies, Humanities (no "Commerce", no "General").
- **Fit and workload are advice, not grades:** no red. `_compatibilityColor`, `_fitWords` and `_workloadLabel`
  (Light, Moderate, Demanding, Heavy) word them calmly. The API still returns Low/Medium/High/Critical.
- **One name per tool:** `TAB_NAMES` / `TAB_SUBTITLES` in `app.js` feed the page header, browser title and profile
  log. Rename a tool there and in the sidebar.
- **Email** is sent in only four cases: the sign-up code (owner-approved, Nov 2026: an account is created, and a
  token issued, only once the code is entered, so nobody can claim an address they can't read), the sign-in 2FA code,
  the password-reset code, and scholarship deadline
  reminders (a daily check, 14 days before the deadline; only where `REMINDER_EMAILS=on`, which is set on production
  alone, so staging and demo copies never email them). Don't add others without asking.

## Deployment (Railway)

- **Build:** Nixpacks (`railway.toml`, `nixpacks.toml`, which installs Tesseract). Start command:
  `uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port $PORT`. Each environment has its own Postgres.
- **Dependencies:** the root `requirements.txt` is the only runtime list (Railway installs it; CI and local test
  runs install `requirements-dev.txt`, which adds pytest). `backend/requirements.txt` is just `-r ../requirements.txt`.
  The two once drifted and a deploy crashed on a missing `groq`, so add packages to the root file only. Every
  package is pinned (`==`) to the version production runs; production is Python 3.12, as is CI. Upgrade on
  purpose: change the pin, run the tests, try it on staging. The local venv may be older or newer than the pins,
  so reinstall from `requirements-dev.txt` when a test behaves differently here than in CI.
- **Postgres driver:** `DATABASE_URL` is rewritten to `postgresql+psycopg2://` in `core/database.py`, because
  SQLAlchemy ≥2.1 defaults to psycopg3, which isn't installed. An unpinned rebuild once took production down this way.
- **Deploys can be slow or not start at all,** especially on staging. Confirm a deploy by fetching the site and
  checking that it serves the new `app.js?v=N`. There's no Railway CLI here; if a deploy doesn't appear, ask the
  owner to check the Railway dashboard (Deployments → Deploy latest commit).

## Releasing

- **Versions** follow Semantic Versioning, recorded in `CHANGELOG.md` (Keep a Changelog). Major: something students
  or their data rely on breaks or goes away. Minor: a new tool or feature, or a hidden tool going live. Patch: fixes,
  copy, design and work behind the scenes.
- **As you work:** add each change to `CHANGELOG.md` under `[Unreleased]`, in the commit that makes it.
- **Releasing:** when the owner says to promote `staging` to `main`, first move `[Unreleased]` into a new version
  heading with the date and update the compare links at the foot, commit that on `staging`, run the release check,
  then `git push origin staging:main`.
- **Tag after it's live:** once production serves the new `app.js?v=N`, tag that commit on `main`
  (`git tag -a vX.Y.Z -m "..."`, then `git push origin vX.Y.Z`). Pushing a tag is a push, so it needs the owner's
  go-ahead like any other; so does a GitHub release. Tags are the rollback points.
