# Arrow feature guide

A walkthrough of every page on [Arrow](https://myarrow.study/): what it's for, how to
use it, and what you get back. For the technical overview, see the [README](../README.md).

> **On the live site today (Dec 2026):** Overview, Subject Analytics, Past Papers, Test Yourself, Scripted,
> Notes → Questions, the Arrow AI chat, My Profile and Help. The advice tools (the O Level and A Level
> Advisors, University Checker and Scholarship Finder) are being redesigned. Until then they're on staging only, and
> the live site doesn't show them anywhere: not in the sidebar, Overview, Help, search, shortcuts or the tour. Their
> sections below are marked *staging only*, and so are the parts of other pages that depend on them.

## Contents

- [Getting started](#getting-started)
- **Plan**
  [Today](#today) ·
  [My Subjects](#my-subjects) ·
  [My Work](#my-work) ·
  [Focus Mode](#focus-mode) ·
  [Progress](#progress) ·
  [My Learning](#my-learning)
- **Advise**
  [Subject Analytics](#subject-analytics) ·
  [O Level Advisor](#o-level-advisor) ·
  [A Level Advisor](#a-level-advisor)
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

**Homepage (`/`).** The first thing a visitor sees: what Arrow is ("Success is this way"), the three jobs it does
for a student, each with a small live demo, and the facts behind it. **Create a free account** and **Sign in** open
those pages; signed in, they're replaced by a way into the app.

**Features page (`/features`).** One section per tool, each beside a short live demo of the tool being used (every
demo has a pause button). Signed out, **Sign in to go on a quick tour** signs you in and then walks you through every
tool; signed in, the button is replaced by **Open Arrow**.

**Help (`/help`).** The **Help** button at the bottom of the sidebar opens a page that says what every tool does,
what you need for it and whether it needs an account. Each tool name opens that tool. It also starts the **quick
tour**, which moves only when you press **Next** or **Back** (or the arrow keys; Esc ends it).

**Search and page help.** At the top of every page, **Search tools and help** (or Ctrl K) finds any tool or help
topic as you type; arrow keys and Enter open it. It also takes a **paper code** (`9702/22/M/J/23` or
`9702_s23_qp_22` opens that paper) or a **subject** (`physics`, `9709` offers its past papers and its results
statistics). **How this page works** explains the page in a box over it, without leaving; **All of Help** opens the
full Help page. On University Checker it also explains UCAS points and the result groups.

**Pasting grades** *(staging only, with the tools that use it)*. Every grade table (both advisors and University Checker) has **Paste a list of
grades**: one subject and grade per line (`Mathematics A`, `Physics: B`, `9709 A*`), or a pair of
columns copied from a spreadsheet. Arrow fills the matching rows and says which lines it couldn't place.

**Remembered choices.** Arrow remembers the level you last picked in Past Papers, your exam board in Scripted, and
(on staging) the subject area and country in University Checker. The step-by-step tools (staging only) have **Start over**, which clears the
form (not your saved grades) and leaves an **Undo** at the top of step 1 until you change something. Removing a
recent paper can be undone too, until you type a new code.

**Keyboard shortcuts.** Ctrl K opens search. `/` jumps to the Past Papers code box. `?` opens Help. `g` then a letter opens a tool:
`h` Today, `b` My Subjects, `w` My Work, `c` Focus Mode, `r` Progress, `e` My Learning, `d` Subject Analytics, `l` O Level Advisor, `a` A Level Advisor, `s` Scripted, `n` Notes → Questions,
`p` Past Papers, `t` Test Yourself, `u` University Checker, `f` Scholarship
Finder, `m` My profile. The shortcuts for the advice tools (`d`, `l`, `a`, `u`, `f`) work only where those tools
are shown. Shortcuts do nothing while you're typing in a box. Hovering over (or tabbing to) a tool in
the sidebar shows what it does and its shortcut.

**Loading screen.** The intro plays once per visit; refreshing or opening a bookmark in the same visit goes straight
to the page.

**Navigation.** The sidebar lists every tool. On the live site that's one *Cambridge (O / A Level)* list; on staging
the tools are grouped into *Cambridge (O / A Level)* and *Tools*. Keyboard users can press Tab once for **Skip to content** to jump past the sidebar. Every page has its own address (for example `/past-papers`), so
you can bookmark it, share it, or use the browser's Back and Forward buttons. The **Back** button at the top of
each page retraces your path through the app, and the logo in the sidebar returns to the landing page.
On a phone the sidebar becomes a row of icons along the top; the menu button at its end opens your account,
**Help** and **Dark mode**.

**Dark mode.** Arrow opens in dark mode. **Light mode** at the bottom of the sidebar (also the sun button in the
homepage's top bar and at the top of the sign-in pages) switches the whole site to the light look; **Dark mode**
switches it back. Arrow remembers the choice in that browser, on every page and in other open tabs. Downloaded result cards and PDFs stay
light so they print well.

**Parents and teachers.** On **Create account**, choose **I'm a parent or teacher**. That account has one page,
**My students** (`/students`), plus Profile and Help. To follow a student, enter the code they give you: a student
makes it in Profile → Account → **Share my progress**. A code has 8 letters and numbers, lasts 7 days and works
once; making a new one stops the old one working. My students shows, for each student: work overdue, work due in
the next 7 days, work done and focus minutes this week, the Grade Tracker (grade now, latest full paper, estimated
range), recent scores and topic strength. It's read-only and never shows uploads, chats, notes or the notes on a
task. The student sees who follows them under Share my progress and can **Remove** anyone; the parent or teacher
can **Stop following**. A teacher can follow up to 40 students.

**Display.** The **Display** button under Dark mode (and a Display section in Profile → Account) sets the text size
to 100%, 115% or 130%, and turns on **High contrast**: pure black text in light mode or pure white in dark mode,
thicker borders, underlined links and a thicker focus ring. Both are remembered in that browser and apply on every
page and in other open tabs.

**Accounts.** Signing in and creating an account have their own pages, `/sign-in` and `/create-account`. **Back**
(or the browser's Back button) returns you to the page you were on, and signing in takes you back there too.
- **Creating an account** takes a name, email and password, then emails a 6-digit code to confirm the address.
  Country and city (district in Bangladesh) are optional.
  Enter it to create the account and sign in; *Send again* sends a new one.
- **Signing in** is protected by two-factor authentication. After your email and password, Arrow emails a
  6-digit code that is valid for 10 minutes. Enter it to finish signing in; *Resend code* sends a new one.
- **Forgot password** emails a reset code (valid for 15 minutes) that lets you choose a new password.

**What needs an account.** Today, Subject Analytics, Past Papers and Help (and, on staging, the advisors) work
without signing in. Scripted, Notes → Questions, Test Yourself, My Subjects, My Work, Focus Mode, Progress, My Learning, the AI chat and My Profile (and, on staging,
University Checker and Scholarship Finder) need a free account. Opening one of them while signed out shows a sign-in
prompt.

**The AI notice.** Everything the AI writes carries one line: "Arrow's AI can make mistakes. Check anything
important against the mark scheme or with your teacher." Its **How this works** link explains that feature's rule.
It appears under the chat's first reply, Scripted reports, Notes → Questions quizzes, written answers marked in
Test Yourself (not multiple choice, which is marked exactly), the weak-topic test and the grades commentary.

**Usage limits.** This hackathon build has no daily limit on the AI tools. On the main site, each AI feature can be used up to 10 times a day per account: chat messages, Scripted
uploads, notes quizzes, short-answer checks, mock-test marking and weakness tests, and on staging also advisor and
University Checker results, transcript uploads, scholarship matching and the Grades Overview. Each feature has its own allowance,
so reaching the limit on one doesn't affect the others. The 24 hours start from your first use of that feature.
When 3 or fewer uses are left, a small notice in the bottom-left corner says how many remain and when they
reset. Once they're used up, Arrow tells you the exact time (in your own time zone) when the feature becomes
available again.

---

## Plan

### Today

`/today` (the old `/overview` address redirects here)

The app's home page.
- **Signed out:** three lines on what Arrow does, **Create a free account** and **Sign in**, then **Where to start**:
  checking an exam answer with Scripted, finding a past paper by its code and practising a topic.
- **Start here** (a new account with no subjects): three steps. 1, pick your subjects by level, each with an optional
  exam date and the grade you think you're at now. 2, add a first task, or skip. 3, make your first plan, then go
  to Today.
- **Today's plan** (signed in): choose the time you have (30, 60, 90 or 120 minutes) and **Make my plan**. Arrow
  ranks what to work on: work that's overdue or due within a week (tests and exams before homework), exams within
  60 days, weak topics (under 70% across at least 5 answers) and subjects with no Focus time this week. The top 8
  go to the AI, which puts them in order, gives each block its minutes and adds one line of advice. Each block says
  **Why** it's there ("due tomorrow", "33% over 6 answers") and links to the place to do it: My Work, the weak-topic
  test or that subject's past papers. Arrow checks the AI kept to the list and the time; if the AI fails, the
  ranked list is the plan and a note says so, and that try doesn't count against the day's 10. One plan is kept
  per day; **Remake my plan** replaces it. The AI notice sits under it.
- **Your day** (signed in): **Due this week** lists open work due in the next seven days, overdue first; tick a task to
  mark it done. **Exam countdowns** counts the days to each exam date. **Your latest results** shows your latest
  practice score with a next step, and **All tools** lists everything, folded away.

### My Subjects

`/subjects` · needs an account

Add a subject by level and code (only the 106 Cambridge subjects Arrow knows), with an optional exam date and
current grade. Each subject's card shows the exam countdown, your grade now and the grade you're aiming for, your
latest full past-paper score, and how many tasks are open, with **Past papers**, **Practise** (where practice
questions exist) and **Add a task**. **Edit** changes the date and grades; **Remove** takes the subject off your list
but keeps its tasks and scores. Up to 15 subjects.

### My Work

`/work` · needs an account

Add a task: what it is, its kind (homework, test, exam or revision), a subject, a due date and a note; only the name
is needed. Open work is grouped **Overdue**, **This week** and **Later** (later or no date). Tick a task when it's
done; **Done** lists what you've finished, newest first, and unticking moves it back. **Edit** fills the form with
the task; **Delete** asks first. **Show** filters by subject.

### Focus Mode

`/focus` · needs an account

A timer for one thing at a time.
1. Choose a subject and, if you like, a task. If you've made today's plan, **From today's plan** fills in a block's
   subject, task and length. The **Focus** button on a plan block or a subject card does the same.
2. Pick **25**, **45** or **60** minutes, or **Your own** (5 to 120), and press **Start focusing**.
3. The menu and the chat button step aside, and the time left shows on the page and in the browser tab. **Pause**
   stops the clock; **Stop and log** ends early and keeps the minutes you focused. A reload carries on where it was.
4. When it ends, Arrow says how many minutes it logged and, if you chose a task, offers to tick it off.

Arrow never counts more minutes than really passed since you started, and a sitting under a minute isn't logged.
**This week** lists your recent sessions. Your minutes show in Progress, and a subject with none this week moves up
your daily plan.

### Progress

`/progress` · needs an account

The **Grade Tracker** comes first: for each of your subjects, the grade you set, how many full past papers you've
logged, the latest one's mark and grade, and an **estimated range**. To log a paper, open it in **Past Papers** and
press **Log my score** on its result card: your mark, the paper's total (filled in where Arrow knows it) and the date.

- **Grades are worked out in code, not by AI.** A full Physics 5054 paper (2022 to 2026) gets the grade from
  Cambridge's published grade thresholds for that exact paper, so the total must be the paper's full total. Other
  subjects keep the percentage only, for now.
- **The estimated range** needs 3 graded papers. It fits a line through your last 3–5 and projects it to your exam
  date, never more than a grade above your latest. It's labelled "An estimate from your last N papers. It isn't a
  Cambridge prediction."
- **Practice tests and topical questions show a percentage and topic strength, never a grade.**

Below it, four charts, each with a sentence that says what it shows: **Scores over time** (full papers solid,
practice dashed, Hard Mode as triangles), **Topic strength** (weakest first), **Focus minutes per week** by subject,
and **Work done per week**. My Subjects' cards show the latest grade and the range too.

### My Learning

`/learning` · needs an account

One row per subject, with buttons that open each tool on it: **Past papers** (browse that subject),
**Practice questions** and **Weak-topic test** (where the question bank has the subject), **Notes → Questions** and
**Check an answer** (Scripted, with the subject chosen).

## Advise

### Subject Analytics

`/subject-analytics`

The real numbers behind a subject choice.

1. Choose a subject.
2. Read the headline figures for the latest June series: the pass rate (A*–E), the share at A* or A, and the share at
   A* to C, with how that last figure moved since the year before.
3. The **Grade distribution** chart shows the share of candidates at each grade.

If Arrow has no statistics for a subject, the page says so instead of showing figures.

Statistics come from Cambridge International's published results. Opening a subject leads to its **detail page**:
an overview, its **workload profile** (practical work, reading/writing load and content density) and the latest
global grade distribution.

### O Level Advisor

`/o-level-advisor` · *staging only*

Builds and checks an O Level subject combination in four steps, with the results as a fifth.

1. **Your grades.** Your school grades so far (Year 7 or 8, or class 7 or 8). No report? **Skip: I don't have a report** goes
   straight to step 2. Upload a photo or PDF of your latest school report and
   Arrow reads it for you, add subjects and grades by hand, or paste a list.
2. **What you enjoy.** Slide each area (theory or hands-on, maths, humanities, languages, business) to how much it
   suits you.
3. **Where you're heading.** Choose the career you have in mind and where you want to study: *Another country*
   (the default) or *Bangladesh*, where O Levels are counted as SSC.
4. **Your O Levels.** Tick at least 3. English and Mathematics start ticked, Bengali too if you're heading for
   Bangladesh, and any subjects from step 1. The ticked ones and a few more show first;
   **Find a subject** or **Show all** reaches the rest. Each subject has an *About* button and a link to its
   Cambridge syllabus page.
5. **Your results** (below). **Plan your A Levels** takes you on to the A Level Advisor.

**You get:** a one-sentence answer that starts with your chosen career: whether these subjects keep it open, and what it needs if not (then the fit says *Misses what your path needs*, never a fit), how well the subjects fit you in a word (*Strong*, *Reasonable* or *Weaker
fit*; **Why** shows Arrow's score out of 100), their **workload** in a word (Light to Heavy; **Why** shows the
estimate out of 10), subjects you may also need, the A
Levels they lead to (where most schools ask for an O Level first, it says so: Cambridge itself sets no O Level
prerequisite), and the advisor's reasoning, which explains how your grades, interests and career goals shaped the
result. Your grades are saved to your profile so you don't have to enter them again.

### A Level Advisor

`/a-level-advisor` · *staging only*

The same idea, one stage on, from completed O Level results.

1. **Your O Level results.** Upload your result sheet, enter them by hand, or paste a list. No results yet?
   **Skip: I don't have results yet** goes straight to step 2.
2. **What you enjoy.**
3. **Where you're heading:** the career you have in mind and where you want to study.
4. **Your A Levels** (2 to 4).
5. **Your results** (below). **Check universities** leads on to University Checker.

**You get:** the same career-first answer, how well the subjects fit you, their **workload** (more A Levels than three adds to it), any subjects you may also need (including a low O Level grade under an A Level that builds on it), what your A Levels
count as (HSC equivalence in Bangladesh), the degrees they open and the ones that need another A Level, and the
advisor's reasoning. Universities decide on A Level grades, so the A Level Advisor doesn't judge them from O Levels;
University Checker does that once you have predicted or final A Level grades.

**Grades are entered once** *(staging only)*. When you're signed in, the O Level and A Level Advisors and
University Checker save the grades you calculate with to your profile and fill their tables from it next time;
Scholarship Finder uses them for your academic strength. **My profile → Grades Overview** shows them all.

---

## Practise

### Past Papers

`/past-papers`

Question papers, mark schemes, examiner reports and grade thresholds for **106 O Level and AS & A Level subjects**,
including older syllabuses, from 2002 to the latest session. There are three ways to find them, switched at the
top of the page.

**1. By code.** Type the code printed at the top of any Cambridge paper and press **Go**.

| You type | It finds |
|---|---|
| `9702/22/M/J/23` | Physics, Paper 2 Variant 2, May/June 2023 |
| `4024/12/O/N/22` | Mathematics D, Paper 1 Variant 2, Oct/Nov 2022 |
| `9709/12/F/M/24` | Mathematics, Paper 1 Variant 2, Feb/March 2024 |
| `9702 42 mj 2019` | Spaces, lower case and four-digit years also work |
| `9702_s23_qp_22` | File names work too |

Sessions are **M/J** (May/June), **O/N** (Oct/Nov) and **F/M** (Feb/March). If a code can't be read, Arrow says
exactly which part to fix. When Arrow can tell what was meant, a tip
offers the right code as a button that opens it. Some tips come from the code itself; the rest read the archive's
own list of files for the subject, so they only offer papers that exist.

| You type | The tip |
|---|---|
| `5090/M/J/42/26` | Parts in another order: try 5090/42/M/J/26 |
| `5090/42/J/26`, `5090/42/N/O/25` | A session written another way: try 5090/42/M/J/26, 5090/42/O/N/25 |
| `5009/42/M/J/25` | A subject code a digit off: did you mean Biology (5090)? |
| `5090/4/M/J/25`, `5090/45/M/J/25` | The variants that paper came as that session (41 and 42) |
| `5090/72/M/J/25` | No Paper 7 that session: the papers that were sat |
| `5090/42/F/M/25` | Not sat that session: the sessions it was sat in that year |
| `9702/22/O/N/26` | Not in the archive yet: the year's earlier sessions |
| `5090/42/M/J/27` | A year with no papers yet: the newest ones |
| `5090/42/25`, `5090/42/M/J`, `5090/M/J/25` | A missing session, year or paper number, filled in from what was sat |

Search (**Ctrl K**) offers the corrections that need only the code. The last five codes that found a paper appear under the box as **Recent** (kept in that
browser); click one to open it again.

**2. Browse with filters.** For working through many papers at once.

1. Choose the qualification and subject.
2. Choose the **years** with *Last 3 / Last 5 / Last 10* (the last 3 to start with), or open *Pick years one by
   one*. A line under the buttons says which years are chosen.
3. Leave **sessions**, **papers** (1–6) and **variants** (1–5, or *No variant* for papers that only had one version)
   unticked to see them all, or tick some to narrow the list.
4. Press **Show papers**.

Switching between the three ways of finding papers clears the previous result.

Results are grouped by session, newest first. Each paper has buttons for its question paper (**QP**), mark scheme
(**MS**), and insert or confidential practical instructions (**Insert**, **CI**) where it has them. Each session
header links its examiner report (**ER**) and grade thresholds (**GT**). Up to 12 years can be browsed at once.

**3. Choose one paper.** Pick qualification, subject, year, session, paper and variant from dropdowns. Arrow
checks which documents exist and shows a card for each, marking any that aren't available. If a paper only ever
had one version, Arrow finds it whichever variant you chose.

**Reading papers.** On a computer, clicking any document opens it in Arrow's **viewer**, with buttons to switch
between that paper's question paper, mark scheme, insert, examiner report and grade thresholds. *New tab* opens the
PDF on its own, and Esc closes the viewer. On phones, papers open in a new tab, because mobile browsers can't show
a multi-page PDF inside a page.

**Answer pad.** When the viewer shows a paper, an **answer pad** sits beside it: a lined sheet to solve the paper
on. **Answer pad** in the viewer's bar hides or shows it (Arrow remembers which), and **Quick guide** above it
explains it in three steps (open by itself the first time).

1. Write with a stylus, your finger or the mouse (**Pen**). **Eraser** removes a whole stroke, **Undo** (or
   Ctrl Z) takes back the last change, and **Clear** empties the pad (Undo brings it back). The sheet grows as you
   near the end, or press **More space**. A stylus's eraser end erases, and once a stylus is used, a resting palm
   doesn't draw.
2. Choose **Select** (or hold **Shift**) and drag a box around one answer. A small box appears above it.
3. Optionally type the **question** number as printed (such as `3(b)`), then:
   - **Check my answer**: Scripted opens with the subject and the paper's mark scheme chosen, your selection as
     page 1 (replacing any pages already there), and marks it straight away. The question paper goes with it, so
     only that question is marked. A line under the pages says where it came from, with **Back to the paper**.
   - **Ask Arrow AI**: the chat opens on the paper's side of the viewer with your selection attached and a message
     ready to send. Arrow AI reads the question paper and your working, and guides you to the next step.

Only the part you select is sent, as a picture (PNG). The pad itself stays in that browser, one per paper (the
latest 30 papers are kept). Checking and asking need an account and use that tool's daily allowance; signed out,
the box offers **Sign in** and the pad keeps your writing. Arrow never downloads the paper: Scripted and Arrow AI
are given its PapaCambridge address, and if it can't be fetched the answer is marked or answered without it.

Papers are provided by PapaCambridge, a third-party archive. Arrow links to their copies and doesn't host any
papers itself. PapaCambridge doesn't allow its files to be shown inside other sites, so the viewer shows them
through Google's document viewer; if a paper doesn't load there, **Open it in a new tab** below it opens the PDF
directly.

### Test Yourself

`/test-yourself` · *sign-in required*

Practice that adapts to you. The page opens on a hub with your **performance summary** (strengths and weaknesses
across every mock test you've taken) below three ways to practise. Each way has its own address
(`/test-yourself/topical`, `/test-yourself/weak-topics`, `/test-yourself/mock-papers`), so it can be bookmarked,
and the **Back** button at the top of the page (or the browser's) returns to the three choices.

**Topical questions.** Practice questions in the Cambridge style, one at a time. They are written for practice,
not taken from past papers; the subjects with questions are listed on the page (O Level Physics 5054 so far).
1. Choose a subject (shown with its level and code, such as O Level Physics (5054)), a topic and a question type
   (multiple choice or written answers). A chapter or topic with only one item opens by itself.
2. Work through the questions one by one with **Next Question**. Each answer is revealed with its explanation.
3. Every marked answer is saved as you go (the line under the question says how many), so you can stop at any
   question: **Finish here** says how many you answered and got right, lists the ones you missed with the right
   answer and the first line of its explanation, and offers **Keep going** (back to where you stopped) and
   **Overview**, which already count what you answered. The **Weak-topic test** is offered once it has enough
   answers to work with; until then the card says how many more answers on the topic it needs. Multiple-choice
   practice never uses the daily AI allowance.

**Weak-topic test.** Practice aimed at your real gaps.
1. Choose a subject. Arrow lists **your weakest topics right now**, which are topics you've answered wrong at least twice in mock tests.
   A topic counts as weak once you've answered at least 5 questions on it and scored under 70% of its marks. Until a
   topic qualifies, the button reads **Practise a topic first** and opens topical questions.
2. Start the test. The AI writes **fresh questions** (three topics, three questions each) aimed at exactly those
   weaknesses, so you're not just repeating questions you've seen.

**Mock papers.** A full paper under exam conditions. This mode (and every mention of it) appears only once the
question bank has a mock paper for some subject.
1. Pick a subject. Questions are drawn at random to form a complete paper.
2. A timer runs for the length of the paper, at about 1.5 minutes per mark (between 20 minutes and 2.5 hours).
3. Submit to get your **results**: your score, a mark for every question, and **strengths and weaknesses by topic**.
   Multiple-choice answers are marked instantly and written answers are marked by AI against the expected answer.

**Hard Mode.** A switch on the hub, beside the topic list and on the weak-topic test, remembered on your device.
- **Topical questions** then start a timed test on the topic's harder questions in place of the one-at-a-time cards,
  so there's no **View answer**: you see the answers when you hand in. Every question in the bank is tagged 1
  (recall), 2 (one step of working) or 3 (several steps); Hard Mode draws 2 and 3, up to 20. If a topic has fewer
  than 10 of those, everyday questions fill the test and the test says so.
- **The weak-topic test** asks the AI for questions that need two or more steps of working.
- **Less time:** 60 seconds a mark, at least 5 minutes (normal tests give 90 seconds, at least 20 minutes).
- Results are saved as Hard Mode, and Progress shows them as triangles.

If you try to leave the page during a mock test, Arrow asks you to confirm first, so a stray click doesn't lose your answers.

### Scripted

`/scripted` · *sign-in required*

Feedback on a handwritten exam answer, the way an examiner would read it.

1. Choose the subject.
2. Upload a photo or PDF of the **graded exam script**, or paste an image straight in with Ctrl+V.
3. Optionally add the **mark scheme**, so your answers are checked against the actual marking criteria. Coming from
   a paper in Past Papers (**Mark my answer to this paper**), its mark scheme is already added, with the subject
   chosen; **View** opens it and **Remove** takes it off. A file you add replaces it.
4. Submit.

Answers written on Past Papers' **answer pad** arrive here by themselves (see Past Papers above) and are marked as
soon as they arrive.

While it marks, the results panel says which page it's on (usually 20 to 60 seconds a page).

**You get a Scripted report**, question by question:
- **Marks**, such as *1 / 3 marks*, wherever the paper (for example *[3]*) or your mark scheme shows how many a
  question is worth. Questions without that show no score rather than a guess, and the report says how many
  questions have marks.
- The **marking points** the answer earned and missed.
- Whether the gap is a *concept gap* (not understanding the idea) or *missing keywords* (the right idea without the
  mark-scheme wording), with where the marks went and how to get them next time.
- Next steps: **Practise topical questions** for the subject, **Find the mark scheme** in Past Papers, or **Ask
  Arrow** about the question.

A **page score** comes first, such as *3 / 5 marks, marks lost on Q4(b)*. A question with full marks says so,
with what earned the marks, and sections with nothing to say are left out. Signed out, the page shows an **example
report** next to the sign-up buttons, so you can see what you'd get.

Every report carries the AI notice (see Getting started), so check it against the mark scheme. A blank or unreadable
page is detected and rejected before any analysis runs.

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

`/university-checker` · *sign-in required* · *staging only*

Shows where your grades can take you.

Four steps, shown in the bar at the top (click a finished step to go back to it):

1. **Your exams:** **Cambridge A Levels**. *Back* on the next step, or *Check other exams* at
   the end, returns here.
2. Your A Level subjects and grades.
3. A **career interest** (Engineering, Medicine, Computer Science, Business, Law or
   General/Undecided) and a **target country** (the United Kingdom to start with); you can also name one
   university to see it marked in the results (the country list shows only countries with checked entries for that
   subject area). A **Work after you graduate** card gives the country's post-study work rule for bachelor's
   graduates, linked to the government's page.
4. **Your universities:** press **Check universities** to see them, grouped as *Above their typical offer* (above every published requirement, with no admissions test or selection of its own; never a guarantee), *Match*,
   *A little below* or *Well below their grades* (more than two grades short in all), *Missing a subject* and *No set subjects* (universities that don't name A Level subjects: they look at
   the whole application, take graduates only, or publish no requirement; each card says which). Each card shows
   each subject the course names at its minimum grade next to yours (for example "Mathematics C (you have A*)"),
   any note of its own (selection, a language, a test), its usual overall offer next to your best grades (for example
   "Overall offer A*A*A · your best grades A*AA"), and any admissions test it requires; **Why** links to the
   university's admissions page, against
   which every requirement was checked in November 2026. Where Arrow has no checked requirements for a subject area
   in a country yet, it says so and offers the nearest pairs it has as one-click checks with the same grades. **Your grades** lists every grade you entered; **What would open more** lists
   the subjects and grades these universities ask for that you don't have yet, with how many ask for each. A short
   summary says how many fall in each group; when none takes your grades as they stand, it names the nearest way
   in (for example "All 6 ask for A Level Computer Science… Taking it, or a foundation year, would open them") and
   offers **Change country or subject area**. A requirement
   every university in a group shares is said once above the group; otherwise each card says what you'd need in
   plain words, and **Why** shows the detail. **Find scholarships** is the next step.

**You get:** matching universities with their entry requirements, an estimate of your **admission likelihood** at
each, and their QS World University Ranking.

On the first step, **Or browse every ranked university** opens a **directory of 1,501 QS-ranked universities**. It opens on the 12 countries with the most
ranked universities; **Show all 106 countries** lists the rest, and typing in *Or find a country* searches all of
them. *See every ranked university* lists the whole directory.

### Scholarship Finder

`/scholarship-finder` · *sign-in required* · *staging only*

Matches you against a curated directory of real, named undergraduate scholarships that are open internationally.

Three steps, shown in the bar at the top (click a finished step to go back to it):

1. **About you:** **nationality**, **intended field of study**, **preferred study destination** and **academic
   strength**.
2. **Beyond your grades:** **extracurricular activities**, anything else worth mentioning, and how important
   **financial support** is to you. Then **Find my scholarships**.
3. **Your scholarships:** the matches. **Change my details** goes back; **Check universities** is the next step.

If you've already entered grades elsewhere in Arrow, your academic strength is filled in for you. **You get:**
your scholarship matches, each with a **fit score** based on its real eligibility rules, the reason it suits you,
what it covers, its deadline and a link to the official page.

**Deadline reminders.** For any scholarship with a confirmed deadline, you can turn on a reminder. Arrow emails you
when the deadline is 14 days away or less. Reminders students turned on before the tool was hidden on the live site
are still sent.

---

## Account and extras

### Arrow AI chat

The round chat button in the bottom-right corner of every page opens **Arrow AI**, an assistant for study
questions, explanations and help using the platform. It keeps the conversation going while the page is open (the
last 20 messages); reloading the page or pressing clear starts afresh. You need to be signed in to use it.

From Past Papers' answer pad, **Ask Arrow AI** opens the chat with a picture of your selected working attached
(**Remove** takes it off). The picture and the question paper go with that one message only.

### Send us a message

**Send us a message**, at the foot of every page, opens a short form for ideas, problems or anything you'd like Arrow
to do. If you're signed in, we know who it's from; if not, you can leave an email address if you'd like a reply.
Messages go to the Arrow team in the admin panel. You can send up to 5 an hour.

### My Profile

`/profile` · *sign-in required*

Opened from **My Profile** in the sidebar. It opens on your uploaded files and has four tabs (five on staging). The Account tab has its own address,
`/profile/account`.

- **Uploaded Files:** the transcripts, scripts and notes you've uploaded.
- **Account:** your account itself.
  - **Your name:** change the name Arrow shows.
  - **Password:** Arrow emails a 6-digit code to your address (the page says when it's sent); enter it with your new
    password. Changing it signs you out on every device.
  - **Address details:** your postal address and country, all optional; no tool needs them today.
  - **Delete my account:** deletes your account and everything in it (results, quizzes, uploads, activity and
    messages) once you enter your password. A wrong password is said under the field, so you can try again. It
    can't be undone.
- **Notes Quizzes:** quizzes generated with Notes → Questions.
- **Grades Overview** *(staging only)*: every grade you've entered across Arrow in one place, with a short AI-written summary of
  your academic profile. Only a new commentary (after your grades change) uses one of the day's Grades Overview
  allowance; opening it again doesn't.
- **Activity Log:** what you've done on Arrow, most recent first.

### Downloading results

Mock-test results (and, on staging, advisor results and the Grades Overview) have a **Download as image** button. It saves a clean,
detailed report card as a PNG that you can keep or send to a parent, teacher or counsellor.

---

## Admin panel

`/admin-panel` · *admin accounts only*

Opened from **Admin Panel** in the sidebar, which only admins see.

- **Users:** every registered account (number, name, email, location, status and when they joined), with actions to
  **ban**, **suspend**, **set a password** or **delete** a user. The # column counts the rows; hovering a number shows
  the account ID. Ban, Suspend and Delete each ask you to confirm first (lifting a ban or suspension doesn't); setting
  a password (in a masked field) signs that user out on every device. Admin accounts can't be changed from here. **Missing account IDs**, under the table, explains each gap
  in the IDs: a logged deletion (by an admin or by the account holder) or one from before the log began.
- **Messages:** everything sent with **Send us a message**, newest first, with who sent it (or the reply address a
  signed-out visitor left), when, and from which page. Unread messages are marked; each can be marked read, answered by
  email (**Reply**) or deleted.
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
- **Question banks:** import questions for **topical questions** or **mock papers** by uploading a paper (PDF, Markdown or
  plain text). AI extracts the questions and shows them for review: correct an answer or untick a question, then import.
  Answers the AI worked out without a mark scheme are flagged, and questions already in the bank are left out. **Manage
  Topical Bank** renames chapters and topics and bulk-deletes questions.
- **University requirements editor** (`/admin.html`, linked from the top of the panel): add, edit and remove the university
  entries used by the advisors and the University Checker. Changes last only until the next restart, when the checked
  list in the code is loaded again.

How the numbers are counted, and the panel's other quirks, are in the README under
[Known quirks and gotchas](../README.md#known-quirks-and-gotchas).

---

## Emails Arrow sends

Arrow sends email in exactly four situations:

| When | What |
|---|---|
| Creating an account | A 6-digit code to confirm your email (valid for 10 minutes); the account is made when you enter it |
| Every sign-in | A 6-digit verification code (valid for 10 minutes) |
| *Forgot password* | A 6-digit reset code (valid for 15 minutes), sent only if the email has an account |
| A scholarship reminder is due | A heads-up when a scholarship you're tracking closes in 14 days or less |

No other action sends email: not admin actions, not Send us a message, not deleting an account, and not finishing a
quiz or test.
