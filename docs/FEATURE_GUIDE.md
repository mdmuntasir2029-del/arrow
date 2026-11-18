# Arrow feature guide

A walkthrough of every page on [Arrow](https://arrow-production-a2fd.up.railway.app/): what it's for, how to
use it, and what you get back. For the technical overview, see the [README](../README.md).

## Contents

- [Getting started](#getting-started)
- **Advise**
  [Overview](#overview) ·
  [Subject Analytics](#subject-analytics) ·
  [O Level Advisor](#o-level-advisor) ·
  [A Level Advisor](#a-level-advisor) ·
  [HSC Advisor](#hsc-advisor) ·
  [SSC Advisor](#ssc-advisor)
- **Practise**
  [Past Papers](#past-papers) ·
  [Test Yourself](#test-yourself) ·
  [Scripted](#scripted) ·
  [Notes → Questions](#notes--questions)
- **Apply**
  [University Checker](#university-checker) ·
  [Scholarship Finder](#scholarship-finder)
- **Account and extras**
  [Arrow AI chat](#arrow-ai-chat) ·
  [My Profile](#my-profile) ·
  [Downloading results](#downloading-results)
- [Admin panel](#admin-panel)
- [Emails Arrow sends](#emails-arrow-sends)

---

## Getting started

**Landing page (`/`).** The first thing a visitor sees. It shows Scripted marking a Physics answer, then Past Papers
(a real screenshot of the page), the four practice tools, how Scripted works step by step, common questions and the
advisors. **Create a free account** and **Sign in** open those pages; the section links such as **Open Past
Papers** go straight to that page, which works without an account.

**Navigation.** The sidebar lists every tool, grouped into *Foreign Curriculum* (Cambridge), *National
Curriculum* (Bangladesh SSC/HSC) and *Tools*. Every page has its own address (for example `/past-papers`), so
you can bookmark it, share it, or use the browser's Back and Forward buttons. The **Back** button at the top of
each page retraces your path through the app, and the logo in the sidebar returns to the landing page.

**Accounts.** Signing in and creating an account have their own pages, `/sign-in` and `/create-account`. **Back**
(or the browser's Back button) returns you to the page you were on, and signing in takes you back there too.
- **Creating an account** takes a name, email and password, and signs you straight in.
- **Signing in** is protected by two-factor authentication. After your email and password, Arrow emails a
  6-digit code that is valid for 10 minutes. Enter it to finish signing in; *Resend code* sends a new one.
- **Forgot password** emails a reset code (valid for 15 minutes) that lets you choose a new password.

**What needs an account.** Analytics, the advisors and Past Papers work without signing in. Scripted, Notes →
Questions, Test Yourself, University Checker, Scholarship Finder, the AI chat and My Profile need a free
account. Opening one of them while signed out shows a sign-in prompt.

**Usage limits.** Each AI feature can be used up to 10 times a day per account: chat messages, Scripted
uploads, notes quizzes, short-answer checks, mock-test marking, weakness tests, advisor and University Checker
results, transcript uploads, scholarship matching and the Grades Overview. Each feature has its own allowance,
so reaching the limit on one doesn't affect the others. The 24 hours start from your first use of that feature.
When 3 or fewer uses are left, a small notice in the bottom-left corner says how many remain and when they
reset. Once they're used up, Arrow tells you the exact time (in your own time zone) when the feature becomes
available again.

---

## Advise

### Overview

`/overview`

The app's home page. Every tool is listed in two groups, *Study and practise* and *Plan subjects, universities
and funding*, each with one line on what it does and an **Account** tag where it needs one. Once you've used the
advisors, Test Yourself or Scholarship Finder, **Your latest results** appears above the list with your latest
compatibility score, mock result and top scholarship match.

### Subject Analytics

`/subject-analytics`

The real numbers behind a subject choice.

1. Choose a subject.
2. Read the headline figures: overall pass rate (A*–E), the A*/A share, and the passing rate (A*–C) with its trend.
3. The **Grade Distribution Breakdown** chart shows the share of candidates at each grade.

Statistics come from Cambridge International's published results. Opening a subject leads to its **detail page**:
an overview, its **workload profile** (practical work, reading/writing load and content density) and the latest
global grade distribution.

### O Level Advisor

`/o-level-advisor`

Builds and checks an O Level subject combination in four steps.

1. **Academic History.** Upload a photo or PDF of your recent transcript or middle-school grades and Arrow reads
   it for you, or enter subjects and grades by hand in the **Manual Grades Ledger**.
2. **Interests Audit.** Tell it your academic interests and strengths.
3. **Pathways Setup.** Add your future targets and career destinations.
4. **Subjects Draft.** Pick the subjects you're considering.

**You get:** a **Compatibility Rating** for the combination, a **Workload Stress Index**, alerts for missing
prerequisites, and the advisor's reasoning, which explains how your grades, interests and career goals shaped the
result. Your grades are saved to your profile so you don't have to enter them again.

### A Level Advisor

`/a-level-advisor`

The same idea, one stage on, from completed O Level results.

1. **Import Your O Level Results.** Upload your result sheet or fill in the **O Level Grade Ledger**.
2. Add your **interests and strengths**.
3. Set your **career target and university destination**.
4. **Select your A Level subjects.**

**You get:** a **Compatibility Rating**, a **Workload Stress Index**, a **University Pathway Guide** (universities
that fit your plan, with an estimate of your admission likelihood and their QS ranking where available) and the
advisor's reasoning.

### HSC Advisor

`/hsc-advisor`

For students on Bangladesh's national curriculum moving from SSC to HSC.

1. Choose your stream: **Science, Commerce, Humanities** or **General**.
2. Enter your grade for each SSC subject.

**You get:** your SSC GPA, a recommended HSC stream and which colleges you're eligible for.

### SSC Advisor

`/ssc-advisor`

One stage earlier: from 8th grade / JSC results to the SSC stream that suits you best. Enter your grades, or
upload a photo of your JSC result sheet to fill them in automatically.

---

## Practise

### Past Papers

`/past-papers`

Question papers, mark schemes, examiner reports and grade thresholds for **106 O Level and AS & A Level subjects**,
including older syllabuses, from 2002 to the latest session. There are three ways to find them, switched at the
top of the page.

**1. Paper code.** Type the code printed at the top of any Cambridge paper and press **Go**.

| You type | It finds |
|---|---|
| `9702/22/M/J/23` | Physics, Paper 2 Variant 2, May/June 2023 |
| `4024/12/O/N/22` | Mathematics D, Paper 1 Variant 2, Oct/Nov 2022 |
| `9709/12/F/M/24` | Mathematics, Paper 1 Variant 2, Feb/March 2024 |
| `9702 42 mj 2019` | Spaces, lower case and four-digit years also work |
| `9702_s23_qp_22` | File names work too |

Sessions are **M/J** (May/June), **O/N** (Oct/Nov) and **F/M** (Feb/March). If a code can't be read, Arrow says
exactly which part to fix.

**2. Browse with filters.** For working through many papers at once.

1. Choose the qualification and subject.
2. Tick the **years** you want, or use the *Last 3 / Last 5 / Last 10* shortcuts.
3. Tick the **sessions**, **papers** (1–6) and **variants** (1–5, or *No variant* for papers that only had one version).
4. Press **Show Papers**.

Results are grouped by session, newest first. Each paper has buttons for its question paper (**QP**), mark scheme
(**MS**), and insert or confidential practical instructions (**Insert**, **CI**) where it has them. Each session
header links its examiner report (**ER**) and grade thresholds (**GT**). Up to 12 years can be browsed at once.

**3. Single paper.** Pick qualification, subject, year, session, paper and variant from dropdowns. Arrow
checks which documents exist and shows a card for each, marking any that aren't available. If a paper only ever
had one version, Arrow finds it whichever variant you chose.

**Reading papers.** On a computer, clicking any document opens it in Arrow's **viewer**, with buttons to switch
between that paper's question paper, mark scheme, insert, examiner report and grade thresholds. *New tab* opens the
PDF on its own, and Esc closes the viewer. On phones, papers open in a new tab, because mobile browsers can't show
a multi-page PDF inside a page.

Papers are provided by PapaCambridge, a third-party archive. Arrow links to and displays their copies, and doesn't
host any papers itself.

### Test Yourself

`/test-yourself` · *sign-in required*

Practice that adapts to you. The page opens on a hub with your **performance summary** (strengths and weaknesses
across every mock test you've taken) and three modes.

**Topical Training.** Flashcard-style practice, one chapter at a time.
1. Choose a subject, a topic and a question type (multiple choice or structured).
2. Work through the questions one by one with **Next Question**. Each answer is revealed with its explanation.

**Weakness Targeted Test.** Practice aimed at your real gaps.
1. Choose a subject. Arrow lists **your weakest topics right now**, which are topics you've answered wrong at least twice in mock tests.
2. Start the test. The AI writes **fresh questions** (three topics, three questions each) aimed at exactly those
   weaknesses, so you're not just repeating questions you've seen.

**Mock Tests.** A full paper under exam conditions.
1. Pick a subject. Questions are drawn at random to form a complete paper.
2. A timer runs for the length of the paper, at about 1.5 minutes per mark (between 20 minutes and 2.5 hours).
3. Submit to get your **results**: your score, a mark for every question, and **strengths and weaknesses by topic**.
   Multiple-choice answers are marked instantly and written answers are marked by AI against the expected answer.

If you try to leave the page during a mock test, Arrow asks you to confirm first, so a stray click doesn't lose your answers.

### Scripted

`/scripted` · *sign-in required*

Feedback on a handwritten exam answer, the way an examiner would read it.

1. Choose the subject.
2. Upload a photo or PDF of the **graded exam script**, or paste an image straight in with Ctrl+V.
3. Optionally add the **mark scheme**, so your answers are checked against the actual marking criteria.
4. Submit.

**You get a Scripted Report** that separates *conceptual* gaps (not understanding the idea) from *structural*
gaps: missing command words, missing keywords and answers that don't do what the question asks. A blank or
unreadable page is detected and rejected before any analysis runs.

### Notes → Questions

`/notes-to-questions` · *sign-in required*

Turns your own handwritten notes into a practice quiz.

1. Upload photos or PDFs of your notes, up to four pages at a time.
2. Optionally choose the subject, so the questions match its style.
3. Choose **5, 8 or 12 questions**.
4. Generate. You get an original quiz, a mix of multiple choice and short answer, covering exactly what's in your notes.

Multiple-choice answers are checked instantly. Short answers are marked by AI as *Correct*, *Partially Correct* or
*Incorrect*, with feedback explaining the verdict. Finished quizzes are saved to the *Notes Quizzes* tab of your profile.

---

## Apply

### University Checker

`/university-checker` · *sign-in required*

Shows where your grades can take you.

1. Choose your curriculum: **Cambridge / International A Level** or **national HSC**.
2. Enter your grades. For Cambridge, that's your A Level subjects and grades. For HSC, it's your SSC GPA (out of
   5.00), your HSC grades and your stream.
3. Choose a **career interest** (Engineering, Medicine, Computer Science, Business, Law or General/Undecided)
   and a **target country**. You can also name a specific university.
4. Run the check.

**You get:** matching universities with their entry requirements, an estimate of your **admission likelihood** at
each, and their QS World University Ranking.

Below the checker is a **directory of 1,501 QS-ranked universities**, which you can browse and filter by country.

### Scholarship Finder

`/scholarship-finder` · *sign-in required*

Matches you against a curated directory of real, named undergraduate scholarships that are open internationally.

1. Fill in your profile: **nationality**, **intended field of study**, **preferred study destination**,
   **academic strength** and **extracurricular activities**, plus anything else worth mentioning.
2. Say how important **financial support** is to you.
3. Find matches.

If you've already entered grades elsewhere in Arrow, your academic strength is filled in for you. **You get:**
your scholarship matches, each with a **fit score** based on its real eligibility rules, the reason it suits you,
what it covers, its deadline and a link to the official page.

**Deadline reminders.** For any scholarship with a confirmed deadline, you can turn on a reminder. Arrow emails you
when the deadline is 14 days away or less.

---

## Account and extras

### Arrow AI chat

The round chat button in the bottom-right corner of every page opens **Arrow AI**, an assistant for study
questions, explanations and help using the platform. It keeps the conversation going while the page is open (the
last 20 messages); reloading the page or pressing clear starts afresh. You need to be signed in to use it.

### My Profile

`/profile` · *sign-in required*

Opened from **My Profile** in the sidebar. It has five tabs:

- **Activity Log:** what you've done on Arrow, most recent first.
- **Uploaded Files:** the transcripts, scripts and notes you've uploaded.
- **Address:** your postal address and country.
- **Notes Quizzes:** quizzes generated with Notes → Questions.
- **Grades Overview:** every grade you've entered across Arrow in one place, with a short AI-written summary of
  your academic profile.

### Downloading results

Advisor results, mock-test results and the Grades Overview have a **Download as image** button. It saves a clean,
detailed report card as a PNG that you can keep or send to a parent, teacher or counsellor.

---

## Admin panel

`/admin-panel` · *admin accounts only*

Opened from **Admin Panel** in the sidebar, which only admins see.

- **Users:** every registered account, with actions to **ban**, **suspend**, **set a password** or **delete** a user. Setting
  a password signs that user out on every device. Admin accounts can't be changed from here.
- **Usage Analytics and Website Visits.** A switch at the top chooses **External visitors** or **Admin**, so the team's own
  testing never inflates the real numbers:
  - *Usage Analytics* shows feature usage, geographic distribution and the most-searched universities. Feature usage lists
    each feature by name, with its total and what made it up (page opens, searches, uploads and so on), plus a pie chart of
    the most used features.
  - *Website Visits* shows visits (page loads, so reloads count) and unique visitors for all time, the last 8 weeks and the
    last 7 days, plus pie charts of visits per day and per week. Unique visitors ignores repeat visits and counts devices
    signed in to the same account as one person; a browser that has never signed in counts as one, so it's an estimate.
  - **Admin** activity covers the team's accounts, including visits made while signed out from any browser that has
    signed in to one of them.
- **Question banks:** import questions for **Topical Training** or **Mock Tests** by uploading a paper (PDF, Markdown or
  plain text). AI extracts the questions and shows them for review: correct an answer or untick a question, then import.
  Answers the AI worked out without a mark scheme are flagged, and questions already in the bank are left out. **Manage
  Topical Bank** renames chapters and topics and bulk-deletes questions.
- **University requirements editor** (`/admin.html`, linked from the top of the panel): add, edit and remove the university
  entries used by the advisors and the University Checker.

How the numbers are counted, and the panel's other quirks, are in the README under
[Known quirks and gotchas](../README.md#known-quirks-and-gotchas).

---

## Emails Arrow sends

Arrow sends email in exactly three situations:

| When | What |
|---|---|
| Every sign-in | A 6-digit verification code (valid for 10 minutes) |
| *Forgot password* | A 6-digit reset code (valid for 15 minutes), sent only if the email has an account |
| A scholarship reminder is due | A heads-up when a scholarship you're tracking closes in 14 days or less |

No other action sends email: not registering, not admin actions, and not finishing a quiz or test.
