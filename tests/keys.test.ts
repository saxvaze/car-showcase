import { afterEach, describe, expect, it, vi } from 'vitest';
import { Input, stick, type Action } from '../src/drive/input';
import { KEYS, TIPS } from '../src/ui/rules';

const ACTIONS: Action[] = ['camera', 'cinema', 'photo', 'lights', 'horn', 'road', 'menu'];
/** What the car or the app does with a key: names of actions, or what the driver asks for. */
function answers(code: string): string[] {
  const t = new EventTarget(), i = new Input(t), heard: string[] = []; for (const a of ACTIONS) i.on(a, (down) => { if (down) heard.push(a); });
  t.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { code })); const c = i.controls(); if (c.throttle) heard.push('go'); if (c.brake) heard.push('stop'); if (c.steer > 0) heard.push('left'); if (c.steer < 0) heard.push('right'); if (c.handbrake) heard.push('hold'); i.dispose(); return heard;
}
const codeOf = (cap: string) => (cap === 'Space' ? 'Space' : cap === 'Esc' ? 'Escape' : 'Key' + cap);

describe('the keys the screen promises', () => {
  it('do what is written beside them', () => {
    const want: Record<string, string[]> = { Drive: ['go', 'left', 'stop', 'right'], 'Handbrake, brings the tail round': ['hold'], 'Spin the wheels': ['go', 'hold'], 'Back on the road': ['road'], 'Next camera': ['camera'], 'Cinema, it drives itself': ['cinema'], Photo: ['photo'], Lights: ['lights'], Horn: ['horn'], Menu: ['menu'] };
    expect(KEYS.map(([, label]) => label).sort()).toEqual(Object.keys(want).sort()); for (const [caps, label] of KEYS) expect(caps.flatMap((k) => answers(codeOf(k))), label).toEqual(want[label]);
  });
  it('are all heard, and a hint goes away for every key that does its job', () => { for (const t of TIPS) for (const code of t.codes) expect(answers(code), code).toHaveLength(1); for (const t of TIPS) for (const cap of t.keys) expect(t.codes).toContain(codeOf(cap)); });
  it('have no hint missing for anything the app listens to', () => { const hinted = new Set(TIPS.flatMap((t) => t.codes.flatMap(answers))); for (const a of ACTIONS) expect(hinted, a).toContain(a); });
});

describe('a gamepad', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('rests in the middle, steers finely near it and fully at the end', () => { expect(stick(0.1)).toBe(0); expect(stick(-0.1)).toBe(0); expect(stick(1)).toBeCloseTo(1, 9); expect(stick(-1)).toBeCloseTo(-1, 9); expect(stick(0.4)).toBeLessThan(0.2); let last = 0; for (let x = 0; x <= 1; x += 0.02) { expect(stick(x)).toBeGreaterThanOrEqual(last); last = stick(x); } });
  it('drives with triggers and stick, and presses each button once', () => {
    const buttons = Array.from({ length: 17 }, () => ({ value: 0 })), pad = { connected: true, mapping: 'standard', axes: [0, 0], buttons }; vi.stubGlobal('navigator', { getGamepads: () => [null, pad] });
    const i = new Input(null), heard: string[] = []; for (const a of ACTIONS) i.on(a, (down) => heard.push(a + (down ? '' : ' off')));
    buttons[7].value = 0.6; pad.axes[0] = -1; let c = i.controls(); expect(c.throttle).toBe(0.6); expect(c.steer).toBeCloseTo(1, 9); pad.axes[0] = 1; expect(i.controls().steer).toBeCloseTo(-1, 9);
    buttons[3].value = 1; i.controls(); i.controls(); buttons[3].value = 0; i.controls(); buttons[10].value = 1; i.controls(); buttons[10].value = 0; i.controls(); buttons[1].value = 1; i.controls(); buttons[1].value = 0; i.controls(); expect(heard).toEqual(['camera', 'horn', 'horn off', 'road']);
    i.enabled = false; c = i.controls(); expect([c.throttle, c.steer]).toEqual([0, 0]);
  });
});
