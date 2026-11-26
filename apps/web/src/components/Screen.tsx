"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { InstallPrompt } from "@/components/InstallPrompt";
import { Protected } from "@/components/Protected";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/notes", label: "Notes" },
  { href: "/search", label: "Search" },
  { href: "/timer", label: "Timer" },
  { href: "/settings", label: "Settings" },
];

type Props = {
  title: string;
  children: ReactNode;
  /** false for sign-in and consent screens */
  needConsent?: boolean;
  needSignIn?: boolean;
  showNav?: boolean;
  back?: { href: string; label: string };
};

export function Screen({ title, children, needConsent = true, needSignIn = true, showNav = true, back }: Props) {
  const path = usePathname();
  return (
    <>
      <header className="mx-auto max-w-[40rem] px-5 pt-[max(0.5rem,env(safe-area-inset-top))]">
        {showNav ? (
          <nav aria-label="Main" className="-mx-2 flex items-center justify-between">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                prefetch={false}
                aria-current={path === n.href ? "page" : undefined}
                className={`inline-flex min-h-11 min-w-11 items-center justify-center px-2 text-[0.9375rem] ${
                  path === n.href ? "font-bold underline underline-offset-8" : "font-medium text-muted"
                }`}
              >
                {n.label}
              </Link>
            ))}
          </nav>
        ) : (
          <div className="min-h-11" />
        )}
      </header>
      <main id="main" className="mx-auto min-h-[calc(100dvh-3rem)] max-w-[40rem] px-5 pb-32 pt-4">
        {back ? (
          <Link href={back.href} className="-ml-1 inline-flex min-h-11 min-w-11 items-center text-[0.9375rem] font-medium text-muted underline underline-offset-4">
            {back.label}
          </Link>
        ) : null}
        <h1 className="mb-6 mt-2 text-[1.75rem] font-bold leading-tight tracking-tight">{title}</h1>
        {needSignIn ? <Protected needConsent={needConsent}>{children}</Protected> : children}
        <InstallPrompt />
      </main>
    </>
  );
}
