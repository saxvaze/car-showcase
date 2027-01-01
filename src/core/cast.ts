import * as THREE from 'three/webgpu';
import { LAYER } from './types';

/**
 * Stand-ins that throw shadows. A shadow picture has a grain of about three centimetres, so bolts, bevels and
 * mouldings only cost time in it. A stand-in keeps the outline and drops everything smaller than `grain`.
 */
export interface Hull { pos: Float32Array; idx: Uint32Array }

/** Joins all corners that share a little cube of space; triangles that shrink to a line or a point go away. */
export function weld(pos: ArrayLike<number>, idx: ArrayLike<number>, grain: number): Hull {
  const at = new Map<number, number>(), to = new Uint32Array(pos.length / 3), out: number[] = [], tri: number[] = [], cell = (v: number) => Math.round(v / grain) + 65536;
  for (let i = 0; i < to.length; i++) {
    const key = (cell(pos[i * 3]) * 131072 + cell(pos[i * 3 + 1])) * 131072 + cell(pos[i * 3 + 2]); let n = at.get(key);
    if (n === undefined) { n = out.length / 3; at.set(key, n); out.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); } to[i] = n;
  }
  for (let i = 0; i < idx.length; i += 3) { const a = to[idx[i]], b = to[idx[i + 1]], c = to[idx[i + 2]]; if (a !== b && b !== c && c !== a) tri.push(a, b, c); }
  return { pos: Float32Array.from(out), idx: Uint32Array.from(tri) };
}

/** One hull out of several geometries that share a space. */
export function hullOf(parts: THREE.BufferGeometry[], grain: number): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  for (const g of parts) { const p = g.attributes.position, from = pos.length / 3; for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i)); if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(from + g.index.getX(i)); else for (let i = 0; i < p.count; i++) idx.push(from + i); }
  return hullGeometry(weld(pos, idx, grain));
}

export function hullGeometry({ pos, idx }: Hull): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(pos.length / 3 > 65535 ? idx : Uint16Array.from(idx), 1)); g.computeBoundingSphere(); return g;
}

/** Never drawn by a camera, only by lamps. */
export function caster(g: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh { const mesh = new THREE.Mesh(g, material); mesh.castShadow = true; mesh.layers.set(LAYER.CAST); return mesh; }
