import type { V3 } from './geo';

/** Every bone by name. L is the person's own left, which is -x because everybody is made facing -z. */
const NAMES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'clavL', 'armL', 'elbowL', 'foreL', 'handL', 'clavR', 'armR', 'elbowR', 'foreR', 'handR', 'thighL', 'kneeL', 'shinL', 'footL', 'toeL', 'thighR', 'kneeR', 'shinR', 'footR', 'toeR',
  'jaw', 'eyeL', 'eyeR', 'lidL', 'lidR', 'smileL', 'smileR', 'brow', 'thumbL1', 'thumbL2', 'indexL1', 'indexL2', 'restL1', 'restL2', 'thumbR1', 'thumbR2', 'indexR1', 'indexR2', 'restR1', 'restR2', 'phone', 'prop', 'hair0', 'hair1', 'hair2', 'scarf0', 'scarf1', 'scarf2', 'pack'] as const;
export type Bone = (typeof NAMES)[number];
export const B = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<Bone, number>;
/** The skirt of a coat hangs from PANELS strips of PIECES bones each. Strip 0 is at the front, going round by the right. */
export const PANELS = 8, PIECES = 3, SKIRT = NAMES.length, BONES = SKIRT + PANELS * PIECES;
export const panel = (strip: number, piece: number) => SKIRT + (((strip % PANELS) + PANELS) % PANELS) * PIECES + piece;

/** How one character is built: where every joint is while the skin is made (arms a little away from the body). */
export interface Frame3 { tall: number; female: boolean; /** Arm angle from hanging straight down. */ spread: number; at: Record<Bone, V3>; upper: number; fore: number; thigh: number; shin: number; ankle: number; hipX: number; shoulder: number; /** Size of the head against the drawing it is made from. */ skull: number; hand: number }

export function frame(tall: number, female: boolean, o: { shoulder?: number; hip?: number; skull?: number; hand?: number; stoop?: number } = {}): Frame3 {
  const k = tall / 1.75, X = (o.shoulder ?? (female ? 0.158 : 0.182)) * k, hipX = (o.hip ?? 0.088) * k, spread = 0.42, bend = 0.16, upper = 0.292 * k, fore = 0.252 * k, st = o.stoop ?? 0;
  const at = {} as Record<Bone, V3>, y = (v: number) => v * k;
  at.pelvis = [0, y(0.955), 0]; at.spine = [0, y(1.07), 0.012 * k]; at.chest = [0, y(1.225), 0.018 * k]; at.neck = [0, y(1.468), 0.022 * k - st * 0.4]; at.head = [0, y(1.548), 0.004 * k - st];
  for (const [s, L] of [[-1, 'L'], [1, 'R']] as const) {
    const put = (n: string, p: V3) => { at[(n.replace('*', L)) as Bone] = p; };
    const sh: V3 = [s * X, y(1.392), 0.014 * k - st * 0.3], el: V3 = [sh[0] + s * Math.sin(spread) * upper, sh[1] - Math.cos(spread) * upper, sh[2] - 0.004];
    const wr: V3 = [el[0] + s * Math.sin(spread - 0.06) * Math.cos(bend) * fore, el[1] - Math.cos(spread - 0.06) * Math.cos(bend) * fore, el[2] - Math.sin(bend) * fore];
    put('clav*', [s * 0.03 * k, y(1.42), 0.0]); put('arm*', sh); put('elbow*', el); put('fore*', el); put('hand*', wr);
    put('thigh*', [s * hipX, y(0.92), 0.004]); put('knee*', [s * hipX * 1.02, y(0.497), -0.008]); put('shin*', [s * hipX * 1.02, y(0.497), -0.008]); put('foot*', [s * hipX * 1.04, 0.085 * k, 0.012]); put('toe*', [s * hipX * 1.12, 0.028, -0.118 * k]);
  }
  for (const n of NAMES) at[n] ??= [...at.head];
  at.phone = [...at.handR]; at.prop = [...at.pelvis]; at.pack = [...at.chest];
  for (const n of ['scarf0', 'scarf1', 'scarf2'] as const) at[n] = [...at.chest];
  const d = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  return { tall, female, spread, at, upper: d(at.armL, at.elbowL), fore: d(at.elbowL, at.handL), thigh: d(at.thighL, at.kneeL), shin: d(at.kneeL, at.footL), ankle: at.footL[1], hipX, shoulder: X, skull: o.skull ?? (female ? 0.945 : 1), hand: o.hand ?? (female ? 0.9 : 1) };
}

/** Who hangs on whom. Bones of the skirt, the hair and so on are moved by springs, not by their parent. */
export const PARENT: number[] = (() => {
  const p = new Array<number>(BONES).fill(0), on = (child: Bone, parent: Bone) => { p[B[child]] = B[parent]; };
  p[0] = -1; on('spine', 'pelvis'); on('chest', 'spine'); on('neck', 'chest'); on('head', 'neck');
  for (const s of ['L', 'R'] as const) {
    on(`clav${s}`, 'chest'); on(`arm${s}`, `clav${s}`); on(`elbow${s}`, `arm${s}`); on(`fore${s}`, `arm${s}`); on(`hand${s}`, `fore${s}`);
    on(`thigh${s}`, 'pelvis'); on(`knee${s}`, `thigh${s}`); on(`shin${s}`, `thigh${s}`); on(`foot${s}`, `shin${s}`); on(`toe${s}`, `foot${s}`);
    on(`eye${s}`, 'head'); on(`lid${s}`, 'head'); on(`smile${s}`, 'head'); on(`thumb${s}1`, `hand${s}`); on(`thumb${s}2`, `thumb${s}1`); on(`index${s}1`, `hand${s}`); on(`index${s}2`, `index${s}1`); on(`rest${s}1`, `hand${s}`); on(`rest${s}2`, `rest${s}1`);
  }
  on('jaw', 'head'); on('brow', 'head'); on('phone', 'handR'); on('prop', 'pelvis'); on('hair0', 'head'); on('hair1', 'hair0'); on('hair2', 'hair1'); on('scarf0', 'chest'); on('scarf1', 'scarf0'); on('scarf2', 'scarf1'); on('pack', 'chest');
  return p;
})();
