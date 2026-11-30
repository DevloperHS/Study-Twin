"use client";
// A rotatable 3D view drawn as SVG (no WebGL, no three.js): a few atoms and bonds only, so a plain projection
// is enough and costs nothing extra to download. Drag or use the arrow keys to turn it all the way round.
import { useRef, useState } from "react";
import type { Action } from "../report";
import { Btn, Row } from "../ui";
import { project } from "./project3d";
import { applyDrag, applyKey, KEY_STEP_DEG, type Rotation } from "./rotate3d";

export type Item3D = { id: string; x: number; y: number; z: number; r: number; tone: "dark" | "mid" | "light" };

const TONE = { dark: "#051438", mid: "#0B685F", light: "#cfeee9" } as const;
const START: Rotation = { yaw: 25, pitch: -20 }; // a slight angle, so flat shapes do not start edge-on
const SIZE = 300;

type Props = {
  items: Item3D[];
  bonds: [string, string][];
  ariaLabel: string;
  selected?: string | null;
  onPick?: (id: string) => void;
  onInteract?: (a: Action) => void;
};

export function Viewer3D({ items, bonds, ariaLabel, selected = null, onPick, onInteract }: Props) {
  const [rot, setRot] = useState<Rotation>(START);
  const drag = useRef<{ x: number; y: number; moved: number } | null>(null);
  const extent = Math.max(1, ...items.map((i) => Math.hypot(i.x, i.y, i.z) + i.r));
  const half = SIZE / 2;
  const at = new Map(items.map((i) => [i.id, { item: i, p: project(i, rot, extent, half) }]));
  const k = (half * 0.78) / extent;
  const order = [...at.values()].sort((a, b) => a.p.depth - b.p.depth);
  const turn = (r: Rotation) => {
    setRot(r);
    onInteract?.("rotated");
  };

  return (
    <div>
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="img"
        aria-label={ariaLabel}
        tabIndex={0}
        data-testid="viewer-3d"
        data-yaw={rot.yaw}
        data-pitch={rot.pitch}
        className="mx-auto block aspect-square w-full max-w-[300px] touch-none rounded-2xl border-2 border-chip bg-white outline-offset-2 select-none focus-visible:outline-3 focus-visible:outline-brand"
        onKeyDown={(e) => {
          const next = applyKey(rot, e.key);
          if (!next) return;
          e.preventDefault();
          turn(next);
        }}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, moved: 0 };
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* a synthetic pointer cannot be captured */
          }
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x, dy = e.clientY - d.y;
          d.moved += Math.abs(dx) + Math.abs(dy);
          d.x = e.clientX;
          d.y = e.clientY;
          setRot((r) => applyDrag(r, dx, dy));
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (d && d.moved > 4) return onInteract?.("rotated");
          // A tap (no drag) on an atom picks it.
          const id = (e.target as Element).closest?.("[data-atom]")?.getAttribute("data-atom");
          if (id) onPick?.(id);
        }}
        onPointerCancel={() => (drag.current = null)}
      >
        {bonds.map(([a, b]) => {
          const pa = at.get(a)?.p, pb = at.get(b)?.p;
          if (!pa || !pb) return null;
          return <line key={`${a}-${b}`} x1={pa.sx} y1={pa.sy} x2={pb.sx} y2={pb.sy} stroke="#6b7280" strokeWidth={5} strokeLinecap="round" />;
        })}
        {order.map(({ item, p }) => (
          <circle
            key={item.id}
            data-atom={item.id}
            cx={p.sx}
            cy={p.sy}
            r={Math.max(6, item.r * k * p.scale)}
            fill={TONE[item.tone]}
            stroke={selected === item.id ? "#fdc602" : "#051438"}
            strokeWidth={selected === item.id ? 5 : 1.5}
            className="cursor-pointer"
          />
        ))}
      </svg>
      <Row>
        <Btn label={`Turn left ${KEY_STEP_DEG} degrees`} onClick={() => turn(applyKey(rot, "ArrowLeft")!)}>Turn left</Btn>
        <Btn label={`Turn right ${KEY_STEP_DEG} degrees`} onClick={() => turn(applyKey(rot, "ArrowRight")!)}>Turn right</Btn>
        <Btn label={`Tilt ${KEY_STEP_DEG} degrees`} onClick={() => turn(applyKey(rot, "ArrowDown")!)}>Tilt</Btn>
        <Btn onClick={() => turn(START)}>Reset</Btn>
      </Row>
    </div>
  );
}
