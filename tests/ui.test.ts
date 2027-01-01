import { describe, expect, it } from 'vitest';
import { DIAL, filmBar, gearLetter, gearRow, gearShown, needleAt, nextStop, Quiet, type Stop, Tips } from '../src/ui/rules';
import { bend, wordmark } from '../src/ui/script';

const at = (x: number, y: number, o: Partial<Stop> = {}): Stop => ({ x, y, w: 40, h: 20, ...o });

describe('arrows', () => {
  // A garage screen: views down the right side, paints on the line, the button below.
  const screen = [at(900, 100, { group: 'view', chosen: true }), at(900, 140, { group: 'view' }), at(900, 180, { group: 'view' }), at(600, 400, { group: 'paint' }), at(650, 400, { group: 'paint', chosen: true }), at(700, 400, { group: 'paint' }), at(850, 500)];
  it('walk inside a group first', () => { expect(nextStop(screen, 0, 'down')).toBe(1); expect(nextStop(screen, 4, 'right')).toBe(5); expect(nextStop(screen, 4, 'left')).toBe(3); });
  it('enter another group at its chosen one', () => { expect(nextStop(screen, 6, 'up')).toBe(4); });
  it('leave a group at its end', () => { expect(nextStop(screen, 2, 'down')).not.toBe(2); expect(nextStop(screen, 5, 'down')).toBe(6); });
  it('stay when there is nothing that way', () => { expect(nextStop(screen, 0, 'right')).toBe(0); expect(nextStop([at(0, 0)], 0, 'left')).toBe(0); });
  it('reach a group nobody has chosen from', () => { expect(nextStop([at(0, 0), at(0, 60, { group: 'map' })], 0, 'down')).toBe(1); });
  it('survive an empty screen', () => { expect(nextStop([], 0, 'left')).toBe(-1); });
});

describe('dashboard', () => {
  it('keeps the needle on the dial', () => { expect(needleAt(0)).toBe(0); expect(needleAt(-12)).toBeCloseTo(12 / DIAL.to); expect(needleAt(500)).toBe(1); });
  it('shows the chosen gear of an automatic, and the gate of a car changed by hand', () => {
    expect(gearShown(3)).toEqual({ lit: 'D', step: '3' }); expect(gearShown(-1)).toEqual({ lit: 'R', step: '' }); expect(gearShown('D')).toEqual({ lit: 'D', step: '' });
    expect(gearRow(4)).toEqual(['R', 'N', '1', '2', '3', '4']); for (const g of [-1, 0, 1, 4]) expect(gearRow(4)).toContain(gearShown(g, 4).lit); expect(gearShown(2, 4)).toEqual({ lit: '2', step: '' });
  });
  it('knows gears by letter and by number', () => { expect(['R', 'D', 'P', -1, 0, 3, '2'].map(gearLetter)).toEqual(['R', 'D', 'P', 'R', 'N', 'D', 'D']); });
  it('falls silent when driving steadily and speaks again on news', () => {
    const q = new Quiet(5, 9); let on = true; for (let i = 0; i < 60; i++) on = q.update(0.1, 30, 'Grand Av'); expect(on).toBe(false);
    expect(q.update(0.1, 31, 'Grand Av')).toBe(false); expect(q.update(0.1, 31, 'W 38 St')).toBe(true);
    for (let i = 0; i < 60; i++) on = q.update(0.1, 31, 'W 38 St'); expect(on).toBe(false); expect(q.update(0.1, 42, 'W 38 St')).toBe(true);
    for (let i = 0; i < 60; i++) on = q.update(0.1, 42, 'W 38 St'); expect(q.update(0.1, 0, 'W 38 St')).toBe(true);
  });
  it('drops a key hint after its first use, and all of them in time', () => {
    const t = new Tips(undefined, 20), all = t.shown.length; expect(t.press('KeyC')).toBe(true); expect(t.press('KeyC')).toBe(false); expect(t.press('KeyZ')).toBe(false);
    expect(t.shown.length).toBe(all - 1); expect(t.shown.some((x) => x.label === 'Camera')).toBe(false); expect(t.press('ArrowUp')).toBe(true); expect(t.press('KeyW')).toBe(false); t.update(21); expect(t.shown).toEqual([]);
  });
  it('makes slim film bars on every screen', () => { for (const [w, h] of [[1600, 900], [1180, 680], [3440, 1440]]) { const b = filmBar(w, h); expect(b).toBeGreaterThan(h * 0.04); expect(b).toBeLessThan(h * 0.09); } });
});

describe('the name', () => {
  it('is one unbroken rod: neighbouring beads overlap', () => { const d = bend([[0, 0], [1, 1], [2, 0]], 0.02, 0.1); for (let i = 1; i < d.length; i++) expect(Math.hypot(d[i].x - d[i - 1].x, d[i].y - d[i - 1].y)).toBeLessThan(0.05); });
  it('stands on its line and runs out into it', () => { const m = wordmark(), last = m.dots.reduce((a, b) => (b.x > a.x ? b : a)); expect(Math.abs(last.y)).toBeLessThan(0.05); expect(last.r).toBeLessThan(0.02); expect(m.bottom).toBeGreaterThan(-0.4); });
});
