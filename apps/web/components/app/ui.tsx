"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ApiError, onConsentRequired } from "@/src/lib/api";
import { canGoBackInApp } from "@/src/lib/nav";
import { BottomSheet } from "./BottomSheet";
import { PHONE } from "./phone";

export { PHONE } from "./phone";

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
            onClick={() => (canGoBackInApp() ? router.back() : router.push(back || "/home"))}
            className="press flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-brand outline-offset-[-6px] focus-visible:outline-3 focus-visible:outline-brand"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M19 12H5M11 5l-7 7 7 7" />
            </svg>
          </button>
        ) : (
          <span className="w-3" />
        )}
        {/* tabIndex -1: focused after a route change (components/RouteFocus.tsx), so keyboard and screen reader users start here. */}
        <h1 tabIndex={-1} className="min-w-0 flex-1 truncate font-display text-lg leading-7 font-bold text-title focus:outline-none">{title}</h1>
        {right}
      </header>
      <main className="motion-enter min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 py-4">{children}</main>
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
  "press flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-[24px] border-0 px-5 font-display text-base font-medium outline-offset-4 focus-visible:outline-3 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-45";

export function MainButton({ children, href, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { href?: string }) {
  if (href && rest.disabled)
    // A link cannot be disabled; show it as an unavailable control instead (not focusable, announced as dimmed).
    return (
      <span role="link" aria-disabled="true" className={`${BTN} cursor-not-allowed bg-brand text-white opacity-45 ${rest.className || ""}`}>
        {children}
      </span>
    );
  if (href)
    return (
      <Link href={href} className={`${BTN} bg-brand text-white ${rest.className || ""}`}>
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
      className={`press flex min-h-11 cursor-pointer items-center rounded-full border-2 border-solid px-4 font-display text-sm font-medium outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-45 ${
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
      className="press flex min-h-14 items-center justify-between gap-3 rounded-3xl border-2 border-chip bg-white p-4 outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand"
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
      <div className="motion-stagger flex flex-col gap-3">{children}</div>
    </section>
  );
}

export function Muted({ children }: { children: ReactNode }) {
  return <p className="font-body text-sm leading-5 text-muted">{children}</p>;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="motion-fade flex flex-col gap-3">
      <span className="sr-only">{label}</span>
      {[0, 1, 2].map((i) => (
        <div key={i} aria-hidden="true" className="skeleton h-16 rounded-3xl" />
      ))}
    </div>
  );
}

/** Titles students see. Setup problems (keys, providers) all read the same: the student cannot fix them. */
const ERROR_TITLES: Record<string, string> = {
  offline: "Needs internet",
  api_unreachable: "Study Twin is not answering",
  supabase_unreachable: "Cannot reach Study Twin",
  not_configured: "Cannot sign you in",
  no_session: "Cannot sign you in",
  anon_disabled: "Cannot sign you in",
  bad_anon_key: "Cannot sign you in",
  token_rejected: "Cannot sign you in",
};
/** Titles developers see in `npm run dev`: they name the failing part. */
const DEV_ERROR_TITLES: Record<string, string> = {
  not_configured: "Not connected yet",
  api_unreachable: "The API is not answering",
  anon_disabled: "Anonymous sign-in is off",
  bad_anon_key: "Wrong Supabase key",
  supabase_unreachable: "Cannot reach Supabase",
  token_rejected: "The API rejected the sign-in",
};

/**
 * Error with a message a student can act on; offline gets the "needs internet" wording. In development builds
 * the failing request and the developer fix (env names, project ref) sit in a closed "Developer details".
 */
export function ErrorBox({ error, retry }: { error: ApiError; retry?: () => void }) {
  const dev = process.env.NODE_ENV !== "production";
  const title = (dev && DEV_ERROR_TITLES[error.code]) || ERROR_TITLES[error.code] || "Something went wrong";
  return (
    <div role="alert" className="motion-enter rounded-3xl border-2 border-chip bg-page p-4">
      <p className="font-display text-[15px] font-semibold text-title">{title}</p>
      <p className="mt-1 font-body text-sm leading-5 text-muted [overflow-wrap:anywhere]">{error.message}</p>
      {dev && (error.detail || error.request) && (
        <details className="mt-2 font-body text-xs leading-4 text-muted">
          <summary className="cursor-pointer font-display font-semibold">Developer details</summary>
          {error.detail && <p className="mt-1 [overflow-wrap:anywhere]">{error.detail}</p>}
          {error.request && <p className="mt-1 font-mono text-[11px] [overflow-wrap:anywhere]">{error.request}</p>}
        </details>
      )}
      {retry && (
        <button type="button" onClick={retry} className="press mt-3 min-h-11 cursor-pointer rounded-full border-2 border-brand bg-white px-4 font-display text-sm font-medium text-brand outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand">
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

/** Confirm bottom sheet. `tone="danger"` (the default) is for destructive actions; "brand" for a plain yes. */
export function Confirm({
  open,
  title,
  body,
  confirm,
  onConfirm,
  onClose,
  busy,
  tone = "danger",
  cancelLabel,
  extra,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirm: string;
  onConfirm: () => void;
  onClose: () => void;
  busy?: boolean;
  tone?: "danger" | "brand";
  cancelLabel?: string;
  /** More actions, shown under the confirm button. */
  extra?: ReactNode;
}) {
  if (!open) return null;
  return (
    <BottomSheet
      role="alertdialog"
      title={title}
      onClose={onClose}
      busy={busy}
      cancelLabel={cancelLabel}
      actions={
        <>
          <button type="button" disabled={busy} onClick={onConfirm} className={`${BTN} ${tone === "danger" ? "bg-[#b42318]" : "bg-brand"} text-white`}>
            {confirm}
          </button>
          {extra}
        </>
      }
    >
      <div className="font-body text-sm leading-5 text-muted">{body}</div>
    </BottomSheet>
  );
}

