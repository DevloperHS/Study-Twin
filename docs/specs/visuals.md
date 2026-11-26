# Spec: visuals component (interactive visual explanations and personalised animations)

Source: `docs/PRD-v7.md` (2.15, 2.3, 2.12, 4.8). Code: `apps/api/visuals/`. Related: `content_topic.md` (block kind,
validator, importer), `events_audit.md` (`widget_interacted`), `learner_model.md`, `misconception.md`.
The browser side (widgets, their param schemas) is the web component.

## 1. Objective

Serve human-built widgets inside lessons, choose how each one plays for a student with plain code, and serve the data
of the concept map. Success means:

- A lesson block of kind `interactive` names a widget and gives parameters. The validator refuses any block whose
  parameters leave the widget's fixed ranges or contain anything that looks like markup or script.
- Students only ever see approved blocks. No response carries an answer key or a wrong-belief link.
- The personalisation plan is computed by code from the learner model. The AI is not involved anywhere.
- The plan never states a fact about the student: it reports evidence and mentions a wrong belief only as a
  possibility, never by name.
- `widget_interacted` events are signals. They never change a score or a state.

## 2. Block contract (content file, `lessons.json`)

```json
{
  "id": "maths.diff.derivative.i1", "concept": "maths.diff.derivative", "version": 1, "kind": "interactive",
  "widget": "maths.tangent-explorer",
  "params": {"function": "x2", "x": 1.0, "h": 0.5},
  "caption": "Slide h towards zero and watch the secant become the tangent.",
  "description": "A curve with a straight line through two points. The second point moves closer as h shrinks.",
  "fallback": {"steps": ["Draw the curve.", "Join two points on it.", "Move the second point closer."],
               "image_ref": "fallbacks/tangent.svg"},
  "belief_starts": {"maths.diff.derivative.qa.bel-b": {"h": 1.5}},
  "status": "draft", "approved_by": null
}
```

- `widget`: `<group>.<name>`, lowercase, e.g. `maths.tangent-explorer`, `maths.chain-rule-viewer`,
  `physics.field-viewer`, `chem.molecule-viewer`, `bio.step-animation`, and the built-in `core.concept-map`.
- `params`: JSON object. `caption`, `description`: non-empty text. `fallback` is mandatory: at least one step, and an
  optional `image_ref` (relative path of lowercase letters, digits, `/ _ . -`, no scheme).
- `belief_starts` (optional): belief id (from `answer_keys.json`, of the same concept) to param overrides. The plan
  returns the override of a student's active wrong belief. Overrides are merged over `params` and must validate.
- No `body`. Other kinds must not have these fields. `status`, `approved_by`, `version`, sources (via the concept)
  work like for every block. The importer copies `status` from the file and never sets `approved`.
- Stored in `lesson_blocks` with `kind = 'interactive'` and a JSON `body` (no migration needed: `kind` has no check).

### Widget param schemas

`content/schema/widgets/<widget-id>.params.schema.json`, written by the widget's author. The validator loads every
file in that folder and checks each interactive block's `params` against the schema of its widget. A widget without
a schema file is rejected (`unknown_widget`), except `core.concept-map` (params: optional `subject` and `chapter`,
ids only).

Supported JSON Schema subset (anything else is reported as `widget_schema_invalid`, never ignored): `type`
(object, array, string, number, integer, boolean, null), `properties`, `required`, `enum`, `const`, `minimum`,
`maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `minItems`, `maxItems`, `items`, `minLength`, `maxLength`,
`pattern`, `anyOf`; annotations `$schema $id $comment title description default examples` and `x-*` are ignored.
Unknown parameters are always rejected (the object is closed). Numbers must be finite; a boolean is not a number.
The top level must be `type: object`. A schema may declare `start_cases`: `{belief id: param overrides}`; they are
checked against the schema (partial) and used by the plan when the block has no `belief_starts` entry for that belief
(the block wins).

Seed schema: `maths.tangent-explorer` (`function` in `x2, x3, sinx, ex`; `x` in -3..3; `h` in 0.001..2).

### No code in content

Every string in `params` (keys too), `caption`, `description`, `fallback` and `belief_starts` is refused when it
contains `<`, a backtick, `=>`, `${`, `javascript:` (spaces between letters allowed), an `on...=` handler, `eval(`,
`import(`, `require(`, `new Function`, `function(`, `data:type/`, `window.`, `document.`, `globalThis.`, `&lt`, `&gt`,
`&#`, `%3c` or `%3e` (case-insensitive). Write "less than" in a caption, not `<`.

## 3. Routes (`visuals.router.router`, prefix `/api/v1`)

Every route needs a signed-in student with consent (`require_consent` is a dependency of each route, so the router is
safe even when mounted without a gate). The student id comes from the token only. Errors use the shared shape
`{"error": {"code", "message"}}`.

### `GET /visuals/blocks/{block_id}`

200:
```json
{"id": "uuid", "concept_id": "uuid", "widget": "maths.tangent-explorer",
 "params": {"function": "x2", "x": 1.0, "h": 0.5}, "caption": "...", "description": "...",
 "fallback": {"steps": ["..."], "image_ref": null}, "reviewed_by_person": true}
```
404 `not_found` when the block does not exist, is not of kind `interactive`, is not approved, or its concept is not
approved. 422 for an id that is not a uuid. `belief_starts` and `start_cases` are never returned. `block_id` is the
`id` the lesson route returns.

### `GET /visuals/blocks/{block_id}/plan`

200:
```json
{"variant": "small_steps", "start": null, "pace": "slow", "steps_on": true,
 "reason": "Your answers on this are mixed (based on 3 wrong of 4), so it goes in smaller steps with the steps shown."}
```
- `variant`: `small_steps` | `standard` | `short`. `pace`: `slow` | `normal` | `fast`.
- `start`: `null` (play the block's own `params`) or an object of param overrides to merge over them.
- Same 404 rules as the block. The student can always change speed, step or restart (a widget rule).

### `GET /visuals/concept-map?chapter_id=&subject=`

At least one filter is needed (else 422 `missing_filter`). `chapter_id` is a chapter uuid (as the other content
routes use) or a chapter slug. 404 `not_found` for a chapter with no approved concepts. `subject` alone lists every
approved concept of the subject. 200:
```json
{"nodes": [{"id": "uuid", "name": "Chain rule", "chapter": "differentiation", "state": "shaky",
            "carried_forward": false, "evidence_count": 4}],
 "edges": [{"from": "prerequisite concept uuid", "to": "concept uuid that needs it"}]}
```
`state`: `not_seen` | `shaky` | `understood` | `solid`; `not_seen` when the student has no state. Nodes are the approved
concepts of the scope plus their approved prerequisites from other chapters (their `chapter` tells which). Edges
connect nodes only. Nodes are sorted by chapter, name, id; edges by id. Nothing from answer keys.

### Lesson route (content_topic)

`GET /concepts/{id}/lesson` also returns interactive blocks in teaching order: each block has an `interactive` field,
`null` for other kinds, and for kind `interactive` `body` is the caption and `interactive` is
`{widget, params, caption, description, fallback: {steps, image_ref}}`. No key, no belief start.

### Signal: `POST /events` (events_audit)

```json
{"idempotency_key": "...", "events": [{"type": "widget_interacted",
  "details": {"widget": "maths.tangent-explorer", "block_id": "maths.diff.derivative.i1",
              "action": "stepped", "count": 3}}]}
```
`details` has exactly these four keys; `widget` and `block_id` are content-id shaped; `action` is one of
`changed_param`, `stepped`, `rotated`, `reset`, `finished`; `count` is a whole number 1..100000. Anything else: 422.
Migration `0010` adds the type to `learning_events`'s check (the list is written out in the migration).

## 4. Personalisation rules (`visuals/plan.py`, pure)

`plan(state, evidence_count, wrong_count, beliefs, belief_starts) -> Plan`. Inputs are plain data. DB glue
(`visuals/store.py`) reads `learner_model.read.concept_detail` (state, counts, beliefs) and the block and schema
starts.

| State | variant | pace | steps_on |
|---|---|---|---|
| Not seen | `small_steps` | `slow` | true |
| Shaky | `small_steps` | `slow` | true |
| Understood | `standard` | `normal` | false |
| Solid | `short` | `fast` | false |

Start: among the student's wrong beliefs with status `confirmed`, then `hypothesis` (resolved and challenged are
ignored), the first (by belief id) that has a start case wins. Block `belief_starts` beat schema `start_cases`.
`wrong_count` is clamped to `evidence_count`.

`reason` is one sentence, under 200 characters: evidence in the form "based on 3 wrong of 4", never a verdict, never a
belief id or name, and when a start came from a belief it says the answers "may point to" a slip.

## 5. Interfaces other components may import

- `visuals.router.router` (mount behind the consent gate), `visuals.router.widget_schema_dir` (dependency).
- `visuals.plan.plan`, `BeliefFact`, `Plan` (pure).
- `content_topic.widgets`: `load_widget_schemas`, `check_params`, `unsafe_strings`, `is_unsafe_text`,
  `parse_interactive_body`, `CONCEPT_MAP`, `WIDGET_SCHEMA_DIR`.
- `content_topic.validate.validate_bundles(bundles, widget_dir=None)`, `validate_tree(root, widget_dir=None)`,
  `content_topic.importer.import_tree(engine, root, widget_dir=None)`.
- `events_audit.events.WidgetInteracted`, `WIDGET_ACTIONS`.

## 6. Testing strategy

No mocks or fakes: real signed JWTs, real FastAPI `TestClient`, real Postgres (a throwaway migrated database), real
content files imported by the real importer, consent granted through the real route. Hypothesis properties: `plan()`
never returns `steps_on` false for Not seen or Shaky; params validation accepts every in-range value and rejects every
out-of-range value; the reason never states a belief as a fact. `widget_interacted` is checked to change no mastery,
attempt or belief row and no plan.

## 7. Known limits

- The search component indexes `lesson_blocks.body`, so interactive blocks (JSON body) can show up as raw JSON in
  search results until search skips `kind = 'interactive'` (not done: another component). Explain only uses text
  and formula blocks, so it is not affected.
- The plan reads the schema folder on every call (a handful of small files).
