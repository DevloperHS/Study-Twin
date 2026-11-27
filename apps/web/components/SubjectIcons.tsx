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

/* Biology: a young sprout (life). A big and a small leaf on a curved stem whose line runs on as each
   leaf's middle vein, standing on a ground line with three short roots. Line art, one stroke weight. */
export function SproutIcon() {
  return (
    <svg {...base}>
      <path d="M22.6 23.5C14.5 23.5 9.5 16.5 11.5 7.5C19.5 8 25.5 14 22.6 23.5Z" />
      <path d="M27.4 29C29 23.2 33.5 20.6 39 21.4C37.6 26.6 32.8 29.6 27.4 29Z" />
      <path d="M24 38.5C24 31 23.2 24.5 15.5 13.5" />
      <path d="M24 32C25.6 28.4 29 26 34.2 24.4" />
      <path d="M12 38.5Q24 36.6 36 38.5" />
      <path d="M24 38.5V43.5M24 39.4Q21.6 40.8 20 43.6M24 39.4Q26.4 40.8 28 43.6" strokeWidth={1.8} />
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
