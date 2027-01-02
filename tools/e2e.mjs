// Plays Chrome Hour from the outside, in a real Chrome with the real GPU, real keys and a real mouse, and says what is broken.
//   node tools/e2e.mjs                 every journey, one after another
//   node tools/e2e.mjs start drive     only these
// Needs `npm run dev` running (port 5200, or PORT=...). Each journey is its own browser and about a minute long.
// Pictures go to shots/e2e/<journey>/. Ends with 1 when anything failed.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { openBrowser, pause, PORT } from './browser.mjs';

/** Noise that is known and does no harm. Everything else on the console is a fault. Say why. */
const HARMLESS = [];
/** Limits, in one place. */
const PACE = { median: 17.5, late: 34, share: 0.01 };

// ---- in the page ----

/** Runs before the page does: helpers for the tests, and a watch over every frame. */
const KIT = `window.qa = {
  rejected: [], bad: [],
  wait: (ms) => new Promise((ok) => setTimeout(ok, ms)),
  async until(test, ms = 20000) { const t0 = performance.now(); while (!test()) { if (performance.now() - t0 > ms) return false; await qa.wait(30); } return Math.round(performance.now() - t0) || 1; },
  frames: (n) => new Promise((ok) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : ok()); f(); }),
  shown(e) { for (let p = e; p instanceof Element; p = p.parentElement) { const s = getComputedStyle(p); if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) < 0.05) return false; } return true; },
  /** Where to click on what says this, and whether a click there really reaches it. */
  find(text) { const e = [...document.querySelectorAll('button')].find((b) => qa.shown(b) && !b.closest('[inert]') && new RegExp(text, 'i').test(b.getAttribute('aria-label') ?? b.textContent)); if (!e) return null; const r = e.getBoundingClientRect(), at = [r.x + r.width / 2, r.y + r.height / 2], hit = document.elementFromPoint(...at); return { at, reaches: !!hit && e.contains(hit) }; },
  /** Every piece of text that can be read now, with the box its letters fill. */
  words() {
    const out = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) { const text = n.textContent.trim(), e = n.parentElement; if (!text || !e || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(e.tagName) || !qa.shown(e)) continue; const r = document.createRange(); r.selectNodeContents(n); for (const b of r.getClientRects()) if (b.width > 1 && b.height > 1) { const lh = Math.min(b.height, parseFloat(getComputedStyle(e).fontSize) * (e instanceof SVGElement ? e.getScreenCTM().a : 1) * 1.15), y = b.y + (b.height - lh) / 2; out.push({ text: text.slice(0, 40), x: b.x, y, w: b.width, h: lh, e }); } }
    return out;
  },
  /** Text that leaves the window or is cut by its box, text on text, and text under a button that is not its own. */
  layout() {
    const w = qa.words(), W = innerWidth, H = innerHeight, faults = [];
    for (const a of w) { if (a.x < -1 || a.y < -1 || a.x + a.w > W + 1 || a.y + a.h > H + 1) faults.push('cut off by the window: "' + a.text + '" at ' + [a.x, a.y, a.x + a.w, a.y + a.h].map(Math.round)); for (let p = a.e; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (p.tagName !== 'svg' && !(p instanceof SVGElement) && s.overflow !== 'visible' && !p.classList.contains('ch')) { const r = p.getBoundingClientRect(); if (a.x + a.w > r.right + 1 || a.y + a.h > r.bottom + 2) faults.push('cut off by its box: "' + a.text + '"'); } } }
    const boxes = [...document.querySelectorAll('button')].filter((b) => qa.shown(b)).map((e) => { const r = e.getBoundingClientRect(); return { e, x: r.x, y: r.y, w: r.width, h: r.height, text: (e.getAttribute('aria-label') ?? e.textContent).trim() }; });
    const over = (a, b) => [Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)];
    for (let i = 0; i < w.length; i++) { for (let j = i + 1; j < w.length; j++) { const [x, y] = over(w[i], w[j]); if (x > 2 && y > 2) faults.push('text on text: "' + w[i].text + '" and "' + w[j].text + '" by ' + Math.round(x) + ' x ' + Math.round(y) + ' px'); } for (const b of boxes) if (!b.e.contains(w[i].e)) { const [x, y] = over(w[i], b); if (x > 2 && y > 2) faults.push('text under a button: "' + w[i].text + '" and [' + b.text + ']'); } }
    return [...new Set(faults)];
  },
  canvas() { const c = app.engine.renderer.domElement, r = c.getBoundingClientRect(), cam = (app.city && /drive|photo|menu/.test(app.mode) ? app.city.world : app.garage.world).camera; return { css: [r.width, r.height], drawn: [c.width, c.height], window: [innerWidth, innerHeight], lens: cam.aspect }; },
  counts() { const i = app.engine.renderer.info, m = i.memory, w = app.city?.world; return { draws: i.render.drawCalls, triangles: i.render.triangles, geometries: m.geometries, textures: m.textures, targets: m.renderTargets, programs: m.programs, uniforms: m.uniformBuffers, gpuMB: Math.round(m.total / 1048576), lamps: w?.lamps.all.length ?? 0, objects: (() => { let n = 0; w?.scene.traverse(() => n++); return n; })(), dom: document.querySelectorAll('*').length }; },
  car() { const s = app.drive.state; return { x: s.position.x, y: s.position.y, z: s.position.z, yaw: s.yaw, speed: s.speed, kmh: Math.abs(s.speed) * 3.6, reverse: s.reverse, steer: s.steer, gear: s.gear, camera: app.cam.mode, film: app.film, mode: app.mode }; },
  /** What stands on the street, as boxes, read from the same plan the city is built from. */
  async solids() {
    const [plan, layout, shape, rules] = await Promise.all([import('/src/city/plan.ts'), import('/src/city/street/layout.ts'), import('/src/drive/shape.ts'), import('/src/drive/solid.ts')]); const box = (kind, x, z, halfW, halfL = halfW, yaw = 0) => ({ kind, x, z, yaw, halfW, halfL });
    qa.plan = plan; qa.shape = shape; qa.rules = rules;
    qa.solid = [...plan.LOTS.map((l) => box('building', l.x, l.z, l.w / 2, l.d / 2)), ...plan.LAMPS.map((l) => box('street lamp', l.x, l.z, 0.12)), ...layout.POSTS.map((p) => box('signal post', p.x, p.z, 0.12)), ...layout.LEGS.map((l) => box('leg of the L', l.x, l.z, 0.25)), ...layout.THINGS.map((t) => box(t.kind, t.x, t.z, t.kind === 'tree' ? 0.2 : 0.18))];
  },
  /** Looks at every frame from now on: broken numbers, the ground, and how close the body comes to anything solid. */
  watch() {
    qa.seen = { frames: 0, kerb: 99, kerbAt: null, solid: 99, solidAt: null, cars: 99, carsAt: null, people: 99, top: 0, low: 0, high: 0, wheel: [99, -99] }; const S = qa.seen, b = { x: 0, z: 0, yaw: 0, halfW: 0, halfL: 0 };
    const ok = (what, ...n) => { if (n.some((v) => !Number.isFinite(v)) && qa.bad.length < 8) qa.bad.push(what + ' ' + n.join(',')); };
    const look = () => { if (qa.seen !== S) return; requestAnimationFrame(look); if (!app.city || !app.drive || app.mode !== 'drive') { const c = app.garage?.world.camera; if (c) ok('showroom camera', ...c.position.toArray(), ...c.quaternion.toArray()); return; }
      const s = app.drive.state, { world, car } = app.city, f = world.frame, c = world.camera; S.frames++;
      ok('car', ...s.position.toArray(), s.yaw, s.speed, s.steer, s.pitch, s.roll, s.heave, s.rpm, s.spin); ok('camera', ...c.position.toArray(), ...c.quaternion.toArray(), c.fov, c.aspect); ok('model', ...car.root.matrixWorld.elements);
      for (const [i, v] of f.vehicles.entries()) ok('vehicle ' + i, v.x, v.z, v.yaw, v.speed); for (const [i, v] of f.walkers.entries()) ok('walker ' + i, v.x, v.z, v.yaw, v.speed); ok('gpu time', app.gpu ?? 0); ok('ease', app.engine.ease);
      S.top = Math.max(S.top, Math.abs(s.speed) * 3.6); S.low = Math.min(S.low, s.position.y); S.high = Math.max(S.high, s.position.y);
      if (!qa.shape) return; qa.shape.footprint(car.size, s.position.x, s.position.z, s.yaw, b); const at = () => [s.position.x, s.position.z, s.yaw].map((v) => +v.toFixed(2));
      const k = qa.shape.boxKerb(b); if (k < S.kerb) { S.kerb = k; S.kerbAt = at(); }
      { const d = qa.rules.deepest(b); if (d < S.solid) { S.solid = d; S.solidAt = [qa.rules.met.box?.thing?.kind ?? qa.rules.met.what, ...at()]; } }
      for (const o of f.vehicles) if (Math.abs(o.x - b.x) + Math.abs(o.z - b.z) < 12) { const d = qa.shape.apart(b, o); if (d < S.cars) { S.cars = d; S.carsAt = at(); } } for (const p of f.walkers) S.people = Math.min(S.people, qa.shape.pointBox(p.x, p.z, b) - 0.2);
    }; look();
  },
};
addEventListener('unhandledrejection', (e) => qa.rejected.push(String(e.reason?.stack ?? e.reason)));`;

// ---- a journey ----

class Journey {
  passed = 0; failed = 0; notes = []; noise = []; t0 = Date.now(); marks = {};
  constructor(name, b) { this.name = name; this.b = b; this.dir = join('shots/e2e', name); }

  static async begin(name, o = {}) {
    const b = await openBrowser({ seconds: 170, ...o.browser, late: () => { console.log(`  FAIL  took longer than 170 s and was stopped`); process.exitCode = 1; b.close().then(() => process.exit(1)); } }), j = new Journey(name, b);
    rmSync(j.dir, { recursive: true, force: true }); mkdirSync(j.dir, { recursive: true }); console.log(`\n${name}`); j.t0 = Date.now();
    // Every way a page can complain.
    const add = (kind, text) => j.noise.push({ kind, text: text.replace(/\s+/g, ' ').slice(0, 400), at: ((Date.now() - j.t0) / 1000).toFixed(1) });
    b.on('Runtime.exceptionThrown', ({ exceptionDetails: e }) => add('exception', e.exception?.description ?? e.text));
    b.on('Runtime.consoleAPICalled', (p) => { if (['error', 'warning', 'assert'].includes(p.type)) add('console ' + p.type, p.args.map((a) => a.value ?? a.description ?? '').join(' ')); });
    b.on('Log.entryAdded', ({ entry: e }) => { if (['error', 'warning'].includes(e.level)) add('browser ' + e.level, `${e.text} ${e.url ?? ''}`); });
    const asked = new Map(); b.on('Network.requestWillBeSent', (p) => asked.set(p.requestId, p.request.url)); b.on('Network.loadingFailed', (p) => { if (!p.canceled) add('request', `${p.errorText} ${asked.get(p.requestId)}`); }); b.on('Network.responseReceived', (p) => { if (p.response.status >= 400) add('request', `${p.response.status} ${p.response.url}`); });
    b.on('Inspector.targetCrashed', () => add('exception', 'the page crashed'));
    await b.send('Log.enable'); await b.send('Network.enable'); await b.send('Page.addScriptToEvaluateOnNewDocument', { source: KIT + (o.before ?? '') });
    return j;
  }

  check(what, ok, more = '') { if (ok) this.passed++; else this.failed++; console.log(`  ${ok ? 'pass' : 'FAIL'}  ${what}${more !== '' ? `  (${more})` : ''}`); return !!ok; }
  note(text) { console.log(`        ${text}`); }
  /** The value of js in the page. An error there is a failure of the test. */
  async js(code) { const r = await this.b.run(code); if (r.error) throw new Error('in the page: ' + r.error.slice(0, 500)); return r.value; }
  until(test, ms) { return this.js(`return await qa.until(() => { try { return ${test}; } catch { return false; } }, ${ms ?? 20000})`); }
  async shot(name) { const data = await this.b.picture(), file = join(this.dir, name + '.jpg'); writeFileSync(file, data); return resolve(file); }
  /** Red, green, blue 0..255 of a part of the window, averaged into `cols` x `rows`. */
  async colours([x, y, width, height], cols = 1, rows = 1) {
    const png = (await this.b.picture({ format: 'png', clip: { x, y, width, height, scale: 1 } })).toString('base64');
    return this.js(`const i = await createImageBitmap(await (await fetch('data:image/png;base64,${png}')).blob()), c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, i.width, i.height).data, out = []; for (let r = 0; r < ${rows}; r++) for (let q = 0; q < ${cols}; q++) { const s = [0, 0, 0]; let n = 0; for (let y = Math.floor(r * i.height / ${rows}); y < Math.floor((r + 1) * i.height / ${rows}); y++) for (let x = Math.floor(q * i.width / ${cols}); x < Math.floor((q + 1) * i.width / ${cols}); x++) { const k = (y * i.width + x) * 4; s[0] += d[k]; s[1] += d[k + 1]; s[2] += d[k + 2]; n++; } out.push(s.map((v) => +(v / n).toFixed(2))); } return out;`);
  }
  /** Clicks a button with the mouse, as a hand would: it has to be there, and nothing may lie over it. */
  async click(text) { const say = JSON.stringify(text), quick = await this.until(`qa.find(${say})?.reaches`, 3000), f = await this.js(`return qa.find(${say})`); if (!f) throw new Error(`no button "${text}" on the screen`); if (!quick) this.check(`button "${text}" can be clicked`, false, 'something lies over it'); await this.b.click(f.at); return f; }
  /** Everything that could pile up, after a sweep of the rubbish. */
  async counts(list, name) { await this.b.send('HeapProfiler.collectGarbage'); await this.b.send('HeapProfiler.collectGarbage'); const heap = (await this.b.send('Runtime.getHeapUsage')).result.usedSize, c = await this.js('await qa.frames(3); return qa.counts()'); list.push({ name, ...c, heapMB: +(heap / 1048576).toFixed(1) }); this.note(`${name}: ${Object.entries(list.at(-1)).slice(1).map(([k, v]) => `${k} ${v}`).join(', ')}`); }
  /** Steps six frames one by one and looks how much each 20 x 20 spot of a 1600 x 900 window changes between two of them. */
  async flicker(name) {
    // The resolution stays as it is meanwhile: a step of it changes everything at once, and says how busy the computer is, not how calm the picture is.
    await this.js('app.held = true; app.engine.ease = 1; app.pace.update = () => 1; for (let i = 0; i < 90; i++) { app.frame(1 / 60); await qa.frames(1); }'); let was = null, most = 0, at = ''; const spots = new Set();
    for (let i = 0; i < 6; i++) { await this.js('app.frame(1 / 60); await qa.frames(2)'); if (i > 3) await this.shot(`${name}-${i - 3}`); const c = await this.colours([0, 0, 1600, 900], 80, 45); if (was) c.forEach((v, k) => { const d = Math.max(...v.map((x, q) => Math.abs(x - was[k][q]))); if (d > 6) spots.add(k); if (d > most) { most = d; at = `${(k % 80) * 20 + 10}, ${Math.floor(k / 80) * 20 + 10}`; } }); was = c; }
    await this.js('app.held = false; delete app.pace.update'); return { most, at, count: spots.size };
  }
  async loud(kinds = /./) { const extra = await this.js('return window.qa?.rejected ?? []').catch(() => []); return [...this.noise, ...extra.map((text) => ({ kind: 'rejection', text }))].filter((n) => kinds.test(n.kind) && !HARMLESS.some((h) => h.match.test(n.text))); }

  async open() { await this.b.goto('/'); for (let i = 0; i < 400; i++) { const r = await this.b.run('return window.ready ? "ready" : window.failed'); if (r.value === 'ready') { this.marks.open = Date.now() - this.t0; return; } if (r.value) throw new Error('the page failed: ' + r.value); await pause(100); } throw new Error('the page was not ready after 40 s'); }
  /** From the title to the wheel. */
  async toCity() { await this.b.press('Enter'); await this.until(`app.mode === 'garage'`); await this.click('choose a road'); await this.until(`app.mode === 'maps'`); return this.drive(); }
  async drive() { await this.click('^drive$'); await pause(100); const ms = await this.until(`app.mode === 'drive' || app.mode === 'problem'`, 90000); const mode = await this.js('return app.mode'); if (mode !== 'drive') throw new Error('the city did not open: ' + mode); return ms; }

  async end() {
    // An exception is a fault wherever it happens. Warnings are the business of `quiet`, but are never hidden.
    const hard = await this.loud(/exception|rejection/); if (this.name !== 'quiet') { this.check('no exception and no unhandled rejection', !hard.length, hard.map((n) => n.text).slice(0, 2).join(' | ')); const soft = (await this.loud()).filter((n) => !hard.includes(n)); for (const text of new Set(soft.map((n) => `${n.kind}: ${n.text.slice(0, 220)}`))) this.note('also heard, ' + text); }
    await this.b.close(); console.log(`  ${this.failed ? 'FAILED' : 'passed'}: ${this.passed} checks passed, ${this.failed} failed, ${((Date.now() - this.t0) / 1000).toFixed(0)} s`);
  }
}
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), fix = (v, n = 1) => Number(v).toFixed(n);

// ---- the journeys ----

const JOURNEYS = {
  async start(j) {
    const { b } = j; await j.open(); j.check('the title is there', (await j.js('return app.mode')) === 'title', `${fix(j.marks.open / 1000)} s after opening`); await pause(2500); await j.shot('title');
    await b.press('Enter'); j.check('a key leads into the garage', await j.until(`app.mode === 'garage'`, 2000)); await pause(3000); await j.shot('garage');
    // The same again with the mouse: a new visit, clicked open.
    await j.open(); await pause(300); await b.click([800, 420]); j.check('a click leads into the garage', await j.until(`app.mode === 'garage'`, 2000)); await pause(5500);

    // Paint. The clock stands still meanwhile, so that nothing but the paint can change the picture.
    const paints = await j.js(`return [...document.querySelectorAll('.paints button')].map((p) => p.getAttribute('aria-label'))`); j.check('five paints', paints.length === 5, paints.join(', '));
    const part = [480, 260, 620, 230], look = async () => { await j.js('app.held = true; await qa.frames(2); for (let i = 0; i < 24; i++) { app.frame(0); await qa.frames(1); }'); return j.colours(part, 6, 3); }, gap = (p, q) => p.reduce((s, v, i) => s + far(v, q[i]), 0) / p.length;
    const still = gap(await look(), await look()), seen = [];
    for (const name of paints) { await j.click(`^${name}$`); seen.push({ name, look: await look(), says: await j.js(`return document.querySelector('.paint-name').textContent`), kept: await j.js(`return localStorage.getItem('chrome-hour.paint')`) }); await j.shot('paint-' + name.toLowerCase().replace(/\W+/g, '-')); }
    let least = Infinity, pair = ''; seen.forEach((p, i) => seen.slice(i + 1).forEach((q) => { const d = gap(p.look, q.look); if (d < least) { least = d; pair = `${p.name} / ${q.name}`; } }));
    j.check('every paint changes the car', least > Math.max(2, still * 4), `closest pair ${pair}: ${fix(least)} of 255, without a change ${fix(still, 2)}`);
    j.check('the name of the paint follows', seen.every((s) => s.says === s.name), seen.map((s) => s.says).join(', ')); await j.click(`^${paints[0]}$`); await j.js('app.held = false');

    // Views: each stands somewhere else, comes to rest and is a picture.
    const views = ['Front', 'Fins', 'Wheel', 'Cabin', 'Whole car'], places = [];
    for (const v of views) { await j.click(`^${v}$`); await pause(2500); places.push(await j.js(`const c = app.garage.world.camera; return { view: app.showroom.view, at: c.position.toArray(), fov: c.fov }`)); await j.shot('view-' + v.toLowerCase().replace(' ', '-')); const c = await j.colours([200, 100, 1000, 480], 8, 4), bright = c.flat().reduce((x, y) => x + y) / c.length / 3; if (bright < 4) j.check(`view ${v} shows something`, false, `brightness ${fix(bright)} of 255`); }
    let near = Infinity; places.forEach((p, i) => places.slice(i + 1).forEach((q) => { near = Math.min(near, far(p.at, q.at)); })); j.check('five views stand in five places', near > 0.7 && new Set(places.map((p) => p.view)).size === 5, `closest two ${fix(near)} m apart: ${places.map((p) => p.view).join(', ')}`);
    await b.press('ArrowUp'); await b.press('ArrowUp'); await pause(200); j.check('arrows walk the screen too', await j.js(`return document.activeElement?.tagName === 'BUTTON' && document.activeElement.matches('.ch button')`), await j.js(`return document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent`));

    const was = await j.js('return app.garage.world.camera.position.toArray()'); await b.drag([700, 400], [980, 380]); await pause(300); const turned = await j.js('return app.garage.world.camera.position.toArray()'); j.check('the mouse turns the view', far(was, turned) > 0.5, `camera moved ${fix(far(was, turned), 2)} m`);
    await j.click('choose a road'); j.check('the map screen opens', await j.until(`app.mode === 'maps'`, 2000)); await pause(1700); await j.shot('maps'); j.check('the map has its name, its place and its plan', await j.js(`const t = document.querySelector('.maps').innerText; return /midnight city/i.test(t) && /new york/i.test(t) && document.querySelector('.plan svg').getBoundingClientRect().height > 200`));
    await j.click('back to the garage'); j.check('Back returns to the garage', await j.until(`app.mode === 'garage' && document.querySelector('.ch').dataset.screen === 'garage'`, 2000)); await j.click('choose a road'); await j.until(`app.mode === 'maps'`); await b.press('Escape'); j.check('so does Escape', await j.until(`app.mode === 'garage'`, 2000));
  },

  async drive(j) {
    const { b } = j; await j.open(); const ms = await j.toCity(); j.check('the city opens', true, `${fix(ms / 1000)} s`); await j.js('await qa.solids(); qa.watch()'); await pause(700);
    const car = () => j.js('return qa.car()'), put = (x, z, yaw) => j.js(`app.drive.reset(${x}, ${z}, ${yaw}); await qa.frames(3)`), seen = () => j.js('return qa.seen');
    let a = await car(); await b.press('w', 3000); let c = await car(); j.check('W drives off, forwards', c.speed > 5 && c.z < a.z - 6, `${fix(c.kmh)} km/h after 3 s, ${fix(a.z - c.z)} m`);
    await b.keyDown('s'); const t0 = Date.now(); await j.until('app.drive.state.speed < 0.05', 6000); const halt = Date.now() - t0, stopped = await car(); await pause(1800); const back = await car(); await b.keyUp('s'); j.check('S brakes to a stop', halt < 5000, `${fix(halt / 1000)} s from ${fix(c.kmh)} km/h`); j.check('and then reverses', back.speed < -0.4 && back.reverse && back.z > stopped.z, `${fix(back.speed * 3.6)} km/h`);

    // Left is left: seen by the car, and seen by the driver behind it.
    await put(-60, 60, 0); for (const [key, sign, name] of [['a', 1, 'left'], ['d', -1, 'right']]) { await put(-60 - sign * 3, 60, 0); await b.keyDown('w'); await pause(1000); await b.keyDown(key); await pause(900); const s = await car(), side = await j.js(`const c = app.city.world.camera, p = app.drive.state, v = c.position.clone().set(p.position.x - Math.sin(p.yaw) * 20, 0.8, p.position.z - Math.cos(p.yaw) * 20).project(c); return v.x`); await b.keyUp(key); await b.keyUp('w'); j.check(`${key.toUpperCase()} steers ${name}`, Math.sign(s.yaw) === sign && Math.abs(s.yaw) > 0.03 && Math.sign(-side) === sign, `turned ${fix(s.yaw * 57.3)}°, its nose points ${side < 0 ? 'left' : 'right'} on the screen`); }

    // Space: from a roll to a stop, and then it stays.
    await put(-58.2, 100, 0); await b.press('w', 2600); const roll = await car(); await b.keyDown(' '); const held = await j.until('Math.abs(app.drive.state.speed) < 0.02', 9000), at = await car(); await pause(900); const still = await car(); j.check('Space stops the car and holds it', held && Math.abs(still.z - at.z) < 0.02, `from ${fix(roll.kmh)} km/h in ${fix(held / 1000)} s, then moved ${fix(Math.abs(still.z - at.z), 3)} m`);
    const wheels0 = await j.js('return app.drive.state.spinRear - app.drive.state.spin'); await b.keyDown('w'); await pause(1500); const against = await car(), spun = (await j.js('return app.drive.state.spinRear - app.drive.state.spin')) - wheels0; await j.shot('burnout'); j.check('Space and W together spin the wheels on the spot', spun > 15 && Math.abs(against.kmh) < 15, `${fix(spun / 6.283)} turns, ${fix(against.kmh)} km/h`);
    await b.keyDown('a'); await pause(2600); const round = await car(); await j.shot('circle'); await b.keyUp('a'); await b.keyUp('w'); await b.keyUp(' '); j.check('and with A it turns on the spot', round.yaw - against.yaw > 1, `${fix((round.yaw - against.yaw) * 57.3, 0)}° in 2.6 s`);
    await put(-60, 60, 0); await b.press('w', 2600); await b.keyDown('a'); await b.keyDown(' '); await pause(500); const tail = await j.js('return app.drive.state.slide'); await j.shot('slide'); await b.keyUp(' '); await b.keyUp('a'); j.check('Space in a bend throws the tail out', Math.abs(tail) > 1.5, `${fix(tail)} m/s sideways`);

    // Straight at things, full throttle, for as long as it takes: nothing brakes it, and whatever is solid stays outside the body.
    const spots = await j.js(`const { SPOTS, kerbAt, LOTS } = qa.plan, out = [], free = (o, k) => !SPOTS.some((s) => s.taken && Math.abs((s.x - o.x) * k.nz - (s.z - o.z) * k.nx) < 5.2 && Math.hypot(s.x - o.x, s.z - o.z) < 9);
      const face = (kind, o, k) => ({ kind, x: o.x + k.nx * (7.5 - k.d), z: o.z + k.nz * (7.5 - k.d), yaw: Math.atan2(k.nx, k.nz) });
      for (const kind of ['street lamp', 'hydrant', 'tree', 'signal post', 'leg of the L']) { const o = qa.solid.find((o) => { if (o.kind !== kind) return false; const k = kerbAt(o.x, o.z); return k.d > -1.4 && free(o, k); }); out.push(o ? face(kind, o, kerbAt(o.x, o.z)) : { kind }); }
      const p = SPOTS.find((s) => s.taken && Math.abs(s.x + 60) < 12 && s.z < -20); out.push({ kind: 'parked car', x: p.x > -60 ? p.x - 7.5 : p.x + 7.5, z: p.z, yaw: p.x > -60 ? -Math.PI / 2 : Math.PI / 2 }, { kind: 'corner house', x: -63, z: -119, yaw: 2.2 }); return out`);
    let hits = 0; for (const p of spots) { if (p.x === undefined) { j.note(`found no ${p.kind} without a parked car before it`); continue; } await put(p.x, p.z, p.yaw); const bangs = await j.js('return app.drive.state.bang.n'); await b.press('w', 2400); const s = await car(), hit = await j.js('const g = app.drive.state.bang; return { n: g.n, what: g.what, force: g.force }'); hits += hit.n - bangs; await j.shot('against-' + p.kind.replace(/ /g, '-')); j.note(`straight at a ${p.kind}: from ${fix(p.x)}, ${fix(p.z)} to ${fix(s.x)}, ${fix(s.z)}, ${fix(s.kmh)} km/h left, last blow: ${hit.what} ${fix(hit.force)}`); }
    const s = await seen(), where = (l) => (l ? l.join(' ') : '-'); j.check('it runs into them', hits >= spots.filter((p) => p.x !== undefined).length, `${hits} blows`); j.check('it can leave the road', s.kerb < -0.5, `${fix(-s.kerb)} m past the kerb at ${where(s.kerbAt)}`); j.check('never into a building, lamp, tree or prop', s.solid > -0.06, `closest ${fix(s.solid, 3)} m: ${where(s.solidAt)}`); j.check('never into another car', s.cars > -0.06, `closest ${fix(s.cars, 3)} m at ${where(s.carsAt)}`);

    // The top speed, on the longest straight.
    await put(-58.2, 225, 0); await j.js('qa.watch()'); await b.press('w', 8000); const fast = await seen(), end = await car(); j.check('is quick, and no quicker than the Cadillac may be', fast.top > 75 && fast.top < 111, `${fix(fast.top)} km/h`); if (end.kmh < 30) j.note(`ended at ${fix(end.kmh)} km/h at z ${fix(end.z)}: something was in the way`);
    const wheels = await j.js(`const T = app.city.car.root, v = T.position.clone(); T.updateMatrixWorld(true); let low = Infinity, n = 0; T.traverse((o) => { if (o.name !== 'tyre') return; n++; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) low = Math.min(low, v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).y); }); return { n, low, root: T.position.y }`);
    j.check('the car stays on the ground', fast.low >= 0 && fast.high < 0.2 && wheels.root < 0.2 && wheels.n === 4 && Math.abs(wheels.low) < 0.05, `height ${fast.low}..${fast.high}, ${wheels.n} tyres, the lowest rubber at ${fix(wheels.low * 1000)} mm`); const bad = await j.js('return qa.bad'); j.check('no broken numbers in any frame', !bad.length, bad.length ? bad.join(' | ') : `${fast.frames} frames`); await j.shot('fast');
  },

  /** The Long Road, as a player would do it: chosen on the map screen, driven, filmed, photographed, and left for the city. */
  async country(j) {
    const { b } = j; await j.open(); await b.press('Enter'); await j.until(`app.mode === 'garage'`); await j.click('choose a road'); await j.until(`app.mode === 'maps'`); await j.click('the long road'); await pause(900); j.check('the second map shows its name and its plan', await j.js(`return /the long road/i.test(document.querySelector('.maps').innerText) && document.querySelector('.plan svg').getBoundingClientRect().height > 200`)); await j.shot('maps');
    const ms = await j.drive(); j.check('the country opens', true, `${fix(ms / 1000)} s`); await pause(900); const car = () => j.js('return qa.car()'), lie = `const C = await import('/src/country/course.ts'), p = app.drive.state.position, n = C.nearest(p.x, p.z, { s: 0, d: 0, off: 0 }), h = app.city.roads.bed.height(p.x, p.z); return { s: n.s, d: n.d, off: p.y - h, y: p.y }`;
    const a = await car(), from = await j.js(lie); await j.shot('start'); await b.press('w', 3000); const c = await car(), to = await j.js(lie); j.check('W drives off along the road', c.speed > 4 && to.s > from.s + 5, `${fix(c.kmh)} km/h, ${fix(to.s - from.s)} m`); void a;
    await b.keyDown('w'); await b.press('d', 2600); await b.keyUp('w'); await pause(300); const out = await j.js(lie), grass = await j.js('return app.drive.state.loose'); j.check('the car may leave the road, and lies on the meadow', Math.abs(out.d) > 5.5 && grass > 0.5 && Math.abs(out.off) < 0.3, `${fix(out.d)} m from the middle, ${fix(out.off, 2)} m off the ground`); await j.shot('meadow');
    await b.press('r'); await pause(500); const back = await j.js(lie); j.check('R puts it back into its lane', Math.abs(Math.abs(back.d) - 1.75) < 0.3, `${fix(back.d, 2)} m from the middle`);
    const house = await j.js(`const S = await import('/src/country/sites.ts'), h = S.SITES.find((s) => s.id === 'barn'), y = h.yaw + Math.PI; app.drive.reset(h.x + Math.sin(y) * 20, h.z + Math.cos(y) * 20, y, 12); app.cam.cut = true; return [h.x, h.z]`); await b.press('w', 2600); const wall = await j.js(`const s = app.drive.state; return { far: Math.hypot(s.position.x - ${house[0]}, s.position.z - ${house[1]}), what: s.bang.what, n: s.bang.n }`); j.check('a barn stops it', wall.n > 0 && wall.what === 'wood' && wall.far > 7.5, `${fix(wall.far)} m from its middle`); await j.shot('barn');
    await j.js(`const C = await import('/src/country/course.ts'), p = C.at(4200); app.drive.reset(p.x + Math.cos(p.yaw) * 1.75, p.z - Math.sin(p.yaw) * 1.75, p.yaw, 10); app.cam.cut = true`); await pause(700); const hill = await j.js(lie); j.check('the car lies on the hill', Math.abs(hill.off) < 0.25 && hill.y > 20, `${fix(hill.y)} m up, ${fix(hill.off, 2)} m off the road`);
    for (const view of ['low', 'bonnet', 'cabin', 'chase']) { await b.press('c'); await pause(900); await j.shot('camera-' + view); }
    await b.press('k'); await pause(9000); const film = await j.js(lie), v = await car(); j.check('the film drives by itself', v.speed > 3 && Math.abs(film.d) < 3, `${fix(v.kmh)} km/h, ${fix(film.d, 2)} m from the middle`); await j.shot('film'); await b.press('k'); await pause(400);
    await b.press('p'); j.check('P takes a photo', await j.until(`app.mode === 'photo'`, 2000)); await pause(900); await j.shot('photo'); await b.press('p'); await j.until(`app.mode === 'drive'`, 2000); await b.press('Escape'); j.check('Escape opens the menu', await j.until(`app.mode === 'menu'`, 2000)); await pause(600); await j.shot('menu');
    await j.js(`app.go('garage')`); await pause(600); await j.click('choose a road'); await j.until(`app.mode === 'maps'`); await j.click('midnight city'); await pause(500); const city = await j.drive(); await pause(600); const s = await car(); j.check('the city opens after it, flat again', (await j.js('return app.drive.state.position.y')) === 0 && !!s, `${fix(city / 1000)} s`); await j.shot('city');
  },

  async modes(j) {
    const { b } = j; await j.open(); await j.toCity(); await j.js('await qa.solids(); qa.watch()'); await pause(1200);
    const state = () => j.js('return qa.car()'), eye = () => j.js('return app.city.world.camera.position.toArray()'), rounds = []; await j.counts(rounds, 'first drive');

    const seen = []; for (let i = 0; i < 4; i++) { seen.push({ mode: (await state()).camera, eye: await eye(), says: await j.js(`return document.querySelector('.hud .camera').textContent`) }); await j.shot('camera-' + seen[i].mode); await b.press('c'); await pause(500); }
    j.check('C walks through four cameras and back', new Set(seen.map((s) => s.mode)).size === 4 && (await state()).camera === seen[0].mode, seen.map((s) => s.says).join(', ')); j.check('each stands somewhere else', Math.min(far(seen[0].eye, seen[1].eye), far(seen[1].eye, seen[2].eye), far(seen[0].eye, seen[2].eye)) > 1);

    const from = await state(), e0 = await eye(); await b.press('k'); await pause(1500); await j.shot('cinema-1'); await pause(4500); const film = await state(); await j.shot('cinema-2'); j.check('K hands over: the car drives itself', film.film && Math.hypot(film.x - from.x, film.z - from.z) > 5, `${fix(Math.hypot(film.x - from.x, film.z - from.z))} m in 6 s, shot "${await j.js('return app.cinema.take?.shot')}"`); j.check('and is filmed from elsewhere', far(e0, await eye()) > 2);
    await b.press('k'); await pause(400); j.check('K gives it back', !(await state()).film && (await state()).mode === 'drive');

    // Photo: the world stands still, so whatever still changes from one frame to the next is flicker.
    await b.press('p'); await j.until(`app.mode === 'photo'`, 1000); await pause(700); const t = await j.js('return app.city.world.frame.t'), p0 = await eye(), c0 = await state(); await j.shot('photo');
    await b.drag([800, 450], [1100, 400]); await pause(250); const p1 = await eye(); await b.wheel([800, 450], 400); await pause(300); const p2 = await eye(), c1 = await state(), dist = (p) => far(p, [c1.x, 0.75, c1.z]); await j.shot('photo-turned');
    j.check('P stops the world', (await j.js('return app.city.world.frame.t')) === t && c0.x === c1.x && c0.z === c1.z); j.check('the mouse walks round the car', far(p0, p1) > 1, `${fix(far(p0, p1))} m`); j.check('the wheel steps back', dist(p2) > dist(p1) + 0.5, `${fix(dist(p1))} to ${fix(dist(p2))} m`); j.check('the dashboard is gone', await j.js(`return !qa.shown(document.querySelector('.kmh'))`));
    const worst = await j.flicker('photo-still'); j.check('nothing flickers in a still picture', worst.most < 12, `worst spot changes by ${fix(worst.most)} of 255 at ${worst.at}, ${worst.count} of 3600 spots by more than 6`);
    await b.press('p'); j.check('P drives on', await j.until(`app.mode === 'drive'`, 1000)); await pause(300);

    const road = async () => { await j.js('app.held = true; for (let i = 0; i < 24; i++) { app.frame(0); await qa.frames(1); }'); return (await j.colours([0, 440, 1600, 400], 40, 10)).map((c) => (c[0] + c[1] + c[2]) / 3); }, lit = await road(); await b.press('l'); const dark = await road(); await j.shot('lights-off'); const says = await j.js(`return document.querySelector('.hud .camera').textContent`); await b.press('l'); await j.js('app.held = false'); const drop = lit.map((v, i) => v - dark[i]), most = Math.max(...drop), at = drop.indexOf(most), less = drop.filter((d) => d > 4).length; j.check('L turns the headlamps off', most > 10 && less > 8 && /lights off/i.test(says), `the road gets darker in ${less} of 400 spots, most at ${(at % 40) * 40}, ${440 + Math.floor(at / 40) * 40}: ${fix(lit[at])} to ${fix(dark[at])} of 255; says "${says}"`);
    const horn = `const m = app.sound.made, c = app.sound.ctx, a = qa.ear ??= (() => { const a = c.createAnalyser(); a.fftSize = 8192; a.smoothingTimeConstant = 0; m.master.connect(a); return a; })(); await qa.wait(420); const d = new Float32Array(a.frequencyBinCount); a.getFloatFrequencyData(d); // Between 600 and 1600 Hz, where the horn is and the engine is not.
      let sum = 0; for (let i = Math.floor(600 / c.sampleRate * 8192); i < 1600 / c.sampleRate * 8192; i++) sum += 10 ** (d[i] / 10); return { state: c.state, level: 10 * Math.log10(sum) }`, calm = await j.js(horn); await b.keyDown('h'); const loud = await j.js(horn); await b.keyUp('h'); await pause(300); const after = await j.js(horn); j.check('H sounds the horn while it is pressed', loud.level > calm.level + 12 && after.level < loud.level - 12, `${fix(calm.level, 0)}, ${fix(loud.level, 0)}, ${fix(after.level, 0)} dB; sound is ${loud.state}`);

    await b.press('Escape'); j.check('Escape opens the menu', await j.until(`app.mode === 'menu' && qa.find('drive on')`, 2000)); await pause(700); await j.shot('menu'); const m0 = await state(); await pause(400); const m1 = await state(); j.check('nothing moves behind the menu', m0.z === m1.z && m0.x === m1.x); await j.click('drive on'); j.check('Drive on goes on', await j.until(`app.mode === 'drive'`, 1500));
    for (let i = 0; i < 2; i++) { await b.press('Escape'); await j.until(`app.mode === 'menu'`, 1500); await j.click('back to the garage'); const home = await j.until(`app.mode === 'garage'`, 2000); if (!i) { j.check('the menu leads back to the garage', home); await pause(900); await j.shot('garage-again'); } await j.click('choose a road'); await j.until(`app.mode === 'maps'`); const ms = await j.drive(); await pause(1100); if (!i) j.check('the second drive starts at once', ms < 1500, `${ms} ms`); await b.press('p'); await pause(300); await b.press('p'); await pause(500); await j.counts(rounds, i ? 'third drive' : 'second drive'); }
    // The first round builds things for good. After that nothing may grow.
    const [, two, three] = rounds; const grown = (list) => list.filter(([k, room]) => three[k] > two[k] + room).map(([k]) => `${k} ${rounds.map((r) => r[k]).join(', ')}`);
    for (const [what, list] of [['the scene', [['geometries', 0], ['lamps', 0], ['objects', 0], ['draws', two.draws * 0.15], ['dom', 4]]], ['the memory of the graphics chip', [['textures', 0], ['targets', 0], ['uniforms', 8], ['programs', 4], ['gpuMB', 2]]], ['the memory of the page', [['heapMB', 3]]]]) { const g = grown(list); j.check(`${what} does not grow from drive to drive`, !g.length, g.join('; ')); }
    const bad = await j.js('return qa.bad'); j.check('no broken numbers in any frame', !bad.length, bad.join(' | '));
  },

  async settings(j) {
    const { b } = j; await j.open(); await b.press('Enter'); await j.until(`app.mode === 'garage'`); await pause(300);
    const levels = ['Low', 'Medium', 'High', 'Ultra'], now = () => j.js(`return { quality: app.engine.quality, kept: localStorage.getItem('chrome-hour.quality'), shown: document.querySelector('.quality [aria-checked=true]').textContent, volume: app.sound.volume, slider: document.querySelector('.volume').value, says: document.querySelector('.level output').textContent, paint: document.querySelector('.paint-name').textContent }`);
    j.check('starts on High, volume 70, ruby', await j.js(`return app.engine.quality === 'high' && app.sound.volume === 0.7 && localStorage.getItem('chrome-hour.quality') === null`), JSON.stringify(await now()));
    const level = async (name, where) => { const n = (await j.loud()).length; await j.click(`^${name}$`); await pause(where === 'city' ? 1500 : 900); const s = await now(), extra = (await j.loud()).slice(n), c = await j.colours([200, 80, 1200, 520], 8, 4), bright = c.flat().reduce((x, y) => x + y) / c.length / 3; j.check(`${name} draws in the ${where}`, s.quality === name.toLowerCase() && s.kept === s.quality && !extra.length && bright > 0.5, extra.length ? extra[0].text.slice(0, 200) : `brightness behind the menu ${fix(bright)}`); };
    await j.click('^settings$'); await pause(500); for (const l of levels) await level(l, 'garage'); await level('Low', 'garage');
    const s = await j.js(`const r = document.querySelector('.volume').getBoundingClientRect(); return [r.x + r.width * 0.25, r.y + r.height / 2]`); await b.click(s); await pause(150); const quiet = await now(); j.check('a click on the slider sets the volume', Math.abs(quiet.volume - 0.25) < 0.06 && quiet.says === quiet.slider, `${quiet.volume}, says ${quiet.says}`); await b.press('ArrowLeft'); const less = await now(); j.check('so do the arrows', less.volume < quiet.volume, `${less.volume}`);
    await j.click('^back$'); await pause(500); await j.click('^emerald$'); await pause(200); const before = await now();
    await j.open(); await b.press('Enter'); await j.until(`app.mode === 'garage'`); const again = await now(); j.check('quality, volume and paint survive a reload', again.quality === 'low' && again.shown === 'Low' && again.volume === before.volume && again.slider === before.slider && again.paint === 'Emerald' && before.paint === 'Emerald', JSON.stringify(again)); await pause(2500); await j.shot('reloaded');
    await j.click('^settings$'); await pause(400); const zero = await j.js(`const r = document.querySelector('.volume').getBoundingClientRect(); return [r.x + 1, r.y + r.height / 2]`); await b.click(zero); await pause(100); const off = await now(); j.check('the volume goes down to Off', off.volume === 0 && off.says === 'Off'); await b.click(s); await j.click('^back$'); await pause(400);
    // The city, built on Low, then every level while driving.
    await j.click('choose a road'); await j.until(`app.mode === 'maps'`); const ms = await j.drive(); j.check('the city opens on Low', true, `${fix(ms / 1000)} s`); await pause(1500); const green = await j.js(`return app.paint`); j.check('the car in the city has the chosen paint', green === 'emerald', green); const cost = {};
    for (const l of levels) { await b.press('Escape'); await j.until(`app.mode === 'menu'`, 1500); await level(l, 'city'); await j.click('drive on'); await j.until(`app.mode === 'drive'`, 1500); await pause(1300); await j.shot('city-' + l.toLowerCase()); cost[l] = await j.js('return qa.counts()'); }
    j.note('draw calls in the same street: ' + levels.map((l) => `${l} ${cost[l].draws}`).join(', '));
  },

  async sizes(j) {
    const { b } = j, sizes = [[1280, 720], [1600, 900], [3440, 1440], [1024, 768]]; await j.open(); await pause(1500);
    const look = async (screen, list = sizes) => { for (const [w, h] of list) { await b.size(w, h); await pause(420); await j.js('await qa.frames(4)'); const faults = await j.js('return qa.layout()'), c = await j.js('return qa.canvas()'); await j.shot(`${screen}-${w}x${h}`); j.check(`${screen} at ${w} x ${h}: text`, !faults.length, faults.slice(0, 3).join('; ') + (faults.length > 3 ? ` and ${faults.length - 3} more` : '')); picture(`${screen} at ${w} x ${h}: picture`, c); } };
    const picture = (what, c) => { const [w, h] = c.window, a = w / h, ok = Math.abs(c.css[0] - w) < 1 && Math.abs(c.css[1] - h) < 1 && Math.abs(c.drawn[0] / c.drawn[1] / a - 1) < 0.01 && Math.abs(c.lens / a - 1) < 0.01; if (!ok) j.check(what, false, `window ${c.window}, canvas ${c.css.map(Math.round)}, drawn ${c.drawn}, lens ${fix(c.lens, 3)} instead of ${fix(a, 3)}`); return ok; };
    await look('title'); await b.size(1600, 900); await b.press('Enter'); await j.until(`app.mode === 'garage'`); await pause(1500); await look('garage'); await b.size(1600, 900); await j.click('^settings$'); await pause(900); await look('settings'); await b.press('Escape'); await pause(500); await j.click('choose a road'); await j.until(`app.mode === 'maps'`); await pause(1500); await look('maps');
    await j.click('^drive$'); await pause(1400); await look('loading', [[1024, 768]]); if (!(await j.until(`app.mode === 'drive'`, 90000))) throw new Error('the city did not open'); await pause(1500); await look('drive');
    // The window is pulled about while driving.
    let steps = 0, right = 0; await b.keyDown('w'); for (const [w, h] of [[1600, 900], [1480, 860], [1200, 860], [900, 700], [1300, 560], [2200, 900], [1600, 900]]) { await b.size(w, h); await pause(250); steps++; if (picture(`pulled to ${w} x ${h} while driving`, await j.js('return qa.canvas()'))) right++; } await b.keyUp('w'); j.check('pulling the window about while driving never stretches the picture', right === steps, `${right} of ${steps} sizes`); j.check('and the car drives on', (await j.js('return qa.car()')).speed > 2);
    await b.press('k'); await pause(1800); await look('cinema', [[1024, 768], [3440, 1440]]); await b.press('k'); await b.size(1600, 900); await b.press('p'); await pause(1200); await look('photo'); await b.press('p'); await pause(300); await b.size(1600, 900); await b.press('Escape'); await pause(900); await look('menu');
  },

  async pace(j) { await cruise(j, 1600, 900, 1); },
  /** The same on the screen of a MacBook, where the picture is drawn small and rebuilt large. */
  async retina(j) { await cruise(j, 1512, 860, 2); },

  async quiet(j) {
    const { b } = j; await j.open(); await j.js('qa.watch()'); await pause(1200); await b.press('Enter'); await j.until(`app.mode === 'garage'`); await pause(1500);
    for (const v of ['Front', 'Fins', 'Wheel', 'Cabin', 'Whole car', 'Ebony']) { await j.click(`^${v}$`); await pause(500); } await b.drag([700, 400], [900, 430]); await b.wheel([800, 400], -300); await j.click('^settings$'); await pause(300); await b.press('Escape'); await pause(300);
    await j.click('choose a road'); await j.until(`app.mode === 'maps'`); await pause(400); await j.drive(); await j.js('await qa.solids()'); await b.press('w', 3500); await b.keyDown('d'); await b.press('w', 900); await b.keyUp('d'); await b.press('s', 2200); await b.press('c'); await pause(400); await b.press('c'); await pause(400); await b.press('c');
    await b.press('l'); await b.press('h', 200); await b.press('k'); await pause(6000); await b.press('p'); await pause(400); await b.drag([800, 450], [600, 500]); await b.press('p'); await pause(500); await b.press('k'); await pause(500); await b.press('Escape'); await pause(500); await j.click('back to the garage'); await j.until(`app.mode === 'garage'`); await pause(900);
    const noise = await j.loud(), kinds = new Map(); for (const n of noise) { const k = `${n.kind}: ${n.text}`; kinds.set(k, { n: (kinds.get(k)?.n ?? 0) + 1, at: kinds.get(k)?.at ?? n.at }); } j.check('not a word on the console, no failed request', !noise.length, noise.length ? `${noise.length} in all` : ''); for (const [text, { n, at }] of [...kinds].slice(0, 12)) j.note(`${n} times from ${at ?? '?'} s, ${text}`);
    const { bad, frames } = await j.js('return { bad: qa.bad, frames: qa.seen.frames }'); j.check('no broken numbers in any frame', !bad.length, bad.length ? bad.join(' | ') : `${frames} frames of driving`); if (HARMLESS.length) j.note(`known and harmless: ${HARMLESS.map((h) => h.why).join('; ')}`);
  },

  async fallback(j) {
    const gpu = (adapter) => `Object.defineProperty(Navigator.prototype, 'gpu', { get: () => ({ getPreferredCanvasFormat: () => 'bgra8unorm', requestAdapter: async () => (${adapter}) }) });`, few = `{ features: new Set(), info: {}, limits: { maxSampledTexturesPerShaderStage: 16 } }`, broken = `{ features: new Set(), info: {}, limits: { maxSampledTexturesPerShaderStage: 48 }, requestDevice: async () => { throw new Error('no device today'); } }`;
    const { b } = j, old = /webgpu.*(chrome|safari|edge)/is, kinds = [['a graphics card that is too small', gpu(few), /graphics card/i], ['a garage that fails to open', gpu(broken), /reload/i], ['a browser that has never heard of WebGPU', `delete Navigator.prototype.gpu;`, old], ['a computer whose graphics chip is refused', `Object.defineProperty(Navigator.prototype, 'gpu', { get: () => ({ requestAdapter: async () => null }) });`, old], ['a browser where asking for the chip fails', `Object.defineProperty(Navigator.prototype, 'gpu', { get: () => ({ requestAdapter: async () => { throw new Error('no'); } }) });`, old]];
    const page = async (what, name, says = old) => { await b.goto('/'); const ok = await waitFor(j, `document.querySelector('.ch')?.dataset.screen === 'problem'`, 12000); await pause(1500); const text = await j.js(`return document.querySelector('.problem')?.innerText ?? document.body.innerText`); j.check(`${what} gets a friendly page`, ok && says.test(text), text.replace(/\s+/g, ' ').slice(0, 160)); const faults = await j.js(`return window.qa ? qa.layout() : []`); j.check('and can read it', ok && !faults.length && (await j.js(`return [...document.querySelectorAll('.problem h1, .problem .line')].every((e) => qa.shown(e) && e.getBoundingClientRect().height > 10)`)), faults.join('; ')); await j.shot(name); };
    await page('a Chrome started without WebGPU', 'plain'); let id = null; for (const [i, [what, code, says]] of kinds.entries()) { if (id) await b.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: id }); id = (await b.send('Page.addScriptToEvaluateOnNewDocument', { source: code })).result.identifier; await page(what, 'kind-' + (i + 1), says); }
  },

  /** Another car, and back again: what stands in the garage is what drives, and the old one is gone. */
  async swap(j) {
    const { b } = j; await j.open(); await b.press('Enter'); await j.until(`app.mode === 'garage'`);
    const CARS = [['Cobra 427', 'cobra-427', 2.286], ['Cadillac Coupe', 'cadillac-59', 3.302]];
    for (const [i, [label, id, wheelbase]] of CARS.entries()) {
      await j.click(`^${label}$`); j.check(`${label}: it comes onto the table`, await j.until(`app.showCar.root.name === '${id}' && app.garage.world.scene.getObjectByName('${id}')`, 15000), await j.js('return app.showCar.root.name')); await pause(2500); await j.shot(`garage-${id}`);
      await j.click('choose a road'); await j.until(`app.mode === 'maps'`); const ms = await j.drive(), at = await j.js(`const ids = ['cobra-427', 'cadillac-59'], roots = app.city.world.scene.children.filter((o) => ids.includes(o.name)).map((o) => o.name); return { name: app.city.car.root.name, roots, wheelbase: app.drive.size.wheelbase, speed: app.drive.state.speed }`);
      j.check('the city has that car', at.name === id, at.name); j.check('and only that one', at.roots.length === 1 && at.roots[0] === id, at.roots.join(', ')); j.check('it drives with its own size', Math.abs(at.wheelbase - wheelbase) < 1e-6, `wheelbase ${at.wheelbase} m, opened in ${fix(ms / 1000)} s`);
      await b.keyDown('w'); await pause(3000); const v = await j.js('return app.drive.state.speed'); await b.keyUp('w'); j.check('W drives off', v > at.speed + 3, `${fix(at.speed * 3.6)} to ${fix(v * 3.6)} km/h in 3 s`); await j.shot(`drive-${id}`);
      if (i < CARS.length - 1) { await b.press('Escape'); await j.until(`app.mode === 'menu'`); await j.click('garage'); j.check('the menu leads back to the garage', await j.until(`app.mode === 'garage'`, 3000)); await pause(800); }
    }
    const loud = await j.loud(); j.check('not a word on the console', !loud.length, loud.map((n) => `${n.kind}: ${n.text}`).slice(0, 3).join(' | '));
  },

  /** The graphics process dies in the middle of it all. */
  async lost(j) {
    await j.open(); await pause(800); j.b.send('Browser.crashGpuProcess'); const told = await waitFor(j, `app.mode === 'problem' && document.querySelector('.ch')?.dataset.screen === 'problem'`, 10000); await pause(1500); const text = await j.js(`return document.querySelector('.problem').innerText.replace(/\\s+/g, ' ')`); j.check('losing the graphics chip is explained, not a frozen picture', told && /reload/i.test(text), told ? text : `mode ${await j.js('return app.mode')}`); await j.shot('lost');
  },
};

// ---- a drive to measure ----

const waitFor = async (j, test, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if ((await j.b.run(`try { return !!(${test}); } catch { return false; }`)).value) return true; await pause(100); } return false; };

/** 25 seconds up Second Avenue and right into W 38 St, with real keys, measured by the clock of the screen. */
async function cruise(j, w, h, dense) {
  const { b } = j; await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dense, mobile: false }); await j.open(); await j.toCity(); await pause(500);
  await j.js(`const S = window.pace = { gaps: [], cpu: [], gpu: [], ease: [], slow: [], line: [], on: true }, own = app.frame; let work = 0, chip = app.gpu, mem = app.engine.renderer.info.memory, programs = mem.programs, textures = mem.textures;
    app.frame = function (dt) { const a = performance.now(); own.call(this, dt); work = performance.now() - a; }; let last = 0; const tick = (t) => { if (!S.on) { delete app.frame; return; } requestAnimationFrame(tick); if (last) { const g = t - last, s = app.drive.state; S.gaps.push(g); S.cpu.push(work); S.ease.push(app.engine.ease); if (app.gpu !== chip && app.gpu !== null) { chip = app.gpu; S.gpu.push(chip); }
      const part = S.line[Math.floor((t - S.t0) / 2500)] ??= { gaps: [], gpu: [], x: Math.round(s.position.x), z: Math.round(s.position.z) }; part.gaps.push(g); part.gpu.push(chip ?? 0); part.scale = app.engine.scale;
      if (g > 25) S.slow.push({ ms: Math.round(g), work: Math.round(work), at: ((t - S.t0) / 1000).toFixed(1), x: Math.round(s.position.x), z: Math.round(s.position.z), shaders: mem.programs - programs, textures: mem.textures - textures }); programs = mem.programs; textures = mem.textures; } else S.t0 = t; last = t; }; requestAnimationFrame(tick);`);
  // The driver: looks ten times a second and presses keys, nothing else.
  const down = new Set(), hold = async (want) => { for (const k of [...down]) if (!want.has(k)) { down.delete(k); await b.keyUp(k); } for (const k of want) if (!down.has(k)) { down.add(k); await b.keyDown(k); } };
  const t0 = Date.now(), start = await j.js('return qa.car()'); let way = 'avenue', s = start, metres = 0;
  while (Date.now() - t0 < 25000) {
    const was = s; s = await j.js('return qa.car()'); metres += Math.hypot(s.x - was.x, s.z - was.z); const want = new Set(), aim = (yaw) => { const e = Math.atan2(Math.sin(yaw - s.yaw), Math.cos(yaw - s.yaw)) - s.steer * 0.9; if (e > 0.03) want.add('a'); else if (e < -0.03) want.add('d'); };
    if (way === 'avenue') { const near = s.z < 48; if (near && s.speed > 6.2) want.add('s'); else if (!near || s.speed < 5.6) want.add('w'); aim(Math.max(-0.12, Math.min(0.12, (s.x + 58.2) * 0.05))); if (s.z < 14.5) way = 'corner'; }
    else if (way === 'corner') { /* The car no longer brakes at the kerb by itself: it is steered at a place in the lane beyond the corner. */ aim(Math.atan2(-(-40 - s.x), -(2.5 - s.z))); if (s.speed < 4.6) want.add('w'); else if (s.speed > 6) want.add('s'); if (s.yaw < -1.3) way = 'street'; } else { want.add('w'); aim(-Math.PI / 2 + Math.max(-0.12, Math.min(0.12, (s.z - 2) * 0.05))); }
    await hold(want); await pause(100);
  }
  await hold(new Set()); const r = await j.js(`pace.on = false; await qa.frames(2); return { ...pace, scale: app.engine.scale, drawn: qa.canvas().drawn, counts: qa.counts() }`); await j.shot('end');
  const sort = (l) => [...l].sort((x, y) => x - y), at = (l, q) => sort(l)[Math.min(l.length - 1, Math.floor(l.length * q))] ?? NaN, median = at(r.gaps, 0.5), over = (ms) => r.gaps.filter((g) => g > ms).length, late = over(PACE.late) / r.gaps.length;
  j.check('it was a real drive, round a corner', metres > 150 && way === 'street', `${fix(metres, 0)} m, ended at ${fix(s.x)}, ${fix(s.z)} on the ${way}`); j.check(`median frame at most ${PACE.median} ms`, median <= PACE.median, `median ${fix(median)} ms, 95th percentile ${fix(at(r.gaps, 0.95))} ms, 99th ${fix(at(r.gaps, 0.99))} ms, longest ${fix(at(r.gaps, 1), 0)} ms, ${r.gaps.length} frames`);
  j.check(`at most 1% of frames over ${PACE.late} ms`, late <= PACE.share, `${over(PACE.late)} frames, ${fix(late * 100, 2)}%; over 25 ms: ${over(25)}`); j.note(`graphics chip: median ${fix(at(r.gpu, 0.5))} ms, 95th percentile ${fix(at(r.gpu, 0.95))} ms (${r.gpu.length} samples); script: median ${fix(at(r.cpu, 0.5))} ms, 95th ${fix(at(r.cpu, 0.95))} ms`);
  j.note(`picture ${r.drawn.join(' x ')}, drawn at ${fix(r.scale * 100, 0)}% of that; it lowered itself to ${fix(Math.min(...r.ease) * 100, 0)}% of the pixels at worst; ${r.counts.draws} draw calls, ${fix(r.counts.triangles / 1e6)} million triangles, ${r.counts.gpuMB} MB on the chip`); const mean = (l) => l.reduce((x, y) => x + y, 0) / l.length; j.note('every 2.5 s, at x,z: mean frame / chip / share of width drawn: ' + r.line.filter(Boolean).map((p) => `${p.x},${p.z}: ${fix(mean(p.gaps))}/${fix(mean(p.gpu))}/${fix(p.scale, 2)}`).join('  ')); for (const f of r.slow.filter((f) => f.ms > PACE.late || f.shaders || f.textures).slice(0, 10)) j.note(`late frame: ${f.ms} ms (script ${f.work} ms) at ${f.at} s, ${f.x}, ${f.z}${f.shaders ? `, ${f.shaders} new shaders` : ''}${f.textures ? `, ${f.textures} new textures` : ''}`);
}

// ---- running them ----

JOURNEYS.fallback.with = { browser: { webgpu: false } }; for (const n of ['pace', 'retina']) JOURNEYS[n].with = { browser: { alone: true } };

if (import.meta.main) {
  const names = process.argv.slice(2), wrong = names.filter((n) => !JOURNEYS[n]); if (wrong.length) { console.error(`no such journey: ${wrong.join(', ')}. There are: ${Object.keys(JOURNEYS).join(', ')}`); process.exit(2); }
  if (!(await fetch(`http://localhost:${PORT}/`).then((r) => r.ok, () => false))) { console.error(`nothing answers on port ${PORT}: start it with "npm run dev"`); process.exit(2); }
  const results = []; for (const name of names.length ? names : Object.keys(JOURNEYS)) { const run = JOURNEYS[name], j = await Journey.begin(name, run.with); try { await run(j); } catch (e) { j.check('the journey runs to its end', false, e.message); await j.shot('broken').catch(() => {}); } await j.end(); results.push([name, j]); }
  if (results.length > 1) { console.log(''); for (const [name, j] of results) console.log(`${j.failed ? 'FAILED' : 'passed'}  ${name.padEnd(9)} ${j.passed} passed, ${j.failed} failed`); } process.exit(results.some(([, j]) => j.failed) ? 1 : 0);
}
