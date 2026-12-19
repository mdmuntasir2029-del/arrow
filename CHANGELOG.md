# Changelog

All notable changes to Arrow are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html):

- **Major:** a change that breaks something students or data rely on (a removed tool, saved data that no longer
  loads, an address that stops working).
- **Minor:** a new tool or feature, or a hidden tool going live.
- **Patch:** fixes, copy, design polish and work behind the scenes.

A version is tagged on `main` once that release is live (see "Releasing" in `CLAUDE.md`).

## [Unreleased]

### Removed (hackathon-works)
- The SSC and HSC Advisors, University Checker's Bangladesh HSC mode, the Overview's "Your GPA" card, the
  `/api/bd/admissions` route and its data file, and the result-sheet parser's Bangladesh grade mode. The study space
  built for the GlenTech AI Hackathon is for Cambridge O Level and A Level students only. Grades saved under the old
  Bangladesh levels stay in the database but are left out of every read.

### Fixed (hackathon-works)
- Smaller review findings: Focus Mode's list is headed "Last 7 days", which is what it counts (Progress keeps Monday to Sunday); the Create account Back button no longer covers the heading at about 880 px; and the micrometer zero-error questions now say the gauge reads to 0.01 mm.
- Weak-topic tests: the right answer is no longer always A. Options are shuffled after the check, and marking follows them; the 5054 limits now leave out the total force on a vertical gate or dam.
- Hackathon demo uses sample accounts only: one-click sign-in as Ayaan (sample student) or Nadia (sample parent), sample addresses, no sign-up, and no name, password, address or delete fields on those accounts. An hourly reset back to the seed is available (`DEMO_HOURLY_RESET=on`).
- The chat assistant reads the student's own subjects, grades, estimated range, weakest topics and work due, and no longer names Subject Analytics.
- Scripted's example answer names both forces it earns the mark for; the features demo labels its page total.
- Phones and larger text: icon-only nav strip under 520px, Grade Tracker rows as cards, plan-card buttons inside the card, My Learning buttons wrap whole; no page fade.
- Weak-topic test questions could be wrong: a Hard Mode Physics test had two questions with no correct option,
  one with a missing value, and two on angular acceleration, which isn't in O Level 5054. The writer now gets the
  subject's syllabus limits (5054: moments as force x distance, no rotational dynamics; standard data stated) and
  quality rules (every value given, one reading, exactly one correct option), Hard Mode means more steps within the
  syllabus, and it reasons at medium effort. A second call then solves each question without its key; only
  questions it answers the same way and finds sound are shown, with one more round if fewer than 2 per topic
  survive. Each question and its verdict is logged (`arrow.question_check`).
- When a weak-topic test can't be made, the message no longer guesses that "the question writer may be busy": it
  says to try again in a minute and to tell us if it fails again. When every topic fails, the server logs an error
  (not only per-topic warnings) with each topic's cause, so an outage shows in the logs' error filter.
- The weak-topic test, written-answer marking in Test Yourself and Notes → Questions' short-answer checks failed:
  Groq shut down `llama-3.3-70b-versatile` for developer-tier keys on 16 Aug 2026 and answered 404
  `model_not_found`. Groq calls now use its named replacement, `openai/gpt-oss-120b` (a reasoning model, run at low
  effort with room for its reasoning), and `GROQ_MODEL` can switch the model without a code change.
- Before recording the demo: the demo student's address is no longer an admin on this branch (no Admin Panel in
  the sample student's app); Today's exam countdown no longer runs the day count over the subject name on a narrow
  card; long topic names on the topic-strength chart wrap instead of being cut off; the demo student's Physics grade
  now is B, in step with the latest paper and the B-to-A range; the 404 page sends people to Today, not the old
  Overview.

### Added (hackathon-works)
- Parent or teacher accounts and My students (`/students`): Create account asks who the account is for; a student
  shares an 8-character code (7 days, single use) from Profile → Account → Share my progress, and a linked parent or
  teacher sees that student's grades, estimated range, work due and done, focus minutes, recent scores and topic
  strength, read-only. Either side can end the link, and a guardian without a link gets a 404 for that student. New
  routes under `/api/guardian/`; `role` on sign-up and in the auth responses.

- Display settings: text size (100%, 115% or 130%) and high contrast (black or white text, 2px borders, underlined
  links, a 3px focus ring), in a Display menu under Dark mode and in Profile → Account. `theme.js` sets both on
  `<html>` before the page paints, as it does for dark mode, and keeps every copy of the controls in step.

- The study space's data and API: a student's subjects (Cambridge codes only, with exam date and current grade),
  tasks (homework, tests, exams, revision), Focus Mode sittings (timed on the server, so minutes can't exceed the
  time that passed) and marks logged for complete past papers. New tables `student_subjects`, `tasks`,
  `focus_sessions`, `paper_scores`, `guardian_links` and `guardian_invites`; new columns `users.role` and
  `mock_questions.difficulty`. Deleting an account clears all of them.

- Today, My Subjects, My Work and My Learning, with the sidebar in two groups, Plan and Learn. Overview is now
  Today at `/today` (`/overview` redirects there): signed out it says what Arrow does; a new account gets Start
  here (subjects, a first task, then Today); after that it shows what's due this week and exam countdowns. New
  shortcuts `g h`, `g b`, `g w`, `g e`; the tour, Help and search know the new pages.

- The AI notice: one line under every AI output, with How this works for that feature's rule. Test results say
  which answers the AI marked (`marked_by_ai`), so multiple-choice results don't carry it.
- Today's plan, the study planner: choose the time you have, and Arrow ranks what to work on in code (due work,
  near exams, weak topics, subjects left alone this week), then Claude Haiku arranges the top 8 into timed blocks,
  each with why it's there and a line of advice. Code checks the AI's answer and falls back to the ranked list.
  `GET`/`POST /api/planner/today`, the `planner` AI allowance, saved as `study_plan`, one a day. Start here's last
  step makes the first plan.
- Progress (`/progress`, shortcut `g r`): scores over time, topic strength, focus minutes and work done per week,
  each chart with a text summary, and the Grade Tracker. Complete Physics 5054 papers get a grade from Cambridge's
  published thresholds (w22 to s26, `grade_thresholds.py`), and an estimated range is fitted in code to the last
  3–5 papers and labelled as an estimate; practice shows a percentage only. **Log my score** on a past paper's
  result card. `GET /api/progress`, `GET /api/paper-scores/paper`; paper scores now carry `grade` and
  `grade_point`. My Subjects' cards show the latest grade and the range. The homepage counts 9 tools.
- Demo data for the hackathon (`backend/app/demo_seed.py`): a fictional student, "Ayaan Karim (sample student)",
  with Physics 5054, Chemistry 5070 and Mathematics D 4024, 12 tasks, 18 focus sessions, eight complete papers
  (5054 rising from C to B) and nine practice results made by the real multiple-choice marking (weak in Moments,
  Pressure and Mole calculations, strong in Measurement and Algebra), all dated from today, plus an optional
  fictional parent link. It runs only where `ARROW_ENV=demo` and never in Railway's production environment; the
  demo environment seeds `DEMO_STUDENT_EMAIL` once at startup (`DEMO_SEED_RESET=on` writes it afresh).
- Focus Mode (`/focus`, shortcut `g c`): a timer for one subject, task or plan block, for 25, 45, 60 or 5–120
  minutes, with the menu hidden, the time left in the tab title, pause and stop, and a run that survives a reload.
  **Focus** buttons on plan blocks and subject cards fill it in; a finished task can be ticked off. Sittings under a
  minute are no longer logged (their row is removed). The homepage counts 10 tools.
- Hard Mode on Test Yourself: a remembered switch that turns a topic into a timed test of its harder questions
  (no View answer), asks the weak-topic test for multi-step questions, and gives 60 seconds a mark with a 5-minute
  floor. The 99 Physics 5054 questions are tagged difficulty 1–3 in their data file (proposed by a script from
  marks and working, checked by the owner) and the seed keeps the tags in step. Results carry `hard`, and Progress
  marks them.
- The homepage and features page show the study space: a Today card and Plan footer column on the homepage (8 tools),
  and Today and My Learning sections with live demos on the features page.

### Changed (hackathon-works)
- No AI allowance on this branch (owner, Dec 2026): `AI_LIMITS_ON = False` in `ai_quota_service.py`, so every AI
  endpoint still signs the user in but counts nothing, sends no `X-AI-*` headers and never answers 429. The copy that
  promised 10 uses a day now says there's no limit; the homepage fact is the 8 sessions of 5054 grade thresholds.
  The allowance tests switch it back on. Not for staging or main.
- The O Level and A Level Advisors, University Checker, Scholarship Finder and Subject Analytics are hidden on every
  address, staging and local runs included, unless `VERDICT_TOOLS=on`: they're outside the hackathon brief. Subject
  Analytics' page and `/api/stats` now answer 404 like the other hidden tools.

### Fixed (hackathon-works)
- The Sign in and Create account page no longer closes when a click starts in a field and the mouse is let go
  outside the form (selecting text, a small drag). A click outside the form doesn't close it at all now; Back,
  the close button and Escape do.
- The Admin Panel button no longer shows for a moment on every page load: it starts hidden and appears only once
  sign-in confirms an admin account.

### Added
- Backend test suite (`tests/`, pytest): sign-up and sign-in codes and their attempt limits, password reset,
  sign-out, who may call what (signed-in pages, the admin API, unproved admin addresses, banned and suspended
  accounts), the hidden advice tools on the live site, the AI daily allowance, account deletion, public pages,
  protective headers, the upload size cap and search indexing. It runs without keys or network access.
- CI runs the tests, and now runs on pushes and pull requests to `staging` as well as `main`.
- `requirements-dev.txt` for the test tools; `requirements.txt` pins every package to the version production runs.
- `SECURITY.md`: how to report a vulnerability.
- This changelog.

### Changed
- Scholarship deadline reminders are emailed only where `REMINDER_EMAILS=on`, which production sets. Staging,
  demo copies and local runs no longer start the reminder check, so they can't email a real student by accident.
  **Set `REMINDER_EMAILS=on` on production before this release goes live,** or its reminders stop.

### Fixed
- `.env.example` described an insecure fallback for `SECRET_KEY` that no longer exists.

## [1.0.0] - not yet tagged

The live site at https://myarrow.study as of commit `0342d4a` (14 December 2026), the first numbered release.

### Live tools
- **Past Papers:** question papers, mark schemes, examiner reports and grade thresholds for 106 Cambridge O Level
  and AS & A Level subjects back to 2002, linked from PapaCambridge (never hosted). Search by paper code, with tips
  for a mistyped code, browse with filters, read in the in-site viewer, and write on the answer pad beside the paper
  to have an answer marked in Scripted or explained by Arrow AI.
- **Scripted:** a photographed handwritten answer marked against the mark scheme: marks where the paper shows them,
  the marking points earned and missed, and concept gaps separated from missing keywords.
- **Notes → Questions:** up to four pages of handwritten notes turned into a practice quiz, with short answers
  marked by AI.
- **Test Yourself:** topical questions in the Cambridge style (O Level Physics 5054), saved after every answer,
  and AI-written practice on the topics a student keeps getting wrong.
- **Subject Analytics:** Cambridge grade distributions and entry trends for every subject.

### Across the platform
- Accounts with a confirmed sign-up, two-factor sign-in by emailed code, password reset, and **Delete my account**.
- Overview dashboard, My Profile, Arrow AI chat on every page, download as image, the Help page and quick tour,
  keyboard shortcuts and search, a page address for every tool, light and dark modes, and "Send us a message".
- Admin panel: users, messages, the question bank, the university-requirements editor and usage analytics.
- A daily allowance on every AI feature, rate limits on sign-in and past papers, and a Content-Security-Policy.

### On staging only
- O Level, A Level, SSC and HSC Advisors, University Checker and Scholarship Finder, hidden on the live site while
  they're redesigned from verdicts into comparisons.

[Unreleased]: https://github.com/mdmuntasir2029-del/arrow/compare/v1.0.0...staging
[1.0.0]: https://github.com/mdmuntasir2029-del/arrow/tree/0342d4a
