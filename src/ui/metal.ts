import type { Dot } from './script';

const mix = (a: number, b: number, t: number) => a + (b - a) * t, step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The same dark studio the car stands in, as a small piece of metal sees it: `y` is up, `x` to the right, both -1..1. Linear light. */
function studio(x: number, y: number): number {
  const lines = (at: number, w: number, k: number) => Math.exp(-(((y - at) / w) ** 2)) * k;
  // Sky side: a dim ceiling with two long lamps. Horizon: black. Below: the pool of light on the floor.
  const up = step(0.05, 0.16, y) * (0.05 + 0.16 * step(1, 0.15, y)) + lines(0.36 + x * 0.08, 0.085, 6) + lines(0.74 + x * 0.06, 0.055, 2.2), down = step(-0.1, -0.62, y) * 0.3 * step(-1.0, -0.62, y);
  return 0.012 + up + down;
}
const curve = (l: number) => { const c = (l * (2.51 * l + 0.03)) / (l * (2.43 * l + 0.59) + 0.14); return Math.min(1, Math.max(0, c)) ** (1 / 2.2); };

/** Beads to a relief: how far inside the metal each pixel is, in pixels (negative is outside). */
function relief(dots: Dot[], w: number, h: number, scale: number, ox: number, oy: number): Float32Array {
  const f = new Float32Array(w * h).fill(-9);
  for (const d of dots) {
    const x = ox + d.x * scale, y = oy - d.y * scale, r = d.r * scale, e = r + 1.5, x0 = Math.max(0, Math.floor(x - e)), x1 = Math.min(w - 1, Math.ceil(x + e)), y0 = Math.max(0, Math.floor(y - e)), y1 = Math.min(h - 1, Math.ceil(y + e));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const s = r - Math.hypot(i + 0.5 - x, j + 0.5 - y), k = j * w + i; if (s > f[k]) f[k] = s; }
  }
  return f;
}

export interface Badge { chrome: HTMLCanvasElement; glint: HTMLCanvasElement; /** Share of the height at which the line lies. */ line: number; ratio: number }

/** Bends the name out of chrome, `height` pixels tall. `glint` holds only its hottest edges, for a light that passes over. */
type Mark = { dots: Dot[]; width: number; top: number; bottom: number; left: number };
export function drawBadge(mark: Mark, height: number, flat = false): Badge {
  const fine = badge(mark, height * 2, flat), half = (c: HTMLCanvasElement) => { const o = document.createElement('canvas'); o.width = Math.ceil(c.width / 2); o.height = Math.ceil(c.height / 2); const g = o.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, c.width / 2, c.height / 2); return o; };
  return { ...fine, chrome: half(fine.chrome), glint: half(fine.glint) };
}
function badge(mark: Mark, height: number, flat: boolean): Badge {
  const scale = height / (mark.top - mark.bottom), w = Math.ceil(mark.width * scale), h = Math.ceil(height), ox = -mark.left * scale, oy = mark.top * scale, f = relief(mark.dots, w, h, scale, ox, oy), rod = 0.12 * 1.1 * scale;
  const canvas = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }, chrome = canvas(), glint = canvas(), a = chrome.getContext('2d')!, b = glint.getContext('2d')!, pa = a.createImageData(w, h), pb = b.createImageData(w, h);
  // A crowned rod: round at the edge, a softened ridge in the middle.
  const lift = (k: number) => { const t = Math.min(1, Math.max(0, f[k] / rod)); return Math.sqrt(1 - (1 - t) ** 2.2) * rod * 0.92; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const k = y * w + x, cover = Math.min(1, Math.max(0, f[k] + 0.5)); if (cover <= 0) continue; const p = k * 4;
    if (flat) { pa.data[p] = 236; pa.data[p + 1] = 238; pa.data[p + 2] = 241; pa.data[p + 3] = cover * 255; continue; }
    const l = x ? k - 1 : k, r = x < w - 1 ? k + 1 : k, u = y ? k - w : k, d = y < h - 1 ? k + w : k, nx = (lift(l) - lift(r)) * 0.5, ny = (lift(d) - lift(u)) * 0.5, n = 1 / Math.hypot(nx, ny, 1), X = nx * n, Y = ny * n, Z = n;
    // What the eye, straight in front, sees mirrored here.
    const rx = 2 * Z * X, ry = 2 * Z * Y, light = studio(rx, ry) + 0.5 * step(0.55, 1, 1 - Z) * step(0, 0.7, Y), across = x / w, tone = curve(light * (0.95 + 0.25 * Math.sin(across * 7 + 1)));
    const cool = ry > 0 ? 1 : 0; pa.data[p] = mix(255, 246, cool) * tone; pa.data[p + 1] = mix(247, 250, cool) * tone; pa.data[p + 2] = mix(238, 255, cool) * tone; pa.data[p + 3] = cover * 255;
    const hot = step(0.18, 0.42, ry) * step(0.95, 0.6, ry) + step(0.5, 0.9, rx) * 0.4; pb.data[p] = pb.data[p + 1] = pb.data[p + 2] = 255; pb.data[p + 3] = Math.min(1, hot) * cover * 255;
  }
  a.putImageData(pa, 0, 0); b.putImageData(pb, 0, 0); return { chrome, glint, line: oy / h, ratio: w / h };
}

/** A steel tag sprayed with metallic paint under clear lacquer: flakes you can see, one lamp mirrored across it, a bare cut edge. */
export function drawChip(color: string, w: number, h: number, second?: string): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!; const linear = (s: string) => { g.fillStyle = s; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => (v / 255) ** 2.2); }, base = linear(color), roof = second ? linear(second) : base, p = g.createImageData(w, h);
  let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647, line = (d: number, at: number, wide: number) => Math.exp(-(((d - at) / wide) ** 2)), pixel = 1 / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = (x + 0.5) / h, v = (y + 0.5) / h, wide = w / h, rim = Math.min(u, v, wide - u, 1 - v), spark = rand() * 0.6 + rand() * 0.4, d = v + (u - wide / 2) * 0.34 + 0.05 * Math.sin(u * 1.9), face = 0.16 + 1.7 * line(d, 0.36, 0.34) + 0.25 * line(d, 1.05, 0.3);
    // Bright where the flakes face the lamp, dark where the tag bends away. The lacquer mirrors the tube itself, thin and white.
    const metal = face * (0.62 + 0.76 * spark) + (spark > 0.93 ? 2.2 * face * (spark - 0.93) / 0.07 : 0), coat = 0.5 * line(d, 0.3, 0.02) + 0.12 * line(d, 0.42, 0.012) + 0.012 + 0.03 * line(d, 0.3, 0.12), cut = rim < pixel * 2.2 ? 0.07 : 0, k = (y * w + x) * 4;
    // A two-tone car wears its second colour on top, and so does its tag.
    const tone = second && v < 0.34 ? roof : base; for (let q = 0; q < 3; q++) p.data[k + q] = 255 * curve(tone[q] * metal + coat + cut); p.data[k + 3] = 255;
  }
  g.putImageData(p, 0, 0); return c;
}
