/**
 * "Your short note" as a PDF, built on the phone from the API's digest (GET /sessions/{id}/short-note).
 *
 * Page rule (see pdfLayout.ts): each part of the note (what you studied, saved explanations, doubts, struggled
 * questions, weak concepts, revision due) stays whole on one page when it fits. If it does not fit in what is left
 * of a page, the whole part moves to the next page. One item (one doubt, one explanation) is never cut at all.
 * Only a part longer than a full page has to continue, and then it breaks between items and the next page repeats
 * its heading with "(continued)".
 */
import type { S } from "./api";
import { paginate } from "./pdfLayout";

const PAGE_W = 595.28; // A4, points
const PAGE_H = 841.89;
const MARGIN = 48;
const FOOTER = 24;
const BODY_H = PAGE_H - MARGIN * 2 - FOOTER;
const BODY_W = PAGE_W - MARGIN * 2;
const LINE = 13;
const HEAD_H = 32;
const ROW_GAP = 9;
const INDENT = 12;
/** The title block sits on page 1 only, but every page is laid out with this much less room, so nothing can overflow. */
const TITLE_H = 52;

type Line = { text: string; indent: number; bold?: boolean };
export type Item = { lines: Line[] };
export type Part = { title: string; items: Item[] };
type Wrap = (text: string, width: number) => string[];

const SMART: Record<string, string> = { "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-", "…": "...", " ": " ", "−": "-", "×": "x" };
/** The built-in PDF fonts only cover Latin-1, so anything else is shown as "?" rather than as garbage. */
export function latin1(s: string): string {
  return s.replace(/[^\x20-\x7e\xa1-\xff]/g, (c) => (c === "\n" ? " " : (SMART[c] ?? "?")));
}
/** `$x^2$` is shown as plain x^2: the PDF has no maths typesetting. */
const plain = (s: string) => latin1(s.replace(/\$([^$]+)\$/g, "$1"));

const maxLines = Math.floor((BODY_H - TITLE_H - HEAD_H - ROW_GAP) / LINE) - 1;

function item(head: string, body: string, wrap: Wrap): Item {
  const lines: Line[] = [{ text: plain(head), indent: 0, bold: true }];
  for (const para of body.split("\n")) {
    const t = plain(para).trim();
    if (t) wrap(t, BODY_W - INDENT).forEach((w) => lines.push({ text: w, indent: INDENT }));
  }
  if (lines.length > maxLines) {
    lines.length = maxLines - 1;
    lines.push({ text: "... (shortened; the full text is in your notes)", indent: INDENT });
  }
  return { lines };
}

const none = (text: string): Item[] => [{ lines: [{ text, indent: 0 }] }];

export function buildParts(n: S["ShortNote"], wrap: Wrap): Part[] {
  const where = (t?: string | null) => (t ? ` - ${t}` : "");
  return [
    {
      title: "What you studied",
      items: n.studied.length ? n.studied.map((s) => item(s.title, `${s.blocks_opened} block${s.blocks_opened === 1 ? "" : "s"} opened`, wrap)) : none("Nothing opened in this session."),
    },
    {
      title: "Explanations you saved",
      items: n.explained.length ? n.explained.map((e) => item(`${e.ai_generated ? "AI explanation" : e.kind}${where(e.concept_title)}`, e.text, wrap)) : none("No explanation saved."),
    },
    {
      title: "Open doubts",
      items: n.doubts.length ? n.doubts.map((d) => item(`${d.status === "resolved" ? "[done]" : "[open]"}${where(d.concept_title)}`, d.text, wrap)) : none("No doubts marked."),
    },
    {
      title: "Questions you struggled with",
      items: n.struggled_questions.length ? n.struggled_questions.map((q) => item(`${q.status === "resolved" ? "[solved]" : "[open]"}${where(q.concept_title)}`, q.text, wrap)) : none("None."),
    },
    { title: "Weak concepts", items: n.weak_concepts.length ? n.weak_concepts.map((w) => item(w.title, w.state, wrap)) : none("None right now.") },
    { title: "Due for revision next", items: n.due_next.length ? n.due_next.map((d) => item(d.title, d.why, wrap)) : none("Nothing due.") },
  ];
}

const itemH = (r: Item) => r.lines.length * LINE + ROW_GAP;

export async function buildShortNotePdf(note: S["ShortNote"]): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  doc.setFont("helvetica", "normal").setFontSize(10);
  const wrap: Wrap = (t, w) => doc.splitTextToSize(t, w) as string[];

  const parts = buildParts(note, wrap);
  const pages = paginate(parts.map((p) => ({ headingH: HEAD_H, rowHs: p.items.map(itemH) })), BODY_H - TITLE_H);

  pages.forEach((p, pi) => {
    if (pi > 0) doc.addPage();
    let y = MARGIN;
    if (pi === 0) {
      doc.setFont("helvetica", "bold").setFontSize(20).text("Your short note", MARGIN, y + 16);
      doc.setFont("helvetica", "normal").setFontSize(10).text(`Study time: ${note.minutes} min`, MARGIN, y + 34);
      y += TITLE_H;
    }
    for (const it of p.items) {
      const part = parts[it.section];
      doc.setFont("helvetica", "bold").setFontSize(13).text(it.continued ? `${part.title} (continued)` : part.title, MARGIN, y + 15);
      y += HEAD_H;
      for (const row of part.items.slice(it.from, it.to)) {
        for (const l of row.lines) {
          doc.setFont("helvetica", l.bold ? "bold" : "normal").setFontSize(10).text(l.text, MARGIN + l.indent, y + 10);
          y += LINE;
        }
        y += ROW_GAP;
      }
    }
  });

  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal").setFontSize(8).text(`Page ${i} of ${total}`, PAGE_W / 2, PAGE_H - MARGIN + 8, { align: "center" });
  }
  return doc.output("blob");
}
