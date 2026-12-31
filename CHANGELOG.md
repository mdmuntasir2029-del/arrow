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

## [1.0.9] - 2026-12-31

### Added
- A Usage card in the admin panel: weekly active users, activated accounts, week 1 return, answers marked and AI cost
  per active user, then AI calls by tool and by model for the last 7 or 30 days (failures as counts, tokens and
  cost), and one line with every account's cost to check against the bills. Students only, totals only.
- Each AI call's model and token counts are recorded (never its content), with unknown counts kept as unknown, and
  each signed-in account's tool use per day, both kept 12 months. Prices live in `ai_prices.py` with start dates, and
  each call is costed at the price in force when it was made.
- README steps for restoring a database backup from before 1.0.7: keep the site offline until the app has started
  once on it, so the cleanup runs before anyone is served. The tests can run on a throwaway Postgres
  (`ARROW_TEST_DATABASE_URL`); the allowance and usage tests pass on Postgres 16 and 18.

### Changed
- Page and tool events (analytics) are deleted after 12 months, every day, like the usage records. The admin
  panel's visit counts say "last 12 months" instead of "all time".
- The AI daily allowance is kept in the database, so a deploy no longer resets it, and taking a use is atomic, so
  two requests at once can't both take the last one.

## [1.0.8] - 2026-12-29

### Security
- The chat text and file names older versions kept in analytics events are cleared when the server starts. The
  events stay, so the counts do.
- Logs no longer name a student's uploaded file or quote what the AI read from a result sheet.
- The two cleanups' counts are logged as warnings, so Railway shows them: the app's info lines aren't printed there,
  so 1.0.7's count of deleted Scripted answers never appeared.

## [1.0.7] - 2026-12-29

### Security
- Scripted no longer keeps students' answers or sends them with other students' marking. Each marked page was saved
  (the written answer and the AI's feedback, with no account attached, so deleting the account left it), and the
  five newest were added to every later marking request as examples of correct marking. One student's writing went
  to the AI inside someone else's request, anything written on a page became instructions in the next ones, and
  unchecked AI marks were taught back to the AI as correct. Marking now uses Arrow's 12 built-in examples only and
  saves nothing. The answers saved before this are deleted when the server starts; the built-in examples stay.
- The analytics endpoint, open to anyone, takes only the event names the site sends, up to 1,000 characters of data,
  120 a minute per IP address. It accepted any name and any amount, so it could be flooded or its figures faked.
- Analytics no longer keep the start of each chat message or the names of uploaded files (often a student's own
  name). They're counted, and the student's own Profile activity list, kept in their browser, still shows them.

## [1.0.6] - 2026-12-29

### Fixed
- Pages no longer send their mock-paper copy while the question bank has no mock paper: the features page's
  Mock papers section and link, "Timed mock papers, marked for you" in the app, and the mock mode's own screen.
  CSS hid it from visitors, but crawlers and AI answer tools read it as a feature Arrow has. Its address,
  `/test-yourself/mock-papers`, answers 404 until then. All of it comes back with the first mock paper an admin
  imports, on the live site and on staging alike.

## [1.0.5] - 2026-12-29

### Changed
- The hidden advice tools' code and styles have moved out of `app.js` and `style.css` into their own files,
  `advice-tools.js` and `advice-tools.css`, which the live site never loads and answers 404 for. Until now the six
  tools' whole code, names and wording were in the public `app.js` on the live site, readable by anyone who opened
  it, and their styles (with comments naming them) in `style.css`, a third of that file. Pages on the live site
  now load about 3,800 fewer lines of script and 1,900 fewer lines of styles. Nothing changes on staging: the tools
  appear in the same order in the sidebar, search, shortcuts and the tour, and every element is styled as before.

## [1.0.4] - 2026-12-29

### Added
- A test (`tests/test_tool_counts.py`) checks every tool count the site states against the tools it really has,
  with the advice tools shown and as the live site sends it. It runs with the rest of the tests on every push and
  in the release check, so a tool added, removed or hidden can't leave a count behind.

### Fixed
- The live site no longer sends the hidden advice tools in its HTML. CSS hid them from visitors, but AI answer
  tools, some crawlers and reader modes still read them: "13 tools" beside "5", SSC and HSC beside Cambridge
  O Level and A Level only, sections linking to advisor pages that are 404 on the live site, and the six tools' whole
  pages inside every app page. The server now leaves all of it out, with the pages' developer comments, wherever
  the tools are hidden; staging and local runs still have them.
- The tool count where the advice tools are shown is 11, not 13: it counted Test Yourself's three modes as three
  tools, while the live count counts Test Yourself once.

## [1.0.3] - 2026-12-19

### Fixed
- When a weak-topic test can't be made, the message no longer guesses that "the question writer may be busy": it
  says to try again in a minute and to tell us if it fails again. When every topic fails, the server logs one error
  (not only per-topic warnings) with each topic's cause, so an outage like the retired Groq model shows in the
  logs' error filter.

## [1.0.2] - 2026-12-19

### Fixed
- Weak-topic tests, written-answer marking in Test Yourself, Notes → Questions' short-answer checks, and the
  advice tools' scoring failed: Groq shut down `llama-3.3-70b-versatile` for developer-tier keys on 16 Aug 2026 and
  answered 404 `model_not_found`. Groq calls now use its named replacement, `openai/gpt-oss-120b` (a reasoning
  model, run at low effort with room for its reasoning), and `GROQ_MODEL` can switch the model without a code change.

## [1.0.1] - 2026-12-18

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
- The Sign in and Create account page no longer closes when a click starts in a field and the mouse is let go
  outside the form (selecting text, a small drag). A click outside the form doesn't close it at all now; Back,
  the close button and Escape do.
- `.env.example` described an insecure fallback for `SECRET_KEY` that no longer exists.

## [1.0.0] - 2026-12-14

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

[Unreleased]: https://github.com/mdmuntasir2029-del/arrow/compare/v1.0.9...staging
[1.0.9]: https://github.com/mdmuntasir2029-del/arrow/compare/v1.0.8...v1.0.9
[1.0.8]: https://github.com/mdmuntasir2029-del/arrow/compare/v1.0.7...v1.0.8
[1.0.7]: https://github.com/mdmuntasir2029-del/arrow/compare/v1.0.6...v1.0.7
[1.0.6]: https://github.com/mdmuntasir2029-del/arrow/compare/v1.0.5...v1.0.6
[1.0.5]: https://github.com/mdmuntasir2029-del/arrow/compare/v1.0.4...v1.0.5
[1.0.4]: https://github.com/mdmuntasir2029-del/arrow/compare/v1.0.3...v1.0.4
[1.0.3]: https://github.com/mdmuntasir2029-del/arrow/compare/v1.0.2...v1.0.3
[1.0.2]: https://github.com/mdmuntasir2029-del/arrow/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/mdmuntasir2029-del/arrow/compare/0342d4a...v1.0.1
[1.0.0]: https://github.com/mdmuntasir2029-del/arrow/tree/0342d4a
