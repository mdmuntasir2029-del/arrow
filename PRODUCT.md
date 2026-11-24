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

## Positioning
Built around the exams' own artefacts: paper codes (9702/22/M/J/23), mark schemes, marking points, syllabus
subjects, and the SSC/HSC GPA rules. It marks against the mark scheme rather than giving generic AI feedback.

## Operating Context
- 14 pages in one app: Overview, Subject Analytics, O Level Advisor, A Level Advisor, University Checker, Scripted,
  Notes → Questions, Past Papers, HSC Advisor, SSC Advisor, Scholarship Finder, Test Yourself, Profile, Admin Panel.
- Students upload photos or PDFs of handwritten scripts and notes (up to 4 pages, 10 MB each).
- Past papers are linked from PapaCambridge, never hosted.
- Signing in needs an emailed 6-digit code every time.

## Capabilities and Constraints
- Free account; each AI tool can be used 10 times per 24 hours.
- Some tools work signed out (Past Papers, Subject Analytics, and the O Level, A Level, SSC and HSC Advisors);
  Scripted, Notes → Questions, Test Yourself, University Checker and Scholarship Finder need an account
  (`PROTECTED_TABS` in `app.js`; the sign-in page and Help say the same).
- Plain HTML/CSS/JS single-page app with no build step (`frontend/index.html`, `css/style.css`, `js/app.js`);
  FastAPI backend. Behaviour, routes and copy are working product and must survive any restyle.
- Email is only sent for sign-in codes, password-reset codes and scholarship deadline reminders.

## Brand Commitments
- Name Arrow; the logo files in `frontend/img/` (teal arrow mark with the word "rrow").
- The landing page (`frontend/landing.html`, Nov 2026) is the reference look the owner approved for the whole site.
- The app's loading screen ("the direction you needed.", DM Serif Display Italic, randomised intro, no outro or
  fade) is a confirmed owner decision.

## Evidence on Hand
- No testimonials, user counts, reviews or press. Don't invent any.
- Real facts: 106 Cambridge subjects in Past Papers, 48 advisor subjects, the 10-a-day AI allowance, the real
  scholarship directory in the database.

## Product Principles
- The exam's own language first: paper codes, marking points and subject codes, as students and teachers say them.
- Every tool ends in a next step a student can take (practise this, open the mark scheme, set a reminder).
- Honest limits: say when the AI can be wrong and when an allowance runs out.
- One account, one consistent tool set: pages feel like parts of one product.
