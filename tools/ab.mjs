// What does a thing really cost the graphics chip? Runs the lab without any frame limit, so that the chip works at full clock,
// and takes turns between the picture as it is and the picture without the thing. Timers inside one frame wander by a third; this does not.
//   node tools/ab.mjs                         the usual suspects, in the Square
//   node tools/ab.mjs tests.mjs [query]       your own: export default { lab: 'city', look: `look(...)`, tests: [['name', `js on`, `js off`], ...] }
// Prints milliseconds a frame, and what is saved when the thing is off. Needs `npm run dev`.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openBrowser, pause } from './browser.mjs';
const USUAL = { look: `look([8,2.2,14],[0,3.5,-30],46)`, tests: [
  ['mirror', `const r = lab.world.mirror.node.reflector; qa.a = r.updateBefore; r.updateBefore = () => {}`, `lab.world.mirror.node.reflector.updateBefore = qa.a`],
  ['live reflections', `qa.a = lab.world.probe.update; lab.world.probe.update = () => {}`, `lab.world.probe.update = qa.a`],
  ['sky', `qa.a = lab.world.sky.draw; lab.world.sky.draw = () => {}`, `lab.world.sky.draw = qa.a`],
  ['shadows', `qa.a = []; lab.world.scene.traverse((o) => { if (o.isLight && o.castShadow) { qa.a.push(o); Object.defineProperty(o.shadow, 'needsUpdate', { get: () => false, set() {}, configurable: true }); } })`, `for (const o of qa.a) { delete o.shadow.needsUpdate; o.shadow.needsUpdate = true; }`],
  ['half the pixels', `lab.engine.ease = 0.5`, `lab.engine.ease = 1`],
] };
const [file, query = ''] = process.argv.slice(2), job = file ? (await import(pathToFileURL(resolve(file)))).default : USUAL;
const b = await openBrowser({ alone: true, seconds: 110, flags: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] }), run = async (js) => { const r = await b.run(js); if (r.error) { console.log('ERROR', r.error); await b.close(); process.exit(1); } return r.value; };
if (job.size) await b.size(...job.size); await b.goto('/?lab=' + (job.lab ?? 'city') + query); for (let i = 0; !(await run('return !!window.ready')); i++) { if (i > 400) throw new Error('the lab did not open'); await pause(150); }
await run(`window.qa = { async time(n) { const q = lab.engine.renderer.backend.device.queue; lab.held = true; for (let i = 0; i < 8; i++) { lab.step(1 / 60); await new Promise(requestAnimationFrame); } await q.onSubmittedWorkDone(); const t = performance.now(); for (let i = 0; i < n; i++) { lab.step(1 / 60); await new Promise(requestAnimationFrame); } await q.onSubmittedWorkDone(); return (performance.now() - t) / n; } }; ${job.look}`); await pause(900);
const mid = (a) => a.sort((x, y) => x - y)[a.length >> 1];
for (const [name, on, off] of job.tests) { const full = [], less = []; for (let i = 0; i < 4; i++) { full.push(await run('return await qa.time(40)')); await run(on); less.push(await run('return await qa.time(40)')); await run(off); } const a = mid(full), c = mid(less); console.log(`${name.padEnd(22)} ${a.toFixed(2)} ms -> ${c.toFixed(2)} ms   saves ${(a - c).toFixed(2)}`); }
await b.close(); process.exit(0);
