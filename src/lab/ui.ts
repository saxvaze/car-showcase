import { NIGHT } from '../core/engine';
import { createGarage } from '../garage';
import { createStandin, STANDIN_PAINTS } from '../garage/standin';
import { HERO } from '../drive/shape';
import type { CarEntry, CategoryEntry, MapEntry } from '../core/types';
import { Ui } from '../ui';
import type { LabPage } from './lab';
import { Lab } from './lab';

const CATEGORIES: CategoryEntry[] = [{ id: 'classics', name: 'American Classics' }], MAPS: MapEntry[] = [{ id: 'midnight', name: 'Midnight City', place: 'New York, after the rain', line: 'Four avenues, one square that never goes dark, and a river at the end of every street.' }];
const CARS: CarEntry[] = [{ id: 'coupe59', name: 'Coupe de Ville', year: 1959, category: 'classics', size: HERO, line: 'Nineteen feet of steel, chrome and good manners. Lowered a little, polished a lot.', paints: STANDIN_PAINTS, facts: [{ label: 'Length', value: '5.72 m' }, { label: 'Engine', value: '6.4 litre V8' }, { label: 'Power', value: '325 hp' }, { label: 'Weight', value: '2.2 tonnes' }], build: async (kit) => createStandin(kit) }];

/** Every screen of the interface over the live garage. `?screen=` title garage maps loading hud cinema photo menu settings problem; `&many` pretends there are more cars and cities, `&bright` puts something bright behind. */
const page: LabPage = async (engine) => {
  const q = new URLSearchParams(location.search), screen = q.get('screen') ?? 'opening', many = q.has('many'), lab = new Lab(engine, { sky: null }), log: string[] = [];
  // The car that ships, or the stand-in with `&standin` or when it cannot be loaded.
  let ship: CarEntry[] = CARS, kinds = CATEGORIES; if (!q.has('standin')) try { const path = '../car/index.ts', mod = await import(/* @vite-ignore */ path); ship = mod.CARS; kinds = mod.CATEGORIES; } catch (e) { console.info('stand-in: ' + e); }
  const cars = many ? [...CARS, { ...CARS[0], id: 'conv', name: 'Eldorado Biarritz' }, { ...CARS[0], id: 'gt', name: 'Granturismo', category: 'gt', year: 1967 }] : ship, maps = many ? [...MAPS, { id: 'coast', name: 'Coast Road', place: 'California, at dusk', line: 'One road, one ocean, no hurry.' }, { id: 'pass', name: 'High Pass', place: 'The Alps, first snow', line: 'Hairpins and headlights.' }] : MAPS;
  const garage = await createGarage(engine), car = await cars[0].build(garage.world.kit); car.setPaint(cars[0].paints[0].id); (lab as { world: typeof garage.world }).world = garage.world; garage.setCar(car); garage.yaw = 0.15;
  const ui = new Ui(document.body, { categories: many ? [...CATEGORIES, { id: 'gt', name: 'Grand Tourers' }, { id: 'coach', name: 'Coachbuilt' }] : kinds, cars, maps }, {
    ready: () => { frame(false); ui.garage(); }, car: (id) => log.push('car ' + id), paint: (id) => { log.push('paint ' + id); car.setPaint(id); }, view: (v) => log.push('view ' + v), toMaps: () => ui.maps(), toGarage: () => ui.garage(), drive: (id) => { log.push('drive ' + id); void load(); },
    resume: () => { log.push('resume'); ui.menu(false); }, quit: () => { drive = false; log.push('quit'); ui.menu(false); ui.garage(); }, menu: () => { log.push('menu'); ui.menu(true); }, quality: (x) => log.push('quality ' + x), volume: (v) => log.push('volume ' + v), camera: (c) => log.push('camera ' + c),
  });
  const load = async () => { for (const [i, l] of ['Laying the streets', 'Raising the buildings', 'Hanging the signs', 'Letting the light bounce', 'Warming the engine'].entries()) { ui.loading(i / 5, l); await new Promise((r) => setTimeout(r, 700)); } ui.loading(1, 'Ready'); drive = true; };
  let drive = false, kmh = 0, place = 'Second Av', film = false; if (q.has('bright')) { garage.world.view.look = { ...garage.world.view.look, exposure: 5 }; }
  lab.onFrame = (dt, t) => { garage.update(dt); if (drive) { kmh += (38 + Math.sin(t) * 3 - kmh) * dt * 0.7; ui.hud({ kmh, gear: 'D', place, camera: 'chase', cinema: film, lights: true }); } };
  // The car stands a little higher on the title, where the name is taller than any line of text.
  const frame = (title: boolean) => lab.look([-5.6, 1.15, -6.4], [0.35, title ? 0.02 : 0.3, 0], 32); frame(screen === 'opening' || screen === 'title'); void NIGHT;
  const show: Record<string, () => void> = {
    opening: () => {}, title: () => { frame(true); ui.title(); }, garage: () => { drive = false; frame(false); ui.garage(); }, maps: () => { drive = false; ui.maps(); }, loading: () => { drive = false; ui.loading(0.64, 'Letting the light bounce'); }, hud: () => { drive = true; }, cinema: () => { drive = film = true; ui.cinema(true); }, photo: () => { drive = true; setTimeout(() => { drive = false; ui.photo(true); }, 300); }, menu: () => { drive = true; setTimeout(() => { drive = false; ui.menu(true); }, 300); },
    settings: () => { ui.garage(); setTimeout(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })), 200); }, problem: () => ui.problem('This browser cannot draw the city', 'Chrome Hour needs WebGPU. Use a current Chrome, Edge or Safari on a computer.'),
  };
  show[screen]?.(); Object.assign(window, { ui, garage, log, show, turn: (p: string) => { place = p; }, shown: () => { for (let i = 0; i < 160; i++) garage.update(0.05); }, press: (key: string, code = key) => { const e = new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }); (document.activeElement ?? document.body).dispatchEvent(e); if (key === 'Enter' && !e.defaultPrevented) (document.activeElement as HTMLElement)?.click(); } });
  return lab;
};
export default page;
