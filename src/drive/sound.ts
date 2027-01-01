import { EL, PLAZA, STREETS } from '../city/plan';
import { clamp, rng, smooth } from '../core/math';
import type { Bang, CarState, Frame } from '../core/types';
import { blinks } from './blink';
import { NATURE } from './car';
import { fetchTakes, ground, type Loop, LOOPS, type Shelf, strike, type Take, tread } from './takes';

/** What the picture knows and the car does not. */
export interface Heard { train?: { z: number; on: boolean } | null; muted?: boolean; left?: boolean; right?: boolean; /** Out in the open: no city, a dry road, wind and birds instead. Trees, water close by, and height of the place, 0..1. */ wild?: { trees: number; water: number; high: number } }
interface At { x: number; y: number; z: number }

/** Engine speed the loops are written at; they are played faster and slower from there. */
const REV = 1000;
/** Which bank fires when in an American V8 (1-8-4-3-6-5-7-2). Never evenly left and right, and no two pipes equally long: that is the burble. */
const BANK = [0, 1, 1, 0, 1, 0, 0, 1], EACH = [1, 0.72, 1.12, 0.9, 0.66, 1.18, 0.8, 1.04], LATE = [0, 0.09, -0.03, 0.05, 0.13, -0.05, 0.07, 0];

/**
 * Recorded engines (`public/sound`, where they come from: docs/sounds.md). Each has three loops: at rest, rolling, pulling.
 * `long` is the loop in seconds; the files hold a little more on both sides, because an mp3 begins with a silence of its own.
 * `pitch` is how fast a loop has to run at rest to have its strongest note where the engine has it: 91 Hz in the Cadillac, 72 in the
 * Cobra. All three loops of one engine share it, so that they stay in tune while one fades into another.
 */
export const TAPES: Record<string, Record<Part, { long: number; pitch: number }> & { pipe: Pipe }> = {
  cadillac: { idle: { long: 9.175, pitch: 0.8 }, cruise: { long: 9.2287, pitch: 0.955 }, load: { long: 9.3909, pitch: 0.757 }, pipe: { deep: [74, 0], body: [215, 5], bite: [480, 8], grit: 1, open: [900, 900], loud: 0.215, rest: 1, stretch: 0.4, kick: 0 } },
  cobra: { idle: { long: 8.1915, pitch: 0.64 }, cruise: { long: 9.1612, pitch: 0.636 }, load: { long: 8.4311, pitch: 0.62 }, pipe: { deep: [72, 7], body: [140, 3], bite: [520, 7], grit: 1.7, open: [620, 2800], loud: 0.15, rest: 0.42, stretch: 0.34, kick: 0.25 } },
};
/**
 * The exhaust a recording is played through. Small loudspeakers cannot play its deepest notes, so the ones above are lifted ([Hz, dB])
 * and warmed (`grit`). `open` is how bright it is at rest and flat out, `rest` how loud
 * the loop at rest is among the three, `stretch` how far the pitch follows the turns, `kick` how much it swells when the pedal goes down.
 */
interface Pipe { deep: [number, number]; body: [number, number]; bite: [number, number]; grit: number; open: [number, number]; loud: number; rest: number; stretch: number; kick: number }
const LEAD = 0.25;
type Part = 'idle' | 'cruise' | 'load';
interface Reel extends Record<Part, Strand> { pipe: Pipe; open: BiquadFilterNode; out: GainNode }
interface Strand { from: AudioBufferSourceNode; gain: GainNode; pitch: number }

// ---- what is decided without a loudspeaker ----

/** How much tyres, wind and floor have to say: straight up to 60 km/h (1), from there on ever more slowly. At 140 km/h they would otherwise be five times as loud and drown the engine. */
export const rush = (v: number) => { const p = v / 16.7; return p <= 1 ? p : 1 + 0.42 * (1 - Math.exp(-(p - 1) / 0.42)); };

/** What tyres that have let go are doing, each 0..1, and how fast the rubber rubs over the road, m/s. */
export interface Rubber { scrub: number; howl: number; spray: number; fast: number }
/**
 * Three voices: wheels that stand still while the car goes on scrub low, a tail that goes sideways howls, wheels that spin hiss and throw water.
 * `over` is how much faster than the road the back wheels run, m/s, less than 0 when they are locked. Written into `out`: this runs every frame.
 */
export function rub(out: Rubber, slip: number, slide: number, v: number, over: number): Rubber {
  const side = Math.abs(slide), fast = Math.hypot(side, over), loud = clamp(slip, 0, 1) * smooth(0.2, 4, fast), locked = v > 0.5 ? clamp(-over / v, 0, 1) : 0, spun = smooth(0.5, 5, over), across = smooth(0.6, 4.5, side);
  out.fast = fast; out.scrub = loud * locked * (1 - 0.5 * across); out.howl = loud * Math.max(across * (1 - 0.3 * locked), 0.3 * spun); out.spray = loud * Math.max(spun, 0.3 * across); return out;
}

/** Metal along a wall: nothing while standing, then louder with speed. */
export const rasp = (scrape: number, v: number) => clamp(scrape, 0, 1) * smooth(0.2, 7, v) * (0.75 + 0.25 * smooth(7, 30, v));

type Layer = 'thump' | 'sheet' | 'rattle' | 'glass' | 'clonk' | 'kerb';
/** What a blow is made of and how loud each of it is. A nudge is only a thump; sheet metal, loose things and glass come in one after the other. */
export function blow(what: Bang['what'], force: number): Partial<Record<Layer, number>> {
  const loud = Math.pow(clamp(force / 12, 0, 1), 0.55), bent = smooth(1, 7, force), loose = smooth(3, 9, force), broken = smooth(6, 12, force);
  if (what === 'kerb') return { kerb: loud }; if (what === 'earth') return { thump: 0.5 * loud, kerb: 0.5 * loud }; if (what === 'wood') return { thump: loud, kerb: 0.45 * loud, sheet: 0.35 * loud * bent, rattle: 0.4 * loud * loose, glass: 0.25 * loud * broken }; if (what === 'post') return { clonk: 0.7 * loud, thump: 0.5 * loud, sheet: 0.2 * loud * bent, rattle: 0.25 * loud * loose };
  return { thump: loud, sheet: loud * (0.12 + 0.5 * bent), rattle: 0.4 * loud * loose, glass: 0.3 * loud * broken };
}

/** Which blows are heard: new ones only, and none that hides behind the one before. A car pushed along knocks twice a second, it does not rattle like a gun. */
export class Blows {
  private of: CarState | null = null; private n = 0; private at = -9; private force = 0;
  next(s: CarState, now: number): Bang | null {
    // Another car, or the first look at this one: what happened before is not news, and its counting may start again at 0.
    const b = s.bang, n = b?.n ?? 0, fresh = s === this.of && n > this.n; this.of = s; this.n = n; if (!b || !fresh || b.force < 0.4) return null;
    const force = Math.min(b.force, 12), since = now - this.at; if (since < 0.07 || force < this.force * 2 * (1 - since)) return null; this.at = now; this.force = force; return b;
  }
}

/** How loud each recorded loop is at most. Measured with `D.sound` in `/?lab=drive`. */
const LEVEL: Record<Loop, number> = { 'tyre-wet': 0.75, 'tyre-dry': 0.75, 'tyre-locked': 0.6, 'tyre-spin': 0.5, meadow: 0.65, scrape: 0.6 };
/** See `turn`. */
const BEND = 1.7;

/** The three notes of a howling tyre, one above the other, and how each wavers. */
const NOTES = [1, 1.53, 2.37], WAVER = [7.3, 9.1, 5.7];

/**
 * Everything one hears. The engines, the tyres that let go, blows and changes of gear are recorded (`TAPES`, `takes.ts`); the rest, and whatever
 * is not loaded yet, is made from noise and arithmetic. Loops are written once; after that only volumes, pitches and
 * filters are moved. Give it an OfflineAudioContext to measure it.
 */
export class Sound {
  private ctx: BaseAudioContext | null; private level = 0.7; private made: ReturnType<Sound['build']> | null = null;
  private r = rng(1959); private heard = 0; private eye: At = { x: 0, y: 0, z: 0 }; private yaw = 0; private tick = false; private siren = 38; private clicks = 0; private last = { heave: 0, rise: 0, thud: 0, throttle: 0, gear: 0, spin: 0, rear: 0 }; private sigh = 0; private push = 0; private over = 0; private rubber: Rubber = { scrub: 0, howl: 0, spray: 0, fast: 0 }; private blows = new Blows(); private blow: { stop(): void } | null = null; private watch = 0;
  private reels = new Map<string, Reel | null>();
  /** The recordings of `takes.ts`, once they are here; `asked` so that they are fetched only once. */
  private shelf: { takes: Shelf['takes']; loops: Record<Loop, { from: AudioBufferSourceNode; gain: GainNode }>; open: BiquadFilterNode } | null = null; private asked = false; private treads = tread(); private turns = 0; private blip = 0; private popped = -9;

  constructor(ctx?: BaseAudioContext) { this.ctx = ctx ?? null; if (ctx) this.made = this.build(ctx); }

  /** From a click or a key: browsers let nothing sound before that. */
  unlock() {
    if (!this.ctx) { if (typeof AudioContext === 'undefined') return; const c = new AudioContext({ latencyHint: 'interactive' }); this.ctx = c; this.made = this.build(c); this.watch = window.setInterval(() => { if (this.made && c.currentTime - this.heard > 0.35) this.made.scene.gain.setTargetAtTime(0, c.currentTime, 0.12); }, 200); }
    const c = this.ctx as AudioContext; if (c.state === 'suspended') void c.resume();
  }
  dispose() { clearInterval(this.watch); if (this.ctx && 'close' in this.ctx) void (this.ctx as AudioContext).close(); this.ctx = this.made = this.shelf = null; this.asked = false; this.reels.clear(); }

  /** Fetches the recordings of an engine. If that fails, the made-up engine simply goes on. */
  async load(name: string) {
    const c = this.ctx, m = this.made, tape = TAPES[name]; if (!c || !m || !tape || this.reels.has(name)) return; this.reels.set(name, null);
    try {
      const { pipe } = tape, into = m.filter('highpass', 36, 0.7), grit = m.gain(pipe.grit), warm = c.createWaveShaper(), open = m.filter('lowpass', pipe.open[0], 0.5), out = m.gain(0); warm.curve = m.warm.curve;
      const strand = async (part: Part): Promise<Strand> => {
        const answer = await fetch(`${import.meta.env.BASE_URL}sound/${name}-${part}.mp3`); if (!answer.ok) throw new Error(String(answer.status)); const from = c.createBufferSource(), gain = m.gain(0), { long, pitch } = tape[part];
        from.buffer = await c.decodeAudioData(await answer.arrayBuffer()); from.loop = true; from.loopStart = LEAD; from.loopEnd = LEAD + long; from.playbackRate.value = pitch; m.chain(from, gain, into); return { from, gain, pitch };
      };
      const [idle, cruise, load] = await Promise.all([strand('idle'), strand('cruise'), strand('load')]); if (this.made !== m) return;
      m.chain(into, m.filter('peaking', pipe.deep[0], 1, pipe.deep[1]), m.filter('peaking', pipe.body[0], 1.1, pipe.body[1]), m.filter('peaking', pipe.bite[0], 0.9, pipe.bite[1]), grit, warm, open, out, m.scene); m.wet(out, 0.3);
      for (const s of [idle, cruise, load]) s.from.start(0, LEAD); this.reels.set(name, { idle, cruise, load, pipe, open, out });
    } catch { /* keeps the made-up one */ }
  }

  /** Fetches the recordings of tyres, blows and gears, and puts them in the place of the made-up ones. If that fails, those simply go on. */
  async gather() {
    const c = this.ctx, m = this.made; if (!c || !m || this.asked) return; this.asked = true;
    try {
      const { loops, takes } = await fetchTakes(c); if (this.made !== m) return;
      const open = m.filter('lowpass', 3000, 0.4), strands = {} as Record<Loop, { from: AudioBufferSourceNode; gain: GainNode }>; open.connect(m.scene); m.wet(open, 0.3);
      for (const name of Object.keys(LOOPS) as Loop[]) { const from = c.createBufferSource(), gain = m.gain(0); from.buffer = loops[name]; from.loop = true; from.loopStart = LEAD; from.loopEnd = LEAD + LOOPS[name]; m.chain(from, gain, open); from.start(0, LEAD + this.r() * LOOPS[name]); strands[name] = { from, gain }; }
      for (const g of [m.scrub, m.howl, m.spray, m.rasp]) g.disconnect(); for (const s of [m.scrubs, m.howls, m.drops, m.rasps]) s.stop(); this.shelf = { takes, loops: strands, open };
    } catch { /* keeps the made-up ones */ }
  }

  /** 0..1, as on a slider. */
  get volume() { return this.level; }
  set volume(v: number) { this.level = clamp(v, 0, 1); if (this.made) this.made.master.gain.setTargetAtTime(this.loud(), this.ctx!.currentTime, 0.04); }
  private loud() { return Math.pow(this.level, 1.6) * 1.05; }

  // ---- making the loops ----

  private loop(c: BaseAudioContext, seconds: number, fill: (out: Float32Array[], rate: number) => void, rms = 0.2): AudioBuffer {
    const n = Math.round(seconds * c.sampleRate), b = c.createBuffer(2, n, c.sampleRate), ch = [b.getChannelData(0), b.getChannelData(1)]; fill(ch, c.sampleRate);
    let sum = 0, mean = 0; for (const a of ch) for (let i = 0; i < n; i++) mean += a[i]; mean /= n * 2; for (const a of ch) for (let i = 0; i < n; i++) { a[i] -= mean; sum += a[i] * a[i]; } const k = rms / Math.sqrt(sum / (n * 2) || 1); for (const a of ch) for (let i = 0; i < n; i++) a[i] *= k; return b;
  }
  /** Noise that falls off towards the highs and has no seam where it starts again. */
  private noise(c: BaseAudioContext, seconds: number, brown = false) {
    return this.loop(c, seconds, (ch) => { for (const a of ch) { const n = a.length, fade = Math.min(n >> 2, 12000), raw = new Float32Array(n + fade); let p = 0, q = 0, s = 0; for (let i = 0; i < raw.length; i++) { const w = this.r() * 2 - 1; if (brown) { p = p * 0.996 + w * 0.06; raw[i] = p; } else { p = 0.997 * p + w * 0.099; q = 0.963 * q + w * 0.2965; s = 0.57 * s + w * 1.0527; raw[i] = p + q + s + w * 0.1848; } }
      for (let i = 0; i < n; i++) a[i] = raw[i]; for (let i = 0; i < fade; i++) { const t = (i / fade) * Math.PI * 0.5; a[i] = raw[i] * Math.sin(t) + raw[n + i] * Math.cos(t); } } });
  }
  /** Twenty turns of the engine, no two bangs quite alike. `hard` is under load: sharper, with grit in it. */
  private engine(c: BaseAudioContext, hard: boolean) {
    const cycle = 120 / REV, turns = 20;
    return this.loop(c, cycle * turns, (ch, rate) => {
      const n = ch[0].length, t1 = hard ? 0.0006 : 0.0011, t2 = hard ? 0.0019 : 0.0031, long = Math.round(0.05 * rate);
      for (let k = 0; k < turns * 8; k++) {
        const j = k % 8, at = Math.round(((k + LATE[j]) / 8 + this.r.range(-0.006, 0.006)) * cycle * rate), a = EACH[j] * this.r.range(0.86, 1.14), side = BANK[j];
        for (let i = 0; i < long; i++) {
          const t = i / rate, one = (u: number) => (u < 0 ? 0 : (u / t1) * Math.exp(1 - u / t1) - 0.36 * (u / t2) * Math.exp(1 - u / t2)); let x = one(t) - 0.42 * one(t - 0.0056) + 0.2 * one(t - 0.0118); if (hard) x += (this.r() * 2 - 1) * 0.3 * Math.exp(-t / 0.0045) * Math.min(1, t / 0.0006);
          const p = (at + i + n) % n; ch[side][p] += x * a; ch[1 - side][(p + 60) % n] += x * a * 0.35;
        }
      }
    });
  }
  /** A short sound that dies away. */
  private hit(c: BaseAudioContext, seconds: number, f: (t: number, noise: number) => number) { const n = Math.round(seconds * c.sampleRate), b = c.createBuffer(1, n, c.sampleRate), a = b.getChannelData(0); for (let i = 0; i < n; i++) { const t = i / c.sampleRate; a[i] = f(t, this.r() * 2 - 1) * Math.min(1, t / 0.0004) * Math.min(1, (n - i) / (0.004 * c.sampleRate)); } return b; }
  /** Little bells, added to `a`: `one` says when each is struck, how high, how loud and how long it rings (seconds). A dying sine needs only its last two samples to go on, so thousands cost nothing. `round` carries the end over to the beginning, for loops. */
  private bells(a: Float32Array, rate: number, count: number, one: (k: number) => number[], round = false) {
    for (let k = 0; k < count; k++) { const [at, hz, loud, rings] = one(k), from = Math.round(at * rate), long = Math.round(rings * 6 * rate), w = (2 * Math.PI * hz) / rate, d = Math.exp(-1 / rate / rings), turn = 2 * d * Math.cos(w); let y = 0, next = loud * d * Math.sin(w); for (let i = 0; i < long; i++) { let p = from + i; if (p >= a.length) { if (!round) break; p %= a.length; } a[p] += y; const after = turn * next - d * d * y; y = next; next = after; } }
  }
  /** Something struck once: a hit and its bells, at full height. */
  private struck(c: BaseAudioContext, seconds: number, count: number, one: (k: number) => number[], f: (t: number, noise: number) => number = () => 0) {
    const b = this.hit(c, seconds, f), a = b.getChannelData(0), n = a.length; this.bells(a, c.sampleRate, count, one); let top = 0; for (let i = 0; i < n; i++) { a[i] *= Math.min(1, (n - i) / (0.02 * c.sampleRate)); top = Math.max(top, Math.abs(a[i])); } for (let i = 0; i < n; i++) a[i] /= top || 1; return b;
  }

  private build(c: BaseAudioContext) {
    const gain = (v = 0) => { const g = c.createGain(); g.gain.value = v; return g; }, filter = (type: BiquadFilterType, f: number, q = 0.7, db = 0) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = db; return b; };
    const chain = (...n: AudioNode[]) => { for (let i = 1; i < n.length; i++) n[i - 1].connect(n[i]); return n[n.length - 1]; }, play = (b: AudioBuffer, rate = 1) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.start(0, this.r() * b.duration); return s; };
    // The desk: everything goes through `scene` (silent in menus), a soft compressor, and a stop in front of the red.
    const master = gain(this.loud()), scene = gain(0), glue = c.createDynamicsCompressor(), wall = c.createDynamicsCompressor();
    glue.threshold.value = -20; glue.knee.value = 14; glue.ratio.value = 2.6; glue.attack.value = 0.012; glue.release.value = 0.28; wall.threshold.value = -5; wall.knee.value = 2; wall.ratio.value = 20; wall.attack.value = 0.002; wall.release.value = 0.12;
    chain(scene, glue, master, wall, c.destination);
    // The street answers: house fronts first, then a soft tail that loses its highs.
    const room = c.createConvolver(), send = gain(0.5), back = gain(0.55); { const n = Math.round(1.9 * c.sampleRate), ir = c.createBuffer(2, n, c.sampleRate); for (let k = 0; k < 2; k++) { const a = ir.getChannelData(k); let low = 0; for (let i = 0; i < n; i++) { const t = i / c.sampleRate; low += (this.r() * 2 - 1 - low) * (0.5 * Math.exp(-t * 2.1) + 0.05); a[i] = t < 0.02 ? 0 : low * Math.exp(-t * 3.6) * Math.min(1, (t - 0.02) / 0.03); } for (const [t, g] of [[0.031, 0.5], [0.047, 0.42], [0.083, 0.3], [0.121, 0.18]]) a[Math.round((t + k * 0.0037) * c.sampleRate)] += g; } room.buffer = ir; }
    chain(send, room, filter('highpass', 130), back, scene); const wet = (n: AudioNode, amount: number) => { const g = gain(amount); n.connect(g); g.connect(send); };

    // The V8: two loops, one easy, one working, through the same long exhaust.
    const soft = play(this.engine(c, false)), hard = play(this.engine(c, true)), softG = gain(0.5), hardG = gain(0), warm = c.createWaveShaper(), open = filter('lowpass', 480, 0.5), v8 = gain(0); { const k = new Float32Array(1025); for (let i = 0; i < 1025; i++) k[i] = Math.tanh(((i - 512) / 512) * 1.7) / Math.tanh(1.7); warm.curve = k; }
    soft.connect(softG); hard.connect(hardG); const pipe = filter('highpass', 46, 0.8); softG.connect(pipe); hardG.connect(pipe); chain(pipe, filter('peaking', 74, 1.8, 7), filter('peaking', 122, 2, 3), filter('peaking', 340, 1.4, 5), warm, open, v8, scene); wet(v8, 0.32);
    const pink = this.noise(c, 5.3), brown = this.noise(c, 7.1, true), strand = (b: AudioBuffer, rate: number, ...f: AudioNode[]) => { const g = gain(); chain(play(b, rate), ...f, g, scene); return g; };
    const sigh = strand(pink, 0.9, filter('bandpass', 420, 0.8), filter('lowpass', 900)), intake = strand(pink, 1.1, filter('bandpass', 260, 0.9));
    // Rubber on wet tarmac: a body, a hiss with its edge taken off, and the floor of the car humming along.
    const tyre = strand(pink, 1, filter('bandpass', 620, 0.55), filter('lowpass', 1900)), hissF = filter('bandpass', 2300, 0.5), hiss = strand(pink, 1.13, hissF, filter('lowpass', 4200, 0.5)), floor = strand(brown, 1.4, filter('lowpass', 150)), windF = filter('lowpass', 380, 0.4), wind = strand(pink, 0.62, windF, filter('highpass', 90));
    // Rubber that has let go. Scrubbing: dull noise that judders as the blocks of the tread catch and let go.
    const r = this.r, shaper = () => { const w = c.createWaveShaper(); w.curve = warm.curve; return w; }, scrubs = play(this.loop(c, 2.9, (ch, rate) => { for (const a of ch) { const n = a.length, env = new Float32Array(n).fill(0.3); for (let t = 0; t < 2.9; t += r.range(0.022, 0.062)) { const k = r.range(0.5, 1.2); for (let i = 0; i < 0.11 * rate; i++) env[(Math.round(t * rate) + i) % n] += k * Math.min(1, i / (0.004 * rate)) * Math.exp(-i / (0.02 * rate)); } let low = 0; for (let i = 0; i < n; i++) { low += (r() * 2 - 1 - low) * 0.09; a[i] = low * env[i]; } } })), scrub = gain(); chain(scrubs, filter('highpass', 75), filter('peaking', 210, 1, 5), filter('lowpass', 750), gain(1.6), shaper(), scrub, scene); wet(scrub, 0.3);
    // Howling: noise through three narrow, wandering notes, driven until it turns hoarse. On a wet road nothing squeals cleanly.
    const howls = play(pink, 0.97), rough = gain(16), howl = gain(), notes = NOTES.map((k, i) => { const f = filter('bandpass', 480 * k, [8, 10, 7][i]); chain(howls, f, gain([1, 0.6, 0.4][i]), rough); return f; }); chain(rough, shaper(), filter('lowpass', 2100, 0.5), howl, scene); wet(howl, 0.4);
    // Spinning: a hiss full of drops.
    const drops = play(this.loop(c, 3.3, (ch, rate) => { for (const a of ch) { for (let i = 0; i < a.length; i++) a[i] = (r() * 2 - 1) * 0.32; this.bells(a, rate, 800, () => [r() * 3.3, r.range(1300, 4800), r() ** 2, r.range(0.0015, 0.006)], true); } })), spray = gain(); chain(drops, filter('bandpass', 2900, 0.5), gain(1.6), shaper(), filter('lowpass', 5200, 0.5), spray, scene); wet(spray, 0.2);
    // Scraping: metal that sticks, lets go and sticks again, a few hundred times a second.
    const rasps = play(this.loop(c, 2.7, (ch, rate) => { for (const a of ch) { let low = 0; for (let i = 0; i < a.length; i++) { low += (r() * 2 - 1 - low) * 0.35; a[i] = low * 0.5; } this.bells(a, rate, 620, () => [r() * 2.7, r.pick([390, 640, 980, 1540, 2300]) * r.range(0.93, 1.07), r() ** 3 * 1.6, r.range(0.004, 0.018)], true); } })), rasp = gain(); chain(rasps, filter('highpass', 260), gain(1.6), shaper(), filter('lowpass', 3600, 0.5), rasp, scene); wet(rasp, 0.35);
    // Blows meet in front of a soft ceiling: many layers at once get denser instead of louder.
    const crash = gain(1.1); chain(crash, shaper(), gain(0.68), scene); let dull = 0; const low = (w: number, k: number) => (dull += (w - dull) * k);
    // The city: far wheels left and right, never at rest.
    const far = [-0.75, 0.75].map((p, i) => { const g = gain(), pan = c.createStereoPanner(); pan.pan.value = p; chain(play(i ? brown : pink, i ? 0.93 : 0.51), filter('bandpass', i ? 210 : 330, 0.45), filter('lowpass', 850), g, pan, scene); wet(g, 0.25); return g; });
    const hum = gain(); for (const [f, a] of [[120, 1], [240, 0.42], [360, 0.12], [121.3, 0.5]]) { const o = c.createOscillator(), g = gain(a); o.frequency.value = f; chain(o, g, hum); o.start(); } hum.connect(scene);
    // The open country: wind that comes and goes in the grass and, higher, in the trees; water; a dry road that only hums.
    const grass = gain(), grassF = filter('bandpass', 900, 0.45), leaves = gain(), water = gain(), dry = gain(); chain(play(pink, 0.71), grassF, filter('lowpass', 2600, 0.4), grass, scene); chain(play(pink, 1.27), filter('highpass', 1500, 0.4), filter('lowpass', 5200, 0.4), leaves, scene); chain(play(pink, 0.87), filter('bandpass', 760, 0.35), water, scene); chain(play(pink, 0.9), filter('bandpass', 430, 0.6), filter('lowpass', 1250, 0.5), dry, scene);
    const passP = c.createStereoPanner(), pass = gain(); chain(play(pink, 0.8), filter('bandpass', 560, 0.5), filter('lowpass', 1700), pass, passP, scene); wet(pass, 0.3);
    // The train upstairs: rumble, and pairs of wheels over the joints of the rails.
    const joints = this.loop(c, 1.52, (ch, rate) => { for (const [t0, a] of [[0.05, 1], [0.17, 0.85], [0.62, 0.95], [0.74, 0.8]]) for (let i = 0; i < 0.3 * rate; i++) { const t = i / rate, w = (this.r() * 2 - 1) * Math.exp(-t / 0.028), x = a * Math.min(1, t / 0.002) * (Math.sin(2 * Math.PI * 78 * t) * Math.exp(-t / 0.075) + 0.6 * w + 0.22 * Math.sin(2 * Math.PI * 415 * t) * Math.exp(-t / 0.05)), p = Math.round(t0 * rate) + i; if (p < ch[0].length) { ch[0][p] += x; ch[1][p] += x * 0.9; } } }, 0.16);
    const rail = gain(), railP = c.createStereoPanner(), railF = filter('lowpass', 900, 0.5); chain(railF, rail, railP, scene); { const g = gain(1.3); chain(play(brown, 1.2), filter('lowpass', 190), g, railF); chain(play(joints), railF); const s = gain(0.12); chain(play(pink, 1.05), filter('bandpass', 1250, 3), s, railF); } wet(rail, 0.6);

    const wave = c.createPeriodicWave(new Float32Array(14), new Float32Array([0, 0.34, 0.66, 1, 0.92, 0.7, 0.52, 0.38, 0.26, 0.17, 0.11, 0.07, 0.04, 0.02]));
    return {
      master, scene, send, soft, hard, softG, hardG, open, v8, warm, sigh, intake, tyre, hiss, hissF, floor, wind, windF, grass, grassF, leaves, water, dry, scrubs, scrub, notes, howls, howl, drops, spray, rasps, rasp, crash, far, hum, pass, passP, rail, railP, railF, wave, gain, filter, chain, wet,
      relay: this.hit(c, 0.05, (t, w) => Math.sin(2 * Math.PI * 940 * t) * Math.exp(-t / 0.004) + 0.5 * Math.sin(2 * Math.PI * 310 * t) * Math.exp(-t / 0.011) + 0.35 * w * Math.exp(-t / 0.0015)),
      thud: this.hit(c, 0.3, (t, w) => Math.sin(2 * Math.PI * (46 * t + 0.9 * (1 - Math.exp(-t / 0.03)))) * Math.exp(-t / 0.07) + 0.12 * w * Math.exp(-t / 0.018)),
      snap: this.hit(c, 0.14, (t, w) => w * (Math.exp(-t / 0.0035) + (t > 0.062 ? 0.75 * Math.exp(-(t - 0.062) / 0.005) : 0)) + 0.3 * Math.sin(2 * Math.PI * 1500 * t) * Math.exp(-t / 0.006)),
      // Two tonnes stop: a drop in pitch one feels, and above it a crunch that small loudspeakers can play.
      thump: this.struck(c, 0.6, 2, (k) => [0, [148, 231][k], [0.8, 0.5][k], [0.075, 0.04][k]], (t, w) => Math.sin(2 * Math.PI * (52 * t + 2 * (1 - Math.exp(-t / 0.036)))) * Math.exp(-t / 0.085) + 2.8 * low(w, 0.09) * Math.exp(-t / 0.045)),
      // A door, a wing, a bonnet: no harmonics in common, struck and then buckling once more.
      sheet: this.struck(c, 1.1, 26, () => { const f = 170 * 16 ** r(); return [r.chance(0.3) ? r.range(0.03, 0.09) : r.range(0, 0.006), f, r.range(0.3, 1) * (300 / f) ** 0.35, r.range(0.25, 1) * 0.17 * (300 / f) ** 0.55]; }, (t, w) => 2.2 * low(w, 0.4) * (Math.exp(-t / 0.028) + (t > 0.05 ? 0.6 * Math.exp(-(t - 0.05) / 0.04) : 0))),
      rattle: this.struck(c, 1, 45, (k) => { const tick = Math.floor(k / 3), at = 0.06 + 0.8 * (tick / 15) ** 1.3; return [at + r.range(0, 0.012), r.range(750, 3000), r.range(0.3, 1) * Math.exp(-at / 0.3), r.range(0.006, 0.022)]; }),
      glass: this.struck(c, 1.3, 48, () => { const at = 0.02 - 0.24 * Math.log(1 - 0.98 * r()); return [at, r.range(2400, 6400), r() ** 2 * Math.exp(-at / 0.5), r.range(0.01, 0.045)]; }),
      // A pipe standing in the pavement: the notes of a free bar, soon gone because the ground holds it.
      clonk: this.struck(c, 1, 5, (k) => [0, [186, 193, 513, 1004, 1662][k], [1, 0.6, 0.8, 0.45, 0.25][k], [0.17, 0.15, 0.1, 0.045, 0.02][k]], (t, w) => low(w, 0.3) * Math.exp(-t / 0.008)),
      // Up a kerb: one tyre, then the spring behind it.
      kerb: this.struck(c, 0.55, 0, () => [], (t, w) => { const n = low(w, 0.06), one = (u: number, k: number) => (u < 0 ? 0 : Math.sin(2 * Math.PI * (k * u + 1.1 * (1 - Math.exp(-u / 0.028)))) * Math.exp(-u / 0.06) + 3.6 * n * Math.exp(-u / 0.026)); return one(t, 68) + 0.75 * one(t - 0.115, 59); }),
    };
  }

  // ---- every frame ----

  update(dt: number, s: CarState, f: Frame, info: Heard = {}) {
    const m = this.made, c = this.ctx; if (!m || !c) return; const now = c.currentTime, set = (p: AudioParam, v: number, slow = 0.05) => p.setTargetAtTime(v, now, slow); this.heard = now;
    this.eye.x = f.eye.x; this.eye.y = f.eye.y; this.eye.z = f.eye.z; this.yaw = s.yaw;
    // These two are kept up to date even in a menu, or coming back from it would bang and howl.
    const hurt = this.blows.next(s, now), { last } = this, rear = s.spinRear ?? s.spin; if (dt > 0) { const over = ((Math.abs(rear - last.rear) - Math.abs(s.spin - last.spin)) * (s.size?.wheelRadius ?? 0.36)) / dt; this.over += ((Math.abs(over) < 90 ? over : 0) - this.over) * (1 - Math.exp(-dt / 0.05)); } last.rear = rear; last.spin = s.spin;
    set(m.scene.gain, info.muted ? 0 : 1, info.muted ? 0.07 : 0.25); if (info.muted) return;
    const v = Math.abs(s.speed), pace = rush(v), t = f.t, x = s.position.x, z = s.position.z;
    if (!this.asked) void this.gather();
    // A change of gear: for a moment the engine has nothing to push against. Changing down, a hard driver gives it a stab of throttle so that it catches up.
    const own = s.nature ?? NATURE, firm = own.shift.hard, load = clamp(s.throttle, 0, 1), cut = s.cut ?? 0; if (s.gear !== last.gear) { this.change(s, last.gear, load, firm, now); last.gear = s.gear; } this.blip *= Math.exp(-dt / 0.13); const work = Math.max(load * (1 - 0.85 * cut), 0.7 * this.blip), turns = clamp(s.rpm + 0.1 * this.blip - 0.05 * firm * cut, 0, 1);

    // Engine. At idle it never quite settles.
    const lope = (Math.sin(t * 5.1) * 0.5 + Math.sin(t * 8.3 + 1) * 0.3 + Math.sin(t * 2.2) * 0.4) * (1 - smooth(0.02, 0.18, s.rpm)), rate = (own.idle + (own.full - own.idle) * turns + lope * 11) / REV; set(m.soft.playbackRate, rate, 0.03); set(m.hard.playbackRate, rate, 0.03);
    set(m.softG.gain, 0.62 - 0.32 * work); set(m.hardG.gain, 0.06 + 0.62 * work); set(m.open.frequency, 330 + 620 * work + 620 * s.rpm, 0.07); const tape = own.tape ? this.reels.get(own.tape) : null, power = own.loud * (0.62 + 0.42 * work + 0.2 * s.rpm + lope * 0.05) * (1 - (0.4 + 0.2 * firm) * cut * load) * (1 + 0.3 * Math.max(0, pace - 1)); if (tape === undefined) void this.load(own.tape!);
    set(m.v8.gain, tape ? 0 : 0.26 * power, tape ? 0.4 : 0.05); for (const r of this.reels.values()) if (r && r !== tape) set(r.out.gain, 0);
    if (load > last.throttle) this.push = Math.min(1, this.push + (load - last.throttle) * 1.6); this.push *= Math.exp(-dt / 0.7); if (tape) { set(tape.out.gain, tape.pipe.loud * power * (1 + tape.pipe.kick * this.push)); this.turn(tape, set, rate * REV / own.idle, turns, work, own.full / own.idle); } set(m.intake.gain, 0.05 * load * (0.3 + s.rpm));
    // Foot off the pedal: the exhaust breathes out.
    if (firm > 0.5 && last.throttle - load > 0.02 && last.throttle > 0.5 && s.rpm > 0.5) this.pop(0.34, now);
    if (last.throttle - load > 0.002 && s.rpm > 0.15) this.sigh = Math.min(1, this.sigh + (last.throttle - load) * 2.2); this.sigh *= Math.exp(-dt / 0.55); set(m.sigh.gain, 0.16 * this.sigh * (0.4 + s.rpm)); last.throttle = load;

    // Wheels and air. Turning scrubs a little.
    const scrub = Math.abs(s.steer) * smooth(1, 6, v), wild = info.wild, wet = wild ? 0 : 1, loose = s.loose ?? 0, hard = 1 - loose; set(m.tyre.gain, wet * (0.2 * pace ** 1.15 + 0.05 * scrub)); set(m.dry.gain, (1 - wet) * (1 - 0.5 * loose) * (0.19 * pace ** 1.2 + 0.05 * scrub)); set(m.hiss.gain, wet * 0.15 * pace ** 1.5); set(m.hissF.frequency, 1500 + 1300 * pace); set(m.floor.gain, (0.24 + 0.2 * loose) * pace); set(m.windF.frequency, 380 * Math.max(1, pace)); set(m.wind.gain, 0.17 * pace * pace * (1 + 0.25 * Math.sin(t * 0.9) * Math.sin(t * 0.37)));
    if (dt > 0) { const rise = (s.heave - last.heave) / dt, kick = Math.abs(rise - last.rise) / dt; if (kick > 0.55 * Math.max(1, v / 16.7) && v > 2 && now - last.thud > 0.32) { last.thud = now; this.shot(m.thud, clamp(kick * 0.09, 0, 0.13), 0, 0.9 + this.r() * 0.2, 0.1); } last.heave = s.heave; last.rise = rise; }

    // Tyres that have let go. The faster they rub, the higher. On a dry road nothing splashes, on a meadow nothing howls: stalks and earth fly instead, also when it only rolls.
    const tyres = rub(this.rubber, s.slip ?? 0, s.slide ?? 0, v, this.over), fast = Math.min(tyres.fast, 18), { shelf } = this;
    if (shelf) {
      const { loud, rate } = ground(this.treads, tyres, v, pace, wet, loose, rasp(s.scrape ?? 0, v), t); set(shelf.open.frequency, 2200 + 420 * fast + 2600 * loud.scrape + 1500 * loose * Math.min(1, pace), 0.07);
      for (const name in shelf.loops) { const k = name as Loop, { from, gain } = shelf.loops[k]; set(gain.gain, LEVEL[k] * loud[k], k === 'scrape' ? 0.03 : 0.05); if (loud[k] > 0.001) set(from.playbackRate, rate[k]); }
    } else { set(m.scrub.gain, 0.16 * Math.max(tyres.scrub, loose * 0.6 * tyres.howl)); set(m.howl.gain, 0.13 * tyres.howl * hard); set(m.spray.gain, 0.14 * Math.max(tyres.spray * Math.max(wet, 0.25, loose), 0.35 * loose * Math.min(1, pace)));
    if (fast > 0.1 || loose > 0) { set(m.scrubs.playbackRate, 0.65 + 0.045 * fast); set(m.drops.playbackRate, 0.75 + 0.03 * fast); for (let i = 0; i < NOTES.length; i++) set(m.notes[i].frequency, NOTES[i] * (400 + 30 * fast) * (1 + 0.05 * Math.sin(t * WAVER[i] + i) + 0.035 * Math.sin(t * WAVER[i] * 2.3 + 2 * i))); }
      set(m.rasp.gain, 0.135 * rasp(s.scrape ?? 0, v), 0.03); set(m.rasps.playbackRate, 0.6 + 0.045 * Math.min(v, 20));
    }
    if (hurt) { last.thud = now; this.crash(hurt); }

    if (wild) this.outside(now, t, wild, set); else if (this.was) { for (const g of [m.grass, m.leaves, m.water]) set(g.gain, 0, 0.3); } this.was = !!wild; if (wild) { for (const g of [...m.far, m.hum, m.pass, m.rail]) set(g.gain, 0, 0.3); set(m.send.gain, 0.12, 0.3); this.relay(t, info); this.clicks = Math.max(0, this.clicks - dt * 9); return; }

    // The city around.
    const edge = 1 - 0.45 * smooth(110, 180, x); m.far.forEach((g, i) => set(g.gain, edge * (0.075 + 0.022 * Math.sin(t * (i ? 0.13 : 0.19) + i * 2) + 0.016 * Math.sin(t * 0.47 + i)), 0.5));
    const { x0, x1, z0, z1 } = PLAZA.kerb, square = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)), row = Math.abs(z - STREETS[1].at); set(m.hum.gain, 0.011 * (1 - smooth(4, 45, square)) + 0.008 * (1 - smooth(4, 30, row)), 0.3);
    let near = 0, side = 0; for (const o of f.vehicles) { if (Math.abs(o.speed) < 0.6) continue; const dx = o.x - x, dz = o.z - z, d2 = dx * dx + dz * dz; if (d2 > 1600) continue; const k = (Math.abs(o.speed) / 9) / (1 + d2 / 26); if (k > near) { near = k; side = this.side(o.x, o.z); } } set(m.pass.gain, 0.2 * Math.min(1, near), 0.09); set(m.passP.pan, side * 0.8, 0.09);
    const under = 1 - smooth(8, 26, Math.abs(x - EL.x)); set(m.send.gain, 0.5 + 0.45 * under, 0.3);
    const on = info.train?.on ? 1 : 0, away = Math.hypot(x - EL.x, 5.5, on ? Math.max(0, Math.abs(z - info.train!.z) - 31) : 999), loud = on / (1 + (away / 19) ** 2); set(m.rail.gain, 0.52 * loud, 0.12); set(m.railF.frequency, 260 + 1100 * loud, 0.15); if (on) set(m.railP.pan, this.side(EL.x, info.train!.z) * 0.6 * smooth(6, 30, away), 0.15);

    this.relay(t, info);
    if (now > this.siren) { this.siren = now + this.r.range(70, 150); this.wail(now); }
    this.clicks = Math.max(0, this.clicks - dt * 9);
  }

  /** Three recordings become one engine. Real pitch rises with the turns; tape stretched that far would squeak, so here it rises less: not quite twofold from rest to flat out, where the strongest note is the real beat of the cylinders. Most of that rise is kept for the upper half (`BEND`), where the gears are changed: there a step is heard best. */
  private turn(tape: Reel, set: (p: AudioParam, v: number, slow?: number) => void, turns: number, rpm: number, load: number, most: number) {
    const pitch = 1 + (Math.pow(most, tape.pipe.stretch) - 1) * (turns > 1 ? Math.pow((turns - 1) / (most - 1), BEND) : (turns - 1) / 3), rolling = smooth(0.03, 0.3, rpm), pull = load * (0.45 + 0.55 * rolling); for (const s of [tape.idle, tape.cruise, tape.load]) set(s.from.playbackRate, pitch * s.pitch, 0.04);
    set(tape.idle.gain.gain, tape.pipe.rest * Math.sqrt(1 - rolling) * (1 - 0.35 * pull), 0.09); set(tape.cruise.gain.gain, Math.sqrt(rolling) * (1 - 0.6 * pull), 0.09); set(tape.load.gain.gain, 0.95 * Math.sqrt(pull), 0.07);
    const [shut, wide] = tape.pipe.open; set(tape.open.frequency, shut + (wide - shut) * Math.min(1, 0.65 * load + 0.25 * rpm + 0.3 * tape.pipe.kick * this.push), 0.08);
  }

  private was = false; private bird = 2;
  private relay(t: number, info: Heard) { const lit = (info.left || info.right) === true && blinks(t); if (lit !== this.tick) { this.tick = lit; this.shot(this.made!.relay, 0.055, -0.15, lit ? 1 : 0.8, 0); } }
  /** Wind in gusts, water, and now and then a bird. Up on the pass there is mostly wind. */
  private outside(now: number, t: number, w: NonNullable<Heard['wild']>, set: (p: AudioParam, v: number, slow?: number) => void) {
    const m = this.made!, gust = 0.5 + 0.28 * Math.sin(t * 0.31) + 0.22 * Math.sin(t * 0.83 + 1.7) * Math.sin(t * 0.17); set(m.grass.gain, (0.034 + 0.06 * gust) * (1 + 0.9 * w.high), 0.4); set(m.grassF.frequency, 620 + 620 * gust + 300 * w.high, 0.4); set(m.leaves.gain, 0.055 * w.trees * (0.35 + gust), 0.5); set(m.water.gain, 0.13 * w.water, 0.4);
    if (now > this.bird) { this.bird = now + this.r.range(2.2, 9) * (1 + 1.5 * w.high) / (1 + 0.9 * w.trees); this.sing(now, w.trees); }
  }
  /** A bird somewhere beside the road: a few quick notes that bend, never the same twice. */
  private sing(now: number, trees: number) {
    const m = this.made!, c = this.ctx!, { r } = this, o = c.createOscillator(), g = m.gain(0), p = c.createStereoPanner(), high = r.range(2600, 4300), notes = r.int(2, trees > 0.5 ? 7 : 5), kind = r(), loud = r.range(0.006, 0.02); o.type = 'sine'; p.pan.value = r.range(-0.9, 0.9); let at = now + 0.03;
    for (let i = 0; i < notes; i++) { const long = kind < 0.4 ? r.range(0.05, 0.09) : r.range(0.1, 0.24), from = high * r.range(0.86, 1.16), to = from * (kind < 0.7 ? r.range(0.72, 0.95) : r.range(1.05, 1.3)); o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + long); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud, at + long * 0.25); g.gain.linearRampToValueAtTime(0, at + long); at += long + r.range(0.03, kind < 0.4 ? 0.07 : 0.2); }
    m.chain(o, g, p, m.scene); m.wet(g, 0.8); o.start(now); o.stop(at + 0.1); o.onended = () => { p.disconnect(); g.disconnect(); };
  }

  /** -1 left to 1 right of the way the car faces. */
  private side(x: number, z: number) { const dx = x - this.eye.x, dz = z - this.eye.z, d = Math.hypot(dx, dz) || 1; return clamp((dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw)) / d, -1, 1); }
  /** One blow, from where it fell. Hard ones are deeper. */
  private crash(b: Bang) {
    const m = this.made!, pan = this.side(b.x, b.z) * 0.7, rate = 1.14 - 0.2 * clamp(b.force / 12, 0, 1); if (this.shelf) { const parts = strike(b.what, b.force); for (const k in parts) this.take(k as Take, parts[k as Take]! * 0.82, pan, rate * (0.95 + this.r() * 0.1), 0.35, m.crash); return; } const parts = blow(b.what, b.force); for (const k in parts) { const loud = parts[k as Layer]!; if (loud > 0.01) this.shot(m[k as Layer], loud, pan, rate * (0.95 + this.r() * 0.1), 0.42, m.crash); }
  }
  /** What one hears when the gear changes: a latch in oil, or a lever that goes home in the middle of the change, and the exhaust that spits. */
  private change(s: CarState, was: number, load: number, firm: number, now: number) {
    if (!was || !s.gear) return; const up = s.gear > was && was > 0, hard = firm > 0.5, late = hard ? (s.nature ?? NATURE).shift.time * 0.3 : 0.04; this.take(hard ? 'gear-hard' : 'gear-soft', (hard ? 0.34 : 0.18) * (0.45 + 0.55 * load), 0, (up ? 1 : 0.93) * (0.96 + this.r() * 0.08), 0.1, undefined, late);
    if (hard && up && load > 0.6) this.pop(0.5 * load, now); if (hard && !up && s.gear > 0 && was > 0) this.blip = 1;
  }
  /** Unburnt fuel goes off in the side pipes. Never twice within a second. */
  private pop(loud: number, now: number) { if (now - this.popped < 1) return; this.popped = now; this.take('pops', loud, 0, 0.9 + this.r() * 0.2, 0.45); }
  /** One of the short recordings; the two of a kind take turns. */
  private take(name: Take, loud: number, pan: number, rate: number, echo: number, into?: AudioNode, late = 0) { const both = this.shelf?.takes[name]; if (!both || loud < 0.01) return; const { buffer, from } = both[this.turns++ % both.length]; this.shot(buffer, loud, pan, rate, echo, into, late, from); }
  private shot(b: AudioBuffer, loud: number, pan: number, rate: number, echo: number, into: AudioNode = this.made!.scene, late = 0, from = 0) {
    const m = this.made!, c = this.ctx!, s = c.createBufferSource(), g = m.gain(loud), p = c.createStereoPanner(); s.buffer = b; s.playbackRate.value = rate; p.pan.value = pan; m.chain(s, g, p, into); if (echo) m.wet(g, echo); s.start(late ? c.currentTime + late : 0, from); s.onended = () => { p.disconnect(); g.disconnect(); };
  }

  /** Somebody took a picture there. */
  shutter(at: At) {
    if (!this.made || this.clicks > 6) return; this.clicks++; const d = Math.hypot(at.x - this.eye.x, at.y - this.eye.y, at.z - this.eye.z); if (d > 45) return;
    this.shot(this.made.snap, 0.16 / (1 + d * 0.22), this.side(at.x, at.z) * 0.8, 0.62 + this.r() * 0.2, 0.25);
  }

  /** Two trumpets a third apart, as long as the ring on the wheel is pressed. */
  horn(on: boolean) {
    const m = this.made, c = this.ctx; if (!on) { this.blow?.stop(); this.blow = null; return; } if (!m || !c || this.blow) return;
    const now = c.currentTime, g = m.gain(0), tone = m.filter('lowpass', 2900, 0.6), oscs: OscillatorNode[] = []; m.chain(g, m.filter('highpass', 210), m.filter('peaking', 820, 1, 3), tone, m.scene); m.wet(tone, 0.55); g.gain.setTargetAtTime(0.28, now, 0.014);
    for (const [f, a] of [[311.1, 1], [392, 0.9]]) for (const d of [-3, 4]) { const o = c.createOscillator(), k = m.gain(a * 0.5); o.setPeriodicWave(m.wave); o.frequency.setValueAtTime(f * 0.965, now); o.frequency.setTargetAtTime(f, now, 0.022); o.detune.value = d; m.chain(o, k, g); o.start(now); oscs.push(o); }
    this.blow = { stop: () => { const end = Math.max(c.currentTime, now + 0.13); g.gain.setTargetAtTime(0, end, 0.035); for (const o of oscs) { o.frequency.setTargetAtTime(o.frequency.value * 0.985, end, 0.05); o.stop(end + 0.4); } oscs[0].onended = () => { g.disconnect(); tone.disconnect(); }; } };
  }

  /** A siren many blocks away, more echo than sound, wandering from one side to the other. */
  private wail(now: number) {
    const m = this.made!, c = this.ctx!, long = this.r.range(13, 19), o = c.createOscillator(), g = m.gain(0), low = m.filter('lowpass', 950, 0.5), p = c.createStereoPanner(), from = this.r.chance(0.5) ? -0.8 : 0.8; o.type = 'triangle';
    o.frequency.setValueAtTime(520, now); for (let t = 0; t < long; t += 4.4) { o.frequency.exponentialRampToValueAtTime(1010, now + t + 1.7); o.frequency.exponentialRampToValueAtTime(520, now + t + 4.4); }
    g.gain.setTargetAtTime(0.011, now, 3); g.gain.setTargetAtTime(0, now + long * 0.6, 2); p.pan.setValueAtTime(from, now); p.pan.linearRampToValueAtTime(-from * 0.6, now + long); m.chain(o, low, g, p, m.scene); m.wet(g, 1.6); o.start(now); o.stop(now + long + 5); o.onended = () => { p.disconnect(); g.disconnect(); };
  }
}
