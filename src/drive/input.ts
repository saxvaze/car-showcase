import { clamp } from '../core/math';
import type { Controls } from '../core/types';

export type Action = 'camera' | 'cinema' | 'photo' | 'lights' | 'horn' | 'road' | 'menu';
const KEYS: Record<string, Action> = { KeyC: 'camera', KeyK: 'cinema', KeyP: 'photo', KeyL: 'lights', KeyH: 'horn', KeyR: 'road', Escape: 'menu' };
/** Standard gamepad: Y, X, back, up, stick press, B, start. */
const PAD: [number, Action][] = [[3, 'camera'], [2, 'cinema'], [8, 'photo'], [12, 'lights'], [10, 'horn'], [1, 'road'], [9, 'menu']];
const DRIVE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);

/** Sticks never rest exactly in the middle, and small movements should steer finely. */
export function stick(x: number, dead = 0.12) { const a = Math.abs(x); return a < dead ? 0 : Math.sign(x) * Math.pow((a - dead) / (1 - dead), 1.6); }

/** Keyboard and gamepad as one. Eases nothing: the car does that by itself. */
export class Input {
  /** Off while a menu has the keyboard. Keys that were held are forgotten. */
  get enabled() { return this.on_; }
  set enabled(v: boolean) { if (this.on_ && !v) this.release(); this.on_ = v; }
  private on_ = true; private held = new Set<string>(); private pads = new Map<Action, boolean>(); private list = new Map<Action, ((down: boolean) => void)[]>(); private out: Controls = { throttle: 0, brake: 0, steer: 0, handbrake: false }; private stop = new AbortController();

  constructor(target: EventTarget | null = typeof window === 'undefined' ? null : window) {
    if (!target) return; const o = { signal: this.stop.signal };
    target.addEventListener('keydown', (e) => this.key(e as KeyboardEvent, true), o); target.addEventListener('keyup', (e) => this.key(e as KeyboardEvent, false), o); target.addEventListener('blur', () => this.release(), o);
  }
  /** Runs on every press. The horn also hears when it is let go: `down` is false then. */
  on(action: Action, fn: (down: boolean) => void) { const l = this.list.get(action) ?? []; l.push(fn); this.list.set(action, l); return this; }
  dispose() { this.release(); this.stop.abort(); }

  private tell(a: Action, down: boolean) { if (down || a === 'horn') for (const fn of this.list.get(a) ?? []) fn(down); }
  private release() { this.held.clear(); for (const [a, was] of this.pads) if (was && a === 'horn') this.tell(a, false); if (this.horn) { this.horn = false; this.tell('horn', false); } }
  private horn = false;
  private key(e: KeyboardEvent, down: boolean) {
    const t = e.target as HTMLElement | null; if (!this.on_ || (t && /^(input|select|textarea)$/i.test(t.tagName ?? '') && (t as HTMLInputElement).type !== 'range')) return;
    // Shortcuts belong to the browser. A key let go is always heard, or it would stick.
    if (down && (e.ctrlKey || e.metaKey || e.altKey)) return; const a = KEYS[e.code];
    if (DRIVE.has(e.code)) { if (down) this.held.add(e.code); else this.held.delete(e.code); e.preventDefault?.(); }
    else if (a && !e.repeat) { if (a === 'horn') { if (down === this.horn) return; this.horn = down; } this.tell(a, down); if (down) e.preventDefault?.(); }
  }

  /** What is asked of the car right now. Also reads the gamepad's buttons, so call it every frame. */
  controls(): Controls {
    const h = this.held, { out } = this, is = (...k: string[]) => (k.some((x) => h.has(x)) ? 1 : 0); out.throttle = is('KeyW', 'ArrowUp'); out.brake = is('KeyS', 'ArrowDown'); out.steer = is('KeyA', 'ArrowLeft') - is('KeyD', 'ArrowRight'); out.handbrake = h.has('Space');
    const pad = this.on_ && typeof navigator !== 'undefined' ? navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard') : null;
    if (pad) {
      const b = (i: number) => pad.buttons[i]?.value ?? 0; out.throttle = Math.max(out.throttle, b(7)); out.brake = Math.max(out.brake, b(6)); out.steer = clamp(out.steer - stick(pad.axes[0] ?? 0) - b(15) + b(14), -1, 1); out.handbrake ||= b(0) > 0.5;
      for (const [i, a] of PAD) { const down = b(i) > 0.5, was = this.pads.get(a) ?? false; if (down !== was) { this.pads.set(a, down); this.tell(a, down); } }
    }
    if (!this.on_) { out.throttle = out.brake = out.steer = 0; out.handbrake = false; } return out;
  }
}
