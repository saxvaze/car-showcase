import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { ramp, type N } from '../core/bake';
import type { Ground } from './terrain';
import { wind, WIND } from './wind';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, attribute, cameraPosition, cameraViewMatrix, exp, float, fract, mix, positionPrevious, sin, texture, varying, vec2, vec3, vec4 } = TSL as any;

/** Dirty smoke from tall chimneys: thick and dark at the mouth, then it swells, pales and leans away with the wind for a few hundred metres. Each puff lives by the clock alone, so the processor has nothing to do. */
export function createSmoke(mouths: readonly { at: THREE.Vector3; r: number; dark: number }[], ground: Ground, sun: THREE.Vector3): THREE.Mesh {
  const EACH = 46, LIFE = 44, n = mouths.length * EACH, A = new Float32Array(n * 4), B = new Float32Array(n * 4), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  // Old puffs are drawn first: they are the far end of the plume as often as not, and the young dark ones belong on top.
  for (let i = 0; i < n; i++) { const m = mouths[i % mouths.length], k = Math.floor(i / mouths.length); A.set([m.at.x, m.at.y, m.at.z, m.r], i * 4); B.set([k / EACH, (k * 0.618034) % 1, m.dark, (k * 0.381966 + 0.3) % 1], i * 4); } g.setAttribute('mouth', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('puff', new THREE.InstancedBufferAttribute(B, 4)); g.instanceCount = n;
  const mouth = attribute('mouth', 'vec4'), puff = attribute('puff', 'vec4'), q = attribute('position', 'vec3'), middle = (t: N) => { const age = fract(t.div(LIFE).add(puff.x)).toVar(), far = age.pow(1.15).mul(LIFE * 5.6), wave = sin(far.mul(0.035).sub(t.mul(0.12)).add(mouth.x)).mul(age).mul(9); return { age, at: mouth.xyz.add(vec3(far.mul(WIND.x).add(wave.mul(WIND.z)), exp(age.mul(-3.4)).oneMinus().mul(46).add(puff.y.sub(0.5).mul(age).mul(18)), far.mul(WIND.z).sub(wave.mul(WIND.x)))).add(vec3(puff.w.sub(0.5), 0, puff.y.sub(0.5)).mul(age.mul(20))) }; };
  const age = varying(float(0), 'smokeAge'), m = new THREE.NodeMaterial() as N; m.positionNode = Fn(() => { const a = middle(wind.now), size = mouth.w.mul(1.15).add(a.age.pow(0.72).mul(25)).toVar(), view = a.at.sub(cameraPosition).normalize().toVar(), right = vec3(view.z.negate(), 0, view.x).normalize().toVar(), up = right.cross(view).normalize(), off = right.mul(q.x).add(up.mul(q.y)).mul(size).toVar(); age.assign(a.age); positionPrevious.assign(middle(wind.before).at.add(off)); return a.at.add(off); })();
  m.fragmentNode = null; m.colorNode = Fn(() => {
    const c = varying(q.xy).toVar(), own = varying(puff).toVar(), spin = own.y.mul(6.28).add(age.mul(own.w.sub(0.5).mul(3))), r = vec2(c.x.mul(spin.cos()).sub(c.y.mul(spin.sin())), c.x.mul(spin.sin()).add(c.y.mul(spin.cos()))), patch = ground.sheets.patch, a = texture(patch, r.mul(0.16).add(own.xy.mul(5)).add(age.mul(0.06))).toVar(), b = texture(patch, r.mul(0.41).add(own.yw.mul(3)).sub(age.mul(0.1))).toVar(), lump = a.x.mul(0.62).add(b.x.mul(0.38)).toVar();
    const edge = c.length().add(lump.sub(0.5).mul(1.15)).toVar(), body = ramp(0.95, 0.25, edge).toVar(), thin = ramp(0, 0.03, age).mul(age.oneMinus().pow(1.5)).mul(mix(float(0.34), float(0.66), own.z)), n = vec3(c.add(b.yz.sub(0.5).mul(1.1)), c.dot(c).oneMinus().max(0.05).sqrt()).normalize(), lit = n.dot(cameraViewMatrix.mul(vec4(sun.x, sun.y, sun.z, 0)).xyz).mul(0.5).add(0.5), dirty = mix(vec3(0.2, 0.185, 0.165), vec3(0.04, 0.036, 0.032), own.z), pale = mix(dirty, vec3(0.3, 0.285, 0.27), age.mul(0.75));
    return vec4(pale.mul(lit.mul(lit).mul(1.7).add(0.45)).mul(lump.mul(0.7).add(0.65)), body.mul(thin));
  })(); m.transparent = true; m.depthWrite = false; m.fog = true; const mesh = new THREE.Mesh(g, m as THREE.Material); mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.name = 'smoke'; return mesh;
}
