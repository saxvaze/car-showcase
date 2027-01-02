import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from '../../core/bake';
import { hash2 } from '../../core/bake';
import { rng } from '../../core/math';
import { LAYER, type Kit } from '../../core/types';
import { BLOCKS, BOUNDS, PLAZA, WATER_X } from '../plan';
import { CELL, EDGES, onPavement, paveY, RAMPS, ring, THINGS } from './layout';
import { LIE, type GroundMaps } from './tar';
const { Fn, abs, attribute, cameraPosition, cameraViewMatrix, clamp, cos, dFdx, dFdy, float, floor, fract, int, ivec2, length, max, min, mix, positionWorld, property, round, sign, sin, smoothstep, step, texture, textureLoad, time, vec2, vec3, vec4 } = TSL as any;

/** Coverage of a painted stripe: its middle is at 0. Thin lines far away fade instead of flickering. */
const bar = (c: N, half: number, w: N): N => clamp(float(half).sub(abs(c)).div(w).add(0.5), 0, 1).mul(min(float(1), float(half * 2).div(w)));
const between = (c: N, a: number, b: number, w: N): N => bar(c.sub((a + b) / 2), (b - a) / 2, w);

/** Results one shader step hands to the others: the colour step works everything out, the rest only read. */
const share = (name: string) => ({ normal: property('vec3', name + 'N'), rough: property('float', name + 'R'), metal: property('float', name + 'M'), wet: property('float', name + 'W'), mirror: property('float', name + 'S'), glow: property('vec3', name + 'G') });

/** Water weakens a reflection the steeper one looks at it. On a film over black stones the eye makes up for that, so close to the camera we give some of it back. */
const steep = (): N => mix(float(1), float(3.4), smoothstep(0.08, 0.5, cameraPosition.sub(positionWorld).normalize().y));

function wetMaterial(kit: Kit, s: ReturnType<typeof share>, color: N): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial() as N; m.colorNode = color;
  // The mirror shows the lamps as they are. What they add themselves is only the wide shimmer round it, or a light box would burn a white spot into every puddle.
  m.roughnessNode = s.rough.max(0.29); m.metalnessNode = s.metal;
  m.normalNode = cameraViewMatrix.mul(vec4(s.normal, 0)).xyz.normalize();
  // The picture of the street is the only thing mirrored here: the still surroundings would light it twice.
  m.envNode = vec3(0); m.emissiveNode = kit.mirror.at(s.mirror, s.normal).mul(s.wet).mul(steep()).add(s.glow);
  return m;
}

/** What the marks in the road (lids, patches, lettering) do at a point. */
function marks(g: GroundMaps, P: N, dx: N, dy: N) {
  const at = ivec2(floor(P.div(CELL))).sub(ivec2(...g.idFrom)).toVar(), raw = textureLoad(g.ids, at.clamp(ivec2(0), ivec2(g.idSize[0] - 1, g.idSize[1] - 1)), int(0)).toVar();
  const id = int(raw.x.mul(255).add(0.5)).add(int(raw.y.mul(255).add(0.5)).mul(256)).toVar(), col = id.mod(int(256)), row = id.div(int(256)).mul(3).toVar(), a = textureLoad(g.list, ivec2(col, row), int(0)).toVar(), b = textureLoad(g.list, ivec2(col, row.add(1)), int(0)).toVar(), c = textureLoad(g.list, ivec2(col, row.add(2)), int(0)).toVar();
  // Right and forward of the mark, seen from above.
  const right = vec2(a.z, a.w.negate()).toVar(), ahead = vec2(a.w.negate(), a.z.negate()).toVar(), d = P.sub(a.xy).toVar(), turn = (v: N) => vec2(v.dot(right).mul(b.y), v.dot(ahead).mul(b.z).negate()), local = turn(d).toVar(), inside = step(local.x.abs(), 0.496).mul(step(local.y.abs(), 0.496)).mul(step(0.5, float(id))).toVar();
  const t = b.x.add(0.5).floor(), cell = vec2(t.mod(4), t.div(4).floor()), uv = local.add(0.5).add(cell).div(4), gx = turn(dx).div(4), gy = turn(dy).div(4), n = texture(g.marksN, uv).grad(gx, gy).toVar(), m = texture(g.marksM, uv).grad(gx, gy).toVar(), tilt = n.xy.mul(2).sub(1).toVar();
  return { cover: n.z.mul(inside).mul(b.w).toVar(), height: n.w, tilt: right.mul(tilt.x).sub(ahead.mul(tilt.y)).toVar(), tone: m.x, rough: m.y, metal: m.z, tint: c.xyz, paint: c.w };
}

/** Wet New York tarmac. All lines are worked out from the plan, so they are sharp at any distance. */
function roadMaterial(kit: Kit, g: GroundMaps) {
  const s = share('road');
  return wetMaterial(kit, s, Fn(() => {
    const P = positionWorld.xz.toVar(), dx = dFdx(P).toVar(), dy = dFdy(P).toVar(), w = vec2(dx.x.abs().add(dy.x.abs()), dx.y.abs().add(dy.y.abs())).max(1e-4).toVar();
    // Metres from the nearest avenue and the nearest street, and from the kerb.
    const col = round(P.x.add(180).div(120)).toVar(), row = round(P.y.add(240).div(120)).toVar(), X = P.x.add(180).sub(col.mul(120)).toVar(), Z = P.y.add(240).sub(row.mul(120)).toVar(), aX = X.abs().toVar(), aZ = Z.abs().toVar();
    const kerb = min(length(vec2(max(float(15).sub(aX), 0), max(float(11.5).sub(aZ), 0))).sub(5), min(min(P.x.sub(BOUNDS.x0), float(BOUNDS.x1).sub(P.x)), min(P.y.sub(BOUNDS.z0), float(BOUNDS.z1).sub(P.y)))).toVar();
    const inAv = step(aX, 10).toVar(), inSt = step(aZ, 6.5).mul(inAv.oneMinus()).toVar();

    const near = texture(g.tar, P.div(1.9)).toVar(), turned = vec2(P.x.mul(0.82).add(P.y.mul(0.57)), P.y.mul(0.82).sub(P.x.mul(0.57))), second = texture(g.tar, turned.div(3.1)).toVar(), worn = texture(g.wear, P.div(9)).toVar(), worn2 = texture(g.wear, turned.div(23.7).add(0.31)).toVar(), lie = texture(g.lie, P.sub(vec2(LIE.x, LIE.z)).div(vec2(LIE.w, LIE.d))).toVar();
    const mark = marks(g, P, dx, dy);

    // Two wheel tracks per lane, polished by years of tyres.
    const track = (off: N, lane: number) => off.sub(lane).abs().sub(0.78).div(0.34).pow(2).negate().exp(), tracks = max(max(track(aX, 1.8), track(aX, 5.4)).mul(inAv), track(aZ, 2).mul(inSt)).mul(smoothstep(0, 0.4, kerb)).toVar();

    // ---- paint ----
    const dash = (along: N, gap: number, on: number, ww: N) => bar(fract(along.div(gap)).sub(0.5).mul(gap), on / 2, ww), side = sign(X.mul(Z)), bus = max(step(0.5, col).mul(step(col, 1.5)).mul(step(0, X)), step(1.5, col).mul(step(col, 2.5)).mul(step(X, 0))).toVar(), open = step(11.42, aZ).toVar(), openSt = step(14.88, aX).toVar();
    const yellow = bar(aX.sub(0.14), 0.055, w.x).mul(open).add(bar(aZ.sub(0.13), 0.05, w.y).mul(openSt).mul(inAv.oneMinus())).toVar();
    const white = bar(aX.sub(3.6), 0.06, w.x).mul(mix(dash(aZ.sub(12), 9, 3, w.y), float(1), bus)).mul(open)
      .add(bar(aX.sub(3.84), 0.06, w.x).mul(bus).mul(open)).add(bar(aX.sub(7.45), 0.05, w.x).mul(step(16, aZ)))
      .add(between(aZ, 11.44, 11.88, w.y).mul(between(aX, 0.3, 7.4, w.x)).mul(step(0, side)))
      .add(bar(fract(X.div(1.12)).sub(0.5).mul(1.12), 0.28, w.x).mul(between(aZ, 7.5, 10.7, w.y)).mul(step(aX, 10.9)))
      .add(bar(aZ.sub(4.05), 0.05, w.y).mul(step(18, aX)).mul(inAv.oneMinus()))
      .add(between(aX, 14.9, 15.34, w.x).mul(between(aZ, 0.3, 4, w.y)).mul(step(side, 0)))
      .add(bar(fract(Z.div(1.08)).sub(0.5).mul(1.08), 0.27, w.y).mul(between(aX, 11, 14.2, w.x)).mul(step(aZ, 7.3))).clamp(0, 1).toVar();
    // Tyres rub the paint off the tops of the stones first.
    const chips = texture(g.wear, turned.div(2.7).add(0.13)).y, rub = chips.mul(0.42).add(near.z.oneMinus().mul(0.34)).add(worn2.x.mul(0.3)).add(0.1).sub(tracks.mul(0.2)).toVar(), kept = smoothstep(0.38, 0.56, rub).mul(0.9).toVar();
    const mPaint = mark.cover.mul(mark.paint).toVar(), iron = mark.cover.mul(mark.paint.oneMinus()).toVar(), paint = max(max(yellow, white).mul(iron.oneMinus()), mPaint).mul(kept).toVar(), ink = mix(mix(vec3(0.44, 0.43, 0.40), vec3(0.50, 0.27, 0.035), step(white, yellow)), mark.tint, step(0.01, mPaint)).mul(worn.w.mul(0.5).add(0.72));

    // ---- water: it lies in the dips, along the kerb and in the tracks ----
    const gutter = smoothstep(2.1, 0.1, kerb), stand = smoothstep(0.5, 0, iron), crown = aX.sub(3.6).abs().div(0.7).pow(2).negate().exp().mul(inAv), deep = lie.x.mul(0.86).add(gutter.mul(0.32)).add(tracks.mul(0.17)).sub(crown.mul(0.07)).add(worn.x.sub(0.5).mul(0.36)).add(worn2.x.sub(0.5).mul(0.3)).sub(near.z.mul(0.06)).add(0.05).toVar();
    const pool = smoothstep(0.62, 0.78, deep).mul(mix(float(0.25), float(1), stand)).toVar(), film = smoothstep(0.2, 0.52, deep).toVar(), damp = smoothstep(0.02, 0.36, deep.add(lie.z.oneMinus().mul(0.3)).sub(0.08)).toVar();

    // ---- the tarmac itself ----
    const crack = worn.z.mul(smoothstep(0.45, 0.62, lie.w)).toVar(), seam = bar(aX.sub(3.63).add(worn2.x.sub(0.5).mul(0.12)), 0.011, w.x).mul(inAv).mul(smoothstep(0.35, 0.55, lie.w)).toVar();
    const stones = mix(near.w, second.w, 0.4), grey = mix(float(0.034), float(0.070), lie.y).mul(stones.mul(0.85).add(0.55)).mul(near.z.mul(0.55).add(0.62)).mul(tracks.mul(0.14).add(1)).mul(worn.w.mul(0.5).add(0.75)).toVar();
    const base = mix(vec3(0.95, 1, 1.07).mul(grey), vec3(0.012), max(crack, seam).mul(0.85)).toVar();
    base.assign(mix(base, mark.tint.mul(mark.tone.mul(mark.tone)).mul(0.85), iron));
    // Water fills the gaps between the stones, so the light goes in and does not come out: wet is dark.
    base.mulAssign(mix(float(1), float(0.5), max(film, damp.mul(0.5)))); base.assign(mix(base, ink, paint)); base.mulAssign(mix(float(1), float(0.6), pool)); base.mulAssign(mix(float(0.55), float(1), smoothstep(0, 0.35, kerb)));

    const bump = near.xy.mul(2).sub(1).add(second.xy.mul(2).sub(1).mul(0.55)).mul(mix(float(0.7), float(0.24), film)).mul(iron.mul(0.75).oneMinus()).add(mark.tilt.mul(0.9).mul(iron)).mul(pool.oneMinus()).mul(paint.mul(0.45).oneMinus()).toVar();
    // The faintest shiver, so that a pool is water and not glass.
    const t = time.mul(0.6), swell = vec2(sin(P.x.mul(7.1).add(P.y.mul(3.7)).add(t)), cos(P.y.mul(6.3).sub(P.x.mul(4.4)).sub(t.mul(1.2)))).mul(0.0022).add(worn2.w.sub(0.5).mul(0.006));
    s.normal.assign(vec3(bump.x.add(swell.x.mul(pool)), 1, bump.y.add(swell.y.mul(pool))).normalize());
    const dry = mix(float(0.86), float(0.7), tracks), wet = mix(dry, float(0.46), damp).toVar(); wet.assign(mix(wet, float(0.25), film)); wet.assign(mix(wet, mix(mark.rough, mark.rough.mul(0.62), film), iron)); wet.assign(mix(wet, wet.mul(0.86), paint)); wet.assign(mix(wet, float(0.24), max(crack, seam).mul(0.7)));
    s.rough.assign(mix(wet, float(0.11), pool)); s.metal.assign(mark.metal.mul(iron).mul(pool.oneMinus()));
    // How much of the street is mirrored: a little on dry stones, nearly all of it in a pool.
    s.mirror.assign(mix(mix(mix(float(0.46), float(0.34), damp), float(0.2), film), float(0.02), pool)); s.wet.assign(mix(mix(mix(float(0.22), float(0.85), damp), float(1.4), film), float(1.1), pool).mul(mix(float(1), float(1.5), mark.metal.mul(iron))));
    s.glow.assign(vec3(0));
    return vec4(base, 1);
  })());
}

/** Concrete flags with tooled joints, some newer than others, all a little out of level. `fine` lays the Square, `hex` the promenade. */
function paveMaterial(kit: Kit, g: GroundMaps, kind: 'flags' | 'fine' | 'hex') {
  const s = share(kind);
  return wetMaterial(kit, s, Fn(() => {
    const P = positionWorld.xz.toVar(), flag = attribute('flag', 'vec3').toVar(), behind = flag.z, dx = dFdx(P), dy = dFdy(P), w = max(dx.abs().add(dy.abs()).x, dx.abs().add(dy.abs()).y).max(1e-4).toVar();
    const slab = texture(g.slab, P.div(2.4)).toVar(), wide = texture(g.wear, P.div(13.3).add(0.17)).toVar(), lie = texture(g.lie, P.sub(vec2(LIE.x, LIE.z)).div(vec2(LIE.w, LIE.d))).toVar();
    let id: N, gap: N, joint: N; const glow = vec3(0).toVar(), extra = float(1).toVar();
    if (kind === 'hex') {
      // Hexagonal blocks of tarmac, as along every park in the city.
      const size = 0.2, q = P.div(size), r = vec2(1, 1.7320508), h = r.mul(0.5), a = q.sub(r.mul(floor(q.div(r)))).sub(h).toVar(), k = q.add(h), b = k.sub(r.mul(floor(k.div(r)))).sub(h).toVar(), c = a.dot(a).lessThan(b.dot(b)).select(a, b).toVar();
      id = q.sub(c).mul(2).round(); const m = c.abs(); gap = float(0.5).sub(max(m.x, m.dot(vec2(0.5, 0.8660254)))).mul(size).toVar(); joint = bar(gap, 0.004, w).toVar();
    } else if (kind === 'fine') {
      // Granite in running bond, long bands of darker stone, and lines of light let into it.
      const size = vec2(1.2, 0.6), line = floor(P.y.div(size.y)), q = vec2(P.x.div(size.x).add(line.mod(2).mul(0.5)), P.y.div(size.y)); id = floor(q).toVar(); const f = fract(q), e = min(f, f.oneMinus()).mul(size); gap = min(e.x, e.y).toVar(); joint = bar(gap, 0.0025, w).toVar();
      extra.assign(mix(float(1), float(0.42), step(0.72, fract(P.x.add(P.y.mul(0)).div(9.6)))));
      const lights = (c: N, along: N, ww: N) => { const n = floor(c.div(9.6)), run = fract(along.div(31).sub(time.mul(0.045)).add(n.mul(0.37))), pulse = smoothstep(0.0, 0.5, run).mul(smoothstep(1, 0.86, run)); return bar(c.sub(n.add(0.5).mul(9.6)), 0.022, ww).mul(pulse.mul(1.7).add(0.22)); };
      const free = smoothstep(7.2, 7.4, behind), u = P.x.add(P.y).mul(0.70710678), v = P.x.sub(P.y).mul(0.70710678); glow.assign(vec3(1, 0.82, 0.58).mul(lights(u, v, w).add(lights(v, u, w))).mul(free).mul(2.1));
    } else { id = floor(flag.xy).toVar(); const f = fract(flag.xy), e = min(f, f.oneMinus()).mul(1.5); gap = min(e.x, e.y).toVar(); joint = bar(gap, 0.0055, w).toVar(); }
    const h = hash2(id.add(kind === 'hex' ? 900 : 300)).toVar(), h2 = hash2(id.add(1300)).toVar();
    const tone = kind === 'hex' ? h.x.mul(0.03).add(0.052) : kind === 'fine' ? h.x.mul(0.05).add(0.125).mul(extra) : mix(h.x.mul(0.07).add(0.115), float(0.235), step(0.93, h2.x));
    const dirt = slab.z.mul(0.6).add(wide.w.mul(0.5)).toVar(), gum = kind === 'hex' ? float(0) : slab.w.mul(kind === 'fine' ? 0.25 : 0.62).toVar(), split = kind === 'flags' ? wide.z.mul(step(0.62, h2.y)).toVar() : float(0);
    const base = mix(vec3(1.03, 1, 0.94), vec3(0.94, 0.98, 1.05), h2.y).mul(tone).mul(dirt.mul(0.75).add(0.5)).toVar(); base.mulAssign(smoothstep(0, kind === 'flags' ? 0.09 : 0.03, gap).mul(0.22).add(0.78)); base.assign(mix(base, vec3(0.014), joint.mul(0.8))); base.mulAssign(gum.mul(0.72).oneMinus()); base.mulAssign(split.mul(0.6).oneMinus());

    // Wet near the kerb and in the hollows, drying in patches further in; every flag holds the water differently.
    const deep = lie.x.mul(0.6).add(lie.z.oneMinus().mul(0.42)).add(wide.x.sub(0.5).mul(0.5)).add(h.y.sub(0.5).mul(kind === 'hex' ? 0.08 : 0.2)).add(smoothstep(1.6, 0, behind).mul(0.1)).sub(joint.mul(0.1)).toVar(), pool = smoothstep(0.71, 0.84, deep).mul(kind === 'hex' ? 0.6 : 0.9).toVar(), film = smoothstep(0.22, 0.6, deep).toVar();
    base.mulAssign(mix(float(1), float(0.56), film)); base.mulAssign(mix(float(1), float(0.5), pool));
    const tilt = vec2(h.x, h2.x).sub(0.5).mul(kind === 'hex' ? 0.03 : kind === 'fine' ? 0.007 : 0.016), fineBump = slab.xy.mul(2).sub(1).mul(kind === 'fine' ? 0.18 : 0.5).mul(film.mul(0.45).oneMinus());
    const n2 = tilt.add(fineBump).mul(pool.mul(0.94).oneMinus()); s.normal.assign(vec3(n2.x, 1, n2.y).normalize());
    s.rough.assign(mix(mix(float(kind === 'fine' ? 0.5 : 0.88), float(kind === 'fine' ? 0.22 : 0.34), film), float(0.12), pool)); s.metal.assign(0);
    s.mirror.assign(mix(mix(float(0.44), float(kind === 'fine' ? 0.2 : 0.27), film), float(0.05), pool)); s.wet.assign(mix(mix(float(kind === 'fine' ? 0.5 : 0.2), float(kind === 'fine' ? 1.1 : 0.95), film), float(1), pool).mul(joint.mul(0.8).oneMinus()));
    s.glow.assign(glow);
    return vec4(base, 1);
  })());
}

/** Granite kerbs: split faces, a rounded edge polished by tyres and soles. Seen in the pools, so it is not wet glass itself. */
function kerbMaterial(g: GroundMaps) {
  const m = new THREE.MeshStandardNodeMaterial() as N, f = attribute('flag', 'vec3'), stone = floor(f.x.div(1.9)), h = hash2(vec2(stone, f.z.floor())), P = positionWorld, on = vec2(P.x.add(P.y), P.z.add(P.y)), speck = texture(g.tar, on.div(1.1)), stain = texture(g.wear, on.div(4.3));
  const e = fract(f.x.div(1.9)), joint = smoothstep(0.016, 0.006, min(e, e.oneMinus()).mul(1.9)), low = smoothstep(0.1, 0, positionWorld.y), chip = smoothstep(0.52, 0.72, stain.y).mul(0.4);
  m.colorNode = vec4(vec3(0.97, 0.99, 1).mul(h.x.mul(0.05).add(0.062)).mul(speck.w.mul(1.1).add(0.35)).mul(stain.w.mul(0.8).add(0.45)).mul(chip.add(1)).mul(joint.mul(0.88).oneMinus()).mul(low.mul(0.5).oneMinus()), 1);
  m.roughnessNode = mix(float(0.62), float(0.3), low.mul(0.6).add(stain.x.mul(0.4))).clamp(0.2, 1); m.metalnessNode = float(0);
  return m;
}

/** Joins outlines of one block into a surface. `rows`: metres behind the kerb, and height above the pavement there. */
class Sheet {
  pos: number[] = []; nor: number[] = []; flag: number[] = []; idx: number[] = [];
  sweep(id: string, rows: { d: number; y: (x: number, z: number) => number; n: [number, number] }[], flag: (x: number, z: number, s: number, d: number, row: number) => [number, number, number]) {
    const from = this.pos.length / 3, first = this.idx.length; let n = 0, closed = false;
    for (const [i, r] of rows.entries()) { const o = ring(id, r.d); closed = o.closed; n = o.points.length + (closed ? 1 : 0); let s = 0; for (let k = 0; k < n; k++) { const p = o.points[k % o.points.length], q = o.points[(k + o.points.length - 1) % o.points.length]; if (k) s += Math.hypot(p.x - q.x, p.z - q.z); this.pos.push(p.x, r.y(p.x, p.z), p.z); this.nor.push(p.nx * r.n[0], r.n[1], p.nz * r.n[0]); this.flag.push(...flag(p.x, p.z, s, r.d, i)); } }
    for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < n - 1; k++) { const a = from + i * n + k, b = a + 1, c = a + n, d = c + 1; this.idx.push(a, b, d, a, d, c); }
    // At the edges of the map the outline may run the other way round: the surface must still look up.
    const [a, b, c] = this.idx.slice(-3), P = this.pos, u = (i: number, j: number, k: number) => P[i * 3 + k] - P[j * 3 + k]; if (u(b, a, 2) * u(c, a, 0) - u(b, a, 0) * u(c, a, 2) < 0) for (let i = first; i < this.idx.length; i += 3) [this.idx[i + 1], this.idx[i + 2]] = [this.idx[i + 2], this.idx[i + 1]];
  }
  rect(x0: number, z0: number, x1: number, z1: number, y: number, flag: (x: number, z: number) => [number, number, number]) { const f = this.pos.length / 3; for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) { this.pos.push(x, y, z); this.nor.push(0, 1, 0); this.flag.push(...flag(x, z)); } this.idx.push(f, f + 2, f + 1, f + 1, f + 2, f + 3); }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('flag', new THREE.Float32BufferAttribute(this.flag, 3)); g.setIndex(this.idx); g.computeBoundingSphere(); return g; }
}

/** Iron and steel let into the pavement: warning plates at the zebras, cellar hatches, gratings, tree pits. One sheet, drawn here. */
function plateSheet(): THREE.CanvasTexture[] {
  const T = 256, mk = () => { const c = document.createElement('canvas'); c.width = T * 2; c.height = T * 2; return c.getContext('2d')!; }, A = mk(), B = mk(), r = rng(3), on = (i: number, f: (g: CanvasRenderingContext2D, a: boolean) => void) => { for (const [g, a] of [[A, true], [B, false]] as const) { g.save(); g.translate((i % 2) * T, Math.floor(i / 2) * T); g.beginPath(); g.rect(0, 0, T, T); g.clip(); f(g, a); g.restore(); } };
  // B holds height, roughness, metal.
  on(0, (g, a) => { g.fillStyle = a ? '#b98a1c' : 'rgb(110,150,0)'; g.fillRect(0, 0, T, T); for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { const x = 16 + i * 32, y = 16 + j * 32, f = g.createRadialGradient(x - (a ? 2 : 0), y - (a ? 2 : 0), 2, x, y, 11); f.addColorStop(0, a ? '#d0a132' : 'rgb(235,95,0)'); f.addColorStop(0.7, a ? '#b98a1c' : 'rgb(205,110,0)'); f.addColorStop(1, a ? '#7d5c12' : 'rgb(110,170,0)'); g.fillStyle = f; g.beginPath(); g.arc(x, y, 11, 0, 7); g.fill(); } g.fillStyle = a ? 'rgba(40,30,16,.35)' : 'rgba(110,190,0,.3)'; for (let i = 0; i < 40; i++) { g.beginPath(); g.ellipse(r.range(0, T), r.range(0, T), r.range(4, 26), r.range(3, 14), r.range(0, 3), 0, 7); g.fill(); } });
  on(1, (g, a) => { g.fillStyle = a ? '#53565a' : 'rgb(100,95,235)'; g.fillRect(0, 0, T, T); for (let i = 0; i < 11; i++) for (let j = 0; j < 11; j++) { const s = (i + j) % 2 ? 1 : -1; g.strokeStyle = a ? '#7d8186' : 'rgb(190,60,245)'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(12 + i * 23 - 6, 12 + j * 23 - 6 * s); g.lineTo(12 + i * 23 + 6, 12 + j * 23 + 6 * s); g.stroke(); } g.strokeStyle = a ? '#24262a' : 'rgb(40,200,120)'; g.lineWidth = 7; g.strokeRect(3, 3, T - 6, T - 6); g.beginPath(); g.moveTo(T / 2, 0); g.lineTo(T / 2, T); g.stroke(); for (const s of [-1, 1]) { g.fillStyle = a ? '#1b1c1f' : 'rgb(30,200,60)'; g.fillRect(T / 2 + s * 24 - 9, T / 2 - 14, 18, 28); } });
  on(2, (g, a) => { g.fillStyle = a ? '#0b0b0c' : 'rgb(0,230,0)'; g.fillRect(0, 0, T, T); g.fillStyle = a ? '#63605a' : 'rgb(200,85,235)'; for (let i = 0; i < 16; i++) g.fillRect(i * 16 + 1, 0, 5, T); for (let j = 0; j < 5; j++) g.fillRect(0, j * 62, T, 7); g.strokeStyle = a ? '#4e4b46' : 'rgb(210,100,235)'; g.lineWidth = 12; g.strokeRect(4, 4, T - 8, T - 8); });
  on(3, (g, a) => { g.fillStyle = a ? '#1c1510' : 'rgb(90,240,0)'; g.fillRect(0, 0, T, T); for (let i = 0; i < 520; i++) { g.fillStyle = a ? r.pick(['#2a1d13', '#130e0a', '#3a2a18', '#6b3d14', '#8a5a1c']) : `rgb(${r.int(60, 160)},235,0)`; g.beginPath(); g.ellipse(r.range(0, T), r.range(0, T), r.range(2, 8), r.range(1, 4), r.range(0, 3), 0, 7); g.fill(); } g.strokeStyle = a ? '#55524c' : 'rgb(215,95,215)'; g.lineWidth = 14; g.strokeRect(6, 6, T - 12, T - 12); });
  return [A, B].map((g, i) => { const t = new THREE.CanvasTexture(g.canvas); t.flipY = false; t.anisotropy = 8; t.colorSpace = i ? THREE.NoColorSpace : THREE.SRGBColorSpace; return t; });
}
function plates(): THREE.Mesh {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], [A, B] = plateSheet();
  /** Lies on the pavement and follows its slope. `rx, rz` points along its width; the picture repeats every `every` metres. */
  const lay = (i: number, x: number, z: number, rx: number, rz: number, w: number, d: number, reps: [number, number] = [1, 1]) => {
    const n = 4; for (let a = 0; a < reps[0]; a++) for (let b = 0; b < reps[1]; b++) { const from = pos.length / 3; for (let q = 0; q <= n; q++) for (let p = 0; p <= n; p++) { const u = ((a + p / n) / reps[0] - 0.5) * w, v = ((b + q / n) / reps[1] - 0.5) * d, px = x + rx * u - rz * v, pz = z + rz * u + rx * v; pos.push(px, paveY(px, pz) + 0.006, pz); uv.push(((i % 2) + 0.004 + (p / n) * 0.992) / 2, (Math.floor(i / 2) + 0.004 + (q / n) * 0.992) / 2); } for (let q = 0; q < n; q++) for (let p = 0; p < n; p++) { const k = from + q * (n + 1) + p; idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); } }
  };
  for (const r of RAMPS) lay(0, r.x - r.nx * 0.56, r.z - r.nz * 0.56, -r.nz, r.nx, 1.56, 0.62, [3, 1]);
  const r = rng(404);
  for (const e of EDGES) {
    const len = e.b - e.a, rx = e.along === 'x' ? 1 : 0, rz = 1 - rx; if (e.block === PLAZA.id || e.block === 'edge-e') continue;
    for (let i = 0; i < 3; i++) if (r.chance(0.6)) { const s = e.a + len * (0.2 + 0.3 * i) + r.range(-4, 4), p = onPavement(e, s, e.pave - 0.95); lay(1, p.x, p.z, rx, rz, 1.5, 1.35); }
    // Gratings of the underground: long, in the middle of the pavement of the avenues.
    if (e.avenue && r.chance(0.7)) { const p = onPavement(e, e.a + len * r.range(0.3, 0.7), 2.3); lay(2, p.x, p.z, rx, rz, 5.4, 1.1, [5, 1]); }
  }
  for (const t of THINGS) if (t.kind === 'tree') lay(3, t.x, t.z, Math.abs(Math.cos(t.yaw)), Math.abs(Math.sin(t.yaw)), 1.7, 1.15);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  const m = new THREE.MeshStandardNodeMaterial() as N, a = texture(A), b = texture(B), h = b.r.mul(0.006);
  // The relief comes from how the height changes from one pixel to the next.
  const px = dFdx(positionWorld), py = dFdy(positionWorld), up = vec3(0, 1, 0), r1 = py.cross(up), r2 = up.cross(px), det = px.dot(r1), grad = r1.mul(dFdx(h)).add(r2.mul(dFdy(h))).mul(sign(det)), bent = up.mul(det.abs().max(1e-9)).sub(grad.mul(smoothstep(9, 4, positionWorld.sub(TSL.cameraPosition as N).length()))).normalize();
  m.colorNode = vec4(a.rgb.mul(0.62), 1); m.roughnessNode = b.g.mul(0.72).clamp(0.16, 1); m.metalnessNode = b.b; m.normalNode = cameraViewMatrix.mul(vec4(bent, 0)).xyz; m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4;
  const mesh = new THREE.Mesh(g, m); mesh.name = 'plates'; return mesh;
}

/** Metres of granite on top of the kerb. */
const KERB_W = 0.165;
export function createGround(kit: Kit, maps: GroundMaps): THREE.Group {
  const out = new THREE.Group(); out.name = 'ground';
  const add = (name: string, g: THREE.BufferGeometry, m: THREE.Material, layer: number) => { const mesh = new THREE.Mesh(g, m); mesh.name = name; mesh.receiveShadow = true; mesh.layers.set(layer); if (layer === LAYER.FINE) mesh.layers.enable(LAYER.REAR); out.add(mesh); return mesh; };
  // Everything that reads the mirror is drawn for the camera only: while the mirror itself is drawn, its picture cannot be read.
  const flat = new THREE.PlaneGeometry(BOUNDS.x1 - BOUNDS.x0 + 1, BOUNDS.z1 - BOUNDS.z0 + 1).rotateX(-Math.PI / 2); flat.translate((BOUNDS.x0 + BOUNDS.x1) / 2, 0, (BOUNDS.z0 + BOUNDS.z1) / 2);
  add('road', flat, roadMaterial(kit, maps), LAYER.FINE).renderOrder = 3;

  const kerb = new Sheet(), flags = new Sheet(), square = new Sheet(), river = new Sheet(), up: [number, number] = [0, 1];
  BLOCKS.forEach((b, i) => {
    const { x0, x1, z0, z1 } = b.kerb, W2 = KERB_W * 2, nx = Math.round((x1 - x0 - W2) / 1.5), nz = Math.round((z1 - z0 - W2) / 1.5), y = (o: number) => (x: number, z: number) => paveY(x, z) + o;
    kerb.sweep(b.id, [{ d: 0, y: () => -0.03, n: [1, 0] }, { d: 0.004, y: y(-0.018), n: [1, 0.05] }, { d: 0.009, y: y(-0.005), n: [0.7, 0.7] }, { d: 0.02, y: y(0), n: [0.12, 0.99] }, { d: KERB_W, y: y(0), n: up }], (_x, _z, s, d, row) => [s, d + row * 0.05, i]);
    const f = (x: number, z: number, _s = 0, d = 9): [number, number, number] => [((x - x0 - KERB_W) / (x1 - x0 - W2)) * nx, ((z - z0 - KERB_W) / (z1 - z0 - W2)) * nz, d], depth = b.kind === 'promenade' ? [KERB_W, 0.5, 0.9, 1.35, 1.75, 3, 5, 14.2] : [KERB_W, 0.5, 0.9, 1.35, 1.75, 3, 5, b.kind === 'plaza' ? 5.4 : 7.4];
    const sheet = b.kind === 'plaza' ? square : b.kind === 'promenade' ? river : flags; sheet.sweep(b.id, depth.map((d) => ({ d, y: y(d < 0.3 ? -0.003 : 0), n: up })), f);
    if (b.kind === 'plaza') sheet.rect(x0 + 5.4, z0 + 5.4, x1 - 5.4, z1 - 5.4, paveY(0, 60), (x, z) => f(x, z, 0, 20));
  });
  add('kerbs', kerb.build(), kerbMaterial(maps), LAYER.ALL); 
  // The mirror is dear to read: what stands in front is drawn first, so wet ground is only worked out where it is seen.
  add('pavement', flags.build(), paveMaterial(kit, maps, 'flags'), LAYER.FINE).renderOrder = 2; add('square', square.build(), paveMaterial(kit, maps, 'fine'), LAYER.FINE).renderOrder = 2; add('promenade', river.build(), paveMaterial(kit, maps, 'hex'), LAYER.FINE).renderOrder = 2;
  const p = plates(); p.receiveShadow = true; p.layers.set(LAYER.FINE); out.add(p);

  // What the car's paint sees of the ground: only lit tarmac and pale pavements, no mirror in the mirror.
  const plain = new THREE.MeshStandardNodeMaterial() as N, aX = positionWorld.x.add(180).sub(round(positionWorld.x.add(180).div(120)).mul(120)).abs(), aZ = positionWorld.z.add(240).sub(round(positionWorld.z.add(240).div(120)).mul(120)).abs(), pave = smoothstep(9.9, 10.1, aX).mul(smoothstep(6.4, 6.6, aZ));
  plain.colorNode = vec4(mix(vec3(0.03), vec3(0.13, 0.125, 0.115), pave), 1); plain.roughnessNode = mix(float(0.34), float(0.6), pave); plain.metalnessNode = float(0); plain.envNode = vec3(0);
  const under = add('ground-seen-by-paint', new THREE.PlaneGeometry(WATER_X - BOUNDS.x0 + 20, BOUNDS.z1 - BOUNDS.z0 + 20).rotateX(-Math.PI / 2), plain, LAYER.PROBE); under.position.set((WATER_X + BOUNDS.x0 - 20) / 2, 0, 0); under.receiveShadow = false;
  return out;
}
