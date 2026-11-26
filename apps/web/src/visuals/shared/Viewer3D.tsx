"use client";
// A rotatable 3D view used by the molecule viewer and the 3D concept map.
// three.js is loaded only when this component mounts (dynamic import), so it is never in a first-screen bundle.
// It draws only when something changes (no animation loop), so it is cheap on a phone.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Action } from "../report";
import { applyDrag, applyKey, INITIAL_ROTATION, KEY_STEP_DEG, type Rotation } from "./rotate3d";
import { Btn, Row } from "../ui";

export type Item3D = { id: string; x: number; y: number; z: number; r: number; tone: "dark" | "mid" | "light" };

type Api = { apply: (r: Rotation) => string; pick: (nx: number, ny: number) => string | null; select: (id: string | null) => void; dispose: () => void };

const TONE = { dark: 0x111111, mid: 0x777777, light: 0xdddddd } as const;

type Props = {
  items: Item3D[];
  bonds: [string, string][];
  ariaLabel: string;
  describedBy?: string;
  selected?: string | null;
  onPick?: (id: string) => void;
  onInteract?: (a: Action) => void;
  onFail?: () => void;
};

export function Viewer3D({ items, bonds, ariaLabel, describedBy, selected = null, onPick, onInteract, onFail }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const api = useRef<Api | null>(null);
  const rot = useRef<Rotation>(INITIAL_ROTATION);
  const [rotation, setRotation] = useState<Rotation>(INITIAL_ROTATION);
  const [ready, setReady] = useState(false);
  const [quat, setQuat] = useState("");
  const drag = useRef<{ x: number; y: number; moved: number; t: number } | null>(null);

  const set = useCallback((r: Rotation) => {
    rot.current = r;
    setRotation(r);
    if (api.current) setQuat(api.current.apply(r));
  }, []);

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const THREE = await import("three");
        if (dead || !canvas.current || !wrap.current) return;
        const renderer = new THREE.WebGLRenderer({ canvas: canvas.current, antialias: true, alpha: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
        scene.add(new THREE.AmbientLight(0xffffff, 1.6));
        const sun = new THREE.DirectionalLight(0xffffff, 2.2);
        sun.position.set(3, 5, 6);
        scene.add(sun);
        const group = new THREE.Group();
        group.rotation.order = "YXZ";
        scene.add(group);
        const extent = Math.max(1, ...items.map((i) => Math.hypot(i.x, i.y, i.z) + i.r));
        const k = 1.6 / extent; // fit the model in a sphere of radius 1.6
        const meshes = new Map<string, import("three").Mesh>();
        for (const it of items) {
          const m = new THREE.Mesh(new THREE.SphereGeometry(it.r * k, 24, 16), new THREE.MeshStandardMaterial({ color: TONE[it.tone], roughness: 0.55 }));
          m.position.set(it.x * k, it.y * k, it.z * k);
          m.userData.id = it.id;
          group.add(m);
          meshes.set(it.id, m);
        }
        const byId = new Map(items.map((i) => [i.id, i]));
        for (const [a, b] of bonds) {
          const p = byId.get(a);
          const q = byId.get(b);
          if (!p || !q) continue;
          const from = new THREE.Vector3(p.x, p.y, p.z).multiplyScalar(k);
          const to = new THREE.Vector3(q.x, q.y, q.z).multiplyScalar(k);
          const len = from.distanceTo(to);
          const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 8), new THREE.MeshStandardMaterial({ color: 0x444444 }));
          cyl.position.copy(from).add(to).multiplyScalar(0.5);
          cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
          group.add(cyl);
        }
        camera.position.set(0, 0, 5.2);
        const ray = new THREE.Raycaster();
        let selectedId: string | null = null;

        const size = () => {
          const w = wrap.current!.clientWidth;
          const h = canvas.current!.clientHeight;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
        };
        const draw = () => renderer.render(scene, camera);
        const a: Api = {
          apply(r) {
            group.rotation.set((r.pitch * Math.PI) / 180, (r.yaw * Math.PI) / 180, 0);
            draw();
            const q = group.quaternion;
            // q and -q are the same turn: show the one with w >= 0 so a full 360 degrees reads exactly as the start
            const s = q.w < 0 ? -1 : 1;
            return [q.x, q.y, q.z, q.w].map((n) => (n * s).toFixed(3).replace(/^-0.000$/, "0.000")).join(",");
          },
          pick(nx, ny) {
            ray.setFromCamera(new THREE.Vector2(nx, ny), camera);
            const hit = ray.intersectObjects([...meshes.values()], false)[0];
            return hit ? (hit.object.userData.id as string) : null;
          },
          select(id) {
            selectedId = id;
            for (const [mid, m] of meshes) m.scale.setScalar(mid === selectedId ? 1.35 : 1);
            draw();
          },
          dispose() {
            ro.disconnect();
            scene.traverse((o) => {
              const m = o as import("three").Mesh;
              m.geometry?.dispose();
              const mat = m.material as import("three").Material | undefined;
              mat?.dispose();
            });
            renderer.dispose();
          },
        };
        const ro = new ResizeObserver(() => {
          size();
          draw();
        });
        ro.observe(wrap.current);
        size();
        api.current = a;
        setQuat(a.apply(rot.current));
        setReady(true);
      } catch {
        if (!dead) onFail?.();
      }
    })();
    return () => {
      dead = true;
      api.current?.dispose();
      api.current = null;
    };
    // The model is fixed for the life of this view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    api.current?.select(selected);
  }, [selected, ready]);

  const turn = (r: Rotation | null) => {
    if (!r) return;
    set(r);
    onInteract?.("rotated");
  };

  return (
    <div>
      <div
        ref={wrap}
        role="application"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-describedby={describedBy}
        aria-roledescription="3D view"
        data-testid="viewer3d"
        data-ready={ready}
        data-yaw={rotation.yaw}
        data-pitch={rotation.pitch}
        data-quat={quat}
        className="relative touch-none select-none rounded-lg border border-line"
        onKeyDown={(e) => {
          const next = applyKey(rot.current, e.key);
          if (next) {
            e.preventDefault();
            turn(next);
          }
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, moved: 0, t: performance.now() };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          d.x = e.clientX;
          d.y = e.clientY;
          d.moved += Math.abs(dx) + Math.abs(dy);
          if (d.moved > 6) set(applyDrag(rot.current, dx, dy));
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (!d) return;
          if (d.moved > 6) {
            onInteract?.("rotated");
          } else if (api.current && onPick) {
            const rect = e.currentTarget.getBoundingClientRect();
            const id = api.current.pick(((e.clientX - rect.left) / rect.width) * 2 - 1, -(((e.clientY - rect.top) / rect.height) * 2 - 1));
            if (id) onPick(id);
          }
        }}
        onPointerCancel={() => (drag.current = null)}
      >
        <canvas ref={canvas} className="block h-64 w-full" aria-hidden="true" />
      </div>
      <Row>
        <Btn testId="turn-left" onClick={() => turn({ ...rot.current, yaw: rot.current.yaw - KEY_STEP_DEG })}>Turn left</Btn>
        <Btn testId="turn-right" onClick={() => turn({ ...rot.current, yaw: rot.current.yaw + KEY_STEP_DEG })}>Turn right</Btn>
        <Btn
          testId="reset-view"
          onClick={() => {
            set(INITIAL_ROTATION);
            onInteract?.("reset");
          }}
        >
          Reset view
        </Btn>
      </Row>
    </div>
  );
}
