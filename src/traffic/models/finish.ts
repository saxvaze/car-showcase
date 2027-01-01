import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { bakeTexture, hash1, hash2, type N } from '../../core/bake';
import { calmShine } from '../../core/shine';
import type { Kit } from '../../core/types';
import { ART, artSheet, letterSheet, SHEET } from './letters';
import { M } from './model';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, abs, attribute, cameraViewMatrix, cos, float, floor, fract, int, length, Loop, mix, mod, mrt, normalLocal, normalGeometry, positionGeometry, positionLocal, positionPrevious, positionView, select, sin, storage, step, texture, uniformArray, uv, varying, vec2, vec3, vec4, vertexIndex } = TSL as any;

/** Works both ways round, which the shader language does not promise for its own. */
const smoothstep = (a: N, b: N, x: N) => { const t = float(x).sub(a).div(float(b).sub(a)).clamp(0, 1).toVar(); return t.mul(t).mul(float(3).sub(t.mul(2))); };

/** Colour, roughness, metal, clear coat of every material. The picture parts are finished in the shader. */
const TABLE: [M, string, number, number, number][] = [
  [M.Paint, '#ffffff', 0.4, 0, 1], [M.Trim, '#1f2023', 0.4, 0, 0.22], [M.Gloss, '#08090a', 0.09, 0, 0], [M.Chrome, '#d9dbdf', 0.14, 1, 0], [M.Rubber, '#18181a', 0.72, 0, 0], [M.Under, '#101012', 0.92, 0, 0],
  [M.Cabin, '#1c1b1d', 0.62, 0, 0], [M.Seat, '#2b2826', 0.55, 0, 0], [M.Liner, '#26272a', 0.95, 0, 0], [M.Pocket, '#16171a', 0.24, 0.35, 0], [M.Mirror, '#cfd4da', 0.03, 1, 0],
  [M.Day, '#d5d9de', 0.28, 0, 0], [M.Beam, '#8d9299', 0.05, 0.3, 0], [M.Tail, '#7a1013', 0.2, 0, 0], [M.Stop, '#8a1216', 0.2, 0, 0], [M.Turn, '#b98a4c', 0.2, 0, 0], [M.White, '#c9ccd0', 0.16, 0, 0], [M.Red, '#3d0508', 0.2, 0, 0],
  [M.Plate, '#e6e2d4', 0.42, 0, 0], [M.Grille, '#0e0f10', 0.3, 0, 0], [M.Disc, '#8d8f92', 0.36, 1, 0], [M.Caliper, '#3a3c40', 0.5, 0.4, 0], [M.Rim, '#a9adb3', 0.26, 1, 0], [M.Sign, '#e9e6dc', 0.35, 0, 0], [M.Dark, '#050506', 0.95, 0, 0],
  [M.Tyre, '#1b1b1c', 0.74, 0, 0], [M.Livery, '#ffffff', 0.4, 0, 1], [M.Steel, '#8b8e93', 0.42, 1, 0], [M.Glass, '#050708', 0.05, 0, 0], [M.Tint, '#030404', 0.06, 0, 0], [M.Lens, '#0a0b0c', 0.03, 0, 0], [M.RedLens, '#4a0508', 0.05, 0, 0], [M.Screen, '#050708', 0.04, 0, 0],
];

/** Drops standing on paint: tilt in xy, how wet it is in z, and grime in w. They repeat every tile. */
export function bakeBeads(renderer: THREE.WebGPURenderer): THREE.Texture {
  const high = Fn(([at]: N) => {
    const h = float(0).toVar();
    for (const [freq, share] of [[34, 0.42], [71, 0.5]] as const) {
      const p = at.mul(freq), i = floor(p), f = fract(p);
      Loop({ start: int(-1), end: int(1), condition: '<=', name: 'by' } as N, ({ by }: N) => { Loop({ start: int(-1), end: int(1), condition: '<=', name: 'bx' } as N, ({ bx }: N) => {
        const o = vec2(float(bx), float(by)), id = mod(i.add(o), freq).add(0.5 + freq), c = hash2(id), s = hash1(id.add(7.3)), r = s.mul(s).mul(0.42).add(0.1), d = o.add(c).sub(f).length().div(r);
        const cap = d.mul(d).oneMinus().max(0).sqrt().mul(r).div(freq); h.assign(h.max(cap.mul(step(hash1(id.add(3.1)), float(share)))));
      }); });
    }
    return h;
  });
  const e = 1 / 1024, at = uv(), dx = high(at.add(vec2(e, 0))).sub(high(at.sub(vec2(e, 0)))).div(2 * e), dy = high(at.add(vec2(0, e))).sub(high(at.sub(vec2(0, e)))).div(2 * e);
  const grime = hash1(floor(at.mul(256)).add(0.5)).mul(0.5).add(0.25);
  return bakeTexture(renderer, 1024, vec4(dx.negate().mul(0.35).clamp(-1, 1).mul(0.5).add(0.5), dy.negate().mul(0.35).clamp(-1, 1).mul(0.5).add(0.5), smoothstep(0, 0.002, high(at)), grime));
}

export interface Finishes { near: THREE.Material; glass: THREE.Material; low: THREE.Material; wheel: THREE.Material; blob: THREE.Material }

/** Moves a point of a car to where the car stands: x, z, cosine and sine of its yaw. */
const stand = (p: N, at: N) => vec3(p.x.mul(at.z).add(p.z.mul(at.w)).add(at.x), p.y, p.z.mul(at.z).sub(p.x.mul(at.w)).add(at.y));
const swing = (n: N, at: N) => vec3(n.x.mul(at.z).add(n.z.mul(at.w)), n.y, n.z.mul(at.z).sub(n.x.mul(at.w)));
/** Which way a distance grows along the surface, as a direction seen by the camera. Its length on the screen does not matter, so it stays clean at every size. */
const along = (d: N, n: N) => { const sx = positionView.dFdx(), sy = positionView.dFdy(), g = sy.cross(n).mul(d.dFdx()).add(n.cross(sx).mul(d.dFdy())), l = g.length(); return g.mul(sx.cross(sy).dot(n).sign()).div(l.max(1e-9)); };

export function finishes({ renderer, probe }: Pick<Kit, 'renderer' | 'probe'>, low: { a: THREE.StorageBufferAttribute; b: THREE.StorageBufferAttribute; cap: number }): Finishes {
  const rows = new Array(M.Count * 2).fill(0).map(() => new THREE.Vector4(0, 0, 0, 1)), col = new THREE.Color();
  for (const [m, c, r, metal, coat] of TABLE) { col.set(c); rows[m * 2].set(col.r, col.g, col.b, r); rows[m * 2 + 1].set(metal, coat, 0, 0); }
  const table = uniformArray(rows, 'vec4'), beads = bakeBeads(renderer), letters = letterSheet(), art = artSheet();
  const is = (part: N, ...m: M[]) => m.map((k) => part.equal(k)).reduce((a: N, b: N) => a.or(b)), pick = (cond: N, a: N, b: N) => select(cond, a, b);

  /** One letter from the sheet. `i` is its number, `at` 0..1 in its cell. */
  const glyph = (i: N, at: N, soft: N) => { const cx = i.mod(16), cy = floor(i.div(16)), p = vec2(cx.add(at.x.clamp(0.03, 0.97)).mul(SHEET.cell[0] / SHEET.w), float(1).sub(cy.add(at.y.clamp(0.02, 0.98).oneMinus()).mul(SHEET.cell[1] / SHEET.h))); return texture(letters, p).level(soft).a.mul(step(0, at.x)).mul(step(at.x, 1)).mul(step(0, at.y)).mul(step(at.y, 1)); };
  const sheet = (r: readonly number[], at: N, soft: N) => texture(letters, vec2(at.x.mul(r[2]).add(r[0]).div(SHEET.w), float(1).sub(at.y.oneMinus().mul(r[3]).add(r[1]).div(SHEET.h)))).level(soft);
  const dice = (seed: N, i: number) => fract(sin(seed.mul(91.7).add(i * 17.13)).mul(43758.5453));

  function dress(m: THREE.MeshPhysicalNodeMaterial, s: { local: N; normal: N; info: N; more: N; at: N; paint: N; lamp: N; misc: N; fine: boolean }) {
    const part = s.info.x.add(0.5).floor().toVar(), row = int(part).mul(2), one = table.element(row), two = table.element(row.add(1)), { local, more, misc, lamp } = s;
    const ao = s.info.y, nL = s.normal.normalize().toVar(), foot = length(local.fwidth()).toVar(), painted = is(part, M.Paint, M.Livery).toVar();
    // Drops and grime: looked up from above, from the side or from the front, whichever way the surface faces.
    const an = nL.abs(), up = an.y.greaterThan(0.62), aside = an.x.greaterThan(an.z), tile = 0.46;
    const at = pick(up, local.xz, pick(aside, local.zy, local.xy)).div(tile), soft = foot.mul(1024 / tile).max(0.5).log2().toVar(), wet = texture(beads, at).level(soft).toVar(), tilt = wet.xy.sub(0.5).mul(2);
    const shed = pick(up, float(0.85), float(0.3)).mul(smoothstep(5, 1.5, foot.mul(1000))), drop = tilt.mul(shed).toVar();
    const push = pick(up, vec3(drop.x, 0, drop.y), pick(aside, vec3(0, drop.y, drop.x), vec3(drop.x, drop.y, 0)));
    const dirt = smoothstep(0.62, 0.16, local.y.add(wet.w.sub(0.5).mul(0.3))).mul(0.55).toVar();

    // Lines: gaps between panels, and the strip round the windows.
    let gap: N = float(0), strip: N = float(0), lean: (n: N) => N = () => vec3(0);
    if (s.fine) {
      const da = s.info.z.abs(), db = s.info.w.abs(), fa = da.fwidth().max(0.0004), fb = db.fwidth().max(0.0004), half = 0.0021, on = pick(is(part, M.Paint, M.Livery, M.Trim), float(1), float(0));
      const line = (d: N, f: N) => smoothstep(float(half).add(f), float(half).sub(f).max(0), d).mul(float(half * 2.2).div(f).min(1));
      gap = line(da, fa).max(line(db, fb)).mul(on).toVar();
      const e = more.x, fe = e.fwidth().max(0.0004), wide = 0.011; strip = smoothstep(fe.negate(), fe, e).mul(smoothstep(float(wide).add(fe), float(wide).sub(fe), e)).mul(pick(painted.and(more.w.greaterThan(0.5)), float(1), float(0))).toVar();
      // Edges of panels are rolled over, strips are half round.
      const roll = (d: N, f: N) => smoothstep(0.0075, 0.002, d).mul(0.75).mul(float(0.004).div(f).min(1)).mul(on);
      lean = (n: N) => along(da, n).mul(roll(da, fa)).add(along(db, n).mul(roll(db, fb))).negate().add(along(e, n).mul(e.div(wide).sub(0.45).mul(1.7)).mul(strip));
    }
    // Grilles: bars or a mesh, by the way the opening is marked.
    const isG = is(part, M.Grille), gk = more.z, gy = local.y.div(pick(gk.lessThan(1.5), 0.026, 0.042)), gx = local.x.div(0.03), bars = fract(gy).sub(0.5).abs(), mesh = fract(gx.add(floor(gy).mul(0.5))).sub(0.5).abs().max(bars), upright = fract(local.x.div(0.05)).sub(0.5).abs();
    const cell = pick(gk.lessThan(1.5), mesh, pick(gk.lessThan(2.5), bars, upright)), web = pick(gk.lessThan(1.5), smoothstep(0.32, float(0.36).add(foot.mul(14).min(0.4)), cell), smoothstep(float(0.3).add(foot.mul(20).min(0.2)), float(0.27).sub(foot.mul(20).min(0.25)), cell)).toVar();

    // Letters: plates and the medallion on the roof sign.
    const seed = misc.z, plateK = is(part, M.Plate), signK = is(part, M.Sign), pu = vec2(more.y, more.z), lsoft = foot.mul(448 / 0.31).max(1).log2();
    let ink: N = float(0), picture: N = vec4(1);
    if (s.fine) {
      const n = 7, u = pu.x.sub(0.055).div(0.89).mul(n), i = floor(u).toVar(), k = i.lessThan(3).select(dice(seed.add(i.mul(3.7)), 1).mul(25.99).floor().add(10), dice(seed.add(i.mul(5.3)), 2).mul(9.99).floor());
      ink = glyph(k, vec2(fract(u).mul(1.04).sub(0.02), pu.y.sub(0.17).div(0.6)), lsoft).mul(step(0, u)).mul(step(u, n)); picture = sheet(SHEET.plate, pu, lsoft);
      const m4 = 4, w = pu.x.sub(0.2).div(0.6).mul(m4), j = floor(w).toVar(), q = j.equal(1).select(dice(seed.add(0.31), 3).mul(25.99).floor().add(10), dice(seed.add(j.mul(4.1)), 4).mul(9.99).floor());
      ink = pick(signK, glyph(q, vec2(fract(w), pu.y.sub(0.08).div(0.84)), lsoft).mul(step(0, w)).mul(step(w, m4)), ink);
    }
    // Side pictures of cabs and vans.
    const van = misc.w.greaterThan(2.5), left = local.x.lessThan(0), fwd = local.z.negate(), box = (r: readonly number[], first: number) => { const u = fwd.sub(r[0]).div(r[1] - r[0]), v = local.y.sub(r[2]).div(r[3] - r[2]), ok = u.greaterThan(0.002).and(u.lessThan(0.998)).and(v.greaterThan(0.004)).and(v.lessThan(0.996)); return vec4(pick(left, u.oneMinus(), u), float(1).sub(pick(left, float(first + 1), float(first)).add(v.oneMinus()).mul(0.25)), pick(ok, float(1), float(0)), 0); };
    const spot = pick(van, box(ART.van, 2), box(ART.cab, 0)), drawn = texture(art, spot.xy).level(foot.mul(620).max(1).log2()).toVar(), cover = drawn.a.mul(spot.z).mul(pick(is(part, M.Livery), float(1), float(0))).toVar();

    let color: N = pick(painted, mix(s.paint.rgb, drawn.rgb, cover), one.rgb);
    color = pick(plateK, s.fine ? mix(picture.rgb, vec3(0.012, 0.028, 0.09), ink) : vec3(0.3, 0.29, 0.25), color); color = pick(signK, mix(vec3(0.8, 0.78, 0.7), vec3(0.01), ink), color); color = pick(isG, mix(vec3(0.0015), pick(gk.greaterThan(1.5), vec3(0.32), vec3(0.012)), web), color);
    if (!s.fine) color = color.mul(pick(is(part, M.Day, M.Beam, M.Tail), float(0.3), float(1)));
    color = mix(color, vec3(0.055, 0.048, 0.04), dirt.mul(pick(is(part, M.Paint, M.Livery, M.Trim, M.Chrome), float(0.6), float(0)))); color = mix(color, pick(more.w.greaterThan(1.5), vec3(0.62), vec3(0.008)), strip); color = color.mul(gap.mul(0.94).oneMinus()).toVar();
    const metalPaint = s.paint.a.mul(cover.oneMinus()), metal = mix(pick(painted, metalPaint, pick(isG, pick(gk.greaterThan(1.5), web, float(0)), two.x)), pick(more.w.greaterThan(1.5), float(1), float(0)), strip).mul(gap.oneMinus()).mul(dirt.mul(0.5).oneMinus());
    const rough = mix(one.w, float(0.16), strip).max(gap.mul(0.9)).add(dirt.mul(pick(painted, float(0.25), float(0.1)))), coat = pick(painted, float(1), two.y).mul(gap.oneMinus()).mul(strip.oneMinus()).mul(dirt.mul(0.55).oneMinus());
    m.colorNode = vec4(color.mul(ao), 1); m.metalnessNode = metal; m.roughnessNode = rough.clamp(0.03, 1); m.clearcoatNode = coat; m.clearcoatRoughnessNode = mix(float(0.035), float(0.3), dirt).add(soft.mul(0.008).clamp(0, 0.05)); m.aoNode = ao;

    const view = (n: N) => cameraViewMatrix.mul(vec4(swing(n, s.at), 0)).xyz.normalize(), plain = view(nL).toVar();
    const bar = pick(gk.lessThan(2.5), vec3(0, fract(gy).sub(0.5).mul(-2.6), 0), vec3(fract(local.x.div(0.05)).sub(0.5).mul(-2.6), 0, 0)).mul(web).mul(pick(isG, float(1), float(0)));
    m.normalNode = s.fine ? view(nL.add(bar)).add(lean(plain)).normalize() : plain;
    // Only the lacquer carries the drops; the colour under it stays smooth.
    m.clearcoatNormalNode = s.fine ? view(nL.add(push.mul(pick(painted, float(1), float(0))))).add(lean(plain)).normalize() : plain;

    // Lamps. `misc.x` headlamps on, `misc.y` roof sign, `lamp` tail, brake, left, right.
    const flash = pick(more.w.lessThan(-0.5).or(more.w.greaterThan(0.5)), pick(left, lamp.z, lamp.w), float(0)), hot = (c: string, k: number) => { const q = new THREE.Color(c).multiplyScalar(k); return vec3(q.r, q.g, q.b); };
    // From afar a lamp is one patch: as bright as the near one is on the whole, and hotter the fewer pixels it has left.
    const small = s.fine ? float(1) : smoothstep(0.02, 0.07, foot).mul(2.2).add(0.42);
    let glow: N = vec3(0); const add = (k: M, v: N) => { glow = pick(is(part, k), v, glow); };
    add(M.Day, hot('#e8f0ff', 7).mul(misc.x).mul(small)); add(M.Beam, hot('#f3f6ff', 17).mul(misc.x).mul(s.fine ? 1 : 0.5).mul(more.w.lessThan(0.5).select(1, 0.12))); add(M.Tail, hot('#ff1410', 2.1).mul(lamp.x).add(hot('#ff1410', 2.6).mul(lamp.y)).mul(small)); add(M.Stop, hot('#ff1a12', 0.22).mul(lamp.x).add(hot('#ff1a12', 7.5).mul(lamp.y)));
    add(M.Turn, hot('#ff8a1a', 7).mul(flash)); add(M.Red, hot('#ff120c', 0.12).mul(lamp.x).add(hot('#ff120c', 0.5).mul(lamp.y))); add(M.Plate, color.mul(0.3).mul(lamp.x)); add(M.Sign, mix(hot('#ffe9bd', 1.15), hot('#ffe9bd', 0.015), ink).mul(misc.y));
    m.emissiveNode = glow; m.outputNode = calmShine();
  }

  const inst = { at: attribute('iAt', 'vec4'), was: attribute('iWas', 'vec4'), paint: varying(attribute('iPaint', 'vec4')), lamp: varying(attribute('iLamp', 'vec4')), misc: varying(attribute('iMisc', 'vec4')) };
  const placed = (point: N, normal: N, shrink = 0) => Fn((_: N, builder: N) => { const p = vec3(point).toVar(); if (shrink) p.subAssign(vec3(normal).mul(shrink)); normalLocal.assign(swing(vec3(normal), inst.at)); if (builder.needsPreviousData()) positionPrevious.assign(stand(p, inst.was)); return stand(p, inst.at); })();

  const near = new THREE.MeshPhysicalNodeMaterial(); near.name = 'fleet near'; near.positionNode = placed(positionGeometry, normalGeometry);
  dress(near, { local: varying(positionGeometry), normal: varying(normalGeometry), info: varying(attribute('info', 'vec4')), more: varying(attribute('more', 'vec4')), at: varying(inst.at), paint: inst.paint, lamp: inst.lamp, misc: inst.misc, fine: true });

  near.envNode = probe.env(true);
  // All cars far away are one draw: every instance picks its own shape out of one long list.
  const id = vertexIndex.add(int(attribute('iMisc', 'vec4').w.add(0.5)).mul(low.cap)), a = storage(low.a, 'vec4', low.a.count).toReadOnly().element(id), bb = storage(low.b, 'vec4', low.b.count).toReadOnly().element(id);
  const far = new THREE.MeshPhysicalNodeMaterial(); far.name = 'fleet far'; far.positionNode = placed(a.xyz, bb.xyz);
  // The simple shape must not poke through the real one, or it would draw stripes of shadow on it.
  far.castShadowPositionNode = placed(a.xyz, bb.xyz, 0.03);
  dress(far, { local: varying(a.xyz), normal: varying(bb.xyz), info: varying(vec4(a.w, bb.w, 1, 1)), more: vec4(1, 0.5, 0.5, 0), at: varying(inst.at), paint: inst.paint, lamp: inst.lamp, misc: inst.misc, fine: false });

  // Glass takes light away from what is behind it and lays its reflection on top.
  const glass = new THREE.MeshPhysicalNodeMaterial(); glass.name = 'fleet glass'; glass.positionNode = placed(positionGeometry, normalGeometry); glass.transparent = true; glass.envNode = probe.env(true); glass.blending = THREE.CustomBlending; glass.blendSrc = THREE.OneFactor; glass.blendDst = THREE.OneMinusSrcAlphaFactor; glass.blendSrcAlpha = THREE.ZeroFactor; glass.blendDstAlpha = THREE.OneFactor;
  {
    const info = varying(attribute('info', 'vec4')), more = varying(attribute('more', 'vec4')), part = info.x.add(0.5).floor().toVar(), nL = varying(normalGeometry).normalize(), local = varying(positionGeometry), at = varying(inst.at), e = more.x, f = e.fwidth().max(0.0005);
    const pane = is(part, M.Glass, M.Tint, M.Screen), frit = smoothstep(float(-0.02).sub(f), float(-0.02).add(f), e).mul(pick(pane, float(1), float(0))), red = is(part, M.RedLens);
    const foot = length(local.fwidth()), an = nL.abs(), up = an.y.greaterThan(0.4), at2 = pick(up, local.xz, pick(an.x.greaterThan(an.z), local.zy, local.xy)).div(0.46), wet = texture(beads, at2).level(foot.mul(1024 / 0.46).max(0.5).log2()), tilt = wet.xy.sub(0.5).mul(1.5).mul(pick(red.or(is(part, M.Lens)), float(0.3), float(1))), push = pick(up, vec3(tilt.x, 0, tilt.y), pick(an.x.greaterThan(an.z), vec3(0, tilt.y, tilt.x), vec3(tilt.x, tilt.y, 0)));
    const alpha = pick(is(part, M.Tint), float(0.86), pick(is(part, M.Screen), float(0.34), pick(is(part, M.Lens), float(0.06), pick(red, float(0.5), float(0.44)))));
    glass.colorNode = vec4(mix(pick(red, vec3(0.2, 0.004, 0.006), vec3(0.002, 0.003, 0.003)), vec3(0.006), frit), mix(alpha, float(1), frit)); glass.roughnessNode = mix(float(0.035), float(0.3), frit); glass.metalness = 0;
    glass.emissiveNode = pick(red, vec3(1, 0.05, 0.035).mul(inst.lamp.x.mul(0.035).add(inst.lamp.y.mul(0.16))), vec3(0));
    glass.normalNode = cameraViewMatrix.mul(vec4(swing(nL.add(push), at), 0)).xyz.normalize();
  }

  // Wheels: turned to their side, rolled, steered, put under the car.
  const wheel = new THREE.MeshPhysicalNodeMaterial(); wheel.name = 'fleet wheels'; wheel.envNode = probe.env(true);
  {
    const hub = attribute('iHub', 'vec4'), roll = attribute('iRoll', 'vec4'), look = varying(attribute('iLook', 'vec4')), more = attribute('more', 'vec4'), still = more.w, size = hub.y.div(0.338);
    const turn = (v: N, steer: N, spin: N) => { const p = vec3(v.x.mul(hub.w), v.y, v.z.mul(hub.w)), t = spin.negate().mul(still.oneMinus()), c = cos(t), s = sin(t), q = vec3(p.x, p.y.mul(c).sub(p.z.mul(s)), p.y.mul(s).add(p.z.mul(c))), a = cos(steer), b = sin(steer); return vec3(q.x.mul(a).add(q.z.mul(b)), q.y, q.z.mul(a).sub(q.x.mul(b))); };
    const pos = positionGeometry.mul(vec3(size, size, size));
    wheel.positionNode = Fn((_: N, builder: N) => { normalLocal.assign(swing(turn(normalGeometry, roll.x, roll.y), inst.at)); if (builder.needsPreviousData()) positionPrevious.assign(stand(turn(pos, roll.z, roll.w).add(vec3(hub.x, hub.y, hub.z)), inst.was)); return stand(turn(pos, roll.x, roll.y).add(vec3(hub.x, hub.y, hub.z)), inst.at); })();
    const info = varying(attribute('info', 'vec4')), m2 = varying(more), part = info.x.add(0.5).floor().toVar(), one = table.element(int(part).mul(2)), two = table.element(int(part).mul(2).add(1)), local = varying(positionGeometry), n = varying(swing(turn(normalGeometry, roll.x, roll.y), inst.at)), tyre = is(part, M.Tyre), rim = is(part, M.Rim), face = m2.y;
    // Tread blocks round the running surface, fine rings and a raised band on the wall.
    const ang = local.y.atan(local.z), r = length(local.yz), tread = r.greaterThan(0.329), foot = length(local.fwidth()), fine = smoothstep(0.006, 0.0015, foot), blocks = smoothstep(0.32, 0.42, fract(ang.mul(70 / 6.28318).add(floor(local.x.mul(26)).mul(0.5))).sub(0.5).abs()).max(smoothstep(0.36, 0.44, fract(local.x.mul(26)).sub(0.5).abs())), wall = sin(r.mul(1700)).mul(0.00025).add(smoothstep(0.29, 0.293, r).mul(smoothstep(0.306, 0.303, r)).mul(0.0012)).add(smoothstep(0.35, 0.42, sin(ang.mul(9)).mul(0.5)).mul(smoothstep(0.268, 0.27, r)).mul(smoothstep(0.286, 0.284, r)).mul(sin(ang.mul(140)).mul(0.0006).add(0.0006)));
    const h = pick(tyre, pick(tread, blocks.mul(-0.005), wall), float(0)).mul(fine), dust = smoothstep(0.1, 0.24, r).mul(0.35);
    wheel.colorNode = vec4(pick(rim, mix(look.rgb, vec3(0.62, 0.63, 0.65), face.mul(look.a)), pick(tyre, one.rgb.mul(mix(float(1), float(0.35), pick(tread, blocks, float(0)).mul(fine))), one.rgb)).mul(mix(vec3(1), vec3(0.62, 0.56, 0.5), pick(rim, dust, float(0)))).mul(info.y), 1);
    wheel.metalnessNode = pick(rim, mix(float(0.5), float(0.85), face.mul(look.a)), two.x); wheel.roughnessNode = pick(rim, mix(float(0.3), float(0.2), face), one.w).sub(pick(tyre, float(0.12), float(0))); { const q = cameraViewMatrix.mul(vec4(n, 0)).xyz.normalize().toVar(), sx = positionView.dFdx(), sy = positionView.dFdy(), r1 = sy.cross(q), r2 = q.cross(sx), det = sx.dot(r1); wheel.normalNode = det.abs().mul(q).sub(r1.mul(h.dFdx()).add(r2.mul(h.dFdy())).mul(det.sign())).normalize(); } wheel.aoNode = info.y; wheel.envMapIntensity = 1;
  }

  // The dark under a car. It belongs to the road, so it moves like the road: not at all.
  const blob = new THREE.MeshBasicNodeMaterial({ color: 0x000000, transparent: true, depthWrite: false }); blob.name = 'fleet shade'; far.shadowSide = THREE.DoubleSide;
  {
    const size = attribute('iSize', 'vec4'), here = vec3(positionGeometry.x.mul(size.x.add(0.45)), float(0.012), positionGeometry.z.mul(size.y.add(0.45))), q = varying(vec2(here.x, here.z)), hs = varying(size.xy);
    blob.positionNode = Fn((_: N, builder: N) => { const p = stand(here, inst.at); if (builder.needsPreviousData()) positionPrevious.assign(p); normalLocal.assign(vec3(0, 1, 0)); return p; })();
    const d = q.abs().sub(hs.sub(vec2(0.22, 0.3))), out = length(d.max(0)).add(d.x.max(d.y).min(0)); blob.opacityNode = smoothstep(0.42, -0.35, out).pow(1.4).mul(0.86); void abs; void positionLocal; void mrt;
  }
  return { near, glass, low: far, wheel, blob };
}
