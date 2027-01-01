import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { ramp, bakeNormal, bakeTexture, pcells, pfbm, type N } from '../core/bake';
import { rng } from '../core/math';
import { LAYER, type Kit, type Part } from '../core/types';
import { at, HALF, lean, LENGTH, RIM, STONES } from './course';
import type { Ground } from './terrain';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, abs, attribute, cameraPosition, cameraViewMatrix, float, fract, max, mix, positionWorld, property, step, texture, uv, varying, vec2, vec3, vec4 } = TSL as any;

/** Metres of road one sheet of cracks covers before it comes round again, and its width. */
const SHEET = 64, ACROSS = 8;
/** Edge line and centre dashes, metres: half the width of a line, paint and gap of a dash. */
const PAINT = 0.06, DASH = 3, GAP_ = 7;

/** Cracks as they grow in an old, well kept road, drawn once: red is a crack filled with tar, green an open hairline, blue a mended patch. */
function crackSheet(): THREE.CanvasTexture {
  const W = 4096, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!, r = rng(6021), mx = W / SHEET, my = H / ACROSS; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter'; g.lineCap = g.lineJoin = 'round';
  const stroke = (pts: [number, number][], width: number, color: string) => { for (const o of [-SHEET, 0, SHEET]) { g.strokeStyle = color; g.beginPath(); pts.forEach(([s, d], i) => (i ? g.lineTo((s + o) * mx, d * my) : g.moveTo((s + o) * mx, d * my))); g.lineWidth = width * my; g.stroke(); } };
  const walk = (s: number, d: number, way: number, length: number, wild: number) => { const pts: [number, number][] = [[s, d]]; let a = way; for (let l = 0; l < length; l += 0.14) { a += r.range(-wild, wild); a += (way - a) * 0.16; s += Math.cos(a) * 0.14; d += Math.sin(a) * 0.14; pts.push([s, d]); } return pts; };
  for (let i = 0; i < 4; i++) { const g1 = r.range(2, 3), d = i % 2 ? r.range(4.8, 6.9) : r.range(1.1, 3.2); stroke(walk(i * 15 + r.range(0, 5), d, r.range(-0.02, 0.02), r.range(7, 15), 0.42), 0.026, `rgba(${(85 * g1) | 0},0,0,1)`); } // along the wheel tracks
  for (let i = 0; i < 6; i++) { const s = (i + r.range(0.15, 0.85)) * (SHEET / 6), whole = r() < 0.55; stroke(walk(s, whole ? 0.1 : r() < 0.5 ? 0.1 : 4, Math.PI / 2 + r.range(-0.12, 0.12), whole ? 7.9 : 3.9, 0.55), r.range(0.02, 0.036), 'rgba(235,0,0,1)'); } // across
  for (let i = 0; i < 44; i++) { const s = r() * SHEET, d = r.range(0.4, 7.6), a = r() * 6.28; stroke(walk(s, d, a, r.range(0.4, 2.2), 0.8), 0.006, 'rgba(0,200,0,1)'); if (r() < 0.5) stroke(walk(s, d, a + r.range(0.9, 1.8), r.range(0.3, 1.1), 0.8), 0.005, 'rgba(0,160,0,1)'); }
  for (let i = 0; i < 2; i++) { const s = 12 + i * 31, d = i ? 1.0 : 4.5; g.fillStyle = 'rgba(0,0,150,1)'; g.fillRect(s * mx, d * my, r.range(1.6, 3.4) * mx, r.range(1.1, 2.1) * my); }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 16; return t;
}

/** The road: old, well kept asphalt with its paint, and half a metre of pale chippings on both sides. Dry, so it mirrors nothing. */
export function createRoad({ renderer }: Kit, ground: Ground): Part {
  const object = new THREE.Group(); object.name = 'road';
  // Chippings bound in tar, one sheet for 1.28 m: red the height of a stone, green its own brightness, blue how sunk it is in the tar.
  const grit = (p: N) => { const a = pcells(p, float(96)), b = pcells(p.add(0.37), float(170)); return max(a.x.mul(1.7).oneMinus().max(0).pow(0.55), b.x.mul(1.8).oneMinus().max(0).pow(0.55).mul(0.7)); };
  const own = (p: N, n: number) => fract(p.mul(n).floor().mod(n).dot(vec2(12.9898, 78.233)).sin().mul(43758.5453)), skin = bakeTexture(renderer, 1024, vec4(grit(uv()), mix(own(uv(), 96), own(uv().add(0.37), 170), 0.5), pfbm(uv(), 7, 5).add(0.5), 1)), bump = bakeNormal(renderer, 1024, grit, 0.0085), cracks = crackSheet(), { patch, gravel, gravelBump } = ground.sheets;

  const out = { rough: property('float', 'rRough'), normal: property('vec3', 'rNormal') };
  const look = (ragged: boolean) => Fn(() => {
    const sd = varying(attribute('road', 'vec2')), s = sd.x.toVar(), d = sd.y.toVar(), e = abs(d).toVar(), p = positionWorld, eye = p.sub(cameraPosition).length().toVar(), n = varying(attribute('normal', 'vec3')).normalize().toVar(), near = ramp(60, 8, eye).toVar(), hand = ramp(16, 3, eye).toVar();
    const big = texture(patch, vec2(s, d).div(vec2(97, 61))).toVar(), mid = texture(patch, vec2(s, d).div(13.7)).toVar(), fine = texture(patch, vec2(s, d).div(3.1)).toVar(), a = texture(skin, vec2(s, d).div(1.28)).toVar(), b = texture(skin, vec2(d, s).div(0.83)).toVar();
    // Asphalt: grey stones in darker tar. Wheels have polished two tracks in each lane, oil has darkened the middle between them.
    const stone = a.x.mul(a.y.mul(0.75).add(0.4)).mul(0.6).add(b.x.mul(b.y).mul(0.4)), lane = abs(e.sub(HALF / 2)), track = ramp(0.42, 0.06, abs(lane.sub(0.76)).sub(mid.y.sub(0.5).mul(0.24))).toVar(), oil = ramp(0.5, 0.0, lane).mul(ramp(0.35, 0.7, big.y));
    // Single pale stones stand out of the tar as far as one can tell them apart.
    const pick = texture(skin, vec2(s, d).div(3.7).add(0.21)).toVar(), speck = ramp(0.55, 0.85, pick.y).mul(pick.x).mul(0.075).mul(ramp(70, 14, eye));
    const tone = mix(float(0.07), float(0.03).add(stone.mul(0.155)).add(speck), near.mul(0.75).add(0.25)).mul(big.x.mul(0.3).add(0.85)).mul(mid.y.mul(0.2).add(0.9)).mul(fine.z.mul(0.24).add(0.88)).toVar(); tone.mulAssign(track.mul(0.13).add(1)); tone.mulAssign(oil.mul(0.17).oneMinus());
    const color = vec3(tone).mul(mix(vec3(1.0, 0.985, 0.955), vec3(0.955, 0.985, 1.03), mid.x)).toVar(), rough = float(0.96).sub(track.mul(0.04)).toVar(), flat = float(1).toVar();
    // Cracks. Every second sheet is turned round and some stretches have hardly any, so that one does not meet the same crack again.
    const sheet = s.div(SHEET), turned = sheet.floor().mod(2), crack = texture(cracks, vec2(mix(sheet, sheet.negate(), turned), mix(d.add(ACROSS / 2).div(ACROSS), float(ACROSS / 2).sub(d).div(ACROSS), turned))).toVar(), some = ramp(0.3, 0.55, big.z.add(mid.z.sub(0.5).mul(0.2)));
    const tar = ramp(0.3, 0.7, crack.x).mul(0.92).toVar(), hair = crack.y.mul(some).mul(ramp(34, 6, eye)).toVar(), mend = ramp(0.2, 0.45, crack.z).mul(some).toVar();
    color.mulAssign(mend.mul(0.24).oneMinus()); color.assign(mix(color, vec3(0.021, 0.021, 0.023), tar)); rough.assign(mix(rough, float(0.9), tar)); flat.mulAssign(tar.mul(0.85).oneMinus()); color.mulAssign(hair.mul(0.72).oneMinus());
    // Paint: rolled on the stones, so it is thin where they stand out and gone where tyres cut the bend.
    const worn = ramp(0.32, 0.5, fine.y.mul(0.5).add(mid.z.mul(0.35)).add(a.x.mul(0.2).mul(near)).add(big.y.mul(0.14))).mul(tar.mul(0.55).oneMinus()).toVar(), soft = eye.mul(0.0007).add(0.006).toVar();
    const edge = ramp(soft.add(PAINT), float(PAINT).sub(soft), abs(e.sub(HALF))), along = s.mod(DASH + GAP_), dash = ramp(soft.add(PAINT), float(PAINT).sub(soft), e).mul(ramp(0, 0.05, along)).mul(ramp(DASH, DASH - 0.05, along)), paint = max(edge, dash).mul(worn.mul(0.9).add(0.06)).toVar();
    color.assign(mix(color, vec3(0.71, 0.7, 0.665).mul(a.x.mul(0.22).mul(near).add(0.86)).mul(big.z.mul(0.2).add(0.86)), paint)); rough.assign(mix(rough, float(0.86), paint)); flat.mulAssign(paint.mul(0.45).oneMinus());
    // The asphalt breaks off unevenly; beyond it lie the white chippings, and single ones have been thrown onto the road.
    const q = vec2(s, d), g1 = texture(gravel, q.div(0.92)).toVar(), g2 = texture(gravel, q.yx.div(1.47)).toVar(), rim = float(HALF + RIM).add(mid.x.sub(0.5).mul(0.17)).add(fine.x.sub(0.5).mul(0.12)).toVar(), on = ramp(rim.sub(0.015), rim.add(0.02), e).max(step(0.92, g1.y).mul(step(0.45, g1.x)).mul(ramp(rim.sub(0.34), rim, e)).mul(hand)).toVar();
    const pale = mix(vec3(0.36, 0.345, 0.315), vec3(0.68, 0.665, 0.63), g1.y.mul(0.7).add(g2.y.mul(0.3))).mul(g1.x.mul(0.62).add(0.46)).mul(fine.y.mul(0.36).add(0.8)), dust = ramp(rim.sub(0.42), rim, e).mul(0.3).mul(fine.z); color.assign(mix(color, vec3(0.3, 0.285, 0.255), dust)); color.assign(mix(color, pale, on)); rough.assign(mix(rough, float(0.93), on));
    const t1 = texture(bump, q.div(1.28)).xy.sub(0.5).mul(2).mul(hand).mul(flat).mul(0.55), t2 = texture(gravelBump, q.div(0.92)).xy.sub(0.5).mul(2).mul(near), t = mix(t1, t2, on).toVar(), ahead = varying(attribute('ahead', 'vec3')), right = ahead.cross(n); out.rough.assign(rough); out.normal.assign(n.add(ahead.mul(t.x)).add(right.mul(t.y)).normalize());
    // The last stones lie singly in the grass.
    if (ragged) return vec4(color, ramp(0.0, 0.09, float(HALF + RIM + STONES).sub(e).add(fine.x.sub(0.55).mul(0.2)).add(g1.x.sub(0.62).mul(0.34)).add(g1.y.sub(0.5).mul(0.12)))); return vec4(color, 1);
  })();
  const make = (ragged: boolean) => { const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 }) as N; m.colorNode = look(ragged); m.roughnessNode = out.rough; m.normalNode = cameraViewMatrix.mul(vec4(out.normal, 0)).xyz.normalize(); m.envNode = vec3(0); if (ragged) m.alphaTest = 0.5; m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -4; return m as THREE.Material; }, solid = make(false), loose = make(true);

  // A ribbon every two metres, cut into pieces that can be left out behind the camera.
  const PIECE = 160, spot = at(0), strip = (from: number, to: number, ds: number[], m: THREE.Material) => {
    const rows = Math.ceil((to - from) / 2) + 1, w = ds.length, P = new Float32Array(rows * w * 3), Q = new Float32Array(rows * w * 3), A = new Float32Array(rows * w * 3), R = new Float32Array(rows * w * 2), I: number[] = [], up = new THREE.Vector3(), ahead = new THREE.Vector3(), right = new THREE.Vector3();
    for (let j = 0, k = 0; j < rows; j++) { const s = from + ((to - from) * j) / (rows - 1); at(s, spot); const l = lean(spot.k); ahead.set(-Math.sin(spot.yaw), spot.rise, -Math.cos(spot.yaw)).normalize(); right.set(Math.cos(spot.yaw), l, -Math.sin(spot.yaw)).normalize(); up.crossVectors(right, ahead).normalize();
      for (let i = 0; i < w; i++, k++) { const d = ds[i]; P.set([spot.x + Math.cos(spot.yaw) * d, spot.y + d * l - 0.045 * Math.max(0, Math.abs(d) - HALF - RIM), spot.z - Math.sin(spot.yaw) * d], k * 3); Q.set([up.x, up.y, up.z], k * 3); A.set([ahead.x, ahead.y, ahead.z], k * 3); R.set([s, d], k * 2); if (i && j) I.push(k - w - 1, k - w, k - 1, k - 1, k - w, k); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); g.setAttribute('ahead', new THREE.BufferAttribute(A, 3)); g.setAttribute('road', new THREE.BufferAttribute(R, 2)); g.setIndex(I); g.computeBoundingSphere(); const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; object.add(mesh); return mesh;
  };
  const inner = HALF + RIM + 0.12, outer = HALF + RIM + STONES + 0.16, pieces = Math.round(LENGTH / PIECE); for (let i = 0; i < pieces; i++) { const a = (i * LENGTH) / pieces, b = ((i + 1) * LENGTH) / pieces; strip(a, b, [-inner, -1.9, 0, 1.9, inner], solid).layers.enable(LAYER.PROBE); strip(a, b, [-outer, -inner], loose); strip(a, b, [inner, outer], loose); }
  return { object };
}
