import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { ClusteredLighting } from 'three/addons/lighting/ClusteredLighting.js';
import ClusteredLightsNode from 'three/addons/tsl/lighting/ClusteredLightsNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { motionBlur } from 'three/addons/tsl/display/MotionBlur.js';
import { sharpen } from 'three/addons/tsl/display/SharpenNode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import type { N } from './bake';
import { SIZE } from './bounce';
import { LAYER, type Look, type Quality } from './types';
import { upscale } from './upscale';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, acesFilmicToneMapping, convertToTexture, dot, float, hash, interleavedGradientNoise, luminance, mix, mrt, normalView, output, packNormalToRGB, pass, positionView, sample, screenCoordinate, screenUV, smoothstep, uniform, unpackRGBToNormal, vec2, vec3, vec4, velocity } = TSL as any;


/**
 * A shop window or a lantern is no point: close to it the light grows no further. Without this, whoever stands by a window
 * burns out. `SIZE` is the square of a lamp's size in metres; `irradiance` in bounce.ts does the same.
 */
type Any = new (...args: N[]) => N;
class WideLampsNode extends (ClusteredLightsNode as unknown as Any) {
  constructor(...a: N[]) {
    super(...a);
    // Five pictures a frame each sort all lamps by depth. Depth and number packed into one figure sort without a callback, many times faster.
    const order: N = this._lightSortOrder, keys = new Float64Array(this.maxLights); order.sort = () => { const n = order.length, z = this._lightViewZ; for (let i = 0; i < n; i++) keys[i] = Math.round((z[i] + 1e5) * 1e3) * 4096 + i; const k = keys.subarray(0, n).sort(); for (let i = 0; i < n; i++) order[i] = k[i] % 4096; return order; };
  }
  _getLightData(index: N) { const l = super._getLightData(index), to = l.viewPosition.sub(positionView), d = dot(to, to); return { ...l, color: l.color.mul(d.div(d.add(SIZE))) }; }
}
class WideLamps extends (ClusteredLighting as unknown as Any) {
  createNode(lights: THREE.Light[] = []) { return new WideLampsNode(this.maxLights, this.tileSize, this.zSlices, this.maxLightsPerCluster).setLights(lights); }
}

/** `inner` is how many million pixels are really drawn (the rest is rebuilt over time), `outer` how many the finished picture has at most. */
export const QUALITY: Record<Quality, { inner: number; outer: number; mirror: number; blur: number; ao: boolean; shadows: number; shadowSize: number; probe: number; probeFaces: number }> = {
  low: { inner: 0.75, outer: 2.1, mirror: 0.35, blur: 0, ao: false, shadows: 1, shadowSize: 512, probe: 128, probeFaces: 1 },
  medium: { inner: 1.2, outer: 3.7, mirror: 0.45, blur: 6, ao: true, shadows: 2, shadowSize: 1024, probe: 192, probeFaces: 2 },
  high: { inner: 2, outer: 5, mirror: 0.5, blur: 8, ao: true, shadows: 3, shadowSize: 1024, probe: 256, probeFaces: 3 },
  ultra: { inner: 3.8, outer: 6, mirror: 0.6, blur: 12, ao: true, shadows: 3, shadowSize: 2048, probe: 384, probeFaces: 6 },
};

export const NIGHT: Look = {
  exposure: 1.15, bloom: { strength: 0.32, radius: 0.72, threshold: 1.1 }, saturation: 1.16, contrast: 1.07, shadows: '#020409', lights: '#060301',
  vignette: 0.34, grain: 0.022, motionBlur: 0.1, fringe: 0.0012, focus: { at: 12, range: 40, size: 0 },
};

export class Engine {
  readonly renderer: THREE.WebGPURenderer;
  readonly timer: THREE.GPUTimer;
  quality: Quality = 'high';
  /** Lowered by itself when frames come late, 0.6..1 of the pixels really drawn. */
  ease = 1;
  size = { w: 1, h: 1 };

  private constructor(readonly host: HTMLElement, requiredLimits: Record<string, number>) {
    this.renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: 'high-performance', requiredLimits } as never);
    this.renderer.toneMapping = THREE.NoToneMapping; this.renderer.lighting = new WideLamps(1024, 32, 24, 48) as N;
    this.renderer.shadowMap.enabled = true;
    host.append(this.renderer.domElement); this.timer = new THREE.GPUTimer(this.renderer);
  }

  static async create(host: HTMLElement, quality: Quality = 'high') {
    // The wet road reads more textures at once than the 16 that every device promises; ask for what this one can do.
    type Gpu = { requestAdapter(o: object): Promise<{ limits: Record<string, number> } | null> }; const adapter = await (navigator as unknown as { gpu: Gpu }).gpu.requestAdapter({ powerPreference: 'high-performance' }), limits: Record<string, number> = {};
    if (adapter) limits.maxSampledTexturesPerShaderStage = Math.min(32, adapter.limits.maxSampledTexturesPerShaderStage);
    const e = new Engine(host, limits); e.quality = quality; await e.renderer.init(); e.fit(); return e; }

  /** Compares the size of the window every frame: browsers report changes late or not at all. */
  fit(): boolean {
    const w = this.host.clientWidth || innerWidth, h = this.host.clientHeight || innerHeight, q = QUALITY[this.quality], dpr = Math.min(devicePixelRatio || 1, Math.sqrt((q.outer * 1e6) / (w * h)));
    if (w === this.size.w && h === this.size.h && Math.abs(dpr - this.renderer.getPixelRatio()) < 0.01) return false;
    this.size = { w, h }; this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h); return true;
  }
  /** Share of the finished picture's width and height that is really drawn. */
  get scale() { const q = QUALITY[this.quality], r = this.renderer.getPixelRatio(), s = Math.sqrt((q.inner * this.ease * 1e6) / (this.size.w * this.size.h * r * r)); return s > 0.96 ? 1 : Math.max(0.4, Math.round(s * 50) / 50); }
  /** The same for the wet street's own picture. On a big screen it stops growing, but not before one can read a shop sign in a puddle. */
  get mirrorScale() { const r = this.renderer.getPixelRatio(); return QUALITY[this.quality].mirror * (0.6 + 0.4 * this.ease) * Math.min(1, Math.sqrt(4e6 / (this.size.w * this.size.h * r * r))); }
  /** How many of the six sides of the live reflections are renewed in one frame. */
  get probeFaces() { const n = QUALITY[this.quality].probeFaces; return this.ease < 0.7 ? Math.min(n, 2) : n; }
}

/** One camera on one scene, and everything between the lens and the screen. */
export class View {
  private pipe: THREE.RenderPipeline | null = null;
  private pass: N; private dark: N = null; private built = '';
  /** The drawn picture on its way to the smoothing over time. That counts its points to find their depth and motion, so it has to have exactly the size of the scene pass. */
  private drawn: N;
  /** Every step of the picture that owns memory on the graphics card. Three frees none of it by itself, and photo and film build the steps anew. */
  private steps: { dispose(): void }[] = [];
  /** What the scene pass writes. Made once: three remembers every object under it, and a new one each time would pile those up. */
  private readonly layers: N;
  readonly u = {
    exposure: uniform(1), bloomK: uniform(0), bloomR: uniform(0), bloomT: uniform(1), sat: uniform(1), con: uniform(1), low: uniform(new THREE.Color()), high: uniform(new THREE.Color()),
    vig: uniform(0), grain: uniform(0), blur: uniform(0), fringe: uniform(0), focusAt: uniform(10), focusRange: uniform(40), focusSize: uniform(0), seed: uniform(0), fade: uniform(1),
  };

  constructor(readonly engine: Engine, readonly scene: THREE.Scene, readonly camera: THREE.PerspectiveCamera, public look: Look = structuredClone(NIGHT)) {
    camera.layers.enable(LAYER.FINE); const over = new (THREE as N).BlendMode(THREE.NormalBlending);
    this.layers = mrt({ output, normal: vec4(packNormalToRGB(normalView), 1), velocity: vec4(velocity, 0, 1) }).setBlendMode('normal', over).setBlendMode('velocity', over);
  }

  private build() {
    this.dispose();
    const { scene, camera, u } = this, q = QUALITY[this.engine.quality], scale = this.engine.scale, pipe = new THREE.RenderPipeline(this.engine.renderer);
    const own = <T>(step: T) => { this.steps.push(step as N); return step; }, flat = (n: N) => own(convertToTexture(n)) as N;
    const p: N = (this.pass = own(pass(scene, camera))); // Glass and steam add colour only: the shading and the motion blur go by what stands behind them (see `World.clear`).
    p.setMRT(this.layers);
    p.getTexture('normal').type = THREE.UnsignedByteType;
    this.dark = null; const color: N = p.getTextureNode('output'), depth: N = p.getTextureNode('depth'), move: N = p.getTextureNode('velocity');
    let out: N = color;
    if (q.ao) {
      const normals = sample((at: N) => unpackRGBToNormal(p.getTextureNode('normal').sample(at)) as N), dark: N = own(ao(depth, normals as N, camera)); this.dark = dark; dark.radius.value = 0.6; dark.thickness.value = 0.4; dark.scale.value = 1.15;
      // Another pattern every frame, which the smoothing over time below turns into even shade; always the same one leaves specks on light paint.
      dark.useTemporalFiltering = true;
      // Lamps and lit windows are not dimmed by corners.
      out = vec4(color.rgb.mul(mix(dark.getTextureNode().r, float(1), smoothstep(0.7, 2.2, luminance(color.rgb)))), 1);
    }
    // Single glowing pixels would crawl: soften them before they are gathered over time.
    out = vec4(out.rgb.min(vec3(60)), 1);
    this.drawn = flat(out); this.fit();
    out = own(scale < 1 ? upscale(this.drawn, depth, move, camera) : traa(this.drawn, depth, move, camera));
    if (q.blur > 0) out = motionBlur(flat(out), move.xy.mul(vec2(0.5, -0.5)).mul(u.blur).clamp(u.blur.mul(-0.14), u.blur.mul(0.14)), q.blur as N);
    if (this.look.focus.size > 0) out = own(dof(flat(out), p.getViewZNode(), u.focusAt, u.focusRange, u.focusSize));
    out = flat(out);
    const glow: N = own(bloom(out, 1, 0.7, 1)); glow.strength = u.bloomK; glow.radius = u.bloomR; glow.threshold = u.bloomT;
    const lens: N = out;
    const graded = Fn(() => {
      const off = screenUV.sub(0.5).toVar(), r2 = off.dot(off).toVar(), shift = off.mul(r2).mul(u.fringe).mul(8);
      const c = vec3(lens.sample(screenUV.add(shift)).r, lens.sample(screenUV).g, lens.sample(screenUV.sub(shift)).b).add(glow.rgb).toVar();
      c.mulAssign(u.exposure.mul(r2.mul(u.vig).mul(2).oneMinus()).mul(u.fade));
      const film = vec3((acesFilmicToneMapping as N)(c, float(1.05))).toVar(), l = luminance(film).toVar();
      film.assign(mix(vec3(l), film, u.sat)); film.addAssign(u.low.mul(l.oneMinus().pow(4))); film.addAssign(u.high.mul(smoothstep(0.3, 1, l)));
      film.assign(film.max(0).pow(vec3(1 / 2.2))); film.assign(film.sub(0.42).mul(u.con).add(0.42).clamp(0, 1));
      return vec4(film, 1);
    })();
    const crisp: N = own(sharpen(flat(graded), scale < 1 ? 0.2 : 0.7));
    const grain = hash(screenCoordinate.x.add(screenCoordinate.y.mul(1973)).add(u.seed)).sub(0.5).mul(u.grain).mul(luminance(crisp.rgb).oneMinus().mul(0.8).add(0.2)).add(interleavedGradientNoise(screenCoordinate.xy).sub(0.5).div(255));
    // Already in the screen's own curve, so nothing may be converted again.
    pipe.outputColorTransform = false; pipe.outputNode = vec4(crisp.rgb.add(grain), 1);
    this.pipe = pipe; this.built = this.key();
  }
  /** How much is really drawn changes while driving. */
  private fit() { const { scale } = this.engine; for (const step of [this.pass, this.drawn]) if (step.getResolutionScale() !== scale) step.setResolutionScale(scale); }
  private key() { return [this.engine.quality, this.engine.scale < 1, this.look.focus.size > 0].join(); }

  render(dt: number) {
    const l = this.look, u = this.u; this.engine.fit();
    const a = this.engine.size.w / this.engine.size.h; if (Math.abs(this.camera.aspect - a) > 1e-4) { this.camera.aspect = a; this.camera.updateProjectionMatrix(); }
    if (!this.pipe || this.built !== this.key()) this.build();
    this.fit();
    // Shade in corners is soft: half of what is really drawn is enough, not half of the finished picture.
    if (this.dark) this.dark.resolutionScale = 0.5 * Math.max(0.5, this.engine.scale);
    u.exposure.value = l.exposure; u.bloomK.value = l.bloom.strength; u.bloomR.value = l.bloom.radius; u.bloomT.value = l.bloom.threshold; u.sat.value = l.saturation; u.con.value = l.contrast; u.low.value.set(l.shadows); u.high.value.set(l.lights);
    u.vig.value = l.vignette; u.grain.value = l.grain; u.blur.value = l.motionBlur * 0.5 * Math.min(1.5, 1 / 60 / Math.max(dt, 1 / 240)); u.fringe.value = l.fringe; u.focusAt.value = l.focus.at; u.focusRange.value = l.focus.range; u.focusSize.value = l.focus.size; u.seed.value = (u.seed.value + 7.13) % 1000;
    this.pipe!.render();
  }
  dispose() { this.pipe?.dispose(); this.pipe = null; for (const s of this.steps.splice(0)) s.dispose(); }
}
