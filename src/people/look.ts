import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { hash1, pcells, pfbm, pnoise, type N } from '../core/bake';
import { BONES } from './bones';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, abs, attribute, cameraPosition, cameraViewMatrix, clamp, cos, dFdx, dFdy, dot, faceDirection, float, floor, fract, If, int, interleavedGradientNoise, ivec2, max, mix, normalLocal, normalView, positionGeometry, positionLocal, positionPrevious, positionView, positionViewDirection, property, screenCoordinate, sin, smoothstep, texture, uv, varying, vec2, vec3, vec4, diffuseContribution } = TSL as any;

/** What a piece of a person is made of. */
export const SLOT = { skin: 0, eye: 1, hair: 2, coat: 3, lining: 4, legs: 5, shoe: 6, sole: 7, scarf: 8, hat: 9, bag: 10, metal: 11, phone: 12, screen: 13, shirt: 14, trim: 15, lash: 16, glass: 17, skirt: 18, scalp: 19, beard: 20, lace: 21 } as const;
export type Slot = keyof typeof SLOT;
export const SLOTS = 22;
/** Fabrics: the layers of one picture array. */
export const WEAVE = { plain: 0, wool: 1, knit: 2, denim: 3, satin: 4, leather: 5, rib: 6, hair: 7, crumple: 8, puffer: 9, skin: 10, soft: 11 } as const;
export type Weave = keyof typeof WEAVE;

/** One material of one person: colour, how rough, which weave and how fine (tiles per metre), how strongly it and the creases show, and the soft shine of fibres. */
export interface Stuff { color: string; rough: number; weave?: Weave; fine?: number; depth?: number; crease?: number; creaseSize?: number; creases?: Weave; sheen?: number; metal?: number }

// ---- fabrics ----

/** Everybody's cloth comes from the same bolts. */
const bolts = new WeakMap<THREE.WebGPURenderer, THREE.Texture>();
const weaves = (renderer: THREE.WebGPURenderer) => { let t = bolts.get(renderer); if (!t) bolts.set(renderer, (t = weave(renderer))); return t; };
function weave(renderer: THREE.WebGPURenderer): THREE.Texture {
  const TAU = Math.PI * 2, size = 512, count = 12, rt = new THREE.RenderTarget(size, size, { depth: count, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  rt.texture.wrapS = rt.texture.wrapT = THREE.RepeatWrapping; rt.texture.anisotropy = 8;
  const ridge = (n: N, k = 1) => abs(n).mul(k).oneMinus();
  // Each returns height, tone (colour is multiplied by it) and roughness shift or opacity.
  const at = {
    plain: (p: N) => vec3(pfbm(p, 24, 3).mul(0.3).add(0.5), 1, 0.5),
    wool: (p: N) => { const tw = sin(p.x.add(p.y).mul(TAU * 26)).mul(0.5).add(0.5), fuzz = pfbm(p, 40, 3), big = pfbm(p, 6, 3); return vec3(tw.mul(0.28).add(fuzz.mul(0.55)).add(0.42), float(0.94).add(fuzz.mul(0.32)).add(big.mul(0.16)), float(0.5).add(fuzz.mul(0.3))); },
    knit: (p: N) => { const c = p.x.mul(12), r = p.y.mul(17), f = fract(c).sub(0.5), side = f.sign(), y = fract(r.add(abs(f).mul(1.1))).sub(0.5), lane = abs(abs(f).sub(0.25)).mul(4), leaf = clamp(float(1).sub(lane.mul(lane)), 0, 1).mul(clamp(float(1).sub(y.mul(y).mul(3.2)), 0, 1)), fuzz = pfbm(p, 48, 2); void side; return vec3(leaf.sqrt().mul(0.85).add(fuzz.mul(0.1)), leaf.sqrt().mul(0.5).add(0.56).add(fuzz.mul(0.2)), 0.55); },
    denim: (p: N) => { const w = p.x.mul(64), h = p.y.mul(64), tw = fract(w.add(h)).sub(0.5).abs().mul(2), slub = pnoise(vec2(p.x.mul(6), p.y.mul(90)), vec2(6, 90)), n = pfbm(p, 5, 3); return vec3(tw.mul(0.6).add(slub.mul(0.2)), float(0.86).add(tw.mul(0.16)).add(slub.mul(0.1)).add(n.mul(0.32)), 0.55); },
    satin: (p: N) => { const t = sin(p.y.mul(TAU * 70)).mul(0.5).add(0.5), n = pfbm(p, 3, 3); return vec3(t.mul(0.2).add(n.mul(0.5)).add(0.4), float(0.97).add(n.mul(0.1)), float(0.5).add(pfbm(p, 9, 3).mul(0.35))); },
    leather: (p: N) => { const c = pcells(p, float(26)), d = pcells(p.add(0.37), float(11)), g = smoothstep(0, 0.22, c.y.sub(c.x)), h = smoothstep(0, 0.1, d.y.sub(d.x)); return vec3(g.mul(0.45).add(h.mul(0.3)).add(0.2), g.mul(0.1).add(0.9), float(0.6).sub(g.mul(0.14)).add(pfbm(p, 7, 3).mul(0.3))); },
    rib: (p: N) => { const f = sin(p.x.mul(TAU * 16)), y = sin(p.y.mul(TAU * 60)).mul(0.08); return vec3(f.mul(0.5).add(0.5).pow(0.6).mul(0.9).add(y), f.mul(0.16).add(0.86), 0.55); },
    /** Four strips of strands side by side; opacity thins out towards the sides and the tip. */
    hair: (p: N) => {
      const strip = floor(p.x.mul(4)), x = fract(p.x.mul(4)), bend = pnoise(vec2(strip.add(0.5), p.y.mul(3)), vec2(4, 3)).mul(0.03), sx = x.add(bend);
      const a = pnoise(vec2(sx.mul(9).add(strip.mul(11)), p.y.mul(1)), vec2(99, 1)), b = pnoise(vec2(sx.mul(26).add(strip.mul(31)), p.y.mul(2)), vec2(299, 2)), c = pnoise(vec2(sx.mul(60).add(strip.mul(71)), p.y.mul(3)), vec2(799, 3));
      const edge = smoothstep(0, 0.2, x.min(x.oneMinus())), tip = smoothstep(1, 0.5, p.y.add(a.mul(0.5)).add(b.mul(0.18))), root = smoothstep(-0.02, 0.05, p.y);
      return vec3(a.mul(0.5).add(b.mul(0.4)).add(c.mul(0.25)).add(0.5), float(0.8).add(a.mul(0.42)).add(b.mul(0.42)).add(c.mul(0.3)), clamp(edge.mul(tip).mul(root).mul(1.5).add(b.mul(0.55)).add(c.mul(0.35)).mul(edge.min(tip).mul(3).min(1)), 0, 1));
    },
    /** Creases of worn cloth: sharp crossing ridges with soft land between. */
    crumple: (p: N) => { const w = vec2(pfbm(p, 3, 2), pfbm(p.add(0.31), 3, 2)).mul(0.09), q = p.add(w), a = ridge(pfbm(q, 3, 2), 2.6).max(0).pow(2.2), b = ridge(pfbm(q.add(0.53), 6, 2), 2.4).max(0).pow(2.4), c = pfbm(p, 4, 3); return vec3(a.mul(0.55).add(b.mul(0.28)).add(c.mul(0.45)), float(1), 0.5); },
    /** Heavy cloth: broad soft bends that run down more than across. */
    soft: (p: N) => { const w = pfbm(p, 3, 2).mul(0.12), q = vec2(p.x.add(w), p.y.add(w.mul(0.6))), a = pnoise(vec2(q.x.mul(7), q.y.mul(3)), vec2(7, 3)), b = pnoise(vec2(q.x.mul(13).add(q.y.mul(5)), q.y.mul(6)), vec2(13, 6)), c = pfbm(p, 4, 2); return vec3(a.mul(0.5).add(b.mul(0.26)).add(c.mul(0.3)).add(0.5), float(1).add(a.mul(0.04)), 0.5); },
    /** Nylon over down: wrinkles run away from the stitching, which is at 0 and 1. */
    puffer: (p: N) => { const d = abs(p.y.sub(0.5)).mul(2), pull = smoothstep(0.25, 1, d), a = pnoise(vec2(p.x.mul(26).add(p.y.sub(0.5).mul(1.4)), p.y), vec2(26, 1)), b = pnoise(vec2(p.x.mul(53).add(9), p.y.mul(2)), vec2(53, 2)), c = pfbm(p, 4, 2); return vec3(a.mul(pull.mul(0.85).add(0.15)).mul(0.75).add(b.mul(pull).mul(0.3)).add(c.mul(0.25)).add(0.5), float(1).sub(smoothstep(0.93, 1, d).mul(0.4)), 0.5); },
    skin: (p: N) => { const c = pcells(p, float(34)), n = pfbm(p, 8, 4); return vec3(smoothstep(0, 0.4, c.x).mul(0.5).add(n.mul(0.3)), float(0.98).add(n.mul(0.16)), float(0.5).add(n.mul(0.5))); },
  } as Record<Weave, (p: N) => N>;
  const deep: Record<Weave, number> = { plain: 0.002, wool: 0.011, knit: 0.034, denim: 0.007, satin: 0.004, leather: 0.012, rib: 0.03, hair: 0.012, crumple: 0.055, puffer: 0.036, skin: 0.006, soft: 0.05 };
  const before = renderer.getRenderTarget(), tone = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
  for (const name of Object.keys(WEAVE) as Weave[]) {
    const e = 1 / size, p = uv(), h = (o: N) => at[name](fract(p.add(o))).x, k = deep[name] / (2 * e), c = at[name](p);
    const n = vec3(h(vec2(e, 0)).sub(h(vec2(-e, 0))).mul(-k), h(vec2(0, e)).sub(h(vec2(0, -e))).mul(-k), 1).normalize();
    const m = new THREE.NodeMaterial(); m.fragmentNode = vec4(n.xy.mul(0.5).add(0.5), clamp(c.y.mul(0.7), 0, 1), c.z); m.depthTest = m.depthWrite = false;
    const quad = new THREE.QuadMesh(m); renderer.setRenderTarget(rt, WEAVE[name]); quad.render(renderer); m.dispose();
  }
  renderer.setRenderTarget(before); renderer.toneMapping = tone;
  return rt.texture;
}

// ---- light on skin and hair ----

/** Marks of this pixel, filled in while its normal is worked out. */
const isSkin: N = property('float', 'pplSkin'), isHair: N = property('float', 'pplHair'), strand: N = property('vec3', 'pplStrand');

class PeopleLight extends (THREE.PhysicalLightingModel as any) {
  direct(data: N, builder: N) {
    const { lightDirection, lightColor, reflectedLight } = data, nl = normalView.dot(lightDirection).toVar(), lit = nl.clamp().toVar();
    // Skin: light creeps past the edge of the shadow and comes out warm.
    const soft = nl.add(0.42).div(1.42).clamp().pow(1.6).sub(lit).max(0), thin = positionViewDirection.dot(lightDirection.negate()).clamp().pow(5).mul(nl.oneMinus().clamp()).mul(0.06);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseContribution).mul(1 / Math.PI).mul(vec3(1, 0.36, 0.2)).mul(soft.mul(0.9).add(thin)).mul(isSkin));
    // Hair: two bands across the strands, a white one and one in its own colour.
    const h = lightDirection.add(positionViewDirection).normalize(), th = (shift: number) => { const d = strand.add(normalView.mul(shift)).normalize().dot(h); return d.mul(d).oneMinus().max(0).sqrt(); };
    const face = nl.add(0.35).div(1.35).clamp();
    reflectedLight.directSpecular.addAssign(lightColor.mul(isHair).mul(face).mul(vec3(th(0.12).pow(60).mul(0.014)).add(diffuseContribution.mul(th(-0.1).pow(14)).mul(0.24))));
    super.direct(data, builder);
  }
}

export interface Dressing {
  material: THREE.MeshPhysicalNodeMaterial;
  /** Rows of bone matrices: this frame in the first half, the last one in the second. */
  bones: Float32Array; boneTex: THREE.DataTexture;
  stuff: Float32Array; stuffTex: THREE.DataTexture;
  rows: number;
}
export const STRIDE = BONES * 12;

/** One material for everybody. Who wears what comes out of small tables, one row for each person. `columns` is how many faces the picture of them holds. */
export function dressing(renderer: THREE.WebGPURenderer, faces: THREE.Texture, rows: number, columns = 4): Dressing {
  const bones = new Float32Array(BONES * 3 * 4 * rows * 2), boneTex = new THREE.DataTexture(bones, BONES * 3, rows * 2, THREE.RGBAFormat, THREE.FloatType); boneTex.needsUpdate = true;
  const stuff = new Float32Array(SLOTS * 3 * 4 * rows), stuffTex = new THREE.DataTexture(stuff, SLOTS * 3, rows, THREE.RGBAFormat, THREE.FloatType); stuffTex.needsUpdate = true;
  const cloth = weaves(renderer), m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide }), boneAt: N = texture(boneTex), stuffAt: N = texture(stuffTex);
  const misc = attribute('misc', 'vec3'), who = int(attribute('who', 'float')), ji = attribute('skinIndex', 'uvec4'), jw = attribute('skinWeight', 'vec4'), slot = int(misc.x.add(0.5));
  const row = (i: number) => stuffAt.load(ivec2(slot.mul(3).add(i), who));
  const A: N = varying(row(0), 'pplA'), Bv: N = varying(row(1), 'pplB'), C: N = varying(row(2), 'pplC'), vSlot: N = varying(misc.x, 'pplSlot'), vAo: N = varying(misc.y, 'pplAo');

  m.positionNode = Fn((builder: N) => {
    const old = builder?.needsPreviousData?.() === true, p = vec4(positionGeometry, 1), n = normalLocal.toVar(), W = [jw.x, jw.y, jw.z, jw.w], J = [ji.x, ji.y, ji.z, ji.w].map((j) => int(j).mul(3));
    const rowsAt = (y: N) => { const r = [vec4(0).toVar(), vec4(0).toVar(), vec4(0).toVar()]; for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) r[k].addAssign(boneAt.load(ivec2(J[i].add(k), y)).mul(W[i])); return r; };
    // Things this person does not wear shrink to nothing. The table keeps them as bits beside the skin's colour.
    const wears = int(stuffAt.load(ivec2(int(2), who)).w), group = int(misc.z.add(0.5)), on = group.equal(0).or(wears.shiftRight(group).bitAnd(int(1)).equal(1)).select(float(1), float(0)).toVar();
    const a = rowsAt(who), out = vec3(dot(a[0], p), dot(a[1], p), dot(a[2], p)).mul(on).toVar();
    normalLocal.assign(vec3(dot(a[0].xyz, n), dot(a[1].xyz, n), dot(a[2].xyz, n)).normalize());
    if (old) { const b = rowsAt(who.add(rows)); positionPrevious.assign(vec3(dot(b[0], p), dot(b[1], p), dot(b[2], p)).mul(on)); }
    return out;
  })();

  const is = (s: Slot) => abs(vSlot.sub(SLOT[s])).lessThan(0.5), pick = (s: Slot, ...more: Slot[]) => more.reduce((q: N, x) => q.or(is(x)), is(s)).select(float(1), float(0));
  const at = uv(), weave = texture(cloth, at.mul(Bv.y)).depth(int(Bv.x.add(0.5))), crease = texture(cloth, at.mul(C.y)).depth(int(C.z.add(0.5)));
  // The painted face: 22 x 28 cm of it lie in one of four columns.
  const kind = stuffAt.load(ivec2(int(5), int(varying(float(who), 'pplWho').add(0.5)))).w, onFace = at.x.abs().lessThan(0.11), faceAt = vec2(at.x.div(0.22).add(0.5).clamp(0.004, 0.996).add(kind).div(columns), at.y.div(0.28).add(0.5).clamp(0.004, 0.996)), face = texture(faces, faceAt);

  m.normalNode = Fn(() => {
    const skin = pick('skin'), hair = pick('hair', 'scalp', 'beard', 'lash'); isSkin.assign(skin); isHair.assign(hair.mul(pick('lash').oneMinus()));
    const N0 = TSL.normalViewGeometry as any, n = N0.normalize().mul(faceDirection).toVar(), dx = dFdx(positionView), dy = dFdy(positionView), ux = dFdx(at), uy = dFdy(at);
    // Which way the texture runs over the surface, from how it changes between pixels.
    const p1 = dy.cross(n), p0 = n.cross(dx), T = p1.mul(ux.x).add(p0.mul(uy.x)).toVar(), Q = p1.mul(ux.y).add(p0.mul(uy.y)).toVar(), k = max(max(dot(T, T), dot(Q, Q)), 1e-12).inverseSqrt();
    strand.assign(Q.mul(max(dot(Q, Q), 1e-12).inverseSqrt()));
    const w = weave.xy.mul(2).sub(1).mul(Bv.z), c = crease.xy.mul(2).sub(1).mul(Bv.w), t = w.add(c).toVar();
    return n.add(T.mul(k).mul(t.x)).add(Q.mul(k).mul(t.y)).normalize();
  })();

  const glow = Fn(() => A.rgb.mul(pick('screen')).mul(A.w))();
  m.colorNode = Fn(() => {
    const c = A.rgb.toVar(), hair = pick('hair', 'beard', 'lash');
    If(hair.greaterThan(0.5), () => { weave.a.lessThan(interleavedGradientNoise(screenCoordinate.xy).mul(0.3).add(0.37)).discard(); });
    // The edge of the hair on the skin: single strands, not a line.
    If(pick('scalp').greaterThan(0.5), () => { at.y.sub(0.1).mul(9).add(weave.x.add(weave.y).sub(1).mul(3.4)).lessThan(interleavedGradientNoise(screenCoordinate.xy).mul(0.16).add(0.3)).discard(); });
    c.mulAssign(mix(float(1), weave.z.div(0.7), pick('skin', 'eye', 'screen', 'glass').oneMinus()));
    const paint = face.rgb.mul(2); c.assign(mix(c, c.mul(paint), pick('skin').mul(onFace.select(float(1), float(0)))));
    // The eye: white with a little blood in the corners, a dark ring, the iris lighter at the bottom, the pupil.
    const e = at, r = e.length(), streak = hash1(vec2(e.y.atan(e.x).mul(14).floor(), 3)).mul(0.3).add(0.8), white = vec3(0.60, 0.565, 0.54).mul(mix(vec3(1), vec3(0.8, 0.5, 0.46), smoothstep(0.62, 1, e.x.abs())));
    const iris = A.rgb.mul(streak).mul(e.y.mul(-0.9).add(1.05)).mul(smoothstep(0.5, 0.4, r).mul(0.8).add(0.2)), eye = mix(mix(iris, vec3(0.004), smoothstep(0.22, 0.18, r)), white, smoothstep(0.455, 0.52, r)).mul(smoothstep(0.62, 0.1, e.y).mul(0.65).add(0.35));
    c.assign(mix(c, eye, pick('eye')));
    c.mulAssign(vAo.mul(0.5).add(0.5)); c.mulAssign(pick('screen').oneMinus());
    return vec4(c, 1);
  })();
  m.emissiveNode = glow;
  m.roughnessNode = Fn(() => { const r = A.w.add(weave.a.sub(0.5).mul(0.35).mul(pick('hair', 'beard', 'lash', 'eye', 'screen', 'scalp').oneMinus())), lip = smoothstep(1.3, 0.6, vec2(at.x.div(0.024), at.y.add(0.067).div(0.009)).length()), zone = smoothstep(1, 0, vec2(at.x.div(0.03), at.y.add(0.005).div(0.075)).length()), wet = lip.mul(0.16).add(zone.mul(0.1)).mul(pick('skin')).mul(onFace.select(float(1), float(0))); return mix(r.sub(wet), float(0.3), pick('screen')).clamp(0.04, 1); })();
  m.metalnessNode = C.x.lessThan(0).select(float(1), float(0));
  m.sheenNode = mix(A.rgb, vec3(1), 0.35).mul(C.x.max(0)); m.sheenRoughnessNode = float(0.5);
  m.aoNode = vAo;
  m.specularIntensityNode = float(1).sub(pick('skin').mul(0.5)).sub(pick('hair', 'scalp', 'beard').mul(0.72));
  (m as any).setupLightingModel = () => new (PeopleLight as any)(false, true);
  void [cameraPosition, cameraViewMatrix, cos, positionLocal];
  return { material: m, bones, boneTex, stuff, stuffTex, rows };
}

/** Writes one person's clothes into the table. `wears` are the groups that are on. */
export function dress(d: Dressing, row: number, kind: number, wears: number[], stuff: Partial<Record<Slot, Stuff>>) {
  const c = new THREE.Color();
  for (const name of Object.keys(SLOT) as Slot[]) {
    const s = stuff[name] ?? { color: '#444444', rough: 0.7 }, i = (row * SLOTS + SLOT[name]) * 12, a = d.stuff; c.set(s.color);
    a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; a[i + 3] = s.rough;
    a[i + 4] = WEAVE[s.weave ?? 'plain']; a[i + 5] = s.fine ?? 8; a[i + 6] = s.depth ?? 0.6; a[i + 7] = s.crease ?? 0;
    a[i + 8] = s.metal ? -1 : s.sheen ?? 0; a[i + 9] = s.creaseSize ?? 2.6; a[i + 10] = WEAVE[s.creases ?? 'crumple']; a[i + 11] = 0;
  }
  // Two numbers of the person ride along: what is worn (beside the skin) and which face (beside the eyes).
  const skin = row * SLOTS * 12; d.stuff[skin + 11] = wears.reduce((a, b) => a | (1 << b), 0); d.stuff[skin + 23] = kind; d.stuffTex.needsUpdate = true;
}
