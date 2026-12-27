import * as THREE from 'three/webgpu';
import { BLOCKS, KERB, LAMPS, LOTS, START } from '../city/plan';
import { createSigns } from '../city/signs';
import type { CarModel, Frame } from '../core/types';
import { Drive } from '../drive/car';
import { Pilot } from '../drive/pilot';
import { HERO } from '../drive/shape';
import { Cinema, type ShotName } from '../motion/cinema';
import { GarageCamera, type GarageView } from '../motion/garage';
import { Lab, type LabPage } from './lab';

/**
 * The film cameras on the real car, driven by the film driver between grey houses with their signs.
 * `await shoot('lead', 1, 4)` plays a shot from its side and stops at its fourth second. `?garage` is the showroom: `await view('fins')`.
 */
const page: LabPage = async (engine) => {
  const q = new URLSearchParams(location.search), carPath = '../car/index.ts', { CARS } = await import(/* @vite-ignore */ carPath);
  if (q.has('garage')) {
    const { createGarage } = await import('../garage'), lab = new Lab(engine, { sky: null }), garage = await createGarage(engine); (lab as { world: typeof garage.world }).world = garage.world;
    const car: CarModel = await CARS[0].build(garage.world.kit); car.setPaint(CARS[0].paints[0].id); garage.setCar(car); garage.yaw = Number(q.get('yaw') ?? 0); const cam = new GarageCamera(garage.world.camera, () => garage.yaw); lab.onFrame = (dt) => { cam.update(dt); garage.update(dt); };
    const run = async (s: number) => { lab.held = true; for (let i = 0; i < s * 30; i++) { await new Promise((r) => requestAnimationFrame(r)); lab.step(1 / 30); } lab.held = false; };
    Object.assign(window, { garage, cam, run, view: async (n: GarageView, s = 4) => { cam.goTo(n, 2.2); await run(s); } }); return lab;
  }
  const lab = new Lab(engine), { world } = lab, root = new THREE.Group(), m = new THREE.Matrix4(); world.scene.add(root);
  const wall = new THREE.MeshStandardNodeMaterial({ color: '#6f675c', roughness: 0.9 }), box = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wall, LOTS.length); LOTS.forEach((l, i) => box.setMatrixAt(i, m.makeScale(l.w, l.h, l.d).setPosition(l.x, l.h / 2, l.z))); box.computeBoundingSphere(); box.layers.enable(3); root.add(box);
  // Rows of lit windows, so that there is something behind the car to be out of focus.
  const pane = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.5, 2), new THREE.MeshBasicNodeMaterial({ color: '#ffffff' }), 9000), tint = new THREE.Color(); let n = 0;
  for (const l of LOTS) for (const s of l.faces) for (let y = 7; y < Math.min(l.h - 3, 90); y += 3.6) for (let u = -1; u <= 1; u += 5 / (s === 'n' || s === 's' ? l.w : l.d)) { if (n >= 9000 || Math.sin(l.seed + y * 91.7 + u * 47.3) < 0.35) continue; const ns = s === 'n' || s === 's', k = s === 's' || s === 'e' ? 1 : -1; m.makeRotationY(ns ? (k > 0 ? 0 : Math.PI) : (k * Math.PI) / 2).setPosition(l.x + (ns ? u * (l.w / 2 - 1.2) : k * (l.w / 2 + 0.03)), y, l.z + (ns ? k * (l.d / 2 + 0.03) : u * (l.d / 2 - 1.2))); pane.setMatrixAt(n, m); pane.setColorAt(n++, tint.set(Math.sin(y * 7 + u * 31) > 0.6 ? '#cfe0ff' : '#ffc988').multiplyScalar(0.5 + 0.8 * Math.abs(Math.sin(u * 77 + y)))); }
  pane.count = n; pane.computeBoundingSphere(); pane.layers.enable(3); root.add(pane);
  const road = new THREE.MeshStandardNodeMaterial({ color: '#0f1013', roughness: 0.5 }); road.emissiveNode = world.mirror.at(0.25 as never, new THREE.Vector3(0, 1, 0) as never); const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), road); ground.receiveShadow = true; root.add(ground);
  const pave = new THREE.MeshStandardNodeMaterial({ color: '#55524d', roughness: 0.8 }); for (const { kerb: b } of BLOCKS) { const p = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0, KERB, b.z1 - b.z0), pave); p.position.set((b.x0 + b.x1) / 2, KERB / 2, (b.z0 + b.z1) / 2); root.add(p); }
  const bulb = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.08, 0.7), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('#ffc27d').multiplyScalar(12) }), LAMPS.length);
  LAMPS.forEach((l, i) => { const x = l.x - Math.sin(l.yaw) * 2, z = l.z - Math.cos(l.yaw) * 2; bulb.setMatrixAt(i, m.makeRotationY(l.yaw).setPosition(x, 8.5, z)); world.lamps.add({ at: [x, 8.4, z], color: '#ffc27d', power: 350, reach: 24, hero: true, cone: { to: [x - Math.sin(l.yaw), 0, z - Math.cos(l.yaw)], angle: 1.2, soft: 0.9 } }); }); bulb.layers.enable(3); bulb.computeBoundingSphere(); root.add(bulb);
  world.scene.add(new THREE.HemisphereLight('#2a3350', '#1c120c', 0.5)); world.add(await createSigns(world.kit));
  const car: CarModel = await CARS[0].build(world.kit); car.setPaint(CARS[0].paints[0].id); world.scene.add(car.root); world.probe.hide(car.root);
  const drive = new Drive(HERO), film = new Cinema(world), f = world.frame as Frame; let pilot = new Pilot(); f.car = drive.state; drive.reset(START.x, START.z, 0, 6);
  const go = (dt: number) => { drive.step(dt, pilot.controls(drive.state, f), f.vehicles, f.walkers); f.focus.copy(drive.state.position); car.root.position.copy(drive.state.position); car.root.rotation.y = drive.state.yaw; car.pose(drive.state); car.setLights({ head: true, brake: drive.state.brake > 0.05, reverse: false, left: false, right: false }); car.update?.(f); film.update(dt, drive.state, f); };
  film.start(drive.state); lab.onFrame = go;
  Object.assign(window, { film, drive, shoot: async (name: ShotName, side = 1, age = 3.5, x = START.x, z = 212, yaw = 0, v = 6.4) => {
    lab.held = true; drive.reset(x, z, yaw, v); pilot = new Pilot(); f.t = 0; for (let i = 0; i < 420 && v; i++) { f.t += 1 / 60; go(1 / 60); } film.play(name, side, drive.state, f); const n = Math.round(age * 60); for (let i = 0; i < n; i++) { if (i < n - 40) { f.t += 1 / 60; go(1 / 60); } else { await new Promise((r) => requestAnimationFrame(r)); lab.step(1 / 60); } } return film.take!.shot + ' ' + film.age.toFixed(1);
  } });
  return lab;
};
export default page;
