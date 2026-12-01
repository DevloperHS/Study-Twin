# AI Personalized Learning System: Product Requirements Document (v7)

**One line:** Learn forward, fix backward. The student keeps moving ahead, and the system makes sure weak concepts are not left behind.

**Who it is for:** JEE and NEET aspirants, especially students who study alone. Subjects: Physics, Chemistry, Maths and Biology.

**Platform:** a mobile-first PWA. It installs from the browser to the phone's home screen. No app store. It also works on a laptop.

**What this is:** a **prototype**. It uses real flows and real content, with no demo mode and no fake data.

**Source of the idea:** "AI Personalized Learning System, PRD v1.0, November 2026". This document keeps four sections only: problem, solution, user stories, tech stack and architecture. Competitor analysis is in [competitor.md](competitor.md).

**Change, 25 November 2026:** the AI provider is now **Google Gemini** (free tier, no billing). See 4.4 and 4.11.

---

## Contents

1. Problem
2. Solution
3. User stories
4. Tech stack and architecture

---

## 1. Problem

JEE and NEET students learn from books, lectures, coaching, test series and AI tools. Their learning history is split across all of them.

**The core problem:** a student understands a concept today, forgets a prerequisite later, and makes the same mistake in an advanced chapter. No tool connects those events.

**Example.** A student is shaky on the Chain Rule in Differentiation. Weeks later they lose marks in Application of Derivatives. Their score report says "Application of Derivatives: weak". It never says the real cause is the Chain Rule.

**Six problems students face**

- Hidden gaps in the basics.
- Revision is fixed, not personal. Everyone gets the same plan.
- Learning history is scattered across apps and notebooks.
- Score reports say what you got wrong, not why.
- Phones are full of distractions.
- Students who study alone have no one who sees their pattern.

**Who feels this most:** independent learners, who have no teacher watching their progress.

**Why common features are not enough:** AI tutoring, adaptive practice and weakness reports already exist (see [competitor.md](competitor.md)). The gap we aim at is a **memory for every concept** that follows the student into future chapters and brings the weak ones back at the right time.

---

## 2. Solution

### 2.1 What it is

A learning app that keeps a **persistent model of the student**: for every concept, how well they understand it, what evidence says so, and which wrong beliefs they may hold.

That model decides what the student sees next: the next explanation, the next question, and which old weak concept to bring back.

**Core promise:** the student keeps moving forward, and weak concepts do not get left behind.

Three things must work well. Everything else supports them.

1. **Persistent learning memory** for every concept.
2. **Prerequisite-aware diagnosis** that finds the root cause, not just the wrong chapter.
3. **Predictive revision** that brings weak concepts back inside future topics.

### 2.2 How it works: one loop

```
 Assess -> Overview -> Learn -> Interact -> Test -> Diagnose -> Revise -> Progress
    ^                                                                      |
    +--------- every step writes evidence into the learner model <---------+
```

| Step | What the student does | What the system does |
|---|---|---|
| Assess | Answers 3 diagnostic questions to start a chapter | Makes a first, provisional estimate of what they know |
| Overview | Reads what the topic covers, why it matters, what it needs, where it leads | Shows prerequisite and next-topic links |
| Learn | Studies from basics to advanced | Adapts depth, examples, diagrams, derivations and numerical practice |
| Interact | Taps a word, formula or line to ask about it. Saves notes. | Explains in context. Records what was selected. |
| Test | Takes the topic test | Grades by code. Saves every answer. |
| Diagnose | Sees weak concepts, with evidence and confidence | Finds wrong beliefs and root prerequisite gaps |
| Revise | Does short revision when it is due | Schedules it from forgetting estimates |
| Progress | Moves to the next topic | Carries unresolved weak concepts forward |

Every step writes evidence into the learner model. The updated model decides the next step.

### 2.3 What is in v1

| Feature | What the student sees | Done by |
|---|---|---|
| Onboarding and subjects | Sign up, give consent, pick subjects | Code |
| Diagnostic assessment | 3 questions or a short quiz at the start of a chapter | Code grades, AI helped draft |
| Topic overview | What it covers, why it matters, prerequisites, links to later topics | Approved content |
| Structured lesson | Fundamentals first, then advanced, in small blocks | Approved content, adapted by code |
| Select to explain | Tap a word, formula, line or concept to get an explanation | AI, using approved content |
| Saved notes | Save explanations, formulas, examples and diagrams, linked to the lesson | Code |
| Question settings | Questions after a few lines, after each topic, after a section, or off for theory-only study | Code |
| Topic test | A test at the end of the topic. The next topic waits until it is done. | Code |
| Performance analysis | Weak concepts, wrong beliefs, number mistakes, answer patterns, each with evidence | Code and rules |
| Mastery and weakness records | A map of every concept and its state | Code |
| Prerequisite graph | A hand-built graph of how concepts depend on each other | Humans |
| Revision scheduling | "Due today" list. Weak concepts return inside future topics. | Code |
| Study timer | Up to 1 hour, pause and resume, a goal | Code |
| Search | Search notes, explanations, concepts and past mistakes | Code and embeddings |
| Interactive visual explanations | Drag a slider and watch a tangent move, rotate a molecule 360 degrees, step through a diagram | Human-built widgets inside approved lessons (see 2.15) |
| Personalised animations | A short step-by-step animation, paced and chosen for this student's level and wrong beliefs | Code chooses, widgets play (see 2.15) |
| Concept map | A tappable map of how concepts connect, with your state on each. Optional 3D view you can rotate 360 degrees | Code (see 2.15) |

Not in v1: see 2.14.

### 2.4 The learner model

For every concept, the model keeps:

- **Mastery estimate** (a number from 0 to 1) and how many pieces of evidence it rests on.
- **State:** Not seen, Shaky, Understood or Solid.
- **Wrong beliefs** the student may hold, each with a status.
- **Last practised** date and a **forgetting estimate**.

| State | Meaning (starting rule, tuned later with real data) |
|---|---|
| **Not seen** | No evidence yet |
| **Shaky** | Some evidence, but mastery is low, or a wrong belief is confirmed and not fixed |
| **Understood** | Mastery at least 0.8 **and** the misconception question (C) was passed |
| **Solid** | Understood, and passed again in a review at least 2 days later |

Rules that never change:

- The estimate is **provisional** until enough evidence exists. The app shows how much evidence there is.
- Labels are never permanent. New evidence can change any state.
- The AI never changes a score and never claims mastery without evidence.
- The student can **challenge** any diagnosis (see 2.6).

**How mastery is estimated:** Bayesian Knowledge Tracing, written in plain Python. It keeps four numbers per concept: starting knowledge, learning rate, slip and guess. It is easy to read and to test. We tune the numbers from real answers.

### 2.5 Questions and scoring

**Diagnostic (start of a chapter).** 3 questions that cover the chapter's key prerequisites. The result is a first guess, marked provisional.

**Topic test.** Each concept has 3 questions, each in a different real-world situation, each testing a different thing:

| Question | Type | What it tests | How it is written |
|---|---|---|---|
| **A. Transfer** | MCQ (4 options) | Can the student use the idea in a **new situation** not seen in the lesson? | A fresh case from a different setting than the lesson example |
| **B. True grasp** | MSQ (5 options) | Does the student know **why** it works and what **changes** when something changes? | Cause and effect: "if X doubles, what happens?", "which must be true?" |
| **C. Misconception** | MSQ (5 options) | Does the student still hold a **common wrong belief**? | Wrong options are the named wrong beliefs for this concept |

**MSQ scoring:** each of the 5 options is one decision. Right = +1, wrong = -1. Score = (right - wrong) / 5, never below 0. **Pass = 0.6 or more**, which means at most one wrong decision. The student is never told how many answers are right.

**Confidence:** before submitting, the student says how sure they are (guessing, fairly sure, certain). A wrong answer with high confidence is stronger evidence of a wrong belief.

**Rules**

- Real situations, not textbook phrases. A, B and C never reuse the same scenario.
- Every wrong option points to a named wrong belief where possible.
- **Answers are graded by code, never by AI.**
- If a question needs a calculation, code works out the number and checks it against the key. Units are checked too.
- The student never receives the answer key before submitting.
- Questions are versioned. A reported question can be pulled and replaced.

**Question settings.** The student chooses when questions appear: after a few lines, after each topic, after a larger section, or off for theory-only study. "Off" is temporary and turns back on after the session. Answers given while it is off do not exist, so mastery does not change. The topic test is still required before the next topic opens.

**Topic test flow.** The test starts when the study window ends or the student marks the topic complete. If the app closes or the phone dies, the test resumes where it stopped.

**Moving on.** The next topic opens when the test is **finished**, not when it is passed. A student who does not pass keeps going. Their weak concepts are carried forward and come back (see 2.7).

### 2.6 Diagnosis: wrong beliefs and root causes

**Wrong beliefs.** Each wrong option in a question is linked to a named wrong belief. A wrong answer creates a **hypothesis**, not a verdict.

| Status | How it gets there |
|---|---|
| **Hypothesis** | One wrong answer linked to the belief |
| **Confirmed** | A confirmation question is also wrong, or two separate pieces of evidence agree |
| **Resolved** | A later question on the same belief is passed |
| **Challenged** | The student disagrees. A person reviews it if they report it. |

The app always shows the **evidence and the confidence**. It never shows "you have misconception X" as a fact.

**Root causes.** If the student fails a concept twice, the system tests that concept's prerequisites with short targeted questions. It walks down the prerequisite graph, at most 3 levels. The deepest failing prerequisite is shown as the **likely root**: "Your errors in Application of Derivatives may come from the Chain Rule."

The student can learn the root now, or carry on and fix it later.

**Number mistakes.** Code checks whether a wrong numeric answer matches a known slip (sign error, unit error, off by a factor). It records the pattern.

### 2.7 Revision

**Forgetting estimate.** For every concept the system estimates the chance the student still remembers it. It uses time since last practice, earlier results, concept difficulty, the student's confidence, and past retrievals. Starting rule (tuned later against real outcomes): each correct review makes the memory last longer, each failure resets it. A concept is **due** when the chance of recall falls below a set level.

**Due today.** The home screen lists what is due. It is computed when the student opens the app, so v1 needs no background jobs.

**Future-topic revision.** When the student opens a new topic, the system checks that topic's prerequisites. For each one that is Shaky or due, it adds a **short refresher** at the point it is needed: a short explanation, a diagram, a worked example or one numerical problem. At most 2 refreshers per session, so the student is not overloaded.

**Why this?** Every refresher and every due item has a plain reason: "Chain Rule was shaky in Differentiation (3 wrong of 4). You need it here."

**Chapter revision.** At any time the student can build a revision set for a chapter. It collects missed questions, low-mastery concepts, saved notes and wrong beliefs that keep coming back.

### 2.8 Select to explain, notes and search

**Select mode.** The student taps a word, a formula, a line or a concept and asks for an explanation. Lessons are stored as **small blocks with ids** (text, formula terms, concept tags), so a tap points to an exact block. No guessing from pixels.

The AI answer is built from the approved content for that concept, adjusted to the student's level. The student can ask for "simpler", "show the steps" or "give an example". The answer is labelled as AI-written.

**Notes.** One tap saves a selected explanation, formula, example or diagram as a note, linked to the lesson it came from. Notes can be edited, and they appear in chapter revision.

**Search.** One search box covers notes, explanations, concepts and past mistakes. It combines keyword search, meaning-based search and filters (subject, chapter, type), then ranks results. Each result shows where it came from.

### 2.9 Study timer

- Sessions of up to 1 hour, with a goal, pause and resume.
- The app records learning signals only: what was opened, answered, selected, how long it took, whether the session was interrupted. These are signals, not proof of attention or ability.
- **The app cannot block other apps or silence notifications.** A web app has no permission for that. The timer is an in-app focus aid, and the app says so.

### 2.10 Who does what: code, rules, AI

| Job | Done by |
|---|---|
| Event capture, scoring, timers, due dates, permissions, saving records | Code |
| Mastery estimate, forgetting estimate | Code (Bayesian Knowledge Tracing and a simple memory rule) |
| Diagnosis from wrong options, root-cause walk | Code and the prerequisite graph |
| Search ranking | Code with an embedding model |
| Explaining a selected word, formula or line | AI, after fetching approved content |
| Short feedback in plain words | AI |
| Drafting concepts, lessons and questions | AI, then checked (see 4.2) |
| Checking numbers, units, equations, answer keys | Code (independent of the AI) |

The AI never grades, never edits a score and never decides mastery. If the AI is slow or fails, the app shows the written explanation from the approved content.

### 2.11 Trust, privacy and honesty

- **Two kinds of content, clearly labelled:** "Reviewed by a person" (approved lessons and questions) and "AI explanation" (answers to select-to-explain).
- **Every explanation is built from approved content first.** The AI does not invent the lesson.
- **Every number is checked by code**, not trusted from the AI.
- **Report a problem** on every lesson, question and explanation. A person reads reports. A reported question is pulled until fixed.
- **Every AI call is logged** with the model name and version.
- **Privacy is built in from day one:** only the data we need, a clear reason for each item, encryption in transit and at rest, one student can only ever read their own records, export and delete buttons, and audit logs.
- **No names, emails or phone numbers are sent to the AI.** Only lesson text, the student's selection or answer, and an anonymous id.
- **The Gemini free tier is not private.** Google may use what is sent to improve its products, and people at Google may read it. Only lesson text, the selection or answer, and an anonymous id are sent (see 4.11).
- India's data-protection rules must be reviewed by a lawyer **before public launch**. This document is not legal advice.

### 2.12 Look and feel

- White background, black text. Calm and simple, like the Codex app. Lots of space.
- Font: Inter. Formulas in KaTeX.
- **One** accent colour (blue), used only for the number being tracked. Never for buttons or status.
- One main button on screen at a time (black).
- Motion is small and only explains something (150 to 250 ms). "Reduce motion" is respected.
- No streaks, points, badges or leaderboards.

**Phone first**

- Designed for one hand. The laptop layout is the same screens, wider.
- One column. Main button at the bottom, in reach of the thumb.
- Tap targets at least 44 px. Nothing needs hover.
- Respect the notch and home bar. Use `100dvh`, never `100vh`.
- Select mode works with a tap. A long-press is never required.
- Installs to the home screen and opens full screen. Android shows an Install button after the student's first completed topic. iPhone shows a short "Share, then Add to Home Screen" hint.
- Offline: the app shell, opened lessons and saved notes can be read with no internet. Tests, grading, AI explanations and search need internet, and the app says so clearly.

### 2.13 Starter content

Revision across topics only works if topics are linked. So v1 ships **linked chapters**, with a hand-built prerequisite graph. Each chapter has 5 to 8 concepts.

| Subject | Chapter chain | Why it shows the idea |
|---|---|---|
| Maths (JEE) | Differentiation, then Application of Derivatives | Chain Rule is used again in rates of change and optimisation |
| Physics (JEE) | Electric Field, then Electric Potential, then Capacitors | Field direction and the field-potential link carry forward |
| Chemistry (JEE) | Chemical Bonding and Molecular Structure, then Coordination Compounds | Hybridisation and shapes return in coordination geometry |
| Biology (NEET) | Molecular Basis of Inheritance, then Biotechnology: Principles and Processes | DNA, replication and transcription return in recombinant DNA |

**Build order, easiest first:** Maths, Physics, Biology, Chemistry.

**Content rules**

- Written for this product from sources we are allowed to use. Do not copy coaching material, textbooks or question banks.
- A source list for every concept.
- Every concept is read and approved by a person before students see it.
- Chapters can be swapped. The chain idea is what matters.

### 2.14 Not in v1 (next phase)

- Pencil mode (draw on a region of the screen to ask about it), and other gestures. Start with reliable tap selection.
- Weekly study schedule and reminders.
- Learned forgetting prediction and automatic wrong-belief classification (v1 uses clear rules).
- Recommendations from patterns among similar learners.
- Advanced graph reasoning.
- Teacher and parent dashboards, with consent.
- Tamper-evident assessment history (hash chain).
- AI-generated animations or widgets (v1 uses only human-built widgets, see 2.15).

### 2.15 Interactive visuals and animations (in v1)

Added 26 November 2026. The product owner moved interactive visual explanations and personalised animations into v1.

**What the student gets**

- **Interactive widgets inside lessons.** A lesson block of kind `interactive` shows a small widget the student can drag, tap, step through or rotate. Examples for the starter chains:

  | Chain | Widgets |
  |---|---|
  | Maths: Differentiation, Application of Derivatives | Secant becoming tangent as a slider shrinks h; the derivative curve drawn live under the function; chain-rule composition viewer; box or can optimisation with a slider |
  | Physics: Electric Field, Potential, Capacitors | Field lines and equipotentials around movable charges; capacitor charging with plate area and gap sliders |
  | Chemistry: Bonding, Coordination Compounds | Rotatable 3D molecule and coordination geometry (rotate 360 degrees, tap an atom, see hybridisation) |
  | Biology: Inheritance, Biotechnology | Step-through animation of replication, transcription, and cutting and joining DNA |

- **Personalised animations.** The same widget plays differently for different students. Code (never the AI) picks the variant, the starting example and the pace from the learner model: a student with a confirmed wrong belief starts from the case that exposes it, a Shaky concept gets smaller steps and "show the steps" on by default, a Solid concept gets the short version. The student can always change speed, step or restart.
- **Concept map.** A tappable map of a chapter's concepts and their prerequisites, with each concept's state (Not seen, Shaky, Understood, Solid) and a "carried forward" mark. Tap a node for its overview and "Why this?". Default is a 2D pan and zoom map. An optional 3D view can be rotated 360 degrees by drag. The 3D view is loaded only when asked for.

**Rules**

- **Widgets are code written and reviewed by people, not by the AI.** The AI never writes or runs code, and no text from content or from the AI is ever run as code. A lesson refers to a widget by id with parameters, and the parameters are checked against a schema with fixed ranges before use. The AI may only write the caption text, as in select to explain.
- **Every number a widget shows is computed by code** (sympy or the widget's own maths), never taken from the AI.
- **Approved like any other content.** An `interactive` block has a status, sources and a human approver, and a version. Students only see approved blocks.
- **Every widget has a static fallback:** a still image or a step list with a caption. It is used when "Reduce motion" is on, when the widget fails to load, offline before it was opened, and for screen readers.
- **Accessible:** every control works with a keyboard and a tap (no hover, no long-press), has a text label, and the widget has a plain-text description of what it shows. The 3D view has a list equivalent.
- **Fast:** widgets are loaded on demand, not in the first screen bundle. Budget: first screen still usable in under 3 seconds on throttled 4G, each widget under about 60 KB compressed, and smooth on a mid-range Android. Opened lessons keep their widgets for offline use.
- **Look and feel:** same rules as 2.12. White and black. The single blue accent is used only for the number being tracked in the widget. State on the concept map is shown with fill pattern and a text label, not by colour alone. Motion explains something and respects "Reduce motion".
- **Signals only:** the app records `widget_interacted` events (widget id, what was changed, how many times) as learning signals. They are not proof of understanding and never change a score or a state.

**Build order:** concept map (2D), then the Maths tangent explorer and chain-rule viewer, then the Physics field viewer, the Chemistry 3D molecule viewer and the Biology step animations. Each widget ships with tests: its maths, its schema, a keyboard test, a reduced-motion test and a performance check.

---

## 3. User stories

**US-1. Join with consent**

As a student, I sign up, understand what data is kept and why, and choose my subjects.
- I see a short, plain consent screen before anything is saved.
- The consent screen tells me AI answers are made by Google Gemini, and that what I send to the AI may be used by Google.
- I can change my subjects later.

**US-2. Start a chapter with 3 questions**

As a student, I answer 3 diagnostic questions so the app can guess what I already know.
- The result is shown as a first guess, not a final grade.
- I can skip, and the app says what it will not know.

**US-3. See the topic overview**

As a student, I read what a topic covers, why it matters, what I need first, and what it leads to.
- Prerequisites show my state for each one (Not seen, Shaky, Understood, Solid).

**US-4. Learn step by step**

As a student, I study from basics to advanced in small blocks.
- Depth, examples and practice match my level.
- I can ask for a simpler version, or the full derivation.

**US-5. Tap to explain**

As a student, I tap a word, formula or line and get an explanation in the context of my lesson.
- I can ask for "simpler", "show the steps" or "give an example".
- The answer is labelled as AI-written and shows what lesson content it used.

**US-6. Save notes**

As a student, I save an explanation, formula, example or diagram with one tap.
- A note links back to the lesson spot it came from.
- I can edit it. It appears in my chapter revision.

**US-7. Choose when I get questions**

As a student, I decide whether questions come after a few lines, each topic, a section, or not at all for now.
- "Off" turns back on after the session.
- The topic test is still needed before the next topic opens.

**US-8. Focus session**

As a student, I run a timer of up to 1 hour with a goal, and pause or resume.
- The app tells me it cannot block other apps.
- At the end it offers the topic test.

**US-9. Take the topic test**

As a student, I take a test with 3 questions per concept (transfer, true grasp, misconception).
- I say how sure I am before each answer.
- If my phone closes mid-test, I resume where I stopped.
- The next topic opens when I finish, even if I did not pass.

**US-10. See my diagnosis**

As a student, I see my weak concepts, the wrong beliefs I may hold, and the evidence behind each.
- Each item shows confidence and how many pieces of evidence it rests on.
- I can say "I disagree", and my answer is recorded.

**US-11. Find the root cause**

As a student, when I keep failing a concept, the app checks its prerequisites and tells me the likely root.
- I see the chain of concepts it checked.
- I choose to fix the root now or carry on.

**US-12. Move forward with weak spots**

As a student, I am never stuck on one chapter.
- Weak concepts are carried forward, not hidden.
- My map shows what is carried.

**US-13. Get a refresher when it matters**

As a student, when a new topic needs a concept I am weak on, I get a short refresher inside the lesson.
- A refresher is a short explanation, diagram, example or one problem.
- No more than 2 per session.

**US-14. Know why**

As a student, I can open "Why this?" on any refresher or due item.
- It states the evidence in plain words.

**US-15. Review a chapter**

As a student, I build a revision set for a chapter from my missed questions, weak concepts, notes and repeated wrong beliefs.

**US-16. Search everything I have done**

As a student, I search my notes, explanations, concepts and past mistakes.
- Each result shows where it came from.

**US-17. Use it on my phone**

As a student, I use every part of the app with one hand, and install it to my home screen.
- Opened lessons and saved notes can be read offline.
- If I am offline and need the AI or grading, I see a clear message, not a blank screen.
- Keyboard and screen reader users can do everything too.

**US-18. Own my data**

As a student, I can export or delete everything.
- Deleting removes my records from the database and from search.

**US-19. Report a problem**

As a student, I can report a wrong explanation, question or answer key.
- A reported question is pulled until a person checks it.

---

## 4. Tech stack and architecture

### 4.1 Architecture at a glance

```
┌──────────────────────────────────────────────────────────────────────┐
│ STUDENT'S PHONE  (installed PWA: Next.js + React)                    │
│                                                                      │
│ Screens: onboarding, diagnostic, lesson, notes, topic test,          │
│          dashboard (due today, weak concepts), search                │
│ Select mode: tap a word, formula or line to get an explanation       │
│ Study timer and in-app focus controls                                │
│ Service worker: app shell and saved notes work offline               │
└──────────────────────────────────────────────────────────────────────┘
                                    │
                        HTTPS, signed-in requests
                                    │
                                    ▼
┌──────────────────────────────────────────────────────────────────────┐
│ API  (FastAPI + Pydantic on Render, one service, many modules)       │
│                                                                      │
│ Identity and consent        Content and topic                        │
│ Assessment                  Learner model (mastery, evidence)        │
│ Revision scheduling         Misconception analysis                   │
│ Recommendation and search   AI explanation orchestration             │
│ Learning event and audit                                             │
│                                                                      │
│ Code does: scoring, timers, scheduling, validation, permissions      │
└──────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌────────────────────────────────┐  ┌──────────────────────────────────┐
│ POSTGRES  (Supabase)           │  │ AI LAYER  (Gemini, free tier)    │
│                                │  │                                  │
│ students, consent              │  │ LLM client (provider independent)│
│ concepts, prerequisites        │  │   3.8 Flash: explain, drafts     │
│ lessons, questions (versioned) │  │   3.5 Flash-Lite: small jobs     │
│ answer keys (server only)      │  │   4 Hydrogen: content blind check│
│ learning events (append only)  │  │ gemini-embedding-2: search       │
│ attempts, mastery states       │  │ Every call logged with model     │
│ misconceptions, revision plans │  │ and version. No names or emails  │
│ notes (with search vectors)    │  │ are ever sent.                   │
│ study sessions, reports        │  └──────────────────────────────────┘
└────────────────────────────────┘                                      
```

- The **phone app** shows screens and sends small events. It never receives an answer key.
- The **API** is one FastAPI service built from clear modules. All scoring and rules are plain code.
- **Postgres** stores everything, including search vectors. Students can only read their own rows.
- The **AI layer** is used for explanations, short feedback and (before launch, by the team) drafting content. It sits behind one provider-independent interface.
- There is **no job queue in v1**. Due dates are worked out when the student opens the app.

### 4.2 How a chapter gets built (done by the team)

```
 Team, before students use a chapter
          |
          v
 1. PICK A CHAPTER                  <-- Chapter and its concepts, with prerequisite links
          |
          v
 2. COLLECT SOURCES                 <-- Only sources we are allowed to use. Source list per concept
          |
          v
 3. AI DRAFTS                       <-- Overview, lesson blocks, questions A, B, C, wrong-belief links
          |
          v
 4. CODE CHECKS                     <-- Format, numbers, units and equations (sympy, pint)
          |
          v
 5. BLIND CHECK (second AI)         <-- Solves every question without the answer key
          |
          v
 6. HUMAN REVIEW                    <-- A person approves every concept before it goes live
          |
          v
 7. PUBLISH A VERSION               <-- Versioned. Students only ever see approved content

 Step 5 detail:
   AI agrees with the key   -> keep
   AI disagrees             -> rewrite once, check again
   Still disagrees          -> drop the question
```

Students never see a draft. They only see content a person approved. A student's tap on a word fetches approved content first. The AI only explains.

### 4.3 How one student action is handled

```
 STUDENT ACTION                   <-- tap, answer, select text, finish a session
          |
          v
 EVENT CAPTURE                    <-- app sends a small event to the API
          |
          v
 VALIDATION                       <-- Pydantic checks it. Wrong shape means rejected
          |
          v
 SAVE EVENT                       <-- added to the append-only event table
          |
          v
 LEARNER MODEL UPDATE             <-- code updates mastery, evidence, forgetting
          |
          v
 DIAGNOSIS                        <-- wrong option -> belief hypothesis, root check
          |
          v
 REVISION / RECOMMENDATION        <-- what is due, what to show next, and why
          |
          v
 CONTENT DELIVERY                 <-- approved content first, AI only to explain
          |
          v
 OUTCOME MEASUREMENT              <-- did the next answer improve? feeds the next update
```

### 4.4 Tech stack

| Area | Choice | Why |
|---|---|---|
| App | **Next.js** (App Router) and **TypeScript**, **Tailwind CSS**, **Inter** | Mobile-first, fast, one language for the UI |
| Server state | **TanStack Query** | Simple caching and retries |
| Formulas | **KaTeX** | Fast, good looking |
| Interactive visuals | Hand-built React widgets drawn with **SVG and Canvas**, animation with the Web Animations API and CSS. **d3-force** for the 2D concept map. **three.js** (loaded on demand only) for the 3D molecule viewer and the optional 3D concept map. | Small, fast, no AI-written code. See 2.15 |
| PWA | Web app manifest and a service worker with **Serwist** (or a hand-written one from the Next.js PWA guide), **IndexedDB** for saved notes | Home-screen install, offline reading. Needs HTTPS. |
| API | **Python 3.12**, **FastAPI**, **Pydantic v2** | As in the source PRD. Typed, fast, easy to test. |
| Database access | **SQLAlchemy 2** and **Alembic** (migrations) | Clear schema history |
| Database | **Postgres on Supabase**, with **pgvector** and Postgres full-text search | One database for records, keyword search and meaning search |
| Sign-in | **Supabase Auth** (the API checks its token) | No hand-built auth for a product with student records |
| Learner model | Plain Python: **Bayesian Knowledge Tracing** and a simple forgetting rule | Readable, testable. scikit-learn comes in the next phase. |
| Checks | **sympy** (equations and numbers), **pint** (units) | Check answers without trusting the AI |
| AI | **Gemini API, free tier** (key from Google AI Studio, no billing account), through a small `LLMClient` interface and the `google-genai` Python SDK. `gemini-3.8-flash` for explanations, feedback and content drafts. `gemini-3.5-flash-lite` for small jobs. `gemini-4-hydrogen` for the blind check of content. Structured JSON output. All four are "Free of charge" on Google's pricing page (checked 25 Nov 2026). | Free to build with. A different model checks the builder's work. See 4.11 for limits and the under-18 blocker. |
| Embeddings | **`gemini-embedding-2`**, free tier, behind the same interface | Same provider, same key. Meaning-based search needs it. |
| Hosting | **Render**: web service for Next.js, web service for FastAPI. Paid, so they never sleep. | Simple. Free instances sleep for about a minute. |
| Tests | **pytest** and **Hypothesis** (API), **Vitest** and **Playwright** with phone screen sizes (app) | Property tests for scoring and model |
| Monitoring | Render logs, an error tracker with personal data removed, **daily database backups** (paid plan) | Needed for a product with student records |
| Dev tool | **Kiro** (specs first, steering files, hooks) | Every feature gets a spec before code |

### 4.5 Modules (one per core service)

| Module | Owns |
|---|---|
| `identity_consent` | Sign-in check, consent records, export and delete |
| `content_topic` | Chapters, concepts, prerequisite graph, lesson blocks, approved versions |
| `assessment` | Diagnostic and topic tests, grading, answer keys (server only) |
| `learner_model` | Mastery estimate, evidence, state of every concept |
| `revision` | Forgetting estimate, due list, future-topic refreshers, chapter revision sets |
| `misconception` | Wrong-belief links, hypothesis status, root-cause walk |
| `search` | Keyword and meaning search, ranking, source context |
| `explain` | Select-to-explain: fetch approved content, call the AI, label the answer |
| `events_audit` | Append-only learning events, AI call log, audit log |

### 4.6 Folder layout

```
apps/web/        Next.js PWA (screens, select mode, service worker)
apps/api/        FastAPI app, one folder per module in 4.5
  core/          pure logic, no I/O: scoring, BKT, forgetting, rules, schemas
content/         approved chapter files (lessons, questions, graph) and sources
content_build/   the team's chapter-building pipeline (steps 1 to 7 in 4.2)
tests/           unit, property, content and phone tests
```

**Rule:** `core` must not import from the web, database or AI code. This keeps the logic easy to test.

### 4.7 Main database tables

| Table | What it holds |
|---|---|
| `students` | Account link, consent record, age band, preferences, chosen subjects |
| `concepts` | Subject, chapter, name, difficulty, trusted references |
| `concept_edges` | Prerequisite links between concepts |
| `lesson_blocks` | Approved lesson content split into blocks with ids, with version |
| `questions` | Question text, options, wrong-belief links, purpose (A, B or C), version, status (live or pulled) |
| `answer_keys` | Keys, stored apart from questions, never sent to the app |
| `learning_events` | Append-only: event type, time, concept, session, small details |
| `attempts` | Question, response, correct or not, response time, confidence, hints |
| `mastery_states` | Concept, mastery estimate, evidence count, state, last practised |
| `misconceptions` | Belief, hypothesis, evidence, confidence, status |
| `revision_plans` | Concept, next review window, priority, reason |
| `saved_notes` | Selected content, link to source block, text, search vector and embedding |
| `study_sessions` | Duration, goal, completed or interrupted |
| `ai_calls` | Model name and version, purpose, cost (no personal data) |
| `reports` | "Report a problem" messages and their outcome |

An `integrity_hash` column on `learning_events` is added in the next phase (tamper-evident history).

### 4.8 Design rules

- **One pure core.** Scoring, mastery, forgetting and the rules are pure functions, with no side effects.
- **Events are append-only.** The model can always be rebuilt from the events.
- **Approved content first.** The AI explains. It never replaces the lesson.
- **The AI never writes a score or a state.** Only code does.
- **Every query is scoped to the signed-in student in code.** Database row-level security is a second lock, not the only one.
- **Answer keys stay on the server.**
- **Provider-independent AI.** One `LLMClient` interface, so models can be swapped.
- **Cache repeated explanations** by concept, selected block and level.
- **Widgets are human-built code.** The AI never writes or runs a widget. Lessons name a widget and give schema-checked parameters (2.15).

### 4.9 Safety, privacy and limits

- Encryption in transit (HTTPS) and at rest. Roles for staff. Staff access is logged.
- API keys stay on the server and never go in the repo. Provide `.env.example`.
- Per-student limits on AI explanations per day, and requests per minute.
- A daily AI spending cap. When it is reached, select-to-explain shows the written explanation from approved content. Everything else keeps working.
- Retention rule: delete accounts and records after a set period of inactivity (period decided with the lawyer). Delete on request.
- The service worker never caches answer keys, graded responses or sign-in tokens.
- No ads and no third-party analytics. The error tracker gets no personal data.

### 4.10 Checks before every release

- **Loop test.** An automated simulated student takes a diagnostic, fails the Chain Rule, moves on, then opens Application of Derivatives. The test must show: the weakness was saved, it was carried forward, a refresher was added, and "Why this?" gave the right reason.
- **Content check.** Every concept has a source list and a person's approval. Every question passed the blind check. Every number and unit was checked by code.
- **Human spot check.** A person reads 20 questions and keys from each of 3 chapters. Write down the error rate and publish it.
- **Property tests.** Mastery stays between 0 and 1. MSQ score stays between 0 and 1. A concept is never "Understood" unless the rule in 2.4 is met. The AI path cannot write to scores. A student can never read another student's rows.
- **Phone test.** On a real iPhone (Safari and installed) and a real mid-range Android (Chrome and installed): no sideways scroll at 360 px width, tap targets at least 44 px, first screen usable in under 3 seconds on throttled 4G, an opened lesson still opens in airplane mode, install works.
- **Cost check.** Measure the AI cost per active student per week. Do not ship if it breaks the price we plan to charge.

### 4.11 Gemini: what is free and the limits

*Checked on 25 November 2026 against Google's official pricing, rate-limit, models and terms pages (they now live on aistudio.google.com/docs). Google changes these often. Check again before each release.*

**No billing needed.** The Free tier only needs an active Google Cloud project and an API key from Google AI Studio. Billing is needed only to move to a paid tier. Some projects may be asked for verification.

**Models we use, all free of charge with no billing**

| Job | Model id | Status |
|---|---|---|
| Explanations, feedback, content drafts | `gemini-3.8-flash` | Stable |
| Small jobs, classifying | `gemini-3.5-flash-lite` | Stable |
| Blind check of content (team only) | `gemini-4-hydrogen` | Free. Google's model page shows no stability label. If it changes, fall back to `gemini-3.6-flash`. |
| Search embeddings | `gemini-embedding-2` | Free in standard mode. Batch mode is paid. |

**Do not use**

- Pro and the bigger Gemini 4 models (`gemini-3.1-pro-preview`, `gemini-4-carbon`, `gemini-4-argon`, `gemini-4-neon`). They are **paid only** and need billing.
- `gemini-2.5-flash` and `gemini-2.5-pro`. They are deprecated, and from 1 December 2026 Google re-routes them to other models.
- Preview models in the product path. They can be removed with 2 weeks' notice and have tighter limits.

**Rate limits on the free tier**

- Limits are per **project**, not per key. The daily count resets at midnight Pacific time. Going over returns HTTP 429.
- Google's docs page no longer lists per-model free numbers. The real numbers are on the rate-limit page in AI Studio for our project. Write them down here when the project is made.
- Third-party reports from October and November 2026 say free Flash is very small: about **5 requests a minute and 20 a day** (not verified by us). Enough to build and test. **Not enough for real students.**
- So: cache every explanation by concept, block and level (4.8). Run the content pipeline (4.2) slowly, with retries on 429. When the limit is hit, select-to-explain shows the written explanation from approved content (2.10).

**Data on the free tier**

- Google's terms say it uses what is sent to the free tier to improve its products, and people may read it.
- Rule for the prototype: send only lesson text, the user's selection or answer, and an anonymous id. Never names, emails or phone numbers. The consent screen tells users this goes to Google Gemini (US-1).
- The free tier cannot be used at all for users in the EU, Switzerland or the UK. We serve India, so this does not apply now.

**Sources:** [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing), [Rate limits](https://ai.google.dev/gemini-api/docs/rate-limits), [Models](https://ai.google.dev/gemini-api/docs/models), [Gemini API terms](https://ai.google.dev/gemini-api/terms). Third-party free-limit reports: [imisofts](https://imisofts.com/blog/gemini-api-free-tier-limits/), [aifreeapi](https://www.aifreeapi.com/en/posts/gemini-api-rate-limits-per-tier).
