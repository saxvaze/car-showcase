/**
 * Turns drawn lettering into lines: `centre` finds the path a glass tube would be bent along, `outline` the edge a sheet
 * of metal would be cut along. Both work on plain grey pixels and know nothing about canvases, so they can be tested.
 */
export type Point = [number, number];

/** Zhang and Suen: peels a shape until only a line of single pixels is left. `bits` is changed. */
export function thin(bits: Uint8Array, w: number, h: number) {
  const gone: number[] = [];
  for (let changed = true; changed;) {
    changed = false;
    for (const pass of [0, 1]) {
      gone.length = 0;
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x; if (!bits[i]) continue;
        const a = bits[i - w], b = bits[i - w + 1], c = bits[i + 1], d = bits[i + w + 1], e = bits[i + w], f = bits[i + w - 1], g = bits[i - 1], k = bits[i - w - 1], n = a + b + c + d + e + f + g + k;
        if (n < 2 || n > 6) continue;
        const turns = +(!a && !!b) + +(!b && !!c) + +(!c && !!d) + +(!d && !!e) + +(!e && !!f) + +(!f && !!g) + +(!g && !!k) + +(!k && !!a); if (turns !== 1) continue;
        if (pass ? a && c && g || a && e && g : a && c && e || c && e && g) continue;
        gone.push(i);
      }
      if (gone.length) { changed = true; for (const i of gone) bits[i] = 0; }
    }
  }
  return bits;
}

const AROUND: Point[] = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];
/** Follows the single pixels into as few and as long lines as possible, going straight on where lines cross. */
export function centre(grey: Uint8Array, w: number, h: number, o: { smooth?: number; min?: number } = {}): Point[][] {
  const bits = thin(Uint8Array.from(grey, (v) => (v > 127 ? 1 : 0)), w, h), seen = new Uint8Array(w * h), out: Point[][] = [];
  const near = (x: number, y: number) => AROUND.filter(([dx, dy]) => bits[(y + dy) * w + x + dx]);
  const walk = (x: number, y: number): Point[] => {
    const line: Point[] = [[x, y]]; seen[y * w + x] = 1; let hx = 0, hy = 0;
    for (;;) {
      let best: Point | null = null, score = -9;
      for (const [dx, dy] of near(x, y)) { if (seen[(y + dy) * w + x + dx]) continue; const l = Math.hypot(dx, dy), s = hx || hy ? (dx * hx + dy * hy) / l / (Math.hypot(hx, hy) || 1) - (l > 1 ? 0.02 : 0) : l > 1 ? 0 : 1; if (s > score) { score = s; best = [dx, dy]; } }
      if (!best || (score < -0.3 && line.length > 3)) break;
      x += best[0]; y += best[1]; seen[y * w + x] = 1; line.push([x, y]); hx = hx * 0.75 + best[0]; hy = hy * 0.75 + best[1];
    }
    return line;
  };
  // Ends first, so that a stroke is one tube from tip to tip; closed rings are what is left.
  for (const ends of [true, false]) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (!bits[i] || seen[i] || (ends && near(x, y).length !== 1)) continue;
    const line = walk(x, y); if (line.length < (o.min ?? 8)) continue;
    // A line that starts beside another one is joined to it, so no gap shows.
    const first = line[0], last = line[line.length - 1], closed = !ends && Math.hypot(first[0] - last[0], first[1] - last[1]) < 2.5;
    const touch = (p: Point, q: Point): Point | null => { for (const [dx, dy] of AROUND) { const j = (p[1] + dy) * w + p[0] + dx; if (bits[j] && seen[j] && !(p[0] + dx === q[0] && p[1] + dy === q[1]) && !line.some((l) => l[0] === p[0] + dx && l[1] === p[1] + dy)) return [p[0] + dx, p[1] + dy]; } return null; };
    if (closed) line.push([...first]); else { const a = touch(first, line[1]), b = touch(last, line[line.length - 2]); if (a) line.unshift(a); if (b) line.push(b); }
    out.push(simplify(soften(line, o.smooth ?? 3, closed), 0.22));
  }
  return out;
}

/** Averages each point with its neighbours along the line. The ends stay, unless it is a ring. */
export function soften(line: Point[], times: number, ring = false): Point[] {
  let p = line.map((q) => [...q] as Point); const n = p.length; if (n < 4) return p;
  for (let k = 0; k < times * 3; k++) { const q = p.map((v) => [...v] as Point), m = n - 1; for (let i = ring ? 0 : 1; i < m; i++) { const a = p[ring ? (i - 1 + m) % m : i - 1], c = p[ring ? (i + 1) % m : i + 1]; q[i] = [p[i][0] * 0.5 + (a[0] + c[0]) * 0.25, p[i][1] * 0.5 + (a[1] + c[1]) * 0.25]; } if (ring) q[m] = [...q[0]]; p = q; }
  return p;
}

/** Leaves out points that lie on the way between others (Douglas and Peucker). */
export function simplify(line: Point[], off: number): Point[] {
  if (line.length < 3) return line;
  const keep = new Uint8Array(line.length); keep[0] = keep[line.length - 1] = 1; const todo: [number, number][] = [[0, line.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop()!, [ax, ay] = line[a], dx = line[b][0] - ax, dy = line[b][1] - ay, l = Math.hypot(dx, dy); let far = 0, at = -1;
    for (let i = a + 1; i < b; i++) { const px = line[i][0] - ax, py = line[i][1] - ay, d = l < 1e-6 ? Math.hypot(px, py) : Math.abs(px * dy - py * dx) / l; if (d > far) { far = d; at = i; } }
    if (far > off && at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return line.filter((_, i) => keep[i]);
}

/** The edges of a shape as closed rings, finer than a pixel because grey edges say where the border really is. Holes turn the other way round. */
export function outline(grey: Uint8Array, w: number, h: number, off = 0.25): Point[][] {
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : grey[y * w + x]), next = new Map<string, { to: string; p: Point }>(), cut = (a: number, b: number) => (127.5 - a) / (b - a || 1);
  for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
    const a = at(x, y), b = at(x + 1, y), c = at(x + 1, y + 1), d = at(x, y + 1), k = +(a > 127) | (+(b > 127) << 1) | (+(c > 127) << 2) | (+(d > 127) << 3); if (!k || k === 15) continue;
    const top: [string, Point] = [`h${x},${y}`, [x + cut(a, b), y]], bottom: [string, Point] = [`h${x},${y + 1}`, [x + cut(d, c), y + 1]], left: [string, Point] = [`v${x},${y}`, [x, y + cut(a, d)]], right: [string, Point] = [`v${x + 1},${y}`, [x + 1, y + cut(b, c)]];
    const go = (p: [string, Point], q: [string, Point]) => next.set(p[0], { to: q[0], p: p[1] });
    switch (k) { case 1: go(left, top); break; case 2: go(top, right); break; case 3: go(left, right); break; case 4: go(right, bottom); break; case 5: go(left, top); go(right, bottom); break; case 6: go(top, bottom); break; case 7: go(left, bottom); break; case 8: go(bottom, left); break; case 9: go(bottom, top); break; case 10: go(top, right); go(bottom, left); break; case 11: go(bottom, right); break; case 12: go(right, left); break; case 13: go(right, top); break; case 14: go(top, left); break; }
  }
  const rings: Point[][] = [];
  for (const key of [...next.keys()]) { let k = key; const ring: Point[] = []; while (next.has(k)) { const s = next.get(k)!; next.delete(k); ring.push(s.p); k = s.to; } if (ring.length > 6) { ring.push([...ring[0]]); const half = ring.length >> 1, s = [...simplify(ring.slice(0, half + 1), off), ...simplify(ring.slice(half), off).slice(1, -1)]; if (s.length > 2) rings.push(s); } }
  return rings;
}
export const area = (r: Point[]) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
