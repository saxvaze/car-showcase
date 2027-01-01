import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from '../../core/bake';
import { LAYER } from '../../core/types';
import { caster, hullGeometry, weld, type Hull } from '../../core/cast';
import { AVENUES, PLAZA, STREETS } from '../plan';
import type { Prints } from './prints';
import { Heap, type Shape } from './sculpt';
import type { GroundMaps } from './tar';
const { abs, attribute, cameraViewMatrix, clamp, float, mix, normalWorldGeometry, positionWorld, smoothstep, step, texture, uv, vec2, vec3, vec4 } = TSL as any;

/** One material for everything that stands on the street. What a corner is made of comes with the corner, see `sculpt.ts`. */
export function propsMaterial(prints: Prints, maps: GroundMaps): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }) as N, c = attribute('tint', 'vec4'), s = attribute('surf', 'vec4'), ink = texture(prints.texture, uv()), n = normalWorldGeometry, flat = step(0.72, abs(n.y)), kind = c.w.mul(8);
  const is = (k: number) => step(k - 0.5, kind).mul(step(kind, k + 0.5)), P = positionWorld, side = vec2(P.x.add(P.z), P.y), at = mix(side, P.xz, flat), bark = is(3);
  const dirt = texture(maps.wear, at.div(1.9)).toVar(), fine = texture(maps.slab, mix(at.div(0.9), vec2(side.x.mul(2.6), side.y.mul(0.35)), bark)).toVar();
  // Soot gathers low down and in patches; rain has washed the tops.
  const low = smoothstep(0.75, 0.12, P.y), soot = clamp(low.mul(0.45).add(dirt.x.sub(0.5).mul(0.8)).add(dirt.w.sub(0.5).mul(0.6)), 0, 0.7), up = smoothstep(0.35, 0.9, n.y), glow = s.z.mul(s.z).mul(24).toVar(), own = step(0.004, glow);
  const base = c.rgb.mul(c.rgb).mul(ink.rgb).toVar();
  m.colorNode = vec4(base.mul(mix(soot.oneMinus(), float(0.12), own)).mul(mix(float(1), fine.z.mul(1.5).add(0.25), bark)), 1);
  m.roughnessNode = clamp(s.x.mul(dirt.w.mul(0.7).add(0.68)).add(soot.mul(0.22)).mul(mix(float(1), float(0.55), up)), 0.06, 1); m.metalnessNode = s.y.mul(soot.mul(0.5).oneMinus());
  m.emissiveNode = base.mul(glow);
  // Cast and painted metal is never quite even. Bark is not even at all.
  const rough = fine.xy.mul(2).sub(1).mul(mix(float(0.07), float(1.3), bark)); m.normalNode = cameraViewMatrix.mul(vec4(n.add(vec3(rough.x, rough.y, rough.x.negate()).mul(vec3(1, float(1).sub(bark), 1))), 0)).xyz.normalize();
  return m;
}

/** The street is cut into one piece per crossing, so that what is behind the camera or round the corner costs nothing. */
export interface Piece { col: number; row: number; main: Heap; fine: Heap; leaves: THREE.Object3D[]; meshes: THREE.Object3D[]; small: THREE.Object3D[]; /** Throws the shadows, in tiles, so that a lamp draws only what stands near it. */ shade: THREE.Group }
/** Side of such a tile. */
export const TILE = 24;
export const tileOf = (x: number, z: number) => Math.round(x / TILE) * 4096 + Math.round(z / TILE);
export class Pieces {
  readonly all: Piece[] = [];
  constructor() { for (let col = 0; col < AVENUES.length; col++) for (let row = 0; row < STREETS.length; row++) this.all.push({ col, row, main: new Heap(), fine: new Heap(), leaves: [], meshes: [], small: [], shade: new THREE.Group() }); }
  static col = (x: number) => Math.min(AVENUES.length - 1, Math.max(0, Math.round((x - AVENUES[0].at) / 120)));
  static row = (z: number) => Math.min(STREETS.length - 1, Math.max(0, Math.round((z - STREETS[0].at) / 120)));
  at(x: number, z: number) { return this.all[Pieces.col(x) * STREETS.length + Pieces.row(z)]; }
  private hulls = new Map<Shape, Hull>(); private stamps = new Map<Piece, Map<number, { h: Hull; x: number; y: number; z: number; yaw: number; k: number }[]>>();
  /** Stamps a shape. Small things are left out of the mirror and disappear in the distance; for those it says where their corners are. */
  put(s: Shape, x: number, y: number, z: number, yaw = 0, o: { fine?: boolean; k?: number; tint?: number } = {}) { const p = this.at(x, z), from = p.fine.verts; (o.fine ? p.fine : p.main).put(s, x, y, z, yaw, o.k ?? 1, o.tint ?? 1); if (o.fine) return { from, n: p.fine.verts - from, mesh: () => p.small[0] as THREE.Mesh | undefined };
    let h = this.hulls.get(s), tiles = this.stamps.get(p); if (!h) this.hulls.set(s, (h = weld(s.pos, s.idx, 0.025))); if (!tiles) this.stamps.set(p, (tiles = new Map()));
    const key = tileOf(x, z), list = tiles.get(key), stamp = { h, x, y, z, yaw, k: o.k ?? 1 }; if (list) list.push(stamp); else tiles.set(key, [stamp]);
  }

  build(material: THREE.Material, into: THREE.Object3D) {
    for (const p of this.all) for (const heap of ['main', 'fine'] as const) {
      if (p[heap].empty) continue; const mesh = new THREE.Mesh(p[heap].build(), material); mesh.name = `${heap} ${p.col}${p.row}`; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      if (heap === 'main') { p.meshes.push(mesh); } else { mesh.layers.set(LAYER.FINE); p.small.push(mesh); } into.add(mesh);
    }
    const dull = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    for (const p of this.all) {
      p.shade.name = `shade ${p.col}${p.row}`; into.add(p.shade);
      for (const list of this.stamps.get(p)?.values() ?? []) {
        const pos = new Float32Array(list.reduce((n, s) => n + s.h.pos.length, 0)), idx = new Uint32Array(list.reduce((n, s) => n + s.h.idx.length, 0)); let a = 0, b = 0;
        for (const { h, x, y, z, yaw, k } of list) { const c = Math.cos(yaw) * k, d = Math.sin(yaw) * k, from = a / 3; for (let i = 0; i < h.pos.length; i += 3) { const px = h.pos[i], pz = h.pos[i + 2]; pos[a++] = x + px * c + pz * d; pos[a++] = y + h.pos[i + 1] * k; pos[a++] = z + pz * c - px * d; } for (const i of h.idx) idx[b++] = from + i; }
        if (b) { const mesh = caster(hullGeometry({ pos, idx }), dull); mesh.name = 'shade'; mesh.matrixAutoUpdate = false; p.shade.add(mesh); }
      }
    }
    this.hulls.clear(); this.stamps.clear();
  }
  /** What is far off is left out of the mirror; its lamps and windows are what one sees there. Down in a street one sees along it and along the avenue; what is round the corner is behind houses, except across the Square. From above one sees everything. */
  see(eye: THREE.Vector3, focus: THREE.Vector3) {
    const c = Pieces.col(eye.x), r = Pieces.row(eye.z), high = eye.y > 16;
    // Shadows belong to the car, not to the eye: no lamp that throws one reaches further from it than this.
    for (const p of this.all) p.shade.visible = Math.abs(focus.x - AVENUES[p.col].at) < 140 && Math.abs(focus.z - STREETS[p.row].at) < 140;
    for (const p of this.all) { const dc = Math.abs(p.col - c), dr = Math.abs(p.row - r), mx = (AVENUES[p.col].at + AVENUES[c].at) / 2, mz = (STREETS[p.row].at + STREETS[r].at) / 2, on = high || dc === 0 || dr === 0 || (dc === 1 && dr === 1 && mx > PLAZA.kerb.x0 && mx < PLAZA.kerb.x1 && mz > PLAZA.kerb.z0 && mz < PLAZA.kerb.z1), far = Math.hypot(Math.max(0, Math.abs(eye.x - AVENUES[p.col].at) - 60), Math.max(0, Math.abs(eye.z - STREETS[p.row].at) - 60)); for (const m of p.meshes) { m.visible = on; m.layers.set(far > 110 ? LAYER.FINE : LAYER.ALL); } for (const m of p.leaves as THREE.Mesh[]) { m.visible = on; m.layers.set(far > 45 ? LAYER.FINE : LAYER.ALL); const n = m.geometry.index!.count; m.geometry.setDrawRange(0, far > 45 ? Math.ceil(n / 12) * 6 : n); } for (const m of p.small) m.visible = on && far < 42; }
  }
}
