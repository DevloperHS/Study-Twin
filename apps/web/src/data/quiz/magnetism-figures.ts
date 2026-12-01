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
    // A: above, moment up. Labels sit outside the dashed circle.
    arrow(180, 85, 180, 40, 3) + dot(180, 60) + text(194, 44, "A", "start") +
    // B: below, moment down
    arrow(180, 215, 180, 260, 3) + dot(180, 240) + text(194, 266, "B", "start") +
    // C: right, moment up
    arrow(270, 172, 270, 128, 3) + dot(270, 150) + text(286, 156, "C", "start") +
    // D: left, moment to the left
    arrow(112, 150, 68, 150, 3) + dot(90, 150) + text(60, 178, "D") +
    CLOSE
  );
}

/** Lines that start from one point and spread outwards like a star. */
export function radialLinesFigure(): string {
  let s = OPEN(260, 236, "Lines of a field that all start from one point and spread outwards");
  const c = [130, 110];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    s += arrow(c[0] + 14 * Math.cos(a), c[1] + 14 * Math.sin(a), c[0] + 90 * Math.cos(a), c[1] + 90 * Math.sin(a));
  }
  s += dot(c[0], c[1]) + text(c[0], 228, "Sketch of a field");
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
    text(165, 124, "m₁", "start") +
    text(118, 80, "m₂", "start") +
    dot(290, 130) +
    text(290, 118, "P") +
    line(110, 205, 290, 205) +
    text(200, 222, "r") +
    line(110, 198, 110, 212) +
    line(290, 198, 290, 212) +
    CLOSE
  );
}

/** Hemispherical bowl in a uniform field B that is parallel to its axis. Side view; the field lines run through. */
export function bowlFigure(): string {
  let s = OPEN(320, 240, "Hemispherical surface of radius R in a uniform field B parallel to its axis, entering through the flat face");
  s += `<path d="M80 170 A80 80 0 0 1 240 170" fill="none" stroke-width="2.5"/>`;
  s += `<line x1="80" y1="170" x2="240" y2="170" stroke-width="2.5"/>`;
  for (const x of [30, 120, 200, 290]) s += arrow(x, 232, x, 40);
  s += line(160, 170, 240, 170) + dot(160, 170) + text(222, 163, "R") + text(160, 200, "flat face");
  s += text(160, 116, "curved") + text(160, 132, "surface") + text(298, 52, "B", "start");
  return s + CLOSE;
}

/** Circular coil seen end on with an anticlockwise current. */
export function coilEndFigure(): string {
  return (
    OPEN(260, 220, "Circular coil seen from its right end with the current going anticlockwise") +
    `<circle cx="130" cy="100" r="60" fill="none" stroke-width="2"/>` +
    `<path d="M130 40 A60 60 0 0 0 78 70" fill="none" stroke-width="2" marker-end="url(#ah)"/>` +
    text(84, 46, "I", "end") +
    dot(130, 100) +
    text(130, 196, "The coil as seen from end X") +
    CLOSE
  );
}

/** Bar magnet drawn as a box with its S half on the left and its N half on the right. */
const magnet = (x: number, y: number, w: number, h: number) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="white"/>` +
  line(x + w / 2, y, x + w / 2, y + h) +
  text(x + w / 4, y + h / 2 + 5, "S") +
  text(x + (3 * w) / 4, y + h / 2 + 5, "N");

/** A bar magnet with a point X inside it, halfway between the poles. */
export function magnetInsidePointFigure(): string {
  return (
    OPEN(320, 130, "Bar magnet with its south pole on the left, north pole on the right and a point X inside it") +
    magnet(60, 45, 200, 44) +
    dot(130, 67) +
    text(130, 36, "X") +
    line(130, 40, 130, 63) +
    CLOSE
  );
}

/** Bar magnet with its moment m, a compass A on its axis and a compass B on its equatorial line. */
export function compassPositionsFigure(): string {
  const compass = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="12" fill="white"/>` + dot(x, y);
  return (
    OPEN(340, 220, "Bar magnet with moment m, a compass A on its axis and a compass B on its equatorial line") +
    line(20, 80, 330, 80, "5 4") +
    line(130, 20, 130, 210, "5 4") +
    magnet(70, 64, 120, 32) +
    arrow(95, 120, 165, 120) +
    text(172, 125, "m", "start") +
    compass(290, 80) +
    text(290, 60, "A") +
    compass(130, 180) +
    text(150, 185, "B", "start") +
    CLOSE
  );
}

/** A short magnet at O with a point P on its axis and a point Q on its equator, each with its distance. */
export function axisEquatorPointsFigure(axial: string, equatorial: string): string {
  return (
    OPEN(340, 220, `Short magnet at O with moment m, a point P on its axis at ${axial} and a point Q on its equator at ${equatorial}`) +
    line(20, 60, 330, 60, "5 4") +
    line(80, 20, 80, 210, "5 4") +
    `<line x1="62" y1="60" x2="100" y2="60" stroke-width="2" marker-end="url(#ah)"/>` +
    dot(80, 60) +
    text(70, 50, "O", "end") +
    text(98, 50, "m", "start") +
    dot(300, 60) +
    text(300, 48, "P") +
    line(80, 82, 300, 82) + line(80, 76, 80, 88) + line(300, 76, 300, 88) + text(190, 100, axial) +
    dot(80, 170) +
    text(92, 175, "Q", "start") +
    line(124, 60, 124, 170) + line(118, 60, 130, 60) + line(118, 170, 130, 170) + text(132, 120, equatorial, "start") +
    CLOSE
  );
}

/** A short magnet at O and a point P at distance r on a line at angle alpha from the axis. */
export function generalPointFigure(r: string, alpha: number): string {
  const t = (alpha * Math.PI) / 180;
  const O = [100, 180];
  const P = [O[0] + 160 * Math.cos(t), O[1] - 160 * Math.sin(t)];
  return (
    OPEN(340, 210, `Short magnet at O and a point P at ${r} on a line at ${alpha} degrees to its axis`) +
    line(20, O[1], 330, O[1], "5 4") +
    `<line x1="${O[0] - 22}" y1="${O[1]}" x2="${O[0] + 26}" y2="${O[1]}" stroke-width="2" marker-end="url(#ah)"/>` +
    dot(O[0], O[1]) +
    text(O[0] - 4, O[1] + 20, "O", "end") +
    text(O[0] + 30, O[1] + 20, "m", "start") +
    line(O[0], O[1], P[0], P[1]) +
    dot(P[0], P[1]) +
    text(P[0] + 10, P[1] + 4, "P", "start") +
    text(O[0] + 80 * Math.cos(t) - 10, O[1] - 80 * Math.sin(t), r, "end") +
    `<path d="M ${O[0] + 44} ${O[1]} A 44 44 0 0 0 ${(O[0] + 44 * Math.cos(t)).toFixed(1)} ${(O[1] - 44 * Math.sin(t)).toFixed(1)}" fill="none" stroke-width="1"/>` +
    text(O[0] + 58 * Math.cos(t / 2), O[1] - 58 * Math.sin(t / 2) + 5, `α = ${alpha}°`, "start") +
    CLOSE
  );
}

/** A magnet moment m at an angle to a uniform field B, both in the plane of the paper. */
export function magnetInFieldFigure(angle: number, label: string): string {
  const t = (angle * Math.PI) / 180;
  const O = [200, 120];
  const tip = [O[0] + 90 * Math.cos(t), O[1] - 90 * Math.sin(t)];
  let s = OPEN(340, 200, `Magnetic moment m at ${label.replace("°", " degrees")} to a uniform field B, both in the plane of the paper`);
  for (const y of [40, 180]) s += arrow(20, y, 90, y);
  s += text(55, 32, "B");
  s += arrow(O[0], O[1], O[0] + 120, O[1]) + text(O[0] + 126, O[1] + 5, "B", "start");
  s += `<line x1="${O[0]}" y1="${O[1]}" x2="${tip[0].toFixed(1)}" y2="${tip[1].toFixed(1)}" stroke-width="3" marker-end="url(#ah)"/>`;
  s += dot(O[0], O[1]) + text(tip[0] + (angle > 90 ? -10 : 10), tip[1] - 6, "m", angle > 90 ? "end" : "start");
  const half = t / 2;
  s += `<path d="M ${O[0] + 34} ${O[1]} A 34 34 0 0 0 ${(O[0] + 34 * Math.cos(t)).toFixed(1)} ${(O[1] - 34 * Math.sin(t)).toFixed(1)}" fill="none" stroke-width="1"/>`;
  s += text(O[0] + 52 * Math.cos(half), O[1] - 52 * Math.sin(half) + 5, label, angle > 150 ? "middle" : "start");
  return s + CLOSE;
}

/** The six faces of a closed cube, unfolded flat, with the flux leaving each face. One face is unknown. */
export function cubeNetFigure(values: string[]): string {
  const q = 62;
  // Cross-shaped net: one row of four faces and one face above and below the second face.
  const cells: [number, number][] = [[1, 0], [0, 1], [1, 1], [2, 1], [3, 1], [1, 2]];
  let s = OPEN(300, 210, `Six faces of a closed cube laid out flat with the outward flux through each face: ${values.join(", ")}`);
  cells.forEach(([c, r], i) => {
    const x = 26 + c * q;
    const y = 10 + r * q;
    s += `<rect x="${x}" y="${y}" width="${q}" height="${q}" fill="white"/>` + text(x + q / 2, y + q / 2 + 5, values[i]);
  });
  return s + CLOSE;
}

/** Side view of a flat patch with its normal n and a uniform field B at an angle to the normal. */
export function patchFigure(angle: number): string {
  const t = (angle * Math.PI) / 180;
  const O = [100, 160];
  let s = OPEN(340, 200, `Flat patch seen edge on with its normal n and a uniform field B at ${angle} degrees to the normal`);
  s += `<line x1="60" y1="160" x2="300" y2="160" stroke-width="5"/>` + text(300, 184, "patch, area A", "end");
  s += arrow(O[0], O[1], O[0], 30) + text(O[0] - 8, 36, "n", "end");
  for (const dx of [0, 50, 100]) s += arrow(O[0] + dx, O[1], O[0] + dx + 120 * Math.sin(t), O[1] - 120 * Math.cos(t));
  s += text(O[0] + 100 + 120 * Math.sin(t) + 4, O[1] - 120 * Math.cos(t) - 4, "B", "start");
  s += `<path d="M ${O[0]} ${O[1] - 44} A 44 44 0 0 1 ${(O[0] + 44 * Math.sin(t)).toFixed(1)} ${(O[1] - 44 * Math.cos(t)).toFixed(1)}" fill="none" stroke-width="1"/>`;
  s += text(O[0] + 14, O[1] - 52, `${angle}°`, "start");
  return s + CLOSE;
}

/** A sketch of two field lines that cross once, at the point X, with the tangent to each line drawn at X. */
export function crossingLinesFigure(): string {
  // Both curves pass through X = (150, 107.5); the tangents there point along (2, -1) and (2, 1).
  return (
    OPEN(300, 190, "Sketch of two field lines that cross at a point X, with the tangent to each line at X") +
    `<path d="M20 160 Q150 120 280 30" fill="none" stroke-width="2"/>` +
    `<path d="M20 30 Q150 120 280 160" fill="none" stroke-width="2"/>` +
    dot(150, 107.5) +
    text(150, 134, "X") +
    arrow(150, 107.5, 212.6, 76.2) +
    `<line x1="150" y1="107.5" x2="212.6" y2="138.8" stroke-dasharray="4 3" marker-end="url(#ah)"/>` +
    text(222, 100, "tangent 1", "start") +
    text(222, 126, "tangent 2", "start") +
    CLOSE
  );
}

/** A sphere of a material in a uniform field B0 (side view, the field lines drawn outside the sphere). */
export function sphereInFieldFigure(muR: string): string {
  const label = `μ<tspan baseline-shift="sub" font-size="10">r</tspan> = ${muR}`;
  let s = OPEN(320, 190, `A sphere of a material of relative permeability ${muR}, placed in a uniform field B0`);
  for (const y of [30, 60, 130, 160]) s += arrow(20, y, 300, y);
  for (const y of [95]) s += arrow(20, y, 104, y) + arrow(216, y, 300, y);
  s += `<circle cx="160" cy="95" r="52" fill="white" stroke-width="2"/>` + text(160, 100, label);
  s += text(20, 22, "B₀", "start");
  return s + CLOSE;
}

/** Two identical-looking iron bars: the end of bar A is lowered onto the middle of bar B. */
export function twoBarsFigure(): string {
  return (
    OPEN(320, 190, "Bar A held upright with its lower end on the middle of bar B, which lies flat") +
    `<rect x="40" y="130" width="240" height="26" fill="white"/>` +
    text(296, 148, "B", "start") +
    `<rect x="147" y="30" width="26" height="100" fill="white"/>` +
    text(186, 60, "A", "start") +
    text(56, 176, "end") +
    text(264, 176, "end") +
    text(160, 176, "middle") +
    CLOSE
  );
}

/** A bar magnet with a dashed cut across its length; with `both`, a second cut along its length too. */
export function cutMagnetFigure(m: string, both = false): string {
  const label = both
    ? "Bar magnet with cut 1 across its length and cut 2 along its length"
    : `Bar magnet of moment ${m} with a cut across its length into two equal halves`;
  return (
    OPEN(340, 130, label) +
    magnet(40, 40, 240, 40) +
    `<line x1="160" y1="20" x2="160" y2="100" stroke-dasharray="6 4" stroke-width="2"/>` +
    text(160, 16, both ? "cut 1" : "cut") +
    (both ? `<line x1="24" y1="48" x2="296" y2="48" stroke-dasharray="6 4" stroke-width="2"/>` + text(300, 52, "cut 2", "start") : "") +
    (m ? text(160, 120, `m = ${m}`) : "") +
    CLOSE
  );
}
