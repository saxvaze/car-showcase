import * as THREE from 'three/webgpu';

/** Everything on a car that is written or painted on, drawn once on canvases. */
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const; };
const texture = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };
const SANS = '"Helvetica Neue", "Arial Nova", Arial, sans-serif', NARROW = '"Arial Narrow", "Roboto Condensed", "Helvetica Neue", Arial, sans-serif', SERIF = 'Didot, "Bodoni 72", "Playfair Display", Georgia, serif';

export const GLYPHS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** Where things are on the sheet, as shares of it: 16 letters to a row, then the blank plate and the blank roof sign. */
export const SHEET = { w: 1024, h: 512, cell: [64, 96] as const, plate: [0, 288, 448, 224] as const, sign: [512, 288, 512, 160] as const };

export function letterSheet(): THREE.Texture {
  const [c, g] = canvas(SHEET.w, SHEET.h); g.clearRect(0, 0, SHEET.w, SHEET.h);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 92px ${NARROW}`;
  [...GLYPHS].forEach((l, i) => { const x = (i % 16) * 64 + 32, y = Math.floor(i / 16) * 96 + 50; g.save(); g.translate(x, y); const w = g.measureText(l).width; g.scale(Math.min(1, 52 / w), 1); g.fillText(l, 0, 0); g.restore(); });
  // The plate: off-white, a gold rule, the name of a city that does not exist.
  const [px, py, pw, ph] = SHEET.plate; g.fillStyle = '#e9e6da'; g.fillRect(px, py, pw, ph); g.fillStyle = '#1d2f55'; g.fillRect(px, py, pw, 40); g.fillStyle = '#d9a93a'; g.fillRect(px, py + 40, pw, 5); g.fillRect(px, py + ph - 34, pw, 4);
  g.fillStyle = '#f1ede0'; g.font = `600 27px ${SANS}`; g.save(); g.letterSpacing = '7px'; g.fillText('MIDNIGHT CITY', px + pw / 2 + 3, py + 21); g.fillStyle = '#1d2f55'; g.font = `500 17px ${SANS}`; g.letterSpacing = '5px'; g.fillText('NEVER QUITE ASLEEP', px + pw / 2 + 2, py + ph - 14); g.restore();
  g.strokeStyle = '#1d2f55'; g.lineWidth = 3; g.strokeRect(px + 3, py + 3, pw - 6, ph - 6);
  const [sx, sy, sw, sh] = SHEET.sign; g.fillStyle = '#fff'; g.fillRect(sx, sy, sw, sh);
  return texture(c);
}

/** Pictures along the sides. Rows of the sheet: cab right, cab left, van right, van left. Metres: from x, to x, from y, to y. */
export const ART = { cab: [-1.78, 1.02, 0.3, 1.0] as const, van: [-2.75, 1.05, 0.95, 1.9] as const };

export function artSheet(): THREE.Texture {
  const W = 2048, H = 2048, [c, g] = canvas(W, H); g.clearRect(0, 0, W, H);
  const row = (i: number, m: readonly [number, number, number, number], left: boolean, draw: (X: (x: number) => number, Y: (y: number) => number, k: number, dir: number) => void) => {
    g.save(); g.beginPath(); g.rect(0, i * 512, W, 512); g.clip(); const k = W / (m[1] - m[0]);
    // On the right side the front is at the right hand, on the left side at the left.
    draw((x) => (left ? (m[1] - x) * k : (x - m[0]) * k), (y) => i * 512 + (m[3] - y) * k, k, left ? -1 : 1); g.restore();
  };
  for (const left of [false, true]) {
    row(left ? 1 : 0, ART.cab, left, (X, Y, k, d) => {
      // Checkers that thin out towards the front.
      const s = 0.042, y0 = 0.62; for (let i = 0; i < 62; i++) for (let j = 0; j < 2; j++) { const x = -1.74 + i * s, fade = Math.max(0, Math.min(1, (0.62 - x) / 1.5)); if (x > 0.72) continue; g.globalAlpha = 1; g.fillStyle = (i + j) % 2 ? '#0b0b0c' : '#f2efe6'; const w = s * (0.35 + 0.65 * fade); g.fillRect(X(x + (d < 0 ? w : 0)), Y(y0 - j * s), w * k + 1, s * k + 1); }
      g.globalAlpha = 1; g.fillStyle = '#0b0b0c'; g.textBaseline = 'alphabetic'; g.textAlign = 'center'; g.font = `800 ${0.15 * k}px ${SANS}`; g.letterSpacing = `${0.012 * k}px`; g.fillText('TAXI', X(-0.72), Y(0.695)); g.letterSpacing = '0px';
      g.font = `500 ${0.04 * k}px ${SANS}`; g.fillText('Flat fare to the river  $12', X(0.36), Y(0.735)); g.font = `400 ${0.028 * k}px ${SANS}`; g.fillText('Metered elsewhere. Tips are for singing.', X(0.36), Y(0.69));
    });
    row(left ? 3 : 2, ART.van, left, (X, Y, k) => {
      const mx = X(-1.32); g.fillStyle = '#1f3a2c'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.font = `400 ${0.29 * k}px ${SERIF}`; g.fillText('Night Loaf', mx, Y(1.5)); g.font = `500 ${0.062 * k}px ${SANS}`; g.letterSpacing = `${0.022 * k}px`; g.fillText('BREAD WHILE YOU SLEEP', mx, Y(1.335)); g.letterSpacing = '0px';
      g.strokeStyle = '#b78a3c'; g.lineWidth = 0.007 * k; for (const y of [1.42, 1.28]) { g.beginPath(); g.moveTo(mx - 0.72 * k, Y(y)); g.lineTo(mx + 0.72 * k, Y(y)); g.stroke(); }
      // An ear of wheat over the name.
      g.fillStyle = '#b78a3c'; for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { g.save(); g.translate(mx + (i - 3) * 0.045 * k, Y(1.79)); g.rotate(s * 0.7); g.beginPath(); g.ellipse(0.022 * k, 0, 0.026 * k, 0.0085 * k, 0, 0, 7); g.fill(); g.restore(); }
      g.font = `400 ${0.045 * k}px ${SANS}`; g.fillStyle = '#1f3a2c'; g.fillText('36 Stoop Lane  ·  Ovens lit since 1948', mx, Y(1.19));
    });
  }
  return texture(c);
}
