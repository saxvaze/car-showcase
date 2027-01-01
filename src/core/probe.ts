import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from './bake';
import { LAYER } from './types';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, cos, cross, cubeTexture, float, interleavedGradientNoise, log2, materialEnvRotation, reflectVector, screenCoordinate, sin, uniform, vec3, positionWorld } = TSL as any;


/**
 * The live picture of the surroundings that paint and chrome reflect. Six small views from the car, drawn a few
 * at a time. A reflection is then looked up as if the street were a canyon of walls (`half`) rather than
 * infinitely far away: lamps slide along the body, and a view that is some frames old still fits.
 */
export class Probe {
  readonly target: THREE.CubeRenderTarget;
  private rig: THREE.CubeCamera;
  private face = 0;
  private hidden: THREE.Object3D[] = [];
  readonly origin = uniform(new THREE.Vector3());
  /** Half the width of the street, height of the sky, half the length. Turned with `yaw`. */
  readonly half = uniform(new THREE.Vector3(14, 26, 60));
  /** How much brighter than life the car mirrors its surroundings. A film crew would light it; this is our light. */
  readonly gain = uniform(1);
  /** What a polarising filter takes off paint at flat angles, 0..1. By day the whole sky lies on a bonnet and would wash its colour out. */
  readonly filter = uniform(0);

  constructor(private renderer: THREE.WebGPURenderer, private scene: THREE.Scene, size = 256, public facesPerFrame = 6) {
    this.target = new THREE.CubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.rig = new THREE.CubeCamera(0.3, 500, this.target); this.rig.layers.set(LAYER.PROBE); for (const c of this.rig.children) c.layers.set(LAYER.PROBE);
    this.rig.coordinateSystem = renderer.coordinateSystem; this.rig.updateCoordinateSystem();
  }

  /** Never drawn into it (the car itself). */
  hide(o: THREE.Object3D) { if (!this.hidden.includes(o)) this.hidden.push(o); }

  update(at: THREE.Vector3, all = false) {
    const r = this.renderer, was = r.getRenderTarget(), tone = r.toneMapping, seen = this.hidden.map((o) => o.visible);
    for (const o of this.hidden) o.visible = false;
    r.toneMapping = THREE.NoToneMapping;
    for (let i = 0; i < (all ? 6 : this.facesPerFrame); i++) {
      // Asked at every side, not once a frame: the number of sides a frame changes under load, and then a frame may never begin with the first one.
      if (this.face === 0 || (all && i === 0)) { this.rig.position.copy(at); this.rig.updateMatrixWorld(true); this.origin.value.copy(at); }
      this.target.texture.generateMipmaps = this.face === 5;
      r.setRenderTarget(this.target, this.face); r.render(this.scene, this.rig.children[this.face] as THREE.Camera);
      this.face = (this.face + 1) % 6;
    }
    r.setRenderTarget(was); r.toneMapping = tone; this.hidden.forEach((o, i) => (o.visible = seen[i]));
  }

  /** For `material.envNode` of car paint, chrome and glass. `other`: of things that stand further off, without the extra shine. Never of anything on LAYER.PROBE, which would be mirrored in itself. */
  env(other = false): N { return new CanyonNode(this, other); }

  /** Where a ray from this point of the surface leaves the canyon, seen from the middle of the picture. */
  bend(dir: N): N {
    return Fn(() => {
      const h = this.half, d = vec3(dir).toVar(), p = positionWorld.sub(this.origin).clamp(h.mul(-0.85), h.mul(0.85)).toVar();
      const safe = d.sign().add(d.equal(0).select(vec3(1), vec3(0))).mul(d.abs().max(1e-4)).toVar();
      const far = safe.greaterThan(0).select(h.sub(p), vec3(h.x, float(1.2), h.z).negate().sub(p)).div(safe).toVar();
      return p.add(d.mul(far.x.min(far.y).min(far.z).max(0.01))).normalize();
    })();
  }
}

/** Soft light comes from the baked grid, so a picture of the surroundings is only mirrored, never lights twice. */
const isSoft = (builder: N) => { const level = builder.context.getTextureLevel?.(); return level?.isConstNode === true && level.value === 1; };
const Base = (THREE as N).PMREMNode as new (value: THREE.Texture) => N;
class MirrorOnly extends Base { setup(builder: N) { this.updateBefore(builder); return isSoft(builder) ? vec3(0) : super.setup(builder); } }
/**
 * The live picture is new every other frame, too often to blur it properly for every roughness as three does (4 ms each time).
 * A rough surface instead takes four looks round its mirror direction, in a coarser copy; the pattern turns from pixel to
 * pixel, and the frames before smooth it out.
 */
class CanyonNode extends (THREE as N).Node {
  constructor(private probe: Probe, private other: boolean) { super('vec3'); }
  static get type() { return 'CanyonNode'; }
  setup(builder: N) {
    if (isSoft(builder)) return vec3(0);
    const { getUV, getTextureLevel } = builder.context, dir = this.probe.bend(getUV ? getUV(this, builder) : reflectVector), rough = float(getTextureLevel ? getTextureLevel(this) : 0), map = this.probe.target.texture, size = this.probe.target.width;
    return Fn(() => {
      const d = vec3(materialEnvRotation.mul(dir)).toVar(), cone = rough.mul(rough).mul(1.25).toVar(), lod = log2(cone.mul(size * 0.64).max(1)).toVar(), side = cross(d, d.y.abs().greaterThan(0.9).select(vec3(1, 0, 0), vec3(0, 1, 0))).normalize().toVar(), up = cross(side, d).toVar();
      const turn = interleavedGradientNoise(screenCoordinate.xy).mul(Math.PI / 2).toVar(), sum = vec3(0).toVar();
      for (let i = 0; i < 4; i++) { const a = turn.add((i * Math.PI) / 2), r = cone.mul(i % 2 ? 0.45 : 0.95); sum.addAssign(cubeTexture(map, d.add(side.mul(cos(a).mul(r))).add(up.mul(sin(a).mul(r)))).level(lod).rgb); }
      return sum.mul(0.25).mul(this.other ? 1.2 : this.probe.gain);
    })();
  }
}

/** One picture of the surroundings, taken once. */
export function stillEnv(renderer: THREE.WebGPURenderer, scene: THREE.Scene, at: THREE.Vector3): N {
  const target = new THREE.CubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), rig = new THREE.CubeCamera(0.3, 800, target);
  rig.position.copy(at); rig.update(renderer as N, scene); return new MirrorOnly(target.texture);
}
