// Takes pictures of a page in a headless Chrome with the real GPU (WebGPU on).
//   node tools/shot.mjs <path> <outDir> <steps.mjs>        e.g. node tools/shot.mjs '/?lab=car' shots/car steps.mjs
// steps.mjs: export default [ ['name', `js to run in the page (await allowed)`, { wait: 400, size: [1600, 900] }], ... ]
// Options also take real input, sent before the js: { key: 'Enter' }, { key: 'w', hold: 1500 }, { click: [800, 450] }, { drag: [[800, 450], [950, 450]] }.
// A null name runs the js without taking a picture. The value the js returns is printed.
// The page must set window.ready = true once it can be looked at (READY=30 waits half a minute instead of two; window.step says how far it got). Needs `npm run dev` running (port 5200, or PORT=...).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openBrowser, pause } from './browser.mjs';
const [path, outDir, file] = process.argv.slice(2);
const steps = (await import(pathToFileURL(resolve(file)))).default;
mkdirSync(outDir, { recursive: true });
const b = await openBrowser({ seconds: Number(process.env.SHOT_TIMEOUT ?? 150) }).catch((e) => { if (e.code !== 'NO_SLOT') throw e; console.error('no free slot'); process.exit(3); });
const quit = (code) => b.close().then(() => process.exit(code));
const seen = new Map(), say = (text) => { const n = (seen.get(text) ?? 0) + 1; seen.set(text, n); if (n === 1 && seen.size <= 14) console.log(text.slice(0, 700)); };
b.on('Runtime.exceptionThrown', (p) => say('PAGE ERROR ' + (p.exceptionDetails.exception?.description ?? p.exceptionDetails.text)));
b.on('Runtime.consoleAPICalled', (p) => { if (['error', 'warning'].includes(p.type) || process.env.LOGS) say('CONSOLE ' + p.type + ' ' + p.args.map((a) => a.value ?? a.description).join(' ').slice(0, 1800)); });
const run = async (js) => { const r = await b.run(js); if (r.error) console.log('STEP ERROR', r.error); return r.value; };
const act = async (o) => { if (o.key) await b.press(o.key, o.hold); if (o.click) await b.click(o.click); if (o.drag) await b.drag(...o.drag); };
await b.goto(path);
const t0 = Date.now(); let ready = false;
if (await run(`return location.protocol === 'chrome-error:'`)) { console.log(`nobody answers on port ${process.env.PORT ?? 5200}: start \`npm run dev\` first`); await quit(1); }
const patience = Number(process.env.READY ?? 120) * 1000;
while (Date.now() - t0 < patience) { if (await run('return !!window.ready')) { ready = true; break; } const failed = await run('return window.failed'); if (failed) { console.log('PAGE FAILED ' + failed); await quit(1); } await pause(150); }
console.log(ready ? `ready after ${((Date.now() - t0) / 1000).toFixed(1)} s` : `NOT READY after ${patience / 1000} s, at: ${await run('return String(window.step)')}`);
for (const [name, js, o = {}] of steps) {
  if (o.size) { await b.size(...o.size); await pause(200); }
  await act(o);
  const v = js ? await run(js) : null; if (v !== undefined && v !== null) console.log(name ?? '-', typeof v === 'string' ? v : JSON.stringify(v));
  await pause(o.wait ?? 500);
  if (name) { writeFileSync(join(outDir, name + '.jpg'), await b.picture()); console.log('saved', join(outDir, name + '.jpg')); }
}
for (const [text, n] of seen) if (n > 1) console.log(`(${n} times) ${text.slice(0, 90)}`);
quit(0);
