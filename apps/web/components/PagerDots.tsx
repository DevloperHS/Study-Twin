export function PagerDots({ current, total }: { current: number; total: number }) {
  return (
    <div role="img" aria-label={`Step ${current} of ${total}`} className="flex gap-[10.2px]">
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`size-[11px] rounded-full ${i + 1 === current ? "bg-accent" : "bg-dot"}`}
        />
      ))}
    </div>
  );
}
