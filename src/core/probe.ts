import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from './bake';
import { LAYER } from './types';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, float, reflectVector, uniform, vec3, positionWorld } = TSL as any;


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

  constructor(private renderer: THREE.WebGPURenderer, private scene: THREE.Scene, size = 256, private facesPerFrame = 6) {
    this.target = new THREE.CubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.rig = new THREE.CubeCamera(0.3, 500, this.target); this.rig.layers.set(LAYER.PROBE); for (const c of this.rig.children) c.layers.set(LAYER.PROBE);
    this.rig.coordinateSystem = renderer.coordinateSystem; this.rig.updateCoordinateSystem();
  }

  /** Never drawn into it (the car itself). */
  hide(o: THREE.Object3D) { this.hidden.push(o); }

  update(at: THREE.Vector3, all = false) {
    const r = this.renderer, was = r.getRenderTarget(), tone = r.toneMapping, seen = this.hidden.map((o) => o.visible);
    if (this.face === 0 || all) { this.rig.position.copy(at); this.rig.updateMatrixWorld(true); this.origin.value.copy(at); }
    for (const o of this.hidden) o.visible = false;
    r.toneMapping = THREE.NoToneMapping;
    for (let i = 0; i < (all ? 6 : this.facesPerFrame); i++) {
      this.target.texture.generateMipmaps = this.face === 5;
      r.setRenderTarget(this.target, this.face); r.render(this.scene, this.rig.children[this.face] as THREE.Camera);
      this.face = (this.face + 1) % 6; if (this.face === 0) (this.target.texture as N).needsPMREMUpdate = true;
    }
    r.setRenderTarget(was); r.toneMapping = tone; this.hidden.forEach((o, i) => (o.visible = seen[i]));
  }

  /** For `material.envNode` of car paint, chrome and glass. */
  env(): N { return new CanyonNode(this.target.texture, this); }

  /** Where a ray from this point of the surface leaves the canyon, seen from the middle of the picture. */
  bend(dir: N): N {
    return Fn(() => {
      const d = vec3(dir).toVar(), p = positionWorld.sub(this.origin).toVar(), h = this.half;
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
class CanyonNode extends Base {
  constructor(value: THREE.Texture, private probe: Probe) { super(value); }
  setup(builder: N) {
    this.updateBefore(builder); if (isSoft(builder)) return vec3(0);
    const plain = builder.context.getUV; this.uvNode = this.probe.bend(plain ? plain(this, builder) : reflectVector);
    const out = super.setup(builder); this.uvNode = null; return vec3(out).mul(this.probe.gain);
  }
}

/** One picture of the surroundings, taken once. */
export function stillEnv(renderer: THREE.WebGPURenderer, scene: THREE.Scene, at: THREE.Vector3): N {
  const target = new THREE.CubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), rig = new THREE.CubeCamera(0.3, 800, target);
  rig.position.copy(at); rig.update(renderer as N, scene); return new MirrorOnly(target.texture);
}
