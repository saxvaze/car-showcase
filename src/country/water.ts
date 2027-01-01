import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { ramp, bakeNormal, pfbm, type N } from '../core/bake';
import type { DaySky } from '../core/daysky';
import { smooth } from '../core/math';
import { LAYER, type Kit, type Part } from '../core/types';
import { LAKE } from './course';
import { CELL, CELLS, type Land, NORTH, WEST } from './heights';
import { RIVER, WIDE } from './sites';
import type { Maps } from './terrain';
import { wind } from './wind';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Break, Fn, If, Loop, attribute, cameraPosition, cameraViewMatrix, exp, float, int, ivec2, mix, positionWorld, property, reflect, texture, textureLoad, varying, vec2, vec3, vec4 } = TSL as any;

/**
 * The glacier lake and the river. Stone dust makes the lake turquoise and milky. What it mirrors is worked out
 * without drawing the scene again: a ray runs over the map of heights until it meets a mountain or leaves for the sky.
 */
export function createWater({ renderer }: Kit, land: Land, maps: Maps, sky: DaySky): Part {
  const object = new THREE.Group(); object.name = 'water'; const waves = bakeNormal(renderer, 512, (p: N) => pfbm(p, 5, 6).add(0.5), 0.05), high = new THREE.DataTexture(land.wide as never, CELLS, CELLS, THREE.RedFormat, THREE.FloatType); high.needsUpdate = true;
  const ground = (p: N) => textureLoad(high, ivec2(p.sub(vec2(WEST, NORTH)).div(CELL)).clamp(ivec2(0), ivec2(CELLS - 1))).x, near = land.read, oN = property('vec3', 'wN'), oR = property('float', 'wR'), oM = property('vec3', 'wM');
  const make = (river: boolean) => {
    const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 }) as N;
    m.colorNode = Fn(() => {
      const p = positionWorld.toVar(), view = p.sub(cameraPosition).toVar(), dist = view.length().toVar(), v = view.div(dist), t = wind.now, flow = river ? varying(attribute('flow', 'vec2')) : vec2(0.82, -0.57), q = (river ? varying(attribute('along', 'vec2')) : p.xz).toVar(), run = river ? vec2(0, t.mul(-1.15)) : flow.mul(t.mul(0.55));
      const w = (k: number, s: number) => texture(waves, q.add(run.mul(s)).div(k)).xy.sub(0.5).mul(2), calm = ramp(900, 40, dist).mul(0.8).add(0.2), bump = w(2.3, 1).mul(0.5).add(w(7.1, 1.4).mul(0.7)).add(w(31, 2.2).mul(river ? 0 : 0.8)).mul(river ? 0.16 : 0.105).mul(calm).toVar(), n = vec3(bump.x, 1, bump.y).normalize().toVar(), r = reflect(v, n).toVar(); r.y.assign(r.y.abs().max(0.015));
      const depth = p.y.sub(near(p.xz).x).max(0).toVar(), far = ramp(-3, -12, ground(p.xz)).toVar(), fresnel = float(0.02).add(v.y.negate().max(0).oneMinus().pow(5).mul(0.98)).min(river ? 0.4 : 0.22).toVar();
      // What the water throws back.
      const seen = sky.full(vec3(r.x, r.y.add(river ? 0.12 : 0.22), r.z).normalize()).toVar(); if (!river) { const s = float(26).toVar(), hit = float(0).toVar(); Loop({ start: int(0), end: int(20), type: 'int', condition: '<' } as N, () => { const a = p.add(r.mul(s)).toVar(); If(ground(a.xz).greaterThan(a.y), () => { hit.assign(s); Break(); }); s.mulAssign(1.24); }); If(hit.greaterThan(0), () => { const at = p.add(r.mul(hit)).toVar(), lit = texture(maps.light, at.xz.sub(vec2(WEST, NORTH)).div(CELL * CELLS)).level(2).toVar(), tone = mix(vec3(0.2, 0.19, 0.13), vec3(0.3, 0.31, 0.33), ramp(40, 320, at.y)).mul(lit.z.mul(0.95).add(0.42)); seen.assign(mix(tone, vec3(0.36, 0.5, 0.72), exp(hit.mul(-0.00022)).oneMinus())); }); }
      // What comes out of it: the bed where it is shallow, clouds of stone dust where it is deep.
      const deep = river ? vec3(0.022, 0.05, 0.043) : mix(vec3(0.035, 0.15, 0.135), vec3(0.018, 0.1, 0.103), far), bed = river ? vec3(0.11, 0.1, 0.075) : vec3(0.15, 0.2, 0.165), body = mix(bed, deep, exp(depth.mul(river ? -1.5 : -0.8)).oneMinus());
      // White water on stones and along the shore.
      const foam = river ? ramp(0.72, 0.92, texture(waves, q.add(run.mul(1.1)).div(vec2(2.6, 9))).x.add(texture(waves, q.add(run.mul(0.7)).div(1.1)).y.mul(0.5)).sub(0.34).add(ramp(0.3, 0.02, depth).mul(0.16))).mul(0.5) : ramp(0.16, 0.0, depth.add(bump.x.mul(0.5))).mul(0.35);
      oN.assign(n); oR.assign(mix(float(0.13), float(0.8), foam)); oM.assign(seen.mul(fresnel).mul(foam.oneMinus())); return vec4(mix(body, vec3(0.75, 0.78, 0.78), foam).mul(fresnel.mul(0.8).oneMinus()), ramp(0.0, 0.12, depth));
    })(); m.emissiveNode = oM; m.roughnessNode = oR; m.normalNode = cameraViewMatrix.mul(vec4(oN, 0)).xyz.normalize(); m.envNode = vec3(0); m.alphaTest = 0.3; return m as THREE.Material;
  };
  { const g = new THREE.PlaneGeometry(1680, 700, 24, 10).rotateX(-Math.PI / 2).translate(LAKE.x, LAKE.level, LAKE.z), mesh = new THREE.Mesh(g, make(false)); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.layers.enable(LAYER.PROBE); mesh.name = 'lake'; object.add(mesh); }
  const P: number[] = [], A: number[] = [], F: number[] = [], Q: number[] = [], I: number[] = []; const d = new THREE.Vector3(), w = WIDE + 1.4; let along = 0;
  RIVER.forEach((p, i) => { d.copy(RIVER[Math.min(i + 1, RIVER.length - 1)]).sub(RIVER[Math.max(i - 1, 0)]).setY(0).normalize(); if (i) along += p.distanceTo(RIVER[i - 1]); [-w, 0, w].forEach((o, k) => { P.push(p.x - d.z * o, p.y - 0.02 * smooth(0, 1, k), p.z + d.x * o); Q.push(0, 1, 0); A.push(o, along); F.push(d.x, d.z); }); if (i) { const k = i * 3; for (let c = 0; c < 2; c++) I.push(k + c, k + c - 3, k + c + 1, k + c + 1, k + c - 3, k + c - 2); } });
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Q, 3)); g.setAttribute('along', new THREE.Float32BufferAttribute(A, 2)); g.setAttribute('flow', new THREE.Float32BufferAttribute(F, 2)); g.setIndex(I); const m = make(true); m.side = THREE.DoubleSide; const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.name = 'river'; object.add(mesh); }
  return { object };
}
