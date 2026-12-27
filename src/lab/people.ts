import * as THREE from 'three/webgpu';
import { BLOCKS, KERB, LAMPS, START } from '../city/plan';
import { rng } from '../core/math';
import { createPeople, sewFolk } from '../people';
import { CAST } from '../people/cast';
import { STRIDE, dress } from '../people/look';
import { Person, type Doing, type Habit } from '../people/person';
import type { LabPage } from './lab';
import { Lab } from './lab';

/**
 * The people on their own. `/?lab=people` is a street with a red box for a car (4 m/s), `&lineup=1&v=0..2` shows the
 * four standing, `&walk=0..3` one of them eight times along a stride, `&act=photo&at=2.4` the four doing something.
 */
const page: LabPage = async (engine) => {
  const q = new URLSearchParams(location.search), lab = new Lab(engine), { world } = lab, studio = q.has('lineup') || q.has('walk') || q.has('act'), t0 = performance.now();
  const matt = (color: string, roughness = 0.8) => new THREE.MeshStandardNodeMaterial({ color, roughness });
  if (studio) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), matt('#3a3b3e')); g.position.y = KERB; g.receiveShadow = true; world.scene.add(g);
    for (const [px, py, pz, c, k] of [[-3.2, 3.6, -4.2, '#fff1e2', 95], [4.5, 2.4, -3, '#a9c4ff', 26], [1.5, 3.4, 4, '#ffd9b0', 60]] as const) world.lamps.add({ at: [px, py, pz], color: c, power: k, reach: 30, cone: { to: [0, 0.9, 0], angle: 0.8, soft: 0.6 }, hero: true });
    world.scene.add(new THREE.HemisphereLight('#aab4c8', '#5a4a40', 0.55));
    const folk = await sewFolk(engine.renderer, 8), { d, stage } = folk; world.scene.add(stage.group); console.warn('built', (performance.now() - t0).toFixed(), 'ms, triangles', JSON.stringify(stage.triangles));
    const make = (row: number, kind: number, look: number, habit: Habit, at: { x: number; z: number; yaw: number }) => { const k = CAST[kind], L = k.looks[look]; dress(d, row, kind, L.wears, L.stuff); return new Person(k, folk.bones[kind], 1, habit, 40 + row, at, () => KERB); }, half = d.bones.length / 2;
    const show = (list: [Person, { x: number; z: number; yaw: number; vx: number; vz: number; spin: number }, number][]) => { const rows: number[][] = CAST.map(() => []); list.forEach(([p, , kind], i) => { p.body.write(d.bones, i * STRIDE); rows[kind].push(i); }); d.bones.copyWithin(half, 0, half); d.boneTex.needsUpdate = true; rows.forEach((r, k) => stage.show(k, r, [])); };
    const v = Number(q.get('v') ?? 0), still = (x: number, yaw = 0) => ({ x, z: 0, yaw, vx: 0, vz: 0, spin: 0 }), list: Parameters<typeof show>[0] = [];
    if (q.has('walk')) {
      const kind = Number(q.get('walk')), speed = Number(q.get('speed') ?? 1.15);
      for (let x = -12; x < 12; x += 0.5) { const m = new THREE.Mesh(new THREE.PlaneGeometry(x % 1 ? 0.012 : 0.03, 2).rotateX(-Math.PI / 2), matt('#c9c9c9')); m.position.set(x, KERB + 0.002, 0); world.scene.add(m); }
      for (let i = 0; i < 8; i++) { const at = { ...still(0, -Math.PI / 2) }, p = make(i, kind, v, (q.get('habit') as Habit) ?? 'free', at); at.vx = speed; let t = 0; for (; t < 5.8 || p.gait.phase > 0.03; t += 1 / 120) { at.x += speed / 120; p.move(at, 1 / 120); } const more = i / 8 / p.gait.rate; for (let s = 0; s < more; s += 1 / 120) { at.x += speed / 120; p.move(at, 1 / 120); } const to = (i - 3.5) * 1.15 + speed * more - at.x, from = p.body.P; for (let b = 0; b < from.length; b += 3) from[b] += to; list.push([p, at, kind]); }
      show(list); lab.look([0, 1.05, 8.5], [0, 1.0, 0], 34);
    } else {
      const act = q.get('act') as Doing['act'] | null, at = Number(q.get('at') ?? 2.4), habits: Habit[] = act ? ['free', 'free', 'free', 'free'] : ['one', 'pockets', 'umbrella', 'strap'];
      CAST.forEach((_, i) => { const b = still((i - 1.5) * 0.9, act ? 0.15 * (i - 1.5) : [0.1, -0.12, 0.08, -0.15][i]), p = make(i, i, v, (q.get('habit') as Habit) ?? habits[i], b); p.doing.look = act ? [0, 0.9, -8] : [Math.sin(i * 2) * 1.5, 1.5, -5]; if (act) { p.doing.turn = 1; p.doing.joy = 0.8; } for (let t = 0; t < 4; t += 1 / 60) p.move(b, 1 / 60); if (act) { p.begin(act, 6.6); for (let t = 0; t < at; t += 1 / 60) p.move(b, 1 / 60); } list.push([p, b, i]); });
      show(list); if (q.has('live')) lab.onFrame = (dt) => { for (const [p, b] of list) p.move(b, dt); show(list); }; lab.look([0, 1.45, -6.4], [0, 1.02, 0], 24);
    }
    return lab;
  }
  // A plain stand-in for the city: road, pavements, dark houses with lit windows, the street lamps of the plan.
  const road = matt('#101114', 0.42); road.emissiveNode = world.mirror.at(0.24 as never, new THREE.Vector3(0, 1, 0) as never); const g = new THREE.Mesh(new THREE.PlaneGeometry(700, 700).rotateX(-Math.PI / 2), road); g.receiveShadow = true; world.scene.add(g);
  const box = (x0: number, x1: number, y: number, h: number, z0: number, z1: number, m: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, z1 - z0), m); b.position.set((x0 + x1) / 2, y + h / 2, (z0 + z1) / 2); b.receiveShadow = true; world.scene.add(b); return b; }, pave = matt('#4a4845', 0.75), wall = matt('#4d4238', 0.85), glass = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('#ffcf94').multiplyScalar(1.3) }), r = rng(4);
  for (const b of BLOCKS) { const { kerb: k, inner: n } = b; box(k.x0, k.x1, 0, KERB, k.z0, k.z1, pave); if (b.kind === 'promenade' || Math.abs((k.x0 + k.x1) / 2 + 60) > 200) continue; if (b.kind !== 'plaza') box(n.x0, n.x1, 0, 24, n.z0, n.z1, wall); if (b.kind !== 'lots') continue; for (const [x, s] of [[n.x0, -1], [n.x1, 1]]) for (let z = n.z0 + 4; z < n.z1 - 3; z += 7) if (r.chance(0.75)) { box(x - 0.02, x + 0.02, 0.8, 2.2, z, z + 4.5, glass); if (Math.abs(x + 60) < 20) world.lamps.add({ at: [x + s * 0.9, 2, z + 2.2], color: '#ffc98c', power: 60, reach: 11 }); } }
  for (const l of LAMPS) if (l.avenue && Math.abs(l.x + 60) < 20) world.lamps.add({ at: [l.x - Math.sin(l.yaw) * 3, 8.4, l.z], color: '#ffb46b', power: 420, reach: 26, hero: true, cone: { to: [l.x - Math.sin(l.yaw) * 2, 0, l.z], angle: 1.15, soft: 0.9 } });
  world.scene.add(new THREE.HemisphereLight('#7f8cb4', '#8a6a50', 3));
  const car = new THREE.Mesh(new THREE.BoxGeometry(2.06, 1.0, 5.72), new THREE.MeshPhysicalNodeMaterial({ color: '#8d0710', roughness: 0.3, metalness: 0.7, clearcoat: 1 })); car.castShadow = true; world.scene.add(car); const speed = Number(q.get('speed') ?? 4);
  const state = { position: new THREE.Vector3(START.x, 0, START.z), yaw: 0, speed, steer: 0, spin: 0, pitch: 0, roll: 0, heave: 0, throttle: 0, brake: 0, reverse: false, rpm: 0, gear: 1 }, head = [-0.7, 0.7].map((x) => ({ x, l: world.lamps.add({ at: [0, 0.7, 0], color: '#ffe7c4', power: 900, reach: 45, cone: { to: [0, 0, -1], angle: 0.42, soft: 0.8 } }) as THREE.SpotLight }));
  world.frame.focus.copy(state.position); world.frame.car = state; const people = await createPeople(world.kit); world.add(people); console.warn('built', (performance.now() - t0).toFixed(), 'ms, triangles', JSON.stringify(people.stage.triangles)); let cpu = 0, runs = 0; const own = people.update!.bind(people); people.update = (f) => { const a = performance.now(); own(f); cpu += performance.now() - a; runs++; };
  const eye = { from: [0, 2.0, 8.6], to: [0, 1.1, -6], fov: 46 };
  const drive = (dt: number) => { const p = state.position; p.z -= state.speed * dt; car.position.set(p.x, 0.75, p.z); for (const { x, l } of head) { l.position.set(p.x + x, 0.72, p.z - 2.9); l.target.position.set(p.x + x, 0.2, p.z - 14); } world.frame.focus.copy(p); if (eye.fov) lab.look([p.x + eye.from[0], eye.from[1], p.z + eye.from[2]], [p.x + eye.to[0], eye.to[1], p.z + eye.to[2]], eye.fov); };
  lab.onFrame = drive; drive(0);
  // For pictures: `run(seconds)` moves on without drawing, `find(act)` until somebody near does that.
  const run = (s: number) => { lab.held = true; for (let i = 0; i < s * 60; i++) { drive(1 / 60); world.update(1 / 60); } }, find = (act: string, at = 2.3, most = 200) => { lab.held = true; for (let i = 0; i < most * 60; i++) { run(1 / 60); const w = people.crowd.all.find((v) => v.act === act && people.persons[v.id].doing.t > at && Math.hypot(v.x - state.position.x, v.z - state.position.z) < 18); if (w) return w; if (state.position.z < -205) state.position.z = START.z; } return null; };
  Object.assign(window, { people, eye, run, find, state, part: async () => { const a = await lab.cost(); people.object.visible = false; const b = await lab.cost(); people.object.visible = true; return { calls: a.calls - b.calls, triangles: a.triangles - b.triangles, all: a }; }, cpu: () => +(cpu / runs).toFixed(3), draw: () => { lab.held = true; world.view.look.motionBlur = 0; for (let i = 0; i < 3; i++) { world.update(0); world.render(0); } } }); return lab;
};
export default page;
