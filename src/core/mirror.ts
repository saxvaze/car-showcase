import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from './bake';
import { LAYER } from './types';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, float, interleavedGradientNoise, Loop, int, positionWorld, reflector, screenCoordinate, screenUV, uniform, vec2, vec3, vec4 } = TSL as any;


/**
 * The wet street. The whole scene is drawn once more, upside down, and `at` reads that picture the way
 * a rough wet surface would: soft sideways, long and smeared towards the viewer.
 */
export class Mirror {
  readonly node: N;
  private frame = uniform(0);

  constructor(scene: THREE.Scene, y = 0, scale = 0.5) {
    this.node = reflector({ resolutionScale: scale, generateMipmaps: true, bounces: false });
    this.node.target.rotateX(-Math.PI / 2); this.node.target.position.y = y; scene.add(this.node.target);
  }

  /** The mirror camera is a copy of the real one, minus the small dressing. `back`: of the one that looks into the car's inside mirror. */
  see(camera: THREE.Camera, back = false) { const v = this.node.reflector.getVirtualCamera(camera) as THREE.Camera; v.layers.set(LAYER.ALL); if (back) v.layers.enable(LAYER.BACK); }
  tick() { this.frame.value = (this.frame.value + 1) % 64; }
  get scale(): number { return this.node.reflector.resolutionScale; }
  set scale(v: number) { this.node.reflector.resolutionScale = v; }

  /**
   * What the ground reflects here, already weakened by the angle (water: 2% straight down, all of it at a flat angle).
   * `rough` 0 is a puddle, 0.25 wet tarmac, 0.5 damp. `normal` is the world normal, for ripples and bumps.
   */
  at(rough: N, normal: N): N {
    return Fn(() => {
      const view = cameraPosition.sub(positionWorld).toVar(), far = view.length().toVar(), v = view.div(far).toVar(), cos = v.y.clamp(0.02, 1).toVar();
      // Where a bump sends the ray: moves the point we look at on the screen, less when far away.
      const base = vec2(screenUV.x.oneMinus(), screenUV.y).toVar();
      const n = cameraViewMatrix.mul(vec4(vec3(normal).sub(vec3(0, 1, 0)), 0)).xyz.toVar(), lens = cameraProjectionMatrix.element(1).element(1);
      const bump = vec2(n.x.negate(), n.y.negate()).mul(lens).mul(0.35).toVar();
      const alpha = float(rough).mul(rough).toVar(), spread = alpha.mul(lens).mul(0.42).toVar(), noise = interleavedGradientNoise(screenCoordinate.xy.add(this.frame.mul(5.588))).toVar();
      const lod = alpha.mul(cos).mul(26).add(alpha.mul(9)).add(1).log2().clamp(0, 6).toVar(), sum = vec3(0).toVar(), total = float(0).toVar();
      Loop({ start: int(0), end: int(7), type: 'int', condition: '<' } as N, ({ i }: N) => {
        const s = float(i).add(noise).div(7).mul(2).sub(1).toVar(), w = s.mul(s).mul(-2.2).exp().toVar();
        const at = base.add(bump).add(vec2(0, s.mul(spread))).toVar();
        // Bright signs would sparkle: hold single samples down.
        const c = this.node.sample(vec2(at.x, at.y.clamp(0.002, 0.998))).level(lod).rgb.min(vec3(14)).toVar();
        sum.addAssign(c.mul(w)); total.addAssign(w);
      });
      const fresnel = float(0.022).add(float(0.978).mul(cos.oneMinus().pow(5))).mul(alpha.mul(1.6).oneMinus().clamp(0.15, 1));
      return sum.div(total).mul(fresnel);
    })();
  }
}
