import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from '../core/bake';
import { calmShine } from '../core/shine';
import type { CarLights, Kit, Paint } from '../core/types';
import { LAMP } from './geo';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, attribute, clearcoatNormalView, float, floor, fract, faceDirection, fwidth, mix, modelViewMatrix, normalView, positionLocal, positionView, positionViewDirection, smoothstep, select, sin, texture, uniform, uv, vec2, vec3, vec4, dot, mx_noise_vec3 } = TSL as any;

export interface Recipe extends Paint { /** Looking straight at it, and along it. */ face: string; edge: string; flake: string; metal: number; rough: number; /** Two-tone: a plain enamel wherever the paint's `tag.z` is above 0. */ second?: string }
/** Metallic colours: the light passes through more lacquer at a flat angle, so the edges run deeper. */
export const RECIPES: Recipe[] = [
  { id: 'ruby', name: 'Ruby Metallic', swatch: '#8f0c1a', face: '#c4041a', edge: '#5e020e', flake: '#ff5a50', metal: 0.6, rough: 0.235 },
  { id: 'black', name: 'Ebony', swatch: '#0b0b0d', face: '#0b0b0d', edge: '#050506', flake: '#8b93a3', metal: 0.4, rough: 0.26 },
  { id: 'champagne', name: 'Champagne', swatch: '#b59a6c', face: '#c9ab78', edge: '#6e5330', flake: '#ffe9c2', metal: 0.92, rough: 0.26 },
  { id: 'midnight', name: 'Midnight Blue', swatch: '#10264f', face: '#123a86', edge: '#030a20', flake: '#7fb4ff', metal: 0.88, rough: 0.235 },
  { id: 'emerald', name: 'Emerald', swatch: '#0c4a33', face: '#0a6a45', edge: '#02180f', flake: '#8dffc9', metal: 0.88, rough: 0.235 },
];

/** What the interface needs to know of them. */
export const swatches = (list: Recipe[]): Paint[] => list.map(({ id, name, swatch, second }) => ({ id, name, swatch, second }));

/** What differs from car to car; see `Design`. */
interface Dress { paints: Recipe[]; art: THREE.Texture; hide: [number, number, number]; /** Where the lit dials are. */ dials: readonly [number, number, number] }

/**
 * The vertex attribute `tag` (x, y, z, w) means something else on every part:
 * - paint: metres to the nearest gap between panels, negative inside a panel's outline (the shader draws the groove where the sign changes; 1 is far away), shade 0..1 (1 is open), metres inside the second colour (0 or less is the first), -
 * - chrome: roughness added, -, -, -
 * - dark: colour as linear r, g, b, and roughness; added to that what it is made of (`KIND`)
 * - helm: the same, and less than 0 is bright metal of that roughness
 * - hide: brightness, how deep the pleats are 0..1 (they run along uv.x in metres), shade 0..1, -
 * - glass: tint 0..1, -, -, -
 * - lamps: which one (`LAMP`), for the parking lamp 1 if it is also the indicator and 0.5 if not, -, -; uv -1..1 across the lens
 * - rubber (tyre): white wall 0 or 1, tread 0 or 1, 0 rubber / 1 picture / 2 red rim / 3 iron, -; uv: once round, metres outwards from the wheel's middle plane
 * - decal: how much it glows with the headlamps on 0..1 (0 is stamped metal), -, -, -; uv into the picture
 */
const tag: N = attribute('tag', 'vec4');
/** What a dark part or the steering wheel is made of: a whole number on top of its roughness. 0 is smooth. */
export const KIND = { carpet: 1, vinyl: 2, wood: 3, cloth: 4 } as const;
/** 1 below `a`, 0 above `b`. (smoothstep with its ends swapped is undefined on some graphics chips.) */
const fall = (a: N, b: N, x: N): N => smoothstep(a, b, x).oneMinus();
/** A small tilt from car space to view space, keeping its length: three's own helper normalises, and a zero tilt becomes NaN. */
const toView = (v: N): N => modelViewMatrix.mul(vec4(v, 0)).xyz;
/** Tilts a view normal by a height in metres, given how that height changes to the next pixel across and down. */
const tilted = Fn(([hx, hy, n]: N) => {
  const sx = positionView.dFdx(), sy = positionView.dFdy(), r1 = sy.cross(n), r2 = n.cross(sx), det = sx.dot(r1).mul(faceDirection).toVar();
  return det.abs().mul(n).sub(det.sign().mul(hx.mul(r1).add(hy.mul(r2)))).normalize();
});
const bent = (height: N, n: N): N => tilted(height.dFdx(), height.dFdy(), n);
const hash3 = Fn(([p]: N) => { const q = fract(vec3(p).mul(vec3(0.1031, 0.103, 0.0973))).toVar(); q.addAssign(dot(q, q.yxz.add(33.33))); return fract(q.xxy.add(q.yxx).mul(q.zyx)); });

/** What the trim of a cabin looks like close by: how its colour changes, how high it stands, how rough it is. All of it fades before it gets finer than a pixel. */
const trim = () => {
  const p = positionLocal, wide = p.fwidth().length(), kind = floor(tag.w.max(0).add(1e-3)), is = (k: number) => kind.sub(k).abs().lessThan(0.5), sharp = fall(0.0007, 0.0024, wide), fine = fall(0.0004, 0.0012, wide);
  // Carpet: short loops in every direction. Vinyl: pressed grain. Wood: long lines that run round the rim (uv.x once round, uv.y round its thickness). Cloth: a close weave.
  const loops = mx_noise_vec3(p.mul(520)).toVar(), tuft = mx_noise_vec3(p.mul(150)).x, grain = mx_noise_vec3(p.mul(430)).x.toVar(), turn = uv().y.mul(Math.PI * 2), fibre = mx_noise_vec3(vec3(uv().x.mul(9), sin(turn).mul(3.2), sin(turn.add(Math.PI / 2)).mul(3.2))).x.mul(9), line = sin(fibre).mul(0.5).add(0.5), pore = mx_noise_vec3(vec3(uv().x.mul(160), sin(turn).mul(26), sin(turn.add(Math.PI / 2)).mul(26))).x, weave = sin(p.x.mul(Math.PI * 2 / 0.0032)).mul(sin(p.z.mul(Math.PI * 2 / 0.0032)));
  const tone = select(is(KIND.carpet), loops.x.mul(0.75).mul(sharp).add(tuft.mul(0.35)).add(1), select(is(KIND.vinyl), grain.mul(0.16).mul(fine).add(1), select(is(KIND.wood), line.mul(0.62).add(0.62).add(pore.mul(0.16)), select(is(KIND.cloth), weave.mul(0.14).mul(sharp).add(tuft.mul(0.1)).add(1), float(1)))));
  const height = select(is(KIND.carpet), loops.y.mul(0.0011).mul(sharp), select(is(KIND.vinyl), grain.mul(0.00012).mul(fine), select(is(KIND.cloth), weave.mul(0.00012).mul(sharp), float(0))));
  return { tone: tone.max(0.1), height, rough: fract(tag.w.max(0)).max(0.05) };
};

export interface Materials {
  paint: THREE.Material; chrome: THREE.Material; dark: THREE.Material; hide: THREE.Material; helm: THREE.Material; needle: THREE.Material; glass: THREE.Material; lamps: THREE.Material; rubber: THREE.Material; decal: THREE.Material;
  setPaint(id: string): void; setLights(l: CarLights): void;
}

export function materials(kit: Kit, { paints, art, hide: [r0, g0, b0], dials }: Dress): Materials {
  const env = () => kit.probe.env();

  // ---- paint
  const face = uniform(new THREE.Color()), edge = uniform(new THREE.Color()), spark = uniform(new THREE.Color()), metal = uniform(0.86), rough = uniform(0.33), second = uniform(new THREE.Color());
  const paint = new THREE.MeshPhysicalNodeMaterial({ clearcoat: 1, clearcoatRoughness: 0.022 });
  const d = tag.x.abs(), px = fwidth(tag.x).max(1e-5), half = px.mul(1.1).clamp(0.0026, 0.01);
  // The gap between two panels, never thinner than a pixel or so, or it would vanish a few metres away: black in the middle, its edges rolled over so that they catch light.
  const gap = fall(half.sub(px.mul(0.55)), half.add(px.mul(0.55)), d).mul(fall(0.008, 0.024, px)).toVar();
  // The slope is worked out, not measured between pixels: the stored distance is smooth, the groove is not, and differences of it sparkle.
  const lip = px.mul(1.3).clamp(0.004, 0.012), slope = fall(half, half.add(lip), d).mul(0.4).mul(tag.x.sign()).mul(fall(0.006, 0.014, px)), rolled = (n: N) => tilted(tag.x.dFdx().mul(slope), tag.x.dFdy().mul(slope), n);
  const flakes = Fn(() => {
    // Two sizes of flake lying at random angles in the lacquer; each fades out before it gets smaller than a pixel.
    const p = positionLocal, wide = p.fwidth().length().toVar(), n = vec3(0).toVar();
    for (const [size, k] of [[0.0006, 0.2], [0.0013, 0.11]]) { const c = floor(p.div(size)), h = hash3(c.add(217)).sub(0.5); n.addAssign(h.mul(2 * k).mul(fall(size * 0.3, size * 0.75, wide))); }
    return n;
  })().toVar();
  const smoothN = normalView, facing = smoothN.dot(positionViewDirection).clamp(0, 1).toVar();
  paint.normalNode = rolled(normalView.add(toView(flakes)).normalize());
  paint.clearcoatNormalNode = rolled(normalView.add(toView(mx_noise_vec3(positionLocal.mul(95))).mul(0.0035).mul(fall(0.0012, 0.006, positionLocal.fwidth().length()))).normalize());
  const glint = flakes.length().mul(3.4).clamp(0, 1).pow(4);
  // The second colour begins where the stored distance passes 0, so its edge is clean whatever the triangles are.
  const two = smoothstep(0, fwidth(tag.z).max(1e-4), tag.z);
  paint.colorNode = mix(mix(mix(edge, face, facing.pow(0.85)), spark, glint.mul(0.25)), second, two).mul(gap.oneMinus());
  paint.metalnessNode = metal.mul(two.oneMinus()).mul(gap.oneMinus()); paint.roughnessNode = mix(rough, float(1), gap); paint.clearcoatNode = gap.oneMinus(); paint.specularIntensityNode = gap.oneMinus();
  paint.aoNode = tag.y.mul(gap.oneMinus()); paint.envNode = env().mul(mix(0.8, 0.28, facing.oneMinus().pow(0.7)).sub(1).mul(kit.probe.filter ?? 0).add(1)); paint.outputNode = calmShine();

  // ---- bright metal
  const chrome = new THREE.MeshStandardNodeMaterial({ metalness: 1 }); chrome.colorNode = vec3(0.71, 0.72, 0.735); chrome.roughnessNode = tag.x.add(0.045); chrome.envNode = env();

  // ---- black parts, carpet, lining: colour and roughness come with the vertices
  const made = trim(), dark = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }); dark.colorNode = tag.xyz.mul(made.tone); dark.roughnessNode = made.rough; dark.normalNode = bent(made.height, normalView);

  // ---- steering wheel: lacquer, wood and bright metal in one
  const helm = new THREE.MeshPhysicalNodeMaterial({ clearcoatRoughness: 0.06 }), metalHere = tag.w.lessThan(0); helm.colorNode = tag.xyz.mul(made.tone); helm.metalnessNode = select(metalHere, float(1), float(0)); helm.roughnessNode = select(metalHere, tag.w.abs(), made.rough.add(0.12)); helm.clearcoatNode = select(metalHere, float(0), float(0.8)); helm.envNode = env();

  // ---- leather: fine grain, pleats where wanted
  const hide = new THREE.MeshPhysicalNodeMaterial({ metalness: 0, side: THREE.DoubleSide });
  const at = positionLocal, grain = mx_noise_vec3(at.mul(420)).x.mul(0.00013).mul(fall(0.0004, 0.0011, at.fwidth().length())), pleat = sin(uv().x.mul(Math.PI * 2 / 0.052)).abs().oneMinus().pow(6).mul(tag.y);
  hide.normalNode = bent(grain.sub(pleat.mul(0.004)), normalView); hide.colorNode = vec3(r0, g0, b0).mul(tag.x).mul(pleat.mul(0.6).oneMinus()); hide.roughnessNode = float(0.42).add(pleat.mul(0.2)); hide.aoNode = tag.z;

  // ---- glass: only its reflections are added, and it darkens what is behind it a little. No second pass.
  const glass = new THREE.MeshPhysicalNodeMaterial({ metalness: 0, roughness: 0.015, ior: 2.15, transparent: true, depthWrite: false, side: THREE.FrontSide });
  glass.blending = THREE.CustomBlending; glass.blendSrc = THREE.OneFactor; glass.blendDst = THREE.OneMinusSrcAlphaFactor; glass.blendSrcAlpha = THREE.OneFactor; glass.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  glass.colorNode = mix(vec3(0.004, 0.012, 0.011), vec3(0.02, 0.09, 0.075), tag.x.pow(2)); glass.opacityNode = mix(float(0.24), float(0.72), tag.x.pow(3)); glass.envNode = env();

  // ---- lamps
  const u = { head: uniform(0), tail: uniform(0), brake: uniform(0), reverse: uniform(0), left: uniform(0), right: uniform(0) };
  const lamps = new THREE.MeshPhysicalNodeMaterial({ clearcoat: 1, clearcoatRoughness: 0.02 });
  const kind = tag.x, is = (k: number) => kind.sub(k).abs().lessThan(0.5), q = uv(), r = q.length(), turning = select(positionLocal.x.greaterThan(0), u.right, u.left);
  const red = is(LAMP.bullet).or(is(LAMP.ring));
  // Pressed ribs of the glass: upright flutes in the headlamps, rings in the others.
  const near = fall(0.0015, 0.006, positionLocal.fwidth().length());
  const tilt = select(is(LAMP.head), vec2(sin(q.x.mul(46)).mul(0.32), sin(q.y.mul(9)).mul(0.1)).sub(q.mul(0.75)), select(is(LAMP.park), q.div(r.max(0.05)).mul(sin(r.mul(58)).mul(0.42)).sub(q.mul(0.6)), select(is(LAMP.reverse), q.div(r.max(0.05)).mul(sin(r.mul(40)).mul(0.3)).sub(q.mul(0.5)), vec2(sin(q.x.mul(Math.PI * 2 * 30)).mul(0.22), sin(q.y.mul(34)).mul(0.16)))));
  lamps.normalNode = normalView.add(toView(vec3(tilt, 0)).mul(mix(float(0.55), float(1), near))).normalize(); lamps.clearcoatNormalNode = normalView;
  lamps.colorNode = select(red, vec3(0.42, 0.006, 0.012), select(is(LAMP.park).and(tag.y.greaterThan(0.75)), vec3(0.72, 0.62, 0.46), vec3(0.72, 0.74, 0.76))); lamps.metalnessNode = select(red, float(0.55), float(0.92)); lamps.roughnessNode = select(red, float(0.22), float(0.14)); lamps.envNode = env();
  const look = clearcoatNormalView.dot(positionViewDirection).clamp(0, 1), flute = sin(q.x.mul(46)).mul(0.34).add(sin(q.y.mul(9)).mul(0.12)).add(0.86), knurl = sin(q.x.mul(Math.PI * 2 * 30)).mul(0.14).add(sin(q.y.mul(34)).mul(0.12)).add(0.85);
  const warm = vec3(1, 0.84, 0.6), amber = vec3(1, 0.36, 0.03), ruby = vec3(1, 0.022, 0.018);
  const headGlow = warm.mul(r.mul(r).mul(-9).exp().mul(13).add(r.oneMinus().max(0).mul(1.5)).add(0.25)).mul(flute).mul(u.head);
  const parkGlow = mix(warm.mul(r.mul(r).mul(-7).exp().mul(2.4).add(0.16)).mul(sin(r.mul(58)).mul(0.3).add(0.8)).mul(u.head), amber.mul(r.mul(r).mul(-3).exp().mul(8).add(1.2)), turning.mul(tag.y.greaterThan(0.75).select(1, 0)));
  const hot = look.pow(1.6).mul(0.85).add(0.15), stop = u.tail.mul(0.95).add(u.brake.mul(5.6));
  const redGlow = ruby.mul(stop.mul(0.75).add(turning.mul(7.5))).mul(hot).mul(knurl).add(vec3(1, 0.16, 0.05).mul(look.pow(7)).mul(u.brake.mul(2.2).add(turning.mul(3)).add(u.tail.mul(0.3))));
  const backGlow = vec3(1, 0.93, 0.8).mul(r.mul(r).mul(-4).exp().mul(5).add(0.5)).mul(u.reverse);
  lamps.emissiveNode = select(is(LAMP.head), headGlow, select(is(LAMP.park), parkGlow, select(red, redGlow, backGlow)));

  // ---- tyres: white band, tread with fine cuts, raised lettering; also the crest and the rim
  const rubber = new THREE.MeshStandardNodeMaterial({ metalness: 0 }), ang = uv().x, white = tag.x, tread = tag.y, part = tag.z, isArt = part.sub(1).abs().lessThan(0.5), isRim = part.sub(2).abs().lessThan(0.5), isIron = part.sub(3).abs().lessThan(0.5);
  const cuts = smoothstep(0.3, 0.42, fract(ang.mul(150).add(sin(uv().y.mul(260)).mul(0.22))).sub(0.5).abs().mul(2)).oneMinus().mul(tread), script = texture(art, vec2(fract(ang.mul(2)), fall(0.0725, 0.088, uv().y).mul(0.055).add(0.425))).r.mul(part.lessThan(0.5).select(1, 0)).mul(white.oneMinus()).mul(uv().y.greaterThan(0.072).select(1, 0)).mul(tread.oneMinus());
  const fade = fall(0.0015, 0.006, positionLocal.fwidth().length());
  rubber.normalNode = bent(script.mul(0.0012).sub(cuts.mul(0.0025)).mul(fade), normalView);
  const crest = texture(art, uv()).rgb, dust = mx_noise_vec3(positionLocal.mul(38)).x.mul(0.5).add(0.5);
  rubber.colorNode = select(isArt, crest, select(isRim, vec3(0.3, 0.008, 0.016), select(isIron, vec3(0.02), mix(vec3(0.0125).mul(dust.mul(0.5).add(0.8)).mul(cuts.mul(0.6).oneMinus()), vec3(0.62, 0.61, 0.58).mul(dust.mul(0.06).add(0.95)), white))));
  rubber.roughnessNode = select(isArt, float(0.18), select(isRim, float(0.25), mix(float(0.72).add(dust.mul(0.16)), float(0.46), white))); rubber.envNode = env(); rubber.aoNode = isArt.or(isRim).select(float(1), float(0.55));

  // ---- plates and dials
  const decal = new THREE.MeshStandardNodeMaterial({ roughness: 0.42, metalness: 0 }); const ink = texture(art, uv()).rgb; decal.colorNode = ink; decal.emissiveNode = ink.mul(tag.x).mul(u.head.mul(0.75).add(0.02)); decal.normalNode = bent(ink.r.mul(0.0016).mul(tag.x.oneMinus()).mul(fall(0.0012, 0.004, positionLocal.fwidth().length())), normalView);

  // ---- hands of the dials: orange, lit with the lamps
  // The dials light the cabin a little, as they do at night: without that the roof over them would be a black hole.
  const spill = vec3(1, 0.78, 0.55).mul(u.head).mul(positionLocal.sub(vec3(...dials)).length().pow(2).mul(-0.55).exp()).mul(0.045); dark.emissiveNode = tag.xyz.mul(made.tone).mul(spill); hide.emissiveNode = vec3(r0, g0, b0).mul(tag.x).mul(tag.z).mul(spill);
  const needle = new THREE.MeshStandardNodeMaterial({ roughness: 0.4 }); needle.colorNode = mix(vec3(0.006), vec3(0.85, 0.16, 0.035), tag.x); needle.emissiveNode = vec3(1, 0.17, 0.03).mul(tag.x).mul(u.head.mul(0.85).add(0.03));

  return {
    paint, chrome, dark, hide, helm, needle, glass, lamps, rubber, decal,
    setPaint(id) { const p = paints.find((x) => x.id === id) ?? paints[0]; face.value.set(p.face); edge.value.set(p.edge); spark.value.set(p.flake); metal.value = p.metal; rough.value = p.rough; second.value.set(p.second ?? p.face); },
    setLights(l) { u.head.value = l.head ? 1 : 0; u.tail.value = l.head ? 1 : 0; u.brake.value = l.brake ? 1 : 0; u.reverse.value = l.reverse ? 1 : 0; u.left.value = l.left ? 1 : 0; u.right.value = l.right ? 1 : 0; },
  };
}
