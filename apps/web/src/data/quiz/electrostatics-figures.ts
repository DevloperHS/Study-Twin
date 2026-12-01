// Flat 2D line figures for the electrostatics quiz. Black lines on white, like a printed paper.
// "auto-start-reverse" lets one marker point outwards at both ends of a dimension line.
const OPEN = (w: number, h: number, label: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}" font-family="serif" font-size="14" fill="black" stroke="black" stroke-width="1.5">` +
  `<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="black" stroke="none"/></marker></defs>`;
const CLOSE = "</svg>";

const r1 = (v: number) => Math.round(v * 10) / 10;
const text = (x: number, y: number, s: string, anchor = "middle") =>
  `<text x="${r1(x)}" y="${r1(y)}" text-anchor="${anchor}" stroke="none">${s}</text>`;
const arrow = (x1: number, y1: number, x2: number, y2: number, dash = "") =>
  `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" marker-end="url(#ah)"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
/** A dimension line with an arrowhead at both ends. */
const both = (x1: number, y1: number, x2: number, y2: number) =>
  `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}" stroke-width="1" marker-start="url(#ah)" marker-end="url(#ah)"/>`;
const line = (x1: number, y1: number, x2: number, y2: number, dash = "") =>
  `<line x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
const dot = (x: number, y: number) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="3"/>`;
const charge = (x: number, y: number, sign: "+" | "-") =>
  `<circle cx="${x}" cy="${y}" r="10" fill="white"/>` +
  line(x - 5, y, x + 5, y) +
  (sign === "+" ? line(x, y - 5, x, y + 5) : "");
/** An arc at (cx, cy) from angle a to angle b in degrees, measured counter-clockwise from the +x direction. */
const arc = (cx: number, cy: number, rad: number, a: number, b: number) => {
  const p = (d: number) => `${r1(cx + rad * Math.cos((d * Math.PI) / 180))} ${r1(cy - rad * Math.sin((d * Math.PI) / 180))}`;
  return `<path d="M ${p(a)} A ${rad} ${rad} 0 0 0 ${p(b)}" fill="none" stroke-width="1"/>`;
};

/** Ring seen edge on (a vertical line), axis along the page. Shows one element and its opposite one. */
export function ringFigure(): string {
  return (
    OPEN(330, 210, "Ring seen edge on with two opposite elements and their fields at a point P on the axis") +
    `<line x1="80" y1="30" x2="80" y2="170" stroke-width="5"/>` +
    line(30, 100, 300, 100, "5 4") +
    line(80, 30, 240, 100, "3 3") +
    line(80, 170, 240, 100, "3 3") +
    arrow(240, 100, 292, 123) +
    arrow(240, 100, 292, 77) +
    dot(240, 100) +
    dot(80, 100) +
    text(66, 34, "dq", "end") +
    text(66, 176, "dq", "end") +
    text(70, 118, "O", "end") +
    text(240, 120, "P") +
    text(300, 128, "dE", "start") +
    text(300, 74, "dE'", "start") +
    text(160, 118, "x") +
    text(150, 56, "r", "end") +
    text(70, 70, "R", "end") +
    CLOSE
  );
}

/**
 * Right triangle O, element, P for a ring with radius R and axial distance x. Labels are given by the caller.
 * `ringLabel` names the ring charge; `centreLabel` puts a negative point charge at the centre O.
 */
export function ringTriangleFigure(rLabel: string, xLabel: string, centreLabel = "", ringLabel = ""): string {
  return (
    OPEN(330, 210, "Ring seen edge on with an element, the centre O and the axial point P") +
    `<line x1="70" y1="30" x2="70" y2="170" stroke-width="5"/>` +
    line(30, 170, 290, 170, "5 4") +
    line(70, 30, 250, 170) +
    dot(70, 170) +
    dot(250, 170) +
    (centreLabel ? charge(70, 170, "-") + text(92, 160, centreLabel, "start") : "") +
    text(centreLabel ? 56 : 70, centreLabel ? 196 : 190, "O", centreLabel ? "end" : "middle") +
    text(250, 190, "P") +
    text(80, 110, rLabel, "start") +
    text(160, 188, xLabel) +
    text(60, 28, "dq", "end") +
    (ringLabel ? text(80, 22, ringLabel, "start") : "") +
    arc(250, 170, 35, 142.1, 180) +
    text(205, 160, "θ", "end") +
    CLOSE
  );
}

/** Two rings side by side, each seen edge on with its axial point. Used to compare their fields. */
export function twoRingsFigure(): string {
  const ring = (x0: number, R: number, x: number, name: string, rLabel: string, xLabel: string) => {
    const s = 22; // px per cm
    const top = 150 - R * s;
    return (
      `<line x1="${x0}" y1="${top}" x2="${x0}" y2="150" stroke-width="5"/>` +
      line(x0 - 10, 150, x0 + x * s + 20, 150, "5 4") +
      line(x0, top, x0 + x * s, 150, "3 3") +
      dot(x0, 150) +
      dot(x0 + x * s, 150) +
      text(x0 - 6, (top + 150) / 2 + 5, rLabel, "end") +
      text(x0 + (x * s) / 2, 168, xLabel) +
      text(x0 + x * s, 140, "P", "middle") +
      text(x0 + (x * s) / 2, 196, name)
    );
  };
  return (
    OPEN(340, 210, "Ring A of radius 3 cm with its axial point 4 cm away, and ring B of radius 4 cm with its axial point 3 cm away") +
    ring(48, 3, 4, "Ring A", "3 cm", "4 cm") +
    ring(230, 4, 3, "Ring B", "4 cm", "3 cm") +
    CLOSE
  );
}

/** A dipole with a labelled separation: charges on a line and the distance between them. */
export function dipolePairFigure(minus: string, plus: string, sep: string): string {
  return (
    OPEN(340, 130, `Dipole with charges ${minus} and ${plus} a distance ${sep} apart`) +
    line(40, 60, 300, 60, "5 4") +
    charge(110, 60, "-") +
    charge(230, 60, "+") +
    text(110, 40, minus) +
    text(230, 40, plus) +
    line(110, 76, 110, 104) +
    line(230, 76, 230, 104) +
    both(112, 96, 228, 96) +
    text(170, 120, sep) +
    CLOSE
  );
}

/** Dipole on a line with a point P on the axis (axial) at distance r from the centre O. */
export function dipoleAxialFigure(withDistances = false): string {
  return (
    OPEN(340, 160, "Dipole with a point P on its axial line") +
    line(30, 70, 320, 70, "5 4") +
    charge(120, 70, "-") +
    charge(190, 70, "+") +
    arrow(120, 108, 190, 108) +
    text(198, 113, "p", "start") +
    dot(285, 70) +
    text(285, 56, "P") +
    text(120, 50, "-q") +
    text(190, 50, "+q") +
    (withDistances ? dot(155, 70) + text(155, 92, "O") + line(155, 128, 155, 142) + line(285, 128, 285, 142) + both(157, 135, 283, 135) + text(220, 154, "r") : "") +
    CLOSE
  );
}

/** Dipole with a point S on the equatorial line (perpendicular bisector). */
export function dipoleEquatorialFigure(withDistances = false): string {
  return (
    OPEN(340, 230, "Dipole with a point S on its equatorial line") +
    line(30, 70, 310, 70, "5 4") +
    line(170, 55, 170, 210, "5 4") +
    charge(120, 70, "-") +
    charge(220, 70, "+") +
    arrow(120, 28, 220, 28) +
    text(170, 20, "p") +
    dot(170, 185) +
    text(190, 190, "S", "start") +
    text(105, 94, "-q") +
    text(236, 94, "+q") +
    (withDistances ? line(170, 70, 170, 185) + text(160, 135, "r", "end") + text(184, 62, "O", "start") : "") +
    CLOSE
  );
}

/**
 * A short dipole at O in a uniform external field E₀ drawn as parallel arrows. The point where the net field
 * is asked is on the axial line (P) or on the equatorial line (S), at an unknown distance r.
 */
export function dipoleInFieldFigure(line_: "axial" | "equatorial", fieldAlongP: boolean): string {
  const ext = (y: number) => (fieldAlongP ? arrow(30, y, 95, y) : arrow(95, y, 30, y));
  const label = `Short dipole at O in a uniform external field E0 ${fieldAlongP ? "along" : "opposite to"} its moment p, with the point ${line_ === "axial" ? "P on the axial line" : "S on the equatorial line"}`;
  let out = OPEN(340, 200, label);
  out += ext(40) + ext(100) + ext(160) + text(62, 30, "E₀");
  out += line(120, 100, 320, 100, "5 4");
  out += `<line x1="150" y1="100" x2="200" y2="100" stroke-width="2" marker-end="url(#ah)"/>`;
  out += dot(175, 100) + text(168, 120, "O", "end") + text(205, 92, "p", "start");
  if (line_ === "axial") {
    out += dot(300, 100) + text(300, 88, "P") + line(175, 140, 300, 140) + line(175, 134, 175, 146) + line(300, 134, 300, 146) + text(238, 158, "r");
  } else {
    out += line(175, 20, 175, 190, "5 4") + dot(175, 30) + text(185, 34, "S", "start") + text(165, 66, "r", "end");
  }
  return out + CLOSE;
}

/** Dipole moment p at an angle to a uniform field E. Both lie in the plane of the paper. */
export function torqueDirectionFigure(angle = 60, label = "60°"): string {
  const t = (angle * Math.PI) / 180;
  const tip = [150 + 120 * Math.cos(t), 150 - 120 * Math.sin(t)];
  return (
    OPEN(320, 190, `Dipole moment p at ${label.replace("°", " degrees")} to a uniform field E, both in the plane of the paper`) +
    arrow(30, 150, 120, 150) +
    arrow(30, 125, 120, 125) +
    arrow(30, 175, 120, 175) +
    text(75, 118, "E", "middle") +
    arrow(150, 150, 280, 150) +
    `<line x1="150" y1="150" x2="${r1(tip[0])}" y2="${r1(tip[1])}" stroke-width="3" marker-end="url(#ah)"/>` +
    arc(150, 150, 40, 0, angle) +
    text(150 + 56 * Math.cos(t / 2), 150 - 56 * Math.sin(t / 2) + 5, label, "start") +
    text(tip[0] + 10, tip[1] + 4, "p", "start") +
    text(286, 154, "E", "start") +
    CLOSE
  );
}

/** Dipole at an angle to E with the two forces drawn, and the distance between their lines of action. */
export function couplesFigure(angleLabel = "60°"): string {
  return (
    OPEN(400, 200, `Dipole at ${angleLabel.replace("°", " degrees")} to a uniform field with equal and opposite forces on its charges`) +
    line(125, 143, 230, 143, "4 3") +
    arc(125, 143, 30, 0, 60) +
    text(160, 128, angleLabel, "start") +
    `<line x1="125" y1="143" x2="175" y2="57" stroke-width="3"/>` +
    charge(175, 57, "+") +
    charge(125, 143, "-") +
    arrow(189, 57, 260, 57) +
    arrow(111, 143, 40, 143) +
    text(262, 50, "qE", "start") +
    text(40, 164, "qE", "start") +
    line(270, 57, 316, 57, "2 3") +
    line(240, 143, 316, 143, "2 3") +
    both(306, 59, 306, 141) +
    text(314, 104, "2a sinθ", "start") +
    arrow(30, 100, 90, 100) +
    text(30, 92, "E", "start") +
    CLOSE
  );
}

/** Parallel plates with the Gaussian pillbox: one cap in the metal, one cap in the gap. */
export function pillboxFigure(): string {
  return (
    OPEN(360, 210, "Parallel plate capacitor with a Gaussian pillbox: one cap inside the top plate, one cap in the gap") +
    `<rect x="40" y="40" width="210" height="22" fill="white"/>` +
    `<rect x="40" y="160" width="210" height="22" fill="white"/>` +
    text(32, 56, "+Q", "end") +
    text(32, 176, "-Q", "end") +
    arrow(70, 66, 70, 156) +
    arrow(110, 66, 110, 156) +
    arrow(150, 66, 150, 156) +
    `<rect x="180" y="48" width="52" height="40" fill="none" stroke-dasharray="5 3"/>` +
    arrow(206, 92, 206, 130) +
    text(214, 126, "E", "start") +
    line(232, 50, 262, 30) +
    text(266, 34, "cap in metal", "start") +
    line(232, 88, 262, 110) +
    text(266, 114, "cap in gap", "start") +
    CLOSE
  );
}

/** Parallel-plate capacitor in side view with the plate area, the gap and (optionally) a dielectric or the field. */
export function capacitorFigure(o: { area: string; gap: string; fill?: string; field?: string }): string {
  let out = OPEN(370, 200, `Parallel plate capacitor, plate area ${o.area}, gap ${o.gap}${o.fill ? `, gap filled with a dielectric ${o.fill}` : ""}${o.field ? `, field ${o.field} in the gap` : ""}`);
  out += `<rect x="40" y="50" width="210" height="14" fill="white"/>` + `<rect x="40" y="136" width="210" height="14" fill="white"/>`;
  out += text(145, 40, `area of each plate ${o.area}`);
  out += text(258, 62, "+", "start") + text(258, 148, "−", "start");
  // A gap given as a symbol is printed as it is; a value is printed as "d = value".
  const gap = /^[a-z]$/i.test(o.gap) ? o.gap : `d = ${o.gap}`;
  out += line(272, 64, 300, 64) + line(272, 136, 300, 136) + both(290, 66, 290, 134) + text(298, 105, gap, "start");
  if (o.fill) out += `<rect x="40" y="64" width="210" height="72" fill="white" stroke-dasharray="2 3"/>` + text(145, 105, o.fill);
  if (o.field) {
    for (const x of [55, 85, 205, 235]) out += arrow(x, 68, x, 132);
    out += text(145, 105, o.field);
  }
  out += text(145, 180, "side view");
  return out + CLOSE;
}

/** A closed surface (dashed) with one charge inside and one charge outside. */
export function gaussSurfaceFigure(inside: string, outside: string): string {
  return (
    OPEN(340, 180, `Closed surface with a charge ${inside} inside and a charge ${outside} outside`) +
    `<ellipse cx="130" cy="90" rx="100" ry="66" fill="none" stroke-dasharray="6 4"/>` +
    `<circle cx="130" cy="90" r="5"/>` +
    text(130, 115, inside) +
    `<circle cx="285" cy="70" r="5"/>` +
    text(285, 95, outside) +
    text(130, 174, "closed surface") +
    CLOSE
  );
}
