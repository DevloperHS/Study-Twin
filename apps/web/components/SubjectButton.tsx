import type { KeyboardEvent, ReactNode, Ref } from "react";
import { CheckBadge } from "./SubjectIcons";

type Props = {
  label: string;
  exams: string;
  icon: ReactNode;
  selected: boolean;
  /** Roving tab index: only the selected radio is in the tab order. */
  tabIndex: number;
  onSelect: () => void;
  onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => void;
  ref?: Ref<HTMLButtonElement>;
};

export function SubjectButton({ label, exams, icon, selected, tabIndex, onSelect, onKeyDown, ref }: Props) {
  return (
    <button
      ref={ref}
      type="button"
      role="radio"
      aria-checked={selected}
      tabIndex={tabIndex}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      className="press group flex cursor-pointer flex-col items-center rounded-3xl border-0 bg-transparent p-0 outline-offset-4 focus-visible:outline-3 focus-visible:outline-brand"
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
