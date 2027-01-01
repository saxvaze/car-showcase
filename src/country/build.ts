import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { ramp, type N } from '../core/bake';
import { rng } from '../core/math';
import { LAYER } from '../core/types';
import type { Ground } from './terrain';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, If, abs, attribute, cameraPosition, cameraViewMatrix, float, fract, fwidth, max, mix, modelWorldMatrix, mx_noise_float, positionWorld, property, step, texture, varying, vec2, vec3, vec4 } = TSL as any;

/** What a part is made of. WOOD weathers grey, PAINTED shows its wood where the paint has gone, IRON rusts, SHEET is corrugated iron. */
export const STUFF = { PLAIN: 0, WOOD: 1, PAINTED: 2, IRON: 3, SHEET: 4, STONE: 5, BRICK: 6, GLASS: 7, LIGHT: 8 } as const;
export type Stuff = (typeof STUFF)[keyof typeof STUFF];
type V3 = readonly [number, number, number];
interface Finish { stuff: Stuff; color: string; /** How long it has stood in the weather, 0..1. */ worn?: number }

/** Puts a building together from boards, beams, pipes and walls. Each part carries its own number and knows which way its grain runs, so no two boards are alike. */
export class Build {
  private pos: number[] = []; private nor: number[] = []; private cut: number[] = []; private look: number[] = []; private old: number[] = []; private idx: number[] = []; private m = new THREE.Matrix4(); private stack: THREE.Matrix4[] = []; private r; private f: Finish = { stuff: STUFF.WOOD, color: '#8a7a66' }; private c = new THREE.Color(); private v = new THREE.Vector3(); private nm = new THREE.Matrix3();
  constructor(seed: number) { this.r = rng(seed); }
  use(stuff: Stuff, color: string, worn = 0.5) { this.f = { stuff, color, worn }; this.c.set(color); return this; }
  /** Draws something in a place of its own: moved, then turned (about y, then x, then z). */
  at(x: number, y: number, z: number, draw: (b: Build) => void, ry = 0, rx = 0, rz = 0) { this.stack.push(this.m.clone()); this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1))); draw(this); this.m.copy(this.stack.pop()!); return this; }
  private vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, l: number, u: number, w: number, seed: number) { const { v } = this; v.set(x, y, z).applyMatrix4(this.m); this.pos.push(v.x, v.y, v.z); this.nm.getNormalMatrix(this.m); v.set(nx, ny, nz).applyMatrix3(this.nm).normalize(); this.nor.push(v.x, v.y, v.z); this.cut.push(l, u, w, seed); this.look.push(this.c.r, this.c.g, this.c.b, this.f.stuff); this.old.push(this.f.worn ?? 0.5); return this.pos.length / 3 - 1; }
  /** A beam or board around the point x, y, z. The grain runs along its longest side unless told otherwise. */
  box(w: number, h: number, d: number, x = 0, y = 0, z = 0, grain?: 'x' | 'y' | 'z') {
    const s = this.r(), g = grain ?? (w >= h && w >= d ? 'x' : h >= d ? 'y' : 'z'), p = [w / 2, h / 2, d / 2];
    for (let a = 0; a < 3; a++) for (const e of [-1, 1]) { const b = (a + 1) % 3, c = (a + 2) % 3, q: number[] = []; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const o = [0, 0, 0]; o[a] = e * p[a]; o[b] = i * p[b]; o[c] = j * p[c]; const n = [0, 0, 0]; n[a] = e; const [l, u, v] = g === 'x' ? [o[0], o[1], o[2]] : g === 'y' ? [o[1], o[0], o[2]] : [o[2], o[0], o[1]]; q.push(this.vert(x + o[0], y + o[1], z + o[2], n[0], n[1], n[2], l, u, v, s)); } if (e > 0) this.idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); else this.idx.push(q[0], q[2], q[1], q[0], q[3], q[2]); }
    return this;
  }
  /** A flat piece given by its corners, seen from both sides when `both`. Used for gables and sheets. */
  flat(points: V3[], both = false) { const s = this.r(), a = new THREE.Vector3(...points[0]), n = new THREE.Vector3(...points[1]).sub(a).cross(new THREE.Vector3(...points[2]).sub(a)).normalize(); for (const e of both ? [1, -1] : [1]) { const q = points.map((p) => this.vert(p[0], p[1], p[2], n.x * e, n.y * e, n.z * e, p[1], Math.abs(n.x) > 0.7 ? p[2] : p[0], 0, s)); for (let i = 1; i < q.length - 1; i++) if (e > 0) this.idx.push(q[0], q[i], q[i + 1]); else this.idx.push(q[0], q[i + 1], q[i]); } return this; }
  /** A round post, pipe or log between two points. */
  rod(a: V3, b: V3, r0: number, r1 = r0, sides = 10, caps = true) {
    const s = this.r(), A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), long = d.length(); d.normalize(); const u = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), w = new THREE.Vector3().crossVectors(d, u), first = this.pos.length / 3;
    for (const [P, r, l] of [[A, r0, 0], [B, r1, long]] as const) for (let i = 0; i <= sides; i++) { const q = (i / sides) * 6.28318, c = Math.cos(q), k = Math.sin(q); this.vert(P.x + (u.x * c + w.x * k) * r, P.y + (u.y * c + w.y * k) * r, P.z + (u.z * c + w.z * k) * r, u.x * c + w.x * k, u.y * c + w.y * k, u.z * c + w.z * k, l, c * r, k * r, s); }
    for (let i = 0; i < sides; i++) { const o = first + i, t = o + sides + 1; this.idx.push(o, o + 1, t, t, o + 1, t + 1); }
    if (caps) for (const [P, r, e] of [[A, r0, -1], [B, r1, 1]] as const) { const o = this.pos.length / 3; for (let i = 0; i < sides; i++) { const q = (i / sides) * 6.28318, c = Math.cos(q), k = Math.sin(q); this.vert(P.x + (u.x * c + w.x * k) * r, P.y + (u.y * c + w.y * k) * r, P.z + (u.z * c + w.z * k) * r, d.x * e, d.y * e, d.z * e, 0, c * r, k * r, s); } for (let i = 1; i < sides - 1; i++) if (e > 0) this.idx.push(o, o + i, o + i + 1); else this.idx.push(o, o + i + 1, o + i); } return this;
  }
  /** A wall of boards from x0 to x1, y0 to y1 in the plane z, leaving out the openings. `up`: boards stand, otherwise they lie and overlap like scales. `roof` cuts the boards off below a slope. */
  boards(x0: number, x1: number, y0: number, y1: number, z: number, o: { up?: boolean; wide?: number; holes?: readonly (readonly [number, number, number, number])[]; roof?: (x: number) => number; lost?: number } = {}) {
    const { up = false, wide = 0.17, holes = [], roof, lost = 0 } = o, r = this.r, [a0, a1, b0, b1] = up ? [x0, x1, y0, y1] : [y0, y1, x0, x1], n = Math.max(1, Math.round((a1 - a0) / wide)), w = (a1 - a0) / n;
    for (let i = 0; i < n; i++) {
      const m = a0 + (i + 0.5) * w; if (r() < lost) continue; let runs: [number, number][] = [[b0, up && roof ? Math.min(b1, roof(m)) : b1]]; if (!up && roof) { let l = b0, h = b1; while (l < h && roof(l) < m + w / 2) l += 0.05; while (h > l && roof(h) < m + w / 2) h -= 0.05; runs = [[l, h]]; }
      for (const [hx0, hx1, hy0, hy1] of holes) { const [p0, p1, q0, q1] = up ? [hx0, hx1, hy0, hy1] : [hy0, hy1, hx0, hx1]; if (m > p0 && m < p1) runs = runs.flatMap(([l, h]) => (q1 <= l || q0 >= h ? [[l, h]] : [[l, q0], [q1, h]]) as [number, number][]).filter(([l, h]) => h - l > 0.03); }
      for (const [l, h] of runs) { if (h - l < 0.03) continue; const mid = (l + h) / 2, j = r.range(-0.004, 0.004); if (up) this.box(w * 0.975, h - l, 0.026, m, mid, z + j, 'y'); else this.at(mid, m, z, (b) => b.box(h - l, w * 1.1, 0.02, 0, 0, 0, 'x'), 0, 0.085, 0); }
    } return this;
  }
  get triangles() { return this.idx.length / 3; }
  geometry(): THREE.BufferGeometry { const g = new THREE.BufferGeometry(), set = (n: string, a: number[], k: number) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); set('position', this.pos, 3); set('normal', this.nor, 3); set('cut', this.cut, 4); set('look', this.look, 4); set('old', this.old, 1); g.setIndex(this.idx); g.computeBoundingSphere(); return g; }
  /** Stands it in the country. */
  mesh(material: THREE.Material, name: string): THREE.Mesh { const m = new THREE.Mesh(this.geometry(), material); m.name = name; m.castShadow = m.receiveShadow = true; m.layers.enable(LAYER.CAST); return m; }
}

/**
 * One material for everything built. Wood is not a picture: its year rings are the contour lines of a slow field
 * that is stretched along the grain, which gives the long arches of real boards by itself. Each ring darkens
 * slowly and ends sharply, and fades into its own mean before it gets finer than a pixel.
 */
export function buildMaterial(ground: Ground): THREE.Material {
  const m = new THREE.MeshStandardNodeMaterial() as N, { patch, rock, gravel } = ground.sheets, oN = property('vec3', 'bN'), oR = property('float', 'bR'), oM = property('float', 'bM'), oG = property('vec3', 'bG'), oA = property('float', 'bA');
  m.colorNode = Fn(() => {
    const cut = varying(attribute('cut', 'vec4')), look = varying(attribute('look', 'vec4')).toVar(), old = varying(attribute('old', 'float')).toVar(), L = cut.x.toVar(), q = cut.yz.toVar(), seed = cut.w.toVar(), n = varying(modelWorldMatrix.mul(vec4(attribute('normal', 'vec3'), 0)).xyz).normalize().toVar(), p = positionWorld, kind = look.w.add(0.5).floor().toVar(), px = fwidth(p).length().mul(0.6).toVar(), eye = p.sub(cameraPosition).length().toVar();
    const color = look.rgb.toVar(), rough = float(0.7).toVar(), metal = float(0).toVar(), glow = vec3(0).toVar(), shade = float(1).toVar(), lift = vec3(0).toVar(), dirt = texture(patch, vec2(L.mul(0.31).add(seed.mul(7)), q.x.add(q.y).mul(0.7).add(seed.mul(3)))).toVar(), wall = texture(patch, abs(n.x).greaterThan(abs(n.z)).select(p.zy, p.xy).div(5.3)).toVar();
    If(kind.greaterThan(0.5).and(kind.lessThan(2.5)), () => {
      const s = q.mul(5).add(seed.mul(vec2(17, 29))).toVar(), l = L.mul(0.42).add(seed.mul(37)).toVar(), field = mx_noise_float(vec3(s, l)).mul(0.72).add(mx_noise_float(vec3(s.mul(2.3), l.mul(2.7)).add(5)).mul(0.28)).toVar(), ring = fract(field.mul(15)).toVar(), sharp = ramp(0.6, 0.2, px.mul(46)).toVar(), late = mix(float(0.36), ramp(0.3, 0.9, ring).mul(ramp(1.0, 0.93, ring)), sharp).toVar();
      // Fibres in the hand, and cracks that open in old boards along the grain.
      const fibre = mix(float(0.5), texture(patch, vec2(q.x.add(q.y).mul(7.5).add(seed), L.mul(0.22).add(seed.mul(5)))).x, ramp(0.012, 0.002, px)).toVar(), crack = ramp(0.71, 0.76, texture(patch, vec2(q.x.sub(q.y).mul(2.6).add(seed.mul(9)), L.mul(0.13).add(seed.mul(4)))).y).mul(old).mul(ramp(0.03, 0.004, px)).toVar();
      const fresh = look.rgb.mul(mix(vec3(1.3, 1.22, 1.1), vec3(0.52, 0.4, 0.3), late)).toVar(), silver = vec3(0.27, 0.255, 0.235).mul(late.mul(0.42).oneMinus()).mul(seed.mul(0.5).add(0.72)), wood = mix(fresh, silver, old.mul(dirt.x.mul(0.9).add(0.45)).clamp(0, 1)).toVar(); wood.mulAssign(fibre.mul(0.5).add(0.75)); wood.mulAssign(fract(seed.mul(13.7)).mul(0.34).add(0.82)); wood.mulAssign(crack.mul(0.8).oneMinus());
      If(kind.greaterThan(1.5), () => {
        // Paint goes first where water runs and at the ends of a board, with a hard rim, and its wood is grey there.
        const gone = ramp(0.0, 0.035, old.mul(0.95).sub(wall.x.mul(0.5).add(dirt.y.mul(0.5)).add(late.mul(sharp).mul(-0.1)).add(0.02))).toVar(), bare = mix(vec3(0.25, 0.235, 0.215), look.rgb.mul(vec3(0.5, 0.4, 0.3)), 0.25).mul(late.mul(0.4).oneMinus()).mul(fibre.mul(0.5).add(0.75)), coat = look.rgb.mul(fibre.mul(0.16).add(0.92)).mul(dirt.z.mul(0.3).add(0.8)).mul(late.mul(0.1).oneMinus()); color.assign(mix(coat, bare, gone)); rough.assign(mix(float(0.55), float(0.9), gone));
      }).Else(() => { color.assign(wood); rough.assign(float(0.88)); }); lift.assign(vec3(late.sub(0.36).mul(0.1).mul(sharp).sub(crack.mul(0.35)))); shade.assign(crack.mul(0.5).oneMinus());
    });
    If(kind.greaterThan(2.5).and(kind.lessThan(4.5)), () => {
      const wave = kind.greaterThan(3.5).select(q.x.mul(6.2831853 / 0.076).sin(), 0).mul(ramp(0.05, 0.012, px)).toVar(), rust = ramp(0.5, 0.62, wall.x.mul(0.45).add(dirt.y.mul(0.4)).add(old.mul(0.42)).sub(0.12)).toVar(), deep = dirt.z; color.assign(mix(look.rgb.mul(dirt.x.mul(0.3).add(0.82)), mix(vec3(0.17, 0.06, 0.022), vec3(0.3, 0.125, 0.045), deep), rust)); metal.assign(rust.oneMinus().mul(kind.greaterThan(3.5).select(0.75, 0.25))); rough.assign(mix(float(0.42), float(0.92), rust)); lift.assign(vec3(wave.mul(0.55))); color.mulAssign(wave.mul(0.12).add(0.94));
    });
    If(kind.greaterThan(4.5).and(kind.lessThan(5.5)), () => { const w = abs(n.y).greaterThan(0.7).select(p.xz, abs(n.x).greaterThan(abs(n.z)).select(p.zy, p.xy)).toVar(), a = texture(rock, w.div(1.9)).toVar(), b = texture(gravel, w.div(8.5)).toVar(); const joint = ramp(0.2, 0.05, b.x); color.assign(look.rgb.mul(b.y.mul(0.7).add(0.55)).mul(a.x.mul(0.8).add(0.5))); color.assign(mix(color, vec3(0.22, 0.205, 0.18), joint.mul(0.8))); rough.assign(float(0.9)); shade.assign(joint.mul(0.4).oneMinus()); });
    If(kind.greaterThan(5.5).and(kind.lessThan(6.5)), () => { const w = abs(n.x).greaterThan(abs(n.z)).select(p.zy, p.xy).toVar(), row = w.y.div(0.075).toVar(), brick = vec2(w.x.div(0.24).add(row.floor().mod(2).mul(0.5)), row).toVar(), f = fract(brick).toVar(), id = brick.floor(), own = fract(id.x.mul(12.9898).add(id.y.mul(78.233)).sin().mul(43758.5)), fade = ramp(0.06, 0.015, px), mortar = max(step(0.94, f.x), step(0.85, f.y)).mul(fade), soot = ramp(0.35, 0.75, wall.x.mul(0.6).add(wall.y.mul(0.5))).mul(old); color.assign(mix(look.rgb.mul(mix(float(0.95), own.mul(0.6).add(0.65), fade)), vec3(0.3, 0.28, 0.25), mortar)); color.mulAssign(soot.mul(0.65).oneMinus()); rough.assign(float(0.9)); });
    If(kind.greaterThan(6.5).and(kind.lessThan(7.5)), () => { const dust = ramp(0.45, 0.8, dirt.x).mul(old); color.assign(mix(look.rgb, vec3(0.16, 0.15, 0.13), dust.mul(0.5))); rough.assign(mix(float(0.06), float(0.5), dust)); glow.assign(look.rgb.mul(vec3(1.0, 0.72, 0.42)).mul(0.5)); });
    If(kind.greaterThan(7.5), () => { glow.assign(look.rgb.mul(5)); });
    If(kind.lessThan(0.5), () => { color.mulAssign(dirt.x.mul(0.25).add(0.84)); rough.assign(mix(float(0.45), float(0.8), old)); });
    // Everything gets darker and a little green near the ground and under the eaves of time.
    color.mulAssign(wall.z.mul(0.24).add(0.84)); const near = ramp(40, 4, eye), t = abs(n.y).greaterThan(0.9).select(vec3(1, 0, 0), vec3(n.z, 0, n.x.negate())); oN.assign(n.add(t.mul(lift.x).mul(kind.greaterThan(3.5).select(1, near))).normalize()); oR.assign(rough); oM.assign(metal); oG.assign(glow); oA.assign(shade); return vec4(color, 1);
  })();
  m.normalNode = cameraViewMatrix.mul(vec4(oN, 0)).xyz.normalize(); m.roughnessNode = oR; m.metalnessNode = oM; m.emissiveNode = oG; m.aoNode = oA; m.envMapIntensity = 0.55; return m as THREE.Material;
}
