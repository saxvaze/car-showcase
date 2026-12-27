import * as THREE from 'three/webgpu';
import type { Frame, LampSpec } from './types';
import { clamp, damp } from './math';

type Lit = THREE.PointLight | THREE.SpotLight;
interface Hero { light: THREE.SpotLight; taken: number }
interface Slot { light: THREE.SpotLight; hero: Hero | null; share: number; want: Hero | null }

/**
 * Every lamp in a place. They are plain three.js lights, clustered by the renderer. Only lamps with
 * `hero` can get a shadow: the few nearest to the car hand their light to a lamp that casts one, and
 * fade over, so the shadow under the car turns as it passes each street lamp.
 */
export class Lamps {
  readonly group = new THREE.Group();
  readonly all: Lit[] = [];
  private heroes: Hero[] = [];
  private slots: Slot[] = [];
  private power_ = new Map<Lit, number>();

  constructor(shadows = 3, size = 1024) {
    for (let i = 0; i < shadows; i++) {
      const light = new THREE.SpotLight(0xffffff, 0, 30, 1, 0.6, 2);
      light.castShadow = true; light.shadow.autoUpdate = false; light.shadow.mapSize.set(size, size); light.shadow.camera.near = 0.6; light.shadow.bias = -0.0006; light.shadow.normalBias = 0.025; light.shadow.radius = 2.2;
      light.position.set(0, -50, 0); this.group.add(light, light.target); this.slots.push({ light, hero: null, share: 0, want: null });
    }
  }

  /** Returns the light itself: move it as you like, but change its strength only through `power`. */
  add(s: LampSpec): Lit {
    let light: Lit;
    if (s.cone) { const spot = new THREE.SpotLight(s.color, s.power, s.reach, s.cone.angle, s.cone.soft ?? 0.7, 2); spot.target.position.set(...s.cone.to); this.group.add(spot.target); light = spot; } else light = new THREE.PointLight(s.color, s.power, s.reach, 2);
    light.position.set(...s.at); this.group.add(light); this.all.push(light); this.power_.set(light, s.power);
    if (s.hero && light instanceof THREE.SpotLight) this.heroes.push({ light, taken: 0 });
    return light;
  }

  power(light: Lit, candela: number) { this.power_.set(light, candela); light.intensity = candela; }

  update(f: Frame) {
    if (!this.heroes.length) return;
    const near = this.heroes.map((h) => ({ h, d: (h.light.position.x - f.focus.x) ** 2 + (h.light.position.z - f.focus.z) ** 2 })).sort((a, b) => a.d - b.d).slice(0, this.slots.length).filter((x) => x.d < 34 * 34).map((x) => x.h);
    for (const s of this.slots) if (s.hero && !near.includes(s.hero)) s.want = null;
    for (const h of near) { if (this.slots.some((s) => s.hero === h)) continue; const free = this.slots.find((s) => !s.hero); if (free) { free.hero = h; free.share = 0; free.light.position.copy(h.light.position); free.light.target.position.copy(h.light.target.position); free.light.color.copy(h.light.color); free.light.distance = h.light.distance; free.light.angle = h.light.angle; free.light.penumbra = h.light.penumbra; free.light.shadow.camera.far = h.light.distance; free.light.updateMatrixWorld(); free.light.target.updateMatrixWorld(); } }
    for (const s of this.slots) {
      if (!s.hero) { s.light.intensity = 0; continue; }
      const on = near.includes(s.hero); s.share = clamp(damp(s.share, on ? 1.02 : -0.02, 0.12, f.dt), 0, 1);
      const p = this.power_.get(s.hero.light)!; s.light.intensity = p * s.share; s.light.shadow.needsUpdate = s.share > 0; s.hero.light.intensity = p * (1 - s.share);
      if (!on && s.share <= 0) { s.hero.light.intensity = p; s.hero = null; }
    }
  }
}
