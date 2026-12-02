"""The session short note: one typed digest of a study session, built by plain code (no AI) from that
session's events and notes. Only the owner can read it: every read is scoped to the student and the
database row-level security is the second lock. Nothing here reads an answer key."""

from __future__ import annotations

import uuid
from collections import Counter

from sqlalchemy import Engine, select

from common.errors import ApiError
from db.models import Concept, LearningEvent, MasteryState, RevisionPlan, SavedNote, StudySession
from db.scope import scoped
from db.session import student_session
from events_audit import record_event
from events_audit.events import ShortNoteGenerated
from search.schemas import (
    DoubtItem, DueNext, ExplainedItem, ShortNote, StruggledQuestion, StudiedConcept, WeakConcept,
)

EXPLAINED_KINDS = ("explanation", "formula", "example", "diagram")
DUE_LIMIT = 5


def short_note(engine: Engine, student_id: uuid.UUID, session_id: uuid.UUID, *, fmt: str = "json") -> ShortNote:
    with student_session(engine, student_id) as session:
        row = session.scalar(scoped(select(StudySession).where(StudySession.id == session_id),
                                    StudySession, student_id))
        if row is None:  # another student's session looks exactly like one that does not exist
            raise ApiError(404, "not_found", "That session was not found.")

        opened = Counter(session.scalars(
            scoped(select(LearningEvent.concept_id), LearningEvent, student_id)
            .where(LearningEvent.session_id == session_id, LearningEvent.type == "lesson_block_opened",
                   LearningEvent.concept_id.is_not(None))))
        notes = session.execute(
            scoped(select(SavedNote.id, SavedNote.kind, SavedNote.selected_text, SavedNote.note_text,
                          SavedNote.status, SavedNote.ai_generated, SavedNote.question_id, SavedNote.concept_id,
                          SavedNote.created_at), SavedNote, student_id)
            .where(SavedNote.session_id == session_id).order_by(SavedNote.created_at, SavedNote.id)).all()

        concept_ids = set(opened) | {n.concept_id for n in notes if n.concept_id}
        titles = dict(session.execute(select(Concept.id, Concept.name).where(Concept.id.in_(concept_ids))).all()) \
            if concept_ids else {}  # row-level security leaves out concepts that are not approved

        weak = session.execute(
            scoped(select(MasteryState.concept_id, MasteryState.state), MasteryState, student_id)
            .where(MasteryState.concept_id.in_(concept_ids), MasteryState.state == "shaky")).all() \
            if concept_ids else []
        due = session.execute(
            scoped(select(RevisionPlan.id, RevisionPlan.concept_id, RevisionPlan.reason), RevisionPlan, student_id)
            .where(RevisionPlan.status == "pending")
            .order_by(RevisionPlan.due_from, RevisionPlan.priority.desc()).limit(DUE_LIMIT)).all()
        due_titles = dict(session.execute(
            select(Concept.id, Concept.name).where(Concept.id.in_({d.concept_id for d in due}))).all()) if due else {}

        def title(concept_id): return titles.get(concept_id) if concept_id else None

        def text_of(n) -> str: return (n.selected_text + ("\n" + n.note_text if n.note_text else "")).strip()

        digest = ShortNote(
            session_id=session_id,
            minutes=round(row.active_seconds / 60),
            studied=[StudiedConcept(concept_id=c, title=titles[c], blocks_opened=k)
                     for c, k in sorted(opened.items(), key=lambda kv: (-kv[1], str(kv[0]))) if c in titles],
            explained=[ExplainedItem(note_id=n.id, text=text_of(n), kind=n.kind, ai_generated=n.ai_generated,
                                     saved=True, concept_title=title(n.concept_id))
                       for n in notes if n.kind in EXPLAINED_KINDS],
            doubts=[DoubtItem(note_id=n.id, text=text_of(n), status=n.status, concept_title=title(n.concept_id))
                    for n in notes if n.kind == "doubt"],
            struggled_questions=[StruggledQuestion(note_id=n.id, question_id=n.question_id, concept_id=n.concept_id,
                                                   text=text_of(n), status=n.status, concept_title=title(n.concept_id))
                                 for n in notes if n.kind == "question"],
            weak_concepts=[WeakConcept(concept_id=c, title=titles[c], state=s) for c, s in weak if c in titles],
            due_next=[DueNext(item_id=d.id, concept_id=d.concept_id, title=due_titles.get(d.concept_id, ""),
                              why=d.reason) for d in due if d.concept_id in due_titles],
        )
        record_event(session, student_id, ShortNoteGenerated(  # counts only: never any of the text
            type="short_note_generated", session_id=session_id,
            details={"minutes": digest.minutes, "studied": len(digest.studied), "explained": len(digest.explained),
                     "doubts": len(digest.doubts), "struggled": len(digest.struggled_questions), "format": fmt}))
    return digest


def to_markdown(n: ShortNote) -> str:
    """The same digest as Markdown, for the Export button."""
    out = ["# Your short note", "", f"Study time: {n.minutes} min", ""]

    def section(heading: str, lines: list[str], empty: str) -> None:
        out.extend([f"## {heading}", ""])
        out.extend(lines or [f"_{empty}_"])
        out.append("")

    def quote(text: str) -> str:
        return "  " + text.replace("\n", "\n  ")

    section("What you studied", [f"- {s.title} ({s.blocks_opened} block{'s' if s.blocks_opened != 1 else ''} opened)"
                                 for s in n.studied], "Nothing opened in this session.")
    section("Explanations you saved",
            [f"- {'AI explanation' if e.ai_generated else e.kind.capitalize()}"
             f"{' - ' + e.concept_title if e.concept_title else ''}\n{quote(e.text)}" for e in n.explained],
            "No explanation saved.")
    section("Open doubts", [f"- [{'x' if d.status == 'resolved' else ' '}] "
                            f"{d.concept_title + ': ' if d.concept_title else ''}{d.text.splitlines()[0] if d.text else ''}"
                            + ("\n" + quote("\n".join(d.text.splitlines()[1:])) if len(d.text.splitlines()) > 1 else "")
                            for d in n.doubts], "No doubts marked.")
    section("Questions you struggled with",
            [f"- [{'x' if q.status == 'resolved' else ' '}] {q.concept_title + ': ' if q.concept_title else ''}"
             f"{q.text.splitlines()[0] if q.text else ''}" for q in n.struggled_questions], "None.")
    section("Weak concepts", [f"- {w.title} ({w.state})" for w in n.weak_concepts], "None right now.")
    section("Due for revision next", [f"- {d.title}: {d.why}" for d in n.due_next], "Nothing due.")
    return "\n".join(out).rstrip() + "\n"
