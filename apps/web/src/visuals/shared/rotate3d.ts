// Rotation state of a 3D view. Yaw and pitch are plain accumulated degrees and are never clamped,
// so the student can turn the model all the way round (360 degrees and more) by drag or by arrow keys.
export type Rotation = { yaw: number; pitch: number };

export const INITIAL_ROTATION: Rotation = { yaw: 0, pitch: 0 };
export const DRAG_DEG_PER_PX = 0.5;
export const KEY_STEP_DEG = 15;

export function applyDrag(r: Rotation, dx: number, dy: number): Rotation {
  return { yaw: r.yaw + dx * DRAG_DEG_PER_PX, pitch: r.pitch + dy * DRAG_DEG_PER_PX };
}

export function applyKey(r: Rotation, key: string): Rotation | null {
  switch (key) {
    case "ArrowRight": return { ...r, yaw: r.yaw + KEY_STEP_DEG };
    case "ArrowLeft": return { ...r, yaw: r.yaw - KEY_STEP_DEG };
    case "ArrowUp": return { ...r, pitch: r.pitch - KEY_STEP_DEG };
    case "ArrowDown": return { ...r, pitch: r.pitch + KEY_STEP_DEG };
    default: return null;
  }
}

export function isFullTurn(r: Rotation): boolean {
  const whole = (d: number) => Math.abs(d % 360) < 1e-9;
  return whole(r.yaw) && whole(r.pitch) && (r.yaw !== 0 || r.pitch !== 0);
}
