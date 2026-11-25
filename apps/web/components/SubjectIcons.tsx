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

export function CalculatorIcon() {
  return (
    <svg {...base}>
      <rect x="7" y="7" width="34" height="34" rx="7" />
      <path d="M11.5 15.5h8M15.5 11.5v8" />
      <path d="M28.5 15.5h8" />
      <path d="M11.5 28.5l8 8M19.5 28.5l-8 8" />
      <path d="M28.5 32.5h8" />
      <circle cx="32.5" cy="28.6" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="32.5" cy="36.4" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function DnaIcon() {
  return (
    <svg {...base}>
      <path d="M14 6C14 12 34 12 34 18C34 24 14 24 14 30C14 36 34 36 34 42" />
      <path d="M34 6C34 12 14 12 14 18C14 24 34 24 34 30C34 36 14 36 14 42" />
      <path
        d="M17.2 9.6h13.6M17.2 14.4h13.6M17.2 21.6h13.6M17.2 26.4h13.6M17.2 33.6h13.6M17.2 38.4h13.6"
        strokeWidth={1.6}
      />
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
