import * as THREE from 'three/webgpu';
import { rng } from '../../core/math';
import type { Bounce, Kit, LampSpec } from '../../core/types';
import { LOTS } from '../plan';
import { IRON, STEEL, type Batch, type Look } from './batch';
import { SIGNS, type SignSpot } from './plan';
import { FIGURE, beads, block, pipe, solid, strokes } from './shapes';
import type { Point } from './trace';
import { FONT, fit, type Cut, type Face, type Sheet } from './type';
import { FACING, OUT, place } from './wall';

const M = THREE.Matrix4, at = (x: number, y: number, z: number, ry = 0, s = 1) => new M().makeRotationY(ry).scale(new THREE.Vector3(s, s, s)).setPosition(x, y, z);
const BULB = new THREE.SphereGeometry(1, 5, 2, 0, Math.PI * 2, 0, Math.PI * 0.6).rotateX(Math.PI / 2);
/** For the many bulbs that are only ever seen from far below. */
const BEAD = new THREE.CircleGeometry(1, 6);
const DISH = new THREE.CylinderGeometry(0.05, 0.19, 0.16, 12, 1, true), NECK: Look = { color: '#3a3d42', rough: 0.45, metal: 0.8 };
const WARM = '#ffb765';

const SIGN: Face = { family: FONT.geo, weight: 500 }, NARROW: Face = { family: FONT.cond, weight: 700 }, ROMAN: Face = { family: FONT.roman, weight: 600 }, CASUAL: Face = { family: FONT.brush }, SCRIPT: Face = { family: FONT.script, weight: 700 }, SLAB: Face = { family: FONT.slab, weight: 700 }, PLATE: Face = { family: FONT.copper, weight: 700 };

/** Bent glass. Boxes are x, y, width, height in parts of the sign, from its lower left corner. */
interface Neon { panel?: string; parts: { text?: string; face?: Face; figure?: string; box: [number, number, number, number]; color: string; bad?: boolean }[] }
const PINK = '#ff1f5c', RED = '#ff1a10', BLUE = '#2f7dff', ICE = '#3fb4ff', AMBER = '#ff7a10', GREEN = '#26ff7a', LILAC = '#b06bff', CREAM = '#ffc27a', TEAL = '#18e0c8';
const NEON: Record<string, Neon> = {
  lunas: { panel: '#141a2e', parts: [{ text: "Luna's", face: CASUAL, box: [0.05, 0.28, 0.72, 0.66], color: PINK }, { text: 'DINER', face: SIGN, box: [0.3, 0.07, 0.42, 0.15], color: ICE }, { figure: 'moon', box: [0.8, 0.36, 0.17, 0.44], color: CREAM }] },
  cocktails: { panel: '#1d0f16', parts: [{ figure: 'martini', box: [0.26, 0.3, 0.46, 0.66], color: ICE }, { text: 'COCKTAILS', face: SIGN, box: [0.06, 0.07, 0.88, 0.17], color: PINK }] },
  liquors: { panel: '#160b0b', parts: [{ text: 'LIQUORS', face: SIGN, box: [0.09, 0.22, 0.82, 0.56], color: RED }, { figure: 'frame', box: [0.02, 0.05, 0.96, 0.9], color: BLUE }] },
  coffee: { panel: '#20130a', parts: [{ figure: 'cup', box: [0.27, 0.3, 0.48, 0.42], color: AMBER }, { figure: 'steam', box: [0.27, 0.36, 0.46, 0.58], color: CREAM }, { text: 'COFFEE', face: SIGN, box: [0.09, 0.06, 0.82, 0.2], color: RED }] },
  records: { panel: '#0c1416', parts: [{ figure: 'disc', box: [0.02, 0.06, 0.235, 0.88], color: PINK }, { text: 'RECORDS', face: SIGN, box: [0.3, 0.2, 0.67, 0.58], color: TEAL }] },
  keys: { panel: '#17120a', parts: [{ text: 'Keys', face: SCRIPT, box: [0.1, 0.32, 0.8, 0.64], color: AMBER }, { text: 'PIANO BAR', face: SIGN, box: [0.2, 0.07, 0.6, 0.16], color: BLUE, bad: true }] },
  chop: { panel: '#1a0c08', parts: [{ text: 'CHOP SUEY', face: { family: FONT.geo, weight: 500, track: 0.04 }, box: [0.05, 0.22, 0.9, 0.56], color: RED }, { figure: 'frame', box: [0.01, 0.04, 0.98, 0.92], color: GREEN }] },
  oysters: { panel: '#0a141c', parts: [{ text: 'Oysters', face: CASUAL, box: [0.06, 0.3, 0.88, 0.66], color: ICE }, { text: 'SHUCKED TILL TWO', face: SIGN, box: [0.12, 0.07, 0.76, 0.14], color: CREAM }] },
  allnight: { panel: '#130d1c', parts: [{ text: 'All Night', face: CASUAL, box: [0.04, 0.32, 0.92, 0.64], color: PINK }, { text: 'KITCHEN', face: SIGN, box: [0.26, 0.07, 0.48, 0.17], color: GREEN }] },
  pharmacy: { panel: '#0b1512', parts: [{ figure: 'cross', box: [0.03, 0.12, 0.25, 0.76], color: GREEN }, { text: 'PHARMACY', face: SIGN, box: [0.33, 0.28, 0.64, 0.4], color: ICE }] },
  flowers: { panel: '#120f0e', parts: [{ figure: 'bloom', box: [0.02, 0.06, 0.26, 0.9], color: PINK }, { text: 'Flowers', face: CASUAL, box: [0.31, 0.16, 0.66, 0.7], color: CREAM }] },
  bluehour: { panel: '#090d1c', parts: [{ text: 'Blue Hour', face: SCRIPT, box: [0.03, 0.32, 0.94, 0.64], color: BLUE }, { text: 'MUSIC NIGHTLY', face: SIGN, box: [0.2, 0.08, 0.6, 0.14], color: LILAC }] },
  tailor: { panel: '#14110c', parts: [{ text: 'TAILOR', face: ROMAN, box: [0.07, 0.3, 0.86, 0.58], color: AMBER }, { figure: 'swash', box: [0.12, 0.04, 0.76, 0.24], color: AMBER }] },
  lucky: { panel: '#1a0d08', parts: [{ text: 'Lucky', face: CASUAL, box: [0.04, 0.3, 0.66, 0.66], color: AMBER }, { figure: 'star', box: [0.73, 0.44, 0.24, 0.48], color: RED, bad: true }, { text: 'NOODLE HOUSE', face: SIGN, box: [0.1, 0.08, 0.76, 0.15], color: RED }] },
  laststop: { panel: '#170b0d', parts: [{ text: 'Last Stop', face: CASUAL, box: [0.03, 0.34, 0.94, 0.62], color: RED }, { text: 'BAR', face: SIGN, box: [0.36, 0.07, 0.28, 0.2], color: BLUE, bad: true }] },
  billiards: { panel: '#0a140e', parts: [{ text: 'BILLIARDS', face: SIGN, box: [0.06, 0.24, 0.88, 0.52], color: GREEN }, { figure: 'frame', box: [0.01, 0.05, 0.98, 0.9], color: AMBER }] },
  pawn: { panel: '#15110a', parts: [{ figure: 'balls', box: [0.06, 0.2, 0.34, 0.66], color: AMBER }, { text: 'PAWN', face: SIGN, box: [0.44, 0.34, 0.5, 0.36], color: RED }] },
  harbor: { panel: '#0a1418', parts: [{ text: 'Harbor', face: CASUAL, box: [0.03, 0.32, 0.62, 0.64], color: TEAL }, { figure: 'fish', box: [0.68, 0.42, 0.3, 0.38], color: AMBER }, { text: 'GRILL & RAW BAR', face: SIGN, box: [0.12, 0.08, 0.74, 0.15], color: CREAM }] },
  wine: { parts: [{ text: 'Wine', face: SCRIPT, box: [0.04, 0.06, 0.92, 0.88], color: '#ff3d55' }] },
};

/** Signs that stick out. `turned` writes along the height instead of one letter below the other. */
interface Blade { text: string; top?: string; foot?: string; face?: Face; body: string; ink: string; tube: string; rim?: string; turned?: boolean; bad?: boolean; crown?: boolean; figure?: string }
const BLADE: Record<string, Blade> = {
  arden: { top: 'HOTEL', text: 'ARDEN', foot: 'VACANCY', face: ROMAN, body: '#15233f', ink: '#f3e6c8', tube: RED, rim: ICE, crown: true }, bar: { text: 'BAR', body: '#3a0d10', ink: '#f6e2bd', tube: AMBER, rim: RED, figure: 'martini' },
  delaneys: { text: "DELANEY'S", foot: 'STEAKS', face: SLAB, body: '#4a120f', ink: '#f4dfb6', tube: CREAM, rim: RED, turned: true }, park: { text: 'PARK', body: '#0f2c52', ink: '#ffffff', tube: ICE, rim: AMBER, figure: 'arrow' }, noodles: { text: 'NOODLES', face: NARROW, body: '#7a1410', ink: '#ffe08a', tube: AMBER, rim: GREEN },
  camera: { text: 'CAMERAS', body: '#101113', ink: '#f2f2ee', tube: ICE, rim: RED, turned: true }, larkin: { top: 'HOTEL', text: 'LARKIN', face: SIGN, body: '#0f3a33', ink: '#f2e4c4', tube: GREEN, rim: CREAM, crown: true }, books: { text: 'BOOKS', face: SLAB, body: '#12391f', ink: '#f5e7c6', tube: CREAM },
  pizza: { text: 'PIZZA', face: NARROW, body: '#8a1a10', ink: '#fff2d8', tube: RED, rim: CREAM }, ballroom: { text: 'BALLROOM', foot: 'UPSTAIRS', face: SIGN, body: '#2b1440', ink: '#f3dcf5', tube: PINK, rim: LILAC, turned: true, crown: true }, cortland: { top: 'HOTEL', text: 'CORTLAND', foot: 'ROOF BAR', face: SIGN, body: '#3b0f12', ink: '#f5e3c0', tube: AMBER, rim: RED, crown: true, bad: true },
  bowling: { text: 'BOWLING', face: SIGN, body: '#0e4a56', ink: '#fdf1d2', tube: PINK, rim: TEAL }, garage: { text: 'GARAGE', face: NARROW, body: '#c79a12', ink: '#161309', tube: RED, turned: true }, highball: { text: 'HIGHBALL', face: SIGN, body: '#121826', ink: '#e9eefc', tube: BLUE, rim: PINK, turned: true, figure: 'martini' },
  chophouse: { text: 'CHOPHOUSE', face: SLAB, body: '#1a1512', ink: '#f0dcb0', tube: RED, rim: AMBER }, indigo: { top: 'CLUB', text: 'INDIGO', foot: 'DANCING', face: SIGN, body: '#1c1146', ink: '#e8e2ff', tube: LILAC, rim: BLUE, crown: true }, hardware: { text: 'HARDWARE', face: NARROW, body: '#7c5a10', ink: '#1b1408', tube: AMBER, turned: true },
  ferry: { text: 'FERRY', foot: 'TICKETS', face: SIGN, body: '#0d2d49', ink: '#ffffff', tube: ICE, rim: ICE }, deli: { text: 'DELI', face: NARROW, body: '#f0e2c0', ink: '#a11711', tube: RED }, rooms: { text: 'ROOMS', face: SIGN, body: '#20262b', ink: '#e9dcc0', tube: RED, bad: true }, jazzcellar: { text: 'JAZZ', foot: 'DOWNSTAIRS', face: SIGN, body: '#10131f', ink: '#ffe2a8', tube: AMBER, rim: BLUE },
};

interface House { show: string[]; by: string; body: string; ink: string; face: Face }
const THEATRE: Record<string, House> = {
  halcyon: { show: ['THE LAST FERRY HOME', 'A NEW MUSICAL'], by: 'OPENS THURSDAY', body: '#4b0d12', ink: '#ffe7b8', face: SIGN }, marlowe: { show: ['A CERTAIN KIND OF RAIN', 'A PLAY BY ODILE FARROW'], by: 'FINAL WEEKS', body: '#13243f', ink: '#fff0cf', face: ROMAN }, asteria: { show: ['TWELVE FLOORS DOWN', 'A THRILLER IN TWO ACTS'], by: 'NOW PLAYING', body: '#0d3a37', ink: '#ffecc0', face: SIGN }, vesper: { show: ['MRS. ABERNATHY REGRETS', 'A COMEDY OF ABSENCES'], by: 'HELD OVER', body: '#38124a', ink: '#ffe9c4', face: PLATE },
  dorset: { show: ["THE MAPMAKER'S WIFE", 'THE NEW DRAMA'], by: 'PREVIEWS FROM MONDAY', body: '#1c1c1e', ink: '#ffe3a6', face: ROMAN }, corvane: { show: ['BIG BAND, SMALL HOURS', 'NINTH YEAR AND STILL AWAKE'], by: 'TONIGHT AT EIGHT', body: '#5a1a0c', ink: '#ffedc9', face: SIGN }, belmore: { show: ['KING LEAR', 'SIXTEEN PERFORMANCES ONLY'], by: 'SOLD OUT', body: '#10291a', ink: '#ffeac2', face: PLATE }, lucerne: { show: ['LUCILLE, LUCILLE', 'THE MUSICAL ABOUT BOTH OF THEM'], by: 'TWO SHOWS SATURDAY', body: '#52101f', ink: '#ffeccb', face: SIGN },
};

interface Art { (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void }
const line = (g: CanvasRenderingContext2D, color: string, text: string, f: Face, x: number, y: number, w: number, h: number, align: 'l' | 'c' | 'r' = 'c') => { g.fillStyle = color; return fit(g, text, f, x, y, w, h, { align }); };
const POSTER: Record<string, Art> = {
  posterAir: (g, x, y, w, h) => { const s = g.createLinearGradient(0, y, 0, y + h); s.addColorStop(0, '#0d4a6e'); s.addColorStop(0.55, '#f2a65a'); s.addColorStop(1, '#e4572e'); g.fillStyle = s; g.fillRect(x, y, w, h); g.fillStyle = '#ffe3ae'; g.beginPath(); g.arc(x + w * 0.62, y + h * 0.5, w * 0.24, 0, 7); g.fill(); for (let i = 0; i < 4; i++) { g.fillStyle = ['#b8412c', '#8f2f2b', '#5e2230', '#2c1629'][i]; g.beginPath(); g.moveTo(x, y + h); for (let k = 0; k <= 24; k++) g.lineTo(x + (w * k) / 24, y + h * (0.62 + i * 0.075) + Math.sin(k * 0.55 + i * 2.1) * h * 0.022 + Math.sin(k * 1.3 + i) * h * 0.008); g.lineTo(x + w, y + h); g.fill(); } line(g, '#fff4dc', 'LISBON', { family: FONT.geo, weight: 500, track: 0.1 }, x + w * 0.1, y + h * 0.07, w * 0.8, h * 0.12); line(g, '#fff4dc', 'by Meridian, every night', { family: FONT.geo }, x + w * 0.2, y + h * 0.2, w * 0.6, h * 0.035); },
  posterJazz: (g, x, y, w, h) => { g.fillStyle = '#f1e4c6'; g.fillRect(x, y, w, h); const c = ['#d8361f', '#12284f', '#e9a120', '#12284f', '#1d7a73']; for (let i = 0; i < 5; i++) { g.fillStyle = c[i]; const t = [0.42, 0.28, 0.5, 0.2, 0.36][i]; g.fillRect(x + w * (0.08 + i * 0.17), y + h * t, w * 0.14, h * (0.78 - t)); g.fillStyle = '#f1e4c6'; g.beginPath(); g.arc(x + w * (0.15 + i * 0.17), y + h * (t + 0.05), w * 0.035, 0, 7); g.fill(); } line(g, '#12284f', 'BLUE HOUR', { family: FONT.cond, weight: 700 }, x + w * 0.08, y + h * 0.05, w * 0.84, h * 0.12, 'l'); line(g, '#d8361f', 'Quintet, Tuesdays, till the ice melts', { family: FONT.geo, weight: 500 }, x + w * 0.08, y + h * 0.85, w * 0.84, h * 0.05, 'l'); },
  posterCoffee: (g, x, y, w, h) => { g.fillStyle = '#b9371c'; g.fillRect(x, y, w, h); g.fillStyle = '#f3e3c3'; g.beginPath(); g.arc(x + w / 2, y + h * 0.5, w * 0.36, 0, 7); g.fill(); g.fillStyle = '#3a1a0e'; g.beginPath(); g.arc(x + w / 2, y + h * 0.5, w * 0.27, 0, 7); g.fill(); const s = g.createRadialGradient(x + w * 0.42, y + h * 0.45, 0, x + w * 0.5, y + h * 0.5, w * 0.27); s.addColorStop(0, '#b0713a'); s.addColorStop(0.7, '#5b2c14'); s.addColorStop(1, '#2b120a'); g.fillStyle = s; g.beginPath(); g.arc(x + w / 2, y + h * 0.5, w * 0.24, 0, 7); g.fill(); g.strokeStyle = '#f3e3c3'; g.lineWidth = w * 0.045; g.beginPath(); g.arc(x + w * 0.88, y + h * 0.5, w * 0.06, 0, 7); g.stroke(); line(g, '#f8ead0', 'Castellan', { family: FONT.brush }, x + w * 0.1, y + h * 0.05, w * 0.8, h * 0.16); line(g, '#f8ead0', 'COFFEE THAT ANSWERS BACK', { family: FONT.geo, weight: 500, track: 0.05 }, x + w * 0.1, y + h * 0.86, w * 0.8, h * 0.05); },
  posterFerry: (g, x, y, w, h) => { const s = g.createLinearGradient(0, y, 0, y + h); s.addColorStop(0, '#081a36'); s.addColorStop(0.6, '#1c5a86'); s.addColorStop(1, '#0a2340'); g.fillStyle = s; g.fillRect(x, y, w, h); g.fillStyle = '#ffe9b0'; g.beginPath(); g.arc(x + w * 0.72, y + h * 0.28, w * 0.1, 0, 7); g.fill(); g.fillStyle = '#d8361f'; g.fillRect(x + w * 0.2, y + h * 0.5, w * 0.1, h * 0.09); g.fillStyle = '#f5ecd8'; g.beginPath(); g.moveTo(x + w * 0.08, y + h * 0.59); g.lineTo(x + w * 0.8, y + h * 0.59); g.lineTo(x + w * 0.92, y + h * 0.64); g.lineTo(x + w * 0.84, y + h * 0.7); g.lineTo(x + w * 0.12, y + h * 0.7); g.fill(); g.fillStyle = '#ffc861'; for (let i = 0; i < 9; i++) g.fillRect(x + w * (0.14 + i * 0.075), y + h * 0.61, w * 0.04, h * 0.022); for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(255,220,150,${0.5 - i * 0.05})`; g.fillRect(x + w * (0.14 + i * 0.075), y + h * 0.72, w * 0.03, h * (0.05 + (i % 3) * 0.03)); } line(g, '#f5ecd8', 'TAKE THE', { family: FONT.geo, weight: 500 }, x + w * 0.1, y + h * 0.06, w * 0.4, h * 0.05, 'l'); line(g, '#f5ecd8', 'LAST FERRY', { family: FONT.cond, weight: 700 }, x + w * 0.1, y + h * 0.86, w * 0.8, h * 0.1, 'l'); },
  posterOpera: (g, x, y, w, h) => { g.fillStyle = '#111014'; g.fillRect(x, y, w, h); for (let i = 0; i < 26; i++) { const t = i / 25; g.fillStyle = `hsl(${345 + t * 14} 78% ${16 + 34 * Math.pow(Math.abs(Math.sin(t * 9.5)), 0.8)}%)`; g.beginPath(); g.moveTo(x + w * (0.18 + t * 0.64), y + h * 0.2); g.quadraticCurveTo(x + w * (0.4 + t * 0.2), y + h * 0.42, x + w * (t * 1.0), y + h * 0.8); g.lineTo(x + w * ((i + 1.2) / 25), y + h * 0.8); g.quadraticCurveTo(x + w * (0.4 + (t + 0.05) * 0.2), y + h * 0.42, x + w * (0.18 + (t + 0.05) * 0.64), y + h * 0.2); g.fill(); } line(g, '#f4e6cf', 'The Red Coat', { family: FONT.didone, italic: true }, x + w * 0.1, y + h * 0.05, w * 0.8, h * 0.13); line(g, '#f4e6cf', 'AN OPERA IN ONE NIGHT', { family: FONT.geo, track: 0.12 }, x + w * 0.12, y + h * 0.86, w * 0.76, h * 0.04); },
  ghostSoap: (g, x, y, w, h) => { g.fillStyle = '#1f4a63'; g.fillRect(x, y, w, h); g.strokeStyle = '#e8dcc0'; g.lineWidth = h * 0.02; g.strokeRect(x + w * 0.04, y + h * 0.05, w * 0.92, h * 0.9); line(g, '#ecdfc2', "FINLAY'S", { family: FONT.slab, weight: 900 }, x + w * 0.1, y + h * 0.12, w * 0.8, h * 0.3); line(g, '#e7c25a', 'WHITE SOAP', { family: FONT.cond, weight: 700, track: 0.04 }, x + w * 0.1, y + h * 0.48, w * 0.8, h * 0.24); line(g, '#ecdfc2', 'keeps its promise', { family: FONT.brush }, x + w * 0.2, y + h * 0.75, w * 0.6, h * 0.14); },
  ghostPiano: (g, x, y, w, h) => { g.fillStyle = '#6e2418'; g.fillRect(x, y, w, h); line(g, '#efe0bd', 'ALDERMAN & SONS', { family: FONT.cond, weight: 700, track: 0.03 }, x + w * 0.06, y + h * 0.08, w * 0.88, h * 0.2); line(g, '#f0d27a', 'PIANOS', { family: FONT.slab, weight: 900 }, x + w * 0.06, y + h * 0.34, w * 0.88, h * 0.36); line(g, '#efe0bd', 'BOUGHT, SOLD AND FORGIVEN', { family: FONT.geo, weight: 500 }, x + w * 0.06, y + h * 0.78, w * 0.88, h * 0.1); },
  ghostFlour: (g, x, y, w, h) => { g.fillStyle = '#d8c79c'; g.fillRect(x, y, w, h); g.fillStyle = '#7d1f14'; g.beginPath(); g.ellipse(x + w / 2, y + h * 0.42, w * 0.43, h * 0.32, 0, 0, 7); g.fill(); line(g, '#eadcb6', 'Prairie', { family: FONT.brush }, x + w * 0.14, y + h * 0.16, w * 0.72, h * 0.3); line(g, '#eadcb6', 'FLOUR', { family: FONT.slab, weight: 900 }, x + w * 0.24, y + h * 0.46, w * 0.52, h * 0.2); line(g, '#2d3b2a', 'FIVE STOREYS HIGH AND RISING', { family: FONT.geo, weight: 500 }, x + w * 0.06, y + h * 0.82, w * 0.88, h * 0.09); },
};
const ROOF: Record<string, { rows: { text: string; face: Face; box: [number, number, number, number]; color: string; body: string }[] }> = {
  aubrey: { rows: [{ text: 'HOTEL', face: { family: FONT.geo, weight: 500, track: 0.3 }, box: [0.14, 0.62, 0.72, 0.32], color: RED, body: '#4a0f0d' }, { text: 'AUBREY', face: { family: FONT.geo, weight: 500, track: 0.06 }, box: [0, 0.06, 1, 0.5], color: RED, body: '#4a0f0d' }] },
  castellan: { rows: [{ text: 'Castellan', face: CASUAL, box: [0, 0.18, 0.62, 0.82], color: AMBER, body: '#3a2208' }, { text: 'COFFEE', face: SIGN, box: [0.66, 0.2, 0.34, 0.42], color: CREAM, body: '#2d2317' }] },
  palisade: { rows: [{ text: 'PALISADE', face: { family: FONT.cond, weight: 700, track: 0.12 }, box: [0, 0.2, 1, 0.8], color: ICE, body: '#13202c' }] },
};

/** Rain, soot and rust on an old painted sign. */
function wear(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number) {
  const r = rng(seed); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  const s = g.createLinearGradient(x, 0, x + w, 0); s.addColorStop(0, 'rgba(0,0,0,.34)'); s.addColorStop(0.2, 'rgba(0,0,0,0)'); s.addColorStop(0.8, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,.3)'); g.fillStyle = s; g.fillRect(x, y, w, h);
  for (let i = 0; i < w / 5; i++) { const X = x + r() * w, Y = y + r() * r() * h, L = r.range(0.08, 0.4) * h; const q = g.createLinearGradient(0, Y, 0, Y + L); q.addColorStop(0, `rgba(${r.chance(0.3) ? '70,32,12' : '8,8,10'},${r.range(0.08, 0.28)})`); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(X, Y, r.range(0.6, 3), L); }
  for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${r.chance(0.5) ? '88,42,18' : '14,12,12'},${r.range(0.15, 0.5)})`; const e = r.chance(0.6), X = e ? x + (r.chance(0.5) ? r() * 6 : w - r() * 6) : x + r() * w; g.beginPath(); g.arc(X, y + r() * h, r.range(0.4, 2.6), 0, 7); g.fill(); }
  g.restore();
}

/** Builds everything that is not a screen. */
export function hang(kit: Kit, sheet: Sheet, batch: Batch): { bounce: Bounce[]; ghosts: { cut: Cut; m: THREE.Matrix4 }[] } {
  const bounce: Bounce[] = [], ghosts: { cut: Cut; m: THREE.Matrix4 }[] = [], g = sheet.g;
  const plate = (w: number, h: number) => new THREE.PlaneGeometry(w, h);
  const lamp = (m: THREE.Matrix4, p: [number, number, number], color: string, power: number, reach: number, more: { to?: [number, number, number]; angle?: number } = {}) => { const v = new THREE.Vector3(...p).applyMatrix4(m), spec: LampSpec = { at: [v.x, v.y, v.z], color, power, reach }; if (more.to) { const t = new THREE.Vector3(...more.to).applyMatrix4(m); spec.cone = { to: [t.x, t.y, t.z], angle: more.angle ?? 1.2, soft: 0.8 }; } kit.lamps.add(spec); };
  const shine = (m: THREE.Matrix4, w: number, h: number, d: number, color: string, k: number) => { const e = m.elements, ns = Math.abs(e[0]) > 0.5; bounce.push({ x: e[12], y: e[13], z: e[14], w: ns ? w : d, h, d: ns ? d : w, color: new THREE.Color(0.03, 0.03, 0.03), emissive: new THREE.Color(color).multiplyScalar(k) }); };
  /** Glass along flat lines, `z` in front of the surface `m` stands on. Its ends bend back, painted black. */
  const glass = (lines: Point[][], m: THREE.Matrix4, z: number, r: number, look: Look, sides = 6) => {
    for (const l of lines) {
      batch.mesh(pipe(l.map(([x, y]) => [x, y, z] as [number, number, number]), r, sides), m, { rough: 0.12, kind: 'tube', ...look }); const a = l[0], b = l[l.length - 1];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.02) for (const p of [a, b]) batch.mesh(pipe([[p[0], p[1], z + r * 0.4], [p[0], p[1], 0.004]], r * 0.92, 4), m, { color: '#0a0a0b', rough: 0.4 });
      let run = 0; for (let i = 1; i < l.length; i++) { run += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); if (run > 0.9) { run = 0; batch.mesh(pipe([[l[i][0], l[i][1], z - r * 0.8], [l[i][0], l[i][1], 0]], 0.008, 4), m, { color: '#c9ccd0', rough: 0.2 }); } }
    }
  };
  const bulbs = (points: Point[], m: THREE.Matrix4, r: number, look: Look, phase: (i: number) => number = () => 0, shape: THREE.BufferGeometry = BULB) => points.forEach((p, i) => batch.add(shape, m.clone().multiply(new M().makeTranslation(p[0], p[1], r * 0.2)).scale(new THREE.Vector3(r, r, r)), { kind: 'bulb', rough: 0.3, ...look, phase: phase(i) }));
  const turnFrame = (m: THREE.Matrix4, x: number, y: number, z: number, ry = 0, rx = 0) => m.clone().multiply(new M().makeTranslation(x, y, z)).multiply(new M().makeRotationY(ry)).multiply(new M().makeRotationX(rx));

  function neon(s: SignSpot) {
    const o = NEON[s.art!]; if (!o) throw new Error(`no neon ${s.art}`); const [x, z] = place(s), m = at(x, s.y, z, FACING[s.side]), r = rng(LOTS[s.lot].seed + 5), k = Math.min(90, 520 / s.w), room = sheet.room(s.w * k, s.h * k);
    // The panel is painted with the glow its own glass throws on it.
    if (o.panel) {
      g.fillStyle = o.panel; g.fillRect(room.x - 2, room.y - 2, room.w + 4, room.h + 4); g.save(); g.beginPath(); g.rect(room.x, room.y, room.w, room.h); g.clip(); g.globalCompositeOperation = 'lighter';
      for (const p of o.parts) { const [bx, by, bw, bh] = p.box, X = room.x + bx * room.w, Y = room.y + (1 - by - bh) * room.h, W = bw * room.w, H = bh * room.h; g.shadowColor = p.color; g.shadowOffsetX = 9000; for (const [blur, a] of [[H * 0.16, 0.5], [H * 0.55, 0.5]]) { g.globalAlpha = a; g.shadowBlur = blur; if (p.text) { g.fillStyle = '#000'; fit(g, p.text, p.face!, X - 9000, Y, W, H); } else { g.strokeStyle = '#000'; g.lineWidth = Math.max(2, H * 0.05); for (const l of FIGURE[p.figure!]) { g.beginPath(); l.forEach(([u, v], i) => (i ? g.lineTo : g.moveTo).call(g, X - 9000 + ((u + 1) / 2) * W, Y + ((1 - v) / 2) * H)); g.stroke(); } } } }
      g.restore(); g.globalAlpha = 1; wear(g, room.x, room.y, room.w, room.h, LOTS[s.lot].seed);
      batch.add(block(s.w, s.h, 0.16, 0.03), turnFrame(m, 0, 0, -0.08), { color: '#1c1d20', rough: 0.5, metal: 0.5 }); batch.add(plate(s.w - 0.1, s.h - 0.1), turnFrame(m, 0, 0, 0.003), { kind: 'art', cut: room.cut, glow: 0.8, rough: 0.6 });
    }
    for (const u of [-0.42, 0.42]) for (const v of [-0.38, 0.38]) batch.mesh(pipe([[u * s.w, v * s.h, -0.1], [u * s.w, v * s.h, -s.out - 0.05]], 0.022, 5), m, STEEL);
    batch.add(block(0.42, 0.26, 0.2, 0.02), turnFrame(m, s.w * 0.3, -s.h / 2 - 0.16, -0.2), NECK);
    for (const p of o.parts) {
      const [bx, by, bw, bh] = p.box, W = bw * s.w, H = bh * s.h, cx = (bx + bw / 2 - 0.5) * s.w, cy = (by + bh / 2 - 0.5) * s.h, raw = p.text ? strokes(p.text, p.face!, W, H) : FIGURE[p.figure!].map((l) => l.map(([u, v]): Point => [(u * W) / 2, (v * H) / 2])), size = p.text ? H : Math.min(W, H);
      glass(raw.map((l) => l.map(([u, v]): Point => [u + cx, v + cy])), m, 0.07, Math.min(0.03, 0.016 + size * 0.008), { color: p.color, glow: 2.2, phase: r(), speed: p.bad ? -1 : 0 }, 5);
    }
    const first = o.parts[0]; for (const e of [-0.27, 0.27]) lamp(m, [e * s.w, -s.h / 2 - 0.3, 0.9], first.color, 9 + s.w * 2, 11); shine(m, s.w, s.h, 0.8, first.color, 0.35);
  }

  function bladeSign(s: SignSpot) {
    const house = THEATRE[s.art!], o: Blade = house ? { text: s.art!.toUpperCase(), face: house.face, body: house.body, ink: house.ink, tube: WARM, crown: true } : BLADE[s.art!]; if (!o) throw new Error(`no blade ${s.art}`);
    const big = !!house, [x, z] = place(s, 0), m = at(x, s.y, z, FACING[s.side]), deep = s.out - 0.5, mid = 0.5 + deep / 2, H = s.h - (o.crown ? 1.1 : 0), low = -s.h / 2, y0 = low + H / 2, r = rng(LOTS[s.lot].seed + 9), k = Math.min(68, 900 / H), room = sheet.room(deep * k, H * k), px = k, X = room.x, Y = room.y, face = o.face ?? SIGN, thick = s.w;
    g.fillStyle = o.body; g.fillRect(X - 2, Y - 2, room.w + 4, room.h + 4);
    // Where every letter goes, in metres from the middle of the face.
    const letters: { ch: string; x: number; y: number; w: number; h: number; turned: boolean }[] = [], rim = 0.13; let top = H / 2 - rim - 0.12, foot = -H / 2 + rim + 0.12; const inner = deep - rim * 2 - 0.08;
    if (o.top) { line(g, o.ink, o.top, face, X + (rim + 0.04) * px, Y + (rim + 0.14) * px, inner * px, 0.42 * px); top -= 0.72; }
    if (o.foot) { line(g, o.ink, o.foot, { family: FONT.cond, weight: 700, track: 0.05 }, X + (rim + 0.04) * px, Y + room.h - (rim + 0.5) * px, inner * px, 0.34 * px); foot += 0.66; }
    if (o.figure) foot += deep * 0.95;
    if (o.turned) letters.push({ ch: o.text, x: 0, y: (top + foot) / 2, w: (top - foot) * 0.96, h: inner * 0.74, turned: true });
    else { const n = o.text.length, cell = (top - foot) / n; [...o.text].forEach((ch, i) => letters.push({ ch, x: 0, y: top - (i + 0.5) * cell, w: inner * 0.8, h: Math.min(cell * 0.8, inner * 0.98), turned: false })); }
    for (const l of letters) { const cx = X + (deep / 2 + l.x) * px, cy = Y + (H / 2 - l.y) * px; g.save(); g.translate(cx, cy); if (l.turned) g.rotate(Math.PI / 2); g.shadowColor = big ? '#ffb347' : o.tube; g.shadowBlur = 0.22 * px; line(g, o.ink, l.ch, face, (-l.w / 2) * px, (-l.h / 2) * px, l.w * px, l.h * px); g.shadowBlur = 0; g.restore(); }
    g.strokeStyle = o.ink; g.globalAlpha = 0.75; g.lineWidth = 0.025 * px; g.strokeRect(X + rim * 0.55 * px, Y + rim * 0.55 * px, room.w - rim * 1.1 * px, room.h - rim * 1.1 * px); g.globalAlpha = 1; wear(g, X, Y, room.w, room.h, LOTS[s.lot].seed + 1);
    // The cabinet, chrome strips on its edge, and what stands on top.
    const body: Look = { color: o.body, rough: 0.38, metal: 0.35 }, trim: Look = { color: '#b9bcc2', rough: 0.22, metal: 1 };
    batch.add(block(thick, H, deep, 0.035), turnFrame(m, 0, y0, mid), body);
    if (o.crown) { let y = low + H, w = deep, d = thick; for (const [kw, h] of [[0.8, 0.34], [0.55, 0.3], [0.3, 0.26]]) { w = deep * kw; d *= 0.86; batch.add(block(d, h, w, 0.03), turnFrame(m, 0, y + h / 2, mid), body); batch.add(block(d + 0.03, 0.035, w + 0.03, 0.01), turnFrame(m, 0, y + h, mid), trim); y += h; } batch.mesh(pipe([[0, y, mid], [0, y + 0.5, mid]], 0.02, 5), m, trim); batch.add(BULB, turnFrame(m, 0, y + 0.52, mid, 0, -Math.PI / 2).scale(new THREE.Vector3(0.07, 0.07, 0.07)), { kind: 'bulb', color: '#ff3b20', glow: 7 }); }
    for (const e of [-1, 1]) batch.add(block(0.05, H - 0.1, 0.03, 0.01), turnFrame(m, e * thick * 0.36, y0, s.out + 0.008), trim);
    for (const e of [-1, 1]) {
      const f = turnFrame(m, e * (thick / 2 + 0.004), y0, mid, (e * Math.PI) / 2); batch.add(plate(deep - 0.05, H - 0.05), f, { kind: 'art', cut: room.cut, glow: big ? 0.75 : 0.6, rough: 0.6 });
      for (const l of letters) { const raw = strokes(l.ch, face, l.w, l.h, 0.022).map((q) => q.map(([u, v]): Point => (l.turned ? [l.x + v, l.y - u] : [l.x + u, l.y + v]))); if (big) bulbs(beads(raw, 0.22), f, 0.038, { color: WARM, glow: 7 }, undefined, BEAD); else glass(raw, f, 0.05, 0.022, { color: o.tube, glow: 2.3, phase: r(), speed: o.bad && r.chance(0.3) ? -1 : 0 }, 4); }
      if (o.rim) { const a = deep / 2 - rim * 0.55, b = H / 2 - rim * 0.55; glass([[[-a, -b], [a, -b], [a, b], [-a, b], [-a, -b]]], f, 0.045, 0.018, { color: o.rim, glow: 2.2 }, 5); }
      if (o.figure) glass(FIGURE[o.figure].map((q) => q.map(([u, v]): Point => [u * inner * 0.42, -H / 2 + rim + 0.12 + deep * 0.46 + v * inner * 0.45])), f, 0.05, 0.02, { color: o.rim ?? o.tube, glow: 2.6 }, 5);
      if (big) { const a = deep / 2 - 0.07, b = H / 2 - 0.07, loop: Point[] = [[-a, -b], [a, -b], [a, b], [-a, b], [-a, -b]], p = beads([loop], 0.3); bulbs(p, f, 0.034, { color: WARM, glow: 7.5, speed: 1.6 }, (i) => i / 4); }
    }
    if (big) for (const e of [-1, 1]) { const f = turnFrame(m, e * thick * 0.18, y0, s.out); bulbs(beads([[[0, -H / 2 + 0.12], [0, H / 2 - 0.12]]], 0.24), f, 0.034, { color: WARM, glow: 7.5, speed: 2.2 }, (i) => i / 6); }
    // Arms into the wall and a wire up to it.
    const arms = Math.max(2, Math.round(H / 4)); for (let i = 0; i < arms; i++) { const y = low + H * ((i + 0.5) / arms); for (const e of [-1, 1]) batch.mesh(pipe([[e * thick * 0.3, y, 0.55], [e * thick * 0.3, y, -0.05]], 0.03, 5), m, STEEL); }
    for (const e of [-1, 1]) batch.mesh(pipe([[0, low + H - 0.1, s.out - 0.2], [e * 1.3, Math.min(s.h / 2 + 1.1, low + H + 1), 0]], 0.009, 4), m, STEEL);
    const c = big ? WARM : o.tube; lamp(m, [0, low + 0.4, s.out + 0.5], c, big ? 60 : 16 + H * 1.6, big ? 15 : 12); shine(m, thick + 0.3, H, deep, c, big ? 0.5 : 0.3); bounce[bounce.length - 1].x += OUT[s.side][0] * mid; bounce[bounce.length - 1].z += OUT[s.side][1] * mid;
  }

  function marquee(s: SignSpot) {
    const o = THEATRE[s.art!], [x, z] = place(s, 0), m = at(x, s.y, z, FACING[s.side]), w = s.w, d = s.out, h = s.h, y0 = -h / 2, r = rng(LOTS[s.lot].seed + 3), body: Look = { color: o.body, rough: 0.36, metal: 0.3 }, gold: Look = { color: '#c9954a', rough: 0.25, metal: 1 }, k = 78, bh = 1.2, by = y0 + 0.32 + bh / 2;
    batch.add(block(w, 0.3, d, 0.04), turnFrame(m, 0, y0 + 0.15, d / 2), body); batch.add(block(w - 0.1, bh + 0.1, d - 0.06, 0.02), turnFrame(m, 0, by, d / 2 - 0.03), IRON); batch.add(block(w, 0.3, d, 0.04), turnFrame(m, 0, y0 + h - 0.23, d / 2), body);
    for (const y of [y0 + 0.31, y0 + h - 0.39, y0 + h - 0.07]) batch.add(block(w + 0.05, 0.035, d + 0.03, 0.01), turnFrame(m, 0, y, d / 2 + 0.005), gold);
    // Backlit glass with black letters set by hand on rails.
    const board = (width: number, rows: { text: string; red?: boolean; size: number }[]) => {
      const a = sheet.room(width * k, bh * k), X = a.x, Y = a.y, W = a.w, H = a.h; g.fillStyle = '#f3e7cb'; g.fillRect(X - 2, Y - 2, W + 4, H + 4); for (let i = 0; i < 5; i++) { const cy = Y + (H * (i + 0.5)) / 5, q = g.createLinearGradient(0, cy - H / 10, 0, cy + H / 10); q.addColorStop(0, 'rgba(150,110,60,.32)'); q.addColorStop(0.5, 'rgba(255,255,255,.35)'); q.addColorStop(1, 'rgba(150,110,60,.32)'); g.fillStyle = q; g.fillRect(X, cy - H / 10, W, H / 5); }
      let y = 0.08; const f: Face = { family: FONT.cond, weight: 700 };
      for (const row of rows) {
        const rh = row.size * H, tall = rh * 0.8, all = [...row.text], gap = tall * 0.075; g.font = `700 100px ${f.family}`; g.letterSpacing = '0px'; const cap = g.measureText('H').actualBoundingBoxAscent, wide = (c: string, s0: number) => (c === ' ' ? tall * 0.32 : (g.measureText(c).width * s0) / 100 + gap); let s0 = (tall / cap) * 100, sum = all.reduce((t, c) => t + wide(c, s0), 0); const squeeze = Math.min(1.3, (W * 0.92) / sum); sum *= squeeze; let cx = X + (W - sum) / 2; const base = Y + y * H + tall + rh * 0.08;
        g.fillStyle = 'rgba(60,45,30,.5)'; g.fillRect(X, base + 1, W, 1.4); g.fillRect(X, base - tall - 2, W, 1); for (const c of all) { g.save(); g.translate(cx, base + r.range(-0.6, 0.5)); g.rotate(r.range(-0.008, 0.008)); g.scale(squeeze, 1); g.fillStyle = row.red ? '#b3140d' : '#120f0d'; g.font = `700 ${s0}px ${f.family}`; g.fillText(c, gap / 2, 0); g.restore(); g.font = `700 100px ${f.family}`; cx += wide(c, s0) * squeeze; } y += row.size;
      }
      g.strokeStyle = 'rgba(70,55,35,.55)'; g.lineWidth = 1.2; const panes = Math.round(width / 2.2); for (let i = 1; i < panes; i++) { g.beginPath(); g.moveTo(X + (W * i) / panes, Y); g.lineTo(X + (W * i) / panes, Y + H); g.stroke(); } return a.cut;
    };
    batch.add(plate(w - 0.4, bh), turnFrame(m, 0, by, d + 0.012), { kind: 'art', cut: board(w - 0.4, [{ text: o.show[0], size: 0.52 }, { text: o.show[1], size: 0.36, red: true }]), glow: 1.1, rough: 0.85 });
    const flank = board(d - 0.4, [{ text: s.art!.toUpperCase(), size: 0.46, red: true }, { text: o.by, size: 0.4 }]); for (const e of [-1, 1]) batch.add(plate(d - 0.4, bh), turnFrame(m, e * (w / 2 + 0.004), by, d / 2, (e * Math.PI) / 2), { kind: 'art', cut: flank, glow: 1.1, rough: 0.85 });
    // Two rows of bulbs all around, running.
    const run = (y: number, off: number) => { for (const [f, len, start] of [[turnFrame(m, -w / 2, y, d / 2, -Math.PI / 2), d, 0], [turnFrame(m, 0, y, d), w, d], [turnFrame(m, w / 2, y, d / 2, Math.PI / 2), d, d + w]] as [THREE.Matrix4, number, number][]) bulbs(beads([[[-len / 2 + 0.1, 0], [len / 2 - 0.1, 0]]], 0.24), f, 0.042, { color: WARM, glow: 8, speed: 1.9 }, (i) => (start / 0.24 + i) / 4 + off); };
    run(y0 + 0.15, 0); run(y0 + h - 0.23, 0.5);
    // Under the canopy: brass coffers full of bulbs, which is where the light on the pavement comes from.
    const under = turnFrame(m, 0, y0 - 0.004, d / 2, 0, Math.PI / 2); batch.add(plate(w - 0.16, d - 0.16), under, { color: '#8a5a24', rough: 0.35, metal: 0.6, glow: 0.35 });
    const nx = Math.round(w / 0.5), nz = 5; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) bulbs([[-w / 2 + ((i + 0.5) * w) / nx, -d / 2 + ((j + 0.5) * d) / nz]], under, 0.045, { color: WARM, glow: 5.5 }, undefined, BEAD);
    for (let i = 0; i <= nx; i += 2) batch.add(block(0.03, 0.04, d - 0.16, 0.008), turnFrame(m, -w / 2 + 0.08 + ((w - 0.16) * i) / nx, y0 - 0.02, d / 2), gold);
    // The name of the house stands on the front edge.
    const name = s.art!.toUpperCase(), nw = Math.min(w * 0.72, name.length * 0.95), top = turnFrame(m, 0, y0 + h + 0.52, d - 0.24); batch.add(solid(name, { ...o.face, track: 0.08 }, nw, 0.78, 0.12), top, { color: o.body, rough: 0.3, metal: 0.4 }); glass(strokes(name, { ...o.face, track: 0.08 }, nw, 0.78, 0.01), top, 0.2, 0.022, { color: RED, glow: 2.4 }, 5); for (let i = 0; i <= 4; i++) batch.mesh(pipe([[-nw / 2 + (nw * i) / 4, -0.55, 0.06], [-nw / 2 + (nw * i) / 4, 0.2, 0.0]], 0.02, 4), top, STEEL);
    for (const e of [-1, 1]) { batch.mesh(pipe([[e * w * 0.4, y0 + h - 0.08, d - 0.35], [e * w * 0.4, y0 + h + 2.4, 0.42]], 0.025, 5), m, STEEL); batch.add(block(0.3, 0.3, 0.12, 0.02), turnFrame(m, e * w * 0.4, y0 + h + 2.4, 0.38), STEEL); }
    for (const e of [-0.27, 0.27]) lamp(m, [e * w, y0 - 0.25, d * 0.55], WARM, 85, 12, { to: [e * w, y0 - 5, d * 0.62], angle: 1.32 }); lamp(m, [0, 0.4, d + 0.35], '#ffd9a0', 150, 17, { to: [0, -4.5, d + 5], angle: 1.3 });
    shine(turnFrame(m, 0, 0, d / 2), w, h, d, WARM, 0.8);
  }

  function poster(s: SignSpot) {
    const art = POSTER[s.art!]; if (!art) throw new Error(`no poster ${s.art}`); const ghost = s.art!.startsWith('ghost'), k = ghost ? 30 : 62, room = sheet.room(s.w * k, s.h * k); g.save(); g.beginPath(); g.rect(room.x, room.y, room.w, room.h); g.clip(); art(g, room.x, room.y, room.w, room.h); g.restore();
    const [x, z] = place(s), m = at(x, s.y, z, FACING[s.side]); if (ghost) { ghosts.push({ cut: room.cut, m: m.clone().scale(new THREE.Vector3(s.w, s.h, 1)) }); for (const e of [-0.26, 0.26]) lamp(m, [e * s.w, -s.h / 2 - 2, 5.5], '#ffd3a0', 330, 30, { to: [e * s.w * 0.6, s.h * 0.15, 0], angle: 1.25 }); return; }
    // Paper sags a little where the sheets meet; the lamps above make the top brighter than the foot.
    g.save(); for (let i = 1; i < 3; i++) { g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(room.x + (room.w * i) / 3, room.y, 1.2, room.h); g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(room.x + (room.w * i) / 3 + 1.2, room.y, 1.2, room.h); } const q = g.createLinearGradient(0, room.y, 0, room.y + room.h); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,.5)'); g.fillStyle = q; g.fillRect(room.x, room.y, room.w, room.h); g.restore(); wear(g, room.x, room.y, room.w, room.h, LOTS[s.lot].seed + 2);
    batch.add(plate(s.w, s.h), m, { kind: 'art', cut: room.cut, glow: 0.95, rough: 0.8 }); batch.add(block(s.w + 0.1, s.h + 0.1, 0.2, 0.02), turnFrame(m, 0, 0, -0.105), IRON); for (const e of [-1, 1]) { batch.add(block(0.14, s.h + 0.3, 0.16, 0.03), turnFrame(m, e * (s.w / 2 + 0.06), 0, 0), { color: '#24262a', rough: 0.5, metal: 0.5 }); batch.add(block(s.w + 0.26, 0.14, 0.16, 0.03), turnFrame(m, 0, e * (s.h / 2 + 0.06), 0), { color: '#24262a', rough: 0.5, metal: 0.5 }); for (const v of [-0.4, 0, 0.4]) batch.add(block(0.09, 0.09, s.out, 0.01), turnFrame(m, e * s.w * 0.42, v * s.h, -0.1 - s.out / 2), STEEL); }
    for (const u of [-0.32, 0, 0.32]) { const X = u * s.w, Y = s.h / 2; batch.mesh(pipe([[X, Y + 0.1, 0], [X, Y + 0.5, 0.12], [X, Y + 0.72, 0.5], [X, Y + 0.68, 0.95], [X, Y + 0.5, 1.12]], 0.022, 5), m, NECK); const f = turnFrame(m, X, Y + 0.42, 1.18).multiply(new M().makeRotationX(0.7)); batch.add(DISH, f, NECK); batch.add(BULB, f.clone().multiply(new M().makeTranslation(0, -0.05, 0)).multiply(new M().makeRotationX(Math.PI / 2)).scale(new THREE.Vector3(0.09, 0.09, 0.09)), { kind: 'bulb', color: '#ffdcae', glow: 9 }); }
    lamp(m, [0, s.h / 2 + 0.3, 1.9], '#ffdcae', 46, 13, { to: [0, -s.h * 0.2, 0], angle: 1.15 }); shine(m, s.w, s.h, 0.6, '#c98a5a', 0.3);
  }

  function roof(s: SignSpot) {
    const o = ROOF[s.art!], [x, z] = place(s), m = at(x, s.y, z, FACING[s.side]), w = s.w, h = s.h, low = -h / 2;
    for (const row of o.rows) { const [bx, by, bw, bh] = row.box, f = turnFrame(m, (bx + bw / 2 - 0.5) * w, low + (by + bh / 2) * h, 0); batch.add(solid(row.text, row.face, bw * w, bh * h, 0.22), f, { color: row.body, rough: 0.55, metal: 0.4, glow: 0.25 }); glass(strokes(row.text, row.face, bw * w, bh * h, 0.012), f, 0.33, 0.045, { color: row.color, glow: 3.2 }); }
    // Angle iron behind: uprights, rails, crosses, and stays down to the roof.
    const n = Math.round(w / 2.1), back = -0.35, foot = low - 1.7, bar = (a: [number, number, number], b: [number, number, number], r = 0.035) => batch.mesh(pipe([a, b], r, 4), m, IRON);
    for (let i = 0; i <= n; i++) { const X = -w / 2 + (w * i) / n; bar([X, foot, back], [X, h / 2, back], 0.05); bar([X, foot, back - 2.1], [X, h * 0.3, back]); bar([X, foot, back - 2.1], [X, foot, back]); bar([X, low + 1.1, back - 1.1], [X, low + 1.1, back]); if (i < n) { const Y = -w / 2 + (w * (i + 1)) / n; bar([X, foot, back], [Y, low + h * 0.45, back], 0.025); bar([Y, foot, back], [X, low + h * 0.45, back], 0.025); } }
    for (const v of [0.12, 0.45, 0.82]) bar([-w / 2 - 0.2, low + v * h, back], [w / 2 + 0.2, low + v * h, back], 0.04);
    batch.add(block(w + 0.4, 0.06, 0.6, 0.01), turnFrame(m, 0, low - 0.05, 0.1), IRON);
    const c = o.rows[0].color; for (const e of [-0.28, 0.28]) lamp(m, [e * w, 0, 2.2], c, 110, 24); shine(m, w, h, 1.2, c, 0.5);
  }

  const make = { neon, blade: bladeSign, marquee, poster, roof, screen: () => {} };
  // Tall drawings first, so that the sheet fills up well.
  const tall = { blade: 0, poster: 1, neon: 2, marquee: 3, roof: 4, screen: 5 }; for (const s of [...SIGNS].sort((a, b) => tall[a.kind] - tall[b.kind] || b.h - a.h)) make[s.kind](s);
  return { bounce, ghosts };
}
