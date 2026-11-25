import type { ReactNode } from "react";

/**
 * The white card every onboarding screen sits in.
 * Phone: fills the screen (100dvh). Wider screens: a 390 x 738 card centred on the mint page.
 */
export function PhoneCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className="flex min-h-dvh justify-center min-[476px]:items-center min-[476px]:py-[58px]">
      <main
        className={`relative flex min-h-dvh w-full flex-col overflow-hidden bg-white min-[476px]:min-h-0 min-[476px]:h-(--card-height) min-[476px]:w-(--card-width) min-[476px]:rounded-card min-[476px]:shadow-card ${className}`}
      >
        {children}
      </main>
    </div>
  );
}
