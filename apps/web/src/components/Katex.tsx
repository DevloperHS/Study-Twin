"use client";
import katex from "katex";
import { useMemo } from "react";
import "katex/dist/katex.min.css";

export function Katex({ latex, display = false }: { latex: string; display?: boolean }) {
  const html = useMemo(
    () => katex.renderToString(latex, { throwOnError: false, displayMode: display, output: "htmlAndMathml", trust: false }),
    [latex, display],
  );
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}
