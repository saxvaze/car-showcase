import * as THREE from 'three/webgpu';
import { CARS, CATEGORIES } from './car';
import { type City, createCity } from './city';
import { AVENUES, STREETS, START } from './city/plan';
import { clamp, damp } from './core/math';
import { Pace } from './core/pace';
import { Engine, NIGHT } from './core/engine';
import type { CarLights, Controls, MapEntry, Quality } from './core/types';
import { PlayerCamera } from './drive/cameras';
import { Drive } from './drive/car';
import { Input } from './drive/input';
import { Pilot } from './drive/pilot';
import { Sound } from './drive/sound';
import { createGarage } from './garage';
import { Cinema } from './motion/cinema';
import { GarageCamera } from './motion/garage';
import { Ui } from './ui';

export const MAPS: MapEntry[] = [{ id: 'midnight', name: 'Midnight City', place: 'New York, after the rain', line: 'Four avenues, one square that never goes dark, and a river at the end of every street.' }];

const store = { get: (k: string, d: string) => { try { return localStorage.getItem('chrome-hour.' + k) ?? d; } catch { return d; } }, set: (k: string, v: string) => { try { localStorage.setItem('chrome-hour.' + k, v); } catch { /* private window */ } } };

/** Name of the road the car is on, or of both at a crossing. */
export function placeAt(x: number, z: number): string {
  const a = AVENUES.find((r) => Math.abs(x - r.at) < r.half + 1), s = STREETS.find((r) => Math.abs(z - r.at) < r.half + 1);
  return a && s ? `${a.name} & ${s.name}` : (a ?? s)?.name ?? '';
}

/** From the first picture to the drive: which screen is on, and what runs behind it. */
export class App {
  readonly input = new Input();
  readonly sound = new Sound();
  readonly ui: Ui;
  garage: Awaited<ReturnType<typeof createGarage>> | null = null; private showroom: GarageCamera | null = null;
  city: City | null = null; drive: Drive | null = null; private pilot = new Pilot(); private cam = new PlayerCamera(); private cinema: Cinema | null = null;
  mode: 'title' | 'garage' | 'maps' | 'loading' | 'drive' | 'photo' | 'menu' = 'title';
  private carId = CARS[0].id; private paint = CARS[0].paints[0].id; private lamps = true; private film = false; private pace = new Pace(); private gpu: number | null = null; private asking = false; private tick = 0; private last = 0; private fade = 1;
  private orbit = { yaw: 0.6, pitch: 0.12, far: 7, height: 0.8 };
  /** Tests take over the clock with this. */
  held = false;

  constructor(readonly engine: Engine, host: HTMLElement) {
    this.ui = new Ui(host, { categories: CATEGORIES, cars: CARS, maps: MAPS }, {
      ready: () => { this.sound.unlock(); this.show('garage'); },
      car: (id: string) => { this.carId = id; }, paint: (id: string) => { this.paint = id; store.set('paint', id); this.garageCar?.setPaint(id); },
      view: (name: string) => this.showroom?.goTo(name as never, 2.2), toMaps: () => this.show('maps'), toGarage: () => this.show('garage'), drive: () => void this.enter(),
      resume: () => this.show('drive'), quit: () => this.show('garage'), menu: () => this.show('menu'),
      quality: (q: Quality) => { store.set('quality', q); location.reload(); }, volume: (v: number) => { this.sound.volume = v; store.set('volume', String(v)); },
    });
    this.sound.volume = Number(store.get('volume', '0.7'));
    this.input.on('camera', () => { if (this.mode !== 'drive') return; if (this.film) this.setFilm(false); else this.cam.next(); });
    this.input.on('cinema', () => { if (this.mode === 'drive') this.setFilm(!this.film); });
    this.input.on('photo', () => { if (this.mode === 'drive') this.show('photo'); else if (this.mode === 'photo') this.show('drive'); });
    this.input.on('lights', () => { this.lamps = !this.lamps; });
    this.input.on('menu', () => { if (this.mode === 'drive') this.show('menu'); else if (this.mode === 'photo' || this.mode === 'menu') this.show('drive'); });
    this.pointer(host);
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'drive' && !this.film) this.show('menu'); });
  }

  private garageCar: import('./core/types').CarModel | null = null;

  async open() {
    this.paint = CARS[0].paints.some((p) => p.id === store.get('paint', '')) ? store.get('paint', '') : this.paint;
    this.garage = await createGarage(this.engine); this.garageCar = await CARS[0].build(this.garage.world.kit); this.garageCar.setPaint(this.paint); this.garage.setCar(this.garageCar);
    this.showroom = new GarageCamera(this.garage.world.camera); await this.garage.world.prepare(); this.show('title');
    this.last = performance.now(); this.engine.renderer.setAnimationLoop(() => { const now = performance.now(), dt = (now - this.last) / 1000; this.last = now; if (!this.held) this.frame(dt); });
  }

  show(mode: App['mode']) {
    const was = this.mode; this.mode = mode; this.input.enabled = mode === 'drive' || mode === 'photo' || mode === 'menu';
    this.ui.photo(mode === 'photo'); this.ui.menu(mode === 'menu');
    if (mode === 'title') this.ui.title(); if (mode === 'garage') { if (this.film) this.setFilm(false); this.ui.garage(); this.fade = 0; } if (mode === 'maps') this.ui.maps();
    if (mode === 'photo') { const c = this.city!.world.camera, s = this.drive!.state, dx = c.position.x - s.position.x, dz = c.position.z - s.position.z; this.orbit = { yaw: Math.atan2(dx, dz), pitch: clamp(Math.atan2(c.position.y - 0.8, Math.hypot(dx, dz)), 0.02, 1.2), far: clamp(Math.hypot(dx, dz), 3.2, 14), height: 0.75 }; }
    if (was === 'photo' && this.city) this.city.world.view.look.focus.size = 0;
  }

  private setFilm(on: boolean) { this.film = on; this.ui.cinema(on); if (on) this.cinema!.start(this.drive!.state); else this.cinema!.stop(); }

  private async enter() {
    if (this.mode === 'loading') return; this.show('loading');
    if (!this.city) {
      this.ui.loading(0, 'Opening the garage door'); const entry = CARS.find((c) => c.id === this.carId)!;
      try { this.city = await createCity(this.engine, entry, this.paint, (s, l) => this.ui.loading(s, l)); } catch (e) { console.error(e); this.ui.problem('The city did not open', 'Something went wrong while it was being built. Reload the page to try again.'); return; }
      this.drive = new Drive(this.city.car.size); this.drive.reset(START.x, START.z, START.yaw); this.cinema = new Cinema(this.city.world); this.city.people.onFlash = (at) => this.sound.shutter(at);
    } else this.city.car.setPaint(this.paint);
    this.drive!.reset(START.x, START.z, START.yaw); this.cam = new PlayerCamera(); this.film = false; this.fade = 0; this.show('drive');
  }

  /** One frame of whatever is on. */
  frame(dt: number) {
    if (this.mode === 'loading') return;
    const real = Math.min(dt, 0.1), measure = !this.asking && this.tick++ % 12 === 0; if (measure) this.engine.timer.begin();
    this.fade = damp(this.fade, 1, 0.35, real);
    if (this.mode === 'title' || this.mode === 'garage' || this.mode === 'maps') { const g = this.garage!; this.showroom!.update(real); g.update(real); g.world.view.u.fade.value = this.fade; g.world.update(real); g.world.render(real); } else this.ride(real);
    if (measure) { this.asking = true; void this.engine.timer.end().then((r) => { this.gpu = r?.delta ?? null; this.asking = false; }); }
    this.engine.ease = this.pace.update(dt, this.gpu);
  }

  private controls: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  private ride(dt: number) {
    const { world, car, lights } = this.city!, d = this.drive!, f = world.frame, still = this.mode !== 'drive';
    if (!still) {
      this.controls = this.film ? this.pilot.controls(d.state, f) : this.input.controls(); d.step(Math.min(dt, 0.05), this.controls, f.vehicles, f.walkers);
      f.car = d.state; f.focus.copy(d.state.position);
      const turn = this.film ? this.pilot.indicators() : { left: false, right: false }, blink = f.t % 0.8 < 0.45, on: CarLights = { head: this.lamps, brake: d.state.brake > 0.05, reverse: d.state.reverse, left: turn.left && blink, right: turn.right && blink };
      car.pose(d.state); car.setLights(on); car.update?.(f); lights.update(d.state, on);
      if (this.film) this.cinema!.update(dt, d.state, f); else this.cam.update(dt, d.state, world.camera, f);
    } else if (this.mode === 'photo') this.photo();
    world.view.u.fade.value = this.fade; world.update(dt, still); world.render(still ? 1 / 60 : dt, !still);
    this.sound.update(dt, d.state, f, { train: this.city!.train, muted: still } as never);
    if (!still) this.ui.hud({ kmh: Math.abs(d.state.speed) * 3.6, gear: d.state.reverse ? 'R' : 'D', place: placeAt(d.state.position.x, d.state.position.z), camera: this.cam.mode, cinema: this.film, lights: this.lamps } as never);
  }

  private photo() {
    const c = this.city!.world.camera, s = this.drive!.state.position, o = this.orbit, flat = Math.cos(o.pitch) * o.far;
    c.position.set(s.x + Math.sin(o.yaw) * flat, Math.max(0.22, o.height + Math.sin(o.pitch) * o.far), s.z + Math.cos(o.yaw) * flat); c.lookAt(s.x, o.height, s.z); if (c.fov !== 34) { c.fov = 34; c.updateProjectionMatrix(); }
    const k = this.city!.world.view.look.focus; k.size = 2.2; k.at = o.far - 0.8; k.range = 9; void NIGHT; void THREE;
  }

  private pointer(host: HTMLElement) {
    let down = false; const el = this.engine.renderer.domElement; void host;
    el.addEventListener('pointerdown', (e) => { down = true; el.setPointerCapture(e.pointerId); }); el.addEventListener('pointerup', () => { down = false; });
    el.addEventListener('pointermove', (e) => { if (!down) return; const x = e.movementX, y = e.movementY; if (this.mode === 'photo') { this.orbit.yaw -= x * 0.005; this.orbit.pitch = clamp(this.orbit.pitch + y * 0.004, -0.02, 1.3); } else if (this.mode === 'drive' && !this.film) this.cam.drag(x, y); else if (this.mode === 'garage' || this.mode === 'title') (this.showroom as unknown as { drag?(x: number, y: number): void })?.drag?.(x, y); });
    el.addEventListener('wheel', (e) => { e.preventDefault(); if (this.mode === 'photo') this.orbit.far = clamp(this.orbit.far * (1 + e.deltaY * 0.001), 2.6, 16); else if (this.mode === 'drive') this.cam.zoom(e.deltaY); else (this.showroom as unknown as { zoom?(d: number): void })?.zoom?.(e.deltaY); }, { passive: false });
  }
}

export async function openApp(host: HTMLElement) {
  if (!('gpu' in navigator)) { new Ui(host, { categories: CATEGORIES, cars: CARS, maps: MAPS }, {}).problem('This browser cannot draw the city', 'Chrome Hour needs WebGPU. Use a current Chrome, Edge or Safari on a computer.'); return; }
  const engine = await Engine.create(host, store.get('quality', 'high') as Quality), app = new App(engine, host); await app.open(); return app;
}
