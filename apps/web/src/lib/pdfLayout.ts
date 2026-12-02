/**
 * Page layout for generated PDFs.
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

