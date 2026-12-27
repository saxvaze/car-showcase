// Takes pictures of a page in a headless Chrome with the real GPU (WebGPU on).
//   node tools/shot.mjs <path> <outDir> <steps.mjs>        e.g. node tools/shot.mjs '/?lab=car' shots/car steps.mjs
// steps.mjs: export default [ ['name', `js to run in the page (await allowed)`, { wait: 400, size: [1600, 900] }], ... ]
// Options also take real input, sent before the js: { key: 'Enter' }, { key: 'w', hold: 1500 }, { click: [800, 450] }, { drag: [[800, 450], [950, 450]] }.
// A null name runs the js without taking a picture. The value the js returns is printed.
// The page must set window.ready = true once it can be looked at. Needs `npm run dev` running (port 5200, or PORT=...).
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const [path, outDir, file] = process.argv.slice(2);
const steps = (await import(pathToFileURL(resolve(file)))).default;
mkdirSync(outDir, { recursive: true });
// Several people may use this at once: at most two browsers draw at the same time, the others wait their turn.
const slot = await (async () => { const t0 = Date.now(); for (;;) { for (const i of [0, 1]) { const dir = join(tmpdir(), `cs-shot-slot-${i}`); try { mkdirSync(dir); writeFileSync(join(dir, 'pid'), String(process.pid)); return dir; } catch { try { process.kill(Number(readFileSync(join(dir, 'pid'), 'utf8')), 0); } catch (e) { if (e.code === 'ESRCH') rmSync(dir, { recursive: true, force: true }); } } } if (Date.now() - t0 > 400000) { console.error('no free slot'); process.exit(3); } await new Promise((r) => setTimeout(r, 400)); } })();
const free = () => { try { rmSync(slot, { recursive: true, force: true }); } catch {} };
process.on('SIGINT', () => { free(); process.exit(130); }); process.on('SIGTERM', () => { free(); process.exit(143); });
const profile = mkdtempSync(join(tmpdir(), 'cs-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--enable-features=WebGPUDeveloperFeatures', '--disable-dawn-features=timestamp_quantization', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1600,900', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const quit = (code) => { chrome.kill('SIGKILL'); free(); setTimeout(() => { try { rmSync(profile, { recursive: true, force: true }); } catch {} process.exit(code); }, 200); };
const limit = setTimeout(() => { console.error('TIMEOUT'); quit(2); }, Number(process.env.SHOT_TIMEOUT ?? 150) * 1000);
const base = await new Promise((ok) => { let s = ''; chrome.stderr.on('data', (d) => { s += d; const m = s.match(/ws:\/\/([^/]+)\//); if (m) ok(m[1]); }); });
const target = (await (await fetch(`http://${base}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((ok) => (ws.onopen = ok));
let id = 0; const waits = new Map(), seen = new Map();
const say = (text) => { const n = (seen.get(text) ?? 0) + 1; seen.set(text, n); if (n === 1 && seen.size <= 14) console.log(text.slice(0, 700)); };
ws.onmessage = (e) => { const m = JSON.parse(e.data);
  if (m.id) { waits.get(m.id)?.(m); waits.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') say('PAGE ERROR ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));
  if (m.method === 'Runtime.consoleAPICalled' && (['error', 'warning'].includes(m.params.type) || process.env.LOGS)) say('CONSOLE ' + m.params.type + ' ' + m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 1800)); };
const send = (method, params = {}) => new Promise((ok) => { const n = ++id; waits.set(n, ok); ws.send(JSON.stringify({ id: n, method, params })); });
const run = async (js) => { const r = await send('Runtime.evaluate', { expression: `(async () => { ${js} })()`, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) { console.log('STEP ERROR', r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text); return; } return r.result?.result?.value; };
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
const CODES = { ' ': ['Space', 32], Enter: ['Enter', 13], Escape: ['Escape', 27], Tab: ['Tab', 9], ArrowLeft: ['ArrowLeft', 37], ArrowUp: ['ArrowUp', 38], ArrowRight: ['ArrowRight', 39], ArrowDown: ['ArrowDown', 40] };
const press = async (key, hold = 60) => { if (!CODES[key] && key.length !== 1) throw new Error(`no such key: ${key}`); const [code, n] = CODES[key] ?? ['Key' + key.toUpperCase(), key.toUpperCase().charCodeAt(0)], k = { key, code, windowsVirtualKeyCode: n }; await send('Input.dispatchKeyEvent', { type: 'keyDown', ...k, ...(key === 'Enter' ? { text: '\r' } : key.length === 1 ? { text: key } : {}) }); await pause(hold); await send('Input.dispatchKeyEvent', { type: 'keyUp', ...k }); };
const mouse = (type, [x, y], buttons = 1) => send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
const act = async (o) => { if (o.key) await press(o.key, o.hold); if (o.click) { await mouse('mouseMoved', o.click, 0); await mouse('mousePressed', o.click); await mouse('mouseReleased', o.click, 0); } if (o.drag) { const [a, b] = o.drag; await mouse('mousePressed', a); for (let i = 1; i <= 12; i++) { await mouse('mouseMoved', [a[0] + (b[0] - a[0]) * i / 12, a[1] + (b[1] - a[1]) * i / 12]); await pause(16); } await mouse('mouseReleased', b, 0); } };
await send('Page.enable'); await send('Runtime.enable'); await size(1600, 900);
await send('Page.navigate', { url: `http://localhost:${process.env.PORT ?? 5200}${path}` });
const t0 = Date.now(); let ready = false;
while (Date.now() - t0 < 120000) { if (await run('return !!window.ready')) { ready = true; break; } const failed = await run('return window.failed'); if (failed) { console.log('PAGE FAILED ' + failed); clearTimeout(limit); quit(1); await pause(5000); } await pause(150); }
console.log(ready ? `ready after ${((Date.now() - t0) / 1000).toFixed(1)} s` : 'NOT READY after 120 s');
for (const [name, js, o = {}] of steps) {
  if (o.size) { await size(...o.size); await pause(200); }
  await act(o);
  const v = js ? await run(js) : null; if (v !== undefined && v !== null) console.log(name ?? '-', typeof v === 'string' ? v : JSON.stringify(v));
  await pause(o.wait ?? 500);
  if (name) { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 90 }); writeFileSync(join(outDir, name + '.jpg'), Buffer.from(r.result.data, 'base64')); console.log('saved', join(outDir, name + '.jpg')); }
}
for (const [text, n] of seen) if (n > 1) console.log(`(${n} times) ${text.slice(0, 90)}`);
clearTimeout(limit); quit(0);
