"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ApiError, onConsentRequired } from "@/src/lib/api";

/** Phone frame: full screen on a phone; on wider screens a 390 x 844 (Android-size) card, centred. */
export const PHONE =
  "mx-auto flex h-dvh w-full max-w-[390px] flex-col overflow-hidden bg-white min-[476px]:my-[max(12px,calc((100dvh_-_844px)/2))] min-[476px]:h-[min(844px,calc(100dvh_-_24px))] min-[476px]:rounded-[32px] min-[476px]:shadow-card";

/**
 * Phone screen used by every app page (see PHONE), a header with Back and the title,
 * a scrolling body, and at most one main button pinned at the bottom.
 */
export function Screen({
  title,
  back,
  children,
  footer,
  right,
}: {
  title: string;
  /** Where Back goes when there is no history; "none" hides it. */
  back?: string | "none";
  children: ReactNode;
  footer?: ReactNode;
  right?: ReactNode;
}) {
  const router = useRouter();
  useConsentRedirect();
  return (
    <div className={PHONE}>
      <header className="flex h-14 shrink-0 items-center gap-1 border-b border-chip px-1 pt-[env(safe-area-inset-top)]">
        {back !== "none" ? (
          <button
            type="button"
            aria-label="Back"
            onClick={() => (window.history.length > 1 ? router.back() : router.push(back || "/home"))}
            className="flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-brand outline-offset-[-6px] focus-visible:outline-3 focus-visible:outline-brand"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 12H5M11 5l-7 7 7 7" />
            </svg>
          </button>
        ) : (
          <span className="w-3" />
        )}
        <h1 className="min-w-0 flex-1 truncate font-display text-lg leading-7 font-bold text-title">{title}</h1>
        {right}
      </header>
      <main className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4">{children}</main>
      {footer && <div className="shrink-0 border-t border-chip px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">{footer}</div>}
    </div>
  );
}

/** Any 403 consent_required sends the student to the consent screen. */
export function useConsentRedirect() {
  const router = useRouter();
  useEffect(() => onConsentRequired(() => router.push("/consent")), [router]);
}

const BTN =
  "flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-[24px] border-0 px-5 font-display text-base font-medium outline-offset-4 focus-visible:outline-3 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-45";

export function MainButton({ children, href, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { href?: string }) {
  if (href)
    return (
      <Link href={href} className={`${BTN} bg-brand text-white`}>
        {children}
      </Link>
    );
  return (
    <button type="button" {...rest} className={`${BTN} bg-brand text-white ${rest.className || ""}`}>
      {children}
    </button>
  );
}

export function SecondaryButton({ children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...rest} className={`${BTN} border-2 border-solid border-brand bg-white text-brand ${rest.className || ""}`}>
      {children}
    </button>
  );
}

/** Small pill button, still 44 px tall for touch. */
export function Chip({ on, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on === undefined ? undefined : on}
      {...rest}
      className={`flex min-h-11 cursor-pointer items-center rounded-full border-2 border-solid px-4 font-display text-sm font-medium outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-45 ${
        on ? "border-brand bg-brand text-white" : "border-chip bg-white text-title"
      } ${rest.className || ""}`}
    >
      {children}
    </button>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-3xl border-2 border-chip bg-white p-4 ${className}`}>{children}</div>;
}

export function CardLink({ href, title, sub, children }: { href: string; title: string; sub?: string; children?: ReactNode }) {
  return (
    <Link
      href={href}
      className="flex min-h-14 items-center justify-between gap-3 rounded-3xl border-2 border-chip bg-white p-4 outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand"
    >
      <span className="min-w-0">
        <span className="block font-display text-[15px] leading-[22px] font-semibold text-title">{title}</span>
        {sub && <span className="mt-0.5 block font-body text-xs leading-4 text-muted">{sub}</span>}
        {children}
      </span>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0B685F" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
        <path d="M9 5l7 7-7 7" />
      </svg>
    </Link>
  );
}

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="mb-6">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="font-display text-xs font-bold tracking-[0.08em] text-brand uppercase">{title}</h2>
        {action}
      </div>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

export function Muted({ children }: { children: ReactNode }) {
  return <p className="font-body text-sm leading-5 text-muted">{children}</p>;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-3">
      <span className="sr-only">{label}</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-16 rounded-3xl bg-chip motion-safe:animate-pulse" />
      ))}
    </div>
  );
}

/** Error with the API's own message; offline gets the "needs internet" wording. */
const ERROR_TITLES: Record<string, string> = {
  offline: "Needs internet",
  not_configured: "Not connected yet",
  api_unreachable: "The API is not running",
  anon_disabled: "Anonymous sign-in is off",
  bad_anon_key: "Wrong Supabase key",
  supabase_unreachable: "Cannot reach Supabase",
  token_rejected: "The API rejected the sign-in",
};

export function ErrorBox({ error, retry }: { error: ApiError; retry?: () => void }) {
  return (
    <div role="alert" className="rounded-3xl border-2 border-chip bg-page p-4">
      <p className="font-display text-[15px] font-semibold text-title">{ERROR_TITLES[error.code] || "Something went wrong"}</p>
      <p className="mt-1 font-body text-sm leading-5 text-muted [overflow-wrap:anywhere]">{error.message}</p>
      {error.request && <p className="mt-1 font-mono text-[11px] leading-4 text-muted [overflow-wrap:anywhere]">{error.request}</p>}
      {retry && (
        <button type="button" onClick={retry} className="mt-3 min-h-11 cursor-pointer rounded-full border-2 border-brand bg-white px-4 font-display text-sm font-medium text-brand">
          Try again
        </button>
      )}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-3xl bg-chip px-5 py-6 text-center">
      <p className="font-display text-[15px] font-semibold text-chip-label">{title}</p>
      {children && <div className="mt-1 font-body text-sm leading-5 text-muted">{children}</div>}
    </div>
  );
}

/** "AI explanation" / "Reviewed by a person" — every AI answer is labelled. */
export function SourceLabel({ label }: { label: string }) {
  const ai = label === "AI explanation";
  return (
    <span className={`inline-flex rounded-full px-3 py-1 font-display text-xs font-semibold ${ai ? "bg-page text-brand" : "bg-chip text-chip-label"}`}>{label}</span>
  );
}

export function useOnline(): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const f = () => setOn(navigator.onLine);
    f();
    addEventListener("online", f);
    addEventListener("offline", f);
    return () => {
      removeEventListener("online", f);
      removeEventListener("offline", f);
    };
  }, []);
  return on;
}

export function OfflineNote({ what }: { what: string }) {
  const online = useOnline();
  if (online) return null;
  return (
    <p role="status" className="mb-3 rounded-2xl bg-page px-4 py-3 font-body text-sm text-title">
      {"You're offline."} {what} needs internet.
    </p>
  );
}

/** Modal confirm dialog (native <dialog>), used for destructive actions. */
export function Confirm({
  open,
  title,
  body,
  confirm,
  onConfirm,
  onClose,
  busy,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirm: string;
  onConfirm: () => void;
  onClose: () => void;
  busy?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 min-[476px]:items-center" onClick={onClose}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="w-full max-w-[390px] rounded-t-3xl bg-white p-5 min-[476px]:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <h2 id="confirm-title" className="font-display text-lg font-bold text-title">{title}</h2>
        <div className="mt-2 font-body text-sm leading-5 text-muted">{body}</div>
        <div className="mt-5 flex flex-col gap-2">
          <button type="button" disabled={busy} onClick={onConfirm} className={`${BTN} bg-[#b42318] text-white`}>
            {confirm}
          </button>
          <SecondaryButton onClick={onClose} disabled={busy}>
            Cancel
          </SecondaryButton>
        </div>
      </div>
    </div>
  );
}
