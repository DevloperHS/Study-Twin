// Rule engine data, built per chapter from that chapter's own pages (no AI, nothing added from outside).
// It marks every readable block in the page HTML with data-r="<id>" and returns:
//   blocks:   [{p: page, s: section, t: text with $tex$ math, k: kind}]
//   terms:    [{n: name, d: [block ids where the book defines/uses it, best first]}]
//   formulas: [{b: block id, tex, no: equation number, intro: block id of the text before it}]
//   doubts:   [{b: block id, q: the note's title}]  (the book's own "Check. / Direction. / Remember." notes)
const decode = (s) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ");

const text = (h) =>
  decode(
    h
      .replace(/<span class="m" data-tex="([^"]*)"><\/span>/g, (_, t) => `$${t}$`)
      .replace(/<br\s*\/?>/g, " ")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\s+/g, " ")
    .trim();

const LABEL = /^(Step \d+|Problem:|Task:|How to use:|Figure|Figs?\.|Fig\.|Pages\.|\([a-z]\)|NCERT)/;
const DEF = /\b(is|are|is called|are called|means|is defined|we call|known as|refers to)\b/i;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const BLOCK =
  /<section class="page"[^>]*>|<h1>([\s\S]*?)<\/h1>|<div class="(?:sec|part)">([\s\S]*?)<\/div>|<(p|li)(\s[^>]*)?>([\s\S]*?)<\/\3>|<div class="(note|how|cap)">([\s\S]*?)<\/div>|<div class="eq" data-tex="([^"]*)"><\/div>/g;

export function buildRules(pagesHtml, termList) {
  const blocks = [], formulas = [], doubts = [];
  let page = 0, section = "", id = 0;
  const html = pagesHtml.replace(BLOCK, (m, h1, sec, tag, attrs, inner, kind, kinner, tex) => {
    if (m.startsWith("<section")) {
      page++;
      section = "";
      return m;
    }
    if (h1 !== undefined) {
      section = text(h1);
      blocks.push({ p: page, s: section, t: section, k: "h" });
      return `<h1 data-r="${id++}">${h1}</h1>`;
    }
    if (sec !== undefined) {
      section = text(sec);
      return m;
    }
    if (tex !== undefined) {
      const t = decode(tex), no = (t.match(/\\tag\{([^}]*)\}/) || [])[1] || null;
      formulas.push({ b: id, tex: t.replace(/\\tag\{[^}]*\}\s*$/, ""), no, intro: id - 1 });
      blocks.push({ p: page, s: section, t: "", k: "eq" });
      return m.replace('<div class="eq"', `<div class="eq" data-r="${id++}"`);
    }
    const body = inner !== undefined ? inner : kinner, k = kind || "p";
    const t = text(body);
    if (!t) return m;
    blocks.push({ p: page, s: section, t, k });
    if (k === "note" || k === "how") {
      const q = (body.match(/^\s*<b>([^<]+)<\/b>/) || [])[1];
      if (q && !LABEL.test(q)) doubts.push({ b: id, q: decode(q).replace(/[.:]\s*$/, "") });
    }
    const out =
      inner !== undefined
        ? `<${tag} data-r="${id}"${attrs || ""}>${inner}</${tag}>`
        : m.replace(`<div class="${kind}">`, `<div class="${kind}" data-r="${id}">`);
    id++;
    return out;
  });

  // Terms: the chapter's term list plus the book's own bold words that are not labels.
  const names = new Set(termList.split("\n").map((s) => s.trim()).filter((s) => s && !s.startsWith("#")));
  for (const m of pagesHtml.matchAll(/<b>([^<]{3,40})<\/b>/g)) {
    const n = decode(m[1]).trim();
    if (!LABEL.test(n) && !/[.:?]$/.test(n)) names.add(n);
  }
  const terms = [];
  for (const n of names) {
    const re = new RegExp(`(^|[^a-z])${esc(n.toLowerCase())}`, "i");
    const hits = blocks.map((b, i) => [b, i]).filter(([b]) => b.t && re.test(b.t.toLowerCase()));
    if (!hits.length) continue;
    // Best first: a block that reads like a definition, then text over captions, then earlier pages.
    const score = ([b]) => (DEF.test(b.t) ? 0 : 2) + (b.k === "p" || b.k === "li" ? 0 : 1) + b.p * 0.01;
    hits.sort((a, b) => score(a) - score(b));
    terms.push({ n, d: hits.slice(0, 3).map(([, i]) => i) });
  }
  return { html, rules: { blocks, terms, formulas, doubts } };
}
