// Flat 2D line figures for the electrostatics quiz. Black lines on white, like a printed paper.
const OPEN = (w: number, h: number, label: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}" font-family="serif" font-size="14" fill="black" stroke="black" stroke-width="1.5">` +
  `<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="black" stroke="none"/></marker></defs>`;
const CLOSE = "</svg>";

const text = (x: number, y: number, s: string, anchor = "middle") =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" stroke="none">${s}</text>`;
const arrow = (x1: number, y1: number, x2: number, y2: number, dash = "") =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-end="url(#ah)"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
const line = (x1: number, y1: number, x2: number, y2: number, dash = "") =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
const charge = (x: number, y: number, sign: "+" | "-") =>
  `<circle cx="${x}" cy="${y}" r="10" fill="white"/>` +
  line(x - 5, y, x + 5, y) +
  (sign === "+" ? line(x, y - 5, x, y + 5) : "");

/** Ring seen edge on (a vertical line), axis along the page. Shows one element and its opposite one. */
export function ringFigure(): string {
  return (
    OPEN(330, 210, "Ring seen edge on with two opposite elements and their fields at a point P on the axis") +
    line(80, 30, 80, 170) +
    `<line x1="80" y1="30" x2="80" y2="170" stroke-width="5"/>` +
    line(30, 100, 300, 100, "5 4") +
    line(80, 30, 240, 100, "3 3") +
    line(80, 170, 240, 100, "3 3") +
    arrow(240, 100, 292, 123) +
    arrow(240, 100, 292, 77) +
    `<circle cx="240" cy="100" r="3"/>` +
    `<circle cx="80" cy="100" r="3"/>` +
    text(66, 34, "dq", "end") +
    text(66, 176, "dq", "end") +
    text(80, 120, "O") +
    text(240, 120, "P") +
    text(300, 128, "dE", "start") +
    text(300, 74, "dE'", "start") +
    text(160, 108, "x") +
    text(150, 56, "r", "end") +
    text(70, 70, "R", "end") +
    CLOSE
  );
}

/** Right triangle O, element, P for a ring with radius R and axial distance x. Labels are given by the caller. */
export function ringTriangleFigure(rLabel: string, xLabel: string, centreLabel = ""): string {
  return (
    OPEN(330, 210, "Ring seen edge on with an element, the centre O and the axial point P") +
    `<line x1="70" y1="30" x2="70" y2="170" stroke-width="5"/>` +
    line(30, 170, 290, 170, "5 4") +
    line(70, 30, 70, 170, "") +
    line(70, 30, 250, 170) +
    `<circle cx="70" cy="170" r="3"/>` +
    `<circle cx="250" cy="170" r="3"/>` +
    (centreLabel ? charge(70, 170, "-") + text(94, 158, centreLabel, "start") : "") +
    text(70, 190, "O") +
    text(250, 190, "P") +
    text(56, 105, rLabel, "end") +
    text(160, 188, xLabel) +
    text(60, 28, "dq", "end") +
    `<path d="M215 170 A35 35 0 0 0 220 147" fill="none"/>` +
    text(205, 160, "θ", "end") +
    CLOSE
  );
}

/** Dipole on a line with a point P on the axis (axial) at distance r from the centre. */
export function dipoleAxialFigure(withDistances = false): string {
  return (
    OPEN(340, 150, "Dipole with a point P on its axial line") +
    line(30, 70, 320, 70, "5 4") +
    charge(120, 70, "-") +
    charge(190, 70, "+") +
    arrow(120, 105, 190, 105) +
    text(155, 126, "p") +
    `<circle cx="285" cy="70" r="3"/>` +
    text(285, 56, "P") +
    text(120, 50, "-q") +
    text(190, 50, "+q") +
    (withDistances
      ? line(155, 135, 285, 135) + text(220, 148, "r") + text(155, 88, "O")
      : "") +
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
    `<circle cx="170" cy="185" r="3"/>` +
    text(190, 190, "S", "start") +
    text(105, 94, "-q") +
    text(236, 94, "+q") +
    (withDistances ? line(170, 70, 170, 185) + text(160, 135, "r", "end") + text(184, 62, "O") : "") +
    CLOSE
  );
}

/** Dipole p at 60 degrees from a uniform field E. Both lie in the plane of the paper. */
export function torqueDirectionFigure(): string {
  return (
    OPEN(320, 190, "Dipole moment p at 60 degrees to a uniform field E, both in the plane of the paper") +
    arrow(30, 150, 120, 150) +
    arrow(30, 125, 120, 125) +
    arrow(30, 175, 120, 175) +
    text(75, 118, "E", "middle") +
    `<line x1="150" y1="150" x2="270" y2="150" marker-end="url(#ah)"/>` +
    `<line x1="150" y1="150" x2="210" y2="46" stroke-width="3" marker-end="url(#ah)"/>` +
    `<path d="M190 150 A40 40 0 0 0 170 115" fill="none"/>` +
    text(200, 140, "60°", "start") +
    text(222, 52, "p", "start") +
    text(275, 154, "E", "start") +
    CLOSE
  );
}

/** Dipole at 60 degrees to E with the two forces drawn. */
export function couplesFigure(): string {
  return (
    OPEN(400, 200, "Dipole at 60 degrees to a uniform field with equal and opposite forces on its charges") +
    `<line x1="125" y1="143" x2="175" y2="57" stroke-width="3"/>` +
    line(60, 100, 120, 100) +
    charge(175, 57, "+") +
    charge(125, 143, "-") +
    arrow(189, 57, 260, 57) +
    arrow(111, 143, 40, 143) +
    text(262, 50, "qE", "start") +
    text(40, 164, "qE", "start") +
    `<line x1="300" y1="57" x2="300" y2="143" marker-start="url(#ah)" marker-end="url(#ah)"/>` +
    text(308, 104, "2a sinθ", "start") +
    arrow(60, 100, 120, 100) +
    text(60, 92, "E", "start") +
    CLOSE
  );
}

/** Parallel plates with the Gaussian pillbox: one cap in the metal, one cap in the gap. */
export function pillboxFigure(): string {
  return (
    OPEN(340, 220, "Parallel plate capacitor with a Gaussian pillbox around part of the top plate") +
    `<rect x="40" y="40" width="260" height="22" fill="white"/>` +
    `<rect x="40" y="160" width="260" height="22" fill="white"/>` +
    text(320, 56, "+Q", "middle") +
    text(320, 176, "-Q", "middle") +
    arrow(80, 66, 80, 156) +
    arrow(140, 66, 140, 156) +
    arrow(250, 66, 250, 156) +
    `<rect x="170" y="48" width="52" height="40" fill="none" stroke-dasharray="5 3"/>` +
    arrow(196, 70, 196, 112) +
    text(196, 128, "E") +
    text(196, 30, "ΔA (in metal)") +
    text(196, 146, "ΔA (in gap)") +
    CLOSE
  );
}
