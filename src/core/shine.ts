import * as TSL from 'three/tsl';
import type { N } from './bake';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, emissive, output, uniform, vec3, vec4 } = TSL as any;

/** From `KNEE` on the shine of paint is held back, and it never gets past `TOP`. 1 is about white on the screen. */
export const KNEE = 0.55, TOP = 1.5;
/** 1 is on, 0 shows the paint as it was without this. For labs and tests. */
export const calm = uniform(1);

/** What is left of a brightness. Up to `KNEE` nothing changes. */
export const held = (x: number) => (x <= KNEE ? x : KNEE + (TOP - KNEE) * (1 - Math.exp(-(x - KNEE) / (TOP - KNEE))));

/**
 * For `material.outputNode` of car paint. Every lamp is a point to the shader, so a street lamp comes back from
 * metallic paint a hundred times brighter than white, and the glow makes a white patch of it that hides the car.
 * All three colours are held back alike, so the shine keeps the colour of the paint. What glows by itself is left alone.
 */
export const calmShine = (): N => Fn(() => {
  const own = vec3(emissive).toVar(), c = output.rgb.sub(own).max(0).toVar(), most = c.r.max(c.g).max(c.b).max(1e-4).toVar();
  const less = most.sub(KNEE).max(0).div(KNEE - TOP).exp().oneMinus().mul(TOP - KNEE).add(most.min(KNEE)).div(most);
  return vec4(c.mul(less.sub(1).mul(calm).add(1)).add(own), output.a);
})();
