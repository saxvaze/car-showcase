import * as TSL from 'three/tsl';
import { hash1, hash2, pnoise, type N } from '../../core/bake';
import { FONT, type Face, type Sheet } from './type';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, If, Break, Loop, abs, asin, atan, cos, dot, exp, float, floor, fract, int, length, max, min, mix, mod, normalize, reflect, refract, select, sin, smoothstep, sqrt, step, texture, vec2, vec3, vec4 } = TSL as any;

/** One film for an LED wall. Everything in it is measured in metres of the wall, from the lower left corner. */
export interface Ad { id: string; w: number; h: number; /** Pixels a metre. */ ppm: number; /** How bright white is. */ gain: number; draw(p: Page): N }

type Line = ((at?: N) => N) & { w: number; h: number };
/** What a film draws with: where we are, what time it is, and lettering. */
export class Page {
  constructor(private sheet: Sheet, readonly q: N, readonly t: N, readonly ppm: number) {}
  /** A line of lettering: `y` is its lowest ink, either `h` its height or `w` its width. Ask it anywhere: 0 outside, 1 on the letter. `unit`: metres to one unit, for drawings with their own scale. */
  say(text: string, face: Face, b: { x: number; y: number; w?: number; h?: number; align?: 'l' | 'c' | 'r'; unit?: number }): Line {
    const shape = this.sheet.shape(text, face), h = b.h ?? b.w! / shape, w = h * shape, px = Math.max(12, Math.min(260, h * (b.unit ?? 1) * this.ppm * 1.5)), cut = this.sheet.line(text, face, px), m = (2 * h) / px;
    const x0 = (b.align === 'c' ? b.x - w / 2 : b.align === 'r' ? b.x - w : b.x) - m, y0 = b.y - m, W = w + 2 * m, H = h + 2 * m;
    const line = (at: N = this.q) => { const s = at.sub(vec2(x0, y0)).div(vec2(W, H)).toVar(), inside = step(0, s.x).mul(step(s.x, 1)).mul(step(0, s.y)).mul(step(s.y, 1)); return texture(this.sheet.texture, mix(vec2(cut.u0, cut.v0), vec2(cut.u1, cut.v1), s.clamp(0, 1))).level(0).r.mul(inside); };
    return Object.assign(line, { w, h });
  }
}

// ---- small helpers ----
const rgb = (hex: string): N => { const n = parseInt(hex.slice(1), 16), l = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return vec3(l(n >> 16), l((n >> 8) & 255), l(n & 255)); };
const ease = (x: N) => { const c = x.clamp(0, 1).toVar(); return c.mul(c).mul(c).mul(c.mul(c.mul(6).sub(15)).add(10)); };
/** Fast in, long and soft at the end. */
const land = (x: N) => exp(x.clamp(0, 1).mul(-6.5)).oneMinus().div(1 - Math.exp(-6.5));
const box = (p: N, half: N) => { const d = abs(p).sub(half).toVar(); return length(max(d, 0)).add(min(max(d.x, d.y), 0)); };
const box3 = (p: N, half: N) => { const d = abs(p).sub(half).toVar(); return length(max(d, 0)).add(min(max(d.x, max(d.y, d.z)), 0)); };
const tube = (p: N, r: N, half: N) => { const d = vec2(length(p.xz).sub(r), abs(p.y).sub(half)).toVar(); return length(max(d, 0)).add(min(max(d.x, d.y), 0)); };
/** 1 inside a shape given by its distance, soft over about a pixel. */
const fill = (d: N, soft = 0.03) => smoothstep(soft, -soft, d);
const spin = (p: N, a: N) => { const c = cos(a), s = sin(a); return vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c))); };
const turnY = (p: N, a: N) => { const q = spin(p.xz, a).toVar(); return vec3(q.x, p.y, q.y); };
const strip = (x: N, at: number, half: number, soft: number) => smoothstep(half + soft, half, abs(x.sub(at)));
/** A photographer's studio: two tall soft lamps, a big one above, dark all around. */
const studio = (d: N) => float(0.05).add(strip(d.x, -0.68, 0.13, 0.05).mul(smoothstep(-0.75, -0.4, d.y)).mul(3)).add(strip(d.x, 0.8, 0.05, 0.04).mul(2.4)).add(smoothstep(0.62, 0.86, d.y).mul(1.7)).add(smoothstep(-0.3, 0.9, d.y).mul(0.22));
const march = (map: (p: N) => N, from: N, dir: N, near: number, far: number, steps: number) => { const t = float(near).toVar(); Loop({ start: int(0), end: int(steps), type: 'int', condition: '<' } as N, () => { const d = map(from.add(dir.mul(t))).toVar(); If(d.lessThan(0.0015).or(t.greaterThan(far)), () => { Break(); }); t.addAssign(d.mul(0.92)); }); return t; };
const normalOf = (map: (p: N) => N, p: N, e = 0.004) => { const k: number[][] = [[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]]; let s: N = vec3(0); for (const v of k) s = s.add(vec3(...v).mul(map(p.add(vec3(...v).mul(e))))); return normalize(s); };
/** Heavy cloth in folds that travel slowly: x is the light on it, y the sheen, z how high a fold is. */
const cloth = (p: N, t: N) => {
  const height = (q: N) => { const a = q.x.mul(0.3).add(q.y.mul(0.16)).add(sin(q.y.mul(0.31).add(t.mul(0.19)).add(sin(q.x.mul(0.23).sub(t.mul(0.11))).mul(1.5))).mul(1.15)).toVar(); return sin(a.mul(2.3).add(sin(q.y.mul(0.42).sub(t.mul(0.15))).mul(0.9))).mul(0.62).add(sin(a.mul(5.1).add(q.y.mul(0.27)).add(t.mul(0.13))).mul(0.22)).add(sin(a.mul(11.7).sub(q.y.mul(0.6))).mul(0.055)); };
  const e = 0.06, h = height(p).toVar(), dx = height(p.add(vec2(e, 0))).sub(h).div(e), dy = height(p.add(vec2(0, e))).sub(h).div(e), n = normalize(vec3(dx.mul(-0.95), dy.mul(-0.95), 1)).toVar();
  const lit = dot(n, normalize(vec3(-0.55, 0.45, 0.7))).max(0), half = dot(n, normalize(vec3(-0.35, 0.5, 1))).max(0), back = dot(n, normalize(vec3(0.8, -0.2, 0.45))).max(0);
  return vec3(lit, half.pow(26).add(back.pow(14).mul(0.35)), h.mul(0.5).add(0.5));
};

// ---- the films ----
export const ADS: Ad[] = [];

/** Perfume. A bottle in folds of oxblood silk; the name on the other side of the corner. */
ADS.push({ id: 'nocturne', w: 26, h: 16, ppm: 28, gain: 1.92, draw: (p) => {
  const { q, t } = p, name = p.say('Nocturne', { family: FONT.didone, italic: true }, { x: 0.9, y: 6.9, w: 9.2 }), house = p.say('MAISON VAEL', { family: FONT.didone, track: 0.32 }, { x: 0.95, y: 11.3, w: 4.6 }), line = p.say('Eau de parfum, worn after midnight', { family: FONT.didone, italic: true }, { x: 0.95, y: 5.1, w: 7.2 });
  const mark = p.say('NOCTURNE', { family: FONT.didone, track: 0.22 }, { x: 0, y: -0.36, w: 1.9, align: 'c', unit: 1.75 }), small = p.say('MAISON VAEL', { family: FONT.didone, track: 0.2 }, { x: 0, y: -0.72, w: 1, align: 'c', unit: 1.75 }), n = p.say('N', { family: FONT.didone, italic: true }, { x: 0, y: 0.2, h: 0.78, align: 'c', unit: 1.75 });
  const silk = (at: N) => { const c = cloth(at, t).toVar(); return mix(rgb('#1a0206'), rgb('#8e0d1c'), c.x.pow(1.5)).mul(c.z.mul(0.75).add(0.35)).add(rgb('#ff8a5a').mul(c.y).mul(0.5)); };
  return Fn(() => {
    const col = silk(q).toVar(), at = q.sub(vec2(18.6, 7.1)).div(1.75).toVar(), yaw = sin(t.mul(0.33)).mul(0.42).add(0.12).toVar();
    // The silk is darker behind the bottle and behind the lettering.
    col.mulAssign(smoothstep(0.6, 4.2, length(at.sub(vec2(0.25, 0)).mul(vec2(1.2, 0.8)))).mul(0.7).add(0.3)); col.mulAssign(smoothstep(12.5, 5, q.x).mul(0.45).oneMinus());
    const map = (w: N) => { const l = turnY(w, yaw).toVar(), body = box3(l, vec3(1.32, 1.72, 0.42)).sub(0.2), neck = tube(l.sub(vec3(0, 2.05, 0)), float(0.4), float(0.2)).sub(0.02), cap = box3(l.sub(vec3(0, 2.92, 0)), vec3(0.62, 0.62, 0.42)).sub(0.09); return min(min(body, neck), cap); };
    If(box(at.sub(vec2(0, 0.75)), vec2(2.1, 3.1)).lessThan(0), () => {
      const from = vec3(0, 0.7, 10), dir = normalize(vec3(at.x, at.y.sub(0.7), -10)).toVar(), d = march(map, from, dir, 7, 13, 70).toVar();
      If(d.lessThan(13), () => {
        const w = from.add(dir.mul(d)).toVar(), nrm = normalOf(map, w).toVar(), l = turnY(w, yaw).toVar(), r = reflect(dir, nrm).toVar(), face = dot(nrm, dir).negate().clamp(0, 1).toVar(), fres = face.oneMinus().pow(5).mul(0.9).add(0.05).toVar(), light = studio(r).toVar();
        const gold = rgb('#f0b25a').mul(light.mul(0.95).add(0.05)), lacquer = vec3(0.008).add(vec3(light).mul(fres.add(0.1)));
        const inside = refract(dir, nrm, float(1 / 1.46)).toVar(), seen = silk(q.add(inside.xy.mul(5.5)).add(vec2(l.x.mul(-0.9), 0))).toVar();
        const level = float(1.22).add(sin(t.mul(1.1).add(l.x.mul(1.6))).mul(cos(t.mul(0.33))).mul(0.035)), wet = smoothstep(0.02, -0.02, l.y.sub(level)).toVar(), wall = smoothstep(1.05, 1.42, abs(l.x)).max(smoothstep(1.42, 1.82, l.y.negate())).toVar();
        // The glass is thick at the foot: clear, with a bright line where the liquid ends.
        const foot = smoothstep(-1.42, -1.5, l.y).toVar(), juice = mix(rgb('#ff9a1f'), rgb('#b32c02'), wall.max(smoothstep(0.2, 1.5, abs(l.x)).mul(0.55))).mul(mix(float(0.4), float(1.25), smoothstep(-1.6, 1.2, l.y))).toVar();
        const glass = mix(seen.mul(1.1).add(0.01), seen.mul(0.55).add(juice.mul(0.55)), wet.mul(foot.oneMinus())).toVar(); glass.addAssign(rgb('#ffb15a').mul(smoothstep(0.05, 0, abs(l.y.add(1.46)))).mul(0.8)); glass.addAssign(rgb('#ff8a3a').mul(foot).mul(smoothstep(0.9, 0, abs(l.x.add(0.3)))).mul(0.35)); glass.mulAssign(wall.mul(0.62).oneMinus()); glass.addAssign(rgb('#ffd9a0').mul(smoothstep(0.03, 0, abs(l.y.sub(level))).mul(0.9))); glass.addAssign(rgb('#ffcf8a').mul(strip(abs(l.x), 1.3, 0.02, 0.05)).mul(0.6)); glass.addAssign(vec3(light).mul(fres.mul(1.4).add(0.05)));
        const ahead = smoothstep(0.5, 0.75, turnY(nrm, yaw).z), print = mark(l.xy).max(small(l.xy)).max(n(l.xy)).mul(ahead); glass.assign(mix(glass, rgb('#fff0d2').mul(light.mul(0.12).add(0.95)), print));
        col.assign(select(l.y.greaterThan(2.26), lacquer, select(l.y.greaterThan(1.88), gold, glass)));
      });
    });
    const show = ease(fract(t.div(16)).mul(9)), cream = rgb('#ffe9cf');
    col.assign(mix(col, cream, name().mul(show))); col.assign(mix(col, cream.mul(0.85), house().max(line().mul(ease(fract(t.div(16)).mul(9).sub(0.6))))));
    return col;
  })();
} });

/** A watch: the strap runs through the whole height, the dial turns under one lamp, now and then we lean in. */
ADS.push({ id: 'halden', w: 11, h: 30, ppm: 28, gain: 1.2, draw: (p) => {
  const { q, t } = p, brand = p.say('HALDEN', { family: FONT.roman, track: 0.3 }, { x: 5.5, y: 26.15, w: 8.2, align: 'c' }), since = p.say('WATCHMAKERS, PIER STREET', { family: FONT.geo, track: 0.24 }, { x: 5.5, y: 25.1, w: 6.4, align: 'c' }), a = p.say('Time,', { family: FONT.roman, italic: true }, { x: 5.5, y: 2.75, h: 1.15, align: 'c' }), b = p.say('kept quietly.', { family: FONT.roman, italic: true }, { x: 5.5, y: 1.05, w: 6.6, align: 'c' }), dial = p.say('HALDEN', { family: FONT.roman, track: 0.24 }, { x: 0, y: 1.75, w: 1.75, align: 'c', unit: 2 }), auto = p.say('AUTOMATIC', { family: FONT.geo, track: 0.2 }, { x: 0, y: 1.42, w: 1.1, align: 'c', unit: 2 });
  return Fn(() => {
    const lean = ease(fract(t.div(19)).sub(0.42).mul(19 / 2.4)).mul(ease(fract(t.div(19)).sub(0.8).mul(19 / 2.4)).oneMinus()).toVar(), zoom = mix(float(1), float(0.47), lean).toVar();
    const at = q.sub(vec2(5.5, 14.7)).mul(zoom).add(vec2(lean.mul(0.35), lean.mul(-1.55))).toVar(), r = length(at).toVar(), ang = atan(at.x, at.y).toVar();
    const seconds = float(36548).add(t).toVar();
    const col = mix(rgb('#0c1f22'), rgb('#1d565a'), smoothstep(9, 0, length(q.sub(vec2(3, 18))))).toVar();
    // Strap: padded leather with two rows of stitches.
    const sx = abs(at.x).toVar(), side = smoothstep(1.85, 1.2, sx), grain = pnoise(at.mul(9), float(512)).mul(0.5).add(pnoise(at.mul(23), float(512)).mul(0.4)), leather = rgb('#8a4519').mul(side.mul(0.75).add(0.22)).mul(grain.mul(0.35).add(1)).mul(strip(at.x, -0.7, 0.2, 1.2).mul(0.9).add(0.55)).toVar();
    leather.assign(mix(leather, rgb('#f3dcb4').mul(0.8), strip(sx, 1.58, 0.025, 0.03).mul(smoothstep(0.62, 0.56, fract(at.y.mul(1.9))))));
    col.mulAssign(smoothstep(0, 1.1, sx.sub(1.9)).mul(0.5).add(0.5)); col.assign(mix(col, leather, fill(sx.sub(1.92))));
    const steel = (k: N) => rgb('#dfe6ea').mul(studio(vec3(sin(k), cos(k), 0.2)).mul(0.62).add(0.12));
    // Lugs, case, bezel.
    const lug = box(vec2(sx.sub(2.25), abs(at.y).sub(4.35)), vec2(0.3, 1.0)).sub(0.12); col.assign(mix(col, rgb('#aab4b8').mul(strip(sx, 2.2, 0.08, 0.2).mul(1.1).add(0.16)), fill(lug)));
    col.mulAssign(mix(float(1), smoothstep(4.7, 6, r).mul(0.6).add(0.4), step(4.7, r)));
    col.assign(mix(col, steel(ang.add(0.35)).mul(0.9), fill(r.sub(4.92)))); col.assign(mix(col, steel(ang.sub(2.6)), fill(r.sub(4.62)))); col.assign(mix(col, vec3(0.01), fill(r.sub(4.3))));
    const burst = cos(ang.sub(t.mul(0.16)).mul(2)).mul(0.5).add(0.5).pow(2.2).toVar(), hair = hash1(vec2(floor(ang.mul(150)), 3)).mul(0.22).add(0.89), face = mix(rgb('#03272c'), rgb('#19939a'), burst.mul(0.85).add(0.06)).mul(hair).mul(smoothstep(4.8, 1.5, r).mul(0.5).add(0.6)).toVar();
    const white = rgb('#fbf3e2');
    const m60 = mod(ang.add(Math.PI / 60), Math.PI / 30).sub(Math.PI / 60), m12 = mod(ang.add(Math.PI / 12), Math.PI / 6).sub(Math.PI / 12).toVar(), ring = vec2(r.mul(sin(m12)), r.mul(cos(m12))).toVar();
    face.assign(mix(face, white.mul(0.8), fill(max(abs(r.mul(sin(m60))).sub(0.022), abs(r.sub(4.12)).sub(0.08)), 0.018)));
    const baton = max(abs(ring.x).sub(0.095), abs(ring.y.sub(3.42)).sub(0.42)); face.mulAssign(fill(max(abs(ring.x.sub(0.06)).sub(0.11), abs(ring.y.sub(3.36)).sub(0.42)), 0.09).mul(0.5).oneMinus()); face.assign(mix(face, white.mul(select(ring.x.lessThan(0), float(1.05), float(0.5))), fill(baton, 0.018)));
    // Small seconds.
    const sub = at.sub(vec2(0, -1.95)).toVar(), sr = length(sub).toVar(); face.assign(mix(face, face.mul(0.62).add(sin(sr.mul(55)).mul(0.018)), fill(sr.sub(1.06)))); face.assign(mix(face, white.mul(0.7), fill(abs(sr.sub(1.06)).sub(0.022), 0.016)));
    face.assign(mix(face, white, dial(at).max(auto(at).mul(0.8))));
    const hand = (to: N, from: N, len: number, wide: number, tail: number, tone: N, two: boolean) => {
      const shape = (o: N) => { const h = spin(o, to).toVar(); return vec3(h.x, h.y, max(abs(h.x).sub(float(wide).mul(h.y.div(len).oneMinus().clamp(0.1, 1).min(h.y.add(tail).div(tail + 0.3).clamp(0.15, 1)))), max(h.y.sub(len), h.y.negate().sub(tail)))); };
      face.mulAssign(fill(shape(from.sub(vec2(0.09, -0.12))).z, 0.1).mul(0.5).oneMinus()); const h = shape(from).toVar(); face.assign(mix(face, tone.mul(two ? select(h.x.lessThan(0), float(1.08), float(0.52)) : float(1)), fill(h.z, 0.018)));
    };
    const TAU = Math.PI * 2; hand(floor(seconds.mul(4)).div(4).div(60).fract().mul(TAU), sub, 0.86, 0.035, 0.22, rgb('#ff6a2a'), false); hand(seconds.div(43200).fract().mul(TAU), at, 2.35, 0.2, 0.55, white, true); hand(seconds.div(3600).fract().mul(TAU), at, 3.55, 0.15, 0.6, white, true);
    face.assign(mix(face, white.mul(0.75), fill(r.sub(0.13))));
    // The crystal catches a slow bar of light.
    face.addAssign(vec3(0.75, 0.9, 1).mul(strip(at.x.mul(0.8).add(at.y.mul(0.6)).sub(sin(t.mul(0.21)).mul(4.6)), 0, 0.45, 0.5)).mul(0.1)); col.assign(mix(col, face, fill(r.sub(4.24))));
    // Cream above and below, like a printed page.
    const cream = rgb('#f4ead7').mul(0.82), page = step(23.6, q.y).max(step(q.y, 5)); col.mulAssign(smoothstep(0, 0.7, float(23.6).sub(q.y)).mul(0.4).add(0.6)); col.assign(mix(col, mix(cream, rgb('#13201f'), brand().max(since()).max(a()).max(b())), page));
    return col;
  })();
} });

/** An airline: dawn above the clouds, and where to go tonight. */
ADS.push({ id: 'meridian', w: 20, h: 10, ppm: 34, gain: 1.44, draw: (p) => {
  const { q, t } = p, big = p.say('Above it all.', { family: FONT.soft, weight: 500 }, { x: 1.1, y: 5.55, w: 8.6 }), brand = p.say('MERIDIAN', { family: FONT.geo, weight: 500, track: 0.3 }, { x: 18.9, y: 8.35, w: 4.6, align: 'r' }), every = p.say('Every night from New York to', { family: FONT.soft, weight: 500 }, { x: 1.15, y: 4.18, w: 5.6 });
  const places = ['Lisbon', 'Reykjavik', 'Buenos Aires', 'Tbilisi'].map((x) => p.say(x, { family: FONT.soft, weight: 600 }, { x: 7.05, y: 4.18, h: 0.62 }));
  return Fn(() => {
    const y = q.y.toVar(), sun = vec2(14.2, 4.1), far = length(q.sub(sun).mul(vec2(0.75, 1))).toVar();
    const col = mix(rgb('#ff9a4a'), rgb('#f7688a'), smoothstep(3.2, 5.2, y)).toVar(); col.assign(mix(col, rgb('#4a4fc4'), smoothstep(4.4, 7.4, y))); col.assign(mix(col, rgb('#0e1c6e'), smoothstep(6.8, 10.5, y)));
    col.addAssign(rgb('#ffc070').mul(exp(far.mul(-0.75)).mul(1.1))); col.assign(mix(col, rgb('#fff3d0'), fill(far.sub(0.62), 0.06)));
    // Clouds in rows: far ones flat, slow and pale, near ones tall, quick and blue underneath.
    for (let i = 0; i < 6; i++) {
      const near = i / 5, size = 0.35 + 1.5 * near * near, top = 3.55 - near * 3, x = q.x.add(t.mul(0.05 + near * 0.5)).add(i * 37.3), puff = pnoise(vec2(x.mul(0.62 / size), float(i * 5.5).add(t.mul(0.02))), float(256)).toVar();
      const edge = float(top).add(puff.mul(size)).add(abs(pnoise(vec2(x.mul(1.7 / size), i * 3.5), float(256))).mul(size * 0.52)).add(abs(pnoise(vec2(x.mul(4.1 / size), y.mul(1.6 / size)), float(256))).mul(size * 0.24)).toVar(), deep = edge.sub(y).toVar();
      const lit = exp(deep.div(-0.45 * size)).mul(exp(abs(q.x.sub(sun.x)).mul(-0.09)).mul(0.75).add(0.35)), body = mix(rgb('#ef7f86'), rgb('#3b3f9a'), near), tone = mix(body.mul(0.55 + 0.2 * near), rgb('#ffd3a0'), lit.clamp(0, 1));
      col.assign(mix(col, tone, smoothstep(0, 0.09 + 0.1 * near, deep).mul(0.96)));
    }
    const ink = vec3(1), mk = q.sub(vec2(13.4, 8.62)).toVar(), mr = length(mk).toVar(), globe = fill(abs(mr.sub(0.34)).sub(0.035)).max(fill(abs(length(vec2(mk.x.mul(2.3), mk.y)).sub(0.34)).sub(0.045)).mul(fill(mr.sub(0.36)))).max(fill(max(abs(mk.x).sub(0.022), mr.sub(0.34))));
    col.assign(mix(col, ink, big().max(brand()).max(every()).max(globe)));
    // The next place comes up from below while the last one leaves.
    const turn = t.div(4.2).toVar(), k = mod(floor(turn), 4).toVar(), go = land(fract(turn).sub(0.8).div(0.2)).toVar(), window = smoothstep(3.88, 4.0, y).mul(smoothstep(5.02, 4.88, y));
    places.forEach((s, i) => { const now = step(abs(k.sub(i)), 0.5), next = step(abs(mod(k.add(1), 4).sub(i)), 0.5); col.assign(mix(col, rgb('#ffe9b8'), s(q.sub(vec2(0, go.mul(1.15).mul(now).add(go.oneMinus().mul(-1.15).mul(now.oneMinus()))))).mul(window).mul(now.max(next)))); });
    return col;
  })();
} });

/** A film poster that moves. */
ADS.push({ id: 'cinema', w: 13, h: 17, ppm: 28, gain: 1.62, draw: (p) => {
  const { q, t } = p, f: Face = { family: FONT.cond, weight: 700, track: 0.02 }, words = [p.say('NINE MILES', f, { x: 6.5, y: 13.15, w: 11.2, align: 'c' }), p.say('OF NIGHT', f, { x: 6.5, y: 10.0, w: 11.2, align: 'c' })], by = p.say('A FILM BY INEZ CALLOWAY', { family: FONT.geo, track: 0.28 }, { x: 6.5, y: 16.1, w: 7.4, align: 'c' }), when = p.say('IN CINEMAS FRIDAY', { family: FONT.cond, weight: 700, track: 0.12 }, { x: 6.5, y: 0.75, w: 6.2, align: 'c' }), cast = p.say('THEODORA QUILL   DEV OKONJO   MARGIT STRAND', { family: FONT.cond, track: 0.08 }, { x: 6.5, y: 2.0, w: 9.6, align: 'c' });
  return Fn(() => {
    const H = 6.4, col = mix(rgb('#ff3a16'), rgb('#3a0508'), smoothstep(H, 17, q.y)).toVar(), s = q.sub(vec2(6.5, 7.4)).toVar(), r = length(s).toVar();
    col.addAssign(rgb('#ff7a30').mul(exp(r.mul(-0.28)).mul(0.7))); col.assign(mix(col, mix(rgb('#ffb052'), rgb('#ff4a1c'), smoothstep(8.6, 5, q.y)), fill(r.sub(3.15), 0.08)));
    // Low hills, then the road coming at us.
    const hill = float(H).add(pnoise(vec2(q.x.mul(0.35), 2.5), float(64)).mul(0.9)).add(abs(pnoise(vec2(q.x.mul(1.3), 7.5), float(64))).mul(0.3)).add(0.25); col.assign(mix(col, rgb('#1c0305'), fill(q.y.sub(hill), 0.05)));
    const drop = float(H).sub(q.y).max(0.02).toVar(), z = float(1).div(drop).toVar(), bend = sin(z.mul(1.3).sub(0.3)).mul(z).mul(0.8), road = q.x.sub(6.5).mul(z).sub(bend).toVar(), below = step(q.y, H).toVar();
    const tar = mix(rgb('#0a0203'), rgb('#6e1410'), exp(drop.mul(-0.8))).toVar(); tar.addAssign(rgb('#ff5a24').mul(smoothstep(0.07, 0, abs(abs(road).sub(1.5)))).mul(0.4)); tar.addAssign(rgb('#ffcf90').mul(smoothstep(0.045, 0, abs(road))).mul(step(0.5, fract(z.mul(4).add(t.mul(1.1))))).mul(0.8));
    col.assign(mix(col, tar, below));
    // Headlamps in pairs on one side, tail lamps on the other.
    for (let i = 0; i < 5; i++) for (const lane of [-1, 1]) {
      const d = fract(t.mul(lane < 0 ? 0.075 : -0.05).add(i / 5 + (lane > 0 ? 0.07 : 0))).pow(2.4).mul(5.2).add(0.12).toVar(), zz = float(1).div(d), cx = float(6.5).add(float(lane * 0.72).add(sin(zz.mul(1.3).sub(0.3)).mul(zz).mul(0.8)).mul(d)).toVar(), cy = float(H).sub(d).add(d.mul(0.22));
      for (const e of [-1, 1]) { const g = length(q.sub(vec2(cx.add(d.mul(0.2 * e)), cy))).div(d.mul(0.09).add(0.03)).toVar(); col.addAssign((lane < 0 ? rgb('#fff0c8') : rgb('#ff1c10')).mul(exp(g.negate().mul(1.2)).mul(1.5).add(exp(g.mul(-0.3)).mul(0.055)))); }
    }
    col.mulAssign(smoothstep(3.6, 1.2, q.y).mul(0.8).oneMinus());
    const beam = strip(q.x.add(q.y.mul(0.4)).sub(fract(t.div(9)).mul(46).sub(8)), 0, 0.4, 1.6);
    col.assign(mix(col, rgb('#fff1dd').mul(beam.mul(0.35).add(0.92)), words[0]().max(words[1]()))); col.assign(mix(col, rgb('#ffd9b8').mul(0.9), by().max(when()).max(cast().mul(0.75))));
    return col;
  })();
} });

/** Blood orange soda: a hot flat colour, a cold wet can on each side of the corner. */
ADS.push({ id: 'tonic', w: 29, h: 15, ppm: 27, gain: 1.38, draw: (p) => {
  const H1: Face = { family: FONT.heavy, weight: 900, italic: true, track: -0.04 }, { q, t } = p, word = p.say('PAVO', H1, { x: 0.75, y: 6.6, w: 9.6 }), tag = p.say('Blood orange. Cold city.', { family: FONT.soft, weight: 700 }, { x: 0.95, y: 4.6, w: 7.9 }), label = p.say('PAVO', H1, { x: 0, y: -0.78, w: 5.6, align: 'c' }), sort = p.say('BLOOD ORANGE SODA', { family: FONT.soft, weight: 700, track: 0.12 }, { x: 0, y: -1.55, w: 5, align: 'c' });
  const can = (at: N, roll: N): N => {
    const R = 2.35, H = 4.55, end = smoothstep(H - 0.75, H, abs(at.y)), wide = float(R).sub(end.mul(0.34)).toVar(), nx = at.x.div(wide).clamp(-1, 1).toVar(), nz = sqrt(nx.mul(nx).oneMinus()).toVar(), curve = nz.mul(0.16), y = at.y.add(curve).toVar(), u = asin(nx).add(roll).toVar();
    const across = mod(u.add(Math.PI / 2), Math.PI).sub(Math.PI / 2).mul(R).toVar(), art = mix(rgb('#ff3d12'), rgb('#ff8c1a'), smoothstep(-4, 4, y)).toVar();
    art.assign(mix(art, rgb('#c00d14'), smoothstep(0.03, -0.03, y.add(1.95).add(sin(across.mul(1.7)).mul(0.4))))); art.assign(mix(art, rgb('#fff1dc'), label(vec2(across.mul(0.88), y.sub(0.35))).max(sort(vec2(across.mul(0.88), y.sub(0.35))))));
    const slice = length(vec2(across, y.sub(3.0))).toVar(); art.assign(mix(art, rgb('#fff1dc'), fill(slice.sub(0.98)))); art.assign(mix(art, rgb('#e0261a'), fill(slice.sub(0.86)).mul(smoothstep(0.05, 0.09, abs(sin(atan(across, y.sub(3.0)).mul(4))).mul(slice)))));
    const metal = vec3(0.75, 0.78, 0.82), c = mix(art, metal.mul(0.8), smoothstep(H - 0.72, H - 0.66, abs(at.y))).toVar();
    c.mulAssign(nz.mul(0.72).add(0.2)); c.mulAssign(smoothstep(1, 0.72, nx).mul(0.55).add(0.45)); c.addAssign(strip(nx, -0.56, 0.07, 0.05).mul(0.75)); c.addAssign(strip(nx, -0.33, 0.015, 0.02).mul(0.3)); c.addAssign(strip(nx, 0.86, 0.035, 0.03).mul(0.5));
    // Drops of water: each a small lens, bright below and with a spark above.
    for (const [size, keep] of [[2.6, 0.45], [6, 0.6]]) { const g = vec2(u.mul(R), y).mul(size).toVar(), id = floor(g).toVar(), h = hash2(id.add(11.5)).toVar(), o = fract(g).sub(0.5).sub(h.sub(0.5).mul(0.36)).toVar(), rad = h.x.mul(0.18).add(0.1), in_ = length(o).div(rad).toVar(), there = step(keep, h.y).mul(smoothstep(1, 0.82, in_)); c.addAssign(vec3(1, 0.85, 0.72).mul(there).mul(o.y.negate().div(rad).mul(0.24).add(0.02))); c.addAssign(there.mul(smoothstep(0.35, 0.1, length(o.sub(vec2(rad.mul(-0.35), rad.mul(0.4)))).div(rad))).mul(0.7)); }
    // Rim and lid, seen a little from above.
    const lid = length(vec2(at.x.div(R - 0.3), at.y.sub(H).add(0.02).div(0.19))).toVar(); c.assign(mix(c, metal.mul(strip(at.x, -0.7, 0.5, 0.9).mul(0.7).add(0.25)), fill(lid.sub(1), 0.04))); c.assign(mix(c, metal.mul(0.22).add(strip(at.x, 0.6, 0.3, 0.6).mul(0.4)), fill(lid.sub(0.86), 0.05)));
    const mask = fill(max(abs(at.x).sub(wide), max(at.y.sub(H), at.y.negate().sub(H).sub(curve.mul(1.1))))).max(fill(lid.sub(1), 0.04)); return vec4(c, mask);
  };
  return Fn(() => {
    const col = mix(rgb('#f2230f'), rgb('#ff7418'), smoothstep(0, 15, q.y.add(sin(q.x.mul(0.2).add(t.mul(0.2))).mul(2)))).toVar(); col.assign(mix(col, rgb('#ff9b2e'), exp(length(q.sub(vec2(22.6, 7.6))).mul(-0.24)).mul(0.9)));
    // The soda itself fills the lower third and sways.
    for (let i = 0; i < 3; i++) { const top = float(3.4 - i * 1.1).add(sin(q.x.mul(0.34 + i * 0.08).add(t.mul(0.5 + i * 0.17)).add(i * 2)).mul(0.5)).add(sin(q.x.mul(0.9).sub(t.mul(0.4)).add(i)).mul(0.12)); col.assign(mix(col, [rgb('#e8180d'), rgb('#c90f12'), rgb('#a30a14')][i], fill(q.y.sub(top), 0.04))); col.addAssign(rgb('#ffb070').mul(smoothstep(0.09, 0, abs(q.y.sub(top)))).mul(0.4)); }
    for (const [size, speed] of [[1.1, 0.5], [2.3, 0.85]]) { const g = q.mul(size).sub(vec2(0, t.mul(speed * size))).toVar(), id = floor(g).toVar(), h = hash2(id.add(3.5)).toVar(), o = fract(g).sub(0.5).sub(vec2(sin(t.add(h.x.mul(6))).mul(0.06), h.y.sub(0.5).mul(0.3))).toVar(), rad = h.x.mul(0.15).add(0.05), d = length(o).toVar(); col.addAssign(rgb('#ffd3a6').mul(step(0.62, h.y)).mul(smoothstep(0.05, 0, abs(d.sub(rad))).mul(0.45).add(smoothstep(rad, 0, d).mul(0.08)))); }
    const cream = rgb('#fff1dc'), sway = sin(t.mul(0.5)).mul(0.03); 
    // Behind the second can a slice of the orange itself, turning like a wheel.
    const o = q.sub(vec2(22.6, 7.7)).toVar(), or = length(o).toVar(), oa = atan(o.x, o.y).add(t.mul(0.12)).toVar(), seg = abs(fract(oa.mul(10 / (Math.PI * 2))).sub(0.5)).toVar(), pulp = pnoise(vec2(oa.mul(9), or.mul(1.6)), float(256)).mul(0.3).add(0.75), flesh = smoothstep(0.02, 0.1, float(0.5).sub(seg).mul(or)).mul(smoothstep(0.35, 0.6, or)).mul(fill(or.sub(5.0), 0.12));
    col.assign(mix(col, rgb('#ff6a12'), fill(or.sub(5.75)))); col.assign(mix(col, rgb('#ffe3bd'), fill(or.sub(5.5)))); col.assign(mix(col, mix(rgb('#ff2a14'), rgb('#a5060f'), smoothstep(1, 5, or)).mul(pulp).mul(1.1), flesh));
    const a = can(spin(q.sub(vec2(13.0, 7.2)), sway.add(0.2)), t.mul(0.35)).toVar(), b = can(spin(q.sub(vec2(22.7, 7.4)), sway.sub(0.1)).mul(0.86), t.mul(0.35).add(1.1)).toVar();
    const shade = (at: N, k: number) => { col.mulAssign(smoothstep(-0.6, 2.2, box(at.sub(vec2(0.55, -0.35)), vec2(2.2 * k, 4.4 * k))).mul(0.4).add(0.6)); };
    shade(q.sub(vec2(22.7, 7.4)), 1.12); col.assign(mix(col, b.xyz, b.w)); shade(q.sub(vec2(13.0, 7.2)), 1); col.assign(mix(col, a.xyz, a.w));
    // The name runs in front, so that the can stands between two layers.
    col.assign(mix(col, cream, word().max(tag())));
    return col;
  })();
} });

/** A telephone that promises less. It turns, and what is on its screen colours the whole wall. */
ADS.push({ id: 'phone', w: 20, h: 26, ppm: 25, gain: 2.04, draw: (p) => {
  const { q, t } = p, name = p.say('aria', { family: FONT.soft, weight: 300, track: 0.02 }, { x: 0.95, y: 14.9, w: 7.4 }), l1 = p.say('Less phone.', { family: FONT.soft, weight: 500 }, { x: 1.05, y: 11.9, w: 6.2 }), l2 = p.say('More night.', { family: FONT.soft, weight: 500 }, { x: 1.05, y: 10.4, w: 6.2 }), clock = p.say('11:52', { family: FONT.soft, weight: 300 }, { x: 0, y: 1.18, w: 1.15, align: 'c', unit: 4.3 }), day = p.say('Saturday, no plans', { family: FONT.soft, weight: 500 }, { x: 0, y: 0.98, w: 0.92, align: 'c', unit: 4.3 });
  /** Oil on water. */
  const oil = (at: N) => { const w = at.add(vec2(sin(at.y.mul(1.7).add(t.mul(0.31))), cos(at.x.mul(1.9).sub(t.mul(0.27)))).mul(0.55)).toVar(); w.addAssign(vec2(sin(w.y.mul(2.6).sub(t.mul(0.4))), sin(w.x.mul(2.2).add(t.mul(0.23)))).mul(0.32)); const k = sin(w.x.mul(1.6).add(w.y)).mul(0.5).add(sin(w.y.mul(2.4).sub(w.x.mul(0.7))).mul(0.35)).toVar(); return cos(vec3(0, 1.9, 3.7).add(k.mul(3.4)).add(t.mul(0.17))).mul(0.5).add(0.5).pow(vec3(1.5)).mul(vec3(1, 0.62, 1.15)); };
  return Fn(() => {
    const at = q.sub(vec2(14.6, 13)).div(4.3).toVar(), aura = exp(length(at.mul(vec2(1, 0.62))).mul(-1.25)).toVar(), col = rgb('#07080c').add(oil(at.mul(0.35)).mul(aura).mul(0.8)).toVar();
    const yaw = sin(t.mul(0.37)).mul(0.78).toVar(), tip = sin(t.mul(0.29)).mul(0.1), local = (w: N) => { const a = turnY(w, yaw).toVar(), c = spin(a.xy, tip).toVar(); return vec3(c.x, c.y, a.z); };
    const map = (w: N) => { const l = local(w).toVar(), d = vec2(box(l.xy, vec2(0.76, 1.8)).sub(0.24), abs(l.z).sub(0.055)).toVar(); return length(max(d, 0)).add(min(max(d.x, d.y), 0)).sub(0.03); };
    If(box(at, vec2(1.35, 2.35)).lessThan(0), () => {
      const from = vec3(0, 0, 9), dir = normalize(vec3(at, -9)).toVar(), d = march(map, from, dir, 7, 11, 40).toVar();
      If(d.lessThan(11), () => {
        const w = from.add(dir.mul(d)).toVar(), n = normalOf(map, w, 0.003).toVar(), l = local(w).toVar(), r = reflect(dir, n).toVar(), light = studio(r).toVar(), front = step(0.05, l.z).toVar(), glass = fill(box(l.xy, vec2(0.75, 1.79)).sub(0.2), 0.008).toVar();
        const metal = rgb('#b9bdc9').mul(light.mul(0.75).add(0.06)), shown = oil(l.xy).mul(1.05).toVar(); shown.assign(mix(shown, vec3(1), clock(l.xy).max(day(l.xy).mul(0.9)))); shown.assign(mix(shown, vec3(0.004), fill(box(l.xy.sub(vec2(0, 1.76)), vec2(0.13, 0.0)).sub(0.05), 0.008)));
        shown.addAssign(vec3(light).mul(0.05)); const lens = min(length(l.xy.sub(vec2(-0.52, 1.5))), length(l.xy.sub(vec2(-0.52, 1.0)))).toVar(), back = mix(rgb('#14161f').add(vec3(light).mul(0.1)), mix(vec3(0.004).add(vec3(light).mul(0.2)), metal, fill(abs(lens.sub(0.19)).sub(0.02), 0.01)), fill(lens.sub(0.21), 0.01));
        col.assign(mix(metal, select(front.greaterThan(0.5), shown, back), glass.mul(step(0.05, abs(l.z)))));
      });
    });
    col.assign(mix(col, vec3(0.94, 0.95, 1), name().max(l1()).max(l2().mul(ease(fract(t.div(12)).mul(12).sub(0.8))))));
    return col;
  })();
} });

/** Photographic film: a flat yellow pack, and pictures winding on one by one. */
ADS.push({ id: 'film', w: 19, h: 10.7, ppm: 34, gain: 1.26, draw: (p) => {
  const { q, t } = p, brand = p.say('KESTREL', { family: FONT.cond, weight: 700, track: 0.02 }, { x: 0.6, y: 7.95, w: 5.1 }), num = p.say('800', { family: FONT.heavy, weight: 900, track: -0.05 }, { x: 0.55, y: 3.6, w: 5.15 }), l1 = p.say('Film for', { family: FONT.soft, weight: 700 }, { x: 0.65, y: 1.95, h: 0.72 }), l2 = p.say('after dark.', { family: FONT.soft, weight: 700 }, { x: 0.65, y: 0.9, h: 0.72 });
  const pal = (x: N) => cos(vec3(0, 2.0, 4.1).add(x.mul(6.28))).mul(0.5).add(0.5);
  /** Lights out of focus, as a fast lens draws them: discs with a brighter rim. */
  const picture = (k: N, at: N) => {
    // A street at night: two rows of lamps running to a point, signs between them, and all of it once more in the wet road.
    const ground = float(0.36), wet = step(at.y, ground), y = mix(at.y, ground.add(ground.sub(at.y).mul(0.8)), wet).toVar(), tone = hash1(vec2(k, 5.5)).toVar(), mid = hash1(vec2(k, 8.5)).mul(0.4).add(0.3).toVar(), haze = exp(length(at.sub(vec2(mid, ground)).mul(vec2(1.1, 1.6))).mul(-3.4)).toVar();
    const c = mix(rgb('#0a0d1a'), rgb('#ff8a3a').mul(0.6), haze).toVar();
    const spot = (o: N, size: N, tint: N, k2: number) => { const d = length(vec2(at.x, y).sub(o).mul(vec2(0.92, 1))).toVar(); c.addAssign(tint.mul(fill(d.sub(size), 0.007).mul(smoothstep(0.1, 1, d.div(size)).mul(0.55).add(0.4))).mul(k2)); };
    for (const side of [-1, 1]) for (let i = 1; i < 6; i++) { const f = (i / 5) ** 1.8, h = hash1(vec2(k.add(i * 3), side + 4.5)); spot(vec2(mid.add(f * 0.62 * side), ground.add(0.05 + f * 0.5).add(h.mul(0.05))), float(0.012 + f * 0.085), mix(rgb('#ffa04a'), pal(h.add(tone)), h.mul(0.75)), 0.7); }
    for (let i = 0; i < 6; i++) { const h = hash2(vec2(k.mul(3.7).add(i * 1.31), i * 7.7 + 2)).toVar(); spot(vec2(h.x, ground.add(h.y.mul(0.16))), h.y.mul(0.03).add(0.02), i < 3 ? rgb('#ff2a1a') : pal(h.x.add(tone)), 0.75); }
    c.mulAssign(wet.mul(0.5).oneMinus()); return c;
  };
  return Fn(() => {
    const turn = t.div(2.6).toVar(), W = 6.9, move = floor(turn).add(ease(fract(turn).sub(0.72).div(0.28))).toVar(), x = q.x.sub(6.2).add(move.mul(W)).toVar(), k = floor(x.div(W)).toVar(), fx = x.sub(k.mul(W)).toVar();
    const col = rgb('#1f0f07').toVar(), pic = box(vec2(fx.sub(W / 2), q.y.sub(5.35)), vec2(W / 2 - 0.3, 3.75)).sub(0.12).toVar();
    col.assign(mix(col, picture(mod(k, 97), vec2(fx.div(W), q.y.sub(1.5).div(7.7))), fill(pic)));
    const hole = box(vec2(mod(x, 0.86).sub(0.43), abs(q.y.sub(5.35)).sub(4.72)), vec2(0.17, 0.24)).sub(0.06); col.assign(mix(col, rgb('#ffd98a').mul(0.75), fill(hole)));
    const pack = rgb('#ffbe0b'), left = smoothstep(6.24, 6.16, q.x), ink = brand().max(num()).max(l1()).max(l2()).max(fill(box(q.sub(vec2(3.12, 7.35)), vec2(2.52, 0.05)))); col.mulAssign(smoothstep(6.1, 7.4, q.x).mul(0.45).add(0.55)); col.assign(mix(col, mix(pack, rgb('#120c02'), ink), left));
    return col;
  })();
} });

/** Running shoes, without the shoe: lanes, lime and four words. Every few seconds it turns inside out. */
ADS.push({ id: 'sneaker', w: 14, h: 20, ppm: 27, gain: 1.14, draw: (p) => {
  const { q, t } = p, f: Face = { family: FONT.heavy, weight: 900, italic: true, track: -0.045 }, words = ([['RUN THE', 16.5], ['QUIET', 12.65], ['HOURS', 8.75]] as [string, number][]).map(([s, y]) => p.say(s, f, { x: 0.9, y, w: 12.1 })), brand = p.say('FLINT', { family: FONT.heavy, weight: 900, italic: true, track: 0.02 }, { x: 0.95, y: 0.95, w: 3.3 }), url = p.say('open till five', { family: FONT.soft, weight: 700 }, { x: 13.05, y: 1.05, w: 3.6, align: 'r' });
  return Fn(() => {
    const beat = t.div(5).toVar(), k = floor(beat).toVar(), into = fract(beat).toVar(), sweep = ease(into.mul(6)).mul(30).sub(5).toVar(), done = step(q.x.add(q.y.mul(0.45)), sweep), odd = mod(k, 2), flip = abs(odd.sub(done.oneMinus())).toVar();
    const lime = rgb('#c6ff1a'), black = rgb('#07090a');
    // A bend of the track: lanes are rings, seen from low down.
    const drop = float(8.2).sub(q.y).max(0.05).toVar(), z = float(5).div(drop).toVar(), wx = q.x.sub(4).mul(z).mul(0.28).toVar(), ring = length(vec2(wx.add(9), z.mul(1.5))).toVar(), lane = abs(fract(ring.mul(0.75)).sub(0.5)).toVar(), line = smoothstep(0.445, 0.5, lane).mul(smoothstep(0, 1.6, drop)).toVar();
    const dash = smoothstep(0.35, 0.9, sin(atan(z.mul(1.5), wx.add(9)).mul(9).add(t.mul(3.2)).add(floor(ring.mul(0.75)).mul(2.1)))).mul(smoothstep(0.42, 0.1, lane)).mul(smoothstep(0, 2.4, drop)).toVar();
    const ink = line.mul(0.9).max(dash.mul(0.5)).toVar();
    words.forEach((w, i) => { const slide = land(into.mul(5).sub(0.25 + i * 0.12)).oneMinus().mul(-15); ink.assign(max(ink, w(q.sub(vec2(slide, 0))))); });
    ink.assign(max(ink, max(brand(), url())));
    return mix(mix(lime, black, ink), mix(black, lime, ink), flip);
  })();
} });

/** A bank that is not in a hurry: a white field, the moon going through its month. */
ADS.push({ id: 'bank', w: 25, h: 12, ppm: 28, gain: 0.96, draw: (p) => {
  const { q, t } = p, f: Face = { family: FONT.roman }, a = p.say('Money can wait', f, { x: 12.3, y: 3.95, w: 11.3 }), b = p.say('till morning.', f, { x: 12.3, y: 1.75, w: 9.1 }), bank = p.say('Hollis & Daughters', f, { x: 1.1, y: 3.35, w: 7.6 }), sub = p.say('PRIVATE BANK, SINCE BREAKFAST', { family: FONT.geo, track: 0.2 }, { x: 1.15, y: 2.45, w: 6.6 });
  return Fn(() => {
    const paper = mix(rgb('#dbe6f7'), rgb('#fbf6ea'), smoothstep(0, 12, q.y)).mul(0.9), navy = rgb('#0b1b3f'), col = paper.toVar();
    const gap = 25 / 8, i = floor(q.x.div(gap)).toVar(), o = vec2(q.x.sub(i.add(0.5).mul(gap)), q.y.sub(8.55)).div(1.12).toVar(), r = length(o).toVar(), phase = i.div(8).add(t.mul(0.035)).fract().mul(Math.PI * 2).toVar();
    // Which part of the ball the sun reaches, with real seas on it.
    const nz = sqrt(r.mul(r).oneMinus().max(0)), lit = smoothstep(-0.05, 0.16, o.x.mul(sin(phase)).sub(nz.mul(cos(phase)))), sea = pnoise(o.mul(1.7).add(4.2), float(64)).mul(0.5).add(pnoise(o.mul(4.3).add(2), float(64)).mul(0.25)), moon = mix(rgb('#f0b94a'), rgb('#ffe2a0'), smoothstep(-0.25, 0.3, sea));
    col.assign(mix(col, mix(navy.mul(1.3), moon, lit), fill(r.sub(1), 0.03))); col.assign(mix(col, navy, a().max(b()).max(bank()).max(sub().mul(0.85))));
    return col;
  })();
} });

/** A jazz festival in cut paper: columns that land on the beat. */
ADS.push({ id: 'jazz', w: 25, h: 13, ppm: 27, gain: 1.38, draw: (p) => {
  const { q, t } = p, f: Face = { family: FONT.cond, weight: 700, track: -0.01 }, a = p.say('HARBOR', f, { x: 0.85, y: 7.35, w: 9.4 }), b = p.say('JAZZ', f, { x: 0.85, y: 2.6, h: 4.2 }), c = p.say('Twelve nights on the river', { family: FONT.geo, weight: 500 }, { x: 0.9, y: 0.95, w: 7.4 });
  return Fn(() => {
    const beat = t.mul(1.65).toVar(), n = floor(beat).toVar(), go = land(fract(beat).mul(1.6)).toVar(), paper = [rgb('#ff5a1f'), rgb('#fff0d6'), rgb('#ffb400'), rgb('#0a0b14'), rgb('#12c4b0')];
    const col = rgb('#1226d8').toVar(), x = q.x.sub(11.4).toVar(), W = 1.7, i = floor(x.div(W)).toVar(), high = (k: N) => floor(hash1(vec2(i.add(3.5), k.sub(mod(k.add(i.mul(3)), 4)).mul(1.37).add(0.5))).mul(7).add(2)).mul(1.35);
    const level = mix(high(n.sub(1)), high(n), go).toVar(), fx = x.sub(i.mul(W)).toVar(), kind = mod(i.mul(2).add(1), 5).toVar(), tone = select(kind.lessThan(0.5), paper[0], select(kind.lessThan(1.5), paper[1], select(kind.lessThan(2.5), paper[2], select(kind.lessThan(3.5), paper[3], paper[4])))), on = step(0, x);
    // A shadow under each piece makes it paper.
    col.mulAssign(fill(q.y.sub(level.sub(0.16)), 0.2).mul(on).mul(0.45).oneMinus()); const cut = pnoise(vec2(q.y.mul(1.4), i.mul(3.1)), float(64)).mul(0.05); col.assign(mix(col, tone, fill(max(q.y.sub(level), fx.sub(W - 0.12).add(cut)), 0.025).mul(on)));
    const keys = step(0.62, fract(level.sub(q.y).div(1.35))).mul(step(mod(i, 3), 0.5)).mul(step(q.y, level)).mul(on); col.assign(mix(col, paper[3], keys.mul(fill(fx.sub(W * 0.62), 0.02))));
    // Three cymbals.
    [[14.8, 10.4, 1.35, 0], [19.9, 11.1, 0.95, 1], [23.2, 9.6, 1.15, 2]].forEach(([cx, cy, r, k]) => { const hit = exp(mod(beat.add(k), 3).mul(-1.6)), d = length(q.sub(vec2(cx, cy)).mul(vec2(1, hit.mul(0.35).add(1)))).toVar(); col.mulAssign(fill(length(q.sub(vec2(cx + 0.12, cy - 0.14))).sub(r), 0.15).mul(0.4).oneMinus()); col.assign(mix(col, mix(paper[k === 1 ? 1 : 2], paper[0], step(0.5, fract(d.mul(2.4)))), fill(d.sub(r), 0.025))); col.assign(mix(col, paper[3], fill(d.sub(0.14)))); });
    const slab = fill(q.x.sub(11.05).add(pnoise(vec2(q.y.mul(0.9), 1.5), float(64)).mul(0.12)), 0.03); col.assign(mix(col, rgb('#0a0b14'), slab)); const hop = exp(fract(beat).mul(-5)).mul(0.12);
    col.assign(mix(col, rgb('#fff0d6'), a(q.sub(vec2(0, hop))).max(c()))); col.assign(mix(col, rgb('#ff5a1f'), b()));
    return col;
  })();
} });

/** A fashion house: nothing but satin and a name. */
ADS.push({ id: 'silk', w: 13, h: 26, ppm: 26, gain: 1.74, draw: (p) => {
  const { q, t } = p, name = p.say('OTTOLINE', { family: FONT.didone, track: 0.08 }, { x: 0, y: 0, w: 21.5 }), line = p.say('Autumn, eventually', { family: FONT.didone, italic: true }, { x: 11.9, y: 1.1, w: 5.4, align: 'r' });
  return Fn(() => {
    const c = cloth(q.mul(0.82).add(vec2(40, 0)), t.mul(1.15)).toVar(), col = mix(rgb('#020a3a'), rgb('#1440d8'), c.x.pow(1.35)).mul(c.z.mul(0.9).add(0.25)).toVar(); col.addAssign(rgb('#9fd0ff').mul(c.y).mul(0.85)); col.addAssign(rgb('#7a2cff').mul(c.z.oneMinus().pow(3)).mul(0.25));
    // The name reads upwards along the left side.
    return mix(col, vec3(0.97, 0.97, 1), name(vec2(q.y.sub(2.2), float(3.6).sub(q.x))).max(line()));
  })();
} });

/** A museum showing light itself: a doorway of colour that never quite ends. */
ADS.push({ id: 'gallery', w: 20, h: 12, ppm: 24, gain: 1.56, draw: (p) => {
  const { q, t } = p, a = p.say('Slow Light', { family: FONT.grot, weight: 500, track: -0.01 }, { x: 0.8, y: 1.55, w: 4.4 }), b = p.say('Forty rooms of dusk. Whitlow Museum', { family: FONT.grot, weight: 500 }, { x: 0.82, y: 0.75, w: 6.6 }), hue = (x: N) => cos(vec3(0.2, 2.5, 4.2).add(x.mul(6.283))).mul(0.5).add(0.5);
  return Fn(() => {
    const col = vec3(0).toVar(), c = q.sub(vec2(11.6, 6.4)).toVar(), k = t.mul(0.028).toVar();
    // Five frames one behind the other, each glowing onto the next.
    for (let i = 0; i < 5; i++) { const s = 1 - i * 0.19, d = box(c.sub(vec2(i * 0.12, i * 0.1)), vec2(7.6 * s, 4.7 * s)).sub(0.75 * s).toVar(), tone = hue(k.add(i * 0.115)).mul(0.5 + i * 0.11).toVar(); if (!i) col.addAssign(tone.mul(exp(d.max(0).mul(-0.9))).mul(0.28)); col.assign(mix(col, tone.mul(smoothstep(-2.6, 0, d).mul(0.75).add(0.3)), fill(d, 0.05 + i * 0.03))); }
    return mix(col, vec3(1), a().max(b().mul(0.9)));
  })();
} });

/** A lipstick, larger than a bus. */
ADS.push({ id: 'rouge', w: 11, h: 30, ppm: 27, gain: 1.26, draw: (p) => {
  const { q, t } = p, top = p.say('ROUGE', { family: FONT.didone, track: 0.02 }, { x: 5.5, y: 25.3, w: 9.6, align: 'c' }), a = p.say('Say it', { family: FONT.didone, italic: true }, { x: 5.5, y: 4.0, h: 1.5, align: 'c' }), b = p.say('in red.', { family: FONT.didone, italic: true }, { x: 5.5, y: 2.15, h: 1.15, align: 'c' }), brand = p.say('ORPHIC BEAUTY', { family: FONT.geo, track: 0.3 }, { x: 5.5, y: 0.8, w: 5, align: 'c' });
  return Fn(() => {
    const col = mix(rgb('#f28fa6'), rgb('#ffd2d6'), smoothstep(30, 4, q.y.add(sin(q.x.mul(0.5)).mul(1.5)))).mul(0.9).toVar(), ring = length(q.sub(vec2(5.5, 15.9))).toVar(); col.assign(mix(col, rgb('#e8506e'), fill(ring.sub(4.9), 0.05).mul(0.92)));
    col.assign(mix(col, rgb('#a8001c'), top().max(a()).max(b()).max(brand())));
    const at = q.sub(vec2(5.5, 15.9)).div(3.1).toVar(), rise = ease(fract(t.div(13)).mul(5)).mul(ease(fract(t.div(13)).sub(0.86).mul(8)).oneMinus()).toVar(), roll = t.mul(0.45).toVar(), lean = float(-0.16);
    const map = (w: N) => {
      const l = turnY(vec3(spin(w.xy, lean), w.z), roll).toVar(), case_ = tube(l.sub(vec3(0, -1.75, 0)), float(0.72), float(1.05)).sub(0.05), collar = tube(l.sub(vec3(0, -0.42, 0)), float(0.6), float(0.34)).sub(0.04), h = rise.mul(1.35).sub(1.0).toVar(), stick = max(tube(l.sub(vec3(0, h, 0)), float(0.43), float(1.02)).sub(0.05), dot(l.sub(vec3(0, h.add(0.72), 0)), vec3(0, 0.8, 0.6)));
      return min(min(case_, collar), stick);
    };
    If(box(at, vec2(1.7, 3.3)).lessThan(0), () => {
      const from = vec3(0, 0.6, 10), dir = normalize(vec3(at.x, at.y.sub(0.6), -10)).toVar(), d = march(map, from, dir, 7.5, 13, 70).toVar();
      If(d.lessThan(13), () => {
        const w = from.add(dir.mul(d)).toVar(), n = normalOf(map, w).toVar(), r = reflect(dir, n).toVar(), l = vec3(spin(w.xy, lean), w.z).toVar(), light = studio(r).toVar(), face = dot(n, dir).negate().clamp(0, 1), fres = face.oneMinus().pow(5).add(0.04).toVar(), rad = length(l.xz);
        const warm = light.add(smoothstep(0.2, -0.8, r.y).mul(0.3)), gold = rgb('#ffbe62').mul(warm.mul(0.85).add(0.08)), black = vec3(0.006).add(vec3(light).mul(fres.add(0.07))), wax = rgb('#d40018').mul(dot(n, normalize(vec3(-0.5, 0.6, 0.7))).max(0).mul(0.8).add(0.28)).add(vec3(light).mul(fres.mul(0.8).add(0.05))), band = strip(l.y, -0.86, 0.09, 0.01);
        col.assign(select(rad.lessThan(0.52).and(l.y.greaterThan(-0.08)), wax, select(l.y.greaterThan(-0.69), gold, mix(black, gold, band))));
      });
    });
    return col;
  })();
} });

const NEWS = ['TONIGHT: DRY FROM TEN, STREETS STILL SHINING', 'CITY FINDS LOST UMBRELLA, 40,000 OWNERS COME FORWARD', 'BRIDGE LIGHTS ON EVERY NIGHT THIS WEEK', 'HOTEL AUBREY TO KEEP ITS LETTERS, NEIGHBOURS CHEER', 'LAST FERRY 12:40 FROM RIVER DRIVE', 'PARKING STILL IMPOSSIBLE, EXPERTS CONFIRM'];
const MARKET = ['HALDEN 212.40 +1.8', 'PAVO 48.12 +0.6', 'MERIDIAN 97.05 -0.4', 'FLINT 133.90 +2.1', 'KESTREL 18.75 +0.9', 'ARIA 301.20 -1.1', 'VAEL 76.60 +0.3', 'NIGHT WHEAT 5.42 +0.1'];
/** A band of running letters. */
const ticker = (id: string, w: number, h: number, list: string[], ink: string, speed: number): Ad => ({ id, w, h, ppm: 32, gain: 2.0, draw: (p) => {
  const { q, t } = p, tall = h * 0.5, gap = 3.2, lines = list.map((s) => p.say(s, { family: FONT.cond, weight: 700, track: 0.06 }, { x: 0, y: (h - tall) / 2, h: tall })), starts: number[] = []; let all = 0; for (const l of lines) { starts.push(all); all += l.w + gap; }
  return Fn(() => {
    const x = mod(q.x.add(t.mul(speed)), all).toVar(), on = float(0).toVar(); lines.forEach((l, i) => { on.assign(max(on, l(vec2(x.sub(starts[i]), q.y)))); on.assign(max(on, fill(box(vec2(x.sub(starts[i] + l.w + gap / 2), q.y.sub(h / 2)), vec2(0.1, 0.1)), 0.03))); });
    return mix(rgb('#080300'), rgb(ink), on).add(rgb(ink).mul(smoothstep(0.08, 0.03, min(q.y, float(h).sub(q.y)))).mul(0.25));
  })();
} });
/** How long the news band is: the fronts of plots 75 and 76 and 16 m around the corner. */
ADS.push(ticker('ticker', 62.8, 1.5, NEWS, '#ff9a1f', 2.0), ticker('ticker2', 25, 1.3, MARKET, '#5dff8a', 1.4));
