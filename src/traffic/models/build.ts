import { lerp } from '../../core/math';
import { Body, type Form } from './body';
import { M, Model, type Piece, type Tag } from './model';
import { Skin, cross, inside, join, mix3, plus, unit, type Cage, type Cut, type Field, type Fine, type Pt, type V3 } from './shell';

export type Lod = 'near' | 'low';
/** How closely the meshes follow the shape: 3 mm for a car beside you, 15 mm for one down the street. */
export const FINE: Record<Lod, Fine> = { near: { off: 0.0022, bend: 0.42, min: 0.014, max: 0.42, line: 0.0012, turn: 0.02 }, low: { off: 0.012, bend: 0.8, min: 0.07, max: 0.8, line: 0.012, turn: 0.2 } };

export const THIN: Record<Lod, { off: number; tilt: number; gloss: number; line: number }> = { near: { off: 0.002, tilt: 0.1, gloss: 0.016, line: 0.001 }, low: { off: 0.014, tilt: 0.4, gloss: 0.22, line: 0.014 } };

/** What mirrors the street: a bend of one degree in it is seen. */
const SHINY = new Set([M.Paint, M.Livery, M.Gloss, M.Glass, M.Tint, M.Chrome]);
/** The areas of a group never overlap, so the distance to all of them together has no jumps. */
const union = (l: Field[]): Field => (x, y, z) => { let m = 0.5; for (const f of l) { const v = f(x, y, z); if (v < m) m = v; } return m; };

/** The windows of a side. Heights count from the belt, `inset` from the edge of the roof. */
export interface Glazing {
  lift: number; inset: number; front: number; r: number;
  /** Rear end at the belt, and how far forward it leans per metre up. */
  rear: number; rake: number;
  /** Pillars between the panes: where at the belt, lean, width. */
  posts: [number, number, number][];
  /** Panes from this one on (counted from the front) are dark glass. */
  dark?: number;
  /** Windscreen and rear window as counted along the middle line, and the width of the pillars beside them. */
  screen: [number, number, number]; rearScreen?: [number, number, number];
  /** Rear window of a tailgate: half width at the bottom and at the top, from height to height. */
  hatch?: { half: number; top: number; y0: number; y1: number };
  chrome?: boolean;
  /** The panes end at this height even if the roof goes on. */
  cap?: number;
}

/** One car under construction. `side` is built once and mirrored; `mid` is for what stands on the middle line. */
export class Car {
  readonly b: Body; readonly side = new Model(); readonly mid = new Model(); readonly glass = new Model(); readonly midGlass = new Model();
  cuts: Cut[] = []; look: Record<string, Piece | null> = {}; covers: { name: string; piece: Piece; f: Field }[] = [];
  /** Shut lines in two groups, because two that run side by side cannot share a distance. */
  seamA: Field[] = []; seamB: Field[] = []; private edge: Field[] = [];
  skin!: Skin;

  constructor(readonly form: Form, readonly lod: Lod) {
    this.b = new Body(form); const { b } = this;
    this.look.skin = { m: M.Paint, lip: [M.Under, 0.4], hem: 0.035 };
    this.cut('arch', b.archCut, null);
    this.cut('belly', (x, y) => y - b.low(x) - 0.006, { m: M.Under, tag: { ao: 0.25 } });
  }
  get near() { return this.lod === 'near'; }

  cut(name: string, f: Field, piece: Piece | null, o: { of?: string[]; cover?: Piece } = {}) {
    this.cuts.push({ name, f, of: o.of ?? ['skin'] }); if (piece && !this.near) piece = { ...piece, deep: 0, wall: undefined }; this.look[name] = piece; if (o.cover) this.covers.push({ name, piece: o.cover, f });
  }
  /** Only points on the side of the car. */
  onSide = (f: (x: number, y: number) => number, d = 0.07): Field => (x, y, z) => Math.max(f(x, y), -this.b.dSide(x, y, z) - d);

  glaze(w: Glazing) {
    const { b, near } = this, H = (y: number, x: number) => y - b.belt(x);
    const dlo: Field = (x, y, z) => Math.max(inside(w.r, w.lift - H(y, x), b.under(x, y) + w.inset, w.cap ? y - w.cap : -1, w.rear + w.rake * H(y, x) - x, x - w.front), -b.dSide(x, y, z) - 0.06);
    this.cut('dlo', dlo, { m: M.Gloss, deep: 0.004, wall: [M.Trim, 0.5] }); this.edge.push(dlo);
    const line = ([at, lean, wide]: [number, number, number], s: number) => (x: number, y: number) => at + lean * H(y, x) + (s * wide) / 2 - x;
    const n = w.posts.length + 1;
    for (let i = 0; i < n; i++) {
      const before = i ? line(w.posts[i - 1], -1) : null, after = i < n - 1 ? line(w.posts[i], 1) : null;
      const pane: Field = (x, y, z) => inside(0.012, dlo(x, y, z) + 0.009, before ? -before(x, y) : -1, after ? after(x, y) : -1), tint = w.dark !== undefined && i >= w.dark ? M.Tint : M.Glass;
      if (near) this.cut('pane' + i, pane, null, { of: ['dlo'], cover: { m: tint, deep: 0.005 } }); else this.cut('pane' + i, pane, { m: tint }, { of: ['dlo'] });
    }
    const [x1, x0, pillar] = w.screen, screen: Field = (x, y, z) => { const u = b.back(x, z); return Math.max(inside(0.045, b.dSide(x, y, z) + pillar, (x0 - u) * 0.85, (u - x1) * 0.85), -b.dTop(x, y, z) - 0.05); };
    this.cut('screen', screen, near ? null : { m: M.Glass }, near ? { cover: { m: M.Screen, deep: 0.003 } } : {}); this.edge.push(screen);
    let rear: Field | null = null;
    if (w.rearScreen) { const [a, c, p] = w.rearScreen; rear = (x, y, z) => { const u = b.back(x, z); return Math.max(inside(0.05, b.dSide(x, y, z) + p, (c - u) * 0.9, (u - a) * 0.9), -b.dTop(x, y, z) - 0.05); }; }
    if (w.hatch) { const h = w.hatch; rear = (x, y, z) => Math.max(inside(0.06, h.y0 - y, y - h.y1, Math.abs(z) - lerp(h.half, h.top, (y - h.y0) / (h.y1 - h.y0))), x + 0.9 + 0.3); }
    if (rear) { this.cut('back', rear, near ? null : { m: w.dark !== undefined ? M.Tint : M.Glass }, near ? { cover: { m: w.dark !== undefined ? M.Tint : M.Glass, deep: 0.003 } } : {}); this.edge.push(rear); }
    this.trimmed = w.chrome ? 2 : 1;
  }
  private trimmed = 1;

  /** Meshes the body and puts all pieces in. */
  raise(cage: Cage) {
    const near = this.near, guides = [...this.cuts.map((c) => c.f), ...(near ? [...this.seamA, ...this.seamB] : [])];
    this.skin = new Skin(this.b.g, cage, FINE[this.lod], guides);
    for (const c of this.cuts) this.skin.cut(c);
    this.skin.thin({ ...THIN[this.lod], shiny: (name) => { const l = this.look[name]; return !!l && SHINY.has(l.m) || this.covers.some((c) => c.name === name); }, marks: near ? [union(this.seamA), union(this.seamB), union(this.edge), ...this.covers.map((c) => c.f)] : [] });
    const least = (l: Field[], p: V3) => union(l)(p[0], p[1], p[2]);
    const shade = (p: V3, n: V3) => (0.5 + 0.5 * Math.min(1, Math.max(0, p[1] - 0.05) / 0.55)) * (0.75 + 0.25 * Math.min(1, n[1] + 1));
    this.side.skin(this.skin, this.look, (p, n, name): Tag => (near ? { ao: shade(p, n), a: name === 'skin' || name === 'sill' ? least(this.seamA, p) : 0.5, b: name === 'skin' || name === 'sill' ? least(this.seamB, p) : 0.5, e: name === 'skin' ? least(this.edge, p) : 0.5, w: this.trimmed } : { ao: shade(p, n) }), near);
    if (near) for (const c of this.covers) this.glass.skin(this.skin, { [c.name]: c.piece }, (p) => ({ e: c.f(...p) }), false);
  }

  // ---- details ----

  /** The dark halves of a wheel arch behind the hole. */
  wells() {
    const { form: f, b } = this;
    for (const a of [f.axle, -f.axle]) { const out = b.side(a, f.wheel + f.arch) - 0.035, R = f.arch + 0.012; this.side.spin(M.Under, [a, f.wheel, 0], [0, 0, 1], [[R, out], [R, 0.56], [0.1, 0.56]], this.near ? 14 : 7, { from: Math.PI - 0.5, to: Math.PI * 2 + 0.5, crease: 0.3, tag: (i) => ({ ao: i ? 0.12 : 0.45 }) }); }
  }

  /** A plate with letters. `way` is 1 at the front, -1 at the rear. */
  plate(y: number, way: 1 | -1, lean = 0) {
    const { b } = this, q = way > 0 ? b.onFront(y, 0) : b.onRear(y, 0), x = q.p[0] + way * 0.012, w = 0.152, h = 0.076, n = unit([way, lean, 0]), up: V3 = [-lean * way, 1, 0], m = this.mid;
    m.box(M.Trim, [x - way * 0.006, y, 0], [0.012, h * 2 + 0.016, w * 2 + 0.016], 0.004, { turn: (p) => [p[0] + -lean * way * p[1], p[1], p[2]] });
    const v = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => m.vert(plus(plus([x + way * 0.002, y, 0], [0, 0, 1], -s * w * way), up, t * h), n, M.Plate, { u: (s + 1) / 2, v: (t + 1) / 2 }));
    m.quad(v[0], v[1], v[2], v[3]);
  }

  /** A wing mirror: a painted shell with a dark foot and a real mirror. */
  mirror(x: number, y: number, o: { w?: number; h?: number; d?: number; foot?: M; shell?: M } = {}) {
    const { b, near } = this, w = o.w ?? 0.21, h = o.h ?? 0.135, d = o.d ?? 0.1, s = b.side(x, y), z0 = s + 0.055, m = this.side, N = near ? 14 : 6, rings = near ? [0, 0.02, 0.08, 0.2, 0.5, 0.8, 0.92, 0.98, 1] : [0, 0.5, 1];
    const size = (t: number) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t * 1.96 - 0.98), 3.2)), 1 / 3.2);
    const row = (t: number, k = 1, dx = 0): V3[] => Array.from({ length: N }, (_, j) => { const a = (j / N) * Math.PI * 2, c = Math.cos(a), e = Math.sin(a), r = Math.pow(Math.abs(c) ** 2.6 + Math.abs(e) ** 2.6, -1 / 2.6) * size(t) * k; const px = c * r * (c > 0 ? d : d * 0.34); return [x + px - 0.05 * t + dx, y + e * r * h * 0.5 * (1 - 0.14 * t) + 0.012 * t, z0 + w * t]; });
    m.loft(rings.map((t) => row(t)), (_, j) => { const a = ((j + 0.5) / N) * Math.PI * 2; return Math.sin(a) < -0.55 ? M.Trim : o.shell ?? M.Paint; }, { ring: true, out: (p) => [p[0] - x + 0.02, p[1] - y, 0], crease: 1.25 });
    if (near) { const face = Array.from({ length: 12 }, (_, j) => { const a = (j / 12) * Math.PI * 2, c = Math.cos(a), e = Math.sin(a), r = Math.pow(Math.abs(c) ** 3 + Math.abs(e) ** 3, -1 / 3); return [x - d * 0.34 - 0.03 * (0.5 + c * r * 0.42) - 0.012, y + e * r * h * 0.4 + 0.008, z0 + w * (0.5 + c * r * 0.42)] as V3; }), n = unit([-1, 0.02, -0.16]), c = m.vert([x - d * 0.34 - 0.027, y + 0.008, z0 + w * 0.5], n, M.Mirror); const v = face.map((p) => m.vert(p, n, M.Mirror)); v.forEach((a, j) => m.face(c, a, v[(j + 1) % 12]));
      m.tube(M.Turn, [0.35, 0.6, 0.85].map((t) => { const p = row(t, 1.0)[0]; return [p[0] - 0.012, y + 0.018, p[2]] as V3; }), 0.007, 5, { flat: 0.6, tag: { w: 1 } }); }
    m.tube(o.foot ?? M.Trim, [[x + 0.005, y - h * 0.38, s - 0.02], [x + 0.005, y - h * 0.34, s + 0.05], [x, y - h * 0.18, z0 + 0.05]], (t) => 0.032 - 0.006 * t, near ? 8 : 4, { flat: 0.55, up: [0, 1, 0] });
  }

  /** A pull handle over its hollow. The hollow itself is a dent of the body (see `Form.dents`). */
  handle(x: number, y: number, m: M = M.Paint, long = 0.2) {
    if (!this.near) return; const pts = [-0.5, -0.4, -0.2, 0, 0.2, 0.4, 0.5].map((t): V3 => { const q = this.b.onSide(x + t * long, y); const up = 0.026 * Math.sqrt(Math.max(0, 1 - (t * 2) ** 4)); return plus(q.p, [0, 0, 1], up - 0.004); });
    this.side.tube(m, pts, (t) => 0.0125 - 0.0045 * Math.abs(t * 2 - 1) ** 3, 6, { flat: 0.62, up: [0, 0, 1], tag: { ao: 0.9 } });
  }

  /** Wiper arms at the foot of the windscreen, drawn along the glass. */
  wipers(foot: number, list: { z: number; to: number; long: number }[]) {
    if (!this.near) return; const { b } = this, on = (x: number, z: number, h: number) => { const q = b.onTop(x, Math.abs(z)); return plus(q.p[2] * z < 0 ? [q.p[0], q.p[1], z] : q.p, z < 0 ? [q.n[0], q.n[1], -q.n[2]] : q.n, h); };
    for (const w of list) {
      const line = (z: number, up: number) => { let x = foot; for (let i = 0; i < 5; i++) x += foot - up - b.back(x, z); return x; };
      const tip: V3 = on(line(w.to, 0.1), w.to, 0.02), base: V3 = on(line(w.z, -0.045), w.z, 0.014); this.mid.tube(M.Trim, [base, mix3(base, tip, 0.5), tip], (t) => 0.009 - 0.004 * t, 4, { flat: 0.5 });
      const s = Math.sign(w.to - w.z); this.mid.tube(M.Rubber, Array.from({ length: 6 }, (_, i) => { const t = i / 5, z = w.to + s * w.long * (t - 0.52); return on(line(z, 0.055 + 0.09 * t), z, 0.009); }), 0.0065, 4, { flat: 1.5 });
    }
  }

  /** What is seen through the glass: walls, dash, wheel, seats. `rows` are the middles of the rows of seats. */
  cabin(o: { floor: number; dash: number; hip: number; rows: number[]; bench?: number; back: number; head: number; seat?: number; wall?: number; bulk?: boolean }) {
    if (!this.near) return; const { b, form } = this, m = this.mid, s = this.side, t: Tag = { ao: 0.6 };
    const gap = 0.05, inner: Field = (x, y, z) => b.g(x, y, z) + gap;
    const room: Field = (x, y) => Math.max(o.floor + 0.02 - y, x - (o.dash + 0.32), o.back - x), glass = this.covers.filter((c) => !c.name.startsWith('lamp')).map((c) => c.f);
    const open: Field = (x, y, z) => { let v = 1; for (const f of glass) v = Math.min(v, f(x + (x > o.dash - 0.1 ? 0.02 : 0), y + (b.dSide(x, y, z) < -0.12 ? 0.04 : 0), b.dSide(x, y, z) > -0.12 ? z + 0.05 : z)); return v + 0.004; };
    const lo = o.floor - 0.1, cage: Cage = { x: [o.back - 0.15, o.back + 0.3, (o.back + o.dash) / 2, o.dash - 0.4, o.dash + 0.1, o.dash + 0.45], y: [lo, b.belt(0) - 0.05, b.belt(0) + 0.2, 2.6], z: [0, 0.5, form.wide[0][1] + 0.3], spine: [o.back + 0.35, o.dash - 0.35], at: b.belt(0) - 0.1, open: true };
    const liner = new Skin(inner, cage, { off: 0.014, bend: 0.9, min: 0.06, max: 0.6, line: 0.012, turn: 0.5 }, [open]); liner.cut({ name: 'room', f: room }); liner.cut({ name: 'open', f: open, of: ['room'] }); liner.thin({ off: 0.016, tilt: 0.5, gloss: 0.5, line: 0.012, shiny: () => false, marks: [] });
    s.skin(liner, { skin: null, room: { m: M.Liner, flip: true, tag: t }, open: null }, () => ({}), false);
    const W = b.side(0, b.belt(0) - 0.15) - 0.07; m.box(M.Cabin, [(o.back + o.dash + 0.3) / 2, o.floor, 0], [o.dash - o.back + 0.26, 0.03, W * 2], 0.005, { faces: 'Y', tag: { ao: 0.3 } });
    // Dash with a hood over the dials, and a tall screen in the middle.
    const dy = b.belt(o.dash) - 0.015, dw = b.side(o.dash - 0.05, dy) - 0.075;
    m.loft([[o.dash + 0.36, dy - 0.02], [o.dash + 0.05, dy], [o.dash - 0.09, dy - 0.015], [o.dash - 0.13, dy - 0.07], [o.dash - 0.08, dy - 0.17], [o.dash - 0.02, dy - 0.42]].map(([x, y]) => [-1, -0.5, 0, 0.5, 1].map((k): V3 => [x - 0.05 * (1 - k * k) * (y < dy - 0.03 ? 0 : 1), y, k * dw])), M.Cabin, { out: () => [-0.6, 0.8, 0], tag: t });
    const sx = -0.37; m.box(M.Cabin, [o.dash - 0.12, dy + 0.015, sx], [0.16, 0.05, 0.34], 0.02, { tag: t }); m.box(M.Pocket, [o.dash - 0.13, dy + 0.02, 0], [0.012, 0.15, 0.26], 0.005, { turn: (p) => [p[0] + p[1] * 0.25, p[1], p[2]] });
    const hub: V3 = [o.dash - 0.36, dy - 0.05, sx], ax = unit([-0.92, 0.38, 0]), ux = unit(cross(ax, [0, 0, 1])); const R = 0.185; m.tube(M.Cabin, Array.from({ length: 15 }, (_, i) => { const a = (i / 14) * Math.PI * 2; return plus(plus(hub, [0, 0, 1], Math.cos(a) * R), ux, Math.sin(a) * R); }), 0.015, 5, { cap: false, up: ax, tag: t }); m.box(M.Cabin, plus(hub, ax, -0.02), [0.05, 0.1, 0.13], 0.02, { tag: t }); m.box(M.Cabin, plus(hub, ax, -0.015), [0.02, 0.03, 0.35], 0.008, { tag: t });
    m.box(M.Cabin, [o.dash - 0.62, o.hip - 0.02, 0], [0.75, 0.2, 0.2], 0.03, { tag: t });
    const seat = (x: number, z: number, w: number, head: number) => {
      const lean = 0.34, h = o.hip, tall = o.seat ?? 0.56, back = (p: V3): V3 => [p[0] - p[1] * lean, p[1], p[2]];
      m.box(M.Seat, [x + 0.24, h, z], [0.5, 0.15, w], 0.05, { turn: (p) => [p[0], p[1] + p[0] * 0.16, p[2]], tag: t });
      const rows: V3[][] = [[0, 1, 0.1], [0.45, 1, 0.12], [0.85, 0.86, 0.1], [1, 0.7, 0.05]].map(([u, k, d]) => Array.from({ length: 8 }, (_, j) => { const a = ((j + 0.5) / 8) * Math.PI * 2, c = Math.cos(a), e = Math.sin(a), r = Math.pow(c ** 4 + e ** 4, -0.25); return plus([x, h + 0.04, z], back([c * r * d * 0.75, u * tall, e * r * w * 0.5 * k])); }));
      rows.push(Array.from({ length: 8 }, () => plus([x, h + 0.05, z], back([0, tall, 0])))); m.loft(rows, M.Seat, { ring: true, out: (p) => [p[0] - x + (p[1] - h) * lean, 0.2, p[2] - z], tag: t });
      for (const hz of head > 1 ? [-w * 0.3, w * 0.3] : [0]) { m.box(M.Seat, plus([x, h + 0.04, z + hz], back([0.02, tall + 0.115, 0])), [0.09, 0.17, 0.25], 0.035, { turn: (p) => [p[0] - p[1] * 0.2, p[1], p[2]], tag: t }); m.box(M.Pocket, plus([x, h + 0.04, z + hz], back([0.0, tall + 0.02, 0])), [0.015, 0.09, 0.12], 0.004, { tag: t }); }
    };
    o.rows.forEach((x, i) => { if (i + 1 === (o.bench ?? 2)) seat(x, 0, W * 1.72, 2); else for (const z of [-0.37, 0.37]) seat(x, z, 0.5, 1); });
    m.box(M.Cabin, [o.dash - 0.33, o.head, 0], [0.02, 0.065, 0.25], 0.012, { tag: t });
    if (o.bulk) m.loft(Array.from({ length: 7 }, (_, i) => { const y = lerp(o.floor, b.rail(o.back) - 0.09, i / 6), w = b.side(o.back, y) - (i > 5 ? 0.16 : 0.07); return [-1, 1].map((k): V3 => [o.back + 0.02, y, k * w]); }), M.Liner, { out: () => [1, 0, 0], tag: t });
  }

  /** A satin line along the lower edge, round the nose and round the tail: at night it is what tells a dark car from the road. */
  skirt(sill: number, nose: number, tail: number, out = 0.004) {
    if (!this.near) return; const { form: f, b, side: s } = this, a = f.axle - f.arch - 0.07, wide = b.side(0, 0.6) * 0.86;
    if (sill) s.tube(M.Steel, Array.from({ length: 9 }, (_, i) => { const q = b.onSide(lerp(a, -a, i / 8), sill); return plus(q.p, q.n, out); }), 0.0055, 5);
    for (const [y, rear] of [[nose, false], [tail, true]] as const) if (y) s.tube(M.Steel, this.along(0, wide, () => y, -out, 9, rear), 0.0055, 5, { cap: false });
  }

  /** Simple wheels for a car seen from afar. */
  discs() {
    if (this.near) return; const { form: f } = this, z = f.track / 2 + f.tyre / 2, r = f.wheel;
    for (const a of [f.axle, -f.axle]) { this.side.spin((i) => (i < 2 ? M.Tyre : i === 2 ? M.Rim : M.Rim), [a, r, 0], [0, 0, 1], [[r * 0.99, z - f.tyre], [r, z - 0.02], [r * 0.7, z], [r * 0.62, z - 0.02], [0.001, z - 0.035]], 11, { crease: 0.4, tag: (i) => ({ v: i }) }); }
  }

  done(): { solid: Model; glass: Model } { const solid = new Model().take(this.side).take(this.side, true).take(this.mid), glass = new Model().take(this.glass).take(this.glass, true).take(this.midGlass); return { solid, glass }; }

  /** Points along a lamp: count round the corner, height, depth under the skin. */
  along(from: number, to: number, y: (t: number) => number, deep: number | ((t: number) => number), n = 8, rear = false): V3[] { return Array.from({ length: n }, (_, i) => { const t = i / (n - 1), q = this.b.atWrap(lerp(from, to, t), y(t), rear); return plus(q.p, q.n, -(typeof deep === 'function' ? deep(t) : deep)); }); }
}

/** Rays through a box that fits the car. */
export const cageFor = (f: Form, nx = 15): Cage => {
  const x1 = f.front.reduce((a, p) => Math.max(a, p[1]), -9) + 0.08, x0 = f.rear.reduce((a, p) => Math.min(a, p[1]), 9) - 0.08, top = f.top.reduce((a, p) => Math.max(a, p[1]), 0) + 0.06, w = f.wide.reduce((a, p) => Math.max(a, p[1]), 0) + 0.06, mid = f.belt.reduce((a, p) => a + p[1], 0) / f.belt.length;
  return { x: Array.from({ length: nx }, (_, i) => lerp(x0, x1, i / (nx - 1))), y: [0.1, 0.3, 0.5, 0.7, mid, (mid + top) / 2, top], z: [0, 0.3, 0.6, w], spine: [x0 + 0.75, x1 - 0.75], at: 0.55 };
};
export { inside, join, type Pt };
