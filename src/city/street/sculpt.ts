import * as THREE from 'three/webgpu';

/**
 * Shapes for everything that stands on the street. A shape is plain lists of numbers; it is built once and
 * stamped into the big geometry of its part of the city, so hundreds of things are one draw call.
 * What a surface is made of is stored per corner: colour, roughness, metalness and its own light.
 */
export interface Skin { /** Linear albedo, 0..1 each. */ c: readonly [number, number, number]; /** Roughness, metalness. */ r: number; m: number; /** Own light, linear radiance 0..24. */ g?: number; /** 1: rows of rivets, 2: ribbed steel, 3: bark, 4: tread plate. */ k?: number }
export type V3 = readonly [number, number, number];
export interface Shape { pos: number[]; nor: number[]; col: number[]; srf: number[]; uv: number[]; idx: number[] }
/** A piece of the print sheet: left, top, right, bottom, 0..1. */
export type Print = readonly [number, number, number, number];
/** The white corner of the print sheet: where everything points that has nothing printed on it. */
export const BLANK = 0.0015;

const hex = new THREE.Color();
export const skin = (color: string, r: number, m = 0, g = 0, k = 0): Skin => { hex.set(color); return { c: [hex.r, hex.g, hex.b], r, m, g, k }; };
/** The same surface a little lighter or darker. */
export const shade = (s: Skin, k: number): Skin => ({ ...s, c: [Math.min(1, s.c[0] * k), Math.min(1, s.c[1] * k), Math.min(1, s.c[2] * k)] });

const v = new THREE.Vector3(), n3 = new THREE.Matrix3(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);

export class Sculpt implements Shape {
  pos: number[] = []; nor: number[] = []; col: number[] = []; srf: number[] = []; uv: number[] = []; idx: number[] = [];
  private base = new THREE.Matrix4();
  private s: Skin = { c: [0.2, 0.2, 0.2], r: 0.6, m: 0 };

  use(s: Skin) { this.s = s; return this; }

  /** Works in its own space: moved, then turned. */
  at(x: number, y: number, z: number, draw: (s: Sculpt) => void, turn: { x?: number; y?: number; z?: number } = {}) {
    const old = this.base; this.base = old.clone().multiply(new THREE.Matrix4().compose(v.set(x, y, z), q.setFromEuler(e.set(turn.x ?? 0, turn.y ?? 0, turn.z ?? 0, 'YXZ')), one));
    draw(this); this.base = old; return this;
  }

  raw(pos: ArrayLike<number>, nor: ArrayLike<number>, idx: ArrayLike<number>, uv?: ArrayLike<number>) {
    const from = this.pos.length / 3, n = pos.length / 3, { c, r, m, g = 0, k = 0 } = this.s; n3.getNormalMatrix(this.base);
    for (let i = 0; i < n; i++) {
      v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).applyMatrix4(this.base); this.pos.push(v.x, v.y, v.z);
      v.set(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]).applyMatrix3(n3).normalize(); this.nor.push(v.x, v.y, v.z);
      // Square roots: dark colours keep their steps in eight bits.
      this.col.push(Math.sqrt(c[0]), Math.sqrt(c[1]), Math.sqrt(c[2]), k / 8); this.srf.push(r, m, Math.sqrt(g / 24), 0);
      if (uv) this.uv.push(uv[i * 2], uv[i * 2 + 1]); else this.uv.push(BLANK, BLANK);
    }
    for (let i = 0; i < idx.length; i++) this.idx.push(from + idx[i]);
    return this;
  }

  /** A block with broken edges that catch the light. Middle and full size. */
  box(w: number, h: number, d: number, x = 0, y = 0, z = 0, bevel = Math.min(w, h, d) * 0.12) {
    const P: number[] = [], N: number[] = [], I: number[] = [], a = [w / 2, h / 2, d / 2], b = Math.min(bevel, a[0], a[1], a[2]), id = (sx: number, sy: number, sz: number, ax: number) => (((sx > 0 ? 1 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 4 : 0)) * 3 + ax);
    for (let i = 0; i < 8; i++) for (let ax = 0; ax < 3; ax++) { const s = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]; for (let k = 0; k < 3; k++) { P.push(s[k] * (a[k] - (k === ax ? 0 : b)) + [x, y, z][k]); N.push(k === ax ? s[k] : 0); } }
    const quad = (p: number, r: number, s: number, t: number, flip: boolean) => { if (flip) I.push(p, s, r, r, s, t); else I.push(p, r, s, s, r, t); };
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) { const u = (ax + 1) % 3, w2 = (ax + 2) % 3, c = (i: number, j: number) => { const t = [0, 0, 0]; t[ax] = s; t[u] = i; t[w2] = j; return id(t[0], t[1], t[2], ax); }; quad(c(-1, -1), c(1, -1), c(-1, 1), c(1, 1), s < 0); }
    if (b > 0) {
      for (let ax = 0; ax < 3; ax++) { const u = (ax + 1) % 3, w2 = (ax + 2) % 3; for (const i of [-1, 1]) for (const j of [-1, 1]) { const c = (s: number, f: number) => { const t = [0, 0, 0]; t[ax] = s; t[u] = i; t[w2] = j; return id(t[0], t[1], t[2], f); }; quad(c(-1, u), c(1, u), c(-1, w2), c(1, w2), i * j > 0); } }
      for (let i = 0; i < 8; i++) { const odd = ((i & 1) + ((i >> 1) & 1) + ((i >> 2) & 1)) % 2 === 1; I.push(i * 3, ...(odd ? [i * 3 + 1, i * 3 + 2] : [i * 3 + 2, i * 3 + 1])); }
    }
    return this.raw(P, N, I);
  }

  /** Turned on a lathe round the y axis: [radius, height] from bottom to top. Corners sharper than `crease` radians stay sharp. */
  lathe(profile: readonly (readonly [number, number])[], seg = 12, o: { crease?: number; from?: number; to?: number; flute?: number } = {}) {
    const P: number[] = [], N: number[] = [], I: number[] = [], crease = Math.cos(o.crease ?? 0.7), a0 = o.from ?? 0, a1 = o.to ?? Math.PI * 2, rows: [number, number, number, number][] = [];
    for (let i = 0; i < profile.length; i++) {
      const [r, y] = profile[i], side = (a: readonly [number, number], b: readonly [number, number]) => { const dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; };
      const n0 = i > 0 ? side(profile[i - 1], profile[i]) : null, n1 = i < profile.length - 1 ? side(profile[i], profile[i + 1]) : null;
      if (n0 && n1 && n0[0] * n1[0] + n0[1] * n1[1] < crease) rows.push([r, y, n0[0], n0[1]], [r, y, n1[0], n1[1]]);
      else { const a = n0 ?? n1!, b = n1 ?? n0!, l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1; rows.push([r, y, (a[0] + b[0]) / l, (a[1] + b[1]) / l]); }
    }
    for (const [r, y, nr, ny] of rows) for (let j = 0; j <= seg; j++) { const a = a0 + ((a1 - a0) * j) / seg, f = o.flute && j % 2 ? 1 - o.flute : 1; P.push(Math.sin(a) * r * f, y, Math.cos(a) * r * f); N.push(Math.sin(a) * nr, ny, Math.cos(a) * nr); }
    for (let i = 0; i < rows.length - 1; i++) { if (rows[i][0] === rows[i + 1][0] && rows[i][1] === rows[i + 1][1]) continue; for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1; if (rows[i][0] > 1e-5) I.push(a, b, d); if (rows[i + 1][0] > 1e-5) I.push(a, d, c); } }
    return this.raw(P, N, I);
  }

  /** A straight round bar standing on y0. */
  rod(r: number, y0: number, y1: number, seg = 8, r1 = r) { return this.lathe([[0, y0], [r, y0], [r1, y1], [0, y1]], seg); }
  ball(r: number, y = 0, seg = 12, squash = 1) { const p: [number, number][] = []; for (let i = 0; i <= seg / 2; i++) { const a = -Math.PI / 2 + (Math.PI * i) / (seg / 2); p.push([Math.max(0, Math.cos(a) * r), y + Math.sin(a) * r * squash]); } return this.lathe(p, seg, { crease: 9 }); }

  /** A pipe along points. The radius may change on the way (t 0..1). */
  tube(points: readonly V3[], r: number | ((t: number) => number), seg = 6, caps = true) {
    const P: number[] = [], N: number[] = [], I: number[] = [], n = points.length, p = points.map((a) => new THREE.Vector3(...a)), side = new THREE.Vector3(), up = new THREE.Vector3(), t = new THREE.Vector3(), first = p[1].clone().sub(p[0]).normalize();
    side.set(Math.abs(first.y) > 0.9 ? 1 : 0, Math.abs(first.y) > 0.9 ? 0 : 1, 0).cross(first).normalize();
    for (let i = 0; i < n; i++) {
      t.copy(p[Math.min(n - 1, i + 1)]).sub(p[Math.max(0, i - 1)]).normalize(); side.addScaledVector(t, -side.dot(t)).normalize(); up.crossVectors(t, side);
      const rad = typeof r === 'number' ? r : r(i / (n - 1));
      for (let j = 0; j <= seg; j++) { const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); const x = side.x * c + up.x * s, y = side.y * c + up.y * s, z = side.z * c + up.z * s; P.push(p[i].x + x * rad, p[i].y + y * rad, p[i].z + z * rad); N.push(x, y, z); }
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1; I.push(a, b, d, a, d, c); }
    this.raw(P, N, I);
    if (caps) for (const end of [0, n - 1]) { const cp: number[] = [], cn: number[] = [], ci: number[] = [], w = end ? 1 : -1; t.copy(p[end]).sub(p[end ? n - 2 : 1]).normalize(); for (let j = 0; j < seg; j++) { const k = (end * (seg + 1) + j) * 3; cp.push(P[k], P[k + 1], P[k + 2]); cn.push(t.x, t.y, t.z); } for (let j = 1; j < seg - 1; j++) ci.push(...(w > 0 ? [0, j, j + 1] : [0, j + 1, j])); this.raw(cp, cn, ci); }
    return this;
  }

  /** A flat outline (counterclockwise, x right, y up) pushed out along z, with broken edges at the front and back. */
  slab(outline: readonly (readonly [number, number])[], depth: number, bevel = 0) {
    const n = outline.length, P: number[] = [], N: number[] = [], I: number[] = [], h = depth / 2, tri = THREE.ShapeUtils.triangulateShape(outline.map(([x, y]) => new THREE.Vector2(x, y)), []);
    const norm = outline.map((_, i) => { const a = outline[i], b = outline[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; });
    const inset = outline.map(([x, y], i) => { const a = norm[(i + n - 1) % n], b = norm[i], k = bevel / Math.max(0.3, 1 + a[0] * b[0] + a[1] * b[1]); return [x - (a[0] + b[0]) * k, y - (a[1] + b[1]) * k]; });
    for (const s of [1, -1]) { const at = P.length / 3; for (const [x, y] of inset) { P.push(x, y, s * h); N.push(0, 0, s); } for (const [a, b, c] of tri) I.push(...(s > 0 ? [at + a, at + b, at + c] : [at + a, at + c, at + b])); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, at = P.length / 3, [nx, ny] = norm[i]; for (const [k, z] of [[i, h - bevel], [j, h - bevel], [i, -h + bevel], [j, -h + bevel]]) { P.push(outline[k][0], outline[k][1], z); N.push(nx, ny, 0); } I.push(at, at + 2, at + 3, at, at + 3, at + 1); if (bevel > 0) { I.push(i, at, at + 1, i, at + 1, j); I.push(n + i, at + 3, at + 2, n + i, n + j, at + 3); } }
    return this.raw(P, N, I);
  }

  /** Something printed, facing +z. The middle of it is at x, y, z. */
  print(w: number, h: number, p: Print, x = 0, y = 0, z = 0, both = false) {
    const a = w / 2, b = h / 2; this.raw([x - a, y - b, z, x + a, y - b, z, x - a, y + b, z, x + a, y + b, z], [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], [0, 1, 2, 2, 1, 3], [p[0], 1 - p[3], p[2], 1 - p[3], p[0], 1 - p[1], p[2], 1 - p[1]]);
    if (both) this.at(x, y, z, (s) => s.print(w, h, p, 0, 0, 0.0005), { y: Math.PI });
    return this;
  }
  /** Any four corners: bottom left, bottom right, top left, top right. */
  quad(a: V3, b: V3, c: V3, d: V3, p?: Print) {
    const u = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2])).normalize(), m = [u.x, u.y, u.z];
    return this.raw([...a, ...b, ...c, ...d], [...m, ...m, ...m, ...m], [0, 1, 2, 2, 1, 3], p ? [p[0], 1 - p[3], p[2], 1 - p[3], p[0], 1 - p[1], p[2], 1 - p[1]] : undefined);
  }
}

export const sculpt = (draw: (s: Sculpt) => void): Sculpt => { const s = new Sculpt(); draw(s); return s; };

/** Points on a smooth curve through the given ones. */
export function curve(points: V3[], steps: number): V3[] { const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal'); return Array.from({ length: steps + 1 }, (_, i) => { const p = c.getPoint(i / steps); return [p.x, p.y, p.z] as V3; }); }

export const triangles = (s: Shape) => s.idx.length / 3;

interface Stamp { s: Shape; x: number; y: number; z: number; yaw: number; k: number; tint: number }
/** Collects shapes and turns them into one geometry. */
export class Heap {
  private list: Stamp[] = []; verts = 0; tris = 0;
  put(s: Shape, x = 0, y = 0, z = 0, yaw = 0, k = 1, tint = 1) { this.list.push({ s, x, y, z, yaw, k, tint }); this.verts += s.pos.length / 3; this.tris += s.idx.length / 3; }
  get empty() { return this.list.length === 0; }
  build(): THREE.BufferGeometry {
    const P = new Float32Array(this.verts * 3), N = new Float32Array(this.verts * 3), C = new Uint8Array(this.verts * 4), S = new Uint8Array(this.verts * 4), U = new Float32Array(this.verts * 2), I = this.verts > 65535 ? new Uint32Array(this.tris * 3) : new Uint16Array(this.tris * 3);
    let a = 0, b = 0;
    for (const { s, x, y, z, yaw, k, tint } of this.list) {
      const c = Math.cos(yaw), d = Math.sin(yaw), n = s.pos.length / 3, { pos, nor, col, srf, uv, idx } = s, t = Math.sqrt(tint);
      for (let i = 0; i < n; i++) {
        const p = i * 3, o = (a + i) * 3, px = pos[p], pz = pos[p + 2], nx = nor[p], nz = nor[p + 2]; P[o] = x + (px * c + pz * d) * k; P[o + 1] = y + pos[p + 1] * k; P[o + 2] = z + (pz * c - px * d) * k; N[o] = nx * c + nz * d; N[o + 1] = nor[p + 1]; N[o + 2] = nz * c - nx * d;
        const f = i * 4, g = (a + i) * 4; C[g] = Math.min(255, col[f] * t * 255 + 0.5); C[g + 1] = Math.min(255, col[f + 1] * t * 255 + 0.5); C[g + 2] = Math.min(255, col[f + 2] * t * 255 + 0.5); C[g + 3] = col[f + 3] * 255 + 0.5; S[g] = srf[f] * 255 + 0.5; S[g + 1] = srf[f + 1] * 255 + 0.5; S[g + 2] = Math.min(255, srf[f + 2] * 255 + 0.5); S[g + 3] = srf[f + 3] * 255 + 0.5;
        U[(a + i) * 2] = uv[i * 2]; U[(a + i) * 2 + 1] = uv[i * 2 + 1];
      }
      for (let i = 0; i < idx.length; i++) I[b + i] = a + idx[i];
      a += n; b += idx.length;
    }
    this.list = [];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('tint', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('surf', new THREE.BufferAttribute(S, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
