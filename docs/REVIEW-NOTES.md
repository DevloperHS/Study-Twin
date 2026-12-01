# Notes for the human reviewer

Content is marked `checks_passed`, never `approved`. A person approves by setting `status` to `approved` and filling `approved_by` in the file, then re-importing. These notes record what a read-through found. They are not an approval.

## Maths, Differentiation (4 of 6 concepts generated so far)

Fixed before review:
- `maths.diff.derivative-definition.b03` showed the difference quotient without the limit as h tends to 0. It now shows the limit.
- Four lesson blocks started with a leaked drafting label ("Real-world setting: ..."). The label was removed.

Still for the reviewer to judge:
- `maths.diff.derivative-definition.a`, option b (-22): it matches writing -6 - t^2 for the derivative, not "evaluating the function instead of the derivative", which is its current belief label. Option d (-10) is correctly the average rate over 0 to 4.
- Lesson text is only format-checked by code. The maths inside lessons needs a person to read it. Questions and keys were re-computed with sympy and pint and blind-checked by a second model.
- Drafting model for the new concepts was `gemini-3.6-flash` because `gemini-3.8-flash` was timing out; the blind check used `gemini-4-hydrogen`.
