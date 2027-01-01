// Cuts one short sound (a blow, a click) out of a recording, for `public/sound`. Needs ffmpeg.
//   node tools/hit.mjs out.mp3 in.mp3 <from s> <to s> [more.mp3 <from> <to> <loud>]...
// The beginning is kept sharp, the end fades out. More recordings are laid over the first, all starting together.
// Every file ends up equally loud in its loudest tenth of a second; how loud it is in the game is decided in the game.
import { execFileSync } from 'node:child_process';
const [out, ...rest] = process.argv.slice(2), RATE = 44100, parts = []; for (let i = 0; i < rest.length; i += i ? 4 : 3) parts.push({ src: rest[i], from: +rest[i + 1], to: +rest[i + 2], loud: i ? +rest[i + 3] : 1 });
const n = Math.round(Math.max(...parts.map((p) => p.to - p.from)) * RATE), sum = new Float32Array(n * 2), W = Math.round(0.1 * RATE);
const loudest = (a) => { let s = 0, top = 1e-12; for (let i = 0; i < a.length; i++) { s += a[i] * a[i]; if (i >= W * 2) s -= a[i - W * 2] ** 2; top = Math.max(top, s / Math.min(i + 1, W * 2)); } return i0(top); }, i0 = Math.sqrt;
for (const p of parts) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', p.src, '-ac', '2', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1e9 }), all = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), a = Math.round(p.from * RATE), long = Math.min(Math.round((p.to - p.from) * RATE), all.length / 2 - a), fade = Math.round(Math.min(0.3, (p.to - p.from) * 0.45) * RATE), cut = all.slice(a * 2, (a + long) * 2), k = p.loud / loudest(cut);
  for (let i = 0; i < long; i++) { const g = k * Math.min(1, i / 60) * Math.min(1, (long - i) / fade) ** 2; for (const c of [0, 1]) sum[i * 2 + c] += cut[i * 2 + c] * g; }
}
const k = 0.25 / loudest(sum); let top = 0; for (let i = 0; i < sum.length; i++) { sum[i] *= k; top = Math.max(top, Math.abs(sum[i])); }
if (top > 0.98) for (let i = 0; i < sum.length; i++) sum[i] = Math.tanh(sum[i] * 1.0);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', '-', '-b:a', '128k', '-map_metadata', '-1', out], { input: Buffer.from(sum.buffer) });
console.log(`${out}: ${(n / RATE).toFixed(2)} s, peak ${top.toFixed(2)}`);
