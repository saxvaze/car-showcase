import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from './bake';
import type { Mirror } from './mirror';
import { LAYER } from './types';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { float, texture, uniform, uv, vec2, vec3 } = TSL as any;

/** The picture in the glass. Much finer than it ever is on the screen: its smaller copies then give smooth edges. */
const WIDE = 768, HIGH = 212;
/** The glass is bent outwards a little and shows this many times as much as a flat one. */
const BENT = 1.3;
/** How wide the wet street's own picture is for the one in the glass. */
const WET = 320;

/**
 * The inside mirror of the car. While somebody looks out of the cabin, the scene is drawn once more as the eye sees it
 * through the glass: from the eye's own mirror image, with the glass as the window. So what is in it moves as it does
 * in a real one when the head moves. In all other views nothing is drawn, and the glass only shines like chrome.
 */
export class Rear {
  readonly target = new THREE.RenderTarget(WIDE, HIGH, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  readonly camera = new THREE.PerspectiveCamera(30, WIDE / HIGH, 0.5, 1500);
  /** What the glass can show, for parts that leave out what nobody sees. */
  readonly seen = new THREE.Frustum();
  private live = uniform(0); private glass: THREE.Mesh | null = null; private tick = 0; private half = new THREE.Vector2();
  private x = new THREE.Vector3(); private y = new THREE.Vector3(); private n = new THREE.Vector3(); private p = new THREE.Vector3(); private eye = new THREE.Vector3(); private m = new THREE.Matrix4(); private size = new THREE.Vector2();

  constructor(private renderer: THREE.WebGPURenderer) { this.target.texture.name = 'rear mirror'; this.camera.coordinateSystem = renderer.coordinateSystem; this.camera.layers.set(LAYER.ALL); this.camera.layers.enable(LAYER.REAR); }

  /** The silvered face of a mirror. `env`: what it reflects while nobody looks into it. Its mesh belongs on LAYER.FINE, or it would be drawn into its own picture. */
  face(env: N): THREE.Material {
    const m = new THREE.MeshStandardNodeMaterial({ metalness: 1, roughness: 0.05 }) as N, at = uv(), { live } = this;
    m.colorNode = vec3(0.8).mul(float(1).sub(live)); m.envNode = env;
    // A mirror swaps the sides; the picture itself begins at the top. Silver behind glass takes a fifth of the light, most of it red.
    m.emissiveNode = texture(this.target.texture, vec2(at.x.oneMinus(), at.y.oneMinus())).rgb.min(vec3(24)).mul(vec3(0.78, 0.82, 0.83)).mul(live); return m;
  }

  get on() { return this.glass !== null; }
  /** Looks into this glass from now on; null for none. */
  watch(glass: THREE.Mesh | null) { this.glass = glass; this.live.value = glass ? 1 : 0; this.tick = 0; if (glass) { const g = glass.geometry; if (!g.boundingBox) g.computeBoundingBox(); this.half.set(g.boundingBox!.max.x, g.boundingBox!.max.y); } }

  /** Puts the camera where the eye's mirror image is. Before the parts of the world are updated. */
  aim(from: THREE.PerspectiveCamera) {
    const { glass, camera: c, x, y, n, p, eye, half } = this; if (!glass) return;
    glass.updateWorldMatrix(true, false); glass.matrixWorld.extractBasis(x, y, n); p.setFromMatrixPosition(glass.matrixWorld); eye.copy(from.position).sub(p);
    const d = Math.max(0.05, eye.dot(n)), side = eye.dot(x), up = -eye.dot(y), w = half.x * BENT, h = half.y * BENT;
    c.position.copy(p).add(eye).addScaledVector(n, -2 * eye.dot(n)); c.quaternion.setFromRotationMatrix(this.m.makeBasis(x.negate(), y, n.negate()));
    // Nothing in front of the glass is in the way: the picture begins at it.
    c.near = d; c.far = from.far; c.projectionMatrix.makePerspective(side - w, side + w, up + h, up - h, d, c.far, c.coordinateSystem); this.settle();
  }
  private settle() { const { camera: c } = this; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.updateMatrixWorld(); this.seen.setFromProjectionMatrix(this.m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem); }

  /** Every other frame: thirty pictures a second are enough for a glass as big as a hand. */
  render(scene: THREE.Scene, mirror: Mirror) { if (this.glass && this.tick++ % 2 === 0) this.draw(scene, mirror); }
  /** Draws once what lies behind the camera, so that every shader is there before somebody looks. */
  warm(scene: THREE.Scene, mirror: Mirror, from: THREE.PerspectiveCamera) { const c = this.camera; c.position.copy(from.position); c.quaternion.copy(from.quaternion); c.rotateY(Math.PI); c.near = 0.5; c.far = from.far; c.updateProjectionMatrix(); this.settle(); this.draw(scene, mirror); }
  private draw(scene: THREE.Scene, mirror: Mirror) {
    const r = this.renderer, was = r.getRenderTarget(), tone = r.toneMapping, scale = mirror.scale; r.getDrawingBufferSize(this.size);
    mirror.see(this.camera, true); mirror.scale = Math.min(scale, WET / this.size.x); r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(this.target); r.render(scene, this.camera);
    r.setRenderTarget(was); r.toneMapping = tone; mirror.scale = scale;
  }
}
