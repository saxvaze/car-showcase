import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { hash1, hash2, type N } from '../../core/bake';
import { CARD, NAME, ROOM } from './pictures';
import { LAYER_OF, TILE, type Skins } from './textures';
const { Fn, If, abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, dot, exp, float, floor, fract, fwidth, int, max, min, mix, mod, normalGeometry, positionWorld, property, screenSize, select, sin, smoothstep, step, texture, uniform, uniformArray, varying, vec2, vec3, vec4 } = TSL as any;

/** Sorts of windows: a sash window in a house, a many-paned workshop window, an office window, a curtain wall, a ribbon. */
export const WINDOW = { sash: 0, loft: 1, office: 2, curtain: 3, ribbon: 4 } as const;

/** Seconds, stands still in photo mode. */
export const clock = uniform(0);
/** How strongly the glow of the city lights the walls the lamps do not reach. */
export const glowK = uniform(1);

const flat = (name: string, type: string) => varying(attribute(name, type)).setInterpolation('flat');
/** Soft light on the upper walls: warm from the streets below, a little blue from the sky, and the shine of the Square. */
const cityGlow = (p: N, n: N): N => {
  // Undersides and walls catch it, roofs hardly; near the ground it comes in pools, one per street lamp. The highest floors only have the sky.
  const y = p.y.max(0), square = p.xz.sub(vec2(0, 60)).length(), under = n.y.mul(-0.55).add(0.6).clamp(0.10, 1.15), pool = sin(p.x.add(p.z).mul(Math.PI * 2 / 33)).mul(0.22).add(0.86);
  const warm = vec3(1.0, 0.60, 0.33).mul(exp(y.mul(-1 / 13)).mul(0.62).mul(pool).add(exp(y.mul(-1 / 60)).mul(0.20)).add(0.03));
  const sky = vec3(0.10, 0.145, 0.25).mul(n.y.mul(0.4).add(0.6)).mul(smoothstep(12, 75, y).mul(0.26).add(0.14));
  return warm.add(vec3(0.95, 0.70, 0.90).mul(exp(square.mul(-1 / 75)).mul(exp(y.mul(-1 / 60))).mul(0.24))).mul(under).add(sky).mul(glowK);
};
/** Even black iron and dark stone show a wet sheen in that glow. */
const caught = (body: N): N => body.add(0.022);
/** The colour of a room's lamps: 0 cold tubes, 0.35 neutral office, 0.65 warm white, 1 a bulb under a shade; above 1 somebody's coloured lamp. */
const lampColor = (t: N): N => { const w = mix(mix(mix(vec3(0.62, 0.84, 1.0), vec3(1.0, 0.80, 0.55), smoothstep(0.0, 0.35, t)), vec3(1.0, 0.60, 0.27), smoothstep(0.35, 0.65, t)), vec3(1.0, 0.43, 0.13), smoothstep(0.65, 1.0, t)); return mix(w, mix(vec3(1.0, 0.27, 0.25), vec3(0.34, 0.42, 1.0), step(1.6, t)), step(1.001, t)); };

/**
 * Is there light in a room, how much and what colour? x is the light (0 is off), y its warmth, z a number for this room.
 * Offices are let by the floor: a firm has one to three floors with its own lamps, and leaves whole runs of them on. Homes
 * light single rooms. Shared by the near walls and their cheap copies, so both agree.
 */
const roomLight = Fn(([room, row, seed, share, warm, office]: N) => {
  const h = hash2(vec2(room.mul(1.37).add(seed.mul(3.17)), row.mul(1.91).add(seed))).toVar(), q = hash1(vec2(row.add(seed.mul(1.7)), seed.mul(5.3).add(room.mul(7.7)))).toVar();
  const firm = hash2(vec2(floor(row.add(seed).div(hash1(vec2(seed, 4.4)).mul(3).add(1).floor())).add(0.5), seed.mul(7.3).add(1))).toVar(), own = hash2(vec2(row.mul(2.3).add(0.7), seed.mul(3.9))).toVar();
  const run = floor(room.div(own.x.mul(5).add(3).floor()).add(own.y)), lit = step(hash1(vec2(run.mul(3.1).add(row.mul(0.77)), seed.mul(5.3))), 0.82);
  const on = select(office.greaterThan(0.5), select(firm.x.lessThan(share), lit, step(h.x, 0.07)), step(h.x, share)), power = select(office.greaterThan(0.5), own.y.mul(own.y).mul(0.62).add(0.24).mul(h.y.mul(0.24).add(0.88)), q.mul(q).mul(0.80).add(0.20));
  const tone = warm.add(select(office.greaterThan(0.5), firm.y.sub(0.5).mul(0.55), h.y.sub(0.5).mul(0.5))).clamp(0, 1), odd = step(fract(h.x.mul(71.3)), 0.035).mul(office.oneMinus());
  return vec3(on.mul(power), select(odd.greaterThan(0.5), h.y.add(1.002), tone), q);
});

/** Everything a facade needs to know about the point it is drawing, read from the vertices. */
const inputs = () => {
  const P = positionWorld, Nm = normalGeometry.xyz.normalize().toVar(), T = vec3(Nm.z, 0, Nm.x.negate()).toVar(), grid = flat('aGrid', 'vec4'), win = flat('aWin', 'vec4').mul(255 * 0.02), mat = flat('aMat', 'vec4');
  return { P, Nm, T, grid, win, mat, kind: mat.w.mul(255), tint: varying(attribute('aTint', 'vec4')), lit: varying(attribute('aLit', 'vec4')), litF: flat('aLit', 'vec4') };
};
/** Metres that one pixel covers, looking straight at a wall one metre away. */
const pixel = () => float(2).div(cameraProjectionMatrix.element(1).element(1).mul(screenSize.y));

export interface Pictures { rooms: THREE.Texture; shops: THREE.Texture; names: THREE.Texture }

/** Walls, trim, glowing things and windows with rooms behind them, all in one material: one draw call per piece of city. */
export function facadeMaterial(skins: Skins, pics: Pictures): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(), tiles = uniformArray(TILE, 'float');
  const fRough = property('float', 'fRough'), fMetal = property('float', 'fMetal'), fGlow = property('vec3', 'fGlow'), fNormal = property('vec3', 'fNormal');
  const roomPic = (uv: N, level: N): N => texture(pics.rooms, uv).level(level);

  m.colorNode = Fn(() => {
    const { P, Nm, T, grid: G, win: Wn, mat, kind, tint, lit, litF } = inputs(), albedo = vec3(0).toVar();
    const view = P.sub(cameraPosition).toVar(), dist = view.length().toVar(), V = view.div(dist).toVar(), up = abs(Nm.y).greaterThan(0.7);
    const at = select(up, P.xz, vec2(dot(P, T), P.y)).toVar(), wide = fwidth(at).toVar();
    fRough.assign(0.9); fMetal.assign(0); fGlow.assign(vec3(0)); fNormal.assign(Nm);

    If(kind.lessThan(0.5), () => {
      // ---- stone, brick, metal ----
      const layer = int(mat.x.mul(255).add(0.5)).toVar(), panel = mat.x.mul(255).greaterThan(9.5), local = vec2(at.x.sub(G.z), at.y.sub(G.w)).toVar();
      const uv = select(panel, local.div(G.xy.max(0.01)), at.div(tiles.element(layer))).toVar();
      const c = texture(skins.color, uv).depth(layer).toVar(), r = texture(skins.relief, uv).depth(layer).toVar(), g = texture(skins.color, at.div(TILE[LAYER_OF.grime])).depth(int(LAYER_OF.grime)).toVar();
      const own = tint.rgb.mul(tint.rgb), body = mix(vec3(0.27, 0.25, 0.225), own, c.a).mul(c.rgb).mul(2).mul(g.g.mul(0.72).add(0.62)).toVar();
      // Dirt: thin runs everywhere, heavy ones under window sills, soot where the rain never comes.
      const runs = smoothstep(0.42, 0.78, g.r).toVar(), dirt = runs.mul(0.20).add(tint.a.oneMinus().mul(0.35)).toVar();
      If(G.x.greaterThan(0).and(panel.not()), () => {
        const f = local.sub(floor(local.div(G.xy)).mul(G.xy)), x = abs(f.x.sub(G.x.mul(0.5))), below = Wn.y.sub(f.y), end = smoothstep(0.16, 0.0, abs(x.sub(Wn.x.mul(0.5))));
        const fall = step(0, below).mul(exp(below.mul(-1.5))), above = f.y.sub(Wn.y.add(Wn.z)), soot = step(0, above).mul(exp(above.mul(-3.5)));
        dirt.addAssign(smoothstep(Wn.x.mul(0.5).add(0.1), Wn.x.mul(0.5).sub(0.05), x).mul(fall.mul(runs.mul(0.75).add(0.18)).add(soot.mul(0.18)))); dirt.addAssign(end.mul(fall).mul(runs.mul(0.5).add(0.25)));
      });
      body.mulAssign(mix(vec3(1), vec3(0.30, 0.27, 0.25), dirt.clamp(0, 0.85).mul(select(up, float(0.3), float(1)))));
      // The foot of a wall is dark and shiny with rain.
      const wet = smoothstep(1.5, 0.05, P.y.add(g.g.sub(0.5).mul(1.7))).mul(select(up, float(0.6), float(1))).toVar();
      body.mulAssign(wet.mul(-0.42).add(1)); albedo.assign(body);
      fRough.assign(mix(r.b.mul(mat.y).mul(1.1), float(0.34), wet.mul(0.75)).clamp(0.06, 1)); fMetal.assign(mat.z);
      const slope = r.rg.mul(2).sub(1).mul(smoothstep(130, 20, dist)).toVar(), across = select(up, vec3(1, 0, 0), T), along = select(up, vec3(0, 0, 1), vec3(0, 1, 0));
      fNormal.assign(Nm.add(across.mul(slope.x)).add(along.mul(slope.y)).normalize());
      const open = tint.a.mul(tint.a);
      fGlow.assign(caught(body).mul(cityGlow(P, Nm).mul(open).add(lit.rgb.mul(lit.a).mul(lit.a).mul(2.4).mul(open.mul(0.6).add(0.4)))));
    }).ElseIf(kind.lessThan(1.5), () => {
      // ---- glass, and the room behind it ----
      const local = vec2(at.x.sub(G.z), at.y.sub(G.w)).toVar(), cell = floor(local.div(G.xy)).toVar(), f = local.sub(cell.mul(G.xy)).toVar(), sort = Wn.w.div(0.02).add(0.5).floor().toVar();
      const span = mat.x.mul(255).round().max(1).toVar(), office = step(1.5, sort).toVar(), curtain = sort.equal(float(WINDOW.curtain)).toVar(), seed = litF.y.mul(255).add(1).toVar(), room = floor(cell.x.div(span)).toVar();
      const own = tint.rgb.mul(tint.rgb).toVar(), x = f.x.sub(G.x.mul(0.5)).toVar(), y = f.y.sub(Wn.y).toVar(), ow = Wn.x, oh = Wn.z, blur = max(wide.x, wide.y).toVar();
      const light = roomLight(room, cell.y, seed, litF.x, litF.z, office).toVar(), tone = lampColor(light.y).toVar(), power = light.x.mul(litF.w).mul(2).toVar(), pick = hash2(cell.add(seed.mul(1.31))).toVar(), pick2 = hash2(cell.yx.mul(1.7).add(seed.mul(2.3))).toVar();
      const close = smoothstep(0.11, 0.035, blur).toVar(), glass = vec3(0).toVar(), cloth = float(0).toVar();
      // Curtains, a roller blind, slats: they glow from behind and hide the room, near or far.
      const home = office.oneMinus(), sy = y.div(oh).clamp(0, 1), e1 = wide.y.div(oh).max(0.01).toVar(), e2 = wide.x.div(ow).mul(2).max(0.05).toVar();
      const rolled = smoothstep(e1.negate(), e1, sy.sub(pick.y.mul(-0.75).add(0.8))).mul(step(pick.x, 0.27)).mul(home).toVar(), hung = smoothstep(0, e2, abs(x).div(ow.mul(0.5)).sub(pick.y.mul(0.5).add(0.38)).add(sy.mul(sy).mul(0.16))).mul(step(0.27, pick.x)).mul(step(pick.x, 0.66)).mul(home).toVar(), slat = step(pick.x, 0.34).mul(office).mul(smoothstep(e1.negate(), e1, sy.sub(pick.y.mul(-0.9).add(0.9)))).toVar();
      // From far away a window is one patch of light, brighter towards the ceiling.
      const patch = tone.mul(power).mul(sy.mul(0.50).add(0.26)).mul(select(office.greaterThan(0.5), float(1), pick2.x.mul(0.7).add(0.55))).mul(rolled.mul(0.42).add(hung.mul(0.5)).add(slat.mul(0.4)).oneMinus()).toVar(); glass.assign(patch);
      If(close.greaterThan(0.01), () => {
        const d = vec3(dot(V, T), V.y, dot(V, Nm).negate().max(0.04)).toVar(); d.assign(select(abs(d).lessThan(1e-3), vec3(1e-3), d));
        const wideR = span.mul(G.x), high = G.y.sub(0.32), deep = mix(float(3.6), float(6.5), office), o = vec3(local.x.sub(room.mul(wideR)), f.y, 0).toVar();
        const tx = select(d.x.greaterThan(0), wideR, float(0)).sub(o.x).div(d.x), ty = select(d.y.greaterThan(0), high.max(o.y), float(0)).sub(o.y).div(d.y), tz = deep.div(d.z), t = min(tx, min(ty, tz)).toVar(), p = o.add(d.mul(t)).toVar();
        const lod = dist.mul(pixel()).mul(110).max(1).log2().clamp(0, 5).toVar(), kindOf = floor(light.z.mul(7.99)).add(office.oneMinus().mul(8)).toVar(), col = vec3(0).toVar();
        // A lamp somewhere in the room for homes, rows of tubes for offices.
        const lampAt = vec3(wideR.mul(pick2.x.mul(0.6).add(0.2)), high.sub(0.75), deep.mul(0.55)), near = p.sub(lampAt).length(), soft = mix(float(1.55).div(near.mul(near).mul(0.45).add(1)).add(0.16), float(0.9), office);
        If(t.equal(tz), () => { const q = vec2(p.x.div(wideR), p.y.div(high).oneMinus()).clamp(0.01, 0.99), i = kindOf; col.assign(roomPic(vec2(mod(i, 4).add(q.x), floor(i.div(4)).mul(0.5).add(q.y.mul(0.5))).div(4), lod).rgb.mul(1.15)); })
          .ElseIf(t.equal(ty), () => { const tube = smoothstep(0.17, 0.13, abs(mod(p.z, 1.9).sub(0.95))).mul(smoothstep(0.64, 0.58, abs(mod(p.x, 2.0).sub(1.0)))); col.assign(select(d.y.greaterThan(0), vec3(0.34).add(tube.mul(office).mul(3.2)), mix(vec3(0.20, 0.12, 0.07), vec3(0.13, 0.13, 0.14), office))); })
          .Else(() => { const wall = hash1(vec2(room.add(seed), cell.y.add(3.3))); col.assign(mix(mix(vec3(0.55, 0.42, 0.28), vec3(0.34, 0.36, 0.33), wall), vec3(0.52, 0.53, 0.50), office).mul(p.z.div(deep).mul(-0.35).add(1))); });
        // Corners are darker, so the box of the room can be read.
        const wx = min(p.x, wideR.sub(p.x)), wy = min(p.y, high.sub(p.y)), wz = deep.sub(p.z), corner = max(min(wx, wy), min(max(wx, wy), wz)).max(0); col.mulAssign(soft.mul(exp(corner.mul(-2.4)).mul(-0.5).add(1)));
        // Somebody, a plant, a desk, a lamp: a flat picture standing in the room.
        const who = floor(pick2.y.mul(31.99)), stand = mix(float(1.1), float(1.7), pick.y), tc = stand.div(d.z), pc = o.add(d.mul(tc)), s = ROOM.card.s, cx = pc.x.sub(wideR.mul(pick2.x.mul(0.5).add(0.25))).div(s).add(0.5), cy = pc.y.div(s).oneMinus();
        If(tc.lessThan(t).and(cx.greaterThan(0.02)).and(cx.lessThan(0.98)).and(cy.greaterThan(0.02)).and(cy.lessThan(0.99)).and(light.z.greaterThan(0.25)), () => { const a = roomPic(vec2(mod(who, 8).add(cx).div(8), floor(who.div(8)).add(cy).div(8).add(0.5)), lod); col.assign(col.mul(a.a.oneMinus()).add(a.rgb.mul(soft.mul(0.6).add(0.4)))); });
        const inside = col.mul(tone).mul(power).toVar();
        // A television in a dark room.
        const tv = step(hash1(vec2(room.add(seed.mul(9.1)), cell.y.add(0.7))), 0.05).mul(office.oneMinus()).mul(step(light.x, 0.001)), flick = sin(clock.mul(7).add(cell.x.mul(9))).mul(0.12).add(sin(clock.mul(17.3).add(cell.y.mul(5))).mul(0.10)).add(hash1(vec2(floor(clock.mul(1.7)), cell.x.add(cell.y))).mul(0.5)).add(0.4);
        inside.addAssign(vec3(0.20, 0.34, 0.62).mul(tv).mul(flick).mul(p.y.mul(0.2).add(0.4)));
        const fold = sin(x.mul(72).add(sin(x.mul(23)).mul(2))).mul(0.3).add(0.7), slats = smoothstep(0.30, 0.42, abs(fract(y.mul(18)).sub(0.5))).mul(close).mul(0.55); cloth.assign(max(max(rolled, hung), slat.mul(0.8)));
        inside.assign(mix(inside, tone.mul(power).mul(vec3(0.95, 0.80, 0.58)).mul(sy.mul(0.20).add(0.30)), rolled)); inside.assign(mix(inside, tone.mul(power).mul(vec3(0.9, 0.68, 0.48)).mul(0.36).mul(fold), hung)); inside.assign(mix(inside, tone.mul(power).mul(0.45).mul(slats.oneMinus()), slat.mul(0.85)));
        glass.assign(mix(patch, inside, close));
      });
      // Frames and bars. Lines thinner than a pixel become a little shade instead of a shimmer.
      const ex = ow.mul(0.5).sub(abs(x)), ey = min(y, oh.sub(y)), bar = (e: N, w: N, soft: N): N => smoothstep(float(w).add(soft), float(w).sub(soft), e).mul(float(w).div(soft.add(w)).clamp(0, 1).pow(0.5));
      const sx = wide.x.mul(0.6).add(0.004), sy2 = wide.y.mul(0.6).add(0.004), wideWin = step(1.55, ow);
      const sash = max(max(bar(ex, 0.055, sx), bar(ey, 0.06, sy2)), max(bar(abs(y.sub(oh.mul(0.5))), 0.026, sy2), bar(abs(x), 0.06, sx).mul(wideWin)));
      const third = abs(mod(x.add(ow.mul(0.5)), ow.div(3)).sub(ow.div(6))).negate().add(ow.div(6)), rows = oh.div(3), up3 = abs(mod(y, rows).sub(rows.mul(0.5))).negate().add(rows.mul(0.5)), loft = max(max(bar(ex, 0.07, sx), bar(ey, 0.08, sy2)), max(bar(third, 0.022, sx), bar(up3, 0.02, sy2)));
      const plain = max(max(bar(ex, 0.05, sx), bar(ey, 0.055, sy2)), max(bar(abs(x), 0.032, sx).mul(wideWin), bar(abs(y.sub(oh.mul(0.74))), 0.024, sy2)));
      const frame = select(sort.lessThan(0.5), sash, select(sort.lessThan(1.5), loft, select(curtain, float(0), plain))).toVar();
      // The opaque panel of a curtain wall that hides the floor.
      const panel = select(curtain, max(smoothstep(sy2.negate(), sy2, y.negate()), smoothstep(sy2.negate(), sy2, y.sub(oh))), float(0)).toVar();
      // Far off, single windows melt into the average of the wall.
      const blend = smoothstep(0.28, 0.85, max(wide.x.div(G.x), wide.y.div(G.y))), mean = lampColor(litF.z).mul(litF.x).mul(litF.w).mul(0.72);
      glass.assign(mix(glass.mul(max(frame, panel).oneMinus()), mean.mul(select(curtain, oh.div(G.y), float(0.85))), blend));
      // No two panes sit quite in line, so what they reflect breaks from one to the next.
      const tilt = hash2(cell.add(vec2(3.7, seed))).sub(0.5).mul(mix(float(0.016), float(0.030), office)), wave = vec2(sin(at.y.mul(1.9).add(pick.x.mul(20))), sin(at.x.mul(1.6).add(pick.y.mul(20)))).mul(0.0022);
      fNormal.assign(Nm.add(T.mul(tilt.x.add(wave.x))).add(vec3(0, 1, 0).mul(tilt.y.add(wave.y))).normalize());
      const facing = dot(V, Nm).negate().clamp(0, 1), through = float(0.05).add(facing.oneMinus().pow(5).mul(0.95)).oneMinus();
      const solid = max(frame, panel.mul(0.75)).toVar();
      albedo.assign(mix(select(curtain, own.mul(0.55), vec3(0.018, 0.021, 0.022)).add(cloth.mul(vec3(0.17, 0.15, 0.12)).mul(close)), select(curtain, own.mul(0.8), own), solid));
      fMetal.assign(mix(mat.z, select(curtain, mat.z, float(0)), solid)); fRough.assign(mix(mat.y, select(curtain, mat.y.mul(1.6), float(0.5)), solid).clamp(0.04, 1));
      fGlow.assign(glass.mul(through).add(albedo.add(solid.mul(0.012)).mul(cityGlow(P, Nm)).mul(select(curtain, float(1), solid.mul(0.6).add(0.2)))));
    }).Else(() => { albedo.assign(vec3(0.02)); fRough.assign(0.5); fGlow.assign(lit.rgb.mul(lit.rgb).mul(lit.a).mul(lit.a).mul(40)); });
    return vec4(albedo, 1);
  })();
  m.roughnessNode = fRough; m.metalnessNode = fMetal; m.emissiveNode = fGlow; m.normalNode = cameraViewMatrix.mul(vec4(fNormal, 0)).xyz.normalize();
  m.envMapIntensity = 1; m.name = 'facade'; return m;
}

/** The same walls seen from far away or as a small reflection: no lamps, no rooms, only which windows are lit and how the wall catches the glow. */
export function farMaterial(o: { /** Lamplight on the lowest metres, which the real walls get from real lamps. */ street?: boolean } = {}): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial();
  m.colorNode = Fn(() => {
    const { P, Nm, T, grid: G, win: Wn, mat, kind, tint, lit, litF } = inputs(), out = vec3(0).toVar(), at = vec2(dot(P, T), P.y).toVar(), wide = fwidth(at).toVar(), own = tint.rgb.mul(tint.rgb).toVar();
    const lamp = o.street ? vec3(1.0, 0.62, 0.32).mul(exp(P.y.sub(3).abs().mul(-0.22)).mul(0.55)) : vec3(0);
    const wall = caught(own).mul(cityGlow(P, Nm).add(lamp).add(lit.rgb.mul(lit.a).mul(lit.a).mul(select(kind.lessThan(0.5), float(2.4), float(0))))).toVar();
    If(kind.lessThan(0.5), () => { out.assign(wall); }).ElseIf(kind.lessThan(1.5), () => {
      const local = vec2(at.x.sub(G.z), at.y.sub(G.w)), cell = floor(local.div(G.xy)).toVar(), f = local.sub(cell.mul(G.xy)), sort = Wn.w.div(0.02).add(0.5).floor(), span = mat.x.mul(255).round().max(1), office = step(1.5, sort), seed = litF.y.mul(255).add(1);
      const light = roomLight(floor(cell.x.div(span)), cell.y, seed, litF.x, litF.z, office), y = f.y.sub(Wn.y), inX = Wn.x.mul(0.5).sub(abs(f.x.sub(G.x.mul(0.5)))), inY = min(y, Wn.z.sub(y));
      const pane = smoothstep(wide.x.negate(), wide.x, inX.mul(2)).mul(smoothstep(wide.y.negate(), wide.y, inY.mul(2))), glow = lampColor(light.y).mul(light.x).mul(litF.w).mul(2).mul(y.div(Wn.z).clamp(0, 1).mul(0.45).add(0.34));
      const blend = smoothstep(0.28, 0.8, max(wide.x.div(G.x), wide.y.div(G.y))), share = Wn.x.mul(Wn.z).div(G.x.mul(G.y)).clamp(0, 1);
      out.assign(mix(mix(wall, glow.add(0.004), pane), wall.mul(share.oneMinus()).add(lampColor(litF.z).mul(litF.x).mul(litF.w).mul(0.8).mul(share)), blend));
    }).Else(() => { out.assign(lit.rgb.mul(lit.rgb).mul(lit.a).mul(lit.a).mul(40)); });
    return vec4(out, 1);
  })();
  m.name = 'facade far'; return m;
}

/** Floors of the shops, one colour per interior. */
const FLOORS = ['#8a8478', '#a8a498', '#3a2012', '#b8bab4', '#4a3020', '#7a7a70', '#4a3020', '#5a4434', '#c8ccc8', '#9a7a5c', '#b0aa9a', '#6a5038', '#8a7a64', '#a8a094', '#a08870', '#8a8680'];
/** What a sheet of glass on the ground floor does. */
export const PANE = { shop: 0, name: 1 } as const;

/**
 * Shop windows and the boards above them. Behind the glass three pictures hang one behind the other in a real room, so the
 * counter slides past the bottles as you drive by.
 */
export function shopMaterial(pics: Pictures): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(), floors = uniformArray(FLOORS.map((c) => new THREE.Color(c)), 'color'), fGlow = property('vec3', 'sGlow'), fRough = property('float', 'sRough');
  m.colorNode = Fn(() => {
    // aRoom: metres from the left end of the shop, height, depth. aShop: width, interior, seed, brightness. aPane: sort, ceiling height, room depth, name. aWall: which way the wall faces.
    const P = positionWorld, o = varying(attribute('aRoom', 'vec3')), S = flat('aShop', 'vec4'), K = flat('aPane', 'vec4'), W = flat('aWall', 'vec2'), T = vec3(W.y, 0, W.x.negate()), view = P.sub(cameraPosition).toVar(), dist = view.length().toVar(), V = view.div(dist).toVar(), albedo = vec3(0.02).toVar();
    fRough.assign(0.05); fGlow.assign(vec3(0));
    If(K.x.lessThan(0.5), () => {
      const d = vec3(dot(V, T), V.y, dot(V, vec3(W.x, 0, W.y)).negate().max(0.03)).toVar(); d.assign(select(abs(d).lessThan(1e-3), vec3(1e-3), d));
      const wide = S.x, high = K.y, deep = K.z, which = S.y, flip = step(0.5, fract(S.z.mul(7.13))).toVar(), lod = dist.mul(pixel()).mul(float(CARD.px).div(wide)).max(1).log2().add(-0.35).clamp(0, 5).toVar();
      const card = (layer: number, q: N): N => { const slot = which.mul(3).add(layer).toVar(), e = q.clamp(0.004, 0.996), a = vec2(mix(e.x, e.x.oneMinus(), flip), e.y); return texture(pics.shops, vec2(mod(slot, CARD.cols).add(a.x).mul(CARD.px), floor(slot.div(CARD.cols)).add(a.y).mul(CARD.py)).div(CARD.sheet)).level(lod); };
      const tx = select(d.x.greaterThan(0), wide, float(0)).sub(o.x).div(d.x), ty = select(d.y.greaterThan(0), high, float(0.02)).sub(o.y).div(d.y), tz = deep.sub(o.z).div(d.z), t = min(tx, min(ty, tz)).toVar(), p = o.add(d.mul(t)).toVar(), col = vec3(0).toVar(), away = p.z.div(deep).clamp(0, 1);
      If(t.equal(tz), () => { col.assign(card(0, vec2(p.x.div(wide), p.y.div(high).oneMinus())).rgb); })
        .ElseIf(t.equal(tx), () => { col.assign(card(0, vec2(p.z.div(wide).add(0.12), p.y.div(high).oneMinus())).rgb.mul(0.62)); })
        .ElseIf(d.y.lessThan(0), () => { const tile = fract(p.xz.div(0.5)), chk = mod(floor(p.x.div(0.5)).add(floor(p.z.div(0.5))), 2), fl = floors.element(int(which.add(0.5))); col.assign(fl.mul(chk.mul(0.22).add(0.66)).mul(step(0.035, min(tile.x, tile.y)).mul(0.25).add(0.75)).mul(0.6).add(card(0, vec2(p.x.div(wide), away.mul(0.4).add(0.35))).rgb.mul(0.12))); })
        .Else(() => { const row = smoothstep(0.17, 0.12, abs(mod(p.z.add(0.5), 1.7).sub(0.85))).mul(smoothstep(0.62, 0.56, abs(mod(p.x, 1.8).sub(0.9)))), tubes = step(0.5, min(abs(which.sub(2)), min(abs(which.sub(6)), abs(which.sub(4))))).mul(step(which, 10.5)), spot = smoothstep(0.13, 0.09, vec2(mod(p.x, 1.5).sub(0.75), mod(p.z.add(0.4), 1.5).sub(0.75)).length()).mul(step(10.5, which)); col.assign(vec3(0.24, 0.215, 0.18).mul(tubes.mul(0.6).add(0.4)).mul(away.mul(-0.4).add(1)).add(vec3(1.9, 1.8, 1.6).mul(row).mul(tubes)).add(vec3(3.2, 2.7, 2.0).mul(spot))); });
      const hang = (layer: number, z: number): void => { If(o.z.lessThan(z - 0.02), () => { const q = o.add(d.mul(float(z).sub(o.z).div(d.z))); If(q.x.greaterThan(0).and(q.x.lessThan(wide)).and(q.y.greaterThan(0)).and(q.y.lessThan(high)), () => { const a = card(layer, vec2(q.x.div(wide), q.y.div(high).oneMinus())); col.assign(col.mul(a.a.oneMinus()).add(a.rgb)); }); }); };
      hang(1, 2.3); hang(2, 0.42);
      const facing = dot(V, normalGeometry.xyz.normalize()).negate().clamp(0, 1), through = float(0.05).add(facing.oneMinus().pow(5).mul(0.95)).oneMinus();
      const warm = mix(vec3(1.0, 0.80, 0.56), vec3(1.0, 0.93, 0.83), fract(S.z.mul(3.7)));
      fGlow.assign(col.mul(warm).mul(S.w).mul(through)); fRough.assign(0.045);
    }).Else(() => {
      const i = K.w, q = vec2(o.x, o.y.oneMinus()).clamp(0.003, 0.997), c = texture(pics.names, vec2(mod(i, NAME.cols).add(q.x).div(NAME.cols), floor(i.div(NAME.cols)).add(q.y).div(NAME.rows))).rgb;
      albedo.assign(c.mul(0.55)); fRough.assign(0.35); fGlow.assign(c.mul(S.w));
    });
    return vec4(albedo, 1);
  })();
  m.emissiveNode = fGlow; m.roughnessNode = fRough; m.metalnessNode = float(0); m.name = 'shops'; return m;
}
