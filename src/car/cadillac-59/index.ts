import type { Design } from '../assemble';
import { RECIPES } from '../materials';
import { atlas } from './atlas';
import { GAUGES, HELM, MIRROR, SEAT } from './cabin';
import { ANCHORS, parts } from './model';
import { SIZE } from './shape';

export const cadillac59: Design = {
  id: 'cadillac-59', name: 'Cadillac Coupe', year: 1959, category: 'american-classics', nature: { tape: 'cadillac' },
  line: 'Two tons of optimism with the tallest fins Detroit ever signed off.\nIt was never in a hurry, and it never needed to be.',
  facts: [{ label: 'Engine', value: '390 cu in V8' }, { label: 'Power', value: '325 hp' }, { label: 'Length', value: '5.72 m' }, { label: 'Weight', value: '2.2 t' }],
  size: SIZE, anchors: ANCHORS, paints: RECIPES, hide: [0.17, 0.0105, 0.02], art: atlas, parts, helm: HELM, gauges: GAUGES, mirror: MIRROR, seat: SEAT,
};
