"use client"; // Error boundaries must be Client Components.

import "./globals.css";

/**
 * The root layout itself failed. This replaces the whole document, so it brings its own <html> and <body>
 * and the global styles (system fonts: next/font comes from the layout that failed).
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body>
        <title>Study Twin</title>
        <main className="mx-auto flex min-h-dvh max-w-[390px] flex-col items-center justify-center gap-3 px-6 text-center">
          <h1 className="font-display text-xl font-bold text-title">Something went wrong</h1>
          <p className="font-body text-sm leading-5 text-muted">Study Twin could not open. Your notes and progress are safe.</p>
          <button
            type="button"
            onClick={() => retry()}
            className="press mt-3 flex min-h-12 w-full cursor-pointer items-center justify-center rounded-[24px] border-0 bg-brand px-5 font-display text-base font-medium text-white"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
