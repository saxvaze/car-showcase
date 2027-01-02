import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from '../../core/bake';
import { LAYER, type Kit } from '../../core/types';
import { BOUNDS, KERB, PAVE_ST, WATER_X, WATER_Y } from '../plan';
import type { Halo } from './air';
import { bench, riverLamp, SKINS } from './furniture';
import { PROM_BENCHES, PROM_LAMPS, PROM_TREES } from './layout';
import type { Pieces } from './props';
import { curve, sculpt, shade, skin, type V3 } from './sculpt';
import type { GroundMaps } from './tar';
import type { Trees } from './trees';
const { Fn, cameraPosition, cameraViewMatrix, float, hash, mix, positionWorld, smoothstep, texture, time, vec2, vec3, vec4 } = TSL as any;
const { IRON, STEEL, WOOD, RUBBER, WHITE } = SKINS;

/** Black water with a slow chop. The lights of the far bank are so far away that the mirror of the street, three metres higher, still shows them in the right place. */
function water(kit: Kit, maps: GroundMaps): THREE.Mesh {
  const m = new THREE.MeshStandardNodeMaterial() as N, P = positionWorld.xz, t = time, far = cameraPosition.sub(positionWorld).length(), calm = smoothstep(520, 24, far);
  const wave = (size: number, vx: number, vz: number) => texture(maps.wear, P.div(size).add(vec2(t.mul(vx / size), t.mul(vz / size)))), a = wave(23, 0.5, 0.22), b = wave(9.1, -0.34, 0.42), e = 0.35;
  // Slopes from the height of the clouds in the wear map: broad swell and short chop.
  const slope = (size: number, vx: number, vz: number) => { const at = P.div(size).add(vec2(t.mul(vx / size), t.mul(vz / size))), h = (o: N) => texture(maps.wear, at.add(o)).x, d = e / size * (size / 9); return vec2(h(vec2(d, 0)).sub(h(vec2(-d, 0))), h(vec2(0, d)).sub(h(vec2(0, -d)))); };
  const chop = slope(23, 0.5, 0.22).mul(1.5).add(slope(7.3, -0.34, 0.42).mul(0.9)).add(a.w.sub(0.5).mul(b.w.sub(0.5)).mul(0.5)).mul(mix(float(0.05), float(0.3), calm)), n = vec3(chop.x, 1, chop.y.mul(0.35)).normalize();
  m.colorNode = vec4(vec3(0.004, 0.0065, 0.008).add(vec3(0.004, 0.006, 0.006).mul(a.x)), 1); m.roughnessNode = float(0.2); m.metalnessNode = float(0); m.normalNode = cameraViewMatrix.mul(vec4(n, 0)).xyz; m.envNode = vec3(0);
  // Lamps of the far shore: each lies on the water as a broken line towards the viewer, the longer the higher it hangs.
  const SHORE = 540, streaks = Fn(() => {
    const d = P.sub(cameraPosition.xz).toVar(), ahead = d.x.max(1), at = cameraPosition.z.add(d.y.div(ahead).mul(float(SHORE).sub(cameraPosition.x))).toVar(), run = d.length(), high = cameraPosition.y.sub(WATER_Y).max(0.5), sum = vec3(0).toVar();
    for (const [size, k, seed] of [[4.5, 0.5, 11], [11, 1.1, 47], [29, 1.5, 83]]) {
      const x = at.div(size).add(chop.x.mul(0.9)).toVar(), id = x.floor().add(4000 + seed * 100), r = (o: number) => hash(id.add(o * 977)), across = x.fract().sub(0.5).abs(), lamp = r(1).pow(6).mul(k), top = r(2).pow(2).mul(170).add(6), near = high.div(high.add(top)).mul(SHORE - WATER_X);
      const glitter = smoothstep(0.34, 0.66, a.w.mul(0.45).add(b.w.mul(0.55))).mul(1.5).add(0.12);
      sum.addAssign(mix(vec3(1, 0.62, 0.3), mix(vec3(0.75, 0.88, 1), vec3(1, 0.2, 0.22), smoothstep(0.9, 0.92, r(4))), smoothstep(0.55, 0.75, r(3))).mul(lamp).mul(smoothstep(0.34, 0.04, across)).mul(smoothstep(near, near.mul(2.6).add(20), run)).mul(glitter));
    }
    return sum.mul(smoothstep(0, 20, d.x));
  })();
  // The sky lies dark on it.
  m.emissiveNode = Fn(() => { const seen = kit.mirror.at(mix(float(0.46), float(0.36), calm), n).toVar(); return seen.mul(mix(float(0.7), float(4.5), smoothstep(0.01, 0.09, seen.dot(vec3(0.3, 0.5, 0.2)))).mul(smoothstep(0.3, 0.75, a.x.mul(0.5).add(b.x.mul(0.5))).mul(1.3).add(0.35)))
    .add(vec3(0.002, 0.0035, 0.005)).add(streaks); })(); m.fog = false;
  const x1 = 1400, g = new THREE.PlaneGeometry(x1 - WATER_X, 1700, 1, 1).rotateX(-Math.PI / 2); g.translate((x1 + WATER_X) / 2, WATER_Y, 0); const mesh = new THREE.Mesh(g, m); mesh.name = 'water'; mesh.layers.set(LAYER.FINE); mesh.layers.enable(LAYER.REAR); mesh.receiveShadow = false; mesh.renderOrder = 3; return mesh;
}

/** Hull from cross-sections: [along, half width at the deck, half width at the water, height of the deck]. */
function hull(s: ReturnType<typeof sculpt>, rows: [number, number, number, number][], depth: number) {
  for (let i = 0; i < rows.length - 1; i++) { const [z0, w0, b0, h0] = rows[i], [z1, w1, b1, h1] = rows[i + 1]; for (const k of [-1, 1]) { const q = (a: V3, b: V3, c: V3, d: V3) => (k > 0 ? s.quad(b, a, d, c) : s.quad(a, b, c, d)); q([k * b0, -depth, z0], [k * b1, -depth, z1], [k * w0, h0, z0], [k * w1, h1, z1]); q([k * w0, h0, z0], [k * w1, h1, z1], [k * w0, h0 + 0.42, z0], [k * w1, h1 + 0.42, z1]); } s.quad([w0, h0, z0], [w1, h1, z1], [-w0, h0, z0], [-w1, h1, z1]); }
}
const tug = () => sculpt((s) => {
  s.use(skin('#12202c', 0.4, 0.2)); hull(s, [[-9.6, 0.05, 0.02, 2.5], [-8.6, 1.4, 0.5, 2.25], [-6.4, 2.6, 1.7, 1.85], [-2, 3.2, 2.8, 1.5], [4, 3.2, 2.9, 1.4], [7.6, 2.7, 2.2, 1.55], [8.8, 1.7, 1.2, 1.7], [9, 0.05, 0.02, 1.72]], 1);
  s.use(RUBBER); for (let i = 0; i < 9; i++) for (const k of [-1, 1]) s.at(k * 3.28, 1.2, -4.4 + i * 1.35, (q) => q.lathe([[0.2, -0.1], [0.42, -0.12], [0.46, 0], [0.42, 0.12], [0.2, 0.1]], 12), { z: Math.PI / 2 }); s.use(skin('#8a2019', 0.42)).box(3.9, 2.1, 7.6, 0, 2.5, 0.4, 0.08).use(WHITE).box(4.1, 0.12, 8, 0, 3.6, 0.4, 0.03).box(3.0, 2.0, 2.9, 0, 4.6, -1.6, 0.08).box(3.4, 0.12, 3.4, 0, 5.66, -1.6, 0.03); const W = skin('#ffd9a0', 0.1, 0, 2.2);
  for (const [y, w, z] of [[0, 2.7, -3.06], [Math.PI, 2.7, -0.14]] as const) s.at(0, 4.85, z, (q) => { for (let i = 0; i < 3; i++) q.use(W).box(0.74, 0.72, 0.02, (i - 1) * 0.88, 0, y ? 0.01 : -0.01, 0.004); void w; }); for (const k of [-1, 1]) { for (const z of [-2.2, -1.1]) s.use(W).box(0.02, 0.7, 0.8, k * 1.51, 4.85, z, 0.004); for (let i = 0; i < 4; i++) s.at(k * 1.96, 2.75, -2 + i * 1.7, (q) => q.use(W).lathe([[0.2, 0], [0, 0.01]], 12), { z: (-k * Math.PI) / 2 }); }
  s.use(skin('#16181b', 0.4)).lathe([[0.62, 3.6], [0.55, 5.5], [0.6, 5.52], [0.6, 5.9], [0.45, 5.9]], 14, { crease: 0.5 }).at(0, 0, 2.5, (q) => q.lathe([[0.62, 3.6], [0.55, 5.6], [0.6, 5.62], [0.6, 6], [0.4, 6]], 14, { crease: 0.5 })); s.use(STEEL).at(0, 0, -1.2, (q) => { q.rod(0.05, 5.7, 9.4, 7).use(skin('#fff2da', 0.3, 0, 13)).ball(0.13, 9.45, 8).use(skin('#ff2418', 0.3, 0, 8)); for (const y of [8.2, 8.7]) q.ball(0.09, y, 8); }); s.use(skin('#28ff7a', 0.3, 0, 7)).box(0.1, 0.16, 0.16, 1.75, 5.9, -2.4, 0.03).use(skin('#ff2418', 0.3, 0, 7)).box(0.1, 0.16, 0.16, -1.75, 5.9, -2.4, 0.03);
});
const barge = () => sculpt((s) => { s.use(skin('#4a2618', 0.62, 0.3)); hull(s, [[-19, 4.2, 3.6, 1.2], [-17, 4.8, 4.6, 1.0], [17, 4.8, 4.6, 1.0], [19, 4.2, 3.6, 1.2]], 1.6); for (const [x, z, h, c] of [[0, -11, 2.4, '#7a2f1c'], [0, -4.4, 2.4, '#2d4d63'], [0, 2.2, 2.4, '#5c5a52'], [0, 2.2, 5.0, '#85601f'], [0, 8.8, 2.4, '#7a2f1c']] as const) { s.use(skin(c, 0.55, 0.3)).box(2.44, 2.55, 6.05, x, h - 0.1, z, 0.05); for (let i = 0; i < 20; i++) for (const k of [-1, 1]) s.box(0.04, 2.2, 0.12, x + k * 1.23, h - 0.1, z - 2.8 + i * 0.295, 0.01); } s.use(STEEL).at(3.9, 0, 18, (q) => q.rod(0.05, 1.2, 4.6, 6).use(skin('#fff2da', 0.3, 0, 12)).ball(0.12, 4.65, 8)); });

export function createRiver(kit: Kit, pieces: Pieces, trees: Trees, maps: GroundMaps, halo: Halo[]): THREE.Object3D {
  const y = KERB, z0 = BOUNDS.z0 - PAVE_ST, z1 = BOUNDS.z1 + PAVE_ST;
  // Railing: heavy posts, a rounded rail one wants to lean on, thin bars that vanish first.
  const L = 2.46, bay = sculpt((s) => { s.use(IRON).at(0, 0, 0, (q) => q.lathe([[0.1, 0], [0.1, 0.05], [0.055, 0.1], [0.05, 0.98], [0.075, 1.02], [0.075, 1.07], [0.045, 1.1], [0.075, 1.17], [0.05, 1.24], [0, 1.26]], 7, { crease: 0.7 })).use(WOOD).box(0.12, 0.05, L, 0, 1.12, L / 2, 0.02).use(IRON).box(0.03, 0.04, L, 0, 0.98, L / 2, 0.006).box(0.03, 0.04, L, 0, 0.12, L / 2, 0.006); }), bars = sculpt((s) => { s.use(IRON); for (let i = 1; i < 19; i++) s.box(0.016, 0.86, 0.016, 0, 0.55, (i / 19) * L, 0); });
  // The quay: worn blocks with a thick coping, down into the water.
  const quay = sculpt((s) => { s.use(skin('#3f3c37', 0.6)).box(0.7, 0.32, L - 0.012, 0.02, -0.02, L / 2, 0.05); for (let r = 0; r < 2; r++) s.use(skin(r ? '#3d3a35' : '#4a463f', 0.72)).box(0.5, 1.76, L - 0.03, -0.03 - r * 0.02, -1.06 - r * 1.8, L / 2, 0); });
  for (let z = z0; z < z1 - 0.1; z += L) { pieces.put(bay, WATER_X - 0.24, y, z); pieces.put(bars, WATER_X - 0.24, y, z, 0, { fine: true }); pieces.put(quay, WATER_X - 0.02, y, z, 0, { tint: 0.85 + 0.3 * Math.abs(Math.sin(z * 3.7)) }); }
  const post = riverLamp('#ffdcae', 9); for (const l of PROM_LAMPS) { pieces.put(post, l.x, y, l.z); kit.lamps.add({ at: [l.x, y + 3.42, l.z], color: '#ffd09a', power: 180, reach: 20 }); halo.push({ x: l.x, y: y + 3.38, z: l.z, size: 1.7, color: new THREE.Color('#ffbe82').multiplyScalar(0.6) }); }
  const seat = bench(1.9); for (const b of PROM_BENCHES) pieces.put(seat, b.x, y, b.z, -Math.PI / 2, { fine: true });
  const edge = sculpt((s) => { s.use(IRON); for (const [a, b] of [[[-0.75, -0.75], [0.75, -0.75]], [[0.75, -0.75], [0.75, 0.75]], [[0.75, 0.75], [-0.75, 0.75]], [[-0.75, 0.75], [-0.75, -0.75]]]) s.tube([[a[0], 0.05, a[1]], [b[0], 0.05, b[1]]], 0.035, 5); s.use(skin('#1b140e', 0.92)).box(1.45, 0.02, 1.45, 0, 0.012, 0, 0); }); for (const [i, t] of PROM_TREES.entries()) { pieces.put(edge, t.x, y, t.z); trees.put(pieces, t.x, y, t.z, 9000 + i * 31, 0.92); }
  // Two things tied up for the night, and what holds them.
  pieces.put(tug(), WATER_X + 5.6, WATER_Y, 46, 0.02); kit.lamps.add({ at: [WATER_X + 5.6, 4, 40], color: '#ffd9a0', power: 60, reach: 16 }); halo.push({ x: WATER_X + 5.6, y: WATER_Y + 9.45, z: 44.8, size: 2, color: new THREE.Color('#ffe6c0').multiplyScalar(0.7) }); pieces.put(barge(), WATER_X + 7.4, WATER_Y, -96, -0.01); kit.lamps.add({ at: [WATER_X + 11.3, WATER_Y + 4.4, -78], color: '#ffe9c4', power: 50, reach: 14 });
  const line = (x: number, z: number, h: number, zz: number) => pieces.put(sculpt((s) => s.use(skin('#8d7a58', 0.9)).tube(curve([[0, 0.35, 0], [x * 0.5, (0.35 + h) / 2 - 0.5, (zz - z) * 0.5], [x, h, zz - z]], 10), 0.03, 5).use(IRON).lathe([[0.16, 0], [0.16, 0.05], [0.1, 0.1], [0.1, 0.3], [0.17, 0.36], [0.15, 0.42], [0, 0.44]], 12)), WATER_X - 0.62, y, z); line(3.4, 33, WATER_Y + 2.1, 38); line(3.4, 58, WATER_Y + 1.6, 53); line(3.6, -120, WATER_Y + 1.0, -113); line(3.6, -72, WATER_Y + 1.0, -79); void shade;
  return water(kit, maps);
}
