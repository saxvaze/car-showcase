import type { CarEntry, CategoryEntry, MapEntry, Quality } from '../core/types';
import { drawBadge, drawChip } from './metal';
import { DIAL, filmBar, gearRow, gearShown, KEYS, needleAt, nextStop, Quiet, type Stop, Tips, type Way } from './rules';
import { wordmark } from './script';
import { drawPlan, drawRoad, type Plan } from './plan';
import './ui.css';

export type ViewName = 'whole' | 'front' | 'fins' | 'wheel' | 'cabin';
export interface UiEvents {
  /** Any key on the title. */
  ready(): void;
  car(id: string): void; paint(id: string): void; view(name: ViewName): void;
  toMaps(): void; toGarage(): void; drive(mapId: string): void;
  resume(): void; quit(): void; quality(q: Quality): void; volume(v: number): void; menu(): void;
  /** Picked in the menu: chase, low, bonnet, cabin or cinema. The row is only shown when somebody listens. */
  camera(name: string): void;
}
export interface HudState { kmh: number; gear: string | number; /** How many gears the driver changes by hand; none for an automatic. */ stick?: number; place: string; camera?: string; cinema?: boolean; lights?: boolean; /** One line to say now; null for none. */ hint?: string | null }
type Screen = 'opening' | 'title' | 'garage' | 'maps' | 'loading' | 'hud' | 'problem';

const VIEWS: [ViewName, string][] = [['whole', 'Whole car'], ['front', 'Front'], ['fins', 'Fins'], ['wheel', 'Wheel'], ['cabin', 'Cabin']];
const QUALITIES: [Quality, string][] = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']];
const CAMERAS: [string, string][] = [['chase', 'Chase'], ['low', 'Low'], ['bonnet', 'Bonnet'], ['cabin', 'Cabin'], ['cinema', 'Cinema']];
/** Maps that have a drawn plan. */
const PLANS: Record<string, () => Plan> = { midnight: drawPlan, country: drawRoad };
/** Height of the name on the title, in rem; the style sheet has the same. */
const BADGE = 10.4;
const WAYS: Record<string, Way> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

type Child = Node | string | null | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Child[]): HTMLElementTagNameMap[K] { const e = document.createElement(tag); if (cls) e.className = cls; for (const k of kids) if (k) e.append(k); return e; }
const say = (e: Element, text: string) => { if (e.textContent !== text) e.textContent = text; };
const button = (cls: string, label: string, run: () => void) => { const b = h('button', cls, label); b.type = 'button'; b.addEventListener('click', run); return b; };
const keycaps = (keys: string[]) => h('span', 'keys', ...keys.map((k) => h('kbd', '', k)));
const old = (key: string, otherwise: string) => { try { return localStorage.getItem('chrome-hour.' + key) ?? otherwise; } catch { return otherwise; } };

/** One choice out of a few. Arrow keys move the choice itself, unless a wrong step would be costly. */
class Choice {
  readonly el: HTMLElement; readonly items = new Map<string, HTMLButtonElement>(); value = '';
  constructor(readonly name: string, label: string, options: { id: string; label: string; face?: Node }[], private pick: (id: string) => void, readonly follows = true) {
    this.el = h('div', 'choice ' + name); this.el.setAttribute('role', 'radiogroup'); this.el.setAttribute('aria-label', label);
    for (const o of options) { const b = button('', o.face ? '' : o.label, () => this.set(o.id, true)); if (o.face) { b.append(o.face); b.setAttribute('aria-label', o.label); } b.setAttribute('role', 'radio'); b.dataset.group = name; this.items.set(o.id, b); this.el.append(b); }
  }
  set(id: string, tell = false) { const had = this.value; this.value = id; for (const [k, b] of this.items) { b.setAttribute('aria-checked', String(k === id)); b.tabIndex = k === id ? 0 : -1; } if (tell && had !== id) this.pick(id); }
  idOf(b: Element) { for (const [k, v] of this.items) if (v === b) return k; return null; }
}

/**
 * Everything drawn over the picture. It all hangs on one chrome line that never leaves: the name stands on it, then the car,
 * then the city; while loading it fills; on the drive it becomes the dial.
 */
export class Ui {
  readonly root = h('div', 'ch');
  private screen: Screen = 'opening'; private over: 'menu' | 'photo' | null = null; private ownMenu = false;
  private car: CarEntry; private map: MapEntry;
  private parts = {} as Record<Exclude<Screen, 'opening'> | 'menu' | 'photo', HTMLElement>;
  private choices: Choice[] = [];
  private quiet = new Quiet(); private tips = new Tips(); private at = 0; private toastTimer = 0; private placeTimer = 0; private back: HTMLElement | null = null;

  constructor(private host: HTMLElement, private data: { categories: CategoryEntry[]; cars: CarEntry[]; maps: MapEntry[] }, private on: Partial<UiEvents>) {
    this.car = data.cars[0]; this.map = data.maps[0]; const { root } = this; root.dataset.screen = 'opening'; root.dataset.input = 'mouse';
    this.build(); host.append(root); this.badges();
    addEventListener('keydown', this.key, true); addEventListener('pointerdown', this.pointer, true); addEventListener('pointermove', this.moved, { passive: true });
    let late = 0; addEventListener('resize', () => { clearTimeout(late); late = window.setTimeout(() => { this.badges(); this.bars(); }, 180); }); this.bars();
  }

  /** Takes it off the page and stops listening. */
  dispose() { removeEventListener('keydown', this.key, true); removeEventListener('pointerdown', this.pointer, true); removeEventListener('pointermove', this.moved); this.root.remove(); }

  // ---- building ----

  private el = { badge: h('div', 'badge'), small: h('div', 'small'), year: h('span', 'year'), name: h('span', 'name'), line: h('p', 'line'), facts: h('dl', 'facts'), paintName: h('p', 'label paint-name'), picture: h('div', 'picture'), mapName: h('h1', 'big'), mapPlace: h('p', 'label'), mapLine: h('p', 'line'), plan: h('div', 'plan'), loadName: h('p', 'big'), loadLabel: h('p', 'label'), loadShare: h('p', 'share'), fill: h('i', 'fill'), toast: h('p', 'toast'), problemTitle: h('h1', 'big'), problemText: h('p', 'line'), kmh: h('b', 'kmh', '0'), place: h('p', 'place'), camera: h('p', 'label camera'), tips: h('p', 'tips'), hint: h('p', 'hint'), volume: h('input', 'volume'), volumeText: h('output', ''), top: h('div', 'bar top'), bottom: h('div', 'bar bottom'), resume: null as unknown as HTMLButtonElement, quit: null as unknown as HTMLButtonElement, needle: null as unknown as SVGGElement, run: null as unknown as SVGPathElement, quadrant: h('p', 'quadrant'), menuTitle: h('p', 'label', 'Paused') };
  private paints!: Choice; private views!: Choice; private other!: HTMLElement; private cars!: HTMLElement; private qualityPick!: Choice; private cameraPick!: Choice; private mapPick!: Choice; private tabs!: Choice; private primary = {} as Record<string, HTMLElement>;

  private build() {
    const { el, on, data, root } = this, part = (name: keyof Ui['parts'], ...kids: Child[]) => (this.parts[name] = h('section', name, ...kids));
    const choose = (name: string, label: string, options: { id: string; label: string; face?: Node }[], pick: (id: string) => void, follows = true) => { const c = new Choice(name, label, options, pick, follows); this.choices.push(c); return c; };
    root.append(el.picture, h('div', 'shade'), h('div', 'veil'), el.plan);
    root.append(h('div', 'spear', el.fill));

    part('title', el.badge, h('p', 'line', 'Slow drives, by night and by day.'), h('p', 'label any', 'Press any key'));
    this.tabs = choose('tabs', 'Category', data.categories.map((c) => ({ id: c.id, label: c.name })), (id) => { const c = data.cars.find((x) => x.category === id); if (c) this.showCar(c, true); });
    this.views = choose('views', 'View', VIEWS.map(([id, label]) => ({ id, label })), (id) => on.view?.(id as ViewName)); this.views.set('whole'); this.cars = h('div', 'cars'); this.other = h('div', 'other', button('step back', '', () => this.nextCar(-1)), h('span', 'label'), button('step', '', () => this.nextCar(1))); this.paints = choose('paints', 'Paint', [], () => {});
    this.primary.garage = button('go', 'Choose a road', () => on.toMaps?.());
    part('garage', h('header', '', el.small, this.tabs.el, button('plain', 'Settings', () => this.openOwnMenu())), this.views.el, h('div', 'above', h('div', 'who', h('h1', 'big', el.year, ' ', el.name), this.other), h('div', 'sprays', el.paintName, h('div', 'slot'))), h('div', 'below', el.line, el.facts, h('div', 'act', this.cars, this.primary.garage)));

    this.primary.maps = button('go', 'Drive', () => on.drive?.(this.map.id));
    this.mapPick = choose('reel', 'City', data.maps.map((m) => ({ id: m.id, label: m.name, face: h('span', 'frame', h('i'), h('span', '', m.name)) })), (id) => this.showMap(data.maps.find((m) => m.id === id)!)); this.mapPick.el.hidden = data.maps.length < 2; root.classList.toggle('many', data.maps.length > 1);
    part('maps', h('header', '', h('div', 'small'), h('span', 'here label', 'Choose a road'), button('plain', 'Back to the garage', () => on.toGarage?.())), h('div', 'above', el.mapName, this.mapPick.el), h('div', 'below', h('div', '', el.mapPlace, el.mapLine), h('div', 'act', this.primary.maps)));

    part('loading', h('div', 'above', el.loadName, el.loadShare), h('div', 'below', el.loadLabel)); el.loadLabel.setAttribute('role', 'status');
    part('problem', h('div', 'small'), h('div', 'above', el.problemTitle), h('div', 'below', el.problemText)); this.parts.problem.setAttribute('role', 'alert');
    part('hud', h('div', 'dash', this.dial(), h('div', 'read', el.kmh, h('span', 'label unit', 'km/h'), el.quadrant)), h('div', 'where', el.hint, el.place, el.camera, el.tips));
    part('photo', h('p', 'label', 'Drag to look around. Scroll to come closer. ', keycaps(['P']), ' to drive on.'));

    this.qualityPick = choose('quality', 'Picture', QUALITIES.map(([id, label]) => ({ id, label })), (id) => on.quality?.(id as Quality), false); this.qualityPick.set(old('quality', 'high'));
    this.cameraPick = choose('camera', 'Camera', CAMERAS.map(([id, label]) => ({ id, label })), (id) => on.camera?.(id)); this.cameraPick.set('chase');
    el.volume.type = 'range'; el.volume.min = '0'; el.volume.max = '100'; el.volume.step = '5'; el.volume.setAttribute('aria-label', 'Sound'); el.volume.addEventListener('input', () => { this.showVolume(); on.volume?.(Number(el.volume.value) / 100); }); el.volume.value = String(Math.round(Number(old('volume', '0.7')) * 100)); this.showVolume();
    el.resume = button('item', 'Drive on', () => (this.ownMenu ? this.closeOwnMenu() : on.resume?.())); el.quit = button('item', 'Back to the garage', () => on.quit?.()); this.primary.menu = el.resume;
    const row = (label: string, ...kids: Child[]) => h('div', 'row', h('span', 'label', label), ...kids), cameraRow = row('Camera', this.cameraPick.el); cameraRow.hidden = !on.camera; cameraRow.classList.add('only-drive');
    part('menu', h('div', 'sheet', h('div', 'items', el.menuTitle, el.resume, el.quit), h('div', 'set', row('Picture', this.qualityPick.el), row('Sound', h('span', 'level', el.volume, el.volumeText)), cameraRow), h('div', 'list', h('p', 'label', 'Keys'), ...KEYS.map(([keys, label]) => h('p', '', keycaps(keys), h('span', '', label)))))); this.parts.menu.setAttribute('role', 'dialog'); this.parts.menu.setAttribute('aria-label', 'Menu');

    el.toast.setAttribute('role', 'status'); el.place.setAttribute('aria-live', 'polite'); root.append(...Object.values(this.parts), el.top, el.bottom, el.toast); for (const p of Object.values(this.parts)) p.inert = true;
    if (this.car) this.showCar(this.car); if (this.map) this.showMap(this.map);
  }

  /** The name in chrome for the title, and flat and small for the corner. */
  private badges() {
    const px = Math.min(2, devicePixelRatio || 1), rem = parseFloat(getComputedStyle(document.documentElement).fontSize), mark = wordmark({ tail: 4.2, rod: 0.12 }), { chrome, glint, line, ratio } = drawBadge(mark, Math.round(BADGE * rem * px));
    glint.className = 'glint'; this.el.badge.replaceChildren(chrome, glint); this.el.badge.style.setProperty('--line', String(line)); this.root.style.setProperty('--badge-end', (ratio * BADGE - 1).toFixed(2) + 'rem'); this.el.badge.setAttribute('role', 'img'); this.el.badge.setAttribute('aria-label', 'Chrome Hour');
    const little = wordmark({ tail: 1.1, rod: 0.115 }); for (const s of this.root.querySelectorAll('.small')) { const c = drawBadge(little, Math.round(2.9 * rem * px), true).chrome; s.replaceChildren(c); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'Chrome Hour'); }
  }

  /** The dial: a long shallow ribbon like the one behind a 1959 steering wheel. */
  private dial() {
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), R = 760, half = 0.215, cx = 170, cy = R + 30, p = (t: number, r: number) => { const a = -Math.PI / 2 + (t * 2 - 1) * half; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r].map((v) => v.toFixed(2)).join(' '); };
    const add = (tag: string, cls: string, o: Record<string, string>, text?: string) => { const e = document.createElementNS(ns, tag); e.setAttribute('class', cls); for (const k in o) e.setAttribute(k, o[k]); if (text) e.textContent = text; svg.append(e); return e; };
    svg.setAttribute('viewBox', '0 0 340 56'); svg.setAttribute('class', 'dial'); svg.setAttribute('aria-hidden', 'true');
    const n = DIAL.to / DIAL.fine; let fine = '', long = ''; for (let i = 0; i <= n; i++) { const ten = (i * DIAL.fine) % DIAL.every === 0; if (ten) long += `M${p(i / n, R + 2)}L${p(i / n, R + 10)}`; else fine += `M${p(i / n, R + 2)}L${p(i / n, R + 5)}`; }
    add('path', 'fine', { d: fine }); add('path', 'long', { d: long }); for (let v = 0; v <= DIAL.to; v += DIAL.every) { const [x, y] = p(v / DIAL.to, R + 15).split(' '); add('text', 'n', { x, y, 'text-anchor': 'middle' }, String(v)); }
    const arc = `M${p(0, R)}A${R} ${R} 0 0 1 ${p(1, R)}`; add('path', 'rail', { d: arc }); const run = add('path', 'run', { d: arc, pathLength: '1' }) as SVGPathElement; this.el.run = run; add('path', 'rail', { d: `M${p(0, R - 5)}A${R - 5} ${R - 5} 0 0 1 ${p(1, R - 5)}` });
    const needle = document.createElementNS(ns, 'g'), stick = document.createElementNS(ns, 'path'); stick.setAttribute('d', `M${cx} ${cy - R - 8}V${cy - R + 9}`); needle.setAttribute('class', 'needle'); needle.append(stick); svg.append(needle); this.el.needle = needle as SVGGElement;
    this.turnNeedle = (t) => { needle.setAttribute('transform', `rotate(${(((t * 2 - 1) * half * 180) / Math.PI).toFixed(3)} ${cx} ${cy})`); run.setAttribute('stroke-dasharray', `${t.toFixed(4)} 2`); }; this.turnNeedle(0); return svg;
  }
  private turnNeedle: (t: number) => void = () => {};

  private nextCar(by: number) { const same = this.data.cars.filter((c) => c.category === this.car.category); this.showCar(same[(same.indexOf(this.car) + by + same.length) % same.length], true); }
  private showCar(car: CarEntry, tell = false) {
    const { el } = this; this.car = car; say(el.year, String(car.year)); say(el.name, car.name); say(el.line, car.line); el.facts.replaceChildren(...car.facts.slice(0, 4).map((f) => h('div', '', h('dt', 'label', f.label), h('dd', '', f.value)))); this.tabs.set(car.category);
    const names = Object.fromEntries(car.paints.map((p) => [p.id, p.name])), next = new Choice('paints', 'Paint', car.paints.map((p) => ({ id: p.id, label: p.name, face: drawChip(p.swatch, 144, 84, p.second) })), (id) => { say(el.paintName, names[id]); this.on.paint?.(id); });
    this.choices[this.choices.indexOf(this.paints)] = next; this.paints = next; this.parts.garage?.querySelector('.slot')?.replaceChildren(next.el);
    const fins = this.views?.items.get('fins'); if (fins) say(fins, car.views?.labels?.fins ?? 'Fins');
    const first = old('paint', ''), id = names[first] ? first : car.paints[0]?.id; if (id) { next.set(id); say(el.paintName, names[id]); }
    // More than one car in a category: a quiet row of names above the button.
    const same = this.data.cars.filter((c) => c.category === car.category); this.cars.replaceChildren(...(same.length < 2 ? [] : same.map((c) => { const b = button(c === car ? 'plain now' : 'plain', c.name, () => this.showCar(c, true)); return b; })));
    // And two arrows beside the name, which nobody can miss.
    const at = same.indexOf(car), [back, count, on] = this.other.children; this.other.hidden = same.length < 2; say(count, `${at + 1} / ${same.length}`);
    for (const [b, by, word] of [[back, -1, 'Previous'], [on, 1, 'Next']] as const) b.setAttribute('aria-label', `${word} car: ${same[(at + by + same.length) % same.length].name}`);
    if (tell) this.on.car?.(car.id);
  }
  private plan: Plan | null = null;
  private showMap(map: MapEntry) { const { el } = this; this.map = map; this.mapPick.set(map.id); say(el.mapName, map.name); say(el.mapPlace, map.place); say(el.mapLine, map.line); say(el.loadName, map.name); this.plan = PLANS[map.id]?.() ?? null; el.plan.replaceChildren(...(this.plan ? [this.plan.svg] : [])); this.paintPicture(); }

  // ---- screens ----

  title() { this.go('title'); }
  garage() { this.views.set('whole'); this.go('garage'); }
  maps() { this.plan?.light(0); this.go('maps'); this.paintPicture(); }
  loading(share: number, label: string) { const s = Math.min(1, Math.max(0, share)); this.el.fill.style.transform = `scaleX(${s})`; this.plan?.light(s); say(this.el.loadLabel, label); say(this.el.loadShare, String(Math.round(s * 100))); this.go('loading'); }
  problem(title: string, text: string) { say(this.el.problemTitle, title); say(this.el.problemText, text); this.go('problem'); }

  private pictures = new Map<string, HTMLElement>();
  /** The big picture behind a city's name. A canvas may go on being drawn to. */
  mapPicture(id: string, picture: string | HTMLCanvasElement) {
    let e: HTMLElement; if (typeof picture === 'string') { const i = h('img'); i.src = picture; i.alt = ''; e = i; } else e = picture; this.pictures.set(id, e); this.paintPicture();
    const slot = this.mapPick.items.get(id)?.querySelector('i'); if (slot && typeof picture === 'string') slot.style.backgroundImage = `url("${picture}")`; else if (slot && e instanceof HTMLCanvasElement) slot.style.backgroundImage = `url("${e.toDataURL('image/jpeg', 0.8)}")`;
  }
  private paintPicture() { const e = this.pictures.get(this.map.id); this.root.classList.toggle('has-picture', !!e); if (e && this.el.picture.firstChild !== e) this.el.picture.replaceChildren(e); }

  private go(screen: Screen) {
    if (this.screen === screen) return; const was = this.screen; this.screen = screen; this.root.dataset.screen = screen; if (this.ownMenu) this.closeOwnMenu();
    if (screen === 'hud') { this.quiet = new Quiet(); this.at = performance.now(); if (was === 'loading') this.tips = new Tips(); }
    for (const [k, p] of Object.entries(this.parts)) if (k !== 'menu' && k !== 'photo') p.inert = k !== screen || this.over === 'menu';
    if (this.over !== 'menu') this.focus(this.primary[screen]);
  }
  private focus(e: HTMLElement | null | undefined) { if (e) e.focus({ preventScroll: true }); else if (document.activeElement instanceof HTMLElement && this.root.contains(document.activeElement)) document.activeElement.blur(); }

  menu(on: boolean) { if (on) { this.ownMenu = false; this.openMenu(true); } else if (!this.ownMenu) this.setOver('menu', false); }
  photo(on: boolean) { this.setOver('photo', on); }
  cinema(on: boolean) { this.root.classList.toggle('cinema', on); this.cameraPick.set(on ? 'cinema' : this.lastCamera); }
  /** Tells the menu what is set now, if it was not set here. */
  settings(now: { quality?: Quality; volume?: number; camera?: string; paint?: string }) { const tin = this.car?.paints.find((p) => p.id === now.paint); if (tin) { this.paints.set(tin.id); say(this.el.paintName, tin.name); } if (now.quality) this.qualityPick.set(now.quality); if (now.volume !== undefined) { this.el.volume.value = String(Math.round(now.volume * 100)); this.showVolume(); } if (now.camera) this.cameraPick.set(now.camera); }

  private openOwnMenu() { this.ownMenu = true; this.openMenu(false); }
  private closeOwnMenu() { this.ownMenu = false; this.setOver('menu', false); }
  private openMenu(driving: boolean) { const { el } = this; this.root.classList.toggle('driving', driving); el.quit.hidden = !driving; say(el.resume, driving ? 'Drive on' : 'Back'); say(el.menuTitle, driving ? 'Paused' : 'Settings'); this.setOver('menu', true); }
  private setOver(what: 'menu' | 'photo', on: boolean) {
    if ((this.over === what) === on) return; if (on && what === 'menu') this.back = document.activeElement as HTMLElement | null; this.over = on ? what : null; if (on) this.root.dataset.over = what; else delete this.root.dataset.over;
    this.parts.menu.inert = this.over !== 'menu'; for (const [k, p] of Object.entries(this.parts)) if (k !== 'menu' && k !== 'photo') p.inert = k !== this.screen || this.over === 'menu';
    if (this.over === 'menu') this.focus(this.primary.menu); else if (what === 'menu') this.focus(this.screen === 'hud' ? null : this.back ?? this.primary[this.screen]); this.quiet.stir();
  }
  private showVolume() { const v = Number(this.el.volume.value); this.el.volume.style.setProperty('--v', String(v / 100)); say(this.el.volumeText, v ? String(v) : 'Off'); }

  toast(text: string) { const t = this.el.toast; say(t, text); t.classList.add('on'); clearTimeout(this.toastTimer); this.toastTimer = window.setTimeout(() => t.classList.remove('on'), 2600); }

  // ---- the drive ----

  private lastCamera = 'chase'; private shownPlace = ''; private shownKmh = -1; private gear: string | number = ''; private stick = -1; private tipCount = -1; private needle = 0;
  /** Call it every frame: it only touches the page when something changed. */
  hud(s: HudState) {
    if (this.screen !== 'hud') this.go('hud'); const { el, root } = this, now = performance.now(), dt = Math.min(0.1, (now - this.at) / 1000); this.at = now;
    const camera = s.camera ?? '', label = s.lights === false ? 'Lights off' : camera ? (CAMERAS.find(([id]) => id === camera)?.[1] ?? camera) + ' camera' : '';
    if (camera && camera !== this.lastCamera && !s.cinema) { this.lastCamera = camera; this.cameraPick.set(camera); }
    const awake = this.quiet.update(dt, s.kmh, [s.place, camera, s.cinema, s.lights, s.hint].join()); root.classList.toggle('silent', !awake); this.tips.update(dt);
    this.needle += (needleAt(s.kmh) - this.needle) * Math.min(1, dt * 9); if (awake) this.turnNeedle(this.needle);
    const k = Math.round(Math.abs(s.kmh)); if (k !== this.shownKmh) { this.shownKmh = k; say(el.kmh, String(k)); }
    const stick = s.stick ?? 0; if (stick !== this.stick) { this.stick = stick; this.gear = ''; el.quadrant.replaceChildren(...gearRow(stick).map((g) => h('span', '', g))); }
    if (s.gear !== this.gear) { this.gear = s.gear; const { lit, step } = gearShown(s.gear, stick); for (const c of el.quadrant.children) { const on = c.firstChild!.textContent === lit; c.classList.toggle('on', on); c.querySelector('i')?.remove(); if (on && step) c.append(h('i', '', step)); } }
    if (s.place !== this.shownPlace) { this.shownPlace = s.place; el.place.classList.remove('on'); clearTimeout(this.placeTimer); if (s.place) this.placeTimer = window.setTimeout(() => { say(el.place, s.place); el.place.classList.add('on'); }, 420); }
    say(el.camera, label); say(el.hint, s.hint ?? ''); el.hint.classList.toggle('on', !!s.hint);
    const tips = this.tips.shown; if (tips.length !== this.tipCount) { this.tipCount = tips.length; el.tips.replaceChildren(...tips.map((t) => h('span', 'tip', keycaps(t.keys), t.label))); } if (tips.length && !root.classList.contains('cinema')) this.quiet.stir(0.5);
  }
  private bars() { this.root.style.setProperty('--bar', filmBar(this.host.clientWidth || innerWidth, this.host.clientHeight || innerHeight) + 'px'); }

  // ---- keys and mouse ----

  private pointer = (e: PointerEvent) => { this.root.dataset.input = 'mouse'; if (this.screen === 'title' && !this.over) { e.stopPropagation(); this.on.ready?.(); } this.quiet.stir(); };
  private moved = () => { if (this.root.dataset.input !== 'mouse') this.root.dataset.input = 'mouse'; };
  private stops(): HTMLElement[] { const p = this.over === 'menu' ? this.parts.menu : this.screen === 'opening' ? null : this.parts[this.screen]; return p ? [...p.querySelectorAll<HTMLElement>('button, input')].filter((e) => e.offsetParent !== null) : []; }

  /** Runs before anybody else hears the key, and keeps to itself what it used: the car must not hear the arrows of a menu. */
  private key = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return; const { screen, over, on } = this, mine = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (screen === 'hud' && !over) { if (this.tips.press(e.code) || !WAYS[e.key]) this.quiet.stir(); if (e.key === 'Escape' && on.menu && !e.repeat) { mine(); on.menu(); } return; }
    if (over === 'photo' || screen === 'loading' || screen === 'problem' || screen === 'opening') return;
    if (screen === 'title' && !over) { if (['Shift', 'CapsLock', 'Tab'].includes(e.key) || e.repeat) return; mine(); this.root.dataset.input = 'keys'; on.ready?.(); return; }
    if (e.key === 'Tab') { this.root.dataset.input = 'keys'; return; }
    if (e.key === 'Escape') { mine(); if (e.repeat) return; if (over === 'menu') this.el.resume.click(); else if (screen === 'maps') on.toGarage?.(); else if (screen === 'garage') this.openOwnMenu(); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.stopImmediatePropagation(); if (e.repeat) e.preventDefault(); if (!this.root.contains(document.activeElement)) { e.preventDefault(); this.focus(this.primary[over ?? screen]); } this.root.dataset.input = 'keys'; return; }
    const way = WAYS[e.key]; if (!way) return; this.root.dataset.input = 'keys';
    const here = document.activeElement as HTMLElement, stops = this.stops(); if (here instanceof HTMLInputElement && (way === 'left' || way === 'right')) { e.stopImmediatePropagation(); return; } mine();
    const boxes = stops.map((s): Stop => { const r = s.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, group: s.dataset.group, chosen: s.getAttribute('aria-checked') === 'true' }; }), from = stops.indexOf(here), to = from < 0 ? stops.indexOf(this.primary[over ?? screen]) : nextStop(boxes, from, way), next = stops[to];
    if (!next || next === here) return; next.focus({ preventScroll: true }); const c = next.dataset.group && this.choices.find((x) => x.idOf(next) !== null); if (c && c.follows) c.set(c.idOf(next)!, true);
  };
}
