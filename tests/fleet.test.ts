import { it } from 'vitest';
import { KINDS } from '../src/traffic/models/kinds';
it('x', () => { for (const k of KINDS) { const t = performance.now(), r = k.build('near'), t1 = performance.now(), l = k.build('low'); console.log('N', k.id, r.solid.tris, r.glass.tris, Math.round(t1 - t), 'low', l.solid.tris, Math.round(performance.now() - t1)); } });
