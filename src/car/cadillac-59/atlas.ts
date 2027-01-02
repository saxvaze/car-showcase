import * as THREE from 'three/webgpu';

/** One picture for everything printed or stamped on the car: plate, crest, dials, tyre lettering. 0..1 across, v up. */
let made: THREE.CanvasTexture | null = null;
export function atlas(): THREE.CanvasTexture {
  if (made) return made;
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.lineJoin = g.lineCap = 'round';
  // Plate: stamped yellow letters on black, drawn stroke by stroke like the real dies.
  const plate = () => {
    g.save(); g.fillStyle = '#0a0a09'; g.fillRect(0, 0, 512, 256); g.strokeStyle = '#d99a12'; g.lineWidth = 5; g.beginPath(); g.roundRect(9, 9, 494, 238, 16); g.stroke();
    const L: Record<string, [number, number][][]> = {
      C: [[[1, 0.2], [0.86, 0.03], [0.5, 0], [0.14, 0.03], [0, 0.2], [0, 0.8], [0.14, 0.97], [0.5, 1], [0.86, 0.97], [1, 0.8]]], H: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, 0.5], [1, 0.5]]],
      R: [[[0, 1], [0, 0], [0.7, 0], [0.95, 0.08], [1, 0.25], [0.95, 0.42], [0.7, 0.5], [0, 0.5]], [[0.5, 0.5], [1, 1]]], O: [[[0.5, 0], [0.86, 0.03], [1, 0.2], [1, 0.8], [0.86, 0.97], [0.5, 1], [0.14, 0.97], [0, 0.8], [0, 0.2], [0.14, 0.03], [0.5, 0]]],
      M: [[[0, 1], [0, 0], [0.5, 0.55], [1, 0], [1, 1]]], E: [[[1, 0], [0, 0], [0, 1], [1, 1]], [[0, 0.5], [0.75, 0.5]]] };
    const w = 50, h = 122, gap = 28, x0 = 256 - (6 * w + 5 * gap) / 2, y0 = 84;
    for (const [style, width, dx, dy] of [['#5d3f05', 20, 1.5, 3], ['#eeb01c', 18, 0, 0], ['#ffd45a', 6, -2, -3]] as [string, number, number, number][]) { g.strokeStyle = style; g.lineWidth = width; [...'CHROME'].forEach((ch, i) => { for (const line of L[ch]) { g.beginPath(); line.forEach(([a, b], k) => { const x = x0 + i * (w + gap) + a * w + dx, y = y0 + b * h + dy; if (k) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke(); } }); }
    g.fillStyle = '#e3a61a'; g.font = '700 30px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.letterSpacing = '7px'; g.fillText('MIDNIGHT CITY', 259, 42); g.letterSpacing = '0px';
    g.fillStyle = '#c9ccd0'; for (const x of [62, 450]) { g.beginPath(); g.arc(x, 42, 9, 0, 7); g.fill(); } g.restore();
  };
  plate();
  // Crest: a shield of our own on red enamel, ringed with a wreath.
  { g.save(); g.translate(640, 128); const r = g.createRadialGradient(-20, -30, 8, 0, 0, 128); r.addColorStop(0, '#c4122a'); r.addColorStop(1, '#5d0512'); g.fillStyle = r; g.beginPath(); g.arc(0, 0, 127, 0, 7); g.fill();
    g.strokeStyle = '#e7c873'; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 112, 0, 7); g.stroke(); for (let i = 0; i < 26; i++) { const a = Math.PI * (0.62 + (i / 25) * 1.76) + Math.PI / 2 - Math.PI * 0.5; g.save(); g.rotate(a); g.translate(90, 0); g.rotate(0.6); g.fillStyle = '#e7c873'; g.beginPath(); g.ellipse(0, 0, 11, 4.2, 0, 0, 7); g.fill(); g.restore(); }
    const shield = () => { g.beginPath(); g.moveTo(-46, -50); g.lineTo(46, -50); g.lineTo(46, 4); g.quadraticCurveTo(42, 42, 0, 66); g.quadraticCurveTo(-42, 42, -46, 4); g.closePath(); }; g.save(); shield(); g.clip(); const cells = ['#e9d28a', '#1b1b1f', '#c8ccd2', '#7d0c1c']; for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) { g.fillStyle = cells[(i < 2 ? (j < 2 ? (i + j) % 2 : 2 + ((i + j) % 2)) : j < 2 ? 2 + ((i + j) % 2) : (i + j) % 2)]; g.fillRect(-46 + i * 23, -50 + j * 24, 23, 24); } g.restore(); shield(); g.strokeStyle = '#f2dc9a'; g.lineWidth = 4; g.stroke(); g.restore(); }
  // Dials: a wide ribbon for the speed, a clock, and the turning speed of the engine. What moves on them is made in `dash.ts`.
  { const INK = '#bfe9d2'; g.save(); g.translate(0, 600); g.fillStyle = '#050a09'; g.fillRect(0, 0, 1024, 146); g.strokeStyle = g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
    // 0 to 120 over the middle four fifths, as the pointer runs.
    for (let i = 0; i <= 60; i++) { const x = 1024 * (0.1 + (0.8 * i) / 60), big = i % 5 === 0; g.lineWidth = big ? 6 : 2.5; g.beginPath(); g.moveTo(x, 96); g.lineTo(x, big ? 126 : 112); g.stroke(); if (big) { g.font = '600 44px "Arial Narrow", Arial, sans-serif'; g.fillText(String(i * 2), x, 66, 62); } }
    g.fillStyle = '#7fa892'; g.font = '600 20px Arial, sans-serif'; g.letterSpacing = '6px'; g.fillText('MILES PER HOUR', 515, 22); g.letterSpacing = '0px'; g.restore();
    const dial = (cx: number, n: number, every: number, from: number, to: number, label: (i: number) => string) => { g.save(); g.translate(cx, 888); g.fillStyle = '#050a09'; g.beginPath(); g.arc(0, 0, 127, 0, 7); g.fill(); g.strokeStyle = g.fillStyle = INK; for (let i = 0; i <= n; i++) { const a = from + ((to - from) * i) / n, big = i % every === 0, r = big ? 88 : 101; g.lineWidth = big ? 7 : 3; g.beginPath(); g.moveTo(Math.sin(a) * 114, -Math.cos(a) * 114); g.lineTo(Math.sin(a) * r, -Math.cos(a) * r); g.stroke(); if (big) { g.font = '600 40px "Arial Narrow", Arial, sans-serif'; g.fillText(label(i / every), Math.sin(a) * 62, -Math.cos(a) * 62); } } };
    // The clock stands at ten past ten, as clocks in pictures do.
    dial(128, 12, 3, 0, Math.PI * 2, (i) => (i < 4 ? String(i * 3 || 12) : '')); g.lineCap = 'round'; for (const [a, l, w] of [[-1.05, 52, 8], [1.05, 78, 5]]) { g.lineWidth = w; g.strokeStyle = '#e8fff2'; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.sin(a) * l, -Math.cos(a) * l); g.stroke(); } g.beginPath(); g.arc(0, 0, 9, 0, 7); g.fill(); g.restore();
    dial(384, 20, 5, -2.2, 2.2, (i) => String(i)); g.fillStyle = '#7fa892'; g.font = '600 19px Arial, sans-serif'; g.fillText('RPM', 0, 74); g.fillText('x 1000', 0, 96); g.restore(); }
  // Tyre lettering, white on black: used as a height.
  g.fillStyle = '#fff'; g.font = '700 34px Arial, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.letterSpacing = '9px'; g.fillText('BOULEVARD ROYAL', 20, 560); g.fillText('8.20 - 15   FOUR PLY', 540, 560); g.letterSpacing = '0px';
  made = new THREE.CanvasTexture(c); made.colorSpace = THREE.SRGBColorSpace; made.anisotropy = 8; made.generateMipmaps = true; made.minFilter = THREE.LinearMipmapLinearFilter; return made;
}
/** Corners of the plate in the picture: u0, v0, u1, v1. */
export const PLATE: [number, number, number, number] = [0, 0.75, 0.5, 1];
