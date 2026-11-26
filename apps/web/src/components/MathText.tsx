"use client";
import { Katex } from "@/components/Katex";

/** Plain text with $...$ formulas rendered by KaTeX. Newlines are kept. */
export function MathText({ text }: { text: string }) {
  const parts = text.split(/(\$[^$\n]+\$)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.length > 2 && p.startsWith("$") && p.endsWith("$") ? <Katex key={i} latex={p.slice(1, -1)} /> : <span key={i}>{p}</span>,
      )}
    </>
  );
}
