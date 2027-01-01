import * as TSL from 'three/tsl';
import { ramp, type N } from '../core/bake';
import { smooth } from '../core/math';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, float, sin, uniform, vec2 } = TSL as any;

/** One wind for everything that grows, for the smoke and for the sound: a direction one metre long, and how fast a gust travels. */
export const WIND = { x: 0.82, z: -0.57, speed: 4.2 };
/** The clock of the wind now and one picture ago (moving things need both to be drawn sharp), and its strength: 0 stops it. */
export const wind = { now: uniform(0), before: uniform(0), force: uniform(1) };
export function blow(t: number) { wind.before.value = wind.now.value; wind.now.value = t; }

/** How hard it blows here and now, 0 still .. 1 the strongest gust. It depends on place and time, so one sees a gust cross the meadow. */
export function gust(x: number, z: number, t: number): number { const d = x * WIND.x + z * WIND.z - t * WIND.speed, s = -x * WIND.z + z * WIND.x, a = Math.sin(d * 0.11 + 1.6 * Math.sin(s * 0.041 + d * 0.021)), b = Math.sin(d * 0.043 + s * 0.027 + 2); return Math.min(1, 0.14 + 0.86 * smooth(-0.9, 1.15, a * 0.62 + b * 0.62) * (0.8 + 0.2 * Math.sin(t * 0.13))); }
/** The same formula for the graphics card. */
export const gustAt: N = Fn(([p, t]: N) => { const d = p.dot(vec2(WIND.x, WIND.z)).sub(t.mul(WIND.speed)).toVar(), s = p.dot(vec2(-WIND.z, WIND.x)).toVar(), a = sin(d.mul(0.11).add(sin(s.mul(0.041).add(d.mul(0.021))).mul(1.6))), b = sin(d.mul(0.043).add(s.mul(0.027)).add(2)); return float(0.14).add(ramp(-0.9, 1.15, a.mul(0.62).add(b.mul(0.62))).mul(0.86).mul(sin(t.mul(0.13)).mul(0.2).add(0.8))).min(1).mul(wind.force); });
