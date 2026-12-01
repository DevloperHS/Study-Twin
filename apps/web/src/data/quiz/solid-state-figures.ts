// Flat 2D line figures for the solid state quiz. Black lines on white, like a printed paper.
// Unit cells are drawn as a line cube in the usual textbook oblique view: front face square, depth edges slanted.
const OPEN = (w: number, h: number, label: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}" font-family="serif" font-size="14" fill="black" stroke="black" stroke-width="1.5">` +
  `<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="black" stroke="none"/></marker></defs>`;
const CLOSE = "</svg>";

const r1 = (v: number) => Math.round(v * 10) / 10;
const text = (x: number, y: number, s: string, anchor = "middle", size = 0) =>
  `<text x="${r1(x)}" y="${r1(y)}" text-anchor="${anchor}" stroke="none"${size ? ` font-size="${size}"` : ""}>${s}</text>`;
const line = (x1: number, y1: number, x2: number, y2: number, extra = "") =>
  `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}"${extra}/>`;
const dashed = (x1: number, y1: number, x2: number, y2: number) => line(x1, y1, x2, y2, ` stroke-dasharray="4 3" stroke-width="1"`);
const arrow = (x1: number, y1: number, x2: number, y2: number) =>
  `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" marker-end="url(#ah)"/>`;
const both = (x1: number, y1: number, x2: number, y2: number) =>
  `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke-width="1" marker-start="url(#ah)" marker-end="url(#ah)"/>`;
const circle = (x: number, y: number, r: number, fill = "white", extra = "") =>
  `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r}" fill="${fill}"${extra}/>`;

/** Oblique view of a cube: point (i, j, k) with i to the right, j up and k into the page, each from 0 to 1. */
function cube(x0: number, y0: number, s: number) {
  const dx = 0.42 * s;
  const dy = -0.32 * s;
  const P = (i: number, j: number, k: number) => [x0 + i * s + k * dx, y0 - j * s + k * dy];
  const corners: [number, number, number][] = [];
  for (const i of [0, 1]) for (const j of [0, 1]) for (const k of [0, 1]) corners.push([i, j, k]);
  let edges = "";
  for (const a of corners)
    for (const b of corners) {
      const diff = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
      if (diff !== 1 || a.join() > b.join()) continue;
      // The three edges that meet at the back bottom left corner are hidden, so they are dashed.
      const hidden = [a, b].some((c) => c[0] === 0 && c[1] === 0 && c[2] === 1);
      const [p, q] = [P(...a), P(...b)];
      edges += hidden ? dashed(p[0], p[1], q[0], q[1]) : line(p[0], p[1], q[0], q[1]);
    }
  return { P, edges, corners };
}

export type CellAtoms = {
  /** Mark for the corner atoms: "open" (white circle) or "filled" (black circle). */
  corners: "open" | "filled";
  body?: "open" | "filled";
  faces?: "open" | "filled";
  edges?: "open" | "filled";
  /** A legend under the cell: an open circle with its meaning, then a filled circle with its meaning. */
  legend?: [string, string];
  label: string;
};

/** A cubic unit cell with atoms at the corners and, if asked, at the body centre, face centres or edge centres. */
export function unitCellFigure(o: CellAtoms): string {
  const { P, edges } = cube(80, 190, 130);
  const atoms: { at: number[]; kind: "open" | "filled" }[] = [];
  for (const i of [0, 1]) for (const j of [0, 1]) for (const k of [0, 1]) atoms.push({ at: [i, j, k], kind: o.corners });
  if (o.body) atoms.push({ at: [0.5, 0.5, 0.5], kind: o.body });
  if (o.faces)
    for (const f of [[0.5, 0.5, 0], [0.5, 0.5, 1], [0, 0.5, 0.5], [1, 0.5, 0.5], [0.5, 0, 0.5], [0.5, 1, 0.5]]) atoms.push({ at: f, kind: o.faces });
  if (o.edges)
    for (const a of [0, 1])
      for (const b of [0, 1]) {
        atoms.push({ at: [0.5, a, b], kind: o.edges }, { at: [a, 0.5, b], kind: o.edges }, { at: [a, b, 0.5], kind: o.edges });
      }
  // Back atoms first, so the front ones are drawn over them.
  atoms.sort((u, v) => v.at[2] - u.at[2]);
  let out = OPEN(340, o.legend ? 250 : 220, o.label) + edges;
  for (const a of atoms) {
    const [x, y] = P(a.at[0], a.at[1], a.at[2]);
    out += circle(x, y, 8, a.kind === "filled" ? "black" : "white");
  }
  if (o.legend) {
    out += circle(40, 235, 7) + text(52, 240, o.legend[0], "start", 13);
    out += circle(190, 235, 7, "black") + text(202, 240, o.legend[1], "start", 13);
  }
  return out + CLOSE;
}

/** Two arrangements of particles side by side: X with long-range order, Y with only short-range order. */
export function orderFigure(): string {
  let out = OPEN(340, 190, "Two arrangements of particles: X is a regular repeating pattern, Y has the same near neighbours but no repeating pattern");
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) out += circle(30 + i * 28, 30 + j * 28, 7);
  // Y: the same particles, each moved by a fixed but irregular amount.
  const jit = [[3, -4], [-5, 2], [4, 5], [-2, -6], [6, 1], [-6, 4], [2, -3], [5, -5], [-4, 6], [1, 4], [-3, -2], [6, -1], [-5, -5], [3, 6], [-1, 3], [4, -6], [-6, -1], [2, 5], [5, 3], [-3, -4], [0, 6], [-5, 1], [6, -4], [-2, 2], [3, -1]];
  let n = 0;
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
    const [a, b] = jit[n++];
    out += circle(195 + i * 28 + a + (j % 2) * 5, 30 + j * 28 + b, 7);
  }
  out += text(86, 178, "X") + text(255, 178, "Y");
  return out + CLOSE;
}

/** One layer of touching spheres, packed square or hexagonal, with one sphere marked by a dot. */
export function layerFigure(kind: "square" | "hexagonal"): string {
  const r = 20;
  let out = OPEN(300, 200, `One layer of touching spheres in ${kind} close packing, with the middle sphere marked`);
  const rows = 4;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < 6; i++) {
      const x = 40 + i * 2 * r + (kind === "hexagonal" && j % 2 ? r : 0);
      const y = 40 + j * (kind === "hexagonal" ? Math.sqrt(3) * r : 2 * r);
      out += circle(x, y, r);
    }
  // Mark the sphere in row 1, column 2 (or 3).
  const mx = kind === "hexagonal" ? 40 + 2 * 2 * r + r : 40 + 3 * 2 * r;
  const my = kind === "hexagonal" ? 40 + Math.sqrt(3) * r : 40 + 2 * r;
  out += circle(mx, my, 5, "black") + circle(mx, my, r, "none", ` stroke-width="3"`);
  return out + CLOSE;
}

/** Cross-section through an octahedral void: four touching spheres of radius R round a small sphere of radius r. */
export function octahedralSectionFigure(): string {
  const R = 50;
  const c = [150, 112];
  const d = R; // the four centres sit at (±R, ±R) from the void centre
  const rr = (Math.SQRT2 - 1) * R;
  let out = OPEN(300, 230, "Four touching spheres of radius R seen in a square cross-section, with the small sphere of radius r that fits the void at the centre");
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) out += circle(c[0] + sx * d, c[1] + sy * d, R);
  out += circle(c[0], c[1], rr, "white", ` stroke-width="2"`);
  out += dashed(c[0] - d, c[1] - d, c[0] + d, c[1] + d);
  out += line(c[0] + d, c[1] - d, c[0] + d + R * 0.7071, c[1] - d - R * 0.7071) + text(c[0] + d + 0.35 * R + 8, c[1] - d - 0.35 * R + 16, "R", "start");
  out += line(c[0], c[1], c[0] + rr, c[1]) + text(c[0] + rr / 2, c[1] - 4, "r");
  return out + CLOSE;
}

/** A cube with its face diagonal b and body diagonal c drawn from one corner, edge a. */
export function diagonalsFigure(): string {
  const { P, edges } = cube(80, 190, 130);
  const O = P(0, 0, 0);
  const F = P(1, 0, 1);
  const G = P(1, 1, 1);
  let out = OPEN(340, 220, "Cube of edge a with the face diagonal b on the bottom face and the body diagonal c from the same corner") + edges;
  out += line(O[0], O[1], F[0], F[1], ` stroke-width="2.5"`) + line(O[0], O[1], G[0], G[1], ` stroke-width="2.5"`) + line(F[0], F[1], G[0], G[1], ` stroke-width="2.5"`);
  out += text((O[0] + F[0]) / 2 + 4, (O[1] + F[1]) / 2 + 18, "b") + text((O[0] + G[0]) / 2 - 8, (O[1] + G[1]) / 2 - 4, "c", "end");
  out += text((P(0, 0, 0)[0] + P(1, 0, 0)[0]) / 2, O[1] + 20, "a") + text(F[0] + 10, (F[1] + G[1]) / 2, "a", "start");
  return out + CLOSE;
}

/** One face of an fcc cell: corner atoms and the face-centre atom touch along the face diagonal. */
export function fccFaceFigure(): string {
  const a = 170;
  const x0 = 70;
  const y0 = 25;
  const r = (a * Math.SQRT2) / 4;
  let out = OPEN(330, 250, "One face of a face-centred cubic cell of edge a: the corner atoms and the face-centre atom touch along the face diagonal");
  out += `<rect x="${x0}" y="${y0}" width="${a}" height="${a}" fill="none"/>`;
  // Quarter circles of the corner atoms that lie inside the face, and the whole face-centre atom.
  const q = (cx: number, cy: number, sx: number, sy: number) =>
    `<path d="M ${r1(cx + sx * r)} ${cy} A ${r1(r)} ${r1(r)} 0 0 ${sx * sy > 0 ? 1 : 0} ${cx} ${r1(cy + sy * r)}" fill="none"/>`;
  out += q(x0, y0, 1, 1) + q(x0 + a, y0, -1, 1) + q(x0, y0 + a, 1, -1) + q(x0 + a, y0 + a, -1, -1);
  out += circle(x0 + a / 2, y0 + a / 2, r1(r), "none");
  out += line(x0, y0 + a, x0 + a, y0, ` stroke-dasharray="5 3"`);
  out += text(x0 + a / 2, y0 + a + 20, "a") + text(x0 - 10, y0 + a / 2, "a", "end");
  out += text(x0 + a / 2, y0 + a + 42, "dashed line: face diagonal", "middle", 13);
  return out + CLOSE;
}

/** A square piece of an ionic crystal: small circles are cations (+), big circles are anions (-). */
export function defectFigure(kind: "frenkel" | "schottky" | "f-centre"): string {
  const names = { frenkel: "one cation has left its site and sits between the sites", schottky: "one cation site and one anion site are empty", "f-centre": "one anion site is empty and holds an electron" };
  let out = OPEN(300, 230, `Piece of an ionic crystal with cations and anions in which ${names[kind]}`);
  const s = 48;
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 5; i++) {
      const x = 50 + i * s;
      const y = 40 + j * s;
      const cation = (i + j) % 2 === 0;
      const empty =
        (kind === "frenkel" && i === 2 && j === 1) ||
        (kind === "schottky" && ((i === 1 && j === 1) || (i === 3 && j === 2))) ||
        (kind === "f-centre" && i === 1 && j === 2);
      if (empty) {
        out += circle(x, y, cation ? 11 : 18, "white", ` stroke-dasharray="3 3"`);
        if (kind === "f-centre") out += text(x, y + 5, "e⁻", "middle", 13);
        continue;
      }
      out += circle(x, y, cation ? 11 : 18) + text(x, y + 5, cation ? "+" : "−", "middle", cation ? 13 : 15);
    }
  // Frenkel: the cation that left sits in the gap between four ions.
  if (kind === "frenkel") out += circle(50 + 2.5 * s, 40 + 1.5 * s, 11) + text(50 + 2.5 * s, 40 + 1.5 * s + 5, "+", "middle", 13);
  return out + CLOSE;
}

/** Three band pictures side by side. Shaded boxes are filled bands, open boxes are empty bands. */
export function bandsFigure(): string {
  let out = OPEN(340, 240, "Three band diagrams: P has a partly filled band; Q has a large gap between a filled band and an empty band; R has a small gap");
  const base = 140; // top of the filled band
  const col = (x: number, name: string, gap: number | null) => {
    let s = "";
    if (gap === null) {
      s += `<rect x="${x}" y="${base - 70}" width="70" height="130" fill="white"/>` + `<rect x="${x}" y="${base}" width="70" height="60" fill="#bbb"/>`;
    } else {
      const top = base - gap;
      s += `<rect x="${x}" y="${top - 40}" width="70" height="40" fill="white"/>`;
      s += `<rect x="${x}" y="${base}" width="70" height="60" fill="#bbb"/>`;
      s += both(x + 80, top, x + 80, base);
    }
    return s + text(x + 35, 225, name);
  };
  out += col(20, "P", null) + col(130, "Q", 50) + col(240, "R", 10);
  out += text(170, 24, "shaded = filled band, white = empty band", "middle", 12);
  return out + CLOSE;
}

/** Arrows for the magnetic moments of the domains in a solid. */
export function momentsFigure(pattern: ("up" | "down")[]): string {
  const ups = pattern.filter((p) => p === "up").length;
  let out = OPEN(340, 130, `Magnetic moments of the domains in a solid: ${ups} point up and ${pattern.length - ups} point down`);
  pattern.forEach((p, i) => {
    const x = 40 + i * (260 / (pattern.length - 1));
    out += p === "up" ? arrow(x, 100, x, 30) : arrow(x, 30, x, 100);
  });
  return out + CLOSE;
}

/** Silicon atoms in a flat square net with one dopant atom; each line is a shared electron pair. */
export function dopingFigure(): string {
  let out = OPEN(320, 230, "Flat net of silicon atoms with one boron atom; one bond next to the boron atom lacks an electron, shown as an open circle");
  const s = 70;
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 4; i++) {
      const x = 55 + i * s;
      const y = 45 + j * s;
      // Each bond is a pair of lines, except the bond right of the dopant, which has only one electron.
      if (i < 3) out += line(x + 16, y - 3, x + s - 16, y - 3) + (i === 1 && j === 1 ? "" : line(x + 16, y + 3, x + s - 16, y + 3));
      if (j < 2) out += line(x - 3, y + 16, x - 3, y + s - 16) + line(x + 3, y + 16, x + 3, y + s - 16);
    }
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 4; i++) {
      const x = 55 + i * s;
      const y = 45 + j * s;
      const dopant = i === 1 && j === 1;
      out += circle(x, y, 15, dopant ? "black" : "white") + text(x, y + 5, dopant ? "B" : "Si", "middle", 12).replace('stroke="none"', `stroke="none"${dopant ? ' fill="white"' : ""}`);
    }
  // The bond to the right of B has one electron missing: one line and an open circle.
  out += circle(55 + 1.5 * s, 45 + s + 3, 4, "white");
  return out + CLOSE;
}
