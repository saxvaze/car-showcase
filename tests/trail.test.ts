import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { LOTS, START } from '../src/city/plan';
import { rng, turn } from '../src/core/math';
import type { CarState, Controls, Frame, Kit } from '../src/core/types';
import { sight } from '../src/drive/bed';
import { PlayerCamera, type CameraMode } from '../src/drive/cameras';
import { Drive } from '../src/drive/car';
import { HERO } from '../src/drive/shape';
import { createTrail, lightAt, MOST, rubs, smokes, sparksOf, sprays, thrown, type Row } from '../src/drive/trail';

/** Enough of a renderer to bake one texture that nobody looks at. */
const renderer = { coordinateSystem: THREE.WebGPUCoordinateSystem, toneMapping: 0, getRenderTarget: () => null, setRenderTarget() {}, render() {} } as unknown as THREE.WebGPURenderer;
const kit = { renderer, quality: 'high', lamps: {} } as unknown as Kit, H = 1 / 60;
const car = (): CarState => ({ position: new THREE.Vector3(), yaw: 0, speed: 0, steer: 0, spin: 0, pitch: 0, roll: 0, heave: 0, throttle: 0, brake: 0, reverse: false, rpm: 0, gear: 1, slide: 0, slip: 0, spinRear: 0, scrape: 0, bang: { n: 0, force: 0, x: 0, z: 0, nx: 0, nz: 0, what: 'wall' }, lie: { pitch: 0, roll: 0 }, size: HERO });
const frame = (s: CarState | null, dt = H) => ({ dt, t: 0, eye: new THREE.Vector3(), focus: new THREE.Vector3(), car: s, vehicles: [], walkers: [] }) as Frame;
/** Rolls a state on as `Drive` would: forwards along the way it faces, sideways by `slide`. */
function roll(s: CarState, dt: number, wheel = s.speed) { const a = Math.sin(s.yaw), b = Math.cos(s.yaw); s.position.x += (-a * s.speed - b * s.slide!) * dt; s.position.z += (-b * s.speed + a * s.slide!) * dt; s.spin += (s.speed * dt) / HERO.wheelRadius; s.spinRear! += (wheel * dt) / HERO.wheelRadius; }
const drive = (s: CarState, seconds: number, wheel: number | undefined, trail = createTrail(kit), each?: (i: number) => void) => { const f = frame(s); trail.update!(f); for (let i = 0; i < Math.round(seconds * 60); i++) { each?.(i); roll(s, H, wheel); trail.update!(f); } return trail; };
const all = (r: Row) => Array.from({ length: Math.min(r.born, r.most) }, (_, i) => r.data.subarray(i * 16, i * 16 + 16));

describe('the rules of the trail', () => {
  it('a tyre that holds leaves nothing, one that lets go smokes more and more', () => {
    expect(smokes(0.15)).toBe(0); expect(rubs(0.3)).toBe(0); expect(smokes(0.5)).toBeGreaterThan(0.2); expect(smokes(1)).toBe(1); expect(rubs(0.9)).toBe(1);
    expect(sprays(60 / 3.6)).toBe(0); expect(sprays(-30)).toBeGreaterThan(0.7); expect(sparksOf(1.9)).toBe(0); expect(sparksOf(2)).toBeGreaterThan(5); expect(sparksOf(99)).toBeLessThanOrEqual(44);
  });
  it('a burnout throws the smoke backwards, locked wheels drag it along', () => { expect(thrown(0, 20)).toBeLessThan(-4); const locked = thrown(15, 0); expect(locked).toBeGreaterThan(thrown(15, 15)); expect(locked).toBeLessThan(15); });
});

describe('the trail', () => {
  it('costs nothing while the car just drives', () => { const s = car(); s.speed = 12; const t = drive(s, 2, undefined); for (const r of [t.smoke, t.marks, t.sparks]) { expect(r.born).toBe(0); expect(r.mesh.visible).toBe(false); } });
  it('a burnout on the spot smokes behind both back tyres, backwards, and leaves no track under them', () => {
    const s = car(); s.slip = 1; const t = drive(s, 1, 18), puffs = all(t.smoke); expect(puffs.length).toBeGreaterThan(44); expect(puffs.length).toBeLessThan(60);
    for (const p of puffs) { expect(Math.abs(Math.abs(p[0]) - HERO.track / 2)).toBeLessThan(0.1); expect(p[2]).toBeCloseTo(HERO.wheelbase / 2, 0); expect(p[6]).toBeGreaterThan(3); expect(p.every(Number.isFinite)).toBe(true); }
    expect(all(t.marks).every((m) => Math.hypot(m[4] - m[0], m[5] - m[1]) < 0.12)).toBe(true);
  });
  it('smoke goes when the sliding stops, and the tracks later', () => { const s = car(); s.slip = 1; s.slide = 6; const t = drive(s, 1, 0); s.slip = s.slide = 0; drive(s, 4, undefined, t); expect(t.smoke.mesh.visible).toBe(false); expect(t.marks.mesh.visible).toBe(true); drive(s, 20, undefined, t); expect(t.marks.mesh.visible).toBe(false); });
  it('two tracks without a gap, as wide as a tyre, on the ground the car stands on', () => {
    const s = car(); s.speed = 14; s.slide = 4; s.slip = 1; s.position.y = 0.15; const t = drive(s, 2, 0, undefined, () => { s.yaw += 0.6 * H; }), marks = all(t.marks).filter((m) => Math.hypot(m[4] - m[0], m[5] - m[1]) > 0.1); expect(marks.length).toBeGreaterThan(90);
    for (const m of marks) { expect(m[8]).toBeCloseTo(0.15, 5); expect(Math.hypot(m[6], m[7])).toBeCloseTo(0.105, 3); }
    let joined = 0; for (const m of marks) if (marks.some((o) => o !== m && Math.hypot(o[0] - m[4], o[1] - m[5]) < 1e-4 && Math.hypot(o[2] - m[6], o[3] - m[7]) < 1e-4)) joined++; expect(joined).toBeGreaterThanOrEqual(marks.length - 2);
  });
  it('draws nothing across the gap when the car is put somewhere else', () => {
    const s = car(); s.speed = 14; s.slip = 1; const t = drive(s, 1, 0); s.position.set(80, 0, -60); drive(s, 1, 0, t); for (const m of all(t.marks)) expect(Math.hypot(m[4] - m[0], m[5] - m[1])).toBeLessThan(1);
    for (const p of all(t.smoke)) expect(Math.min(Math.hypot(p[0], p[2]), Math.hypot(p[0] - 80, p[2] + 60))).toBeLessThan(20);
  });
  it('one burst for one blow, along the wall and up; a new car does not repeat it', () => {
    const s = car(), t = createTrail(kit), f = frame(s); t.update!(f); s.bang = { n: 1, force: 6, x: 1, z: -2, nx: -1, nz: 0, what: 'wall' }; for (let i = 0; i < 5; i++) t.update!(f); expect(t.sparks.born).toBe(sparksOf(6)); let along = 0; for (const p of all(t.sparks)) { along = Math.max(along, Math.abs(p[6])); expect(Math.abs(p[4])).toBeLessThan(0.6); expect(p[5]).toBeGreaterThan(0); expect(p[7]).toBeLessThan(0.6); } expect(along).toBeGreaterThan(2);
    for (let i = 0; i < 40; i++) t.update!(f); expect(t.sparks.mesh.visible).toBe(false); const other = car(); other.bang = { ...s.bang, n: 7 }; t.update!(frame(other)); expect(t.sparks.born).toBe(sparksOf(6));
    s.bang = { ...s.bang, n: 2, force: 1 }; t.update!(f); expect(t.sparks.born).toBe(sparksOf(6));
  });
  it('stands still in a photo, and never holds more than it has room for', () => {
    const s = car(); s.slip = 1; s.speed = 30; s.scrape = 1; const t = drive(s, 9, 0), born = [t.smoke.born, t.marks.born, t.sparks.born], was = t.smoke.data.slice(); for (let i = 0; i < 60; i++) t.update!(frame(s, 0)); expect([t.smoke.born, t.marks.born, t.sparks.born]).toEqual(born); expect(t.smoke.data).toEqual(was); expect(t.smoke.mesh.visible).toBe(true);
    for (const [r, n] of [[t.smoke, MOST.smoke], [t.marks, MOST.marks], [t.sparks, MOST.sparks]] as const) { expect(r.mesh.geometry.instanceCount).toBeLessThanOrEqual(n); expect(r.data.every(Number.isFinite)).toBe(true); }
  });
  it('a lamp lights the smoke under it, the red ones of the car are left to the shader', () => { const l = new THREE.PointLight('#ff0000', 100, 20), o = new THREE.Vector3(); l.position.set(0, 4, 0); const dark = lightAt([l], [l], 0, 0.5, 0, o).x; expect(dark).toBeLessThan(0.02); expect(lightAt([l], [], 0, 0.5, 0, o).x).toBeGreaterThan(0.2); expect(o.x).toBeLessThan(1); });
});

describe('the driving cameras', () => {
  const go: Controls = { throttle: 1, brake: 0, steer: 0, handbrake: false }, lens = () => new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 900), headOf = (e: THREE.Camera, s: CarState) => Math.atan2(e.position.x - s.position.x, e.position.z - s.position.z);
  const open = (mode: CameraMode, s: CarState, seconds: number, each?: (i: number) => void) => { const cam = new PlayerCamera(), e = lens(), f = frame(s); cam.mode = mode; cam.update(H, s, e, f); for (let i = 0; i < seconds * 60; i++) { each?.(i); roll(s, H); cam.update(H, s, e, f); } return { cam, e, f }; };
  // The middle of a long avenue, driving back and forth in place of a road without end.
  const road = (speed = 0) => { const s = car(); s.position.set(START.x, 0, speed ? 200 : START.z); s.speed = speed; return s; };
  it('falls back and widens with speed, the bonnet less', () => { const at = (m: CameraMode, v: number) => { const s = road(v), { e } = open(m, s, 2.5); return { fov: e.fov, far: e.position.distanceTo(s.position) }; }, slow = at('chase', 0), quick = at('chase', 39); expect(slow.fov).toBeCloseTo(41, 1); expect(quick.fov).toBeCloseTo(54, 0); expect(quick.far).toBeGreaterThan(slow.far + 0.6); expect(quick.far).toBeLessThan(slow.far + 2); expect(at('bonnet', 39).fov).toBeLessThan(56); });
  it('sees the flank in a slide, and more of the road the car really takes', () => {
    const s = road(14); const { e } = open('chase', s, 1.6, () => { s.yaw = 0.7; s.speed = 16 * Math.cos(0.7); s.slide = -16 * Math.sin(0.7); });
    const off = turn(0, headOf(e, s)); expect(off).toBeGreaterThan(0.15); expect(off).toBeLessThan(0.55);
  });
  it('sits exactly where the eyes of the driver are, however the car leans, and looks into the bend', () => {
    const s = road(12), eye = new THREE.Vector3(-0.43, 1.185, 0.28), cam = new PlayerCamera(), e = lens(), f = frame(s), car = new THREE.Group(), body = new THREE.Group(), want = new THREE.Vector3(); car.add(body); cam.mode = 'cabin'; cam.anchors = { eye }; s.lie = { pitch: 0.12, roll: -0.05 }; s.yaw = 0.8; s.pitch = 0.03; s.roll = 0.04; s.heave = 0.02; s.steer = 0.3;
    for (let i = 0; i < 90; i++) cam.update(H, s, e, f); car.position.copy(s.position); car.rotation.set(s.lie.pitch, s.yaw, -s.lie.roll, 'YXZ'); body.rotation.set(s.pitch, 0, -s.roll, 'YXZ'); body.position.set(-Math.sin(s.roll) * 0.18, s.heave, 0); car.updateMatrixWorld(true);
    expect(body.localToWorld(want.copy(eye)).distanceTo(e.position)).toBeLessThan(0.002); const look = e.getWorldDirection(new THREE.Vector3()), off = turn(s.yaw, Math.atan2(-look.x, -look.z)); expect(off).toBeGreaterThan(0.05); expect(off).toBeLessThan(0.15);
  });
  it('watches a full spin calmly', () => {
    for (const mode of ['chase', 'low'] as const) { const s = road(18), course = s.yaw; let was = NaN, most = 0, hop = 0; const at = new THREE.Vector3(); const cam = new PlayerCamera(), e = lens(), f = frame(s); cam.mode = mode;
      for (let i = 0; i < 240; i++) { if (i > 30 && i < 130) s.yaw += 4.2 * H; const off = turn(course, s.yaw), v = i < 130 ? 18 : Math.max(0, 18 - (i - 130) * 0.3); s.speed = v * Math.cos(off); s.slide = -v * Math.sin(off); roll(s, H); cam.update(H, s, e, f); const h = headOf(e, s); if (i > 32) { most = Math.max(most, Math.abs(turn(was, h)) / H); hop = Math.max(hop, at.distanceTo(e.position)); } was = h; at.copy(e.position); }
      expect(most, mode).toBeLessThan(mode === 'chase' ? 2.3 : 3); expect(hop, mode).toBeLessThan(0.6); }
  });
  it('a blow shakes it a little, and only for a moment', () => {
    for (const mode of ['chase', 'low', 'bonnet', 'cabin'] as const) { const a = road(), b = road(), A = open(mode, a, 1), B = open(mode, b, 1); b.bang = { n: 1, force: 20, x: b.position.x, z: b.position.z - 3, nx: 0.6, nz: 0.8, what: 'wall' }; let far = 0, bent = 0;
      for (let i = 0; i < 60; i++) { A.cam.update(H, a, A.e, A.f); B.cam.update(H, b, B.e, B.f); const d = A.e.position.distanceTo(B.e.position), q = A.e.quaternion.angleTo(B.e.quaternion); far = Math.max(far, d); bent = Math.max(bent, q); if (i > 25) { expect(d).toBeLessThan(1e-4); expect(q).toBeLessThan(1e-3); } }
      expect(far, mode).toBeGreaterThan(0.015); expect(far, mode).toBeLessThan(0.061); expect(bent, mode).toBeLessThan(0.0175); }
  });
  it('climbs when the tail stands against a house, smoothly and never into it', () => {
    const r = rng(5); let worst = 0, inside = 0, near = 99, tall = 0, tried = 0;
    for (const mode of ['chase', 'low'] as const) for (const l of LOTS.filter((l) => l.faces.length && r.chance(0.12))) {
      const side = l.faces[0], ns = side === 'n' || side === 's', k = side === 's' || side === 'e' ? 1 : -1, yaw = ns ? (k > 0 ? Math.PI : 0) : k > 0 ? -Math.PI / 2 : Math.PI / 2, s = car(), cam = new PlayerCamera(), e = lens(), f = frame(s), was = new THREE.Vector3(); cam.mode = mode; s.yaw = yaw; s.position.y = 0.15;
      const put = (gap: number) => s.position.set(l.x + (ns ? 0 : k * (l.w / 2 + gap)), 0.15, l.z + (ns ? k * (l.d / 2 + gap) : 0));
      put(0.6); if (sight(s.position.x, s.position.z, s.position.x - Math.sin(yaw) * 13, s.position.z - Math.cos(yaw) * 13) < 1) continue; tried++;
      // Backs up at a walking pace until the bumper touches, and waits. Its nose points away from the house.
      for (let i = 0; i < 300; i++) { put(Math.max(3, 12 - i * 0.045)); cam.update(H, s, e, f); const p = e.position; if (i) worst = Math.max(worst, was.distanceTo(p)); was.copy(p); if (LOTS.some((q) => Math.abs(p.x - q.x) < q.w / 2 + 0.1 && Math.abs(p.z - q.z) < q.d / 2 + 0.1)) inside++; }
      near = Math.min(near, e.position.distanceTo(s.position)); tall = Math.max(tall, e.position.y);
    }
    expect(tried).toBeGreaterThan(10); expect(inside).toBe(0); expect(near).toBeGreaterThan(3.5); expect(tall).toBeLessThan(7.5); expect(worst).toBeLessThan(0.3);
  });
  it('stays calm behind a real drive with the handbrake', () => {
    const d = new Drive(HERO), cam = new PlayerCamera(), e = lens(), f = frame(d.state), was = new THREE.Vector3(); d.reset(START.x, START.z, START.yaw); let hop = 0, swing = 0, h = NaN;
    for (let i = 0; i < 480; i++) { d.step(H, { ...go, steer: i > 200 ? 1 : 0, handbrake: i > 200 && i < 330 }, [], []); cam.update(H, d.state, e, f); const n = headOf(e, d.state); if (i) { hop = Math.max(hop, was.distanceTo(e.position)); swing = Math.max(swing, Math.abs(turn(h, n)) / H); } h = n; was.copy(e.position); }
    expect(hop).toBeLessThan(0.9); expect(swing).toBeLessThan(2.6);
  });
});
