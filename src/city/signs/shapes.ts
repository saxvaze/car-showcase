import * as THREE from 'three/webgpu';
import { area, centre, outline, simplify, type Point } from './trace';
import { fit, ink, type Face } from './type';

export interface Raw { pos: number[]; nor: number[]; idx: number[] }
type P3 = [number, number, number];

/** A round tube bent along a line. Corners are mitred, ends are closed. */
export function pipe(line: P3[], r: number, sides = 6): Raw {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [], n = line.length, v = (i: number) => new THREE.Vector3(...line[i]), t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), o = new THREE.Vector3();
  const ring = n > 3 && v(0).distanceTo(v(n - 1)) < 1e-3; if (n < 2) return { pos, nor, idx };
  for (let i = 0; i < n; i++) {
    const p = v(i); a.copy(p).sub(i ? v(i - 1) : ring ? v(n - 2) : p); b.copy(i < n - 1 ? v(i + 1) : ring ? v(1) : p).sub(p); if (!a.lengthSq()) a.copy(b); if (!b.lengthSq()) b.copy(a); a.normalize(); b.normalize(); t.copy(a).add(b).normalize(); if (!t.lengthSq()) t.copy(a);
    const wide = Math.min(1.6, 1 / Math.max(0.4, t.dot(a)));
    // Signs are flat, so the way out of the wall is always a good second direction; a tube running straight out needs another.
    up.set(0, 0, 1); if (Math.abs(t.z) > 0.8) up.set(0, 1, 0); side.crossVectors(up, t).normalize(); up.crossVectors(t, side);
    for (let k = 0; k < sides; k++) { const w = (k / sides) * Math.PI * 2; o.copy(side).multiplyScalar(Math.cos(w)).addScaledVector(up, Math.sin(w)); nor.push(o.x, o.y, o.z); o.copy(side).multiplyScalar(Math.cos(w) * r * wide).addScaledVector(up, Math.sin(w) * r).add(p); pos.push(o.x, o.y, o.z); }
    if (i) for (let k = 0; k < sides; k++) { const q = (i - 1) * sides + k, s = (i - 1) * sides + ((k + 1) % sides); idx.push(q, s, s + sides, q, s + sides, q + sides); }
  }
  if (!ring) for (const [at, s] of [[0, -1], [n - 1, 1]]) { const c = pos.length / 3; pos.push(...line[at]); t.copy(v(Math.min(n - 1, at + (at ? 0 : 1)))).sub(v(at ? at - 1 : 0)).normalize().multiplyScalar(s); nor.push(t.x, t.y, t.z); for (let k = 0; k < sides; k++) { const q = at * sides + k, w = at * sides + ((k + 1) % sides); if (s < 0) idx.push(c, w, q); else idx.push(c, q, w); } }
  return { pos, nor, idx };
}

/** A box with its edges cut off, so that they catch light. */
export function block(w: number, h: number, d: number, cut = 0.02): THREE.BufferGeometry {
  const x = w / 2, y = h / 2, z = d / 2, c = Math.min(cut, x * 0.9, y * 0.9, z * 0.9), pos: number[] = [], nor: number[] = [], uv: number[] = [];
  const face = (list: P3[]) => { const [a, b, e] = [list[0], list[1], list[2]].map((p) => new THREE.Vector3(...p)), n = b.clone().sub(a).cross(e.clone().sub(a)).normalize(), mid = list.reduce((s, p) => s.add(new THREE.Vector3(...p)), new THREE.Vector3()), l = n.dot(mid) < 0 ? [...list].reverse() : list; if (n.dot(mid) < 0) n.negate(); for (let i = 1; i + 1 < l.length; i++) for (const p of [l[0], l[i], l[i + 1]]) { pos.push(...p); nor.push(n.x, n.y, n.z); uv.push(0.5, 0.5); } };
  for (const s of [-1, 1]) { face([[s * x, -y + c, -z + c], [s * x, y - c, -z + c], [s * x, y - c, z - c], [s * x, -y + c, z - c]]); face([[-x + c, s * y, -z + c], [x - c, s * y, -z + c], [x - c, s * y, z - c], [-x + c, s * y, z - c]]); face([[-x + c, -y + c, s * z], [x - c, -y + c, s * z], [x - c, y - c, s * z], [-x + c, y - c, s * z]]); }
  for (const s of [-1, 1]) for (const t of [-1, 1]) { face([[s * x, t * (y - c), -z + c], [s * x, t * (y - c), z - c], [s * (x - c), t * y, z - c], [s * (x - c), t * y, -z + c]]); face([[s * x, -y + c, t * (z - c)], [s * x, y - c, t * (z - c)], [s * (x - c), y - c, t * z], [s * (x - c), -y + c, t * z]]); face([[-x + c, s * y, t * (z - c)], [x - c, s * y, t * (z - c)], [x - c, s * (y - c), t * z], [-x + c, s * (y - c), t * z]]); for (const u of [-1, 1]) face([[s * x, t * (y - c), u * (z - c)], [s * (x - c), t * y, u * (z - c)], [s * (x - c), t * (y - c), u * z]]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}

const pad = document.createElement('canvas'), pen = () => pad.getContext('2d', { willReadFrequently: true })!;
/** A line of lettering as grey pixels. `size`: metres it may take; what comes back knows how to turn pixels into metres. */
function raster(text: string, face: Face, w: number, h: number, most = 900) {
  let g = pen(); const b = ink(g, text, face, 100), s = Math.min(w / b.w, h / b.h), W = b.w * s, H = b.h * s, k = Math.min(150 / Math.min(H, 1.4), most / W), px = Math.ceil(W * k) + 12, py = Math.ceil(H * k) + 12; pad.width = px; pad.height = py; g = pen(); g.fillStyle = '#fff'; fit(g, text, face, 6, 6, px - 12, py - 12);
  const d = g.getImageData(0, 0, px, py).data, grey = new Uint8Array(px * py); for (let i = 0; i < grey.length; i++) grey[i] = d[i * 4 + 3];
  return { grey, px, py, at: (p: Point): Point => [(p[0] - px / 2) / k, (py / 2 - p[1]) / k], k };
}
const known = new Map<string, Point[][]>();
/** The strokes of a line of lettering, in metres around its middle: what a glass bender would follow. */
export function strokes(text: string, face: Face, w: number, h: number, fine = 0.006): Point[][] {
  const key = [text, face.family, face.weight, face.italic, face.track, w.toFixed(2), h.toFixed(2)].join(); let s = known.get(key);
  if (!s) { const r = raster(text, face, w, h); s = centre(r.grey, r.px, r.py, { smooth: 6, min: Math.max(6, r.py * 0.09) }).map((l) => simplify(l.map(r.at), fine)); known.set(key, s); }
  return s;
}
/** The letters cut out of sheet metal `deep` thick, standing around their middle. */
export function solid(text: string, face: Face, w: number, h: number, deep: number): THREE.BufferGeometry {
  const r = raster(text, face, w, h, 1400), rings = outline(r.grey, r.px, r.py, 0.6).map((l) => l.map(r.at)), big = Math.max(...rings.map((x) => Math.abs(area(x)))), way = Math.sign(area(rings.find((x) => Math.abs(area(x)) === big)!)), shapes: { s: THREE.Shape; ring: Point[] }[] = [];
  for (const l of rings) if (Math.sign(area(l)) === way) shapes.push({ s: new THREE.Shape(l.slice(0, -1).map((p) => new THREE.Vector2(...p))), ring: l });
  const within = (p: Point, l: Point[]) => { let on = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i][1] > p[1] !== l[j][1] > p[1] && p[0] < ((l[j][0] - l[i][0]) * (p[1] - l[i][1])) / (l[j][1] - l[i][1]) + l[i][0]) on = !on; return on; };
  for (const l of rings) if (Math.sign(area(l)) !== way) shapes.find((o) => within(l[0], o.ring))?.s.holes.push(new THREE.Path(l.slice(0, -1).map((p) => new THREE.Vector2(...p))));
  return new THREE.ExtrudeGeometry(shapes.map((o) => o.s), { depth: deep, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 1, steps: 1 });
}
/** Points every `gap` metres along lines, for bulbs. */
export function beads(lines: Point[][], gap: number): Point[] {
  const out: Point[] = []; for (const l of lines) { let long = 0; for (let i = 1; i < l.length; i++) long += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); const n = Math.max(1, Math.round(long / gap)), step = long / n; let next = 0, gone = 0; for (let i = 1; i < l.length; i++) { const d = Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); while (next <= gone + d + 1e-6 && d > 0) { const t = (next - gone) / d, p: Point = [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * t, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * t]; if (!out.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < gap * 0.6)) out.push(p); next += step; } gone += d; } }
  return out;
}

// ---- drawings in single lines, inside a box of -1..1 ----
const arc = (cx: number, cy: number, rx: number, ry: number, a: number, b: number, n = 20): Point[] => Array.from({ length: n + 1 }, (_, i) => { const t = a + ((b - a) * i) / n; return [cx + Math.cos(t) * rx, cy + Math.sin(t) * ry]; });
const TAU = Math.PI * 2;
export const FIGURE: Record<string, Point[][]> = {
  martini: [[[-0.75, 0.75], [0, -0.08], [0.75, 0.75], [-0.75, 0.75]], [[0, -0.08], [0, -0.85]], [[-0.42, -0.88], [0.42, -0.88]], arc(0.18, 0.52, 0.13, 0.13, 0, TAU, 12), [[-0.1, 0.18], [0.55, 1]]],
  cup: [[[-0.7, 0.15], [-0.62, -0.45], [-0.35, -0.75], [0.25, -0.75], [0.52, -0.45], [0.6, 0.15], [-0.7, 0.15]], arc(0.62, -0.18, 0.26, 0.26, 1.9, -1.5, 12), [[-0.85, -0.92], [0.75, -0.92]]],
  steam: [-0.35, 0, 0.35].map((x) => Array.from({ length: 12 }, (_, i): Point => [x + Math.sin(i * 0.75) * 0.11, 0.35 + i * 0.055])),
  moon: [[...arc(0, 0, 0.9, 0.9, 0.9, TAU - 0.9, 24), ...arc(0.42, 0, 0.76, 0.76, TAU - 1.24, 1.24, 18).slice(1), [Math.cos(0.9) * 0.9, Math.sin(0.9) * 0.9]]],
  star: [Array.from({ length: 11 }, (_, i): Point => { const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.4 : 0.95; return [Math.cos(a) * r, Math.sin(a) * r]; })],
  cross: [[[-0.3, 0.9], [0.3, 0.9], [0.3, 0.3], [0.9, 0.3], [0.9, -0.3], [0.3, -0.3], [0.3, -0.9], [-0.3, -0.9], [-0.3, -0.3], [-0.9, -0.3], [-0.9, 0.3], [-0.3, 0.3], [-0.3, 0.9]]],
  disc: [arc(0, 0, 0.92, 0.92, 0, TAU, 28), arc(0, 0, 0.6, 0.6, 0, TAU, 22), arc(0, 0, 0.18, 0.18, 0, TAU, 12)],
  balls: [arc(0, 0.5, 0.36, 0.36, 0, TAU, 16), arc(-0.5, -0.35, 0.36, 0.36, 0, TAU, 16), arc(0.5, -0.35, 0.36, 0.36, 0, TAU, 16)],
  fish: [[...arc(-0.1, 0, 0.72, 0.42, 0.35, TAU - 0.35, 24), [0.92, 0.42], [0.72, 0], [0.92, -0.42], [0.58, 0.14]], arc(-0.5, 0.1, 0.06, 0.06, 0, TAU, 8), arc(-0.3, 0, 0.16, 0.3, -1.1, 1.1, 8)],
  bloom: [...Array.from({ length: 5 }, (_, i) => { const a = (i / 5) * TAU + 0.3; return arc(Math.cos(a) * 0.42, 0.35 + Math.sin(a) * 0.42, 0.24, 0.24, a + 2.4, a - 2.4 + 0, 10); }), [[0, -0.15], [0.08, -0.55], [0, -1]]],
  arrow: [[[-0.9, 0.9], [-0.2, 0.9], [0.45, 0.5], [0.5, -0.3]], [[0.15, -0.2], [0.5, -0.85], [0.85, -0.2]]],
  frame: [[...arc(0.86, 0.6, 0.14, 0.4, 0, Math.PI / 2, 5), ...arc(-0.86, 0.6, 0.14, 0.4, Math.PI / 2, Math.PI, 5), ...arc(-0.86, -0.6, 0.14, 0.4, Math.PI, Math.PI * 1.5, 5), ...arc(0.86, -0.6, 0.14, 0.4, Math.PI * 1.5, TAU, 5), [1, 0.6]]],
  swash: [Array.from({ length: 22 }, (_, i): Point => { const t = i / 21; return [-1 + t * 2, Math.sin(t * Math.PI) * 0.5 - t * 0.3]; })],
};
