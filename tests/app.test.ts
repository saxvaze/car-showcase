import * as THREE from 'three/webgpu';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AVENUES, START, STREETS } from '../src/city/plan';
import { boxKerb, HERO } from '../src/drive/shape';

/** The app without a graphics chip: which screen follows which, what is remembered, what happens when something fails. The pictures are stood in for. */
const stage = vi.hoisted(() => ({ said: [] as string[], on: {} as Record<string, (v?: unknown) => void>, quality: '', settings: {} as Record<string, unknown>, paints: [] as string[], cityPaints: [] as string[], built: 0, breaks: '' }));

vi.mock('../src/ui', () => ({ Ui: class { constructor(_: unknown, __: unknown, on: typeof stage.on) { if (Object.keys(on).length) stage.on = on; for (const k of ['title', 'garage', 'maps', 'problem', 'menu', 'photo', 'cinema']) (this as Record<string, unknown>)[k] = (v?: unknown) => stage.said.push(v === undefined ? k : `${k} ${v}`); } mapPicture() {} loading() {} hud() {} settings(s: Record<string, unknown>) { stage.settings = s; } } }));
vi.mock('../src/car', () => { const model = { root: new THREE.Object3D(), anchors: {}, setPaint: (id: string) => stage.paints.push(id), pose() {}, setLights() {} }, paints = ['ruby', 'black', 'emerald'].map((id) => ({ id, name: id, swatch: '#000' })); return { CATEGORIES: [], CARS: [{ id: 'one', category: 'x', paints, build: async () => model }] }; });
const world = () => ({ kit: {}, camera: new THREE.PerspectiveCamera(), mirror: { scale: 1 }, view: { u: { fade: { value: 0 } }, look: { motionBlur: 1, focus: { at: 12, range: 40, size: 0 } } }, frame: { t: 0, dt: 0, focus: new THREE.Vector3(), eye: new THREE.Vector3(), car: null, vehicles: [], walkers: [] }, prepare: async () => {}, update() {}, render() {} });
vi.mock('../src/garage', () => ({ createGarage: async () => { if (stage.breaks === 'garage') throw new Error('no garage'); return { world: world(), yaw: 0, setCar() {}, reveal() {}, update() {} }; } }));
vi.mock('../src/city', () => ({ createCity: async (_: unknown, entry: unknown, paint: string) => { if (stage.breaks === 'city') throw new Error('no city'); stage.built++; stage.cityPaints.push(paint); const car = { root: new THREE.Object3D(), anchors: {}, setPaint: (id: string) => stage.cityPaints.push(id), pose() {}, setLights() {} }; return { world: world(), car, entry: Object.assign(entry as object, { size: HERO }), lights: { update() {} }, people: {}, train: { z: 0, on: false }, tidy() { stage.said.push('tidy'); }, setCar: async (_e: unknown, id: string) => { stage.cityPaints.push(id); } }; } }));
vi.mock('../src/core/engine', async (own) => ({ ...(await own<object>()), Engine: { create: async (_: unknown, quality: string) => { stage.quality = quality; return { quality, ease: 1, timer: { begin() {}, end: async () => null }, renderer: { domElement: new EventTarget(), setAnimationLoop() {} } }; } } }));

const { openApp, placeAt } = await import('../src/app');
type App = NonNullable<Awaited<ReturnType<typeof openApp>>>;

let kept: Map<string, string>, page: EventTarget & { hidden: boolean; querySelectorAll(): [] }, keys: EventTarget;
const press = (code: string) => { for (const type of ['keydown', 'keyup']) keys.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code })); }, last = () => stage.said.at(-1);
const card = (textures = 48) => ({ gpu: { requestAdapter: async () => ({ limits: { maxSampledTexturesPerShaderStage: textures } }) } });
const open = async () => (await openApp({} as HTMLElement))!, until = async (a: App, mode: string) => { for (let i = 0; i < 50 && a.mode !== mode; i++) await new Promise((r) => setTimeout(r)); expect(a.mode).toBe(mode); };
const cruise = async () => { const a = await open(); stage.on.ready(); stage.on.toMaps(); stage.on.drive(); await until(a, 'drive'); return a; };

beforeEach(() => {
  Object.assign(stage, { said: [], on: {}, quality: '', settings: {}, paints: [], cityPaints: [], built: 0, breaks: '' }); kept = new Map(); keys = new EventTarget(); page = Object.assign(new EventTarget(), { hidden: false, querySelectorAll: (): [] => [] });
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }); vi.stubGlobal('window', keys); vi.stubGlobal('document', page); vi.stubGlobal('navigator', card()); vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('the name of the place', () => {
  it('is the road, or both roads at a crossing, or nothing inside a block', () => {
    expect(placeAt(START.x, START.z)).toBe('Second Av'); expect(placeAt(0, 0)).toBe('W 38 St'); expect(placeAt(AVENUES[1].at, STREETS[1].at)).toBe('Second Av & Theatre Row'); expect(placeAt(0, 60)).toBe('');
    for (const a of AVENUES) for (const s of STREETS) expect(placeAt(a.at + a.half - 1, s.at - s.half + 1)).toBe(`${a.name} & ${s.name}`);
  });
  it('does not change its mind along the kerb', () => { for (let x = -9.9; x < 9.9; x += 0.3) expect(placeAt(AVENUES[2].at + x, 60)).toBe('Grand Av'); });
});

describe('what is remembered', () => {
  it('starts on high, at 70, in the first paint', async () => { const a = await open(); expect(stage.quality).toBe('high'); expect(a.sound.volume).toBe(0.7); expect(stage.settings).toMatchObject({ quality: 'high', volume: 0.7, paint: 'ruby' }); expect(stage.paints.at(-1)).toBe('ruby'); });
  it('comes back on the next visit', async () => { await open(); stage.on.quality('low'); stage.on.volume(0.25); stage.on.paint('emerald'); expect(Object.fromEntries(kept)).toEqual({ 'chrome-hour.quality': 'low', 'chrome-hour.volume': '0.25', 'chrome-hour.paint': 'emerald' }); const b = await open(); expect(stage.quality).toBe('low'); expect(b.sound.volume).toBe(0.25); expect(stage.settings).toMatchObject({ quality: 'low', paint: 'emerald' }); });
  it('keeps silence silent', async () => { kept.set('chrome-hour.volume', '0'); expect((await open()).sound.volume).toBe(0); });
  it('is not believed when it is nonsense', async () => { kept.set('chrome-hour.quality', 'banana'); kept.set('chrome-hour.volume', 'loud'); kept.set('chrome-hour.paint', 'pink'); const a = await open(); expect(stage.quality).toBe('high'); expect(a.sound.volume).toBe(0.7); expect(stage.settings.paint).toBe('ruby'); kept.set('chrome-hour.volume', '7'); expect((await open()).sound.volume).toBe(1); });
  it('is done without in a private window', async () => { const no = () => { throw new Error('denied'); }; vi.stubGlobal('localStorage', { getItem: no, setItem: no }); const a = await open(); expect(a.mode).toBe('title'); expect(stage.quality).toBe('high'); stage.on.volume(0.4); stage.on.paint('black'); expect(a.sound.volume).toBe(0.4); expect(stage.paints.at(-1)).toBe('black'); });
});

describe('the way through the screens', () => {
  it('leads from the title to the wheel and back', async () => {
    const a = await open(); expect(a.mode).toBe('title'); stage.on.ready(); expect(a.mode).toBe('garage'); stage.on.toMaps(); expect(a.mode).toBe('maps'); stage.on.toGarage(); expect(a.mode).toBe('garage'); stage.on.toMaps(); stage.on.drive(); expect(a.mode).toBe('loading'); await until(a, 'drive');
    expect(stage.built).toBe(1); expect(a.drive!.state.position.toArray()).toEqual([START.x, 0, START.z]); press('Escape'); expect(a.mode).toBe('menu'); expect(last()).toBe('menu true'); stage.on.resume(); expect(a.mode).toBe('drive'); expect(last()).toBe('menu false'); press('Escape'); stage.on.quit(); expect(a.mode).toBe('garage');
  });
  it('builds the city once, and starts every drive afresh in the paint chosen last', async () => {
    const a = await cruise(); for (let i = 0; i < 60; i++) a.drive!.step(1 / 60, { throttle: 1, brake: 0, steer: 0, handbrake: false }, [], []); press('KeyC'); expect(a.cam.mode).toBe('low'); press('Escape'); stage.on.quit(); stage.on.paint('black'); stage.on.toMaps(); stage.on.drive(); await until(a, 'drive');
    expect(stage.built).toBe(1); expect(stage.cityPaints.at(-1)).toBe('black'); expect(a.drive!.state.position.z).toBe(START.z); expect(a.drive!.state.speed).toBe(0); expect(a.cam.mode).toBe('chase');
  });
  it('sits down behind the wheel for the cabin view, and gets up for the photograph, the film and the other views', async () => {
    for (const k of ['innerWidth', 'innerHeight', 'devicePixelRatio']) vi.stubGlobal(k, 1); const a = await cruise(), said: string[] = [], lens = a.city!.world.camera, far = lens.near, glass = {}; Object.assign(a.city!.car, { mirror: glass, inside: (on: boolean) => said.push(`inside ${on}`) }); Object.assign(a.city!.world, { rear: { watch: (g: unknown) => said.push(g === glass ? 'mirror on' : 'mirror off') } }); a.sound.update = () => {}; const frame = () => { said.length = 0; a.frame(1 / 60); return said.join(); };
    expect(frame()).toBe(''); for (let i = 0; i < 3; i++) press('KeyC'); expect(a.cam.mode).toBe('cabin'); expect(frame()).toBe('inside true,mirror on'); expect(lens.near).toBeLessThanOrEqual(0.12); expect(frame()).toBe('');
    press('KeyP'); expect(frame()).toBe('inside false,mirror off'); expect(lens.near).toBe(far); press('KeyP'); expect(frame()).toBe('inside true,mirror on'); press('KeyK'); expect(frame()).toBe('inside false,mirror off'); press('KeyC'); expect(frame()).toBe('inside true,mirror on'); press('KeyC'); expect(a.cam.mode).toBe('chase'); expect(frame()).toBe('inside false,mirror off'); expect(lens.near).toBe(far);
  });
  it('listens to the keys of the car only while driving', async () => { const a = await open(); stage.on.ready(); press('KeyP'); press('Escape'); press('KeyK'); expect(a.mode).toBe('garage'); expect(a.film).toBe(false); const b = await cruise(); press('Escape'); press('KeyC'); press('KeyP'); press('KeyK'); expect(b.mode).toBe('menu'); expect(b.cam.mode).toBe('chase'); expect(b.film).toBe(false); });
  it('goes into the photograph and out of it by P and by Escape', async () => { const a = await cruise(); press('KeyP'); expect(a.mode).toBe('photo'); expect(last()).toBe('photo true'); press('KeyP'); expect(a.mode).toBe('drive'); press('KeyP'); press('Escape'); expect(a.mode).toBe('drive'); expect(last()).toBe('photo false'); expect(a.city!.world.view.look.focus.size).toBe(0); });
  it('puts the car back on the road on R, and before it is filmed', async () => {
    const a = await cruise(), d = a.drive!, off = () => boxKerb(d.body) < 0; for (const key of ['KeyR', 'KeyK']) { d.reset(AVENUES[1].at + 13, 60, 1); expect(off()).toBe(true); press(key); expect(off()).toBe(false); expect(Math.hypot(d.state.position.x - AVENUES[1].at - 13, d.state.position.z - 60)).toBeLessThan(25); } expect(a.film).toBe(true);
  });
  it('films on K, and stops filming on C, on K and on the way home', async () => { const a = await cruise(); press('KeyK'); expect(a.film).toBe(true); press('KeyC'); expect(a.film).toBe(false); expect(a.cam.mode).toBe('chase'); press('KeyK'); press('KeyK'); expect(a.film).toBe(false); press('KeyK'); press('Escape'); stage.on.quit(); expect(a.film).toBe(false); expect(last()).toBe('garage'); expect(stage.said).toContain('cinema false'); });
  it('opens the menu when the window is hidden during a drive, and only then', async () => { const a = await open(); const hide = (hidden: boolean) => { page.hidden = hidden; page.dispatchEvent(new Event('visibilitychange')); }; hide(true); expect(a.mode).toBe('title'); hide(false); const b = await cruise(); hide(false); expect(b.mode).toBe('drive'); hide(true); expect(b.mode).toBe('menu'); });
});

describe('when something fails', () => {
  it('says so instead of showing nothing', async () => {
    const tell = async (nav: object) => { vi.stubGlobal('navigator', nav); expect(await openApp({} as HTMLElement)).toBeNull(); return last(); };
    expect(await tell({})).toMatch(/^problem .*cannot draw/i); expect(await tell({ gpu: { requestAdapter: async () => null } })).toMatch(/cannot draw/i); expect(await tell({ gpu: { requestAdapter: async () => { throw new Error('x'); } } })).toMatch(/cannot draw/i); expect(await tell(card(16))).toMatch(/too small/i);
    stage.breaks = 'garage'; expect(await tell(card())).toMatch(/did not open/i);
  });
  it('explains a city that does not open', async () => { const a = await open(); stage.on.ready(); stage.on.toMaps(); stage.breaks = 'city'; stage.on.drive(); await until(a, 'problem'); expect(last()).toMatch(/city did not open/i); expect(a.input.enabled).toBe(false); });
});
