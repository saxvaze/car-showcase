import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { ramp, type N } from '../core/bake';
import { rng } from '../core/math';
import { shown, turned } from './foliage';
import { wave } from './heights';
import { type Ground, onMap } from './terrain';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, abs, attribute, cameraViewMatrix, float, mix, positionGeometry, positionPrevious, positionWorld, property, texture, varying, vec3, vec4 } = TSL as any;

/** A boulder about a metre across: a ball cut flat from many sides, its edges rounded by frost and its faces split. */
export function boulder(seed: number, detail: number): THREE.BufferGeometry {
  const r = rng(seed), cuts = Array.from({ length: 15 }, () => { const v = new THREE.Vector3(r.range(-1, 1), r.range(-0.8, 1), r.range(-1, 1)).normalize(); return { v, d: r.range(0.34, 0.56) }; }), size = new THREE.Vector3(r.range(0.9, 1.3), r.range(0.55, 0.85), r.range(0.8, 1.1)), g0 = new THREE.IcosahedronGeometry(1, detail); g0.deleteAttribute('uv'); g0.deleteAttribute('normal'); const g = mergeVertices(g0, 1e-4), p = g.getAttribute('position'), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); let s = 0; for (const c of cuts) { const q = v.dot(c.v); if (q > 0.05) s += Math.pow(q / c.d, 9); } const k = Math.pow(s + 1e-4, -1 / 9), n = wave(v.x * 2.3 + seed, v.z * 2.3 + v.y * 3.1) * 0.05 + wave(v.x * 6 + v.y * 5, v.z * 6 + seed) * 0.022 + (detail > 3 ? wave(v.x * 15 + v.y * 11, v.z * 15 - v.y * 7) * 0.009 : 0); v.multiplyScalar(Math.min(k, 0.72) + n).multiply(size); v.y += 0.12; p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}

/** Grey, cracked stone with pale lichen and moss on what lies level, snow on it where it is cold, and dark where it stands in the ground. */
export function rockMaterial(ground: Ground): THREE.Material {
  const spot = attribute('spot', 'vec4'), own = attribute('own', 'vec4'), m = new THREE.MeshStandardNodeMaterial({ metalness: 0 }) as N, { rock, rockBump, patch } = ground.sheets, oN = property('vec3', 'kN'), oR = property('float', 'kR');
  m.positionNode = Fn(() => { const at = spot.xyz.add(turned(positionGeometry, own.x).mul(spot.w)).toVar(); positionPrevious.assign(at); return at; })();
  m.colorNode = Fn(() => {
    const p = varying(positionGeometry.mul(spot.w)).add(varying(own.z).mul(40)).toVar(), n = varying(turned(attribute('normal', 'vec3'), own.x)).normalize().toVar(), ln = abs(varying(attribute('normal', 'vec3'))).toVar(), q = ln.y.greaterThan(ln.x.max(ln.z)).select(p.xz, ln.x.greaterThan(ln.z).select(p.zy, p.xy)).toVar();
    const a = texture(rock, q.div(3.1)).toVar(), b = texture(rock, q.div(0.9)).toVar(), c = texture(patch, q.div(1.7)).toVar(), kind = texture(ground.maps.kind, onMap(positionWorld)).toVar(), up = n.y.toVar(), low = varying(positionGeometry.y).toVar();
    const color = mix(vec3(0.042, 0.047, 0.056), vec3(0.25, 0.245, 0.235), ramp(0.2, 0.8, a.x.mul(0.6).add(b.x.mul(0.4)))).mul(varying(own.y).mul(0.55).add(0.68)).toVar();
    color.assign(mix(color, vec3(0.36, 0.37, 0.31), ramp(0.56, 0.64, c.y.mul(0.7).add(b.y.mul(0.3))).mul(ramp(-0.1, 0.5, up)).mul(0.6))); color.assign(mix(color, vec3(0.3, 0.17, 0.05), ramp(0.66, 0.72, c.z.mul(0.6).add(a.y.mul(0.4))).mul(0.6)));
    color.assign(mix(color, mix(vec3(0.075, 0.08, 0.02), vec3(0.04, 0.07, 0.012), c.x), ramp(0.35, 0.85, up.add(c.x.sub(0.5).mul(0.9))).mul(kind.x.add(kind.z).clamp(0, 1)).mul(0.9)));
    const snow = ramp(0.6, 0.85, up.add(c.y.sub(0.5).mul(0.7))).mul(ramp(0.62, 0.8, kind.y)).mul(ramp(60, 100, positionWorld.y)); color.assign(mix(color, vec3(0.8, 0.84, 0.9), snow)); color.mulAssign(ramp(-0.08, 0.2, low).mul(0.5).add(0.5));
    const t = texture(rockBump, q.div(3.1)).xy.sub(0.5).mul(2).add(texture(rockBump, q.div(0.9)).xy.sub(0.5).mul(1.3)).mul(snow.oneMinus()).mul(0.75); oN.assign(n.add(vec3(t.x, t.y.mul(0.4), t.y)).normalize()); oR.assign(mix(float(0.86), float(0.6), snow)); return vec4(color, shown());
  })(); m.alphaTest = 0.5; m.roughnessNode = oR; m.normalNode = cameraViewMatrix.mul(vec4(oN, 0)).xyz.normalize(); m.envMapIntensity = 0; return m as THREE.Material;
}
/** What the sun sees of a boulder. */
export function rockShadow(): THREE.Material { const m = new THREE.MeshBasicNodeMaterial() as N, spot = attribute('spot', 'vec4'); m.positionNode = spot.xyz.add(turned(positionGeometry, attribute('own', 'vec4').x).mul(spot.w)); return m as THREE.Material; }
