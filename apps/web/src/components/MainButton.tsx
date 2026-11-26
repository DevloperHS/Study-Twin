"use client";
import Link from "next/link";
import type { ReactNode } from "react";

type Props = {
  children: ReactNode;
  onClick?: () => void;
  href?: string;
  type?: "button" | "submit";
  form?: string;
  disabled?: boolean;
  busy?: boolean;
  /** Extra content above the button, such as a hint. */
  note?: ReactNode;
};

const base =
  "flex min-h-14 w-full items-center justify-center rounded-xl bg-black px-6 text-lg font-semibold text-white disabled:opacity-100 aria-disabled:bg-[#595959]";

/** The ONE black main button of a screen. Fixed at the bottom, inside the safe area. */
export function MainButton({ children, onClick, href, type = "button", form, disabled, busy, note }: Props) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
      <div className="mx-auto max-w-[40rem] px-5">
        {note ? <p className="mb-2 mt-0 text-center text-sm text-muted">{note}</p> : null}
        {href && !disabled ? (
          <Link href={href} className={base} data-main-button>
            {children}
          </Link>
        ) : (
          <button
            type={type}
            form={form}
            onClick={disabled || busy ? undefined : onClick}
            aria-disabled={disabled || busy || undefined}
            className={base}
            data-main-button
          >
            {busy ? "Please wait…" : children}
          </button>
        )}
      </div>
    </div>
  );
}
