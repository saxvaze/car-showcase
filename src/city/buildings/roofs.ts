import { rng } from '../../core/math';
import type { Build } from './facade';
import { IRON } from './facade';
import type { Tier } from './massing';
import type { Brush, RGB, Shape } from './shape';
import { LAYER_OF as L } from './textures';

/** A wooden tank on legs, the most New York thing a roof can carry. */
export function waterTower(s: Shape, x: number, z: number, y: number, k: number) {
  const r = 1.75 * k, leg = 2.9 * k, h = 3.5 * k; s.brush = { tint: [0.05, 0.05, 0.052], layer: L.metal, rough: 0.9, metal: 0.3 }; const q = r * 0.72;
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.rod([x + i * q, y, z + j * q], [x + i * q * 0.92, y + leg, z + j * q * 0.92], 0.09 * k, 4);
  for (const [i, j, p, o] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) { s.rod([x + i * q, y + 0.2, z + j * q], [x + p * q, y + leg, z + o * q], 0.035 * k, 3); s.rod([x + i * q, y + leg, z + j * q], [x + p * q, y + 0.2, z + o * q], 0.035 * k, 3); }
  s.lathe(x, z, [[0.01, y + leg], [r * 1.06, y + leg], [r * 1.06, y + leg + 0.16]], 14); s.brush = { tint: [0.17, 0.105, 0.065], layer: L.planks, rough: 1 }; s.lathe(x, z, [[r, y + leg + 0.16], [r * 0.95, y + leg + h]], 16);
  s.brush = IRON; for (let i = 1; i < 6; i++) { const v = y + leg + 0.1 + (h * i) / 6; s.lathe(x, z, [[r * 1.005, v], [r * 1.015, v + 0.03], [r * 1.0, v + 0.06]], 16); }
  s.brush = { tint: [0.10, 0.085, 0.07], layer: L.tar, rough: 1 }; s.lathe(x, z, [[r * 1.1, y + leg + h - 0.02], [r * 0.12, y + leg + h + r * 0.62], [0.01, y + leg + h + r * 0.66]], 16);
}

/** What stands on roofs: stair heads, tanks, ducts, chimneys, masts with red lamps. */
export function roof(b: Build) {
  const { m, main: s } = b, l = m.lot, t = m.tiers[m.tiers.length - 1], r = rng(l.seed ^ 0xabc), w = t.x1 - t.x0, d = t.z1 - t.z0, y = t.y1; if (l.landmark === 'crown') return;
  const place = (size: number, side?: 'back') => ({ x: t.x0 + size + 0.6 + r() * Math.max(0.1, w - 2 * size - 1.2), z: t.z0 + size + 0.6 + (side ? 0.5 : r()) * Math.max(0.1, d - 2 * size - 1.2) });
  const old = l.style === 'brick' || l.style === 'castiron' || l.style === 'limestone', shed: Brush = { tint: old ? [0.15, 0.10, 0.075] : [0.20, 0.195, 0.185], layer: old ? L.brick : L.stone, rough: 1 };
  const head = (tier: Tier, hx: number, hz: number, h: number, by: number) => { const c = { x: (tier.x0 + tier.x1) / 2 + r.range(-1, 1), z: (tier.z0 + tier.z1) / 2 + r.range(-1, 1) }; s.brush = shed; s.box({ x0: c.x - hx, x1: c.x + hx, z0: c.z - hz, z1: c.z + hz }, by, by + h, 0, false); s.brush = b.trim; s.ring({ x0: c.x - hx, x1: c.x + hx, z0: c.z - hz, z1: c.z + hz }, 'nesw', [[0, 0], [0.12, 0.02], [0.12, 0.2], [0, 0.22]], by + h - 0.2); };
  if (l.district === 'stoops') { s.brush = { ...shed, layer: L.brick }; const x = l.id % 2 ? t.x0 + 0.5 : t.x1 - 0.5; for (const q of [0.3, 0.7]) { const z = t.z0 + d * q; s.box({ x0: x - 0.3, x1: x + 0.3, z0: z - 0.7, z1: z + 0.7 }, y, y + 1.9, 0, false); s.brush = { tint: [0.16, 0.08, 0.05], layer: L.stone, rough: 1 }; for (const e of [-0.35, 0.35]) s.lathe(x, z + e, [[0.13, y + 1.9], [0.11, y + 2.35]], 7); s.brush = { ...shed, layer: L.brick }; } if (r.chance(0.6)) head(t, 1.2, 1.6, 2.4, y); return; }
  head(t, Math.min(3.4, w * 0.2), Math.min(4, d * 0.2), l.h > 80 ? 4.5 : 3.1, y);
  if (l.h < 100 && l.h > 16 && r.chance(old ? 0.62 : 0.22)) { const p = place(2.6); waterTower(s, p.x, p.z, y + (r.chance(0.4) ? 1.6 : 0.4), r.range(0.85, 1.2)); if (old && w > 20 && r.chance(0.3)) { const q = place(2.6); waterTower(s, q.x, q.z, y + 0.4, 0.8); } }
  for (let i = 0; i < r.int(2, 5); i++) { const p = place(1), k = r.range(0.4, 1.1); s.brush = { tint: [0.24, 0.245, 0.25], layer: L.metal, rough: 0.9, metal: 0.5 }; if (r.chance(0.5)) s.box({ x0: p.x - k, x1: p.x + k, z0: p.z - k * 0.7, z1: p.z + k * 0.7 }, y, y + k * 1.4, 0, false); else s.lathe(p.x, p.z, [[k * 0.32, y], [k * 0.32, y + k * 1.6], [k * 0.55, y + k * 1.65], [k * 0.5, y + k * 2], [0.01, y + k * 2.1]], 8); }
  if (l.h > 118 && r.chance(0.6)) mast(s, (t.x0 + t.x1) / 2, (t.z0 + t.z1) / 2, y + 4, r.range(12, 26));
}

/** A thin mast with red lamps against aeroplanes. */
export function mast(s: Shape, x: number, z: number, y: number, h: number) {
  s.brush = { tint: [0.16, 0.16, 0.17], layer: L.metal, rough: 0.8, metal: 0.6 }; s.lathe(x, z, [[0.4, y], [0.32, y + h * 0.4], [0.2, y + h * 0.42], [0.14, y + h * 0.75], [0.05, y + h]], 6);
  s.glowing([1, 0.045, 0.02], 34, () => { s.lathe(x, z, [[0.05, y + h], [0.42, y + h + 0.3], [0.05, y + h + 0.65]], 6); s.lathe(x, z, [[0.2, y + h * 0.42], [0.5, y + h * 0.42 + 0.25], [0.2, y + h * 0.42 + 0.5]], 6); });
}
export type { RGB };
