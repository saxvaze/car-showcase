import * as THREE from 'three/webgpu';
import { Headlamps } from '../city/headlamps';
import { DESIGNS } from '../car';
import type { CarState } from '../core/types';
import { entryOf } from '../car/assemble';
import { PlayerCamera } from '../drive/cameras';
import { createTrail } from '../drive/trail';
import { Lab, type LabPage } from './lab';

/**
 * Smoke, tracks and sparks of a made-up drive, without a city and without physics: `/?lab=trail&do=burnout`.
 * donut: round in circles with the tail out. burnout: on the spot. skid: wheels locked, sideways. fast: spray at 120. wall: blows and scraping.
 * `&box=1` puts a plain box in place of the car, `&car=<id>` another car, `&follow=1` the camera of the game.
 */
type Act = 'donut' | 'burnout' | 'skid' | 'fast' | 'wall';
export default (async (engine) => {
  const lab = new Lab(engine), { world } = lab, q = new URLSearchParams(location.search), design = DESIGNS.find((d) => d.id === q.get('car')) ?? DESIGNS[0], z = design.size; lab.street();
  const state: CarState = { position: new THREE.Vector3(), yaw: 0, speed: 0, steer: 0, spin: 0, pitch: 0, roll: 0, heave: 0, throttle: 0, brake: 0, reverse: false, rpm: 0, gear: 1, slide: 0, slip: 0, spinRear: 0, scrape: 0, bang: { n: 0, force: 0, x: 0, z: 0, nx: 0, nz: 0, what: 'wall' }, lie: { pitch: 0, roll: 0 }, size: z };
  const trail = createTrail(world.kit), before = world.lamps.all.length, model = await entryOf(design).build(world.kit); world.add(trail);
  const lights = new Headlamps(world.scene, world.lamps, model, 512), on = { head: true, brake: false, reverse: false, left: false, right: false }; trail.tails = world.lamps.all.slice(before);
  const body: THREE.Object3D = q.has('box') ? new THREE.Mesh(new THREE.BoxGeometry(z.width, 0.8, z.length).translate(0, 0.75, 0), new THREE.MeshStandardNodeMaterial({ color: '#5a0a10', roughness: 0.4 })) : model.root; world.scene.add(body); world.probe.hide(body);
  const api = { act: (q.get('do') ?? 'donut') as Act, follow: q.has('follow'), state, trail, on }, cam = new PlayerCamera(); cam.anchors = model.anchors; let t = 0, next = 0.5;
  lab.look([5.5, 1.7, 8], [0, 0.6, 1.5], 46);
  lab.onFrame = (dt) => {
    const s = state; t += dt; let wheel = 0; s.slip = 1; s.scrape = 0;
    if (api.act === 'donut') { s.speed = 5; s.slide = -3.4; s.yaw += 1.1 * dt; s.steer = -0.3; s.throttle = 1; wheel = 15; }
    if (api.act === 'burnout') { s.speed = s.slide = 0; s.throttle = 1; wheel = 17; }
    if (api.act === 'skid') { s.speed = 7; s.slide = 3; s.yaw = 0.45; }
    if (api.act === 'fast') { s.speed = 33; s.slide = s.slip = 0; wheel = 33; }
    if (api.act === 'wall') { s.speed = wheel = 9; s.slide = s.slip = 0; s.scrape = t % 2 > 1 ? 0.9 : 0; if (t > next) { next += 2; Object.assign(s.bang!, { n: s.bang!.n + 1, force: 7, x: s.position.x + z.width / 2, z: s.position.z - 1.5, nx: -1, nz: 0 }); } }
    const a = Math.sin(s.yaw), b = Math.cos(s.yaw), p = s.position; p.x += (-a * s.speed - b * s.slide!) * dt; p.z += (-b * s.speed + a * s.slide!) * dt; s.spin += (s.speed * dt) / z.wheelRadius; s.spinRear! += (wheel * dt) / z.wheelRadius;
    // The street of the lab is short: what drives straight starts again.
    if (p.z < -18) { p.set(0, 0, 20); }
    world.frame.car = s; world.frame.focus.copy(p); body.position.copy(p); body.rotation.y = s.yaw; model.pose(s); model.setLights(on); lights.update(s, on, world.camera.position); if (api.follow) cam.update(dt, s, world.camera, world.frame);
  };
  Object.assign(window, { T: api }); return lab;
}) satisfies LabPage;
