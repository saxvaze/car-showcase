import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from '../../core/bake';
import { rng } from '../../core/math';
import type { Vent } from './layout';
import type { GroundMaps } from './tar';
import { ThinLight, ThinMaterial } from './trees';
const { Fn, attribute, cameraPosition, cameraWorldMatrix, float, fract, max, mix, mrt, positionGeometry, positionWorld, sin, smoothstep, texture, time, varying, vec2, vec3, vec4 } = TSL as any;

/** Glow and steam must not write themselves into the pictures of normals and movement: they are air. */
function untouched(m: N) { m.mrtNode = mrt({ normal: vec4(0), velocity: vec4(0) }); return m; }
/** How the extra pictures are blended is decided by the pass and not by the material, and it does not blend them unless told to. Solid things have alpha 1 there and do not notice. */
export function airy(mesh: THREE.Mesh) { const over = new (THREE as N).BlendMode(THREE.NormalBlending); mesh.onBeforeRender = (renderer) => { const all = (renderer as N).getMRT?.(); if (all && all.getBlendMode('normal') !== over) all.setBlendMode('normal', over).setBlendMode('velocity', over); }; return mesh; }
/** Four corners that follow the camera, for each entry one. */
function cards(n: number, data: Record<string, { size: number; values: number[] }>, bounds: THREE.Vector3[], pad: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), corner = new Float32Array(n * 12), idx = new Uint32Array(n * 6);
  for (let i = 0; i < n; i++) { corner.set([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], i * 12); idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6); }
  g.setAttribute('position', new THREE.BufferAttribute(corner, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  for (const [name, { size, values }] of Object.entries(data)) { const a = new Float32Array(n * 4 * size); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) for (let c = 0; c < size; c++) a[(i * 4 + k) * size + c] = values[i * size + c]; g.setAttribute(name, new THREE.BufferAttribute(a, size)); }
  g.boundingSphere = new THREE.Sphere().setFromPoints(bounds); g.boundingSphere.radius += pad; return g;
}
const right = cameraWorldMatrix.element(0).xyz, above = cameraWorldMatrix.element(1).xyz;

export interface Halo { x: number; y: number; z: number; size: number; color: THREE.Color; /** Metres down to the ground, for a cone of lit haze under the lamp. 0 for none. */ beam?: number }
/** The haze round every lamp. One draw call for the whole city. */
export function halos(list: Halo[]): THREE.Mesh {
  const all = list.flatMap((h) => (h.beam ? [{ ...h, beam: 0 }, h] : [h])), c = attribute('at', 'vec4'), kind = attribute('kind', 'float'), q = positionGeometry.xy, eye = cameraPosition.sub(c.xyz), far = eye.length(), flat = vec3(eye.z, 0, eye.x.negate()).normalize();
  const g = cards(all.length, { at: { size: 4, values: all.flatMap((h) => [h.x, h.y, h.z, h.beam ? 1 : h.size]) }, kind: { size: 1, values: all.map((h) => h.beam ?? 0) }, glow: { size: 3, values: all.flatMap((h) => [h.color.r, h.color.g, h.color.b]) } }, all.map((h) => new THREE.Vector3(h.x, h.y, h.z)), 8);
  const m = untouched(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })), beam = kind.greaterThan(0.5);
  // A round glow a little in front of the lamp, or an upright sheet under it that turns with the camera.
  const round = c.xyz.add(right.mul(q.x).add(above.mul(q.y)).mul(c.w)).add(eye.normalize().mul(0.35)), sheet = c.xyz.add(flat.mul(q.x.mul(kind.mul(0.62)))).add(vec3(0, q.y.sub(1).mul(kind.mul(0.5)), 0));
  m.positionNode = beam.select(sheet, round); const uvq = varying(q), k = varying(kind), near = varying(far);
  m.colorNode = vec4(varying(attribute('glow', 'vec3')), 1); m.fog = false;
  m.opacityNode = Fn(() => {
    const r = uvq.length(), soft = r.oneMinus().max(0), ring = soft.pow(4.2).mul(0.3).add(soft.pow(14).mul(0.8)), down = uvq.y.oneMinus().mul(0.5), wide = uvq.x.abs().div(down.mul(0.92).add(0.045)), cone = smoothstep(1, 0.0, wide).pow(1.4).mul(float(0.055).div(down.add(0.16))).mul(smoothstep(1, 0.72, down)).mul(smoothstep(4, 14, near));
    return k.greaterThan(0.5).select(cone, ring.mul(smoothstep(0.5, 3, near)));
  })();
  const mesh = new THREE.Mesh(g, m); mesh.name = 'halos'; mesh.renderOrder = 6; return airy(mesh);
}

/** Steam from the lids and the striped chimneys: rows of puffs that rise, tear and lean with the wind, lit by whatever lamp is near. */
export function steam(vents: Vent[], maps: GroundMaps): THREE.Mesh {
  const r = rng(17), n = 15, list = vents.flatMap((v) => Array.from({ length: n }, (_, i) => ({ v, phase: (i + r.range(-0.2, 0.2)) / n, seed: r() })));
  const g = cards(list.length, { at: { size: 4, values: list.flatMap(({ v, phase }) => [v.x, v.y, v.z, phase]) }, puff: { size: 2, values: list.flatMap(({ v, seed }) => [v.strength, seed]) } }, vents.map((v) => new THREE.Vector3(v.x, v.y + 2, v.z)), 6);
  const at = attribute('at', 'vec4'), puff = attribute('puff', 'vec2'), q = positionGeometry.xy, age = fract(time.mul(0.105).add(at.w)), big = puff.x, turn = puff.y.mul(43).add(age.mul(1.6)), t = time;
  const gust = sin(t.mul(0.31).add(at.x)).mul(0.35).add(1), lean = age.pow(1.55).mul(2.5).mul(gust), centre = at.xyz.add(vec3(lean.add(sin(age.mul(9).add(puff.y.mul(20))).mul(0.16).mul(age.add(0.2))), age.pow(0.72).mul(2.7).mul(big.mul(0.5).add(0.6)).add(0.05), lean.mul(0.34).add(sin(age.mul(7).add(puff.y.mul(31))).mul(0.18).mul(age.add(0.2))))), size = mix(float(0.22), float(1.45), age.pow(0.8)).mul(big.mul(0.4).add(0.65));
  const spun = vec2(q.x.mul(turn.cos()).sub(q.y.mul(turn.sin())), q.x.mul(turn.sin()).add(q.y.mul(turn.cos()))), m = untouched(new ThinMaterial(() => new ThinLight(null, 1.5))) as N; m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide;
  m.positionNode = centre.add(right.mul(spun.x).add(above.mul(spun.y)).mul(size)); const uvq = varying(q), a = varying(age), s = varying(puff), base = varying(at.y);
  const inside = uvq.length().oneMinus().max(0), noise = texture(maps.wear, uvq.mul(0.085).add(vec2(s.y.mul(7.3), a.mul(-0.06).add(s.y)))), body = noise.x.mul(0.72).add(noise.w.mul(0.38)), dens = smoothstep(float(0.26).add(a.mul(0.18)), float(0.86), body.mul(0.72).add(inside.mul(0.62))).mul(smoothstep(0, 0.42, inside));
  m.colorNode = vec4(vec3(0.92), 1); m.opacityNode = dens.mul(smoothstep(0, 0.07, a)).mul(a.oneMinus().pow(1.35)).mul(s.x.mul(0.34).add(0.12)).mul(smoothstep(0.0, 0.32, max(positionWorld.y.sub(base), 0))).mul(smoothstep(0.6, 2.6, cameraPosition.sub(positionWorld).length()));
  const mesh = new THREE.Mesh(g, m); mesh.name = 'steam'; mesh.renderOrder = 5; mesh.receiveShadow = false; return airy(mesh);
}
