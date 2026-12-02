/**
 * How much of a chapter's notes the student has opened: a thin bar and a count ("3 of 6 pages opened").
 * Nothing is shown before the first page is opened, so a new student sees no empty bars.
 */
export function ChapterProgress({ seen, total }: { seen: number; total: number }) {
  if (!(total > 0) || !(seen > 0)) return null;
  const percent = Math.min(100, Math.round((100 * seen) / total));
  return (
    <span className="mt-2 block">
      <span role="progressbar" aria-label="Pages opened" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="block h-1.5 overflow-hidden rounded-full bg-chip">
        <span className="progress-fill block h-full w-full bg-brand" style={{ transform: `scaleX(${percent / 100})` }} />
      </span>
      <span className="mt-1 block font-body text-xs leading-4 text-muted">
        {seen} of {total} {total === 1 ? "page" : "pages"} opened
      </span>
    </span>
  );
}
