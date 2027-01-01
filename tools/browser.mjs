// One real Chrome with the real GPU (WebGPU on), driven from outside like a hand would: pages, keys, mouse, pictures.
// tools/shot.mjs takes pictures with it, tools/e2e.mjs tests with it.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const PORT = process.env.PORT ?? 5200;
const MAC = process.platform === 'darwin', WIN = process.platform === 'win32';
/** Where Chrome is; CHROME=... names another one. */
const APP = process.env.CHROME ?? (MAC ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : WIN ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
const WEBGPU = ['--enable-unsafe-webgpu', '--enable-features=WebGPUDeveloperFeatures', '--disable-dawn-features=timestamp_quantization'];
const FLAGS = ['--headless=new', ...(MAC ? ['--use-angle=metal'] : []), '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--hide-scrollbars', '--remote-debugging-port=0', '--window-size=1600,900'];
export const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Several people may use this at once: at most two browsers draw at the same time, the others wait their turn.
const place = (i) => join(tmpdir(), `cs-shot-slot-${i}`);
function take(i) {
  const dir = place(i); try { mkdirSync(dir); writeFileSync(join(dir, 'pid'), String(process.pid)); return true; }
  catch { try { process.kill(Number(readFileSync(join(dir, 'pid'), 'utf8')), 0); } catch (e) { if (e.code === 'ESRCH') rmSync(dir, { recursive: true, force: true }); } return false; }
}
/** Waits for a free place, or for both of them when `alone`: a second browser would spoil a measurement. */
async function wait(alone, ms) {
  const t0 = Date.now(), mine = [], free = () => { for (const i of mine.splice(0)) try { rmSync(place(i), { recursive: true, force: true }); } catch {} };
  for (;;) {
    // One after the other, so that two who both want to be alone never wait for each other.
    if (alone) { if (take(mine.length)) { mine.push(mine.length); if (mine.length === 2) return free; continue; } } else for (const i of [0, 1]) if (take(i)) { mine.push(i); return free; }
    if (Date.now() - t0 > ms) { free(); throw Object.assign(new Error('no free slot'), { code: 'NO_SLOT' }); } await pause(400);
  }
}

const CODES = { ' ': ['Space', 32], Enter: ['Enter', 13], Escape: ['Escape', 27], Tab: ['Tab', 9], ArrowLeft: ['ArrowLeft', 37], ArrowUp: ['ArrowUp', 38], ArrowRight: ['ArrowRight', 39], ArrowDown: ['ArrowDown', 40] };
function keyOf(key) { if (!CODES[key] && key.length !== 1) throw new Error(`no such key: ${key}`); const [code, n] = CODES[key] ?? ['Key' + key.toUpperCase(), key.toUpperCase().charCodeAt(0)]; return { key, code, windowsVirtualKeyCode: n }; }

const open = new Set();
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) process.on(signal, () => { for (const b of open) b.drop(); process.exit(code); });
// A step that throws ends the process without closing anything: do not leave Chrome behind.
process.on('exit', () => { for (const b of open) b.drop(); });

/**
 * Opens a browser with one empty page of 1600 x 900.
 *   alone    nobody else draws meanwhile
 *   webgpu   false: a browser that is given no graphics chip
 *   seconds  after that long `late` is called (default: it is closed and the process ends with 2)
 */
export async function openBrowser({ alone = false, webgpu = true, seconds = 150, patience = 400, flags = [], late = null } = {}) {
  const free = await wait(alone, patience * 1000), profile = mkdtempSync(join(tmpdir(), 'cs-'));
  const chrome = spawn(APP, [...FLAGS, ...(webgpu ? WEBGPU : ['--disable-gpu']), ...flags, `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const hears = new Map(), waits = new Map(); let id = 0, ws = null, limit = 0;
  const b = {
    pause,
    /** Straight to Chrome: https://chromedevtools.github.io/devtools-protocol */
    send: (method, params = {}) => new Promise((ok) => { const n = ++id; waits.set(n, ok); ws.send(JSON.stringify({ id: n, method, params })); }),
    on(method, fn) { hears.set(method, [...(hears.get(method) ?? []), fn]); },
    /** Runs js in the page (await allowed). Gives back { value } or { error }. */
    async run(js) { const r = await b.send('Runtime.evaluate', { expression: `(async () => { ${js} })()`, awaitPromise: true, returnByValue: true }), e = r.result?.exceptionDetails; return e ? { error: e.exception?.description ?? e.text } : { value: r.result?.result?.value }; },
    size: (w, h) => b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }),
    goto: (path) => b.send('Page.navigate', { url: `http://localhost:${PORT}${path}` }),
    keyDown: (key) => b.send('Input.dispatchKeyEvent', { type: 'keyDown', ...keyOf(key), ...(key === 'Enter' ? { text: '\r' } : key.length === 1 ? { text: key } : {}) }),
    keyUp: (key) => b.send('Input.dispatchKeyEvent', { type: 'keyUp', ...keyOf(key) }),
    async press(key, hold = 60) { await b.keyDown(key); await pause(hold); await b.keyUp(key); },
    mouse: (type, [x, y], buttons = 1) => b.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 }),
    async click(at) { await b.mouse('mouseMoved', at, 0); await b.mouse('mousePressed', at); await b.mouse('mouseReleased', at, 0); },
    async drag(from, to, steps = 12) { await b.mouse('mousePressed', from); for (let i = 1; i <= steps; i++) { await b.mouse('mouseMoved', [from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps]); await pause(16); } await b.mouse('mouseReleased', to, 0); },
    wheel: ([x, y], deltaY) => b.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY }),
    /** The page as a file: { format, quality, clip: { x, y, width, height, scale } }. */
    async picture(o = { format: 'jpeg', quality: 90 }) { return Buffer.from((await b.send('Page.captureScreenshot', o)).result.data, 'base64'); },
    /** Kills Chrome at once and gives the place back. */
    drop() { clearTimeout(limit); open.delete(b); chrome.kill('SIGKILL'); free(); },
    async close() { b.drop(); await pause(200); try { rmSync(profile, { recursive: true, force: true }); } catch {} },
  };
  open.add(b); limit = setTimeout(late ?? (() => { console.error('TIMEOUT'); b.close().then(() => process.exit(2)); }), seconds * 1000);
  const base = await new Promise((ok) => { let s = ''; chrome.stderr.on('data', (d) => { s += d; const m = s.match(/ws:\/\/([^/]+)\//); if (m) ok(m[1]); }); });
  const target = (await (await fetch(`http://${base}/json`)).json()).find((t) => t.type === 'page');
  ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((ok) => (ws.onopen = ok));
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { waits.get(m.id)?.(m); waits.delete(m.id); } else for (const fn of hears.get(m.method) ?? []) fn(m.params); };
  await b.send('Page.enable'); await b.send('Runtime.enable'); await b.size(1600, 900);
  return b;
}
