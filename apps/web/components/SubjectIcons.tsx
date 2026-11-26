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

/* Biology: an open-ended DNA double helix (two crossings, four base-pair rungs) with a small two-leaf
   sprout growing from its top rung, for life. Line art, one stroke weight, symmetric. */
const STRAND = "M16.2 16.2V17.9C16.2 20.44 20.75 21.52 24.0 23.34C29.2 26.24 37.0 26.6 37.0 29.5C37.0 32.4 29.2 32.76 24.0 35.66C20.75 37.47 16.2 38.56 16.2 41.1V45";
const LEAF = "M24 12C19.5 12 15.6 9.4 14.6 4.6C19.6 4.6 23.3 7.4 24 12Z";

export function DnaIcon() {
  return (
    <svg {...base}>
      <path d={STRAND} />
      <path d={STRAND} transform="matrix(-1 0 0 1 48 0)" />
      <path d="M16.72 19.35H31.28M15.94 26.3H32.06M15.94 32.7H32.06M16.72 39.65H31.28" />
      <path d="M24 19.35V12" />
      <path d={LEAF} />
      <path d={LEAF} transform="matrix(-1 0 0 1 48 0)" />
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
