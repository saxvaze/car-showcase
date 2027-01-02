import * as THREE from 'three/webgpu';

/** One picture for everything printed: plate, badge, dials, lettering of the tyre. Unused areas stay black. */
let made: THREE.CanvasTexture | null = null;
export function art(): THREE.CanvasTexture {
  if (made) return made;
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = 1024; g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineCap = 'round';
  // Plate: yellow on black, like the others in this city.
  g.fillStyle = '#0a0a09'; g.fillRect(0, 0, 512, 256); g.strokeStyle = '#d99a12'; g.lineWidth = 5; g.beginPath(); g.roundRect(9, 9, 494, 238, 16); g.stroke(); g.fillStyle = '#e3a61a'; g.font = '700 30px "Arial Narrow", Arial, sans-serif'; g.letterSpacing = '7px'; g.fillText('MIDNIGHT CITY', 259, 42);
  g.font = '700 142px "Arial Narrow", Arial, sans-serif'; g.letterSpacing = '10px'; g.fillStyle = '#5d3f05'; g.fillText('CH 427', 262, 156); g.fillStyle = '#eeb01c'; g.fillText('CH 427', 260, 152); g.letterSpacing = '0px';
  // The number by the outlet.
  g.fillStyle = '#c9ccd0'; g.fillRect(512, 0, 256, 97); g.fillStyle = '#0c1a3c'; g.fillRect(518, 6, 244, 85); g.fillStyle = '#eef0f2'; g.font = '800 italic 80px Arial, sans-serif'; g.fillText('427', 640, 52);
  // Round badge of our own: a coiled line in a ring.
  g.save(); g.translate(896, 128); g.fillStyle = '#d6d8db'; g.beginPath(); g.arc(0, 0, 127, 0, 7); g.fill(); g.fillStyle = '#0d2a66'; g.beginPath(); g.arc(0, 0, 108, 0, 7); g.fill(); g.strokeStyle = '#eef0f2'; g.lineWidth = 17; g.beginPath(); g.moveTo(38, -58); g.bezierCurveTo(-70, -80, -70, -2, 0, 0); g.bezierCurveTo(74, 4, 66, 84, -44, 60); g.stroke(); g.restore();
  // Dials: white figures on black. Turning speed and road speed large, their hands are live (`dash.ts`); five small ones.
  const dial = (x: number, y: number, r: number, marks: number, label: (i: number) => string, hand: number | null, name: string) => {
    g.save(); g.translate(x, y); g.fillStyle = '#060707'; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.strokeStyle = g.fillStyle = '#e9efe6'; const from = Math.PI * 0.75, to = Math.PI * 2.25; g.font = `700 ${r * 0.2}px Arial, sans-serif`;
    for (let i = 0; i <= marks * 5; i++) { const a = from + ((to - from) * i) / (marks * 5), big = i % 5 === 0; g.lineWidth = big ? r * 0.035 : r * 0.015; g.beginPath(); g.moveTo(Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92); g.lineTo(Math.cos(a) * r * (big ? 0.78 : 0.85), Math.sin(a) * r * (big ? 0.78 : 0.85)); g.stroke(); if (big) g.fillText(label(i / 5), Math.cos(a) * r * 0.61, Math.sin(a) * r * 0.61); }
    g.font = `600 ${r * 0.13}px Arial, sans-serif`; g.fillText(name, 0, r * 0.42); if (hand === null) { g.restore(); return; } const a = from + (to - from) * hand; g.strokeStyle = '#ff6a35'; g.lineWidth = r * 0.04; g.beginPath(); g.moveTo(-Math.cos(a) * r * 0.15, -Math.sin(a) * r * 0.15); g.lineTo(Math.cos(a) * r * 0.76, Math.sin(a) * r * 0.76); g.stroke(); g.fillStyle = '#17181a'; g.beginPath(); g.arc(0, 0, r * 0.1, 0, 7); g.fill(); g.restore();
  };
  dial(128, 384, 124, 8, String, null, 'RPM x 1000'); dial(384, 384, 124, 9, (i) => String(i * 20), null, 'MPH'); ['OIL', 'WATER', 'AMPS'].forEach((n, i) => dial(576 + i * 128, 448, 60, 2, (k) => ['L', '', 'H'][k], 0.45 + i * 0.06, n));
  // The grey of the wheels.
  g.fillStyle = '#8d9198'; g.fillRect(900, 330, 124, 118);
  g.fillStyle = '#fff'; g.font = '700 38px Arial, sans-serif'; g.textAlign = 'left'; g.letterSpacing = '12px'; g.fillText('BOULEVARD SPORT', 24, 560); g.fillText('8.15 - 15', 660, 560); g.letterSpacing = '0px';
  made = new THREE.CanvasTexture(c); made.colorSpace = THREE.SRGBColorSpace; made.anisotropy = 8; return made;
}
