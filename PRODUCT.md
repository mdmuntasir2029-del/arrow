# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Secondary-school students preparing for Cambridge O Level and AS & A Level exams, and Bangladesh's SSC and HSC
boards. They use Arrow while revising, to check answers, find past papers and practise, and when choosing
subjects, universities and scholarships. Design for desktop and laptop first (owner, Nov 2026); a phone app may come
later, so phones must keep working but are not the focus.

## Product Purpose
One place for the study and planning tools these students otherwise find scattered across many sites and AI
chatbots: marking a handwritten answer against the mark scheme (Scripted), turning notes into quizzes, timed and
topical practice with Cambridge-style practice questions, past papers by code, subject and university advisors, and a scholarship
finder. Success is a student coming back to revise with it, not a one-off visit.

The live site is a study product for now (owner, Nov 2026): the advice tools (O Level, A Level, SSC and HSC
Advisors, University Checker, Scholarship Finder) are being redesigned from verdicts ("Strong fit", "Match") into
comparisons a student weighs for themselves. They run on staging only and leave no trace on the live site, so
anything students see there (copy, counts, demos, the chat assistant, decks and ads) describes only the live tools.

## Positioning
Built around the exams' own artefacts: paper codes (9702/22/M/J/23), mark schemes, marking points, syllabus
subjects, and the SSC/HSC GPA rules. It marks against the mark scheme rather than giving generic AI feedback.

## Operating Context
- Two marketing pages: the homepage (`/`, "Success is this way") and the features page (`/features`), where every
  tool sits beside a small scripted live demo; never static screenshots (owner rule).
- The app on the live site: Overview, Subject Analytics, Past Papers, Scripted, Notes → Questions, Test Yourself,
  My Profile, Help and the Admin Panel, plus the Arrow AI chat on every page and a quick tour. Staging adds the six
  advice tools.
- Students upload photos or PDFs of handwritten scripts and notes (up to 4 pages, 10 MB each).
- Past papers are linked from PapaCambridge, never hosted.
- Signing in needs an emailed 6-digit code every time; creating an account needs one too.
- Test Yourself's question bank is O Level Physics 5054, one chapter of practice questions written in the Cambridge
  style (not past-paper questions, and the product says so).
- Every page has "Send us a message" in its footer; messages go to the admin panel, never by email.
- Students manage their own account in Profile → Account (name, password, address) and can delete it there.

## Capabilities and Constraints
- Free account; each AI tool can be used 10 times per 24 hours.
- Some tools work signed out (Overview, Past Papers, Subject Analytics, Help; on staging also the O Level, A Level,
  SSC and HSC Advisors); Scripted, Notes → Questions, Test Yourself and Profile need an account, as do University
  Checker and Scholarship Finder on staging (`PROTECTED_TABS` in `app.js`; the sign-in page and Help say the same).
- Plain HTML/CSS/JS single-page app with no build step (`frontend/index.html`, `css/style.css`, `js/app.js`);
  FastAPI backend. Behaviour, routes and copy are working product and must survive any restyle.
- Email is only sent for sign-up codes, sign-in codes, password-reset codes and scholarship deadline reminders.

## Brand Commitments
- Name Arrow; the logo files in `frontend/img/` (teal arrow mark with the word "rrow").
- The landing page (`frontend/landing.html`, Nov 2026) is the reference look the owner approved for the whole site:
  logo teal (`#3f8f90`) actions with near-black labels, a cool off-white ground, white cards on 1px hairlines, Geist
  and Geist Mono, sentence case, no gradients, glows or uppercase labels.
- Dark mode is the default (owner, Nov 2026); light is one switch away and remembered. Exports stay light.
- Advice is calm: fit, workload and eligibility are worded in ink and teal, never red, amber or green.
- The app's loading screen ("the direction you needed.", DM Serif Display Italic, randomised intro, no outro or
  fade) is a confirmed owner decision.

## Evidence on Hand
- No testimonials, user counts, reviews or press. Don't invent any.
- Real facts: 106 Cambridge subjects in Past Papers back to 2002, the 10-a-day AI allowance per tool, the
  Physics 5054 practice bank, and (staging) 48 advisor subjects, university requirements checked against each
  university's admissions page in Nov 2026, 2026-27 Bangladesh admission notices and the real scholarship directory.

## Product Principles
- The exam's own language first: paper codes, marking points and subject codes, as students and teachers say them.
- Every tool ends in a next step a student can take (practise this, open the mark scheme, set a reminder).
- Honest limits: say when the AI can be wrong and when an allowance runs out.
- One account, one consistent tool set: pages feel like parts of one product.
