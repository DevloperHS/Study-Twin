import Link from "next/link";
import { PHONE } from "@/components/app/phone";

/** Unknown page (and every notFound() call): on-brand, with a way back into the app. */
export default function NotFound() {
  return (
    <div className={PHONE}>
      <main className="motion-enter flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <h1 className="font-display text-xl font-bold text-title">Page not found</h1>
        <p className="font-body text-sm leading-5 text-muted">This page does not exist, or it has moved.</p>
        <Link
          href="/home"
          className="press mt-3 flex min-h-12 w-full items-center justify-center rounded-[24px] border-0 bg-brand px-5 font-display text-base font-medium text-white outline-offset-4 focus-visible:outline-3 focus-visible:outline-brand"
        >
          Go to Home
        </Link>
      </main>
    </div>
  );
}
