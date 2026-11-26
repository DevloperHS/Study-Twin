// Sample interactive blocks and plans for the /visuals gallery and the tests. Plain data in the lesson-block shape; no API needed.
import type { MapData } from "./concept-map/graph";
import type { Plan } from "./plan";
import type { WidgetId } from "./schemas";
import type { InteractiveBlockData } from "./types";

const S = "11111111-1111-4111-8111-11111111111";
const id = (n: number) => `${S}${n}`;

export const SAMPLE_MAP: MapData = {
  nodes: [
    { id: id(1), name: "Limits", chapter: "Differentiation", state: "solid", carried_forward: false, evidence_count: 6 },
    { id: id(2), name: "Continuity", chapter: "Differentiation", state: "understood", carried_forward: false, evidence_count: 4 },
    { id: id(3), name: "Derivative as slope", chapter: "Differentiation", state: "shaky", carried_forward: true, evidence_count: 2 },
    { id: id(4), name: "Differentiation rules", chapter: "Differentiation", state: "understood", carried_forward: false, evidence_count: 3 },
    { id: id(5), name: "Chain rule", chapter: "Differentiation", state: "not_seen", carried_forward: false, evidence_count: 0 },
    { id: id(6), name: "Product rule", chapter: "Differentiation", state: "shaky", carried_forward: false, evidence_count: 1 },
  ],
  edges: [
    { from: id(1), to: id(3) },
    { from: id(2), to: id(3) },
    { from: id(3), to: id(4) },
    { from: id(4), to: id(5) },
    { from: id(4), to: id(6) },
  ],
};

export const SAMPLE_BLOCKS: Record<WidgetId, InteractiveBlockData> = {
  "core.concept-map": {
    id: "gallery-map",
    kind: "interactive",
    widget: "core.concept-map",
    params: { subject: "maths", chapter: "differentiation" },
    caption: "How the concepts of Differentiation depend on each other.",
    description: "A map of six concepts in the chapter Differentiation. Arrows go from a concept you need first to the concept that uses it. Each concept shows its state: Not seen, Shaky, Understood or Solid.",
    fallback: { steps: ["Limits comes first (Solid).", "Limits and Continuity lead to Derivative as slope (Shaky, carried forward).", "Derivative as slope leads to Differentiation rules, then to Chain rule (Not seen) and Product rule (Shaky)."] },
  },
  "maths.tangent-explorer": {
    id: "gallery-tangent",
    kind: "interactive",
    widget: "maths.tangent-explorer",
    params: { function: "x2", x: 1, h: 1 },
    caption: "Make h smaller and watch the secant turn into the tangent.",
    description: "A plot of y equals x squared with a point on it. A line through the point and a second point h further along (the secant) turns into the tangent as h shrinks. Below it, the derivative curve 2x is drawn with the current slope marked.",
    fallback: { steps: ["Pick the point (1, 1) on y = x².", "With h = 1 the secant slope is (f(2) − f(1)) / 1 = 3.", "With h = 0.1 the slope is 2.1.", "As h goes to 0 the slope goes to 2, which is the derivative 2x at x = 1."] },
  },
  "maths.chain-rule-viewer": {
    id: "gallery-chain",
    kind: "interactive",
    widget: "maths.chain-rule-viewer",
    params: { outer: "sin", inner: "x2", x: 1 },
    caption: "Outer derivative times inner derivative.",
    description: "The composition y equals sin of x squared, split into an inner function and an outer function. Step through: name the parts, take the outer derivative, take the inner derivative, multiply, then check the answer with a number.",
    fallback: { steps: ["Inner: g(x) = x². Outer: f(u) = sin u.", "Outer derivative: cos u, with u = x².", "Inner derivative: 2x.", "Multiply: dy/dx = cos(x²) · 2x."] },
  },
  "physics.field-viewer": {
    id: "gallery-field",
    kind: "interactive",
    widget: "physics.field-viewer",
    params: { charges: [{ x: -1.5, y: 0, q: 1 }, { x: 1.5, y: 0, q: -1 }], show_equipotentials: true },
    caption: "Field lines and equipotentials of two opposite charges.",
    description: "Two point charges, one positive and one negative, with electric field lines leaving the positive and entering the negative, and dashed equipotential curves. Tap a point to see the field vector there.",
    fallback: { steps: ["Field lines start on positive charges and end on negative charges.", "They never cross.", "Equipotential curves cross field lines at right angles.", "The field is strongest where the lines are closest."] },
  },
  "chem.molecule-viewer": {
    id: "gallery-molecule",
    kind: "interactive",
    widget: "chem.molecule-viewer",
    params: { shape: "tetrahedral" },
    caption: "Turn the molecule all the way round and tap an atom.",
    description: "A 3D tetrahedral molecule: one central atom with four atoms around it at 109.5 degrees. Drag to rotate it, tap an atom to read its hybridisation, or use the atom list.",
    fallback: { steps: ["The central atom has four bonds.", "The bonds point to the corners of a tetrahedron.", "The angle between any two bonds is about 109.5 degrees.", "The central atom is sp3 hybridised."] },
  },
  "bio.step-animation": {
    id: "gallery-bio",
    kind: "interactive",
    widget: "bio.step-animation",
    params: { process: "replication" },
    caption: "Step through DNA replication.",
    description: "A step by step drawing of DNA replication: the double helix unwinds, new strands are built by pairing bases, and two identical copies result. Use Play, Pause, Step and the speed control.",
    fallback: { steps: ["Helicase unwinds the two strands.", "Primase adds short RNA primers.", "DNA polymerase builds the new strands by pairing A with T and C with G.", "Ligase joins the fragments. Two identical DNA molecules result."] },
  },
};

const PLANS: Record<string, Plan> = {
  default: { variant: "standard", overrides: null, pace: 1, steps_on: false, reason: "" },
  shaky: { variant: "small_steps", overrides: null, pace: 0.5, steps_on: true, reason: "Your answers on this are mixed (based on 3 wrong of 4), so it goes in smaller steps with the steps shown." },
  expose: { variant: "small_steps", overrides: {}, pace: 1, steps_on: true, reason: "Your answers may point to a slip here, so this starts from the case that shows it." },
  solid: { variant: "short", overrides: null, pace: 1.5, steps_on: false, reason: "You have answered this well (based on 5 right of 5), so you get the short version." },
};

/** The plan a gallery visit asks for (?plan=...). A starting case ("expose") carries parameter overrides that fit the widget. */
export function samplePlan(name: string, widget: WidgetId): Plan {
  const plan = PLANS[name] ?? PLANS.default;
  if (name !== "expose") return plan;
  const start: Partial<Record<WidgetId, Record<string, unknown>>> = {
    "maths.tangent-explorer": { x: -1, h: 1.5 },
    "maths.chain-rule-viewer": { x: 0.5 },
  };
  return { ...plan, overrides: start[widget] ?? null };
}
