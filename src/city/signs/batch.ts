import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { hash1, type N } from '../../core/bake';
import { LAYER } from '../../core/types';
import type { Cut } from './type';
import type { Step } from './wall';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { attribute, dot, float, floor, fract, mix, normalView, positionViewDirection, select, smoothstep, step, texture, uniform, uv, vec2, vec3 } = TSL as any;

/** What a piece is made of. `art` takes its colour from the sheet and shines with it; a bulb is a bead, a tube is glass with a hot middle. */
export interface Look { color?: THREE.ColorRepresentation; rough?: number; metal?: number; /** How strongly it shines. */ glow?: number; kind?: 'plain' | 'art' | 'bulb' | 'tube'; cut?: Cut; /** Of a chase or a flicker. */ phase?: number; /** Above 0: rounds a second of a chase. Below 0: a bad transformer. */ speed?: number }
const KIND = { plain: 0, art: 1, bulb: 2, tube: 3 } as const;
export const STEEL: Look = { color: '#2b2d31', rough: 0.55, metal: 0.8 }, IRON: Look = { color: '#17181b', rough: 0.7, metal: 0.55 };

interface Cell { pos: number[]; nor: number[]; uv: number[]; col: number[]; surf: number[]; anim: number[]; idx: number[] }
const CELL = 120, c3 = new THREE.Color(), v = new THREE.Vector3(), nm = new THREE.Matrix3();

/** Everything that hangs and is not a screen, poured into one material and a few pieces of the map. */
export class Batch {
  private cells = new Map<string, Cell>(); private white: Cut;
  constructor(white: Cut) { this.white = white; }
  private cell(x: number, z: number) { const k = `${Math.round((x - 60) / CELL)},${Math.round((z - 60) / CELL)}`; let c = this.cells.get(k); if (!c) this.cells.set(k, (c = { pos: [], nor: [], uv: [], col: [], surf: [], anim: [], idx: [] })); return c; }
  private paint(c: Cell, l: Look) { c3.set(l.color ?? '#ffffff'); c.col.push(c3.r, c3.g, c3.b); c.surf.push(l.rough ?? 0.6, l.metal ?? 0, l.glow ?? 0, KIND[l.kind ?? 'plain']); c.anim.push(l.phase ?? 0, l.speed ?? 0); }

  /** Any geometry, put where `m` says. */
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, look: Look) {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, i = g.index, c = this.cell(m.elements[12], m.elements[14]), base = c.pos.length / 3, w = look.cut ?? this.white; nm.getNormalMatrix(m); const flip = m.determinant() < 0;
    for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k).applyMatrix4(m); c.pos.push(v.x, v.y, v.z); v.fromBufferAttribute(n, k).applyMatrix3(nm).normalize(); c.nor.push(v.x, v.y, v.z); const a = look.cut && u ? u.getX(k) : 0.5, b = look.cut && u ? u.getY(k) : 0.5; c.uv.push(w.u0 + (w.u1 - w.u0) * a, w.v0 + (w.v1 - w.v0) * b); this.paint(c, look); }
    const count = i ? i.count : p.count, at = (k: number) => base + (i ? i.getX(k) : k); for (let k = 0; k < count; k += 3) c.idx.push(at(k), at(flip ? k + 2 : k + 1), at(flip ? k + 1 : k + 2));
  }
  /** A loose list of points with normals: what `tubes.ts` makes. */
  mesh(o: { pos: number[]; nor: number[]; idx: number[] }, m: THREE.Matrix4, look: Look) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.nor, 3)); g.setIndex(o.idx); this.add(g, m, look); }

  /** A beam of rectangular section along a path on the wall: `from`..`to` metres outwards, `y0`..`y1` high. */
  ribbon(path: Step[], y0: number, y1: number, from: number, to: number, look: Look) {
    const c = this.cell(path[0].x, path[0].z), w = this.white, corner = (p: Step, d: number, y: number) => [p.x + p.nx * d, y, p.z + p.nz * d];
    const quad = (a: number[], b: number[], d: number[], e: number[], n: number[], n2 = n) => { const k = c.pos.length / 3; for (const [q, m] of [[a, n], [b, n2], [d, n2], [e, n]]) { c.pos.push(...q); c.nor.push(...m); c.uv.push((w.u0 + w.u1) / 2, (w.v0 + w.v1) / 2); this.paint(c, look); } c.idx.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    for (let i = 0; i + 1 < path.length; i++) {
      const p = path[i], q = path[i + 1], n = [p.nx, 0, p.nz], m = [q.nx, 0, q.nz];
      quad(corner(p, to, y0), corner(q, to, y0), corner(q, to, y1), corner(p, to, y1), n, m); quad(corner(p, to, y1), corner(q, to, y1), corner(q, from, y1), corner(p, from, y1), [0, 1, 0]); quad(corner(p, from, y0), corner(q, from, y0), corner(q, to, y0), corner(p, to, y0), [0, -1, 0]);
    }
    const a = path[0], z = path[path.length - 1], l = [a.nz * -1, 0, a.nx], r = [z.nz, 0, -z.nx]; quad(corner(a, from, y0), corner(a, to, y0), corner(a, to, y1), corner(a, from, y1), l); quad(corner(z, to, y0), corner(z, from, y0), corner(z, from, y1), corner(z, to, y1), r);
  }

  /** One mesh for each piece of the map. */
  build(sheet: THREE.Texture, time: N): THREE.Group {
    const group = new THREE.Group(), material = signMaterial(sheet, time);
    for (const [k, c] of this.cells) {
      const g = new THREE.BufferGeometry(), f = (name: string, a: number[], n: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
      f('position', c.pos, 3); f('normal', c.nor, 3); f('uv', c.uv, 2); f('color', c.col, 3); f('surf', c.surf, 4); f('anim', c.anim, 2); g.setIndex(c.idx); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, material); mesh.name = `signs ${k}`; mesh.layers.enable(LAYER.PROBE); mesh.matrixAutoUpdate = false; group.add(mesh);
    }
    return group;
  }
}

/** Is this lamp on: 1 or 0, with the short afterglow of a filament. `anim` is phase and speed. */
export const lampOn = (anim: N, t: N): N => {
  const run = fract(anim.x.sub(t.mul(anim.y))), chase = smoothstep(0, 0.05, run).mul(smoothstep(0.86, 0.6, run)).mul(0.93).add(0.07);
  const k = floor(t.mul(17).add(anim.x.mul(91))), burst = step(0.72, hash1(vec2(floor(t.mul(0.45).add(anim.x.mul(7))), 4.5))), bad = mix(float(1), step(0.42, hash1(vec2(k, 1.5))).mul(0.92).add(0.08), burst);
  return select(anim.y.greaterThan(0), chase, select(anim.y.lessThan(0), bad, float(1)));
};

function signMaterial(sheet: THREE.Texture, time: N) {
  const m = new THREE.MeshStandardNodeMaterial(), surf = attribute('surf', 'vec4'), anim = attribute('anim', 'vec2'), tint = attribute('color', 'vec3'), art = texture(sheet, uv()).rgb, is = (k: number) => step(surf.w.sub(k).abs(), 0.4);
  const on = lampOn(anim, time), face = dot(normalView, positionViewDirection).clamp(0, 1), core = face.pow(2.6);
  // Glass that is off is a pale milky tube; lit, the colour sits at the edge and the middle is nearly white.
  const tube = mix(tint.mul(0.85), mix(tint, vec3(1), 0.22).mul(1.6), core);
  m.colorNode = mix(mix(tint, art.mul(tint).mul(0.3), is(1)), vec3(0.32).add(tint.mul(0.12)), is(3).add(is(2)).clamp(0, 1));
  m.roughnessNode = surf.x; m.metalnessNode = surf.y;
  m.emissiveNode = mix(mix(tint, art.mul(tint), is(1)), tube, is(3)).mul(surf.z).mul(on);
  return m;
}
export const clock = () => uniform(0);
