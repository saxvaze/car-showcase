import * as THREE from 'three/webgpu';
import type { CarState } from '../core/types';
import { NATURE } from '../drive/car';
import { add, aim, type Shape, type V3 } from './geo';

/** What moves in front of the driver: the steering wheel, the hands of the dials, and where the mirror looks. Numbers first, so that the tests can read them. */

/** The steering wheel. Its geometry is the part `helm`, built where it stands in the car; here is what it turns about and where hands find it. */
export interface Helm {
  /** Middle of the rim, and the axis, towards the driver. */ at: V3; axis: V3;
  /** From the middle to the middle of the rim, and half the rim's thickness. */ r: number; thick: number;
  /** How many times as far as the front wheels it turns. A real one has 20; with so many a hand could not follow a game. */ ratio: number;
}
/** One live hand on the dashboard. */
export interface Gauge {
  /** Its pivot (a strip: the middle of its way), and the way the dial faces. */ at: V3; dir: V3;
  /** Radius of the dial; on a strip, half the height of the pointer. */ r: number;
  /** Miles an hour or turns a minute, and what the dial says at both ends. */ of: 'mph' | 'rpm'; from: number; to: number;
  /** Where the hand stands at both ends: radians, clockwise from the top. On a strip metres to the right of `at`. */ sweep: [number, number]; strip?: boolean;
}
/** The inside mirror: middle of the glass, width and height. It is turned so that the driver sees the road behind in it. */
export interface Glass { at: V3; w: number; h: number }

/** How far the steering wheel has turned, + is left, which is counter-clockwise for the driver. */
export const helmAngle = (h: Helm, steer: number) => steer * h.ratio;
/** A point on the middle of the rim. `a` runs counter-clockwise for the driver, 0 is at his right; `out` is towards him. */
export function onRim(h: Helm, a: number, out: V3, lift = 0, r = h.r): V3 {
  // The rim's own up: as far up as it gets, square to the axis, which never points sideways.
  const [, y, z] = h.axis, c = Math.cos(a) * r, s = Math.sin(a) * r; out[0] = h.at[0] + c; out[1] = h.at[1] + z * s + y * lift; out[2] = h.at[2] - y * s + z * lift; return out;
}

/** What a gauge measures right now. */
export function reading(of: Gauge['of'], s: CarState): number {
  if (of === 'mph') return Math.abs(s.speed) * 2.23694;
  const { idle, full } = s.nature ?? NATURE; return idle + (full - idle) * s.rpm;
}
/** Where a hand stands for what it measures: it rests on its pins at both ends. */
export const standing = (g: Gauge, value: number) => { const t = Math.min(1, Math.max(0, (value - g.from) / (g.to - g.from))); return g.sweep[0] + (g.sweep[1] - g.sweep[0]) * t; };

/** Hands: `tag.x` 1 is what glows, 0 the cap over the pivot. Made about z, pointing up, 1 across. */
export function needle(s: Shape, { r, strip }: Gauge) {
  if (strip) { s.box(0.0032, r * 2, 0.0016, 0.0007, undefined, { tag: [1, 0, 0, 0] }); s.box(0.009, 0.006, 0.002, 0.0008, new THREE.Matrix4().makeTranslation(0, -r + 0.003, 0), { tag: [1, 0, 0, 0] }); return; }
  s.tube([[0, -r * 0.2, 0.0012], [0, 0, 0.0014], [0, r * 0.5, 0.0013], [0, r * 0.8, 0.0012]], (t) => r * (0.04 - 0.022 * t), 8, { tag: [1, 0, 0, 0] });
  s.lathe([[r * 0.11, 0.0004], [r * 0.11, 0.0022], [r * 0.085, 0.0032], [0, 0.0034]], 24, aim([0, 0, 0], [0, 0, 1]), { tag: [0, 0, 0, 0] });
}

/** Turns z towards the eye's mirror image of the road: what comes straight from behind, a little from below, is thrown into the eye. */
export function facing({ at }: Glass, eye: V3): THREE.Matrix4 {
  const n = new THREE.Vector3(...add(eye, at, -1)).normalize().add(new THREE.Vector3(0, -0.015, 1).normalize()).normalize(), x = new THREE.Vector3(0, 1, 0).cross(n).normalize(), y = n.clone().cross(x);
  return new THREE.Matrix4().makeBasis(x, y, n).setPosition(...at);
}
/** The silvered glass, with round corners. uv runs over it from the lower left as the driver sees it. */
export function pane({ w, h }: Glass): THREE.BufferGeometry {
  const r = h * 0.28, x = w / 2, y = h / 2, o = new THREE.Shape(); o.moveTo(-x + r, -y); o.lineTo(x - r, -y); o.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false); o.lineTo(x, y - r); o.absarc(x - r, y - r, r, 0, Math.PI / 2, false); o.lineTo(-x + r, y); o.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false); o.lineTo(-x, -y + r); o.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  const g = new THREE.ShapeGeometry(o, 8), p = g.getAttribute('position'), uv = g.getAttribute('uv'); for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5); return g;
}
/** Its housing: a shallow bright shell with a rim round the glass. */
export function housing(chrome: Shape, g: Glass, eye: V3) { const m = facing(g, eye); chrome.box(g.w + 0.014, g.h + 0.014, 0.02, 0.009, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.0115)), { seg: 4 }); return m; }
