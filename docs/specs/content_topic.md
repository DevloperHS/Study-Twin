# Spec: content_topic component

Source: `docs/PRD-v7.md` (2.3, 2.5, 2.8, 2.13, 4.2, 4.5, 4.7, 4.8, US-3, US-4, US-19) and `docs/specs/00-overview.md`.
Code: `apps/api/content_topic/`. Content files: `content/<subject>/<chapter>/`.

## 1. Objective

Own the shape of lesson content, check it, load it into Postgres, and serve approved content to students.

Success means:

- A chapter is a small set of JSON files with a version number. A command checks them and says what is wrong.
- Only content that a named person approved reaches a student. Drafts and pulled items are invisible.
- No read route ever returns an answer, a correct flag or a wrong-belief link.
- Importing the same files twice changes nothing. Changing an approved item creates a new version, the old one stays.
- The importer never approves anything. Only a human edits `status` to `approved` and fills `approved_by`.

Users: students (read API), the team (validator, importer, review queue, pull), other components (graph helpers).

## 2. Commands

```
cd apps/api
uv run python -m content_topic.validate content/            # check every chapter, exit 1 on any problem
uv run python -m content_topic.export_schema                # rewrite content/schema/*.schema.json
uv run python -m content_topic.importer content/            # validate, then load with the OWNER engine
uv run python -m content_topic.review_queue                 # write docs/REVIEW-QUEUE.md
uv run pytest tests -q -k content_topic
```

A relative path that does not exist from the current folder is tried again from the repository root.
The importer reads `DATABASE_URL` (or `ALEMBIC_DATABASE_URL`) as the owner role.

## 3. Content file format (format_version 1)

```
content/
  schema/                       generated JSON Schemas (chapter, lessons, questions, answer_keys)
  schema/widgets/               one hand-written <widget-id>.params.schema.json per widget (see visuals.md)
  <subject>/<chapter>/
    chapter.json                chapter overview, concepts, sources, prerequisite edges
    lessons.json                lesson blocks, in teaching order (basics to advanced)
    questions.json              questions A, B, C per concept: what the student sees
    answer_keys.json            correct options, wrong beliefs, explanations: never sent to a student
```

Every item has `status`: `draft | checks_passed | approved | pulled`. An item with `approved` must have
`approved_by` (a person's name). `approved_at` is optional. Ids are lowercase `a-z 0-9 . _ -`, unique within their kind (chapter, concept, block, question,
belief) across the whole content tree. Chapter, block and question carry `version` (default 1).

**chapter.json**

```json
{
  "format_version": 1, "id": "differentiation", "subject": "maths", "title": "Differentiation",
  "version": 1, "status": "draft", "approved_by": null,
  "overview": {"covers": "...", "why_it_matters": "...", "leads_to": "..."},
  "concepts": [
    {"id": "maths.diff.chain-rule", "name": "Chain rule", "difficulty": 3,
     "sources": [{"title": "NCERT Maths XII, ch 5", "url": null, "note": "own words"}],
     "prerequisites": ["maths.diff.derivative-definition"],
     "status": "draft", "approved_by": null}
  ]
}
```

The first concept in the list anchors the chapter overview in the database (see 5). Prerequisites may name concepts
of other chapters (Differentiation then Application of Derivatives).

**lessons.json**: `{"format_version":1, "chapter":"differentiation", "blocks":[...]}`. A block:
`id`, `concept`, `version` (default 1), `kind` (`text | formula | diagram`), `body` (text with inline `$latex$` for
text blocks; the LaTeX itself for formula blocks; the caption for diagram blocks), `formula_terms` (LaTeX strings),
`concept_tags` (concept ids), `diagram_ref` (required for diagram blocks), `status`, `approved_by`. List order is
teaching order within a concept.

`kind: "interactive"` (PRD 2.15, full contract in `docs/specs/visuals.md`) has no `body`. It carries `widget` (id
such as `maths.tangent-explorer`), `params` (object, checked against the widget's schema file), `caption`,
`description` (plain text for screen readers), `fallback` (`{"steps":[text, ...], "image_ref": "relative/path"}`,
mandatory, at least one step) and optionally `belief_starts` (`{belief id: param overrides}`: the start case that
exposes that wrong belief). The other kinds must not carry these fields. The importer copies `status` from the file
like for any block and never approves.

**questions.json**: each question: `id`, `concept`, `purpose` (`A | B | C`), `version`, `scenario` (the real-world
situation), `prompt` (what is asked), `options` (`[{"id":"a","text":"..."}]`: 4 for A which is MCQ, 5 for B and C which
are MSQ), `status`, `approved_by`. Exactly one question per concept and purpose in a file.

**answer_keys.json**: kept apart so a question read can never carry it.
`beliefs`: `[{"id","concept","name","description"}]` (the named wrong beliefs).
`keys`: `[{"question","correct":[option ids],"option_beliefs":{wrong option id: belief id},"explanation", "numeric_key"}]`.
The key takes the status of its question.

**Validator rules** (each is an error, exit code 1): file does not parse or has unknown fields; missing sources on a
concept; a concept without a question A, B and C; prerequisite cycle; edge to an unknown concept (or a self edge);
wrong option count; duplicate ids (concepts, blocks, questions, options, beliefs); a question that reuses the
scenario text of another purpose for the same concept; `approved` without `approved_by`; a block or question for an
unknown concept; a question without an answer key (or the reverse); an answer key naming an unknown option or
belief; MCQ without exactly one correct option; a wrong option without a named belief, or a correct option that has
one; a diagram block without `diagram_ref`; `concept_tags` naming an unknown concept. For interactive blocks:
a widget with no params schema file (`unknown_widget`, except the built-in `core.concept-map`); params outside the
schema's fixed ranges or shape (`bad_params`); any string in params, caption, description, fallback or
`belief_starts` that looks like markup or script, i.e. contains `<`, a backtick, `=>`, `${`, `javascript:`, an
`on...=` handler, `eval(`, `import(`, `function(`, `data:type/`, `window.`/`document.`, or an HTML or URL
escape of `<` (`unsafe_text`); a belief start naming an unknown belief or a belief of another concept
(`unknown_belief`, `belief_concept_mismatch`) or overrides that break the schema (`bad_start`); a schema file that
does not parse or uses a JSON Schema keyword outside the supported subset (`widget_schema_invalid`). A missing
`fallback` is a parse error.

Pydantic models are in `content_topic/models.py`. `export_schema` writes the JSON Schemas.

## 4. Importer

Uses the owner engine (`db.session.create_owner_engine`). One transaction. Validates first and refuses on any error.

- Ids in the database are derived from the file ids with UUIDv5, so re-running finds the same rows:
  concept, chapter, `block:<id>:<version>`, `question:<id>:<version>`.
- Same content, same version: nothing changes (idempotent). Re-running reports 0 changes.
- Not yet approved row with changed content: updated in place, status and `approved_by` from the file.
- Approved row with changed content: the old row is kept untouched, a new row with the next version number is created
  with status `draft`. (A file claiming `approved` for changed content does not carry the old approval.)
- A row pulled in the database stays pulled unless the file says so (a staff pull is not undone by re-import).
- Statuses are written exactly as in the file. The importer has no code path that sets `approved`.
- A concept (no version column) that is approved in the database and changed in the file is a conflict: the import
  stops and asks the author to set its status back first.
- Edges are replaced per concept. Cycles and unknown concepts are caught by the validator before any write.
- Answer keys are written with their question and never edited on an approved question.
- A newer version created by the importer keeps status `draft` until the file's `version` is raised to match it and
  a person marks it approved. When a version ends up approved, older approved versions of the same block or question
  are pulled (audit actor `importer`), so students never see both.
- Items removed from a file are not deleted from the database. Pull them with `set_item_status`.

## 5. How content maps to the existing tables (no schema change)

The shared `db` tables are used as they are. Constraints that shape the mapping:

- `lesson_blocks` has `UNIQUE(concept_id, position)`. Two versions of a block cannot share a position, so
  `position = ordinal * 100 + (version - 1)` (ordinal is 1-based list order within the concept; versions up to 99).
  The read API shows, per ordinal, the highest approved version.
- There is no chapter table. The chapter overview is a lesson block of kind `chapter_overview` (ordinal 0) on the
  chapter's first concept, with a JSON body. The chapter id is `uuid5("chapter:<subject>/<chapter>")`. A chapter is
  visible to students when that block and its anchor concept are approved. The lesson route never returns it.
- Diagram blocks keep a JSON body `{"ref","caption"}`. `formula_terms` and `concept_tags` are validated in the file
  but are not stored (no column). The read API derives `formula_terms` from the `$...$` parts of a text body.
- Interactive blocks (`lesson_blocks.kind = 'interactive'`; the column has no check on kind, so no migration) keep
  a JSON body `{widget, params, caption, description, fallback, belief_starts}` (sorted keys). `belief_starts` is for
  code only and is never returned to a student.
- A question's stem is `scenario + blank line + prompt`. `answer_keys.option_beliefs` stores belief ids; belief
  names stay in the file. A follow-up migration adding `meta jsonb` to `lesson_blocks` and a `chapters` table would
  remove these workarounds.

## 6. Read API (all under `/api/v1`, all behind `common.auth.current_student_id`)

Students see `approved` only, and each response carries `"reviewed_by_person": true` (the PRD label "Reviewed by a
person"). Unknown or unapproved ids give 404 `{"error":{"code":"not_found",...}}`. No response has an `answer`,
`correct` or `belief` field.

| Route | Returns |
|---|---|
| `GET /subjects/{subject}/chapters` | `{subject, chapters:[{id,title,concept_count}], reviewed_by_person}` |
| `GET /chapters/{id}` | `{id,subject,title,covers,why_it_matters,leads_to_text,concepts:[{id,name,difficulty}],prerequisites:[{concept_id,name,chapter_id}],leads_to:[{chapter_id,title}],reviewed_by_person}` |
| `GET /concepts/{id}` | `{id,chapter_id,name,difficulty,sources,prerequisites:[{id,name}],reviewed_by_person}` |
| `GET /concepts/{id}/lesson` | `{concept_id,blocks:[{id,position,kind,body,formula_terms,diagram_ref,interactive}],reviewed_by_person}`. `interactive` is `null` except for kind `interactive` (then `body` is the caption and `interactive` is `{widget,params,caption,description,fallback:{steps,image_ref}}`) |
| `GET /graph/{chapter_id}` | `{chapter_id,concepts:[{id,name,difficulty,chapter_id}],edges:[{concept_id,prerequisite_id}]}` |

The consent dependency from identity_consent is added by the coordinator when it mounts `router`.

## 7. Staff functions (not reachable from any route)

```python
set_item_status(owner_session, item_type, item_id, status, actor, audit=None)   # item_type: question | lesson_block | concept
pull_reported_target(owner_session, target_type, target_id, actor="system:report", audit=None)
```

`status` may be `draft`, `checks_passed` or `pulled`. Setting `approved` is refused: approval is a person editing the
file. Every change writes an `AuditEntry` through `content_topic.audit.AuditSink.record(session, entry)`, inside the
same transaction. events_audit supplies the real sink with `configure_audit_sink(...)`; until then entries go to the
log. `pull_reported_target` pulls reported `question` and `lesson_block` targets and returns the new status, or
`None` for target types it cannot pull.

## 8. Other helpers

- `content_topic.graph.prerequisites_map(session, chapter_ids) -> dict[str, list[str]]`: concept id (string) to its
  direct approved prerequisites, for the chapters given and every concept reachable below them. Feeds
  `core.root_cause` and `core.refresher`.
- `content_topic.review_queue`: groups every `checks_passed` item by chapter and writes `docs/REVIEW-QUEUE.md`.

## 9. Testing strategy

Real Postgres (a throwaway migrated database per module), real signed JWTs, real `TestClient`. No mocks.
Validator tests run on real fixture chapters in `apps/api/tests/fixtures/content/` (one valid, many deliberately
broken, written as real files, not product content). Hypothesis: a random DAG validates, adding a back edge makes it
fail. Router tests check hidden drafts and pulled items, visible approved items, and that the raw JSON text has no
`answer`, `correct` or `belief`.

## 10. Boundaries

- Always: validate before importing; use the owner engine only in importer and staff functions.
- Never: a code path that sets `approved`; an answer key in a student response; a route that calls the staff functions.
- Ask first: new tables or columns in `db` (see the follow-up in 5).

## 11. Tasks (test first, then code, then commit)

1. Spec and file format models, JSON Schema export.
2. Validator: loader and rules, CLI.
3. Hypothesis DAG and cycle property test.
4. Importer: insert, idempotent, versioning, never approves.
5. Staff status function, audit interface, `pull_reported_target`.
6. `prerequisites_map`.
7. Read router.
8. Review queue generator.
9. Review, simplify, final run.
