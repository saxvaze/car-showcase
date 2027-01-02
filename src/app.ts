import { CARS, CATEGORIES } from './car';
import { createCity } from './city';
import { AVENUES, STREETS, START } from './city/plan';
import { Engine, QUALITY } from './core/engine';
import { clamp, damp } from './core/math';
import { Beat, Pace } from './core/pace';
import type { Driver, Place, Roads } from './core/place';
import type { CarEntry, CarLights, CarModel, Controls, MapEntry, Quality } from './core/types';
import { PlayerCamera, type CameraMode } from './drive/cameras';
import { Drive } from './drive/car';
import { Input } from './drive/input';
import { Pilot } from './drive/pilot';
import { laneNear } from './drive/solid';
import { Sound } from './drive/sound';
import { createGarage, type Garage } from './garage';
import { Cinema } from './motion/cinema';
import { GarageCamera } from './motion/garage';
import { Ui } from './ui';

export const MAPS: MapEntry[] = [{ id: 'midnight', name: 'Midnight City', place: 'New York, after the rain', line: 'Four avenues, one square that never goes dark, and a river at the end of every street.' },
  { id: 'country', name: 'The Long Road', place: 'Far from the city, a clear afternoon', line: 'Eight kilometres of quiet asphalt: a golden valley, a glacier lake, a pass, a forest, and home over green hills.' }];
/** Who builds which map. The country is fetched only when somebody drives there. */
const BUILD: Record<string, (engine: Engine, entry: CarEntry, paint: string, tell: (share: number, label: string) => void) => Promise<Place>> = { midnight: createCity, country: async (...a) => (await import('./country')).createCountry(...a) };

/** What the player chose last time. */
const keep = { get: (k: string) => { try { return localStorage.getItem('chrome-hour.' + k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem('chrome-hour.' + k, v); } catch { /* a private window */ } } };
const savedQuality = (): Quality => { const q = keep.get('quality'); return q && q in QUALITY ? (q as Quality) : 'high'; };
const savedVolume = () => { const v = Number(keep.get('volume') ?? NaN); return Number.isFinite(v) ? clamp(v, 0, 1) : 0.7; };

/** Name of the road the car is on, or of both at a crossing. */
export function placeAt(x: number, z: number): string {
  const a = AVENUES.find((r) => Math.abs(x - r.at) < r.half + 1), s = STREETS.find((r) => Math.abs(z - r.at) < r.half + 1);
  return a && s ? `${a.name} & ${s.name}` : ((a ?? s)?.name ?? '');
}

/** What the city tells about its streets. */
const STREETS_OF_CITY: Roads = { start: START, nameAt: placeAt, driver: () => new Pilot(), lane: (x, z, _yaw, cars) => laneNear(x, z, cars), dark: true };

type Mode = 'opening' | 'title' | 'garage' | 'maps' | 'loading' | 'drive' | 'photo' | 'menu' | 'problem';

/** From the first picture to the drive: which screen is on, and what runs behind it. */
export class App {
  readonly input = new Input();
  readonly sound = new Sound();
  readonly ui: Ui;
  mode: Mode = 'opening';
  garage!: Garage; showCar!: CarModel; showroom!: GarageCamera;
  /** The map in use, and every map that was built: going back to one is a matter of a moment. */
  city: Place | null = null; private places = new Map<string, Place>(); private films = new Map<Place, Cinema>();
  drive: Drive | null = null; cinema: Cinema | null = null; cam = new PlayerCamera(); private pilot: Driver | null = null;
  /** The car drives itself and is filmed. */
  film = false;
  private carId = CARS[0].id; private paint = CARS[0].paints[0].id; private lamps = true;
  private pace = new Pace(); private beat = new Beat(); private gpu: number | null = null; private asking = false; private tick = 0; private last = 0; private fade = 0;
  private orbit = { yaw: 0, pitch: 0, far: 7 };
  /** Development: stops the clock, so that a test can call `frame` itself. */
  held = false;

  constructor(readonly engine: Engine, host: HTMLElement) {
    this.ui = new Ui(host, { categories: CATEGORIES, cars: CARS, maps: MAPS }, {
      ready: () => { this.sound.unlock(); this.go('garage'); }, car: (id) => void this.choose(id), paint: (id) => { this.paint = id; keep.set('paint', id); this.showCar.setPaint(id); }, view: (v) => this.showroom.goTo(v),
      toMaps: () => this.go('maps'), toGarage: () => this.go('garage'), drive: (id) => void this.enter(id), resume: () => this.go(this.city && this.mode === 'menu' ? 'drive' : this.mode), quit: () => this.go('garage'), menu: () => this.go('menu'),
      quality: (q) => this.setQuality(q), volume: (v) => { this.sound.volume = v; keep.set('volume', String(v)); }, camera: (name) => { if (name === 'cinema') this.setFilm(true); else { this.setFilm(false); this.cam.mode = name as CameraMode; } },
    });
    for (const m of MAPS) this.ui.mapPicture(m.id, `${import.meta.env.BASE_URL}${m.id}.jpg`);
    const { input } = this, driving = (fn: () => void) => () => { if (this.mode === 'drive') fn(); };
    input.enabled = false; this.sound.volume = savedVolume();
    input.on('camera', driving(() => { if (this.film) this.setFilm(false); else this.cam.next(); })); input.on('cinema', driving(() => this.setFilm(!this.film))); input.on('road', driving(() => { if (!this.film) this.toRoad(); })); input.on('lights', driving(() => { this.lamps = !this.lamps; }));
    input.on('photo', () => this.go(this.mode === 'photo' ? 'drive' : 'photo')); input.on('menu', () => this.go(this.mode === 'photo' ? 'drive' : 'menu')); input.on('horn', (down) => this.sound.horn(down && this.mode === 'drive'));
    this.mouse(); document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'drive') this.go('menu'); });
  }

  /** The showroom first: it is small and there within a moment. The city is built when it is chosen. */
  async open() {
    const { engine } = this; this.garage = await createGarage(engine);
    this.showroom = new GarageCamera(this.garage.world.camera, () => this.garage.yaw); await this.choose(this.carId); this.ui.settings({ quality: engine.quality, volume: this.sound.volume, paint: this.paint });
    (engine.renderer as unknown as { onDeviceLost: (info: { reason?: string | null; message?: string }) => void }).onDeviceLost = (info) => {
      if (info.reason === 'destroyed') return; console.error('Graphics device lost:', info.message);
      engine.renderer.setAnimationLoop(null); this.sound.volume = 0; this.mode = 'problem'; this.input.enabled = false; this.ui.problem('The lights went out', 'The graphics card stopped answering. Reload the page to drive on.');
    };
    await this.garage.world.prepare(); this.garage.reveal(); this.go('title');
    this.last = performance.now(); engine.renderer.setAnimationLoop((now: number) => { if (!this.beat.due(now / 1000)) return; const dt = Math.max(0, (now - this.last) / 1000); this.last = now; if (!this.held) this.frame(dt); });
  }

  private shown = new Map<string, CarModel>();
  /** Drives another car onto the table. It keeps the last colour if it comes in that. */
  private async choose(id: string) {
    const entry = CARS.find((c) => c.id === id)!, last = keep.get('paint'); this.carId = id; this.paint = (entry.paints.find((p) => p.id === last) ?? entry.paints[0]).id;
    const model = this.shown.get(id) ?? await entry.build(this.garage.world.kit); this.shown.set(id, model); if (this.carId !== id) return;
    this.showCar = model; model.setPaint(this.paint); this.garage.setCar(model); this.showroom.use(entry.views?.shots);
  }

  go(mode: Mode) {
    const was = this.mode; if (was === mode) return; this.mode = mode; const driving = mode === 'drive' || mode === 'photo'; this.input.enabled = driving;
    if (was === 'photo') Object.assign(this.city!.world.view.look.focus, { size: 0 });
    if (was === 'photo' || mode === 'photo') this.ui.photo(mode === 'photo'); if (was === 'menu' || mode === 'menu') this.ui.menu(mode === 'menu');
    if (mode === 'title') this.ui.title();
    if (mode === 'garage') { if (this.film) this.setFilm(false); this.sound.horn(false); if (was === 'menu') { this.fade = 0; this.showCar.setPaint(this.paint); } if (was !== 'maps') this.showroom.goTo('whole', 2.6); this.ui.garage(); }
    if (mode === 'maps') this.ui.maps();
    if (mode === 'photo') { const c = this.city!.world.camera.position, s = this.drive!.state.position, dx = c.x - s.x, dz = c.z - s.z, flat = Math.hypot(dx, dz); this.orbit = { yaw: Math.atan2(dx, dz), pitch: clamp(Math.atan2(c.y - s.y - 0.75, flat), 0.02, 1.2), far: clamp(flat, 3.4, 13) }; }
  }

  /** Puts the car into the nearest free lane, standing, with the camera behind it. */
  private toRoad() { const d = this.drive!, p = d.state.position, to = this.roads.lane(p.x, p.z, d.state.yaw, this.city!.world.frame.vehicles), { mode, anchors } = this.cam; d.reset(to.x, to.z, to.yaw); this.cam = new PlayerCamera(d.bed); this.cam.mode = mode; this.cam.anchors = anchors; this.stuck.s = 0; }
  /** The car one looks out of, while one does: his own head is left out, the inside mirror is live, and what is close to the eye is drawn. */
  private seat: { place: Place; car: CarModel; near: number } | null = null;
  private sit() {
    const place = this.city!, { car } = place, on = this.cam.mode === 'cabin' && !this.film && this.mode !== 'photo', was = this.seat; if (on ? was?.car === car && was.place === place : !was) return;
    const near = (p: Place, metres: number) => { p.world.camera.near = metres; p.world.camera.updateProjectionMatrix(); };
    if (was) { was.car.inside?.(false); was.place.world.rear?.watch(null); near(was.place, was.near); this.seat = null; }
    if (on) { this.seat = { place, car, near: place.world.camera.near }; car.inside?.(true); place.world.rear?.watch(car.mirror ?? null); near(place, Math.min(0.12, place.world.camera.near)); }
  }
  private stuck = { x: 0, z: 0, s: 0, told: false };
  /** Somebody who pushes the pedals for a while and gets nowhere is told about the way out, once per drive. */
  private help(dt: number, c: Controls) {
    const k = this.stuck, p = this.drive!.state.position; if (Math.hypot(p.x - k.x, p.z - k.z) > 1.5) { k.x = p.x; k.z = p.z; k.s = 0; } else if (!c.handbrake && c.throttle + c.brake > 0.3) k.s += dt;
    if (k.s > 6 && !k.told && !this.film) { k.told = true; this.ui.toast('Stuck? R (or B on a gamepad) puts you back on the road'); }
  }
  private setFilm(on: boolean) {
    if (on === this.film || !this.cinema) return; this.film = on; this.ui.cinema(on); if (!on) { this.cinema.stop(); return; }
    // The film driver knows only roads: a car left on the pavement or in the grass is put into the nearest lane, behind the cut.
    const d = this.drive!; if (d.bed.boxKerb(d.body) < 0) this.toRoad(); this.city!.tidy?.(); this.pilot = this.roads.driver(); this.cinema.start(d.state);
  }
  private setQuality(q: Quality) { keep.set('quality', q); this.engine.quality = q; this.pace = new Pace(); this.engine.ease = 1; for (const w of [this.garage.world, ...[...this.places.values()].map((p) => p.world)]) w.mirror.scale = QUALITY[q].mirror; }

  private get roads(): Roads { return this.city?.roads ?? STREETS_OF_CITY; }
  /** Builds the map behind the loading screen the first time; after that it is simply there. */
  private async enter(id = MAPS[0].id) {
    if (this.mode === 'loading') return; this.go('loading'); const entry = CARS.find((c) => c.id === this.carId)!, old = this.places.get(id);
    if (!old) {
      this.ui.loading(0, 'Opening the garage door');
      try { this.city = await BUILD[id](this.engine, entry, this.paint, (share, label) => this.ui.loading(share, label)); } catch (e) { console.error(e); this.mode = 'problem'; this.ui.problem(`${MAPS.find((m) => m.id === id)!.name} did not open`, 'Something went wrong while it was being built. Reload the page to try again.'); return; }
      this.places.set(id, this.city); this.films.set(this.city, new Cinema(this.city.world, this.roads.stage)); if (this.city.people) this.city.people.onFlash = (at) => this.sound.shutter(at);
    } else { this.city = old; await old.setCar(entry, this.paint); }
    const { start, bed, dark } = this.roads; this.cinema = this.films.get(this.city)!;
    this.drive = new Drive(this.city.entry.size, this.city.entry.nature, bed); this.cinema.anchors = this.city.car.anchors; const cars = this.city.world.frame.vehicles, at = cars.every((c) => Math.hypot(c.x - start.x, c.z - start.z) > 7) ? start : this.roads.lane(start.x, start.z, start.yaw, cars); this.drive.reset(at.x, at.z, at.yaw); this.cam = new PlayerCamera(bed); this.cam.anchors = this.city.car.anchors; this.lamps = dark; this.stuck.s = 0; this.stuck.told = false; this.fade = 0; this.last = performance.now(); this.go('drive');
  }

  /** A photo that nobody turns is finished after a moment, and so is the street behind the menu. They are not drawn again then: single glints on the wet road would twinkle, and the computer may rest. */
  private still = { since: 0, seen: '' };
  private get finished() { return (this.mode === 'photo' || this.mode === 'menu') && this.still.since > 1.5; }
  /** Starts the count anew when the picture has changed. */
  private rest(dt: number, seen: string) { seen += ` ${this.mode} ${this.engine.quality} ${innerWidth} ${innerHeight} ${devicePixelRatio}`; if (seen !== this.still.seen || this.fade < 0.99) { this.still.seen = seen; this.still.since = 0; } else this.still.since += dt; }

  /** One frame of whatever is on. */
  frame(dt: number) {
    if (this.mode === 'loading' || this.mode === 'problem' || this.mode === 'opening') return;
    const { engine } = this, real = Math.min(dt, 0.1), measure = !this.asking && !this.finished && this.tick++ % 12 === 0; if (measure) engine.timer.begin();
    this.fade = Math.min(1, damp(this.fade, 1.02, 0.4, real));
    if (this.city && (this.mode === 'drive' || this.mode === 'photo' || this.mode === 'menu')) this.ride(real); else { const { garage } = this; this.showroom.update(real); garage.update(real); garage.world.view.u.fade.value = this.fade; garage.world.update(real); garage.world.render(real); }
    if (measure) { this.asking = true; engine.timer.end().then((r) => { this.gpu = r?.delta ?? null; this.asking = false; }, () => { this.asking = false; }); }
    if (!this.finished) engine.ease = this.pace.update(dt, this.gpu, this.beat.gap);
  }

  private ride(dt: number) {
    const { world, car, lights } = this.city!, d = this.drive!, s = d.state, f = world.frame, live = this.mode === 'drive', turn = this.film && this.pilot ? this.pilot.indicators() : { left: false, right: false };
    this.sit();
    if (live) {
      const byHand = this.input.controls(), c: Controls = this.film && this.pilot ? this.pilot.controls(s, f) : byHand; d.step(Math.min(dt, 0.05), c, f.vehicles, f.walkers); this.help(dt, c); f.car = s; f.focus.copy(s.position);
      const blink = f.t % 0.8 < 0.45, on: CarLights = { head: this.lamps, brake: s.brake > 0.05, reverse: s.reverse, left: turn.left && blink, right: turn.right && blink };
      car.root.position.copy(s.position); car.root.rotation.set(s.lie!.pitch, s.yaw, -s.lie!.roll, 'YXZ'); car.pose(s); car.setLights(on); car.update?.(f); lights.update(s, on, world.camera.position);
      if (this.film) this.cinema!.update(dt, s, f); else this.cam.update(dt, s, world.camera, f);
      this.ui.hud({ kmh: Math.abs(s.speed) * 3.6, gear: s.gear, stick: s.nature!.shift.hard > 0.5 ? s.nature!.gears.length : 0, place: this.roads.nameAt(s.position.x, s.position.z), camera: this.cam.mode, cinema: this.film, lights: this.lamps });
    } else if (this.mode === 'photo') { this.input.controls(); this.photo(dt); } else this.rest(dt, '');
    if (live) this.still.since = 0;
    if (!this.finished) { world.view.u.fade.value = this.fade; world.update(dt, !live); world.render(live ? dt : 1 / 60, live); }
    this.sound.update(dt, s, f, { train: this.city!.train, muted: !live, ...turn, ...this.roads.heard?.(s) });
  }

  /** The world stands still and the camera walks round the car. */
  private photo(dt: number) {
    const { camera: c, view } = this.city!.world, s = this.drive!.state.position, o = this.orbit, flat = Math.cos(o.pitch) * o.far; this.rest(dt, `${o.yaw} ${o.pitch} ${o.far}`);
    c.position.set(s.x + Math.sin(o.yaw) * flat, 0, s.z + Math.cos(o.yaw) * flat); c.position.y = Math.max((this.roads.bed?.height(c.position.x, c.position.z) ?? 0) + 0.24, s.y + 0.75 + Math.sin(o.pitch) * o.far); c.lookAt(s.x, s.y + 0.72, s.z); if (c.fov !== 34) { c.fov = 34; c.updateProjectionMatrix(); }
    Object.assign(view.look.focus, { size: 2, at: o.far - 0.6, range: 9 });
  }

  private mouse() {
    let down = false; const el = this.engine.renderer.domElement, inside = () => this.mode === 'title' || this.mode === 'garage' || this.mode === 'maps';
    el.addEventListener('pointerdown', (e) => { down = true; el.setPointerCapture(e.pointerId); }); for (const k of ['pointerup', 'pointercancel'] as const) el.addEventListener(k, () => { down = false; });
    el.addEventListener('pointermove', (e) => { if (!down) return; const x = e.movementX, y = e.movementY; if (this.mode === 'photo') { this.orbit.yaw -= x * 0.005; this.orbit.pitch = clamp(this.orbit.pitch + y * 0.004, -0.03, 1.3); } else if (this.mode === 'drive') { if (!this.film) this.cam.drag(x, y); } else if (inside()) this.showroom.drag(x, y); });
    el.addEventListener('wheel', (e) => { e.preventDefault(); if (this.mode === 'photo') this.orbit.far = clamp(this.orbit.far * Math.exp(e.deltaY * 0.001), 2.8, 15); else if (this.mode === 'drive') this.cam.zoom(e.deltaY); else if (inside()) this.showroom.zoom(e.deltaY); }, { passive: false });
  }
}

export async function openApp(host: HTMLElement): Promise<App | null> {
  const sorry = (title: string, text: string) => { document.querySelectorAll('.ch').forEach((e) => e.remove()); new Ui(host, { categories: CATEGORIES, cars: CARS, maps: MAPS }, {}).problem(title, text); return null; };
  type Gpu = { requestAdapter(o?: object): Promise<{ limits: { maxSampledTexturesPerShaderStage: number } } | null> };
  const gpu = (navigator as unknown as { gpu?: Gpu }).gpu, adapter = gpu ? await gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null) : null;
  if (!adapter) return sorry('This browser cannot draw the city', 'Chrome Hour needs WebGPU. Use a current Chrome, Edge or Safari on a computer.');
  // The wet road reads more pictures at once than the smallest devices allow (see `Engine.create`).
  if (adapter.limits.maxSampledTexturesPerShaderStage < 24) return sorry('This graphics card is too small for the city', 'Chrome Hour needs a computer with a newer graphics card.');
  try { const app = new App(await Engine.create(host, savedQuality()), host); await app.open(); return app; }
  catch (e) { console.error(e); return sorry('The garage did not open', 'Something went wrong while it was being built. Reload the page to try again.'); }
}
