/**
 * The words "Chrome Hour" as a hand would bend them out of one rod, the way badge makers did in the fifties.
 * Every stroke is a line of points in letter units: 0 is the line it stands on, 1 the height of a small letter.
 * A third number makes the rod thinner or thicker there.
 */
export type Point = readonly [x: number, y: number, w?: number];
export interface Dot { x: number; y: number; r: number }

const LETTERS: Record<string, { strokes: Point[][]; width: number }> = {
  C: { width: 2.12, strokes: [[[1.62, 1.42, 0.5], [1.98, 1.5, 0.8], [2.16, 1.92], [1.82, 2.34], [1.2, 2.36], [0.52, 1.92, 1.12], [0.16, 1.14, 1.18], [0.4, 0.36, 1.12], [1.0, 0.0], [1.66, 0.1, 0.9], [2.2, 0.52, 0.72], [2.5, 0.98, 0.66]]] },
  h: { width: 1.36, strokes: [[[0.38, 0.98, 0.66], [0.62, 1.5, 0.7], [0.72, 2.06, 0.8], [0.5, 2.34, 0.86], [0.24, 2.06, 0.95], [0.14, 1.3, 1.1], [0.12, 0.6, 1.1], [0.12, 0, 1]], [[0.12, 0.2, 0.7], [0.34, 0.76, 0.74], [0.68, 1.0, 0.95], [0.96, 0.82, 1.08], [0.98, 0.4, 1.08], [1.12, 0.04], [1.38, 0.12, 0.76], [1.62, 0.56, 0.66]]] },
  r: { width: 1.24, strokes: [[[0.26, 0.56, 0.66], [0.42, 0.98, 0.76], [0.46, 1.24, 0.86], [0.62, 1.02, 0.9], [0.88, 0.98, 1.0], [1.0, 0.78, 1.08], [0.92, 0.36, 1.08], [1.06, 0.03], [1.24, 0.1, 0.78], [1.4, 0.36, 0.7]]] },
  o: { width: 1.22, strokes: [[[0.98, 0.86], [0.66, 1.02], [0.28, 0.8, 1.05], [0.14, 0.42, 1.1], [0.34, 0.06, 1.05], [0.72, 0.02], [1.02, 0.34, 1.05], [1.0, 0.74, 1.05], [0.78, 0.98, 0.95], [0.86, 0.84, 0.72], [1.14, 0.78, 0.68], [1.4, 0.92, 0.7]]] },
  m: { width: 1.9, strokes: [[[0.18, 0.92, 0.7], [0.32, 1.0, 0.86], [0.38, 0.72, 1.04], [0.36, 0, 1]], [[0.36, 0.24, 0.7], [0.54, 0.76, 0.76], [0.82, 1.0, 0.96], [1.04, 0.8, 1.06], [1.04, 0, 1]], [[1.04, 0.24, 0.7], [1.22, 0.76, 0.76], [1.5, 1.0, 0.96], [1.72, 0.8, 1.08], [1.72, 0.36, 1.08], [1.86, 0.03], [2.1, 0.12, 0.76], [2.3, 0.42, 0.66]]] },
  e: { width: 1.1, strokes: [[[0.4, 0.42, 0.66], [0.74, 0.56, 0.78], [0.98, 0.8, 0.96], [0.78, 1.02], [0.38, 0.86, 1.08], [0.2, 0.44, 1.12], [0.42, 0.06, 1.06], [0.84, 0.03, 0.9], [1.24, 0.3, 0.66], [1.42, 0.5, 0.42]]] },
  H: { width: 2.3, strokes: [[[0.02, 1.76, 0.5], [0.1, 2.12, 0.8], [0.44, 2.34], [0.74, 2.16, 1.08], [0.74, 1.4, 1.16], [0.62, 0.5, 1.12], [0.32, 0.0], [0.0, 0.12, 0.8], [-0.1, 0.42, 0.62]], [[2.18, 2.5, 0.6], [1.94, 2.24, 1], [1.84, 1.5, 1.16], [1.8, 0.6, 1.14], [1.94, 0.06], [2.24, 0.14, 0.76], [2.44, 0.5, 0.66]], [[0.1, 0.98, 0.45], [0.5, 1.2, 0.76], [1.1, 1.14, 0.96], [1.84, 1.2, 0.9], [2.42, 1.52, 0.42]]] },
  u: { width: 1.44, strokes: [[[0.16, 0.92, 0.68], [0.3, 1.0, 0.86], [0.34, 0.7, 1.06], [0.36, 0.28, 1.08], [0.62, 0.0], [0.96, 0.2, 0.86], [1.18, 0.62, 0.8]], [[1.2, 1.0, 1], [1.18, 0.4, 1.1], [1.32, 0.03], [1.52, 0.14, 0.76], [1.7, 0.56, 0.7]]] },
};
/** Upright letters lean this much: a car badge is never seen standing still. */
const LEAN = 0.42;

/** A smooth curve through the points, cut into small even steps. */
export function bend(points: readonly Point[], step: number, rod: number): Dot[] {
  const out: Dot[] = [], at = (i: number) => points[Math.min(points.length - 1, Math.max(0, i))];
  for (let i = 0; i < points.length - 1; i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), far = Math.hypot(c[0] - b[0], c[1] - b[1]), n = Math.max(2, Math.ceil(far / step)), k = 0.5;
    // Tangents shortened where the neighbours are uneven, so that no loop gets a dent.
    const l0 = Math.hypot(b[0] - a[0], b[1] - a[1]) || far, l2 = Math.hypot(d[0] - c[0], d[1] - c[1]) || far, t1 = [0, 1].map((q) => (((b[q] as number) - (a[q] as number)) / l0 + ((c[q] as number) - (b[q] as number)) / far) * k * far), t2 = [0, 1].map((q) => (((c[q] as number) - (b[q] as number)) / far + ((d[q] as number) - (c[q] as number)) / l2) * k * far);
    for (let j = 0; j < n; j++) { const t = j / n, t3 = t * t * t, tt = t * t, h0 = 2 * t3 - 3 * tt + 1, h1 = t3 - 2 * tt + t, h2 = 3 * tt - 2 * t3, h3 = t3 - tt, w = t * t * (3 - 2 * t); out.push({ x: h0 * b[0] + h1 * t1[0] + h2 * c[0] + h3 * t2[0], y: h0 * b[1] + h1 * t1[1] + h2 * c[1] + h3 * t2[1], r: rod * ((b[2] ?? 1) * (1 - w) + (c[2] ?? 1) * w) }); }
  }
  const l = points[points.length - 1]; out.push({ x: l[0], y: l[1], r: rod * (l[2] ?? 1) }); return out;
}

/** Both words as one string of beads, y up, leaning. `tail` is how far the last stroke runs out into the line the name stands on. */
export function wordmark(o: { rod?: number; tail?: number; step?: number } = {}): { dots: Dot[]; width: number; top: number; bottom: number; left: number } {
  const { rod = 0.108, tail = 3, step = 0.012 } = o, dots: Dot[] = []; let x = 0;
  const word = (text: string, last: boolean) => { [...text].forEach((c, i) => { const l = LETTERS[c]; for (const [n, s] of l.strokes.entries()) { let points = s; if (last && i === text.length - 1 && n === l.strokes.length - 1) points = [...s.slice(0, -3), [1.0, 0.1, 1], [1.3, 0.0, 0.86], [2.0, -0.02, 0.55], [1.3 + tail, -0.02, 0.12]]; for (const d of bend(points, step, rod)) dots.push({ x: x + d.x + d.y * LEAN, y: d.y, r: d.r }); } x += l.width; }); };
  word('Chrome', false); x += 0.98; word('Hour', true);
  const xs = dots.map((d) => d.x), ys = dots.map((d) => d.y); return { dots, left: Math.min(...xs) - rod * 1.3, width: Math.max(...xs) - Math.min(...xs) + rod * 1.3, top: Math.max(...ys) + rod * 1.3, bottom: Math.min(...ys) - rod * 1.3 };
}
