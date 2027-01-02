import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { START } from '../src/city/plan';
import { LAYER, type Frame, type Kit } from '../src/core/types';
import { createFleet, paintFor } from '../src/traffic/models';
import { Body } from '../src/traffic/models/body';
import { FINE, THIN } from '../src/traffic/models/build';
import { hullOf, KINDS, LIMIT } from '../src/traffic/models/kinds';
import { M, type Model } from '../src/traffic/models/model';
import { cross, dot, normalOf, sub, unit, type V3 } from '../src/traffic/models/shell';
import { wheel } from '../src/traffic/models/wheel';

const built = KINDS.map((k) => ({ k, body: new Body(k.form), near: k.build('near'), low: k.build('low') }));
const reach = (m: Model) => { let x = 0, z = 0, low = 9, high = 0; for (let i = 0; i < m.pos.length; i += 3) { x = Math.max(x, Math.abs(m.pos[i])); z = Math.max(z, Math.abs(m.pos[i + 2])); low = Math.min(low, m.pos[i + 1]); high = Math.max(high, m.pos[i + 1]); } return { x, z, low, high }; };

/** Share of the painted area whose shading is more than 0.04 radians away from the shape. */
function dented(body: Body, { pos, nor, info, idx }: Model): number {
  let all = 0, bad = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const t = [idx[i], idx[i + 1], idx[i + 2]], m = info[t[0] * 4]; if (m !== M.Paint && m !== M.Livery) continue;
    const [a, b, c] = t.map((v): V3 => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]); if ([a, b, c].some((p) => Math.abs(body.g(...p)) > 0.001)) continue; // mirrors, handles, pressed panels
    const mid = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3) as V3, n = [0, 1, 2].map((k) => t.reduce((s, v) => s + nor[v * 3 + k], 0)) as V3, area = Math.hypot(...cross(sub(b, a), sub(c, a))) / 2;
    all += area; if (dot(unit(n), normalOf(body.g, mid)) < Math.cos(0.04)) bad += area;
  }
  return bad / all;
}

describe('fleet', () => {
  it('has the five kinds in the order the pictures on their sides rely on', () => {
    expect(KINDS.map((k) => k.id)).toEqual(['cab', 'sedan', 'suv', 'crossover', 'van']);
    expect(KINDS.every((k) => k.weight > 0)).toBe(true);
  });

  it.each(built)('$k.id has the size of a real car and fits its footprint', ({ k, near, low }) => {
    const h = hullOf(k.form), a = reach(near.solid), b = reach(low.solid);
    expect(h.halfL * 2).toBeGreaterThan(4.4); expect(h.halfL * 2).toBeLessThan(6);
    for (const r of [a, b]) { expect(r.x).toBeLessThan(h.halfL + 0.06); expect(r.low).toBeGreaterThan(-0.01); expect(r.high).toBeLessThan(2.5); }
    // Mirrors stand out further than the body, as they do on the street, but not by more than a hand and a half.
    expect(a.z).toBeLessThan(h.halfW + 0.32); expect(Math.abs(b.high - a.high)).toBeLessThan(0.08);
  });

  it.each(built)('$k.id is a clean mesh within its budget', ({ near, low }) => {
    for (const m of [near.solid, near.glass, low.solid]) {
      expect(m.pos.every(Number.isFinite)).toBe(true); expect(Math.max(...[0].concat(m.idx.slice(0, 1000)))).toBeLessThan(m.pos.length / 3);
      for (let i = 0; i < m.nor.length; i += 3) expect(Math.abs(Math.hypot(m.nor[i], m.nor[i + 1], m.nor[i + 2]) - 1)).toBeLessThan(0.02);
    }
    expect(near.solid.tris + near.glass.tris).toBeLessThan(24000); expect(low.solid.tris).toBeLessThan(2000);
  });

  // A door shows a bend of two degrees as a dent. Tiny triangles in corners may be off, so this counts area.
  it.each(built)('$k.id has paint that reflects like the shape and not like triangles', ({ body, near }) => { expect(dented(body, near.solid)).toBeLessThan(0.01); });
  it('would notice the dents of a coarser mesh', () => {
    const fine = { ...FINE.near }, thin = { ...THIN.near }; Object.assign(FINE.near, { turn: 9 }); Object.assign(THIN.near, { gloss: 0.075 });
    const rough = KINDS[1].build('near').solid; Object.assign(FINE.near, fine); Object.assign(THIN.near, thin); expect(dented(built[1].body, rough)).toBeGreaterThan(0.03);
  });

  it('gives every seed one paint, cabs yellow, reds rare and dull', () => {
    let red = 0; for (let i = 0; i < 2000; i++) { const [r, g, b, metal] = paintFor(i, 'sedan'); expect(paintFor(i, 'sedan')).toEqual([r, g, b, metal]); if (r > g * 2 && r > b * 2) { red++; expect(r).toBeLessThan(0.1); } }
    expect(red).toBeGreaterThan(10); expect(red).toBeLessThan(140);
    const [r, g, b] = paintFor(5, 'cab'); expect(r).toBeGreaterThan(g); expect(g).toBeGreaterThan(b * 5);
  });

  it('moves a parked car that is hit, in every picture of it, and blurs it only while it moves', () => {
    // A drawing board and a graphics card that do nothing: only the numbers count here.
    const pen: any = new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : () => pen), set: () => true }); vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) });
    const none = () => (THREE as any).TSL.vec3(0), fleet = createFleet({ renderer: new Proxy({}, { get: () => () => null, set: () => true }), lamps: { add: () => new THREE.SpotLight(), power() {} }, mirror: { at: none }, probe: { env: none } } as unknown as Kit); vi.unstubAllGlobals();
    fleet.add(0, 3); fleet.park([{ kind: 1, x: 60, z: 40, yaw: 0, seed: 1 }, { kind: 2, x: 64, z: 40, yaw: 0, seed: 2 }]); const f = { dt: 1 / 60, t: 0, eye: new THREE.Vector3(64, 1, 46), focus: new THREE.Vector3(64, 0, 40) } as unknown as Frame; fleet.update!(f);
    /** Where the lists say the car at x is, and how far it has come since the picture before. */
    const look = (x: number) => { const out: number[] = []; fleet.object.traverse((o) => { const g = (o as THREE.Mesh).geometry, at = g?.getAttribute('iAt'), was = g?.getAttribute('iWas'); if (at && was) for (let i = 0; i < 4; i++) if (Math.abs(at.getX(i) - x) < 1e-3 && at.getY(i) === 40) { out.push(at.getX(i) - was.getX(i)); break; } }); return out; };
    const n = look(64).length; expect(n).toBeGreaterThan(3); for (const x of [64.25, 64.5]) { fleet.move(1, x, 40, 0); fleet.update!(f); expect(look(x)).toEqual(Array(n).fill(0.25)); expect(look(60).every((d) => d === 0)).toBe(true); } fleet.update!(f); expect(look(64.5)).toEqual(Array(n).fill(0)); expect(look(64)).toEqual([]);
  });

  it('shows whoever follows in the inside mirror, and only while somebody looks into it', () => {
    const pen: any = new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : () => pen), set: () => true }); vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) });
    const none = () => (THREE as any).TSL.vec3(0), fleet = createFleet({ renderer: new Proxy({}, { get: () => () => null, set: () => true }), lamps: { add: () => new THREE.SpotLight(), power() {} }, mirror: { at: none }, probe: { env: none } } as unknown as Kit); vi.unstubAllGlobals();
    // On Second Avenue, facing north: one car thirty metres behind, one as far ahead.
    const x = START.x; fleet.park([{ kind: 1, x, z: 150, yaw: 0, seed: 1 }, { kind: 1, x, z: 90, yaw: 0, seed: 2 }]); const back = new THREE.PerspectiveCamera(14, 3.6, 0.5, 900); back.coordinateSystem = THREE.WebGPUCoordinateSystem; back.layers.set(LAYER.ALL); back.layers.enable(LAYER.REAR); back.position.set(x, 1.2, 120); back.rotation.y = Math.PI; back.updateProjectionMatrix(); back.updateMatrixWorld();
    const seen = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(back.projectionMatrix, back.matrixWorldInverse), back.coordinateSystem), at = new THREE.Vector3(x, 1.2, 120), f = { dt: 1 / 60, t: 0, eye: at, focus: at, rear: null } as unknown as Frame, scene = new THREE.Scene();
    const drawn = () => { const out: number[] = []; for (const o of fleet.object.children as (THREE.Mesh & { count: number })[]) { (o.onBeforeRender as unknown as (...a: unknown[]) => void)(null, scene, back); const a = o.geometry.getAttribute('iAt'); for (let i = 0; i < o.count; i++) out.push(a.getY(i)); } return out; };
    fleet.update!(f); expect(drawn()).toEqual([]); f.rear = seen; fleet.update!(f); expect(drawn()).toEqual([150]); f.rear = null; fleet.update!(f); expect(drawn()).toEqual([]);
  });

  it('keeps the worst view inside 700,000 triangles', () => {
    const near = Math.max(...built.map((b) => b.near.solid.tris + b.near.glass.tris)) + 4 * wheel().tris, low = Math.max(...built.map((b) => b.low.solid.tris));
    expect(LIMIT.most * near + (LIMIT.seen + LIMIT.wet + 3 * LIMIT.cast) * low).toBeLessThan(700000);
  });
});
