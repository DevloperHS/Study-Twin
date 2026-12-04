# Product: Study Twin

A study app for JEE and NEET aspirants. Tagline: **learn forward, fix backward.**

It keeps a persistent model of the student (one record per concept) and uses it to find the root cause of mistakes
and to bring weak concepts back at the right time.

## Rules that never change

- Grading, scoring, mastery, forgetting, due dates, the root-cause walk and permissions are **plain tested code**.
- The AI (Gemini) only explains approved lesson text and drafts content. It never grades, never changes a score and
  never decides mastery. If it is slow or out of quota, the app shows the written lesson explanation.
- Nothing reaches a student without a person approving it.
- Signals about behaviour are notes, never verdicts. They never change a score or a concept state.
- No names, emails or phone numbers go to the AI. No typed or selected text is stored as a behaviour signal.
- Answer keys live in their own table and are never in a response before an answer is submitted.

## Source of truth

`docs/PRD-v7.md` is the product spec. Each component has a spec in `.kiro/specs/` (same files as `docs/specs/`).
If a spec and the PRD disagree, the PRD wins.
