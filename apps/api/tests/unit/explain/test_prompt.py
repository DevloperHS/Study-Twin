import uuid

from explain.prompt import MAX_SOURCE_CHARS, SourceBlock, build_prompt


def block(text, kind="text"):
    return SourceBlock(id=uuid.uuid4(), kind=kind, body=text)


def test_selected_block_comes_first_and_is_a_source():
    sel = block("Selected block text.")
    others = [block("Other one."), block("Other two.")]
    p = build_prompt("Chain rule", sel, others, selected_text="Selected", mode="explain", level="standard")
    assert p.source_block_ids[0] == sel.id
    assert p.source_block_ids[1:] == [b.id for b in others]
    assert p.prompt.index("Selected block text.") < p.prompt.index("Other one.")
    assert "Chain rule" in p.prompt


def test_system_text_says_explain_only_from_the_lesson_and_admit_gaps():
    p = build_prompt("C", block("x"), [], selected_text="x", mode="explain", level="basic")
    low = p.system.lower()
    assert "only" in low and "lesson" in low
    assert "does not cover" in low


def test_mode_and_level_change_the_instruction():
    texts = {
        (m, lv): build_prompt("C", block("x"), [], selected_text="x", mode=m, level=lv).prompt
        for m in ("explain", "simpler", "steps", "example")
        for lv in ("basic", "advanced")
    }
    assert len(set(texts.values())) == 8


def test_selected_text_is_in_the_prompt():
    p = build_prompt("C", block("The derivative of x"), [], selected_text="derivative", mode="explain", level="standard")
    assert "derivative" in p.prompt.split("SELECTED")[1]


def test_source_is_capped_and_selected_block_always_kept():
    sel = block("keep me")
    others = [block("y" * 3000) for _ in range(10)]
    p = build_prompt("C", sel, others, selected_text="keep", mode="explain", level="standard")
    assert sel.id in p.source_block_ids
    assert len(p.prompt) < MAX_SOURCE_CHARS + 3000
    assert len(p.source_block_ids) < 11


def test_context_block_with_an_email_is_left_out():
    sel = block("Plain lesson.")
    bad = block("Write to teacher@example.com for more.")
    good = block("More lesson.")
    p = build_prompt("C", sel, [bad, good], selected_text="Plain", mode="explain", level="standard")
    assert bad.id not in p.source_block_ids
    assert "teacher@example.com" not in p.prompt
    assert good.id in p.source_block_ids
