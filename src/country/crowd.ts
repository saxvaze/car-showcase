import * as THREE from 'three/webgpu';
import { LAYER, type Frame, type Part } from '../core/types';
import { lens } from './foliage';

/** One shape of a plant or stone: how it looks up to `until` metres from the camera. */
export interface Level { geometry: THREE.BufferGeometry; material: THREE.Material; until: number }
export interface Kind { name: string; levels: Level[]; /** What the sun sees instead; drawn up to `shade` metres from the car. */ hull?: THREE.BufferGeometry; hullMaterial?: THREE.Material; shade?: number; /** Radius round its middle and how high that is, for a scale of 1. */ radius: number; middle: number }
/** Everything of one kind: east, height, south, scale, and turn, tint, and two free numbers. */
export class Spots { data: number[] = []; get count() { return this.data.length / 8; } add(x: number, y: number, z: number, k: number, yaw: number, tint: number, a = 0, b = 0) { this.data.push(x, y, z, k, yaw, tint, a, b); } }

interface Lot { geometry: THREE.InstancedBufferGeometry; a: THREE.InstancedInterleavedBuffer; data: Float32Array; n: number; mesh: THREE.Mesh }
/** How far from its edge a level starts to dissolve into the next one, as a share of the distance. */
const BLEND = 0.12;

/**
 * Thousands of plants and stones, each drawn by itself at the fineness its distance deserves. Every frame the
 * processor goes through all of them (a few thousand numbers, a tenth of a millisecond), leaves out what the camera
 * does not see and writes one list for each level. So there is one draw call for each level and not one for each tile.
 * The shader finds `spot` (x, y, z, scale) and `own` (turn, tint, a, b) in the instance; the sign of the scale is always plus,
 * and `fade` (-1..1) tells how much of it is dissolved: below zero it is on its way in, above on its way out.
 */
export class Crowd implements Part {
  readonly object = new THREE.Group(); private lots: Lot[] = []; private shadow: Lot | null = null; private data: Float32Array; private frustum = new THREE.Frustum(); private m = new THREE.Matrix4(); private ball = new THREE.Sphere(); private shaded = new THREE.Vector3(1e6, 0, 0);
  /** Drawn in the last frame, for measuring. */ drawn = 0;
  constructor(readonly kind: Kind, spots: Spots, private camera: THREE.PerspectiveCamera, private reach = 1) {
    this.data = Float32Array.from(spots.data); const n = spots.count; this.object.name = kind.name;
    kind.levels.forEach((l, i) => { let most = n; if (l.until < 200 && n > 400) most = Math.min(n, this.densest(l.until * reach * (1 + BLEND))); this.lots.push(this.lot(l.geometry, l.material, most, `${kind.name} ${i}`)); });
    if (kind.hull) { this.shadow = this.lot(kind.hull, kind.hullMaterial!, Math.min(n, this.densest(kind.shade ?? 120)), `${kind.name} shadow`); this.shadow.mesh.layers.set(LAYER.CAST); this.shadow.mesh.castShadow = true; this.shadow.mesh.receiveShadow = false; }
  }
  /** The most that can lie within a distance anywhere, with some room to spare: so large the list has to be. */
  private densest(r: number): number { const cells = new Map<number, number>(), d = this.data; for (let i = 0; i < d.length; i += 8) { const k = Math.floor(d[i] / r) * 8192 + Math.floor(d[i + 2] / r); cells.set(k, (cells.get(k) ?? 0) + 1); } let most = 0; for (const k of cells.keys()) { let s = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) s += cells.get(k + a * 8192 + b) ?? 0; most = Math.max(most, s); } return most; }
  private lot(from: THREE.BufferGeometry, material: THREE.Material, most: number, name: string): Lot {
    const geometry = new THREE.InstancedBufferGeometry(); geometry.index = from.index; for (const k of Object.keys(from.attributes)) geometry.setAttribute(k, from.attributes[k]); const data = new Float32Array(Math.max(1, most) * 9), a = new THREE.InstancedInterleavedBuffer(data, 9); a.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('spot', new THREE.InterleavedBufferAttribute(a, 4, 0)); geometry.setAttribute('own', new THREE.InterleavedBufferAttribute(a, 4, 4)); geometry.setAttribute('fade', new THREE.InterleavedBufferAttribute(a, 1, 8)); geometry.instanceCount = 0;
    const mesh = new THREE.Mesh(geometry, material); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.name = name; this.object.add(mesh); return { geometry, a, data, n: 0, mesh };
  }
  private put(l: Lot, i: number, fade: number) { const o = l.n * 9; if (o + 9 > l.data.length) return; const d = this.data, t = l.data; t[o] = d[i]; t[o + 1] = d[i + 1]; t[o + 2] = d[i + 2]; t[o + 3] = d[i + 3]; t[o + 4] = d[i + 4]; t[o + 5] = d[i + 5]; t[o + 6] = d[i + 6]; t[o + 7] = d[i + 7]; t[o + 8] = fade; l.n++; }
  private send(l: Lot) { l.geometry.instanceCount = l.n; l.mesh.visible = l.n > 0; if (!l.n) return; l.a.clearUpdateRanges(); l.a.addUpdateRange(0, l.n * 9); l.a.needsUpdate = true; }

  update(f: Frame) {
    const { camera, lots, data: d, kind, ball } = this, { levels } = kind, eye = f.eye; this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem); for (const l of lots) l.n = 0; this.drawn = 0;
    // A long lens asks for finer plants further away.
    const near = Math.min(1.15, Math.max(0.4, Math.tan((camera.fov * Math.PI) / 360) / 0.414)); lens.value = near;
    const last = levels[levels.length - 1].until * this.reach;
    for (let i = 0; i < d.length; i += 8) {
      const x = d[i] - eye.x, z = d[i + 2] - eye.z, y = d[i + 1] - eye.y, off = Math.sqrt(x * x + y * y + z * z); if (off > last) continue; const k = d[i + 3]; ball.center.set(d[i], d[i + 1] + kind.middle * k, d[i + 2]); ball.radius = kind.radius * k; if (!this.frustum.intersectsSphere(ball)) continue; this.drawn++;
      for (let n = 0; n < lots.length; n++) { const until = (levels[n].until * this.reach) / (n + 1 < lots.length ? near : 1), soft = until * (1 - BLEND); if (off < until) { const out = off > soft ? (off - soft) / (until - soft) : 0; this.put(lots[n], i, out); if (out > 0 && n + 1 < lots.length) this.put(lots[n + 1], i, out - 1); break; } }
    }
    for (const l of lots) this.send(l);
    // The sun sees all of them round the car, also those behind the camera. They do not move, so the list is made anew only now and then.
    const s = this.shadow; if (s && this.shaded.distanceToSquared(f.focus) > 64) { this.shaded.copy(f.focus); s.n = 0; const r = (kind.shade ?? 120) ** 2; for (let i = 0; i < d.length; i += 8) { const x = d[i] - f.focus.x, z = d[i + 2] - f.focus.z; if (x * x + z * z < r) this.put(s, i, 0); } this.send(s); }
  }
}
