import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from '../core/bake';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { diffuseColor, float, max, positionViewDirection, vec3 } = TSL as any;

/** Light on blades, leaves and needles: soft from the front, glowing yellow-green when the sun is behind them, a little shine at flat angles. */
class LeafLight extends (THREE as N).LightingModel {
  constructor(private o: { normal: N; through: N; shine: N; shade: N }) { super(); }
  direct({ lightDirection, lightColor, reflectedLight }: N) {
    const { normal, through, shine, shade } = this.o, d = normal.dot(lightDirection), front = max(d.mul(0.8).add(0.2), 0), behind = max(d.negate().mul(0.6).add(0.4), 0).mul(positionViewDirection.dot(lightDirection).negate().mul(0.5).add(0.5).pow(2).mul(1.3).add(0.3)).mul(through), h = lightDirection.add(positionViewDirection).normalize();
    reflectedLight.directDiffuse.addAssign(lightColor.mul(shade).mul(diffuseColor.rgb.mul(front).add(diffuseColor.rgb.mul(vec3(1.25, 1.2, 0.5)).mul(behind))).div(Math.PI)); reflectedLight.directSpecular.addAssign(lightColor.mul(shade).mul(normal.dot(h).max(0).pow(22)).mul(shine));
  }
  indirect({ context }: N) { const { irradiance, reflectedLight } = context; reflectedLight.indirectDiffuse.addAssign(irradiance.mul(this.o.shade).mul(diffuseColor.rgb).div(Math.PI)); }
}
/** `normal` in view space; `through` how much sun passes; `shade` 0..1 how open to the light the spot is. */
export class LeafMaterial extends THREE.NodeMaterial {
  constructor(private o: { normal: N; through?: N; shine?: N; shade?: N }) { super(); this.lights = true; this.side = THREE.DoubleSide; }
  setupLightingModel(): N { const { normal, through = float(0.7), shine = float(0.02), shade = float(1) } = this.o; return new LeafLight({ normal, through, shine, shade }); }
}
