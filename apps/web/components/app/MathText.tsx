import { tex } from "@/src/lib/math";

/** Text from the API with inline formulas in $...$, drawn with KaTeX (KaTeX escapes the text it is given). */
export function MathText({ text }: { text: string }) {
  const parts = text.split("$");
  return (
    <>
      {parts.map((p, i) => (i % 2 === 1 && i < parts.length - 1 ? <span key={i} dangerouslySetInnerHTML={{ __html: tex(p) }} /> : <span key={i}>{i % 2 === 1 ? `$${p}` : p}</span>))}
    </>
  );
}
