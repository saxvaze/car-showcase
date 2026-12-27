import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, smooth } from '../core/math';
import type { CarModel, Kit, Paint } from '../core/types';
const { Fn, float, hash, mix, normalView, normalWorld, positionLocal, positionViewDirection, vec3 } = TSL as any;

export const STANDIN_PAINTS: Paint[] = [
  { id: 'red', name: 'Persian Red', swatch: '#8e0a12' }, { id: 'black', name: 'Ebony', swatch: '#0b0c10' }, { id: 'blue', name: 'Argyle Blue', swatch: '#123a6b' },
  { id: 'gold', name: 'Gotham Gold', swatch: '#9a7a3c' }, { id: 'silver', name: 'Silver Mist', swatch: '#a9afb6' },
];

/** A skin over sections along z. `at(u, a)` is a point: u 0..1 along, a the angle around. */
function skin(nu: number, na: number, at: (u: number, a: number) => [number, number, number]) {
  const p: number[] = [], i: number[] = [];
  for (let u = 0; u <= nu; u++) for (let a = 0; a <= na; a++) p.push(...at(u / nu, (a / na) * Math.PI * 2));
  for (let u = 0; u < nu; u++) for (let a = 0; a < na; a++) { const k = u * (na + 1) + a, l = k + na + 1; i.push(k, k + 1, l, k + 1, l + 1, l); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(i); g.computeVertexNormals(); return g;
}
const pow = (v: number, k: number) => Math.sign(v) * Math.abs(v) ** k;

/** Stands on the turntable until the real car is there: a long low body with fins, right in size, good enough to set the lights by. */
export function createStandin(kit: Kit): CarModel {
  const root = new THREE.Group(), body = new THREE.Group(), env = kit.probe.env(), L = 2.86, W = 1.03; root.add(body);
  const paint = new THREE.MeshPhysicalNodeMaterial({ color: '#8e0a12', metalness: 0.9, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.02 }), base = TSL.uniform(new THREE.Color('#8e0a12')) as any;
  paint.colorNode = Fn(() => { const face = normalView.dot(positionViewDirection).clamp(0, 1), flake = hash(positionLocal.mul(420).floor().dot(vec3(1, 57, 113))).sub(0.5).mul(0.35); return base.mul(mix(float(0.42), float(1.5), face.pow(1.6))).mul(flake.add(1)); })();
  const chrome = new THREE.MeshStandardNodeMaterial({ color: '#dfe2e6', metalness: 1, roughness: 0.07 }), glass = new THREE.MeshPhysicalNodeMaterial({ color: '#050607', metalness: 0, roughness: 0.03, clearcoat: 1 }), rubber = new THREE.MeshStandardNodeMaterial({ color: '#0c0c0d', roughness: 0.75 }), white = new THREE.MeshStandardNodeMaterial({ color: '#cfccc2', roughness: 0.6 }), red = new THREE.MeshStandardNodeMaterial({ color: '#5a0508', roughness: 0.15, emissive: '#ff1408', emissiveIntensity: 0.25 });
  for (const m of [paint, chrome, glass]) m.envNode = env; void normalWorld;
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; body.add(o); return o; };
  const shape = skin(120, 96, (u, a) => {
    const z = (u * 2 - 1) * L, end = Math.sqrt(1 - Math.abs(u * 2 - 1) ** 7), w = W * (0.94 + 0.06 * Math.sin(u * Math.PI)) * (0.25 + 0.75 * end), c = Math.cos(a), s = Math.sin(a), x = w * pow(c, 0.5);
    const top = 0.86 + 0.05 * Math.sin(u * 2.6 + 0.4), low = 0.2 + 0.08 * smooth(0.8, 1, u), mid = (top + low) / 2, h = ((top - low) / 2) * (0.55 + 0.45 * end), fin = 0.24 * smooth(0.5, 0.97, u) * smooth(0.5, 0.92, Math.abs(x) / W) * (s > 0 ? 1 : 0);
    return [x * (1 - 0.05 * clamp(-s, 0, 1)), mid + h * pow(s, 0.62) + fin, z];
  });
  add(shape, paint);
  add(skin(60, 72, (u, a) => { const v = u * 2 - 1, k = Math.sqrt(Math.max(0, 1 - Math.abs(v) ** 3.2)), c = Math.cos(a), s = Math.sin(a); return [0.76 * pow(c, 0.5) * (0.3 + 0.7 * k) * (1 - 0.12 * Math.max(0, s)), 0.8 + 0.49 * k * pow(Math.max(s, -0.2), 0.7), 0.25 + v * 1.42]; }), glass);
  add(skin(50, 60, (u, a) => { const v = u * 2 - 1, k = Math.sqrt(Math.max(0, 1 - Math.abs(v) ** 5)), c = Math.cos(a), s = Math.sin(a); return [0.66 * pow(c, 0.5) * k, 1.29 + 0.06 * k * s - 0.03 * v * v, 0.35 + v * 0.86]; }), paint);
  const rod = (x: number, y: number, z0: number, z1: number, r: number) => new THREE.CapsuleGeometry(r, z1 - z0, 6, 12).rotateX(Math.PI / 2).translate(x, y, (z0 + z1) / 2), bar = (y: number, z: number, w: number, r: number, flat = 1) => new THREE.CapsuleGeometry(r, w, 8, 24).rotateZ(Math.PI / 2).scale(1, flat, 1).translate(0, y, z);
  const shiny: THREE.BufferGeometry[] = [rod(1.02, 0.56, -1.5, 2.3, 0.012), rod(-1.02, 0.56, -1.5, 2.3, 0.012), bar(0.42, -2.8, 1.6, 0.11), bar(0.4, 2.8, 1.6, 0.1), bar(0.66, -2.84, 1.3, 0.03), bar(0.58, -2.84, 1.3, 0.02), bar(0.74, -2.82, 1.3, 0.02)];
  for (const x of [-0.72, -0.5, 0.5, 0.72]) shiny.push(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 40).rotateX(Math.PI / 2).translate(x, 0.72, -2.7));
  for (const x of [-0.82, 0.82]) shiny.push(new THREE.CylinderGeometry(0.13, 0.15, 0.22, 40).rotateX(Math.PI / 2).translate(x, 0.52, 2.8));
  const r = 0.36, tyres: THREE.BufferGeometry[] = [], walls: THREE.BufferGeometry[] = [];
  for (const x of [-0.8, 0.8]) for (const z of [-1.62, 1.62]) { const out = Math.sign(x); tyres.push(new THREE.CylinderGeometry(r, r, 0.2, 48).rotateZ(Math.PI / 2).translate(x * 1.04, r, z)); walls.push(new THREE.TorusGeometry(0.27, 0.036, 12, 56).scale(1, 1, 0.5).rotateY(Math.PI / 2).translate(x * 1.04 + out * 0.095, r, z)); shiny.push(new THREE.SphereGeometry(0.235, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.32, 1).rotateZ(-out * Math.PI / 2).translate(x * 1.04 + out * 0.09, r, z)); }
  const flat = (list: THREE.BufferGeometry[]) => mergeGeometries(list.map((g) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; }));
  add(flat(shiny), chrome); add(flat(tyres), rubber); add(flat(walls), white);
  add(flat([-0.86, 0.86].flatMap((x) => [0.9, 0.97].map((y) => new THREE.SphereGeometry(0.05, 20, 14).scale(0.7, 0.8, 2).translate(x, y, 2.46)))), red);
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  return {
    root, size: { length: 5.72, width: 2.06, height: 1.37, wheelbase: 3.3, track: 1.55, wheelRadius: 0.36, frontOverhang: 0.9 }, pose() {}, setLights() {},
    setPaint(id) { const p = STANDIN_PAINTS.find((q) => q.id === id); base.value.set(p?.swatch ?? '#8e0a12'); },
    anchors: { headlamps: [v(-0.61, 0.76, -2.85), v(0.61, 0.76, -2.85)], taillamps: [v(-0.93, 1, 2.8), v(0.93, 1, 2.8)], exhausts: [], eye: v(-0.4, 1.1, 0.2), bonnet: v(0, 1.05, -0.8) },
  };
}
