import { outline, range, Shape, steps, type Tag, type V3 } from '../geo';
import { bonnetLoop, bootLoop, cabinLoop, doorLoop, lower, roof, skirtLoop, upper, ventLoop, wheelCut } from './shape';

const cabin = outline(cabinLoop), vent = outline(ventLoop), bonnet = outline(bonnetLoop), boot = outline(bootLoop), door = outline(doorLoop), skirt = outline(skirtLoop);

/** Distance to the nearest gap between panels; the paint draws the groove from it. */
export const gapAt = (p: V3) => Math.min(bonnet(p[0], p[2]), boot(p[0], p[2]), door(p[2], p[1]), skirt(p[2], p[1]));

export const upperKeep = (p: V3) => Math.min(cabin(p[0], p[2]), p[2] < -0.4 ? vent(p[0], p[2]) : 1);
/** The wheel opening, and the cheek inside the headlamps, where the grille runs on behind the lamp rims. */
export const lowerKeep = (p: V3) => Math.min(wheelCut(p[2], p[1]), Math.max(p[0] - 0.6, p[2] + 2.2));

const upperV = [...range(0, 5, 25), ...range(5, 6, 6).slice(1), ...range(6, 7, 3).slice(1), ...range(7, 13, 36).slice(1)];

/** Every painted panel. Returns the edges that were cut, for lips and mouldings. */
export function painted(shape: Shape) {
  const tag = (p: V3): Tag => [gapAt(p), 1, 0, 0];
  let arch: { p: V3; n: V3 }[] = [];
  shape.both(() => {
    shape.surface(upper, steps(upper.nu - 1, 4), upperV, { keep: upperKeep, tag });
    arch = shape.surface(lower, steps(lower.nu - 1, 4), steps(lower.nv - 1, 5), { keep: lowerKeep, tag }).reduce((a, b) => (b.length > a.length ? b : a));
    shape.surface(roof, range(0, 1, 44), range(0, 1, 30), { tag: () => [1, 1, 0, 0] });
  });
  return { arch };
}
