# Content build state

Updated 2026-11-26 06:46 UTC. Run ended: **quota: main**.

Concepts finished: 1. Held back: 0. Still to build: 11.
Questions drafted 3, kept 3, dropped 0.
Model calls this run: none. Served from the disk cache: 0.

## Differentiation

- `maths.diff.derivative-definition`: done: 3 questions kept, 8 blocks
- `maths.diff.basic-rules`: to do
- `maths.diff.standard-functions`: to do
- `maths.diff.product-quotient-rules`: to do
- `maths.diff.chain-rule`: to do
- `maths.diff.implicit-differentiation`: to do

## Application of Derivatives

- `maths.appl.rate-of-change`: to do
- `maths.appl.tangents-normals`: to do
- `maths.appl.monotonicity`: to do
- `maths.appl.maxima-minima`: to do
- `maths.appl.related-rates`: to do
- `maths.appl.optimisation`: to do

The free quota ran out. The Gemini free tier day resets at midnight Pacific time.

## How to resume

`uv run --directory apps/api python ../../content_build/run.py build`

Finished concepts and every earlier model reply are kept on disk, so nothing is asked twice.
Add `--writer <model>` to draft with another model. Check calls always use the check model, and a run stops if that model is down, so a question is never checked by the model that wrote it.

All items are `checks_passed`. A person approves them (see `docs/REVIEW-QUEUE.md`).
