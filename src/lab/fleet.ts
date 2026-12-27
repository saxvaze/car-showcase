import * as THREE from 'three/webgpu';
import { SPOTS } from '../city/plan';
import { createFleet } from '../traffic/models';
import type { LabPage } from './lab';
import { Lab } from './lab';

/** The other cars: all kinds in a row, a kerb lined with parked ones, and two that drive past. */
const page: LabPage = (engine) => {
  const lab = new Lab(engine), { world } = lab, t0 = performance.now(); lab.street();
  const fleet = createFleet(world.kit); world.add(fleet); console.info('fleet built in', Math.round(performance.now() - t0), 'ms');
  const n = fleet.kinds.length;
  // The row stands across the street, noses towards the camera at positive z.
  fleet.park(fleet.kinds.map((_, kind) => ({ kind, x: (kind - (n - 1) / 2) * 2.9, z: 0, yaw: Math.PI, seed: 11 + kind * 7 })));
  // A hundred parked cars of Second Avenue, moved so that its kerbs run beside the test street, and sixteen that drive between them.
  const kerb = SPOTS.filter((s) => s.taken && Math.abs(s.x + 60) < 12).sort((a, b) => b.z - a.z).slice(0, 100); let k = 0;
  fleet.park(kerb.map((s) => { const kind = 1 + Math.floor(((s.seed % 997) / 997) * (n - 1)); return { kind, x: s.x + 60, z: s.z - kerb[0].z + 80, yaw: s.yaw, seed: s.seed + k++ }; }));
  const movers = Array.from({ length: 16 }, (_, i) => fleet.add([0, 1, 3, 2, 0, 4, 1][i % 7], 5 + i * 13)), lane = [1.8, -1.8, 5.2, -5.2];
  const state = { go: true, s: 0, hold: false }; Object.assign(window, { fleet, state });
  lab.onFrame = (dt, t) => {
    if (state.go) state.s += dt * 8; const wink = t % 0.7 < 0.4;
    movers.forEach((id, i) => { const l = i % 4, back = l % 2 === 1, run = (state.s * (l > 1 ? 0.8 : 1) + (i >> 2) * 26 + l * 6) % 104; fleet.place(id, lane[l], back ? -120 + run : -16 - run, back ? Math.PI : 0, Math.sin(state.s * 0.025) * 0.05, state.s / 0.338, { brake: i % 5 === 2 || state.hold, left: i === 4 && wink, right: i === 5 && wink }); });
    world.frame.focus.set(world.camera.position.x, 0, world.camera.position.z);
  };
  // Nothing may reflect itself: the picture of the street is taken before the cars are there.
  fleet.object.visible = false; world.scene.updateMatrixWorld(true); world.capture([0, 2.2, 2]); fleet.object.visible = true;
  lab.look([4, 1.6, 7], [0, 0.7, 0], 35); return lab;
};
export default page;
void THREE;
