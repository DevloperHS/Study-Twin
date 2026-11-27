import { pieces, tex } from "@/src/lib/math";

/** Question and option text: words as they are, $formulas$ drawn with KaTeX. Not tappable (the lesson reader is the one that is). */
export function MathText({ text }: { text: string }) {
  return (
    <>
      {pieces(text).map((p, i) =>
        p.type === "formula" ? <span key={i} dangerouslySetInnerHTML={{ __html: tex(p.tex) }} /> : <span key={i}>{p.text}</span>,
      )}
    </>
  );
}
