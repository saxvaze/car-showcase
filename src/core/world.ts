import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { bakeBounce, litTiles, type Volume } from './bounce';
import { Engine, QUALITY, View } from './engine';
import { Lamps } from './lamps';
import { Mirror } from './mirror';
import { Probe, stillEnv } from './probe';
import { Rear } from './rear';
import { Sky, type SkyLook } from './sky';
import { LAYER, type Bounce, type Frame, type Kit, type LampSpec, type Look, type Part } from './types';

/** What the world needs of a sky: something to draw, and a word once a frame. */
export interface Heaven { mesh: THREE.Object3D; update(t: number, eye: THREE.Vector3): void }

/** A place with its light: scene, lamps, sky, wet mirror, live reflections and bounced light, all kept in step. */
export class World {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.15, 1500);
  readonly view: View;
  readonly lamps: Lamps;
  readonly mirror: Mirror;
  readonly probe: Probe;
  /** The car's inside mirror. Costs nothing until `rear.watch` is given a glass. */
  readonly rear: Rear;
  readonly sky: Heaven | null;
  readonly parts: Part[] = [];
  /** Every lamp as it was asked for; the light bake reads them. */
  readonly specs: LampSpec[] = [];
  readonly frame: Frame = { dt: 0, t: 0, eye: new THREE.Vector3(), focus: new THREE.Vector3(), car: null, vehicles: [], walkers: [], rear: null };
  /** Where the live reflections are taken from, above `focus`. */
  probeHeight = 0.9;

  /** `sky`: a look for the night sky, null for none, or a function that makes another one. `heroes`: how many lamps may have a shadow. */
  constructor(readonly engine: Engine, o: { look?: Look; sky?: SkyLook | null | ((renderer: THREE.WebGPURenderer, scene: THREE.Scene) => Heaven); heroes?: number } = {}) {
    this.scene.matrixWorldAutoUpdate = false; // `settle` does it, once a frame: a frame is up to nine pictures
    const q = QUALITY[engine.quality], add = Lamps.prototype.add;
    this.view = new View(engine, this.scene, this.camera, o.look); this.lamps = new Lamps(o.heroes ?? q.shadows, q.shadowSize); this.scene.add(this.lamps.group);
    this.lamps.add = (s: LampSpec) => { this.specs.push(s); return add.call(this.lamps, s); };
    this.mirror = new Mirror(this.scene, 0, q.mirror); this.probe = new Probe(engine.renderer, this.scene, q.probe, q.probeFaces); this.rear = new Rear(engine.renderer);
    this.sky = o.sky === null ? null : typeof o.sky === 'function' ? o.sky(engine.renderer, this.scene) : new Sky(engine.renderer, this.scene, o.sky);
  }

  /** Works out where everything is. Whoever draws the scene without `render` has to call it first. */
  settle() { this.scene.updateMatrixWorld(); }

  get kit(): Kit { return { renderer: this.engine.renderer, quality: this.engine.quality, lamps: this.lamps, mirror: this.mirror, probe: this.probe, rear: this.rear }; }

  /** See-through materials write nothing into the pictures of normals and motion, and what casts a shadow is shown to the lamps. Call it after putting something new into the scene. */
  clear() {
    const { mrt, vec4 } = TSL as any; this.scene.traverse((o) => { if (o.castShadow && !(o as THREE.Light).isLight) o.layers.enable(LAYER.CAST); for (const m of [(o as THREE.Mesh).material ?? []].flat() as THREE.NodeMaterial[]) if (m.transparent && !m.mrtNode) { m.mrtNode = mrt({ normal: vec4(0), velocity: vec4(0) }); m.needsUpdate = true; } });
  }

  /** Takes a picture of the finished place, once, for all glass and metal that does not have the live one. */
  capture(at: [number, number, number], strength = 1) { this.clear(); this.settle(); this.scene.environmentNode = null; const env = stillEnv(this.engine.renderer, this.scene, new THREE.Vector3(...at)); this.scene.environmentNode = env; this.scene.environmentIntensity = strength; }

  add(part: Part) { this.parts.push(part); this.scene.add(part.object); return part; }

  /** Bakes the bounced light. `tiles` are pieces of ground and wall the lamps shine on. */
  bake(volumes: Volume[], extra: Bounce[], tiles: Parameters<typeof litTiles>[1], progress?: (share: number) => void) {
    this.settle(); return bakeBounce(this.engine.renderer, this.scene, [...extra, ...this.parts.flatMap((p) => p.bounce ?? []), ...litTiles(this.specs, tiles)], volumes, progress);
  }

  /** Moves everything on. The camera must already be where it should be. */
  update(dt: number, still = false) {
    const f = this.frame; f.dt = still ? 0 : Math.min(dt, 0.05); f.t += f.dt; f.eye.copy(this.camera.position);
    this.rear.aim(this.camera); f.rear = this.rear.on ? this.rear.seen : null;
    for (const p of this.parts) p.update?.(f);
    this.lamps.update(f); this.sky?.update(f.t, f.eye); this.mirror.scale = this.engine.mirrorScale; this.probe.facesPerFrame = this.engine.probeFaces; this.mirror.tick(); this.mirror.see(this.camera);
  }

  private at = new THREE.Vector3();
  render(dt: number, probe = true) {
    this.settle();
    if (probe) this.probe.update(this.at.copy(this.frame.focus).setY(this.frame.focus.y + this.probeHeight));
    this.rear.render(this.scene, this.mirror);
    this.view.render(dt);
  }

  /** Builds every shader before anything is shown, so nothing stops later. */
  async prepare() {
    this.clear(); const { renderer } = this.engine; this.camera.layers.enable(LAYER.FINE);
    const seen: THREE.Object3D[] = []; this.scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; seen.push(o); } });
    this.update(0); this.settle(); this.probe.update(this.frame.focus, true); await renderer.compileAsync(this.scene, this.camera); this.rear.warm(this.scene, this.mirror, this.camera); this.render(1 / 60); this.render(1 / 60);
    for (const o of seen) o.frustumCulled = true;
    this.render(1 / 60);
  }
}
