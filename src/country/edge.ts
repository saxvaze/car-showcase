import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { N } from '../core/bake';
import { LAYER, type Part } from '../core/types';
import { at, lean, LENGTH, type Spot } from './course';
import type { Land } from './heights';
import { FENCE, fenced, markers, POST, RAIL, railed, type Stand } from './stand';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { attribute, mx_noise_float, positionWorld, vec3, vec4 } = TSL as any;

type Shape = THREE.BufferGeometry;
const paint = (g: Shape, color: string, rough = 0.6): Shape => { const c = new THREE.Color(color), n = g.getAttribute('position').count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b, rough], i * 4); g.setAttribute('look', new THREE.BufferAttribute(a, 4)); g.deleteAttribute('uv'); return g; };
/** A point beside the road: `d` metres to the right of its middle. */
export function beside(s: number, d: number, out: THREE.Vector3, spot: Spot): THREE.Vector3 { at(s, spot); return out.set(spot.x + Math.cos(spot.yaw) * d, spot.y + d * lean(spot.k), spot.z - Math.sin(spot.yaw) * d); }

/** A marker post: white, a hand wide, cut slantwise, black band, a reflector towards each side (red on the right of whoever comes, white on the left). */
function post(): Shape {
  const body = new THREE.BoxGeometry(0.12, 1.05, 0.045, 1, 1, 1), p = body.getAttribute('position'); body.translate(0, 0.4, 0); for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.9) p.setY(i, 0.925 - p.getX(i) * 0.5); body.computeVertexNormals();
  const box = (w: number, h: number, t: number, y: number, z: number, c: string, rough: number) => paint(new THREE.BoxGeometry(w, h, t).translate(0, y, z), c, rough);
  return mergeGeometries([paint(body, '#e9e8e2', 0.45), box(0.125, 0.2, 0.05, 0.72, 0, '#17181a', 0.5), box(0.05, 0.13, 0.006, 0.72, 0.028, '#ff3a1c', 0.18), box(0.05, 0.13, 0.006, 0.72, -0.028, '#f2f4f5', 0.18)])!;
}

/** Everything that runs along the road: marker posts, the guard rail above the lake and in the bends of the pass, the wire fence of the forest. */
export function createEdge(land: Land, stand: Stand): Part {
  const object = new THREE.Group(), spot = at(0), v = new THREE.Vector3(), w = new THREE.Vector3(); object.name = 'edge';
  const m = new THREE.MeshStandardNodeMaterial() as N, look = attribute('look', 'vec4'), dirt = mx_noise_float(positionWorld.mul(vec3(9, 3, 9))).mul(0.13).add(0.93); m.colorNode = vec4(look.rgb.mul(dirt), 1); m.roughnessNode = look.a; m.metalness = 0;
  const steel = new THREE.MeshStandardNodeMaterial() as N; steel.colorNode = vec4(vec3(0.5, 0.515, 0.53).mul(mx_noise_float(positionWorld.mul(vec3(2.5, 14, 2.5))).mul(0.16).add(0.9)), 1); steel.roughness = 0.46; steel.metalness = 0.82;
  const PIECE = 320, pieces = Math.round(LENGTH / PIECE), one = post(), turn = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), size = new THREE.Vector3(1, 1, 1), marks = markers(land), places: { mesh: THREE.InstancedMesh; k: number; m: THREE.Matrix4 }[] = []; let next = 0;
  const add = (g: Shape[], mat: THREE.Material, name: string, cast = true) => { if (!g.length) return; const mesh = new THREE.Mesh(mergeGeometries(g)!, mat); mesh.name = name; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; if (cast) { mesh.castShadow = true; mesh.layers.enable(LAYER.CAST); } object.add(mesh); };
  for (let i = 0; i < pieces; i++) {
    const a = (i * LENGTH) / pieces, b = ((i + 1) * LENGTH) / pieces, posts: THREE.Matrix4[] = [], beams: Shape[] = [], wood: Shape[] = [], wires: Shape[] = [];
    for (; next < marks.length && marks[next].s < b; next++) { const { s, side } = marks[next]; beside(s, side * POST, v, spot); v.y = Math.max(land.y(v.x, v.z), v.y - 0.25); q.setFromAxisAngle(up, spot.yaw + (side < 0 ? Math.PI : 0) + Math.sin(s * 7.7 + side) * 0.09); posts.push(new THREE.Matrix4().compose(v, q, size)); }
    if (posts.length) { const mesh = new THREE.InstancedMesh(one, m, posts.length); posts.forEach((x, k) => { mesh.setMatrixAt(k, x); places.push({ mesh, k, m: x }); }); mesh.name = 'posts'; mesh.castShadow = mesh.receiveShadow = true; mesh.layers.enable(LAYER.CAST); mesh.computeBoundingSphere(); object.add(mesh); }
    for (const side of [-1, 1]) for (let s = a; s < b; s += 2) {
      if (railed(land, s, side) && railed(land, s + 2, side)) {
        // A beam rolled into a W, on square wooden posts.
        const P: number[] = [], I: number[] = [], prof = [[0, 0.44], [0.075, 0.49], [0.075, 0.54], [0.015, 0.595], [0.075, 0.65], [0.075, 0.7], [0, 0.75]]; for (const e of [0, 2]) { beside(s + e, side * RAIL, v, spot); const nx = -side * Math.cos(spot.yaw), nz = side * Math.sin(spot.yaw); for (const [o, y] of prof) P.push(v.x + nx * o, v.y + y, v.z + nz * o); } for (let k = 0; k < 6; k++) { const o = k, n = k + 7; I.push(o, n, o + 1, o + 1, n, n + 1, o, o + 1, n, o + 1, n + 1, n); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const flat = g.toNonIndexed(); flat.computeVertexNormals(); beams.push(flat);
        beside(s + 1, side * (RAIL + 0.13), v, spot); wood.push(paint(new THREE.BoxGeometry(0.17, 1.5, 0.19).applyMatrix4(turn.makeRotationY(spot.yaw)).translate(v.x, v.y + 0.06, v.z), ['#7d6648', '#8a7353', '#6e5a41'][Math.round(s / 2) % 3], 0.88));
      }
    }
    for (const side of [-1, 1]) for (let s = a; s < b; s += 4) if (fenced(s)) {
      const foot = (x: number, out: THREE.Vector3) => { beside(x, side * FENCE, out, spot); out.y = land.y(out.x, out.z); return out; }; foot(s, v); wood.push(paint(new THREE.CylinderGeometry(0.055, 0.062, 1.55, 7).applyMatrix4(turn.makeRotationZ(Math.sin(s * 3.1) * 0.035)).translate(v.x, v.y + 0.55, v.z), ['#6b4d33', '#5d4530', '#76583c'][Math.round(s / 4) % 3], 0.9));
      if (!fenced(s + 4)) continue; foot(s + 4, w); for (let k = 0; k < 5; k++) { const y = 0.25 + k * 0.235, l = Math.hypot(w.x - v.x, w.z - v.z), g = new THREE.BoxGeometry(l, 0.006, 0.006); wires.push(paint(g.applyMatrix4(turn.makeRotationY(Math.atan2(-(w.z - v.z), w.x - v.x))).applyMatrix4(turn.makeShear(0, 0, 0, 0, 0, 0)).translate((v.x + w.x) / 2, (v.y + w.y) / 2 + y, (v.z + w.z) / 2), '#8d8f8e', 0.5)); }
    }
    add(beams, steel, 'guard rail'); add(wood, m, 'wooden posts'); add(wires, m, 'wires', false);
  }
  // A post that is run over lies down the way the car went. At most a few fall at a time.
  const falling: { n: number; t: number; axis: THREE.Vector3 }[] = [], base = new THREE.Matrix4(), tip = new THREE.Quaternion();
  stand.watch('post', (n, x, z) => { falling.push({ n, t: 0, axis: new THREE.Vector3(z, 0, -x) }); });
  return {
    object,
    update(f) {
      for (let i = falling.length - 1; i >= 0; i--) {
        const d = falling[i], p = places[d.n]; d.t = Math.min(1, d.t + f.dt / 0.28); p.m.decompose(v, q, size); base.compose(v, q.premultiply(tip.setFromAxisAngle(d.axis, 1.5 * d.t * (2 - d.t))), size); p.mesh.setMatrixAt(p.k, base); p.mesh.instanceMatrix.needsUpdate = true; if (d.t >= 1) falling.splice(i, 1);
      }
    },
  };
}
