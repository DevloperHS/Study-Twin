"""Wrong-belief status transitions (PRD 2.6). A wrong answer is a hypothesis, not a verdict."""

from collections.abc import Iterable

from core.schemas import BeliefRecord, BeliefStatus


def record_wrong(
    record: BeliefRecord | None,
    belief_id: str,
    question_id: str,
    is_confirmation: bool = False,
) -> BeliefRecord:
    """A wrong answer linked to a belief. Returns the updated record."""
    if record is None or record.status == BeliefStatus.RESOLVED:
        record = BeliefRecord(belief_id=belief_id, status=BeliefStatus.HYPOTHESIS)

    ids = record.evidence_question_ids | {question_id}
    if record.status == BeliefStatus.CHALLENGED:
        status = BeliefStatus.CHALLENGED  # a person reviews it, evidence is still kept
    elif record.status == BeliefStatus.CONFIRMED or is_confirmation or len(ids) >= 2:
        status = BeliefStatus.CONFIRMED
    else:
        status = BeliefStatus.HYPOTHESIS
    return record.model_copy(update={"status": status, "evidence_question_ids": ids})


def record_pass(record: BeliefRecord) -> BeliefRecord:
    """A later question on the same belief was passed."""
    if record.status in (BeliefStatus.HYPOTHESIS, BeliefStatus.CONFIRMED):
        return record.model_copy(update={"status": BeliefStatus.RESOLVED})
    return record


def challenge(record: BeliefRecord) -> BeliefRecord:
    """The student disagrees with the diagnosis."""
    return record.model_copy(update={"status": BeliefStatus.CHALLENGED})


def blocks_understanding(records: Iterable[BeliefRecord]) -> bool:
    """Only a confirmed, unresolved belief keeps a concept Shaky (PRD 2.4)."""
    return any(r.status == BeliefStatus.CONFIRMED for r in records)
