import * as THREE from 'three/webgpu';
import { rng } from '../core/math';

/** Where the painted twigs lie on the sheet: left, base, right, tip (0..1). The stem runs from base to tip up the middle. */
export type Patch = readonly [number, number, number, number];
export const BOUGHS: readonly Patch[] = [0, 1, 2, 3].map((i) => [i / 4, 0, (i + 1) / 4, 0.5]);
export const TWIGS: readonly Patch[] = [0, 1, 2, 3].map((i) => [i / 4, 0.5, (i + 1) / 4, 0.75]);
export const SPRIGS: readonly Patch[] = [0, 1, 2, 3].map((i) => [i / 4, 0.75, (i + 1) / 4, 1]);

/** One sheet with everything that carries green: spruce boughs needle by needle, twigs of a beech with veined leaves, sprigs of a small-leaved shrub. */
export function plantSheet(): THREE.DataTexture {
  const S = 2048, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true })!, r = rng(3307); g.lineCap = 'round';
  const inside = (p: Patch, draw: (w: number, h: number) => void) => { g.save(); g.beginPath(); g.rect(p[0] * S + 2, p[1] * S + 2, (p[2] - p[0]) * S - 4, (p[3] - p[1]) * S - 4); g.clip(); g.translate(((p[0] + p[2]) / 2) * S, p[1] * S); draw((p[2] - p[0]) * S, (p[3] - p[1]) * S); g.restore(); };
  const line = (x0: number, y0: number, x1: number, y1: number, w: number, color: string) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const needle = (x: number, y: number, a: number, l: number, k: number) => { const t = r(), R = Math.round((58 + 62 * t) * k), G = Math.round((92 + 66 * t) * k), B = Math.round((46 + 26 * t) * k); line(x, y, x + Math.sin(a) * l, y + Math.cos(a) * l, r.range(1.7, 2.9), `rgb(${R},${G},${B})`); };
  for (const p of BOUGHS) inside(p, (w, h) => {
    const stem = (y: number) => Math.sin(y * 0.006 + p[0] * 20) * 9; for (let y = 0; y < h * 0.97; y += 8) line(stem(y), y, stem(y + 8), y + 8, 9 * (1 - y / h) + 2.5, '#5a4632');
    // Side twigs grow shorter towards the tip, hang a little and carry needles all round. Painted from the back to the front.
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < 30; i++) for (const side of [-1, 1]) {
      const y0 = h * (0.03 + (0.9 * (i + r.range(0, 0.8))) / 30), t = y0 / h, long = w * 0.49 * Math.pow(Math.sin(Math.min(1, t * 2.3 + 0.28) * 1.57), 0.8) * Math.pow(1 - t, 0.5) * 1.18 * r.range(0.72, 1) * (pass ? 0.72 : 1), a = side * (pass ? r.range(0.55, 0.9) : r.range(0.85, 1.2)); let x = stem(y0), y = y0, q = a;
      const n = Math.max(3, Math.round(long / 5)); for (let k = 0; k < n; k++) { const nx = x + Math.sin(q) * 5, ny = y + Math.cos(q) * 5; line(x, y, nx, ny, 3.4 * (1 - k / n) + 1, '#4f4230'); q -= side * 0.012; const tip = k / n, bright = (pass ? 1 : 0.68) * (0.8 + 0.5 * tip); for (const e of [-1, 1]) for (let m = 0; m < 2; m++) needle(x + r.range(0, 4), y + r.range(0, 4), q + e * r.range(0.45, 1.0), r.range(13, 23) * (1 - tip * 0.3), bright); x = nx; y = ny; } for (let m = 0; m < 5; m++) needle(x, y, q + r.range(-0.5, 0.5), r.range(10, 18), 1.3);
    }
    for (let y = 0; y < h * 0.95; y += 4) for (const e of [-1, 1]) needle(stem(y), y, e * r.range(0.3, 1), r.range(13, 24), 0.95); for (let m = 0; m < 14; m++) needle(stem(h * 0.95), h * 0.95, r.range(-0.6, 0.6), r.range(14, 30), 1.3);
  });
  const leaf = (x: number, y: number, a: number, l: number, w: number, k: number, warm: number) => {
    g.save(); g.translate(x, y); g.rotate(-a); const col = (m: number) => `rgb(${Math.round(Math.min(255, (74 + 58 * warm) * k * m))},${Math.round(Math.min(255, (112 + 24 * warm) * k * m))},${Math.round(40 * k * m)})`, f = g.createLinearGradient(-w, 0, w, 0); f.addColorStop(0, col(0.84)); f.addColorStop(0.49, col(1.04)); f.addColorStop(0.51, col(0.9)); f.addColorStop(1, col(1.14)); g.fillStyle = f;
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(w * 1.15, l * 0.18, w * 1.1, l * 0.68, 0, l); g.bezierCurveTo(-w * 1.1, l * 0.68, -w * 1.15, l * 0.18, 0, 0); g.fill(); line(0, 0, 0, l * 0.94, Math.max(1, l * 0.022), col(1.5)); if (l > 34) for (let i = 1; i < 6; i++) for (const e of [-1, 1]) { const q = (i / 7) * l; line(0, q, e * w * 0.72 * Math.sin((q / l) * 2.9 + 0.25), q + l * 0.13, 0.9, col(1.27)); } g.restore();
  };
  const twig = (w: number, h: number, size: number, n: number, slim: number) => { const bend = r.range(-0.25, 0.25), pos = (t: number): [number, number] => [Math.sin(t * 2.2) * bend * w * 0.3, t * h * 0.84 + 4]; for (let t = 0; t < 1; t += 0.05) line(...pos(t), ...pos(t + 0.05), 5 * (1 - t) + 1.5, '#5b4836');
    const all: [number, number, number, number, number][] = []; for (let i = 0; i < 5; i++) { const t = 0.12 + i * 0.16, side = i % 2 ? 1 : -1, [x, y] = pos(t), a = side * r.range(0.6, 1), l = w * r.range(0.26, 0.38) * (1 - t * 0.35); line(x, y, x + Math.sin(a) * l, y + Math.cos(a) * l, 2.6, '#5b4836'); for (let k = 0; k <= n; k++) { const q = (k + 0.4) / (n + 0.4); all.push([x + Math.sin(a) * l * q, y + Math.cos(a) * l * q, a + (k === n ? 0 : (k % 2 ? 1 : -1) * r.range(0.5, 1.1)), size * r.range(0.72, 1.1), r()]); } } for (let i = 0; i < n * 2.4; i++) { const t = r.range(0.1, 1), [x, y] = pos(t); all.push([x, y, (i % 2 ? 1 : -1) * r.range(0.25, 1.3) * (1.1 - t * 0.7), size * r.range(0.75, 1.15), r()]); }
    all.sort(() => r() - 0.5); all.forEach(([x, y, a, l, v], i) => leaf(x, y, a, l, l * slim * r.range(0.8, 1), 0.62 + (0.5 * i) / all.length, v)); };
  for (const p of TWIGS) inside(p, (w, h) => twig(w, h, 62, 8, 0.36)); for (const p of SPRIGS) inside(p, (w, h) => twig(w, h, 38, 10, 0.32));
  // Where nothing is painted the colour of the leaves goes on, so that edges do not turn dark from afar.
  const px = g.getImageData(0, 0, S, S).data, mean = (y0: number, y1: number) => { let R = 0, G = 0, B = 0, n = 0; for (let i = y0 * S * 4; i < y1 * S * 4; i += 52) if (px[i + 3] > 200) { R += px[i]; G += px[i + 1]; B += px[i + 2]; n++; } return [R / n, G / n, B / n]; }, bands = [[0, S / 2], [S / 2, S]].map(([a, b]) => ({ a, b, m: mean(a, b) })); for (const { a, b, m } of bands) for (let i = a * S * 4; i < b * S * 4; i += 4) { const k = px[i + 3] / 255; if (k < 1) for (let c3 = 0; c3 < 3; c3++) px[i + c3] = px[i + c3] * k + m[c3] * (1 - k); }
  const t = new THREE.DataTexture(px, S, S); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
