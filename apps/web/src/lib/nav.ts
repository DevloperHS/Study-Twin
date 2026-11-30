/**
 * In-app Back. `history.length > 1` is not enough: the entries before the first Study Twin page (a search
 * result, another site, the new-tab page) count too, so router.back() could leave the app. Here we remember the
 * page the app was opened on and how long the history was then. Going back is safe only when the student has
 * moved to another page since and the history has grown (a replace, such as study → quiz, does not grow it).
 */
let entry: { path: string; length: number } | null = null;

const here = () => location.pathname + location.search;

/** Remember where the app was opened. Runs once, when this module first loads in the browser. */
export function recordEntry(): void {
  if (entry || typeof window === "undefined") return;
  entry = { path: here(), length: history.length };
}
recordEntry();

/** True when router.back() stays inside Study Twin. */
export function canGoBackInApp(): boolean {
  if (typeof window === "undefined" || !entry) return false;
  return history.length > entry.length && here() !== entry.path;
}

/** For tests: forget the entry and record the current page as the new one. */
export function resetEntryForTests(): void {
  entry = null;
  recordEntry();
}
