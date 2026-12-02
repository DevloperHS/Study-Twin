import { describe, expect, it } from "vitest";
import { buildPdf, buildSections, latin1, paginate, type SectionSize } from "@/src/lib/pdfExport";

const H = 100;
const sec = (rows: number[], headingH = 10): SectionSize => ({ headingH, rowHs: rows });

describe("paginate: no section is cut across pages when it fits on one", () => {
  it("moves a section that does not fit in the rest of the page to the next page, whole", () => {
    const pages = paginate([sec([40, 40]), sec([20, 20, 20])], H); // 90 used, 70 needed, 10 left
    expect(pages).toHaveLength(2);
    expect(pages[0].items).toEqual([{ section: 0, from: 0, to: 2, continued: false }]);
    expect(pages[1].items).toEqual([{ section: 1, from: 0, to: 3, continued: false }]);
  });

  it("puts small sections together on one page", () => {
    const pages = paginate([sec([10]), sec([10]), sec([10])], H);
    expect(pages).toHaveLength(1);
    expect(pages[0].items.map((i) => i.section)).toEqual([0, 1, 2]);
  });

  it("a section longer than a page breaks only between records, and says it continues", () => {
    const pages = paginate([sec(Array(12).fill(20))], H); // 250 tall
    expect(pages.length).toBeGreaterThan(1);
    expect(pages[0].items[0].continued).toBe(false);
    for (const p of pages.slice(1)) expect(p.items[0].continued).toBe(true);
    const rows = pages.flatMap((p) => p.items.map((i) => [i.from, i.to]));
    expect(rows[0][0]).toBe(0);
    rows.forEach((r, i) => i && expect(r[0]).toBe(rows[i - 1][1])); // no record lost or repeated
    expect(rows.at(-1)![1]).toBe(12);
  });

  it("any mix of sizes: nothing overflows, nothing is lost, a fitting section is never split", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let run = 0; run < 200; run++) {
      const sections = Array.from({ length: 1 + Math.floor(rnd() * 8) }, () => sec(Array.from({ length: 1 + Math.floor(rnd() * 9) }, () => 5 + Math.floor(rnd() * 60))));
      const pages = paginate(sections, H);
      const seen = sections.map(() => [] as number[][]);
      for (const p of pages) {
        const h = p.items.reduce((a, i) => a + sections[i.section].headingH + sections[i.section].rowHs.slice(i.from, i.to).reduce((x, y) => x + y, 0), 0);
        expect(h).toBeLessThanOrEqual(H);
        p.items.forEach((i) => seen[i.section].push([i.from, i.to]));
      }
      sections.forEach((s, si) => {
        expect(seen[si][0][0]).toBe(0);
        expect(seen[si].at(-1)![1]).toBe(s.rowHs.length);
        if (s.headingH + s.rowHs.reduce((a, b) => a + b, 0) <= H) expect(seen[si]).toHaveLength(1);
      });
    }
  });
});

describe("PDF content", () => {
  const wrap = (t: string, w: number) => t.match(new RegExp(`.{1,${Math.floor(w / 4)}}`, "g")) ?? [t];

  it("shows characters the PDF fonts lack as ? instead of garbage", () => {
    expect(latin1("naïve — “ok” ✓")).toBe('naïve - "ok" ?');
  });

  it("lists every table, including empty ones, and shortens a huge value", () => {
    const s = buildSections({ tables: { notes: [{ id: 1, body: "x".repeat(5000) }], empty: [] } }, wrap);
    expect(s.map((x) => x.title)).toEqual(["Contents", "notes", "empty"]);
    expect(s[2].rows[0].lines[0].text).toBe("No records.");
    expect(s[1].rows[0].lines.some((l) => l.text.includes("shortened"))).toBe(true);
  });

  it("builds a real PDF, even for a record taller than a page", async () => {
    const big = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`field_${i}`, "value ".repeat(20)]));
    const blob = await buildPdf({ exported_at: "2026-12-02T10:00:00Z", tables: { students: [{ id: "a" }], notes: [big, big], none: [] } });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe("%PDF-");
  });
});
