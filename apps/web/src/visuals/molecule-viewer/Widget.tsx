"use client";
import { useMemo, useState } from "react";
import { Shell, StepList } from "../shell";
import { Viewer3D } from "../shared/Viewer3D";
import type { WidgetProps } from "../types";
import { Btn, Row } from "../ui";
import { atomNote, bondAngles, bonds, geometry, HYBRIDISATION, items3D, SHAPE_NAME, type Shape } from "./math";
import { SHAPES } from "./schema";

export type MoleculeParams = { shape: Shape; show_labels?: boolean };

export default function MoleculeViewer({ params, plan, description, onInteract }: WidgetProps<MoleculeParams>) {
  const [shape, setShape] = useState<Shape>(params.shape);
  // When the steps are on (a new or Shaky idea), open on the central atom so the hybridisation is read first.
  const [selected, setSelected] = useState<string | null>(plan.steps_on ? "c" : null);
  const [steps, setSteps] = useState(plan.steps_on);
  const [noGl, setNoGl] = useState(false);
  const items = useMemo(() => items3D(shape), [shape]);
  const links = useMemo(() => bonds(shape), [shape]);
  const ligands = geometry(shape).ligands;
  const n = ligands.length;

  const pick = (id: string) => {
    setSelected(id);
    onInteract("changed_param");
  };
  const choose = (s: Shape) => {
    setShape(s);
    setSelected(null);
    onInteract("changed_param");
  };

  return (
    <Shell title="3D molecule" description={description}>
      <div role="group" aria-label="Shape" className="flex flex-wrap gap-2">
        {SHAPES.map((s) => (
          <Btn key={s} pressed={shape === s} onClick={() => choose(s)}>{SHAPE_NAME[s]}</Btn>
        ))}
      </div>
      <p className="my-2 text-sm font-semibold" data-testid="molecule-summary">
        {SHAPE_NAME[shape]}: {n} outer atoms, <span className="font-bold">{HYBRIDISATION[shape]}</span> hybridised centre, bond angles {bondAngles(shape).join(", ")}°.
      </p>
      {noGl ? (
        <p role="status" data-testid="webgl-missing" className="my-2 rounded-lg border border-line p-3 text-sm">
          The 3D picture cannot be drawn on this device. The atom list below gives the same information.
        </p>
      ) : (
        <Viewer3D
          key={shape}
          items={items}
          bonds={links}
          ariaLabel={`${SHAPE_NAME[shape]} molecule in 3D. Use the arrow keys to turn it. Atoms are also listed below.`}
          selected={selected}
          onPick={pick}
          onInteract={onInteract}
          onFail={() => setNoGl(true)}
        />
      )}
      <p className="my-2 min-h-11 rounded-lg border border-line p-3 text-sm" data-testid="atom-note" aria-live="polite">
        {selected ? atomNote(shape, selected) : "Tap an atom, or choose one from the list, to read its hybridisation."}
      </p>
      <ul data-testid="atom-list" aria-label="Atoms" className="m-0 flex list-none flex-wrap gap-2 p-0">
        <li>
          <Btn pressed={selected === "c"} onClick={() => pick("c")}>Central atom</Btn>
        </li>
        {ligands.map((l) => (
          <li key={l.id}>
            <Btn pressed={selected === l.id} onClick={() => pick(l.id)}>{`Outer atom ${l.id.slice(1)}`}</Btn>
          </li>
        ))}
      </ul>
      <Row>
        <Btn pressed={steps} onClick={() => setSteps((s) => !s)}>Show the steps</Btn>
      </Row>
      {steps ? (
        <StepList
          steps={[
            `Count the outer atoms around the centre: ${n} outer atoms.`,
            `${n} hybrid orbitals are needed, so the centre is ${HYBRIDISATION[shape]} hybridised.`,
            `The orbitals spread as far apart as they can: the shape is ${SHAPE_NAME[shape].toLowerCase()}.`,
            `Bond angles: ${bondAngles(shape).join(", ")} degrees.`,
          ]}
        />
      ) : null}
    </Shell>
  );
}
