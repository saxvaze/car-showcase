import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from '../../core/bake';
import { rng, type Rng } from '../../core/math';
import { caster } from '../../core/cast';
import { LAYER } from '../../core/types';
import { Sculpt, skin, type V3 } from './sculpt';
import { tileOf, type Pieces } from './props';
const { attribute, cameraViewMatrix, diffuseColor, float, max, mix, positionLocal, sin, texture, time, uv, vec3, vec4 } = TSL as any;

/** Thin things light up from behind: a leaf shines when a lamp is on its other side, steam does not care where the lamp is. */
export class ThinLight extends (THREE as N).LightingModel {
  /** `facing` is the normal in view space (null: light from anywhere counts the same), `through` how much passes to the other side. */
  constructor(private facing: N | null, private through: number) { super(); }
  direct({ lightDirection, lightColor, reflectedLight }: N) { const d = this.facing ? this.facing.dot(lightDirection) : null, k = d ? max(d, 0).add(max(d.negate(), 0).mul(this.through)).add(0.12) : float(this.through); reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseColor.rgb).mul(k).div(Math.PI)); }
  indirect({ context }: N) { const { irradiance, reflectedLight } = context; reflectedLight.indirectDiffuse.addAssign(irradiance.mul(diffuseColor.rgb).div(Math.PI)); }
}
export class ThinMaterial extends THREE.NodeMaterial { constructor(private model: () => ThinLight) { super(); this.lights = true; } setupLightingModel(): N { return this.model(); } }

/** Three twigs full of leaves, and one leaf alone. White: the colour comes from the tree. */
function leafSheet(): THREE.CanvasTexture {
  const T = 256, c = document.createElement('canvas'); c.width = c.height = T * 2; const g = c.getContext('2d')!, r = rng(61);
  const leaf = (x: number, y: number, a: number, s: number, k: number) => { g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s); const f = g.createLinearGradient(-12, 0, 12, 0), v = (m: number) => Math.round(Math.min(255, 255 * k * m)); f.addColorStop(0, `rgb(${v(0.78)},${v(0.74)},${v(0.7)})`); f.addColorStop(0.5, `rgb(${v(1)},${v(0.98)},${v(0.92)})`); f.addColorStop(1, `rgb(${v(0.86)},${v(0.8)},${v(0.76)})`); g.fillStyle = f; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-15, -8, -16, -26, 0, -46); g.bezierCurveTo(16, -26, 15, -8, 0, 0); g.fill(); g.strokeStyle = `rgba(${v(0.5)},${v(0.42)},${v(0.35)},.8)`; g.lineWidth = 1.3; g.beginPath(); g.moveTo(0, 5); g.lineTo(0, -40); for (const y0 of [-10, -20, -29]) { g.moveTo(0, y0); g.lineTo(-9, y0 - 7); g.moveTo(0, y0); g.lineTo(9, y0 - 7); } g.stroke(); g.restore(); };
  for (let i = 0; i < 3; i++) { g.save(); g.beginPath(); g.rect((i % 2) * T, Math.floor(i / 2) * T, T, T); g.clip(); g.translate((i % 2) * T + T / 2, Math.floor(i / 2) * T + T / 2); for (let k = 0; k < 30; k++) { const a = r.range(0, 6.28), d = Math.sqrt(r()) * 82; leaf(Math.cos(a) * d, Math.sin(a) * d, a + Math.PI / 2 + r.range(-0.9, 0.9), r.range(0.62, 0.98), r.range(0.62, 1)); } g.restore(); }
  g.save(); g.translate(T * 1.5, T * 1.94); leaf(0, 0, 0, 4.9, 0.95); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; return t;
}

interface Tree { wood: Sculpt; at: number[]; out: number[]; size: number[]; tone: number[] }
/** Grows one tree: each limb splits into thinner ones that bend up to the light; the outer ones carry leaves. */
function grow(seed: number, tall: number): Tree {
  const r = rng(seed), wood = new Sculpt().use(skin('#4a3d32', 0.85, 0, 0, 3)), t: Tree = { wood, at: [], out: [], size: [], tone: [] }, dir = new THREE.Vector3(), side = new THREE.Vector3(), mid = new THREE.Vector3(0, tall * 0.68, 0), v = new THREE.Vector3();
  const card = (p: V3, s: number) => { v.set(...p).sub(mid); const d = v.length(); t.at.push(...p); v.y *= 0.8; v.y += 0.6; v.normalize(); t.out.push(v.x, v.y, v.z); t.size.push(s); t.tone.push(0.45 + 0.55 * Math.min(1, d / (tall * 0.3)) * r.range(0.75, 1.1)); };
  const limb = (from: V3, d: THREE.Vector3, len: number, rad: number, level: number) => {
    const p: V3[] = [from], n = level === 0 ? 5 : level === 1 ? 4 : 3, cur = d.clone(); let q = new THREE.Vector3(...from);
    for (let i = 1; i <= n; i++) { cur.x += r.range(-0.16, 0.16) * (level ? 1.3 : 0.45); cur.z += r.range(-0.16, 0.16) * (level ? 1.3 : 0.45); cur.y += level ? 0.09 : 0.04; cur.normalize(); q = q.clone().addScaledVector(cur, len / n); p.push([q.x, q.y, q.z]); }
    if (level < 3) wood.tube(level < 2 ? p : [p[0], p[1], p[3]], (k) => rad * (1 - k * (level ? 0.62 : 0.42)) * (level === 0 && k < 0.1 ? 1.5 - k * 5 : 1), level === 0 ? 8 : level === 1 ? 5 : 3, false); // the thinnest twigs are drawn on the leaves
    if (level >= 2) for (let i = 1; i <= n; i++) for (let k = 0; k < (level === 2 ? 2 : 3); k++) card([p[i][0] + r.range(-0.28, 0.28), p[i][1] + r.range(-0.2, 0.28), p[i][2] + r.range(-0.28, 0.28)], r.range(0.52, 0.8));
    if (level === 3) return;
    const kids = level === 0 ? 6 : level === 1 ? 4 : 3, turn = r.range(0, 6.28);
    for (let i = 0; i < kids; i++) {
      const share = level === 0 ? 0.62 + (0.38 * i) / (kids - 1) : 0.42 + (0.58 * i) / (kids - 1), k = Math.min(n - 0.001, share * n), a = Math.floor(k), f = k - a, o: V3 = [0, 1, 2].map((c) => p[a][c] + (p[a + 1][c] - p[a][c]) * f) as unknown as V3, ang = turn + i * 2.4, open = level === 0 ? r.range(0.62, 0.95) * (i === kids - 1 ? 0.25 : 1) : r.range(0.45, 0.95);
      side.set(Math.cos(ang), 0, Math.sin(ang)); dir.copy(cur).multiplyScalar(Math.cos(open)).addScaledVector(side, Math.sin(open)).normalize(); limb(o, dir.clone(), len * (level === 0 ? r.range(0.46, 0.6) : r.range(0.5, 0.68)), rad * (level === 0 ? 0.5 : 0.52), level + 1);
    }
  };
  limb([0, -0.05, 0], new THREE.Vector3(r.range(-0.04, 0.04), 1, r.range(-0.04, 0.04)).normalize(), tall * 0.55, 0.052 + tall * 0.0125, 0);
  return t;
}

const AUTUMN = ['#c8541a', '#d98a1e', '#b93a18', '#d8a92c', '#a8431c', '#cf6d1a', '#8f7a26', '#c9921f'];
export class Trees {
  readonly material: THREE.NodeMaterial; readonly sheet = leafSheet(); private kinds: Tree[];
  private crowns = new Map<Pieces['all'][number], { t: Tree; x: number; y: number; z: number; yaw: number; k: number; color: THREE.Color; r: Rng }[]>();
  constructor() {
    this.kinds = [6.6, 7.4, 8, 7, 8.6].map((h, i) => grow(400 + i * 13, h));
    this.material = Trees.make(this.sheet, true);
  }
  static make(sheet: THREE.Texture, sway: boolean): THREE.NodeMaterial {
    const n = cameraViewMatrix.mul(vec4(attribute('normal', 'vec3'), 0)).xyz.normalize(), m = new ThinMaterial(() => new ThinLight(n, 0.8)) as N, a = texture(sheet, uv());
    m.side = THREE.DoubleSide; m.alphaTest = 0.4; m.colorNode = vec4(a.rgb.mul(attribute('tint', 'vec3')), a.a); m.normalNode = n;
    if (sway) { const p = positionLocal, t = time; m.positionNode = p.add(vec3(sin(t.mul(1.1).add(p.x.mul(0.6)).add(p.y)), sin(t.mul(1.7).add(p.z.mul(1.3))).mul(0.4), sin(t.mul(0.9).add(p.z.mul(0.7)).add(p.y.mul(1.4)))).mul(0.022)); }
    return m;
  }
  put(pieces: Pieces, x: number, y: number, z: number, seed: number, k = 1) {
    const r = rng(seed), t = this.kinds[r.int(0, this.kinds.length - 1)], yaw = r.range(0, 6.28), s = k * r.range(0.88, 1.08), piece = pieces.at(x, z), list = this.crowns.get(piece) ?? [];
    pieces.put(t.wood, x, y, z, yaw, { k: s }); list.push({ t, x, y, z, yaw, k: s, color: new THREE.Color(r.pick(AUTUMN)), r }); this.crowns.set(piece, list);
  }
  /** One mesh of leaves per piece of the city. */
  build(into: THREE.Object3D, share: number) {
    const q = new THREE.Quaternion(), a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(), c = new THREE.Color(), c2 = new THREE.Color(), hsl = { h: 0, s: 0, l: 0 };
    for (const [piece, list] of this.crowns) {
      const n = list.reduce((s, l) => s + Math.ceil(l.t.size.length * share), 0), P = new Float32Array(n * 12), O = new Float32Array(n * 12), U = new Float32Array(n * 8), T = new Uint8Array(n * 16), I = new Uint32Array(n * 6); let i = 0;
      for (const { t, x, y, z, yaw, k, color, r } of list) {
        const cs = Math.cos(yaw), sn = Math.sin(yaw), m = Math.ceil(t.size.length * share); color.getHSL(hsl);
        for (let j = 0; j < m; j++, i++) {
          const px = t.at[j * 3], py = t.at[j * 3 + 1], pz = t.at[j * 3 + 2], ox = t.out[j * 3], oy = t.out[j * 3 + 1], oz = t.out[j * 3 + 2], cx = x + (px * cs + pz * sn) * k, cy = y + py * k, cz = z + (pz * cs - px * sn) * k, s = (t.size[j] * k) / 2, nx = ox * cs + oz * sn, nz = oz * cs - ox * sn;
          // A twig lies any way it likes, but rather flat than on edge.
          q.setFromEuler(new THREE.Euler(r.range(-1.3, 1.3), r.range(0, 6.28), r.range(-0.9, 0.9), 'YXZ')); a.set(1, 0, 0).applyQuaternion(q); b.set(0, 0, 1).applyQuaternion(q); up.crossVectors(b, a);
          const tile = r.int(0, 2), u0 = (tile % 2) / 2, v0 = Math.floor(tile / 2) / 2; c2.setHSL((hsl.h + r.range(-0.028, 0.034) + 1) % 1, Math.min(1, hsl.s * r.range(0.85, 1.1)), hsl.l * r.range(0.75, 1.15)); c.copy(c2).multiplyScalar(t.tone[j]);
          for (let e = 0; e < 4; e++) { const f = e % 2 ? 1 : -1, g = e > 1 ? 1 : -1, w = (i * 4 + e) * 3; P[w] = cx + (a.x * f + b.x * g) * s; P[w + 1] = cy + (a.y * f + b.y * g) * s; P[w + 2] = cz + (a.z * f + b.z * g) * s; O[w] = nx * 0.75 + a.x * f * 0.3; O[w + 1] = oy * 0.75 + a.y * f * 0.3; O[w + 2] = nz * 0.75 + a.z * f * 0.3; const h = (i * 4 + e) * 2; U[h] = u0 + (f > 0 ? 0.497 : 0.003); U[h + 1] = v0 + (g > 0 ? 0.497 : 0.003); const d = (i * 4 + e) * 4; T[d] = Math.min(255, c.r * 255); T[d + 1] = Math.min(255, c.g * 255); T[d + 2] = Math.min(255, c.b * 255); T[d + 3] = 255; }
          I.set([i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 1, i * 4 + 2, i * 4 + 3], (i % 2 ? Math.ceil(n / 2) + (i - 1) / 2 : i / 2) * 6); // every other twig comes first: from afar only those are drawn
        }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(O, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('tint', new THREE.BufferAttribute(T, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, this.material); mesh.name = `leaves ${piece.col}${piece.row}`; mesh.receiveShadow = true; piece.leaves.push(mesh); into.add(mesh);
      // The shadows are thrown by the same leaves, in tiles.
      const tiles = new Map<number, number[]>(); for (let j = 0; j < n; j++) { const w = j * 12, key = tileOf((P[w] + P[w + 9]) / 2, (P[w + 2] + P[w + 11]) / 2), quads = tiles.get(key); if (quads) quads.push(j); else tiles.set(key, [j]); }
      for (const quads of tiles.values()) {
        const s = new THREE.BufferGeometry(), idx = new Uint32Array(quads.length * 6), ball = new THREE.Box3(), at = new THREE.Vector3(); quads.forEach((j, e) => { idx.set([j * 4, j * 4 + 2, j * 4 + 1, j * 4 + 1, j * 4 + 2, j * 4 + 3], e * 6); for (let c = 0; c < 4; c++) ball.expandByPoint(at.fromArray(P, (j * 4 + c) * 3)); });
        for (const name of ['position', 'normal', 'uv', 'tint']) s.setAttribute(name, g.attributes[name]); s.setIndex(new THREE.BufferAttribute(idx, 1)); s.boundingBox = ball; s.boundingSphere = ball.getBoundingSphere(new THREE.Sphere()); const shade = caster(s, this.material); shade.name = 'leaves shade'; shade.matrixAutoUpdate = false; piece.shade.add(shade);
      }
    }
  }

  /** Fallen leaves, and a few on their way down. `spots`: where, how far they have blown, how many, and how high the ground is. */
  litter(into: THREE.Object3D, spots: { x: number; z: number; reach: number; n: number; y: (x: number, z: number) => number }[], falling: { x: number; z: number }[]) {
    const r = rng(99), quads = (n: number, f: (i: number) => { p: V3; e: THREE.Euler; s: number }, falls: boolean) => {
      const P: number[] = [], O: number[] = [], U: number[] = [], T: number[] = [], B: number[] = [], I: number[] = [], a = new THREE.Vector3(), c = new THREE.Color();
      for (let i = 0; i < n; i++) { const { p, e, s } = f(i), nn = new THREE.Vector3(0, 1, 0).applyEuler(e), seed = r(); c.set(r.pick(AUTUMN)).multiplyScalar(falls ? 0.9 : r.range(0.3, 0.8)); for (let k = 0; k < 4; k++) { const u = k % 2 ? 1 : -1, v = k > 1 ? 1 : -1; a.set(u * s * 0.62, u * v * s * 0.12, v * s).applyEuler(e); P.push(p[0] + a.x, p[1] + a.y, p[2] + a.z); O.push(nn.x, Math.abs(nn.y), nn.z); U.push(0.5 + (u > 0 ? 0.44 : 0.06), 0.5 + (v > 0 ? 0.49 : 0.02)); T.push(c.r, c.g, c.b); if (falls) B.push(p[0], p[1], p[2], seed); } I.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 1, i * 4 + 2, i * 4 + 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(O, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('tint', new THREE.Float32BufferAttribute(T, 3)); if (falls) g.setAttribute('origin', new THREE.Float32BufferAttribute(B, 4)); g.setIndex(I); g.computeBoundingSphere(); return g;
    };
    const flat = spots.flatMap((s) => Array.from({ length: s.n }, () => { const a = r.range(0, 6.28), d = Math.sqrt(r()) * s.reach, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d; return { p: [x, s.y(x, z) + 0.012, z] as V3, e: new THREE.Euler(r.range(-0.22, 0.22), r.range(0, 6.28), r.range(-0.22, 0.22), 'YXZ'), s: r.range(0.035, 0.062) }; }));
    const down = new THREE.Mesh(quads(flat.length, (i) => flat[i], false), Trees.make(this.sheet, false)); down.name = 'fallen leaves'; down.receiveShadow = true; down.layers.set(LAYER.FINE); into.add(down);
    const fall = Array.from({ length: falling.length * 3 }, (_, i) => ({ p: [falling[i % falling.length].x + r.range(-2, 2), r.range(4.5, 7), falling[i % falling.length].z + r.range(-2, 2)] as V3, e: new THREE.Euler(r.range(-0.6, 0.6), r.range(0, 6.28), 0), s: 0.055 })), m = Trees.make(this.sheet, false) as N, from = attribute('origin', 'vec4'), t = time.mul(0.085).add(from.w), life = t.fract(), a = t.mul(26).add(from.w.mul(40)), own = positionLocal.sub(from.xyz);
    // They see-saw down, drift with the wind and rest a moment before they are used again.
    const drop = life.mul(1.25).min(1), at = vec3(from.x.add(drop.mul(2.4)).add(sin(a).mul(0.55)), mix(from.y, float(0.17), drop), from.z.add(sin(a.mul(0.63).add(2)).mul(0.5))), tip = sin(a).mul(0.9).mul(drop.oneMinus().min(0.2).mul(5));
    m.positionNode = at.add(vec3(own.x.mul(tip.cos()).sub(own.y.mul(tip.sin())), own.x.mul(tip.sin()).add(own.y.mul(tip.cos())), own.z));
    const mesh = new THREE.Mesh(quads(fall.length, (i) => fall[i], true), m); mesh.name = 'falling leaves'; mesh.layers.set(LAYER.FINE); mesh.geometry.boundingSphere!.radius += 6; into.add(mesh);
  }
}
