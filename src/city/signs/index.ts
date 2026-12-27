import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { pnoise, type N } from '../../core/bake';
import type { Kit, Part } from '../../core/types';
import { Batch } from './batch';
import { hang } from './hung';
import { Screens } from './screens';
import { Sheet, type Cut } from './type';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { float, fract, floor, positionWorld, smoothstep, texture, uniform, uv, vec2 } = TSL as any;

export { SIGNS, covered, type SignSpot } from './plan';

/** Old adverts painted on brick: most of the paint is gone, more of it where the weather comes from. */
function ghostMesh(sheet: THREE.Texture, list: { cut: Cut; m: THREE.Matrix4 }[]) {
  const pos: number[] = [], nor: number[] = [], at: number[] = [], own: number[] = [], idx: number[] = [], v = new THREE.Vector3(), n = new THREE.Vector3();
  for (const { cut: c, m } of list) { n.set(0, 0, 1).transformDirection(m); const k = pos.length / 3; for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { v.set(x - 0.5, y - 0.5, 0).applyMatrix4(m); pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); at.push(c.u0 + (c.u1 - c.u0) * x, c.v0 + (c.v1 - c.v0) * y); own.push(x, y); } idx.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(at, 2)); g.setAttribute('own', new THREE.Float32BufferAttribute(own, 2)); g.setIndex(idx); g.computeBoundingSphere();
  const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), o = (TSL as N).attribute('own', 'vec2'), p = vec2(positionWorld.x.add(positionWorld.z), positionWorld.y);
  const worn = pnoise(p.mul(0.45), float(512)).mul(0.6).add(pnoise(p.mul(vec2(2.6, 1.1)), float(512)).mul(0.45)).add(pnoise(p.mul(9), float(512)).mul(0.3)), row = p.y.div(0.075), joint = smoothstep(0.06, 0.16, fract(row)).mul(smoothstep(0.02, 0.06, fract(p.x.div(0.22).add(floor(row).mul(0.5))))), edge = smoothstep(0, 0.012, o.x).mul(smoothstep(1, 0.988, o.x)).mul(smoothstep(0, 0.02, o.y)).mul(smoothstep(1, 0.97, o.y));
  m.colorNode = texture(sheet, uv()).rgb.mul(0.62); m.opacityNode = smoothstep(-0.32, 0.4, worn.add(o.y.mul(0.12))).mul(joint.mul(0.55).add(0.45)).mul(edge).mul(0.82);
  const mesh = new THREE.Mesh(g, m); mesh.name = 'ghost adverts'; mesh.renderOrder = 1; return mesh;
}

/** Everything on the walls that shines: the screens of the Square, the theatres, neon, blades, posters and letters on roofs. */
export async function createSigns(kit: Kit): Promise<Part> {
  const object = new THREE.Group(); object.name = 'signs';
  const sheet = new Sheet(4096, 2560, true), r = sheet.room(16, 16); sheet.g.fillStyle = '#fff'; sheet.g.fillRect(r.x - 4, r.y - 4, 24, 24);
  const batch = new Batch(r.cut), screens = new Screens(kit, batch), hung = hang(kit, sheet, batch), time = uniform(0), done = sheet.done();
  await screens.open();
  object.add(screens.mesh, batch.build(done, time), ghostMesh(done, hung.ghosts));
  return { object, bounce: [...screens.bounce, ...hung.bounce], update(f) { time.value = f.t; screens.update(f); } };
}
