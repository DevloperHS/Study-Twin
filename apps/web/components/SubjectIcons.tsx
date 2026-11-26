/* Line icons from docs/ui/onboarding-2-subjects.html. Decorative: the button label names the subject. */
import type { SVGProps } from "react";

const base: SVGProps<SVGSVGElement> = {
  width: 54,
  height: 54,
  viewBox: "0 0 48 48",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.4,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: false,
};

export function AtomIcon() {
  return (
    <svg {...base}>
      <ellipse cx="24" cy="24" rx="19" ry="7.5" />
      <ellipse cx="24" cy="24" rx="19" ry="7.5" transform="rotate(60 24 24)" />
      <ellipse cx="24" cy="24" rx="19" ry="7.5" transform="rotate(120 24 24)" />
      <circle cx="24" cy="24" r="2.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function FlaskIcon() {
  return (
    <svg {...base}>
      <path d="M17.5 6h13" />
      <path d="M20 6v13L9 39.5q-1.5 3.5 2.5 4.5h25q4-1 2.5-4.5L28 19V6" />
      <path d="M14 32h20" />
      <circle cx="21.5" cy="37.5" r="1.5" />
      <circle cx="28" cy="36" r="1" />
    </svg>
  );
}

/** Maths: a graph with axes, a curve and its tangent (what JEE maths is about: functions and slopes). */
export function MathsIcon() {
  return (
    <svg {...base}>
      <path d="M8 40h33M8 40V7" />
      <path d="M41 40l-3-2.2v4.4zM8 7l-2.2 3h4.4z" fill="currentColor" strokeWidth={1.2} />
      <path d="M11 37C17 35 21 30 24.5 22.5S32 10 38 9" />
      <path d="M15 31.5L36 17" strokeWidth={1.6} strokeDasharray="2.6 3" />
      <circle cx="24.5" cy="22.5" r="2.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

/* DNA: two strands of a real double helix (x = c ± a·sin t), the strand behind drawn fainter,
   base pairs as rungs that shorten where the strands cross. */
const HELIX = (() => {
  const c = 24, amp = 12, y0 = 5, y1 = 43, turns = 1.5, n = 72;
  const at = (k: number, sign: number) => {
    const t = (k / n) * turns * 2 * Math.PI;
    return { x: c + sign * amp * Math.sin(t), y: y0 + ((y1 - y0) * k) / n, front: sign * Math.cos(t) >= 0 };
  };
  const segs: { d: string; front: boolean }[] = [];
  for (const sign of [1, -1]) {
    let d = "", front: boolean | null = null;
    for (let k = 0; k <= n; k++) {
      const p = at(k, sign);
      if (front !== null && p.front !== front) {
        d += ` L${p.x.toFixed(2)} ${p.y.toFixed(2)}`;
        segs.push({ d, front });
        d = "";
      }
      d += `${d ? " L" : "M"}${p.x.toFixed(2)} ${p.y.toFixed(2)}`;
      front = p.front;
    }
    segs.push({ d, front: front! });
  }
  const rungs: string[] = [];
  for (let k = 3; k < n; k += 6) {
    const a = at(k, 1), b = at(k, -1);
    if (Math.abs(a.x - b.x) > 4) rungs.push(`M${(a.x - Math.sign(a.x - b.x) * 1.6).toFixed(2)} ${a.y.toFixed(2)}H${(b.x + Math.sign(a.x - b.x) * 1.6).toFixed(2)}`);
  }
  return { segs, rungs: rungs.join("") };
})();

export function DnaIcon() {
  return (
    <svg {...base}>
      <path d={HELIX.rungs} strokeWidth={1.8} opacity={0.55} />
      {HELIX.segs.filter((s) => !s.front).map((s, i) => <path key={`b${i}`} d={s.d} opacity={0.4} />)}
      {HELIX.segs.filter((s) => s.front).map((s, i) => <path key={`f${i}`} d={s.d} strokeWidth={2.8} />)}
    </svg>
  );
}

export function CheckBadge() {
  return (
    <span className="absolute top-[2px] left-[86px] flex size-7 items-center justify-center rounded-full border-3 border-white bg-brand">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </span>
  );
}
