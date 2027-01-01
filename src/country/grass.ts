import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { ramp, type N } from '../core/bake';
import { rng } from '../core/math';
import type { Part, Quality } from '../core/types';
import type { Land } from './heights';
import { LeafMaterial } from './leaf';
import { type Ground, onMap } from './terrain';
import { gustAt, wind, WIND } from './wind';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, attribute, cameraPosition, cameraViewMatrix, cos, float, fract, max, mix, modelWorldMatrix, positionPrevious, sin, texture, varying, vec3, vec4 } = TSL as any;

/** One tuft: blades that lean outwards. Each point knows its place in the tuft, how far up its blade it is, which way the blade leans and its own number. */
function tuft(o: { blades: number; joints: number; width: number; spread: number; lean: [number, number]; seed: number; low?: number }): THREE.BufferGeometry {
  const r = rng(o.seed), P: number[] = [], B: number[] = [], I: number[] = []; let k = 0;
  for (let b = 0; b < o.blades; b++) {
    const a = (b / o.blades) * 6.283 * 2.4 + r.range(-0.5, 0.5), d = o.spread * Math.sqrt(r()), x = Math.cos(a) * d, z = Math.sin(a) * d, tall = r.range(o.low ?? 0.5, 1), bend = r.range(...o.lean) * (0.4 + (0.6 * d) / o.spread), face = a + r.range(-0.9, 0.9), own = r();
    for (let j = 0; j <= o.joints; j++) { const t = j / o.joints, w = (o.width / 2) * (j === o.joints ? 0 : 1 - t * t * 0.55) * r.range(0.9, 1.1), out = bend * t * t * tall, y = tall * t * (1 - 0.32 * bend * t), px = x + Math.cos(a) * out, pz = z + Math.sin(a) * out, sx = -Math.sin(face) * w, sz = Math.cos(face) * w; for (const e of j === o.joints ? [0] : [-1, 1]) { P.push(px + sx * e, y, pz + sz * e); B.push(t, Math.cos(a), Math.sin(a), own); } if (j < o.joints - 1) I.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); else if (j < o.joints) I.push(k, k + 1, k + 2); k += j === o.joints ? 1 : 2; }
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('blade', new THREE.Float32BufferAttribute(B, 4)); g.setIndex(I); return g;
}

const STEPS = 8;
/** The same tufts, all of them, seven eighths, six eighths... They share their points, only the number drawn differs. */
const fewer = (g: THREE.BufferGeometry, n: number) => Array.from({ length: STEPS }, (_, i) => { const c = new THREE.InstancedBufferGeometry(); for (const k in g.attributes) c.setAttribute(k, g.attributes[k]); c.setIndex(g.index); c.boundingSphere = g.boundingSphere; c.instanceCount = Math.ceil((n * (STEPS - i)) / STEPS); return c; });

interface Layer {
  name: string; /** Metres along one tile, and tufts on it. */ tile: number; count: number; /** Up to here all tufts stand, from there on none. They leave in the order they were made, so a far tile simply draws fewer. */ fade: [number, number]; /** Where this layer begins, when a finer one stands in front of it. */ from?: number;
  near: THREE.BufferGeometry; far?: THREE.BufferGeometry; /** Up to where the fine shape is used. */ swap?: number; /** Height in metres, least and most, and how wide. */ tall: [number, number]; wide: number; /** 0 grows everywhere, 1 in loose groups with gaps. */ groups: number; gold: number;
}

/**
 * Grass that is always round the camera. Each layer is a handful of tiles laid out like a floor; a tile that is left
 * behind is set down again in front. The height of the ground and the kind of meadow are read from maps in the
 * shader, so nothing has to be planted along the road and the memory never grows.
 */
export function createGrass(land: Land, ground: Ground, quality: Quality): Part & { layers: THREE.Group[]; place(eye: THREE.Vector3): void } {
  const object = new THREE.Group(), many = { low: 0.4, medium: 0.7, high: 1, ultra: 1.35 }[quality], far = { low: 0.6, medium: 0.8, high: 1, ultra: 1.2 }[quality], read = land.read; object.name = 'grass';
  const LAYERS: Layer[] = [
    { name: 'turf', tile: 6, count: 2400, fade: [3, 18], near: tuft({ blades: 6, joints: 3, width: 0.0075, spread: 0.075, lean: [0.25, 0.95], seed: 11 }), tall: [0.1, 0.3], wide: 1, groups: 0, gold: 0.1 },
    { name: 'meadow', tile: 16, count: 3200, fade: [10, 64], near: tuft({ blades: 5, joints: 2, width: 0.021, spread: 0.15, lean: [0.3, 1], seed: 12 }), tall: [0.12, 0.32], wide: 1, groups: 0.15, gold: 0.15 },
    { name: 'tussock', tile: 32, count: 800, fade: [34, 150], swap: 5, near: tuft({ blades: 44, joints: 4, width: 0.0095, spread: 0.15, lean: [0.35, 1.25], seed: 13 }), far: tuft({ blades: 15, joints: 2, width: 0.036, spread: 0.16, lean: [0.4, 1.2], seed: 14 }), tall: [0.34, 0.74], wide: 1.1, groups: 1, gold: 0.65 },
    { name: 'far tussock', tile: 96, count: 2000, fade: [140, 430], from: 105, near: tuft({ blades: 6, joints: 2, width: 0.17, spread: 0.24, lean: [0.35, 0.9], seed: 15 }), tall: [0.5, 1.0], wide: 1.35, groups: 1, gold: 0.65 },
  ];
  const grid: { meshes: THREE.Mesh[]; l: Layer; half: number; near: THREE.BufferGeometry[]; far: THREE.BufferGeometry[] }[] = [], groups: THREE.Group[] = [];

  LAYERS.forEach((l, li) => {
    const n = Math.round(l.count * many), r = rng(900 + li), A = new Float32Array(n * 4), group = new THREE.Group(); group.name = l.name; for (let i = 0; i < n; i++) A.set([r() * l.tile, r() * l.tile, i / n, r() * 6.283], i * 4); const seeds = new THREE.InstancedBufferAttribute(A, 4), fade = l.fade.map((x) => x * (li ? far : 1)) as [number, number];
    for (const g of [l.near, l.far]) if (g) { g.setAttribute('tuft', seeds); (g as THREE.InstancedBufferGeometry).instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(l.tile / 2, 0.3, l.tile / 2), l.tile * 0.72 + l.tile * 0.25); }
    const tone = varying(vec4(0), `${l.name.replace(' ', '')}T`), lit = varying(vec4(0), `${l.name.replace(' ', '')}L`), bl = attribute('blade', 'vec4'), me = attribute('tuft', 'vec4');
    const place = Fn(() => {
      const origin = modelWorldMatrix.mul(vec4(0, 0, 0, 1)).xyz.toVar(), at = origin.xz.add(me.xy).toVar(), gr = read(at).toVar(), own = fract(me.z.mul(9173.7).add(me.x.mul(7.13)).add(origin.x.mul(0.137)).add(origin.z.mul(0.311))).toVar(), own2 = fract(own.mul(57.3).add(me.y.mul(3.77))).toVar(), w = vec3(at.x, gr.x, at.y).toVar(), off = at.sub(cameraPosition.xz).length().toVar();
      const kind = texture(ground.maps.kind, onMap(w)).level(0).toVar(), patch = ground.sheets.patch, d1 = texture(patch, at.div(41)).level(1).toVar(), d2 = texture(patch, at.div(17).add(0.4)).level(1).toVar(), mead = ground.meadow(w, 1).toVar(), steep = gr.zw.length();
      // Not on the stones of the road, in the lake, on rock or on bare earth; taller in some places than in others.
      const grows = ramp(4.2, 4.75, gr.y.add(own.mul(0.45))).mul(ramp(0.5, 1.5, gr.x)).mul(ramp(0.75, 0.5, steep)).mul(mix(float(1), ramp(0.4, 0.54, d2.x.add(own.sub(0.5).mul(0.28)).add(kind.x.mul(0.06))), l.groups)).mul(mead.w.mul(0.85).lessThan(own2).select(1, 0)).mul(kind.z.mul(0.3).lessThan(own).select(1, 0)).toVar();
      const gone = float(fade[1]).sub(me.z.mul(fade[1] - fade[0])), seen = ramp(gone, gone.mul(0.86), off).mul(l.from ? ramp(l.from * far * 0.86, l.from * far, off.add(own.mul(14))) : 1), verge = ramp(4.3, 7.5, gr.y).mul(0.6).add(0.4);
      const tall = mix(float(l.tall[0]), float(l.tall[1]), own2.mul(0.65).add(d1.y.mul(0.5)).clamp(0, 1)).mul(verge).mul(grows.mul(seen)).mul(kind.x.mul(0.25).add(0.9)).toVar(), c = cos(me.w), s = sin(me.w), p = attribute('position', 'vec3'), wide = tall.mul(l.wide).div(mix(float(l.tall[1]), float(l.tall[0]), 0.35)).min(1.4).mul(off.div(fade[1]).mul(0.9).add(1));
      const x = p.x.mul(c).sub(p.z.mul(s)).mul(wide), z = p.x.mul(s).add(p.z.mul(c)).mul(wide), lx = bl.y.mul(c).sub(bl.z.mul(s)), lz = bl.y.mul(s).add(bl.z.mul(c)), up = p.y.mul(tall).toVar(), t = bl.x;
      // The wind leans the whole tuft over; the tips tremble a little by themselves.
      const sway = (clock: N) => { const g = gustAt(at, clock), flutter = sin(clock.mul(5.2).add(bl.w.mul(40)).add(at.x.mul(1.7))).mul(0.16).mul(g), k = t.mul(t).mul(tall).mul(g.mul(0.52).add(flutter)).toVar(); return vec3(x.add(me.x).add(k.mul(WIND.x)), w.y.sub(origin.y).add(up).sub(k.mul(k).mul(0.6)).sub(0.01).add(x.mul(gr.z)).add(z.mul(gr.w)), z.add(me.y).add(k.mul(WIND.z))); };
      const gold = own.mul(0.55).add(bl.w.mul(0.45)).toVar(), straw = mix(mead.xyz.mul(1.1), vec3(0.5, 0.395, 0.19), gold.mul(l.gold).mul(kind.x.mul(0.8).oneMinus().max(0.12))), color = mix(straw.mul(0.95), mix(straw.mul(1.5), straw.mul(vec3(1.5, 1.3, 0.95)), gold), t).mul(own2.mul(0.34).add(0.8)).mul(bl.w.mul(0.3).add(0.84));
      tone.assign(vec4(color, 1)); const slope = vec3(gr.z.negate(), 1, gr.w.negate()).normalize(); lit.assign(vec4(slope.add(vec3(lx, 0, lz).mul(mix(float(0.15), float(0.5), t))).normalize(), mix(float(0.42), float(1), t.mul(0.95).add(ramp(40, 110, off).mul(0.35)).min(1))));
      positionPrevious.assign(sway(wind.before)); return sway(wind.now);
    });
    const m = new LeafMaterial({ normal: cameraViewMatrix.mul(vec4(lit.xyz, 0)).xyz.normalize(), shade: lit.w, through: float(0.62), shine: max(tone.w.mul(0.012), 0) }) as N; m.positionNode = place(); m.colorNode = vec4(tone.xyz, 1);
    const half = Math.ceil(fade[1] / l.tile), meshes: THREE.Mesh[] = []; for (let i = 0; i < (2 * half + 1) ** 2; i++) { const mesh = new THREE.Mesh(l.near, m); mesh.receiveShadow = true; mesh.position.set(1e6, 0, 0); meshes.push(mesh); group.add(mesh); }
    grid.push({ meshes, l: { ...l, fade }, half, near: fewer(l.near, n), far: fewer(l.far ?? l.near, n) }); groups.push(group); object.add(group);
  });
  const place = (eye: THREE.Vector3) => {
    for (const { meshes, l, half, near, far } of grid) {
      const T = l.tile, w = 2 * half + 1, cx = Math.floor(eye.x / T), cz = Math.floor(eye.z / T);
      for (let j = -half; j <= half; j++) for (let i = -half; i <= half; i++) {
        const gx = cx + i, gz = cz + j, mesh = meshes[(((gz % w) + w) % w) * w + (((gx % w) + w) % w)], x = gx * T, z = gz * T, dx = Math.max(Math.abs(eye.x - x - T / 2) - T / 2, 0), dz = Math.max(Math.abs(eye.z - z - T / 2) - T / 2, 0), d = Math.hypot(dx, dz);
        if (mesh.position.x !== x || mesh.position.z !== z) { mesh.position.set(x, land.y(x + T / 2, z + T / 2), z); mesh.updateMatrixWorld(true); }
        mesh.visible = d < l.fade[1] && !(l.from && Math.hypot(Math.abs(eye.x - x - T / 2) + T / 2, Math.abs(eye.z - z - T / 2) + T / 2) < l.from * 0.8) && mesh.position.y > -4; if (mesh.visible) mesh.geometry = (l.swap && d < l.swap ? near : far)[Math.min(STEPS - 1, Math.floor((STEPS * Math.max(0, d - l.fade[0])) / (l.fade[1] - l.fade[0])))];
      }
    }
  };
  return { object, layers: groups, place, update: (f) => place(f.eye) };
}
