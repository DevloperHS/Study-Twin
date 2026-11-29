// Flat 2D line figures for the magnetism quiz. Black lines on white, like a printed paper.
const OPEN = (w: number, h: number, label: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}" font-family="serif" font-size="14" fill="black" stroke="black" stroke-width="1.5">` +
  `<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="black" stroke="none"/></marker></defs>`;
const CLOSE = "</svg>";

const text = (x: number, y: number, s: string, anchor = "middle") =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" stroke="none">${s}</text>`;
const arrow = (x1: number, y1: number, x2: number, y2: number, width = 1.5) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${width}" marker-end="url(#ah)"/>`;
const line = (x1: number, y1: number, x2: number, y2: number, dash = "") =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
const dot = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="3"/>`;

/** Needle P at the centre with its moment pointing up. Four positions of a second identical needle Q. */
export function needlesFigure(): string {
  const p = [180, 150];
  return (
    OPEN(360, 300, "Needle P at the centre with moment up and four positions of needle Q with their moments") +
    `<circle cx="${p[0]}" cy="${p[1]}" r="90" fill="none" stroke-dasharray="4 4" stroke-width="1"/>` +
    arrow(180, 175, 180, 125, 3) +
    text(196, 160, "P", "start") +
    // A: above, moment up
    arrow(180, 85, 180, 40, 3) + dot(180, 60) + text(196, 66, "A", "start") +
    // B: below, moment down
    arrow(180, 215, 180, 260, 3) + dot(180, 240) + text(196, 236, "B", "start") +
    // C: right, moment up
    arrow(270, 172, 270, 128, 3) + dot(270, 150) + text(286, 156, "C", "start") +
    // D: left, moment to the left
    arrow(112, 150, 68, 150, 3) + dot(90, 150) + text(90, 134, "D") +
    CLOSE
  );
}

/** Lines that start from one point and spread outwards like a star. */
export function radialLinesFigure(): string {
  let s = OPEN(260, 220, "Lines of a field that all start from one point and spread outwards");
  const c = [130, 110];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    s += arrow(c[0] + 14 * Math.cos(a), c[1] + 14 * Math.sin(a), c[0] + 90 * Math.cos(a), c[1] + 90 * Math.sin(a));
  }
  s += dot(c[0], c[1]) + text(c[0], 214, "Sketch of a field");
  return s + CLOSE;
}

/** Two short magnets at O with moments at right angles. P is on the line of the first one. */
export function crossedMagnetsFigure(): string {
  return (
    OPEN(360, 240, "Two short magnets with moments at right angles at O and a point P on the line of the first moment") +
    line(30, 130, 330, 130, "5 4") +
    arrow(80, 130, 150, 130, 3) +
    arrow(110, 175, 110, 85, 3) +
    dot(110, 130) +
    text(104, 150, "O", "end") +
    text(165, 124, "m", "start") +
    text(118, 80, "m", "start") +
    dot(290, 130) +
    text(290, 118, "P") +
    line(110, 205, 290, 205) +
    text(200, 222, "r") +
    line(110, 198, 110, 212) +
    line(290, 198, 290, 212) +
    CLOSE
  );
}

/** Hemispherical bowl in a uniform field B that is parallel to its axis. Side view. */
export function bowlFigure(): string {
  let s = OPEN(300, 230, "Hemispherical surface of radius R in a uniform field B parallel to its axis");
  s += `<path d="M70 170 A80 80 0 0 1 230 170" fill="none" stroke-width="2"/>`;
  s += line(70, 170, 230, 170);
  for (const x of [105, 150, 195]) s += arrow(x, 220, x, 120);
  s += text(150, 188, "flat face") + line(150, 170, 230, 170) + text(190, 163, "R");
  s += text(250, 205, "B", "start");
  return s + CLOSE;
}

/** Circular coil seen end on with an anticlockwise current. */
export function coilEndFigure(): string {
  return (
    OPEN(260, 220, "Circular coil seen from its right end with the current going anticlockwise") +
    `<circle cx="130" cy="100" r="60" fill="none" stroke-width="2"/>` +
    `<path d="M130 40 A60 60 0 0 0 78 70" fill="none" stroke-width="2" marker-end="url(#ah)"/>` +
    text(130, 100, "I") +
    text(130, 200, "End X: seen from the right") +
    CLOSE
  );
}
