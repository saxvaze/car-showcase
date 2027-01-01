import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { hash1, type N } from './bake';
import { rng } from './math';
import { LAYER } from './types';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, Loop, If, Break, cameraPosition, exp, float, int, interleavedGradientNoise, mix, positionLocal, positionWorld, screenCoordinate, smoothstep, texture, texture3D, uniform, uv, vec2, vec3, vec4, fog, sin, cos } = TSL as any;


/** A block of noise that repeats: red is soft billows, green is fine crumbs. Made once on the processor. */
export function cloudNoise(size = 48): THREE.Data3DTexture {
  const data = new Uint8Array(size ** 3 * 2), r = rng(4242), fade = (t: number) => t * t * (3 - 2 * t);
  const lattice = (n: number) => { const v = Float32Array.from({ length: n ** 3 }, () => r()); const at = (x: number, y: number, z: number) => v[(x % n) + n * ((y % n) + n * (z % n))]; return (x: number, y: number, z: number) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), a = fade(x - X), b = fade(y - Y), c = fade(z - Z), m = (p: number, q: number, t: number) => p + (q - p) * t; return m(m(m(at(X, Y, Z), at(X + 1, Y, Z), a), m(at(X, Y + 1, Z), at(X + 1, Y + 1, Z), a), b), m(m(at(X, Y, Z + 1), at(X + 1, Y, Z + 1), a), m(at(X, Y + 1, Z + 1), at(X + 1, Y + 1, Z + 1), a), b), c); }; };
  const cells = (n: number) => { const p = Array.from({ length: n ** 3 }, () => [r(), r(), r()]); return (x: number, y: number, z: number) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let best = 9; for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = p[((X + i + n) % n) + n * (((Y + j + n) % n) + n * ((Z + k + n) % n))]; best = Math.min(best, (X + i + q[0] - x) ** 2 + (Y + j + q[1] - y) ** 2 + (Z + k + q[2] - z) ** 2); } return 1 - Math.min(1, Math.sqrt(best)); }; };
  const a = lattice(4), b = lattice(8), c = lattice(16), w = cells(4), w2 = cells(8);
  for (let z = 0, i = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++, i += 2) { const u = x / size, v = y / size, t = z / size; data[i] = 255 * (0.42 * a(u * 4, v * 4, t * 4) + 0.2 * b(u * 8, v * 8, t * 8) + 0.38 * w(u * 4, v * 4, t * 4)); data[i + 1] = 255 * (0.5 * c(u * 16, v * 16, t * 16) + 0.5 * w2(u * 8, v * 8, t * 8)); }
  const tex = new THREE.Data3DTexture(data, size, size, size); tex.format = THREE.RGFormat; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping; tex.unpackAlignment = 1; tex.needsUpdate = true;
  return tex;
}

export interface SkyLook { zenith: THREE.ColorRepresentation; horizon: THREE.ColorRepresentation; /** The light of the city on the underside of the clouds. */ glow: THREE.ColorRepresentation; moon: THREE.ColorRepresentation; moonAt: [number, number, number]; cover: number; haze: number; /** Colour of the haze between the walls, and up at the roofs. */ hazeLow: THREE.ColorRepresentation; hazeHigh: THREE.ColorRepresentation }
export const CITY_NIGHT: SkyLook = { zenith: '#03060f', horizon: '#171a29', glow: '#b8794a', moon: '#c9d8ff', moonAt: [0.35, 0.42, -0.72], cover: 0.5, haze: 0.0021, hazeLow: '#5b4a3c', hazeHigh: '#33405c' };

/**
 * Night sky with real clouds: marched through a block of noise, lit from below by the city and from the side by
 * the moon. That is slow, so it is drawn into a picture of the upper half of the sky, one strip per frame.
 */
export class Sky {
  readonly mesh: THREE.Mesh;
  private rt = new THREE.RenderTarget(1536, 384, { depthBuffer: false, type: THREE.HalfFloatType });
  private quad: THREE.QuadMesh; private strip = 0; private time = uniform(0);
  static STRIPS = 48;

  constructor(private renderer: THREE.WebGPURenderer, scene: THREE.Scene, look: SkyLook = CITY_NIGHT) {
    const noise = cloudNoise(), moonDir = uniform(new THREE.Vector3(...look.moonAt).normalize()), cover = uniform(look.cover);
    const c = (x: THREE.ColorRepresentation) => uniform(new THREE.Color(x));
    const glow = c(look.glow), moon = c(look.moon), zenith = c(look.zenith), horizon = c(look.horizon);
    this.rt.texture.wrapS = THREE.RepeatWrapping;
    const LOW = 420, HIGH = 1000;
    const density = Fn(([p]: N) => {
      const h = p.y.sub(LOW).div(HIGH - LOW), drift = vec3(this.time.mul(7), 0, this.time.mul(3));
      const base = texture3D(noise, p.add(drift).mul(vec3(1 / 2600, 1 / 1500, 1 / 2600)), 0 as N).r;
      const big = texture3D(noise, p.add(drift).mul(vec3(1 / 7400, 0, 1 / 7400)), 0 as N).r;
      const fine = texture3D(noise, p.add(drift.mul(1.6)).mul(1 / 640), 0 as N).g;
      const shape = smoothstep(0, 0.18, h).mul(smoothstep(1, 0.45, h));
      return base.mul(0.62).add(big.mul(0.5)).sub(float(0.86).sub(cover.mul(0.62))).sub(fine.mul(0.16)).mul(shape).mul(5.5).clamp(0, 1);
    });
    const march = Fn(() => {
      const at = uv(), a = at.x.mul(Math.PI * 2), up = at.y.pow(1.6).mul(0.995).add(0.005), flat = up.mul(up).oneMinus().sqrt(), d = vec3(sin(a).mul(flat), up, cos(a).mul(flat)).toVar();
      const from = float(LOW).div(d.y), to = float(HIGH).div(d.y).min(from.add(2600)), steps = 40, step = to.sub(from).div(steps).toVar();
      const t = from.add(step.mul(interleavedGradientNoise(screenCoordinate.xy))).toVar(), light = vec3(0).toVar(), through = float(1).toVar(), md = d.dot(moonDir).toVar();
      const phase = float(0.25).add(md.max(0).pow(9).mul(2.6));
      Loop({ start: int(0), end: int(steps), type: 'int', condition: '<' } as N, () => {
        const p = d.mul(t).toVar(), k = density(p).toVar();
        If(k.greaterThan(0.005), () => {
          const shade = density(p.add(moonDir.mul(110))).add(density(p.add(moonDir.mul(240)))).mul(-1.7).exp(), h = p.y.sub(LOW).div(HIGH - LOW).clamp(0, 1);
          const lit = glow.mul(h.oneMinus().pow(2.2).mul(0.115).add(0.012)).add(moon.mul(shade).mul(phase).mul(0.105));
          const a2 = k.mul(step).mul(-0.0062).exp().oneMinus().toVar();
          light.addAssign(lit.mul(a2).mul(through)); through.mulAssign(a2.oneMinus());
        });
        If(through.lessThan(0.02), () => { Break(); });
        t.addAssign(step);
      });
      // Far clouds melt into the haze over the rooftops.
      const fade = smoothstep(0.02, 0.2, d.y);
      return vec4(light.mul(fade), mix(float(1), through, fade));
    });
    const m = new THREE.NodeMaterial(); m.fragmentNode = march(); m.depthTest = m.depthWrite = false; this.quad = new THREE.QuadMesh(m);

    const dome = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    dome.colorNode = Fn(() => {
      const d = positionLocal.normalize().toVar(), up = d.y.max(0).toVar();
      const base = mix(horizon, zenith, up.pow(0.42)).add(glow.mul(up.mul(-7).exp()).mul(0.16)).toVar();
      const md = d.dot(moonDir).toVar(), disc = smoothstep(0.99965, 0.99978, md), halo = md.max(0).pow(900).mul(0.5).add(md.max(0).pow(60).mul(0.05));
      const cell = d.div(d.y.abs().add(0.4)).xz.mul(170), star = hash1(cell.floor()), spark = smoothstep(0.9965, 1, star).mul(smoothstep(0.5, 0.05, cell.fract().sub(0.5).length())).mul(smoothstep(0.12, 0.5, up));
      const at = vec2(d.x.atan(d.z).div(Math.PI * 2).fract(), up.sub(0.005).div(0.995).max(0).pow(1 / 1.6).clamp(0.002, 0.998)), cloud = texture(this.rt.texture, at).level(0);
      return base.add(vec3(0.75, 0.85, 1).mul(spark).mul(0.5)).add(moon.mul(disc.mul(5).add(halo))).mul(cloud.a).add(cloud.rgb);
    })();
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1200, 48, 32), dome); this.mesh.frustumCulled = false; this.mesh.renderOrder = -10; this.mesh.layers.enable(LAYER.PROBE); this.mesh.name = 'sky';
    scene.add(this.mesh); scene.background = new THREE.Color(look.horizon).lerp(new THREE.Color(look.zenith), 0.6);

    // Haze: thickest at street level, glowing with the colour of the city, thinner towards the roofs.
    const low = c(look.hazeLow), high = c(look.hazeHigh), dens = uniform(look.haze), H = 70;
    const ray = positionWorld.sub(cameraPosition), dist = ray.length(), y0 = cameraPosition.y.max(0), dy = ray.y, slope = dy.div(H);
    const thick = exp(y0.div(-H)).mul(slope.abs().lessThan(0.001).select(float(1), exp(slope.negate()).oneMinus().div(slope)));
    const amount = exp(dist.mul(dens).mul(thick).negate()).oneMinus().clamp(0, 0.96);
    scene.fogNode = fog(mix(low.mul(0.3), high.mul(0.16), smoothstep(0, 110, positionWorld.y)), amount);
    for (let i = 0; i < Sky.STRIPS; i++) this.draw(i);
  }

  private draw(i: number) {
    const r = this.renderer, was = r.getRenderTarget(), clear = r.autoClear, w = this.rt.width / Sky.STRIPS;
    this.rt.scissorTest = true; this.rt.scissor.set(i * w, 0, w, this.rt.height); r.autoClear = false; r.setRenderTarget(this.rt); this.quad.render(r); r.setRenderTarget(was); r.autoClear = clear;
  }

  update(t: number, eye: THREE.Vector3) { this.time.value = t; this.draw(this.strip); this.strip = (this.strip + 1) % Sky.STRIPS; this.mesh.position.copy(eye); }
}
