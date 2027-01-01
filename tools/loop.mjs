// Cuts a seamless loop out of a recording of an engine, for `public/sound`. Needs ffmpeg.
//   node tools/loop.mjs in.mp3 out.mp3 <from s> <to s> [flat]
// The end is moved to where the rhythm of the exhaust fits the beginning, and the two are faded over. `flat` evens out the loudness.
// An mp3 starts with a little silence of its own, so the file holds a quarter of a second more on both sides than the loop:
// play it with loopStart 0.25 and loopEnd = duration printed here + 0.25.
import { execFileSync } from 'node:child_process';
const [src, out, from, to, flat] = process.argv.slice(2), RATE = 44100, FADE = Math.round(0.3 * RATE), PAD = Math.round(0.25 * RATE);
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', src, '-ac', '2', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1e9 }), all = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), at = (i, c) => all[i * 2 + c], mono = (i) => at(i, 0) + at(i, 1);
// Beginning and end may both move by half a second, in steps of a third of a millisecond: what fits best wins.
const last = Math.min(all.length / 2 - FADE, Math.round(to * RATE)), first = Math.round(from * RATE), room = Math.round(0.5 * RATE), STEP = 16, thin = (i, m) => Float32Array.from({ length: m }, (_, k) => { let s = 0; for (let j = 0; j < STEP; j++) s += mono(i + k * STEP + j); return s; });
const M = Math.round(FADE / STEP), W = Math.round(room / STEP), A = thin(first, W + M), B = thin(last - W * STEP, W + M); let best = -2, a = first, end = last;
for (let p = 0; p < W; p += 3) for (let e = 0; e < W; e++) { let q = 0, x = 1e-9, y = 1e-9; for (let i = 0; i < M; i += 2) { const u = A[p + i], v = B[e + i]; q += u * v; x += u * u; y += v * v; } const k = q / Math.sqrt(x * y); if (k > best) { best = k; a = first + p * STEP; end = last - W * STEP + e * STEP; } }
const n = end - a, loop = [new Float32Array(n), new Float32Array(n)];
// What follows the end fades out while the beginning fades in. They run in step, so their sum stays as loud.
for (const c of [0, 1]) for (let i = 0; i < n; i++) { const t = i / FADE; loop[c][i] = t < 1 ? at(a + i, c) * t + at(end + i, c) * (1 - t) : at(a + i, c); }
if (flat) { const w = Math.round(0.25 * RATE), e2 = (i) => { const j = ((i % n) + n) % n; return loop[0][j] ** 2 + loop[1][j] ** 2; }; let s = 0; for (let i = -w; i < w; i++) s += e2(i); const g = new Float32Array(n); for (let i = 0; i < n; i++) { g[i] = 1 / Math.sqrt(s / (w * 4) + 1e-9); s += e2(i + w) - e2(i - w); } for (const c of [0, 1]) for (let i = 0; i < n; i++) loop[c][i] *= g[i]; }
let sum = 0; for (const c of loop) for (const v of c) sum += v * v; const k = 0.16 / Math.sqrt(sum / (n * 2)), pcm = new Float32Array((n + PAD * 2) * 2); let top = 0;
for (let i = 0; i < n + PAD * 2; i++) for (const c of [0, 1]) { const v = loop[c][(i - PAD + n) % n] * k; pcm[i * 2 + c] = v; top = Math.max(top, Math.abs(v)); }
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', '-', '-b:a', '128k', '-map_metadata', '-1', out], { input: Buffer.from(pcm.buffer) });
console.log(`${out}: loop ${(n / RATE).toFixed(4)} s, fits ${best.toFixed(2)}, peak ${top.toFixed(2)}`);
