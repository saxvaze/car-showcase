import * as THREE from 'three/webgpu';
import { SIGNS, createSigns } from '../city/signs';
import { OUT, place } from '../city/signs/wall';
import { BLOCKS, KERB, LAMPS, LOTS } from '../city/plan';
import { Lab, type LabPage } from './lab';

/** All signs on the city as grey boxes. `face('halden')` stands in front of a sign. */
export default (async (engine) => {
  const lab = new Lab(engine), { world } = lab, root = new THREE.Group(); world.scene.add(root);
  const wall = new THREE.MeshStandardNodeMaterial({ color: '#6f675c', roughness: 0.9 }), box = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wall, LOTS.length), m = new THREE.Matrix4();
  LOTS.forEach((l, i) => box.setMatrixAt(i, m.makeScale(l.w, l.h, l.d).setPosition(l.x, l.h / 2, l.z))); box.computeBoundingSphere(); box.layers.enable(3); root.add(box);
  const road = new THREE.MeshStandardNodeMaterial({ color: '#0f1013', roughness: 0.5 }); road.emissiveNode = world.mirror.at(0.25 as never, new THREE.Vector3(0, 1, 0) as never);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), road); ground.receiveShadow = true; root.add(ground);
  const pave = new THREE.MeshStandardNodeMaterial({ color: '#55524d', roughness: 0.8 });
  for (const { kerb: b } of BLOCKS) { const p = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0, KERB, b.z1 - b.z0), pave); p.position.set((b.x0 + b.x1) / 2, KERB / 2, (b.z0 + b.z1) / 2); root.add(p); }
  for (const l of LAMPS) world.lamps.add({ at: [l.x - Math.sin(l.yaw) * 2, 8.5, l.z - Math.cos(l.yaw) * 2], color: '#ffc27d', power: 350, reach: 24, cone: { to: [l.x - Math.sin(l.yaw) * 3, 0, l.z - Math.cos(l.yaw) * 3], angle: 1.2, soft: 0.9 } });
  world.scene.add(new THREE.HemisphereLight('#2a3350', '#1c120c', 0.5));
  // A stand-in for the car: red lacquer of its size, with the live reflections.
  const paint = new THREE.MeshPhysicalNodeMaterial({ color: '#7a0710', metalness: 0.85, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.03 }); paint.envNode = world.probe.env();
  const car = new THREE.Mesh(new THREE.CapsuleGeometry(0.72, 4.2, 12, 40).rotateX(Math.PI / 2), paint); car.scale.x = 1.35; car.position.set(-58.2, 0.85, 40); world.scene.add(car); world.probe.hide(car); world.frame.focus.copy(car.position);
  world.add(await createSigns(world.kit)); Object.assign(window, { car, park: (x: number, z: number) => { car.position.set(x, 0.85, z); world.frame.focus.copy(car.position); } });
  /** Straight in front of a sign (or a bit to the side), filling the height of the picture. */
  Object.assign(window, { face: (art: string, side = 0, fill = 1.15, nth = 0) => {
    const list = SIGNS.filter((s) => s.art === art), s = list[Math.min(nth, list.length - 1)], blade = s.kind === 'blade', [x, z] = place(s, blade ? s.out / 2 : s.out), [nx, nz] = blade ? [OUT[s.side][1], OUT[s.side][0]] : OUT[s.side], fov = 30, size = Math.max(s.h, (blade ? s.out : s.w) / 1.7) * fill, d = size / 2 / Math.tan((fov * Math.PI) / 360);
    lab.look([x + nx * d + nz * side * d, s.y, z + nz * d + nx * side * d], [x, s.y, z], fov); world.scene.fogNode = null;
  } });
  lab.look([-58, 1.6, 70], [-40, 14, 0], 50); return lab;
}) satisfies LabPage;
