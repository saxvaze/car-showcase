import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { hash1 } from '../../core/bake';
import { rng } from '../../core/math';
import { LAYER, type Kit, type Part } from '../../core/types';
import { WATER_Y } from '../plan';
import { clock, farMaterial, WINDOW } from './material';
import { faceOf, Shape, snap, type Box, type RGB } from './shape';
import { LAYER_OF as L } from './textures';
const { Fn, abs, attribute, float, floor, fract, mix, select, smoothstep, step, varying, vec3 } = TSL as any;

const WARM: RGB = [1, 0.72, 0.42], WHITE: RGB = [1, 0.92, 0.8];
/** Beyond the river: x where the other shore begins. */
export const SHORE = 520;

/** The rest of the city: the other shore, towers behind the near roofs, and the bridge. Pictures of light, no lamps. */
export function createSkyline(kit: Kit): Part {
  const root = new THREE.Group(), r = rng(8811), east = new Shape(), land = new Shape(), mat = farMaterial(); root.name = 'skyline'; void kit;
  const tower = (s: Shape, b: Box, h: number, o: { crown?: boolean; dim?: number; spire?: boolean }) => {
    const tint = r.pick<RGB>([[0.16, 0.13, 0.10], [0.09, 0.10, 0.12], [0.20, 0.17, 0.14], [0.06, 0.065, 0.08], [0.13, 0.08, 0.06]]), office = r.chance(0.6), seed = r(), k = o.dim ?? 1, share = office ? r.range(0.22, 0.5) : r.range(0.3, 0.5), power = r.range(0.4, 0.75) * k;
    const steps = h > 90 && r.chance(0.6) ? [[0, 0.62], [0.13, 0.86], [0.24, 1]] : h > 60 && r.chance(0.4) ? [[0, 0.8], [0.14, 1]] : [[0, 1]]; let y = 0;
    for (const [i, [cut, to]] of steps.entries()) {
      const w = (b.x1 - b.x0) * cut, d = (b.z1 - b.z0) * cut, t = { x0: b.x0 + w, x1: b.x1 - w, z0: b.z0 + d, z1: b.z1 - d }, y1 = h * to; if (o.crown && i === steps.length - 1) s.flood = { y0: y, y1: y1 + 6, color: r.pick([WARM, WHITE, [0.55, 0.75, 1] as RGB]), k: 0.75 * k };
      for (const side of ['n', 's', 'e', 'w'] as const) { const f = faceOf(t, side), n = Math.max(2, Math.round(f.len / 3)), m = Math.max(1, Math.round((y1 - y) / 3.7)), bay = f.len / n, floor_ = (y1 - y) / m; s.brush = { tint, layer: L.stone, rough: 1 }; s.glass(f, 0, f.len, y, y1, 0, { bay, floor: floor_, u0: 0, v0: y, ow: snap(bay * (office ? 0.82 : 0.5)), sill: snap(floor_ * 0.28), oh: snap(floor_ * (office ? 0.55 : 0.48)) }, { kind: office ? WINDOW.office : WINDOW.sash, rooms: office ? 3 : 1, share, seed, warm: office ? r.range(0.15, 0.7) : r.range(0.6, 0.95), power, frame: tint, rough: 1, metal: 0 }); }
      s.brush = { tint, layer: L.stone, rough: 1 }; s.quad([t.x0, y1, t.z1], [t.x1, y1, t.z1], [t.x1, y1, t.z0], [t.x0, y1, t.z0]); y = y1; s.flood = null;
    }
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    if (o.spire) { s.brush = { tint: [0.3, 0.28, 0.25], layer: L.metal, rough: 1 }; s.flood = { y0: h, y1: h + 60, color: WHITE, k: 0.9 * k }; s.lathe(cx, cz, [[5, h], [3.4, h + 9], [1.6, h + 14], [0.9, h + 32], [0.3, h + 46]], 6); s.flood = null; }
    if (h > 120 && r.chance(0.6)) s.glowing([1, 0.05, 0.02], 22 * k, () => s.lathe(cx, cz, [[0.1, h + (o.spire ? 46 : 0)], [1.0, h + (o.spire ? 47 : 1)], [0.1, h + (o.spire ? 48 : 2)]], 5));
    else if (h > 70 && r.chance(0.25)) s.glowing(r.pick([WHITE, [0.5, 0.75, 1] as RGB, WARM]), 1.6 * k, () => s.ring({ x0: b.x0 - 0.2, x1: b.x1 + 0.2, z0: b.z0 - 0.2, z1: b.z1 + 0.2 }, 'nesw', [[0, 0], [0, 2.2]], h - 4));
  };
  /** Where the far shore piles up: two hills of towers with lower ground between. */
  const hill = (z: number) => Math.exp(-(((z + 130) / 170) ** 2)) + 0.8 * Math.exp(-(((z - 330) / 130) ** 2)) + 0.22;
  const row = (x: number, depth: number, lo: number, hi: number, gap: number) => { for (let z = -900; z < 900; ) { const w = r.range(20, 44), d = r.range(0.6, 1) * depth, x0 = x + r.range(0, depth - d); if (!r.chance(gap)) { const k = hill(z), h = r.range(lo, lo + (hi - lo) * k) * r.range(0.8, 1.1); tower(east, { x0, x1: x0 + d, z0: z, z1: z + w * 0.88 }, h, { crown: h > 110 && r.chance(0.45), spire: h > 190 && r.chance(0.45) }); } z += w; } };
  row(SHORE + 14, 40, 12, 46, 0.12); row(SHORE + 70, 46, 24, 120, 0.12); row(SHORE + 150, 50, 50, 210, 0.2); row(SHORE + 260, 60, 80, 300, 0.42);
  // Embankment with its own string of lamps.
  east.brush = { tint: [0.08, 0.075, 0.07], layer: L.stone, rough: 1 }; east.box({ x0: SHORE, x1: SHORE + 330, z0: -950, z1: 950 }, WATER_Y - 2, 2.2, 0, false); for (let z = -900; z < 900; z += 17) east.glowing(z % 3 ? WARM : WHITE, 13, () => east.lathe(SHORE + 4, z + r.range(-2, 2), [[0.05, 8.2], [0.42, 8.6], [0.05, 9]], 5));
  // Dim giants behind the near rows, seen above the roofs at the ends of the streets.
  const behind = (n: number, x: [number, number], z: [number, number], lo: number, hi: number) => { for (let i = 0; i < n; i++) { const w = r.range(24, 42), d = r.range(24, 42), cx = x[0] + ((i + r.range(0.15, 0.85)) / n) * (x[1] - x[0]), cz = r.range(...z), h = r.range(lo, hi); tower(land, { x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2 }, h, { crown: r.chance(0.3), spire: h > 230 && r.chance(0.5), dim: 0.75 }); } };
  behind(9, [-270, 190], [-350, -330], 90, 190); behind(9, [-330, 240], [-520, -400], 150, 300); behind(9, [-270, 200], [360, 390], 90, 180); behind(8, [-300, 230], [430, 540], 140, 280);
  for (const [x, n, lo, hi] of [[-340, 11, 80, 170], [-470, 10, 130, 280]] as const) for (let i = 0; i < n; i++) { const w = r.range(24, 42), cz = -330 + ((i + r.range(0.2, 0.8)) / n) * 660, h = r.range(lo, hi), cx = x + r.range(-16, 16); tower(land, { x0: cx - w / 2, x1: cx + w / 2, z0: cz - w / 2, z1: cz + w / 2 }, h, { crown: r.chance(0.3), spire: h > 230 && r.chance(0.4), dim: 0.75 }); }
  const cars = bridge(east);
  for (const [s, name] of [[east, 'skyline east'], [land, 'skyline land']] as const) { const m = new THREE.Mesh(s.geometry(), mat); m.name = name; m.layers.enable(LAYER.PROBE); m.matrixAutoUpdate = false; root.add(m); }
  root.add(cars);
  return { object: root, update(f) { clock.value = f.t; } };
}

/** Hung between two stone towers, a string of lamps on every cable. */
function bridge(s: Shape): THREE.Mesh {
  const A = [222, -540], B = [612, -250], len = Math.hypot(B[0] - A[0], B[1] - A[1]), dx = (B[0] - A[0]) / len, dz = (B[1] - A[1]) / len, on = (u: number, side: number, y: number): [number, number, number] => [A[0] + dx * u - dz * side, y, A[1] + dz * u + dx * side], DECK = 40, TOP = 104, t0 = len * 0.22, t1 = len * 0.78, half = 8.5;
  const slab = (u0: number, u1: number, w0: number, w1: number, y0: number, y1: number) => { const p = (u: number, w: number, y: number) => on(u, w, y); s.quad(p(u0, w1, y0), p(u1, w1, y0), p(u1, w1, y1), p(u0, w1, y1)); s.quad(p(u1, w0, y0), p(u0, w0, y0), p(u0, w0, y1), p(u1, w0, y1)); s.quad(p(u1, w1, y0), p(u1, w0, y0), p(u1, w0, y1), p(u1, w1, y1)); s.quad(p(u0, w0, y0), p(u0, w1, y0), p(u0, w1, y1), p(u0, w0, y1)); s.quad(p(u0, w1, y1), p(u1, w1, y1), p(u1, w0, y1), p(u0, w0, y1)); s.quad(p(u0, w0, y0), p(u1, w0, y0), p(u1, w1, y0), p(u0, w1, y0)); };
  s.brush = { tint: [0.10, 0.11, 0.13], layer: L.metal, rough: 1 }; slab(-60, len + 60, -half, half, DECK - 1.2, DECK); for (const w of [-half, half - 0.6]) { slab(-60, len + 60, w, w + 0.6, DECK + 3.4, DECK + 4); for (let u = -60; u < len + 60; u += 7) s.rod(on(u, w + 0.3, DECK), on(u + 3.5, w + 0.3, DECK + 3.7), 0.2, 3), s.rod(on(u + 3.5, w + 0.3, DECK + 3.7), on(u + 7, w + 0.3, DECK), 0.2, 3); }
  // Towers of stone: dark feet in the water, then five storeys of panels between bands, each lit from the ledge below it.
  const STONE = { tint: [0.24, 0.215, 0.185] as RGB, layer: L.stone, rough: 1 }, PIER = { tint: [0.085, 0.078, 0.07] as RGB, layer: L.stone, rough: 1 }, n = 5, rise = (TOP - DECK) / n, lamp = (y: number, k: number) => { s.flood = { y0: y - 1, y1: y + rise * 1.9, color: [1, 0.80, 0.55], k }; };
  for (const u of [t0, t1]) {
    for (const w of [-half - 3.4, half - 0.4]) {
      s.flood = null; s.brush = PIER; slab(u - 3.6, u + 3.6, w, w + 3.8, WATER_Y - 2, DECK); slab(u - 4.6, u + 4.6, w - 0.8, w + 4.6, WATER_Y - 2, 8);
      for (let i = 0; i < n; i++) { const y = DECK + i * rise; lamp(y, 0.62 - i * 0.05); s.brush = PIER; slab(u - 3, u + 3, w + 0.4, w + 3.4, y, y + rise); s.brush = STONE; for (const q of [-3.6, 2.5]) for (const e of [0, 2.7]) slab(u + q, u + q + 1.1, w + e, w + e + 1.1, y, y + rise); s.flood = null; s.brush = STONE; slab(u - 4, u + 4, w - 0.4, w + 4.2, y + rise - 1.3, y + rise); }
    }
    s.brush = STONE; lamp(DECK + rise * 2.6, 0.5); slab(u - 2.6, u + 2.6, -half, half, DECK + rise * 3 - 3, DECK + rise * 3); lamp(TOP - 9, 0.5); slab(u - 2.6, u + 2.6, -half, half, TOP - 8, TOP); s.flood = null; slab(u - 2.6, u + 2.6, -half, half, DECK - 6, DECK - 1.2); slab(u - 4.6, u + 4.6, -half - 4.6, half + 4.6, TOP, TOP + 2.2);
    // Pointed arches under the two beams.
    for (const y of [DECK + rise * 3 - 3, TOP - 8]) for (const [a, c] of [[-half, 0], [half, 0]]) { const p = (w: number, v: number, o: number) => on(u + o, w, v); lamp(y - 12, 0.5); for (const o of [-2.6, 2.6]) { const A = p(a, y, o), B = p(a, y - 9, o), C = p(a * 0.72, y - 3.6, o), D = p(c, y, o); if ((a < 0) === (o > 0)) { s.quad(B, C, D, A); } else s.quad(A, D, C, B); } }
    s.flood = null; s.glowing([1, 0.05, 0.02], 26, () => { for (const w of [-half - 2, half + 2]) { const [x, y, z] = on(u, w, TOP + 3); s.lathe(x, z, [[0.05, y - 0.7], [0.7, y], [0.05, y + 0.7]], 5); } });
  }
  const cable = (u: number) => (u < t0 ? DECK + 4 + (TOP - DECK - 4) * ((u + 60) / (t0 + 60)) ** 1.25 : u > t1 ? DECK + 4 + (TOP - DECK - 4) * ((len + 60 - u) / (len + 60 - t1)) ** 1.25 : DECK + 7 + (TOP - DECK - 7) * ((u - (t0 + t1) / 2) / ((t1 - t0) / 2)) ** 2);
  for (const w of [-half - 1.2, half + 1.2]) for (let u = -60; u < len + 60; u += 7.5) { s.brush = { tint: [0.13, 0.13, 0.14], layer: L.metal, rough: 1 }; s.rod(on(u, w, cable(u)), on(u + 7.5, w, cable(Math.min(len + 60, u + 7.5))), 0.42, 4); s.rod(on(u, w, cable(u)), on(u, w, DECK), 0.11, 3); s.glowing([0.86, 0.94, 1], 15, () => { const [x, y, z] = on(u, w, cable(u) + 0.8); s.lathe(x, z, [[0.04, y - 0.5], [0.5, y], [0.04, y + 0.5]], 5); }); }
  for (let u = -50; u < len + 50; u += 26) s.glowing(WARM, 11, () => { const [x, y, z] = on(u, 0, DECK + 9); s.lathe(x, z, [[0.04, y - 0.35], [0.4, y], [0.04, y + 0.35]], 5); });
  // Cars: beads of light that run along two strips.
  const g = new THREE.BufferGeometry(), pos: number[] = [], run: number[] = [], idx: number[] = []; for (const [w, way] of [[-4.5, 1], [4.5, -1]]) { const o = pos.length / 3; for (const [u, y] of [[-60, DECK + 0.4], [len + 60, DECK + 0.4], [len + 60, DECK + 1.7], [-60, DECK + 1.7]]) { pos.push(...on(u, w, y)); run.push(u, (y - DECK - 0.4) / 1.3, way); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aRun', new THREE.Float32BufferAttribute(run, 3)); g.setIndex(idx); g.computeBoundingSphere();
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  m.colorNode = Fn(() => { const a = varying(attribute('aRun', 'vec3')), at = a.x.sub(clock.mul(a.z).mul(15)).div(19), id = floor(at), f = fract(at).sub(0.5).mul(19), there = step(hash1(TSL.vec2(id, a.z)), 0.62), off = hash1(TSL.vec2(id, 7.7)).sub(0.5).mul(9), d = smoothstep(1.7, 0.3, abs(f.sub(off))).mul(smoothstep(0.5, 0.1, abs(a.y.sub(0.5)))); return mix(vec3(1, 0.9, 0.72).mul(9), vec3(1, 0.06, 0.02).mul(6), select(a.z.greaterThan(0), float(1), float(0))).mul(d).mul(there); })();
  const mesh = new THREE.Mesh(g, m); mesh.name = 'cars on the bridge'; mesh.matrixAutoUpdate = false; return mesh;
}
