import type * as THREE from 'three/webgpu';
import { clamp } from '../../core/math';
import { KERB } from '../plan';
import { FELLED, THIN, type Thing } from './layout';

/** Seconds until it lies, and how far the blow carries it, metres. */
const FALL = 0.42, CARRY = 0.7;
/** Where the corners of one thing are in the mesh it shares with its street. */
interface Place { from: number; n: number; mesh: () => THREE.Mesh | undefined }

/** Turns a corner that stands `a` ahead of the edge a thing falls over and `up` above it. Written into `out`. */
export function tip(a: number, up: number, angle: number, out: { a: number; up: number }) { const c = Math.cos(angle), s = Math.sin(angle); out.a = a * c + up * s; out.up = up * c - a * s; return out; }

/**
 * Meters, sign poles, bins and the like give way when the car drives into them. They share one mesh per crossing, so a falling one
 * moves its own corners in that mesh, for half a second, and then lies there: a city without a mess costs nothing.
 */
export class Topple {
  private places = new Map<Thing, Place>(); private seen = FELLED.length; private falling: { t: Thing; p: Place; mesh: THREE.Mesh; pos: Float32Array; nor: Float32Array; age: number }[] = []; private out = { a: 0, up: 0 };
  add(t: Thing, p: Place) { this.places.set(t, p); }

  update(dt: number) {
    for (; this.seen < FELLED.length; this.seen++) { const t = FELLED[this.seen], p = this.places.get(t), mesh = p?.mesh(); if (!p || !mesh) continue; const a = mesh.geometry.attributes, cut = (b: unknown) => (b as THREE.BufferAttribute).array.slice(p.from * 3, (p.from + p.n) * 3) as Float32Array; this.falling.push({ t, p, mesh, pos: cut(a.position), nor: cut(a.normal), age: 0 }); }
    for (let i = this.falling.length - 1; i >= 0; i--) { const f = this.falling[i]; f.age += dt; this.turn(f, clamp(f.age / FALL, 0, 1)); if (f.age >= FALL) this.falling.splice(i, 1); }
  }

  private turn({ t, p, mesh, pos, nor }: (typeof this.falling)[number], k: number) {
    const { x: dx, z: dz } = t.down!, edge = THIN[t.kind]!.edge, angle = (Math.PI / 2) * k * k, far = CARRY * k * (2 - k), { out } = this, P = mesh.geometry.attributes.position as THREE.BufferAttribute, N = mesh.geometry.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < p.n * 3; i += 3) {
      const rx = pos[i] - t.x, rz = pos[i + 2] - t.z, side = rz * dx - rx * dz, o = p.from * 3 + i; tip(rx * dx + rz * dz - edge, pos[i + 1] - KERB, angle, out); const a = out.a + edge + far;
      P.array[o] = t.x + a * dx - side * dz; P.array[o + 1] = KERB + out.up; P.array[o + 2] = t.z + a * dz + side * dx;
      const nx = nor[i], nz = nor[i + 2], ns = nz * dx - nx * dz; tip(nx * dx + nz * dz, nor[i + 1], angle, out); N.array[o] = out.a * dx - ns * dz; N.array[o + 1] = out.up; N.array[o + 2] = out.a * dz + ns * dx;
    }
    for (const b of [P, N]) { b.addUpdateRange(p.from * 3, p.n * 3); b.needsUpdate = true; }
  }
}
