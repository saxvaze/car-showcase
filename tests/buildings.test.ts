import { LOTS, BLOCKS, LAMPS } from '/Users/nika/Projects/car-showcase/src/city/plan';
import { it } from 'vitest';
it('s', () => { const by: any = {}; let len = 0; for (const l of LOTS) { const k = l.district + ':' + l.style; by[k] = (by[k] ?? 0) + 1; for (const f of l.faces) len += f === 'n' || f === 's' ? l.w : l.d; }
 console.log(LOTS.length, BLOCKS.length, LAMPS.length, 'street length', len.toFixed(0), by); console.log(LOTS.filter(l => l.landmark || l.h > 180)); let area = 0; for (const l of LOTS) area += 2 * (l.w + l.d) * l.h; console.log('wall area', area.toFixed(0)); for (const id of ['edge-n','edge-s','edge-w']) console.log(id, BLOCKS.find(b => b.id === id)!.inner); });
