import { rng } from '../core/math';
import { at, LAKE, LENGTH, SCENES, BEGINS, START as OUT } from '../country/course';
import { MILL, RIVER, SITES } from '../country/sites';
import { AVENUES, BLOCKS, BOUNDS, EL, LOTS, PLAZA, START, STREETS, WATER_X } from '../city/plan';

/** The city as a fine line drawing, like the folded map in the back of a guide book. Drawn from the same numbers the city is built from. */
export interface Plan { svg: SVGSVGElement; /** Lights this share of the houses, 0..1. */ light(share: number): void }
export function drawPlan(): Plan {
  const ns = 'http://www.w3.org/2000/svg', x0 = BOUNDS.x0 - 70, x1 = WATER_X + 42, z0 = BOUNDS.z0 - 2, z1 = BOUNDS.z1 + 34, svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `${x0} ${z0} ${x1 - x0} ${z1 - z0}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Plan of the city');
  const add = (tag: string, cls: string, o: Record<string, string | number>, text?: string) => { const e = document.createElementNS(ns, tag); e.setAttribute('class', cls); for (const [k, v] of Object.entries(o)) e.setAttribute(k, String(v)); if (text) e.textContent = text; svg.append(e); return e; };
  const inside = LOTS.filter((l) => l.x > BOUNDS.x0 && l.x < BOUNDS.x1 && l.z > BOUNDS.z0 && l.z < BOUNDS.z1), r = rng(59), steps = 32;
  // Every house gets its windows. They go on in 32 waves, a house at a time, never a street at a time.
  const lamps = Array.from({ length: steps }, () => [] as string[]);
  for (const l of inside) { const wave = lamps[r.int(0, steps - 1)], nx = Math.max(1, Math.floor((l.w - 3) / 4)), nz = Math.max(1, Math.floor((l.d - 3) / 4)); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) if (r.chance(0.46)) wave.push(`M${(l.x + (i - (nx - 1) / 2) * 4 - 1).toFixed(1)} ${(l.z + (j - (nz - 1) / 2) * 4 - 1).toFixed(1)}h2v2h-2z`); }
  const rooms = lamps.map((d, i) => add('path', i % 5 ? 'room' : 'room pale', { d: d.join('') }));
  add('path', 'lots', { d: inside.map((l) => `M${(l.x - l.w / 2 + 0.7).toFixed(1)} ${(l.z - l.d / 2 + 0.7).toFixed(1)}h${(l.w - 1.4).toFixed(1)}v${(l.d - 1.4).toFixed(1)}h${(1.4 - l.w).toFixed(1)}z`).join('') });
  add('path', 'tall', { d: inside.filter((l) => l.landmark || l.h > 120).map((l) => `M${l.x - l.w / 2 + 0.7} ${l.z - l.d / 2 + 0.7}h${l.w - 1.4}v${l.d - 1.4}h${1.4 - l.w}z`).join('') });
  add('path', 'kerbs', { d: BLOCKS.filter((b) => b.kind === 'lots' || b.kind === 'plaza').map(({ kerb: k }) => `M${k.x0} ${k.z0}H${k.x1}V${k.z1}H${k.x0}z`).join('') });
  // Water: a few long strokes, closer together at the shore.
  let water = ''; for (let i = 0; i < 9; i++) { const x = WATER_X + 2 + i * i * 0.45 + i * 1.2; water += `M${x} ${BOUNDS.z0 + ((i * 37) % 23)}V${BOUNDS.z1 - ((i * 53) % 31)}`; } add('path', 'water', { d: water });
  add('path', 'rails', { d: `M${EL.x} ${BOUNDS.z0}V${BOUNDS.z1}` });
  for (const a of AVENUES) add('text', 'name', { x: a.at, y: BOUNDS.z1 + 14, 'text-anchor': 'middle' }, a.name);
  for (const s of STREETS) add('text', 'name', { x: BOUNDS.x0 - 6, y: s.at + 4, 'text-anchor': 'end' }, s.name);
  add('text', 'spot', { x: (PLAZA.inner.x0 + PLAZA.inner.x1) / 2, y: (PLAZA.inner.z0 + PLAZA.inner.z1) / 2 + 3, 'text-anchor': 'middle' }, 'The Square');
  add('circle', 'start', { cx: START.x, cy: START.z, r: 3.4 }); add('text', 'spot', { x: START.x, y: BOUNDS.z1 + 30, 'text-anchor': 'middle' }, 'You start here'); add('path', 'lead', { d: `M${START.x} ${START.z + 5}V${BOUNDS.z1 + 2}` });
  return { svg, light: (share) => rooms.forEach((e, i) => e.classList.toggle('on', share * steps > i + 0.5)) };
}

/** The country road as a walker's map: the lake with its shore lines, the river, the houses, and the road, which draws itself while the land is being built. */
export function drawRoad(): Plan {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), x0 = -1680, x1 = 690, z0 = -1400, z1 = 1690; svg.setAttribute('viewBox', `${x0} ${z0} ${x1 - x0} ${z1 - z0}`); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Plan of the road'); svg.setAttribute('class', 'wide');
  const add = (tag: string, cls: string, o: Record<string, string | number>, text?: string) => { const e = document.createElementNS(ns, tag); e.setAttribute('class', cls); for (const [k, v] of Object.entries(o)) e.setAttribute(k, String(v)); if (text) e.textContent = text; svg.append(e); return e; };
  // Shore lines, closer together at the edge.
  for (const k of [1, 0.955, 0.89, 0.8]) { let d = ''; for (let i = 0; i <= 72; i++) { const a = (i / 72) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); d += `${i ? 'L' : 'M'}${(LAKE.x + Math.sign(c) * Math.abs(c) ** (2 / 2.6) * LAKE.w * k).toFixed(0)} ${(LAKE.z + Math.sign(s) * Math.abs(s) ** (2 / 2.6) * LAKE.d * k).toFixed(0)}`; } add('path', k === 1 ? 'kerbs' : 'water', { d: d + 'z' }); }
  add('path', 'water', { d: RIVER.filter((_, i) => i % 6 === 0).map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(0)} ${p.z.toFixed(0)}`).join('') }); let d = ''; for (let s = 0; s < LENGTH; s += 12) { const p = at(s); d += `${s ? 'L' : 'M'}${p.x.toFixed(0)} ${p.z.toFixed(0)}`; } d += 'z'; add('path', 'lots', { d }); const way = add('path', 'way', { d, pathLength: 1, 'stroke-dasharray': '0 2' });
  add('path', 'tall', { d: [...SITES, MILL].map((s) => `M${(s.x - 15).toFixed(0)} ${(s.z - 15).toFixed(0)}h30v30h-30z`).join('') }); SCENES.forEach((c, i) => { const mid = BEGINS[i] + ((BEGINS[(i + 1) % SCENES.length] - BEGINS[i] + LENGTH) % LENGTH) / 2, p = at(mid), [dx, dz, side] = ([[-46, 0, 'end'], [0, 92, 'middle'], [0, -66, 'middle'], [64, 60, 'start'], [0, 110, 'middle']] as const)[i]; add('text', 'name', { x: p.x + dx, y: p.z + dz, 'text-anchor': side }, c.name); });
  const mill = MILL; add('text', 'name', { x: mill.x - 40, y: mill.z + 20, 'text-anchor': 'end' }, 'The mill'); add('circle', 'start', { cx: OUT.x, cy: OUT.z, r: 20 }); add('text', 'spot', { x: OUT.x - 44, y: OUT.z + 14, 'text-anchor': 'end' }, 'You start here');
  return { svg, light: (share) => way.setAttribute('stroke-dasharray', `${share.toFixed(3)} 2`) };
}
