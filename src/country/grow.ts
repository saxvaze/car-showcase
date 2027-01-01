import * as THREE from 'three';
import { clamp, lerp, rng, type Rng } from '../core/math';
import { BOUGHS, type Patch, SPRIGS, TWIGS } from './sheet';

/** Collects wood and green of one plant. `grain` holds for each point: how far it gives way to the wind (0..1), a number of its own twig, how open to the light it is, and 1 for green, 0 for wood. */
export class Growth {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; grain: number[] = []; idx: number[] = []; private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3();
  get count() { return this.pos.length / 3; }
  point(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, flex: number, own: number, open: number, green: number) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v); this.grain.push(flex, own, open, green); return this.count - 1; }
  /** Wood along a line of points. */
  tube(line: THREE.Vector3[], radius: (t: number) => number, sides: number, flex: (t: number) => number, open: number) {
    const { a, b, c } = this, n = line.length, first = this.count, p = new THREE.Vector3(), m = new THREE.Vector3(); let long = 0;
    for (let i = 0; i < n; i++) { const t = i / (n - 1); a.copy(line[Math.min(i + 1, n - 1)]).sub(line[Math.max(i - 1, 0)]).normalize(); b.set(Math.abs(a.y) > 0.9 ? 1 : 0, Math.abs(a.y) > 0.9 ? 0 : 1, 0).cross(a).normalize(); c.crossVectors(a, b); if (i) long += line[i].distanceTo(line[i - 1]); const r = radius(t); for (let k = 0; k <= sides; k++) { const q = (k / sides) * Math.PI * 2; m.copy(b).multiplyScalar(Math.cos(q)).addScaledVector(c, Math.sin(q)); p.copy(line[i]).addScaledVector(m, r); this.point(p, m, k / sides, long, flex(t), 0, open, 0); } }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) { const o = first + i * (sides + 1) + k, q = o + sides + 1; this.idx.push(o, o + 1, q, q, o + 1, q + 1); }
  }
  /** A painted twig on a bent, folded strip: `line` is its stem, `wide` half its width, `hang` how far its sides drop. */
  spray(line: THREE.Vector3[], up: THREE.Vector3, wide: number, hang: number, patch: Patch, o: { flex: [number, number]; own: number; open: [number, number]; out: THREE.Vector3; lift: number; flat?: boolean }) {
    const { a, b, c } = this, n = line.length, first = this.count, p = new THREE.Vector3(), m = new THREE.Vector3(), cols = o.flat ? [-1, 1] : [-1, 0, 1];
    for (let i = 0; i < n; i++) { const t = i / (n - 1); a.copy(line[Math.min(i + 1, n - 1)]).sub(line[Math.max(i - 1, 0)]).normalize(); b.crossVectors(a, up).normalize(); c.crossVectors(b, a).normalize(); for (const s of cols) { p.copy(line[i]).addScaledVector(b, s * wide).addScaledVector(c, -Math.abs(s) * hang); m.copy(c).multiplyScalar(0.55).addScaledVector(b, s * 0.3).addScaledVector(o.out, 0.7); m.y += o.lift; m.normalize(); this.point(p, m, lerp(patch[0], patch[2], (s + 1) / 2), lerp(patch[1], patch[3], t), lerp(...o.flex, t), o.own, lerp(...o.open, t), 1); } }
    const w = cols.length; for (let i = 0; i < n - 1; i++) for (let k = 0; k < w - 1; k++) { const q = first + i * w + k; this.idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1); }
  }
  build(): THREE.BufferGeometry { const g = new THREE.BufferGeometry(), set = (n: string, a: number[], k: number) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); set('position', this.pos, 3); set('normal', this.nor, 3); set('uv', this.uv, 2); set('grain', this.grain, 4); g.setIndex(this.idx); g.computeBoundingSphere(); return g; }
}

export interface Habit { tall: number; /** Spread of the lowest boughs as a share of the height. */ wide: number; /** Where the green begins, as a share of the height. */ bare: number; droop: number; gaps: number }
/** A spruce: a straight stem, rings of boughs that sag under their own weight and lift again at the tips. `detail` 1 is for close by. */
export function pine(seed: number, h: Habit, detail: 0 | 1): THREE.BufferGeometry {
  const g = new Growth(), r = rng(seed), lean = [r.range(-0.03, 0.03), r.range(-0.03, 0.03)], stem = (y: number) => new THREE.Vector3(lean[0] * y + Math.sin(y * 0.5 + seed) * 0.04, y, lean[1] * y + Math.cos(y * 0.43 + seed) * 0.04), flex = (y: number) => 0.55 * (y / h.tall) ** 2, n = detail ? 9 : 4;
  g.tube(Array.from({ length: n }, (_, i) => stem(lerp(-0.4, h.tall * 0.985, i / (n - 1)))), (t) => h.tall * 0.0165 * (1 - t * 0.96) * (t < 0.05 ? 1.35 : 1), detail ? 9 : 4, (t) => flex(t * h.tall), 0.55);
  if (detail) for (let i = 0; i < 16; i++) { const y = r.range(h.tall * 0.05, h.tall * (h.bare + 0.12)), a = r.range(0, 6.283), l = r.range(0.4, 1.5), p = stem(y), q = p.clone().add(new THREE.Vector3(Math.cos(a) * l, r.range(-0.3, 0.1) * l, Math.sin(a) * l)); g.tube([p, q], (t) => 0.018 * (1 - t * 0.8), 3, () => flex(y) + 0.03, 0.6); } // dead twigs below the crown
  const rings = detail ? 34 : 14, up = new THREE.Vector3(0, 1, 0), out = new THREE.Vector3(); let turn = r.range(0, 6.28);
  for (let i = 0; i < rings; i++) {
    const k = clamp((i + r.range(-0.25, 0.25)) / rings, 0, 1), y = h.tall * lerp(h.bare, 0.985, clamp(k, 0, 1)), left = 1 - y / h.tall, reach = h.tall * h.wide * Math.pow(left / (1 - h.bare), 0.82) * Math.min(1, 0.55 + k * 3.2), count = detail ? (k > 0.85 ? 5 : 7) : 5; turn += 1.1;
    for (let b = 0; b < count; b++) {
      if (r() < h.gaps) continue; const a = turn + ((b + r.range(-0.28, 0.28)) / count) * 6.283, l = Math.max(0.28, reach * r.range(0.72, 1.12)) * (detail ? 1 : 1.06), rise = lerp(-0.28 - h.droop, 0.55, Math.pow(k, 1.5)) + r.range(-0.1, 0.1), y0 = y + r.range(-0.15, 0.15) * (1 - k), from = stem(y0), joints = detail ? 5 : 3; out.set(Math.cos(a), 0, Math.sin(a));
      const line = Array.from({ length: joints }, (_, j) => { const t = j / (joints - 1); return from.clone().addScaledVector(out, l * t * (1 - 0.08 * t)).add(new THREE.Vector3(0, l * (rise * t - h.droop * 1.15 * Math.sin(t * 2.5) * 0.55 + 0.16 * t * t), 0)); });
      g.spray(line, up, l * (detail ? 0.27 : 0.36) + 0.07, l * 0.1 + 0.03, BOUGHS[r.int(0, 3)], { flex: [flex(y0), flex(y0) + 0.25 + 0.2 * left], own: r(), open: [0.22 + 0.25 * k, lerp(0.72, 1, k)], out, lift: 0.35 });
      if (detail && l > 1.1) for (const t of [0.42, 0.7]) { const p = line[Math.round(t * (joints - 1))], q = a + r.range(-0.9, 0.9), m = l * r.range(0.26, 0.38), o2 = new THREE.Vector3(Math.cos(q), 0, Math.sin(q)); g.spray([p, p.clone().addScaledVector(o2, m * 0.5).add(new THREE.Vector3(0, -m * 0.28, 0)), p.clone().addScaledVector(o2, m * 0.82).add(new THREE.Vector3(0, -m * 0.72, 0))], up, m * 0.34, m * 0.1, BOUGHS[r.int(0, 3)], { flex: [flex(y0) + 0.1, flex(y0) + 0.45], own: r(), open: [0.35, 0.75], out: o2, lift: 0.2 }); }
    }
  }
  g.spray([stem(h.tall * 0.93), stem(h.tall * 0.97), stem(h.tall * 1.012)], new THREE.Vector3(1, 0, 0), 0.16, 0.04, BOUGHS[1], { flex: [0.5, 0.6], own: 0.5, open: [0.9, 1], out: new THREE.Vector3(0, 1, 0), lift: 0.2 }); return g.build();
}

/** A tree or shrub with leaves: every limb splits into thinner ones that bend up to the light, the outer ones carry twigs full of leaves. */
export function leafy(seed: number, o: { tall: number; /** Share of the height that is bare trunk; 0 is a shrub with many stems. */ trunk: number; open: number; slim: number; small?: boolean }, detail: 0 | 1): THREE.BufferGeometry {
  const g = new Growth(), r = rng(seed), look: Rng = rng(seed + 1), { tall } = o, middle = new THREE.Vector3(0, tall * (o.trunk ? 0.62 : 0.4), 0), side = new THREE.Vector3(), patches = o.small ? SPRIGS : TWIGS, flex = (y: number) => 0.5 * clamp(y / tall, 0, 1) ** 2;
  const twig = (p: THREE.Vector3, d: THREE.Vector3, l: number) => { const out = p.clone().sub(middle); out.y *= 0.9; const far = clamp(out.length() / (tall * (o.trunk ? 0.36 : 0.5)), 0, 1); out.normalize(); const q = d.clone().addScaledVector(out, 0.5).add(new THREE.Vector3(look.range(-0.7, 0.7), look.range(-0.5, 0.3), look.range(-0.7, 0.7))).normalize(), a = p.clone(), m = a.clone().addScaledVector(q, l * 0.5), e = a.clone().addScaledVector(q, l).add(new THREE.Vector3(0, -l * 0.16, 0)), tilt = new THREE.Vector3(look.range(-0.6, 0.6), 1, look.range(-0.6, 0.6)).normalize(), low = lerp(0.75, 1, clamp(p.y / tall, 0, 1)); g.spray(detail ? [a, m, e] : [a, e], tilt, l * 0.5, l * 0.11, patches[look.int(0, 3)], { flex: [flex(p.y) + 0.12, flex(p.y) + 0.45], own: look(), open: [lerp(0.25, 0.75, far) * low, lerp(0.42, 1, far) * low], out, lift: 0.3, flat: !detail }); };
  const limb = (from: THREE.Vector3, d: THREE.Vector3, len: number, rad: number, level: number) => {
    const n = level === 0 ? 5 : 3, line = [from.clone()], cur = d.clone(); for (let i = 1; i <= n; i++) { const w = level ? 0.2 : 0.07; cur.x += r.range(-w, w); cur.z += r.range(-w, w); cur.y += level ? 0.07 : 0.04; cur.normalize(); line.push(line[i - 1].clone().addScaledVector(cur, len / n)); }
    if (level < (detail ? 3 : 2)) g.tube(line, (t) => rad * (1 - t * (level ? 0.62 : 0.45)) * (level === 0 && t < 0.05 ? 1.5 : 1), detail ? [9, 6, 4][level] : 4 - level, (t) => flex(lerp(from.y, line[n].y, t)) + level * 0.02, [0.7, 0.55, 0.5][level]);
    if (level >= 2) { const big = (o.small ? 0.34 : 0.86) * (tall / (o.small ? 1.7 : 11)) ** 0.5, many = detail ? (level === 2 ? 4 : 6) : level === 2 ? 1 : 1; for (let k = 0; k < many; k++) { const t = look.range(0.25, 1) * n, i = Math.min(n - 1, Math.floor(t)); twig(line[i].clone().lerp(line[i + 1], t - i), cur, big * look.range(0.85, 1.2) * (detail ? 1 : 2.15)); } if (level === 3) return; }
    const kids = level === 0 ? (o.trunk ? 7 : 4) : level === 1 ? 4 : 3, turn = r.range(0, 6.283);
    for (let i = 0; i < kids; i++) { const t = (level === 0 ? lerp(o.trunk ? 0.5 : 0.3, 0.995, i / (kids - 1)) : lerp(0.4, 0.995, i / (kids - 1))) * n, k = Math.min(n - 1, Math.floor(t)), p = line[k].clone().lerp(line[k + 1], t - k), a = turn + i * 2.4, w = (level === 0 && i === kids - 1 ? 0.22 : r.range(0.55, 1)) * o.open; side.set(Math.cos(a), 0, Math.sin(a)); limb(p, cur.clone().multiplyScalar(Math.cos(w)).addScaledVector(side, Math.sin(w)).add(new THREE.Vector3(0, o.slim, 0)).normalize(), len * (level === 0 ? r.range(0.5, 0.66) : r.range(0.52, 0.7)), rad * 0.52, level + 1); }
  };
  if (o.trunk) limb(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(r.range(-0.06, 0.06), 1, r.range(-0.06, 0.06)).normalize(), tall * 0.56, tall * 0.021, 0);
  else for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + r.range(-0.4, 0.4), w = r.range(0.25, 0.85); limb(new THREE.Vector3(Math.cos(a) * 0.1, -0.08, Math.sin(a) * 0.1), new THREE.Vector3(Math.cos(a) * w, 1, Math.sin(a) * w).normalize(), tall * r.range(0.42, 0.6), tall * 0.014, 1); }
  return g.build();
}
