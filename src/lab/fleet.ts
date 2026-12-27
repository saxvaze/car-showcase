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
  // A piece of Second Avenue, moved so that its kerb runs beside the test street.
  const kerb = SPOTS.filter((s) => s.taken && Math.abs(s.x + 60) < 12 && s.x > -60).slice(0, 26); let k = 0;
  fleet.park(kerb.map((s) => { const kind = 1 + Math.floor(((s.seed % 997) / 997) * (n - 1)); return { kind, x: s.x + 60, z: s.z - kerb[0].z + 60, yaw: s.yaw, seed: s.seed + k++ }; }));
  const movers = [fleet.add(0, 5), fleet.add(3, 9), fleet.add(1, 21)]; const lane = [1.8, 5.2, -1.8], speed = [8, 6.5, 7];
  const state = { go: true, s: [0, 0, 0], hold: false }; Object.assign(window, { fleet, state });
  lab.onFrame = (dt) => {
    movers.forEach((id, i) => { if (state.go) state.s[i] += dt * speed[i]; const back = i === 2, z = back ? -90 + (state.s[i] % 180) : 110 - ((state.s[i] + i * 9) % 180); fleet.place(id, lane[i] + 20, z, back ? Math.PI : 0, Math.sin(state.s[i] * 0.2) * 0.05, state.s[i] / 0.338, { brake: i === 1 || state.hold, left: i === 0, right: false }); });
    world.frame.focus.set(world.camera.position.x, 0, world.camera.position.z);
  };
  // Nothing may reflect itself: the picture of the street is taken before the cars are there.
  fleet.object.visible = false; world.scene.updateMatrixWorld(true); world.capture([0, 2.2, 2]); fleet.object.visible = true;
  lab.look([4, 1.6, 7], [0, 0.7, 0], 35); return lab;
};
export default page;
void THREE;
