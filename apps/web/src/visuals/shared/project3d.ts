// Turns 3D points into 2D screen points for the SVG 3D view: rotate (yaw about the vertical axis, then pitch
// about the horizontal axis), then a mild perspective. Pure, so it is tested without a browser.
import type { Rotation } from "./rotate3d";

export type P3 = { x: number; y: number; z: number };
export type Projected = { sx: number; sy: number; depth: number; scale: number };

const RAD = Math.PI / 180;

export function rotate(p: P3, r: Rotation): P3 {
  const cy = Math.cos(r.yaw * RAD), sy = Math.sin(r.yaw * RAD);
  const cp = Math.cos(r.pitch * RAD), sp = Math.sin(r.pitch * RAD);
  const x1 = p.x * cy + p.z * sy;
  const z1 = -p.x * sy + p.z * cy;
  return { x: x1, y: p.y * cp - z1 * sp, z: p.y * sp + z1 * cp };
}

/**
 * `extent` is the model's radius; `half` is half the drawing size in px. A point nearer the viewer (bigger z)
 * is drawn a little bigger and later (on top).
 */
export function project(p: P3, r: Rotation, extent: number, half: number): Projected {
  const q = rotate(p, r);
  const d = 4 * extent; // camera distance
  const scale = d / (d - q.z);
  const k = (half * 0.78) / extent;
  return { sx: half + q.x * scale * k, sy: half - q.y * scale * k, depth: q.z, scale };
}
