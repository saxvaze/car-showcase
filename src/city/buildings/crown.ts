import { gridWall, type Build } from './facade';
import { WINDOW } from './material';
import { at, faceOf, type Brush, type RGB } from './shape';
import { mast } from './roofs';
import { LAYER_OF as L } from './textures';
import type { Side } from '../plan';

const SIDES: Side[] = ['n', 'e', 's', 'w'], GOLD: RGB = [1, 0.74, 0.42], STEEL: Brush = { tint: [0.42, 0.40, 0.37], layer: L.metal, rough: 0.55, metal: 0.55 };

/** The upper steps of the landmark tower: piers in floodlight, then four shrinking storeys of glowing fans, a lantern and a needle. */
export function crown(b: Build) {
  const { m, main: s } = b, tiers = m.tiers, stone = b.wall;
  tiers.forEach((t, i) => {
    if (i === 0) return; const lit = i >= 2;
    for (const side of SIDES) { const f = faceOf(t, side), n = Math.max(3, Math.round((f.len - 2) / 2.4)); s.flood = { y0: t.y0, y1: t.y0 + (lit ? 34 : 26), color: GOLD, k: lit ? 0.95 : 0.7 }; gridWall({ ...b, share: i < 3 ? 0.4 : 0.6 }, s, f, 0, f.len, t.y0, t.y1, { bay: (f.len - 2) / n, floor: 3.6, ow: 1.3, sill: 0.9, oh: 2.1, recess: 0.34, kind: WINDOW.office, rooms: 2, margin: 1, wall: stone, spandrel: { tint: [stone.tint[0] * 0.55, stone.tint[1] * 0.52, stone.tint[2] * 0.5], layer: L.chevron, rough: 0.9 }, back: 0.2, pier: (q, c) => (q === 0 || q === c ? 0.12 : 0.34) }); const g = (f.len - 2) / n; for (let q = 0; q <= n; q++) { const u = Math.min(f.len - 0.6, Math.max(0.6, 1 + q * g)); s.brush = stone; s.bar(f, u - 0.55, u + 0.55, t.y1, t.y1 + (q === 0 || q === n ? 4.2 : 2.4), -0.8, 0.34, 'lrt', 0.9); } }
    s.flood = null; s.brush = { tint: [0.06, 0.058, 0.056], layer: L.tar, rough: 1 }; s.quad([t.x0, t.y1, t.z1], [t.x1, t.y1, t.z1], [t.x1, t.y1, t.z0], [t.x0, t.y1, t.z0]);
    // The lamps that throw the light up, along the foot of each step.
    if (i >= 1) for (const side of SIDES) { const f = faceOf(t, side); s.glowing(GOLD, 16, () => s.bar(f, 0.8, f.len - 0.8, t.y0 + 0.5, t.y0 + 0.75, 0.9, 1.15, 'lrt')); }
  });
  // Fans of light, one storey above the other.
  const t = tiers[tiers.length - 1], cx = (t.x0 + t.x1) / 2, cz = (t.z0 + t.z1) / 2; let hx = (t.x1 - t.x0) / 2, hz = (t.z1 - t.z0) / 2, y = t.y1;
  for (let k = 0; k < 5; k++) {
    const h = 6.4 - k * 0.72, box = { x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz };
    for (const side of SIDES) {
      const f = faceOf(box, side), mid = f.len / 2, R = f.len / 2 - 0.15, N = 14, arc = (i: number, q: number): [number, number] => { const a = Math.PI * (i / N); return [mid - Math.cos(a) * R * q, y + 0.3 + Math.sin(a) * (h * 1.22) * q]; };
      s.flood = { y0: y - 1, y1: y + h * 1.7, color: GOLD, k: 0.8 }; s.brush = STEEL; for (let i = 0; i < N; i++) { const [u0, v0] = arc(i, 1), [u1, v1] = arc(i + 1, 1); s.quad(at(f, u0, y, 0), at(f, u1, y, 0), at(f, u1, v1, 0), at(f, u0, v0, 0)); s.quad(at(f, u0, v0, 0.22), at(f, u1, v1, 0.22), at(f, u1, v1, -hx), at(f, u0, v0, -hx)); const [a0, b0] = arc(i, 0.9), [a1, b1] = arc(i + 1, 0.9); s.quad(at(f, a0, b0, 0.22), at(f, a1, b1, 0.22), at(f, u1, v1, 0.22), at(f, u0, v0, 0.22)); s.quad(at(f, a1, b1, 0.22), at(f, a0, b0, 0.22), at(f, a0, b0, 0), at(f, a1, b1, 0)); }
      const rays = 9 - k; b.far.glowing([1, 0.74, 0.42], 1.6, () => b.far.flat(f, f.len * 0.12, f.len * 0.88, y + 0.5, y + h, 0)); s.glowing([1, 0.80, 0.50], 6.5, () => { for (let i = 0; i < rays; i++) { const a = Math.PI * ((i + 0.5) / rays), d = (Math.PI / rays) * 0.27, p = (q: number, e: number): [number, number, number] => at(f, mid - Math.cos(a + e) * R * q, y + 0.35 + Math.sin(a + e) * (h * 1.22) * q, 0.05); s.quad(p(0.84, d), p(0.84, -d), p(0.40, -d * 0.35), p(0.40, d * 0.35)); s.quad(p(0.84, -d), p(0.84, d), p(0.40, d * 0.35), p(0.40, -d * 0.35)); } });
    }
    s.flood = null; y += h; hx *= 0.76; hz *= 0.76;
  }
  // Lantern and needle.
  s.brush = STEEL; s.lathe(cx, cz, [[hx * 1.5, y - 1.5], [hx * 1.2, y + 0.6], [hx * 0.8, y + 0.8]], 8, false); s.glowing([1, 0.86, 0.62], 11, () => s.lathe(cx, cz, [[hx * 0.66, y + 0.8], [hx * 0.6, y + 4.2]], 8, false)); s.brush = STEEL; for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; s.rod([cx + Math.sin(a) * hx * 0.76, y + 0.8, cz + Math.cos(a) * hx * 0.76], [cx + Math.sin(a) * hx * 0.68, y + 4.3, cz + Math.cos(a) * hx * 0.68], 0.12, 4); }
  s.flood = { y0: y + 3, y1: y + 44, color: [1, 0.86, 0.66], k: 0.9 }; s.lathe(cx, cz, [[hx * 0.86, y + 4.2], [hx * 0.7, y + 5], [hx * 0.36, y + 7.5], [hx * 0.2, y + 12], [0.16, y + 24], [0.05, y + 32]], 8); s.flood = null; void mast;
  s.glowing([1, 0.05, 0.02], 36, () => s.lathe(cx, cz, [[0.05, y + 32], [0.4, y + 32.4], [0.05, y + 32.8]], 6));
}
