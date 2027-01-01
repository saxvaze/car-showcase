import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { ramp, type N } from './bake';
import { cloudNoise } from './sky';
import { LAYER } from './types';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Break, Fn, If, Loop, cameraPosition, cos, exp, float, fog, int, interleavedGradientNoise, mix, positionLocal, positionWorld, screenCoordinate, sin, texture, texture3D, uniform, uv, vec2, vec3, vec4 } = TSL as any;

export interface DayLook {
  /** Towards the sun. The disc, the light, the shadows and the clouds all go by this one. */ sun: THREE.Vector3; sunColor: THREE.ColorRepresentation;
  zenith: THREE.ColorRepresentation; horizon: THREE.ColorRepresentation; /** Share of the sky with clouds, 0..1. */ cover: number;
  /** Colour of the far air, and the part of it that vanishes in it each metre. */ air: THREE.ColorRepresentation; haze: number;
}

/**
 * A blue sky with heaps of white cloud and the air in front of far mountains. The clouds are marched once while
 * loading, into a large picture of the upper half of the sky, and afterwards only drift: a still sky costs nothing.
 */
export class DaySky {
  readonly mesh: THREE.Mesh;
  private rt: THREE.RenderTarget; private quad: THREE.QuadMesh; private drift = uniform(0);
  /** Colour of the sky in a direction, without clouds. Water and haze use it too. */
  readonly clear: (d: N) => N;
  /** The same with clouds: what smooth water sees. */
  readonly full: (d: N) => N;
  static readonly STRIPS = 32;

  constructor(private renderer: THREE.WebGPURenderer, scene: THREE.Scene, readonly look: DayLook, width = 4096) {
    const c = (x: THREE.ColorRepresentation) => uniform(new THREE.Color(x)), sun = uniform(look.sun.clone().normalize()), sunC = c(look.sunColor), zenith = c(look.zenith), horizon = c(look.horizon), air = c(look.air), noise = cloudNoise(64);
    this.rt = new THREE.RenderTarget(width, width / 4, { depthBuffer: false, type: THREE.HalfFloatType }); this.rt.texture.wrapS = THREE.RepeatWrapping;
    this.clear = (d: N) => Fn(() => {
      const up = d.y.max(0).toVar(), md = d.dot(sun).max(0).toVar();
      // Deep blue overhead, pale at the horizon, whiter towards the sun.
      return mix(horizon, zenith, up.mul(1.55).add(0.02).clamp(0, 1).pow(0.58)).add(sunC.mul(md.pow(6).mul(0.05).add(md.pow(48).mul(0.14)).add(md.pow(420).mul(0.5))));
    })();

    const LOW = 1500, HIGH = 3900;
    const density = Fn(([p, fine]: N) => {
      const h = p.y.sub(LOW).div(HIGH - LOW).toVar(), flat = vec3(p.x, 0, p.z);
      const where = texture3D(noise, flat.mul(1 / 21000).add(0.37), 0 as N).r.mul(0.62).add(texture3D(noise, flat.mul(1 / 7600).add(0.11), 0 as N).r.mul(0.38)).toVar();
      // Heaps: a level underside, and the thicker the cloud the higher it towers.
      const heap = ramp(float(0.66).sub(look.cover * 0.36), float(0.86).sub(look.cover * 0.3), where).sub(0.07).max(0).toVar(), shape = ramp(0, 0.04, h).mul(ramp(heap.mul(0.95).add(0.06), heap.mul(0.3), h)).toVar();
      const big = texture3D(noise, p.mul(1 / 2700), 0 as N).r, mid = texture3D(noise, p.mul(1 / 880).add(0.3), 0 as N).r, small = texture3D(noise, p.mul(1 / 520), 0 as N).g;
      // The last factor keeps peaks of the noise from hanging in the clear sky as crumbs.
      return shape.mul(heap.mul(0.62).add(0.4)).sub(float(0.72).sub(big.mul(0.55).add(mid.mul(0.45))).mul(1.15)).sub(small.oneMinus().mul(0.13).mul(fine)).mul(4.2).clamp(0, 1).mul(ramp(0, 0.12, shape));
    });
    const march = Fn(() => {
      const at = uv(), a = at.x.mul(Math.PI * 2), up = at.y.pow(1.9).mul(0.995).add(0.004), flat = up.mul(up).oneMinus().sqrt(), d = vec3(sin(a).mul(flat), up, cos(a).mul(flat)).toVar();
      const from = float(LOW).div(d.y).toVar(), to = float(HIGH).div(d.y).min(from.add(9000)), steps = 90, step = to.sub(from).div(steps).toVar(), t = from.add(step.mul(interleavedGradientNoise(screenCoordinate.xy))).toVar();
      const light = vec3(0).toVar(), through = float(1).toVar(), md = d.dot(sun).toVar(), phase = float(0.72).add(md.max(0).pow(5).mul(0.55)).add(md.max(0).pow(40).mul(1.2)).toVar(), seen = float(0).toVar();
      Loop({ start: int(0), end: int(steps), type: 'int', condition: '<' } as N, () => {
        const p = d.mul(t).toVar(), k = density(p, float(1)).toVar();
        If(k.greaterThan(0.004), () => {
          // How much cloud the sunlight has come through, in six growing strides.
          const deep = float(0).toVar(); for (const [s, w] of [[35, 40], [90, 60], [170, 90], [300, 140], [520, 240], [900, 380]]) deep.addAssign(density(p.add(sun.mul(s)), float(s < 200 ? 1 : 0)).mul(w));
          const h = p.y.sub(LOW).div(HIGH - LOW).clamp(0, 1), lit = exp(deep.mul(-0.0105)).mul(0.78).add(exp(deep.mul(-0.0022)).mul(0.3)), edge = exp(k.mul(-3.2)).oneMinus().mul(0.45).add(0.55);
          const shine = sunC.mul(lit).mul(edge).mul(phase).mul(1.16).add(mix(vec3(0.3, 0.36, 0.46), vec3(0.46, 0.58, 0.8), h).mul(0.62)), a2 = exp(k.mul(step).mul(-0.019)).oneMinus().toVar();
          seen.addAssign(a2.mul(through).mul(t)); light.addAssign(shine.mul(a2).mul(through)); through.mulAssign(a2.oneMinus());
        });
        If(through.lessThan(0.015), () => { Break(); });
        t.addAssign(step);
      });
      // Clouds far away are seen through a lot of air.
      const cover = through.oneMinus().toVar(), far = seen.div(cover.max(1e-3)), veil = exp(far.div(-42000)).oneMinus(), fade = ramp(0.012, 0.075, d.y);
      return vec4(mix(light, this.clear(d).mul(cover), veil).mul(fade), mix(float(1), through, fade));
    });
    const m = new THREE.NodeMaterial(); m.fragmentNode = march(); m.depthTest = m.depthWrite = false; this.quad = new THREE.QuadMesh(m);

    this.full = (d: N) => Fn(() => { const at = vec2(d.x.atan(d.z).div(Math.PI * 2).add(this.drift).fract(), d.y.sub(0.004).div(0.995).max(0).pow(1 / 1.9).clamp(0.002, 0.998)), cloud = texture(this.rt.texture, at).level(0).toVar(); return this.clear(d).mul(cloud.a).add(cloud.rgb); })();
    const dome = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    dome.colorNode = Fn(() => { const d = positionLocal.normalize().toVar(), md = d.dot(sun); return this.full(d).add(sunC.mul(ramp(0.99994, 0.99997, md)).mul(30)); })();
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(5000, 64, 40), dome); this.mesh.frustumCulled = false; this.mesh.renderOrder = -10; this.mesh.layers.enable(LAYER.PROBE); this.mesh.name = 'sky'; scene.add(this.mesh); scene.background = new THREE.Color(look.horizon);

    // Far things turn blue: the air in front of them scatters the sky's light, more towards the sun, and less high up.
    const ray = positionWorld.sub(cameraPosition).toVar(), dist = ray.length().toVar(), dir = ray.div(dist.max(0.001)), high = exp(positionWorld.y.add(cameraPosition.y).max(0).mul(-0.5 / 900)), amount = exp(dist.mul(high).mul(-look.haze)).oneMinus();
    scene.fogNode = fog(air.add(sunC.mul(dir.dot(sun).max(0).pow(8).mul(0.16))), amount.clamp(0, 0.93));
  }

  /** Draws the clouds, in strips so that no single piece of work is too long for the graphics card. */
  async paint() {
    const r = this.renderer, w = this.rt.width / DaySky.STRIPS, { scissorTest } = this.rt; for (let i = 0; i < DaySky.STRIPS; i++) {
      const was = r.getRenderTarget(), clear = r.autoClear; this.rt.scissorTest = true; this.rt.scissor.set(i * w, 0, w, this.rt.height); r.autoClear = false; r.setRenderTarget(this.rt); this.quad.render(r); r.setRenderTarget(was); r.autoClear = clear; if (i % 4 === 3) await new Promise((go) => setTimeout(go));
    } this.rt.scissorTest = scissorTest;
  }
  update(t: number, eye: THREE.Vector3) { this.drift.value = (t * 0.000045) % 1; this.mesh.position.copy(eye); }
}
