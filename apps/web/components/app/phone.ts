/**
 * Phone frame: full screen on a phone; on wider screens a 390 x 844 (Android-size) card, centred.
 * A plain module (not "use client"), so Server Components such as app/not-found.tsx can use it too.
 */
export const PHONE =
  "mx-auto flex h-dvh w-full max-w-[390px] flex-col overflow-hidden bg-white min-[476px]:my-[max(12px,calc((100dvh_-_844px)/2))] min-[476px]:h-[min(844px,calc(100dvh_-_24px))] min-[476px]:rounded-[32px] min-[476px]:shadow-card";
