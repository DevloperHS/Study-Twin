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

/* DNA: a tilted double helix. The ends flare open, the end sections are filled, the middle has base-pair rungs. */
const STRAND = "M15.8 4.2Q18 5.5 18 8C18 11.5 21.5 13 24 15.5C28 19.5 34 20 34 24C34 28 28 28.5 24 32.5C21.5 35 18 36.5 18 40Q18 42.5 15.8 43.8";
const END = "M18 8C18 11.5 21.5 13 24 15.5C26.5 13 30 11.5 30 8Z";

export function DnaIcon() {
  return (
    <svg {...base}>
      <g transform="rotate(45 24 24)">
        <path d={END} fill="currentColor" />
        <path d={END} fill="currentColor" transform="matrix(1 0 0 -1 0 48)" />
        <path d={STRAND} />
        <path d={STRAND} transform="matrix(-1 0 0 1 48 0)" />
        <path d="M18.9 19H29.1M14.6 22H33.4M14.6 26H33.4M18.9 29H29.1" />
      </g>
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
