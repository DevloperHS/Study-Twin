import type { ReactNode } from "react";
import { CheckBadge } from "./SubjectIcons";

type Props = {
  label: string;
  exams: string;
  icon: ReactNode;
  selected: boolean;
  onToggle: () => void;
};

export function SubjectButton({ label, exams, icon, selected, onToggle }: Props) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className="group flex cursor-pointer flex-col items-center rounded-3xl border-0 bg-transparent p-0 outline-offset-4 focus-visible:outline-3 focus-visible:outline-brand"
    >
      <span
        className={`relative flex size-[116px] items-center justify-center rounded-full border-3 transition-colors duration-200 ${
          selected
            ? "border-brand bg-white text-brand shadow-selected"
            : "border-transparent bg-chip text-chip-icon"
        }`}
      >
        {icon}
        {selected && <CheckBadge />}
      </span>
      <span
        className={`mt-3 font-display text-[15px] leading-[22px] font-semibold ${
          selected ? "text-brand" : "text-chip-label"
        }`}
      >
        {label}
      </span>
      <span className="mt-0.5 font-body text-xs leading-4 text-muted">{exams}</span>
    </button>
  );
}
