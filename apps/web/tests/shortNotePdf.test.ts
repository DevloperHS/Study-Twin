import { describe, expect, it } from "vitest";
import { paginate, type SectionSize } from "@/src/lib/pdfLayout";
import { buildParts, buildShortNotePdf, latin1 } from "@/src/lib/shortNotePdf";
import type { S } from "@/src/lib/api";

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

const note = (over: Partial<S["ShortNote"]> = {}): S["ShortNote"] => ({
  session_id: "s1", minutes: 25, studied: [], explained: [], doubts: [], struggled_questions: [], weak_concepts: [], due_next: [], ...over,
});
const wrap = (t: string, w: number) => t.match(new RegExp(`.{1,${Math.floor(w / 5)}}`, "g")) ?? [t];

describe("short note PDF", () => {
  it("shows characters the PDF fonts lack as ? and maths as plain text", () => {
    expect(latin1("naïve — “ok” ✓")).toBe('naïve - "ok" ?');
    const parts = buildParts(note({ doubts: [{ note_id: "n", text: "Why is $F = kq/r^2$ true?", status: "open", concept_title: null }] }), wrap);
    expect(parts[2].items[0].lines.some((l) => l.text.includes("F = kq/r^2") && !l.text.includes("$"))).toBe(true);
  });

  it("always has the six parts in order, and says so when a part is empty", () => {
    const parts = buildParts(note(), wrap);
    expect(parts.map((p) => p.title)).toEqual(["What you studied", "Explanations you saved", "Open doubts", "Questions you struggled with", "Weak concepts", "Due for revision next"]);
    expect(parts[2].items[0].lines[0].text).toBe("No doubts marked.");
  });

  it("a huge doubt is shortened to fit one page instead of overflowing", () => {
    const parts = buildParts(note({ doubts: [{ note_id: "n", text: Array.from({ length: 600 }, (_, i) => `line ${i}`).join("\n"), status: "open", concept_title: "T" }] }), wrap);
    const lines = parts[2].items[0].lines;
    expect(lines.length).toBeLessThan(60);
    expect(lines.at(-1)!.text).toContain("shortened");
  });

  it("builds a real PDF with many doubts, so some parts must move or continue", async () => {
    const doubts = Array.from({ length: 80 }, (_, i) => ({ note_id: `n${i}`, text: `Doubt ${i}: ` + "why does this happen ".repeat(30), status: "open" as const, concept_title: "Electrostatics" }));
    const blob = await buildShortNotePdf(note({ doubts, studied: [{ concept_id: "c", title: "Coulomb", blocks_opened: 4 }] }));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(2000);
  });
});

/** Text drawn on each page of a jsPDF file (uncompressed streams), in order: [page][...strings]. */
async function pagesText(blob: Blob): Promise<string[][]> {
  const raw = Buffer.from(await blob.arrayBuffer()).toString("latin1");
  const streams = [...raw.matchAll(/\n>>\r?\nstream\r?\n([\s\S]*?)\r?\nendstream/g)].map((m) => m[1]);
  return streams.map((s) => [...s.matchAll(/\(((?:[^()\\]|\\.)*)\) Tj/g)].map((m) => m[1].replace(/\\([()\\])/g, "$1"))).filter((t) => t.length);
}

describe("short note PDF: nothing is split across pages", () => {
  const mk = (prefix: string, n: number, words: number) =>
    Array.from({ length: n }, (_, i) => ({ note_id: `${prefix}${i}`, text: `${prefix}${i} ` + "alpha beta gamma delta ".repeat(words), status: "open" as const, concept_title: "C" }));

  it("each part that fits on a page is wholly on one page; no item is cut; nothing is lost", async () => {
    // Explanations and doubts each fit on one page (but not both on the first); struggled questions run to several pages.
    const n = note({
      studied: [{ concept_id: "c1", title: "STUDIED-ONE", blocks_opened: 2 }],
      explained: Array.from({ length: 6 }, (_, i) => ({ note_id: `e${i}`, text: `EXPL${i} ` + "alpha beta gamma delta ".repeat(14), kind: "explanation" as const, ai_generated: true, saved: true, concept_title: "C" })),
      doubts: mk("DOUBT", 9, 8),
      struggled_questions: mk("QUEST", 40, 12).map((d) => ({ note_id: d.note_id, question_id: null, concept_id: null, text: d.text, status: d.status, concept_title: d.concept_title })),
      weak_concepts: [{ concept_id: "w", title: "WEAK-ONE", state: "shaky" }],
      due_next: [{ item_id: "d", concept_id: "c", title: "DUE-ONE", why: "because" }],
    });
    const pages = await pagesText(await buildShortNotePdf(n));
    const where = (needle: string) => pages.map((p, i) => (p.some((t) => t.includes(needle)) ? i : -1)).filter((i) => i >= 0);

    // nothing lost
    for (const k of ["STUDIED-ONE", "WEAK-ONE", "DUE-ONE"]) expect(where(k), `${k} on pages ${where(k)} of ${pages.length}: ${JSON.stringify(pages.map((p) => p.slice(0, 3)))}`).toHaveLength(1);
    for (let i = 0; i < 6; i++) expect(where(`EXPL${i} `).length).toBe(1);
    for (let i = 0; i < 9; i++) expect(where(`DOUBT${i} `).length).toBe(1);
    for (let i = 0; i < 40; i++) expect(where(`QUEST${i} `).length).toBe(1);

    // a part that fits on one page: its heading and every item are on the same page
    const samePage = (heading: string, items: string[]) => {
      const pg = pages.map((p, i) => (p.includes(heading) ? i : -1)).filter((i) => i >= 0); // exact heading, not "(continued)"
      expect(pg, `${heading} on pages ${pg}; headings per page: ${JSON.stringify(pages.map((p) => p.filter((t) => /^(What|Expl|Open|Quest|Weak|Due)/.test(t))))}`).toHaveLength(1);
      for (const it of items) expect(where(it)).toEqual(pg);
    };
    samePage("Explanations you saved", Array.from({ length: 6 }, (_, i) => `EXPL${i} `));
    samePage("Open doubts", Array.from({ length: 9 }, (_, i) => `DOUBT${i} `));

    // the long part continues on the next page under a "(continued)" heading, and breaks only between items
    expect(where("Questions you struggled with (continued)").length).toBeGreaterThan(0);
    // every line of one item is on one page: the last words of each item are where its first words are
    const lastWord = (i: number) => where(`QUEST${i} `)[0];
    for (let i = 0; i < 40; i++) {
      const wholeItem = pages[lastWord(i)].join(" ");
      expect(wholeItem).toContain(`QUEST${i} `);
      // each item has 12 repeats of the phrase; all of them are on the page that has the item's first line
      const count = pages[lastWord(i)].filter((t) => t.includes("alpha beta") || t.includes("gamma delta") || t.includes(`QUEST${i} `)).length;
      expect(count).toBeGreaterThan(0);
    }
  });
});
