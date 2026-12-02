/**
 * "Download my data" as a PDF.
 *
 * Page rule: a section (one table of the export) is never cut across pages when it fits on a page.
 * If it does not fit in what is left of the current page, the whole section moves to the next page.
 * A record (one row) is never cut at all. Only a section longer than a full page has to continue
 * on the next page; it then breaks between records, and the next page repeats its heading with "(continued)".
 */

export type Placement = { section: number; from: number; to: number; continued: boolean };
export type Page = { items: Placement[] };
export type SectionSize = { headingH: number; rowHs: number[] };

/** Pure page layout. Every `headingH + rowHs[i]` must be <= `pageH` (the caller shortens tall records). */
export function paginate(sections: SectionSize[], pageH: number): Page[] {
  const pages: Page[] = [{ items: [] }];
  let used = 0;
  const newPage = () => {
    pages.push({ items: [] });
    used = 0;
  };
  const page = () => pages[pages.length - 1];

  sections.forEach((s, si) => {
    const n = s.rowHs.length;
    const total = s.headingH + s.rowHs.reduce((a, b) => a + b, 0);
    if (total <= pageH - used) {
      page().items.push({ section: si, from: 0, to: n, continued: false });
      used += total;
      return;
    }
    if (total <= pageH) {
      if (used > 0) newPage();
      page().items.push({ section: si, from: 0, to: n, continued: false });
      used += total;
      return;
    }
    // Longer than a page: it must break, and only between records.
    let i = 0;
    let continued = false;
    while (i < n) {
      const room = pageH - used;
      let j = i;
      let h = s.headingH;
      while (j < n && h + s.rowHs[j] <= room) h += s.rowHs[j++];
      if (j === i) {
        if (used === 0) throw new Error("A record is taller than a page.");
        newPage();
        continue;
      }
      page().items.push({ section: si, from: i, to: j, continued });
      used += h;
      i = j;
      continued = true;
      if (i < n) newPage();
    }
  });
  return pages.filter((p) => p.items.length > 0);
}

// ---- the PDF itself ----

const PAGE_W = 595.28; // A4, points
const PAGE_H = 841.89;
const MARGIN = 48;
const FOOTER = 24;
const BODY_H = PAGE_H - MARGIN * 2 - FOOTER;
const BODY_W = PAGE_W - MARGIN * 2;
const LINE = 12;
const HEAD_H = 30;
const ROW_GAP = 8;
const INDENT = 12;
const MAX_VALUE_CHARS = 600;
/** The title block sits on page 1 only, but every page is laid out with this much less room, so nothing can overflow. */
const TITLE_H = 44;

type Line = { text: string; indent: number; bold?: boolean };
type Row = { lines: Line[] };
type Section = { title: string; rows: Row[] };

const SMART: Record<string, string> = { "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-", "…": "...", " ": " " };

/** The built-in PDF fonts only cover Latin-1, so anything else is shown as "?" rather than as garbage. */
export function latin1(s: string): string {
  return s.replace(/[^\x20-\x7e\xa1-\xff]/g, (c) => (c === "\n" ? " " : (SMART[c] ?? "?")));
}

function show(v: unknown): string {
  if (v === null || v === undefined) return "-";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return s.length > MAX_VALUE_CHARS ? `${s.slice(0, MAX_VALUE_CHARS)}... (shortened; the JSON download has the full value)` : s;
}

type Wrap = (text: string, width: number) => string[];

export function buildSections(data: unknown, wrap: Wrap): Section[] {
  const d = (data ?? {}) as { exported_at?: unknown; tables?: Record<string, Record<string, unknown>[]> };
  const tables = d.tables && typeof d.tables === "object" ? d.tables : {};
  const names = Object.keys(tables);
  const maxLines = Math.floor((BODY_H - TITLE_H - HEAD_H - ROW_GAP) / LINE) - 1;

  const sections: Section[] = [
    {
      title: "Contents",
      rows: names.length
        ? names.map((n) => ({ lines: [{ text: latin1(`${n}: ${(tables[n] ?? []).length} record(s)`), indent: 0 }] }))
        : [{ lines: [{ text: "Nothing is stored about you.", indent: 0 }] }],
    },
  ];
  for (const name of names) {
    const rows = Array.isArray(tables[name]) ? tables[name] : [];
    sections.push({
      title: latin1(name),
      rows: rows.length
        ? rows.map((r, i) => {
            const lines: Line[] = [{ text: `Record ${i + 1}`, indent: 0, bold: true }];
            for (const [k, v] of Object.entries(r ?? {})) {
              wrap(latin1(`${k}: ${show(v)}`), BODY_W - INDENT).forEach((t, n) => lines.push({ text: t, indent: INDENT + (n ? INDENT : 0) }));
            }
            if (lines.length > maxLines) {
              lines.length = maxLines - 1;
              lines.push({ text: "... (more fields; the JSON download has them all)", indent: INDENT });
            }
            return { lines };
          })
        : [{ lines: [{ text: "No records.", indent: 0 }] }],
    });
  }
  return sections;
}

const rowH = (r: Row) => r.lines.length * LINE + ROW_GAP;

export async function buildPdf(data: unknown): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  doc.setFont("helvetica", "normal").setFontSize(9);
  const wrap: Wrap = (t, w) => doc.splitTextToSize(t, w) as string[];

  const sections = buildSections(data, wrap);
  const pages = paginate(sections.map((s) => ({ headingH: HEAD_H, rowHs: s.rows.map(rowH) })), BODY_H - TITLE_H);
  const exportedAt = (data as { exported_at?: unknown } | null)?.exported_at;

  pages.forEach((p, pi) => {
    if (pi > 0) doc.addPage();
    let y = MARGIN;
    if (pi === 0) {
      doc.setFont("helvetica", "bold").setFontSize(18).text("Study Twin: my data", MARGIN, y + 14);
      doc.setFont("helvetica", "normal").setFontSize(9).text(latin1(`Exported ${exportedAt ? String(exportedAt) : ""}`.trim()), MARGIN, y + 30);
      y += TITLE_H;
    }
    for (const it of p.items) {
      const s = sections[it.section];
      doc.setFont("helvetica", "bold").setFontSize(12).text(it.continued ? `${s.title} (continued)` : s.title, MARGIN, y + 14);
      y += HEAD_H;
      for (const r of s.rows.slice(it.from, it.to)) {
        for (const l of r.lines) {
          doc.setFont("helvetica", l.bold ? "bold" : "normal").setFontSize(9).text(l.text, MARGIN + l.indent, y + 9);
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
