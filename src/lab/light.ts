import * as THREE from 'three/webgpu';
import { GROUND, tiles, VOLUMES } from '../city/light';
import { BLOCKS, KERB, LAMPS, LOTS, START } from '../city/plan';
import type { Bounce, CarModel, CarState, Part } from '../core/types';
import { Headlamps } from '../city/headlamps';
import { Lab, type LabPage } from './lab';

/** The whole city as grey boxes under its real lamps: is the bounced light right, and what does it cost? `&gi=0` leaves it out. */
export default (async (engine) => {
  const lab = new Lab(engine), { world } = lab, q = new URLSearchParams(location.search), bounce: Bounce[] = [], root = new THREE.Group();
  const wall = new THREE.MeshStandardNodeMaterial({ color: '#8f8578', roughness: 0.9 }), box = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wall, LOTS.length), m = new THREE.Matrix4();
  LOTS.forEach((l, i) => { box.setMatrixAt(i, m.makeScale(l.w, l.h, l.d).setPosition(l.x, l.h / 2, l.z)); bounce.push({ x: l.x, y: l.h / 2, z: l.z, w: l.w, h: l.h, d: l.d, color: new THREE.Color(0.3, 0.26, 0.22) }); }); box.computeBoundingSphere(); root.add(box);
  const road = new THREE.MeshStandardNodeMaterial({ color: '#0f1013', roughness: 0.5 }); road.emissiveNode = world.mirror.at(0.25 as never, new THREE.Vector3(0, 1, 0) as never);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), road); ground.receiveShadow = true; root.add(ground);
  const pave = new THREE.MeshStandardNodeMaterial({ color: '#55524d', roughness: 0.8 });
  for (const { kerb: b } of BLOCKS) { const p = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0, KERB, b.z1 - b.z0), pave); p.position.set((b.x0 + b.x1) / 2, KERB / 2, (b.z0 + b.z1) / 2); p.receiveShadow = true; root.add(p); }
  for (const l of LAMPS) world.lamps.add({ at: [l.x - Math.sin(l.yaw) * 2, 8.5, l.z - Math.cos(l.yaw) * 2], color: '#ffc27d', power: 400, reach: 26, hero: true, cone: { to: [l.x - Math.sin(l.yaw) * 3, 0, l.z - Math.cos(l.yaw) * 3], angle: 1.2, soft: 0.9 } });
  const signs = ['#ff2d55', '#2dc8ff', '#ffd9a0', '#9b5cff'], glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicNodeMaterial(), 400); let n = 0; const o = new THREE.Object3D(), c = new THREE.Color();
  for (const l of LOTS) for (const f of l.faces) { if (n >= 400) break; const ns = f === 'n' || f === 's', s = f === 's' || f === 'e' ? 1 : -1, len = (ns ? l.w : l.d) * 0.8, big = l.seed % 5 === 0; c.set(big ? signs[n % 4] : '#ffc98c'); const h = big ? 9 : 2.6, y = big ? 14 : 2; o.position.set(l.x + (ns ? 0 : (l.w / 2 + 0.1) * s), y, l.z + (ns ? (l.d / 2 + 0.1) * s : 0)); o.rotation.y = ns ? (s > 0 ? 0 : Math.PI) : (s * Math.PI) / 2; o.scale.set(len, h, 1); o.updateMatrix(); glow.setMatrixAt(n, o.matrix); glow.setColorAt(n++, c.clone().multiplyScalar(1.6)); bounce.push({ x: o.position.x, y, z: o.position.z, w: ns ? len : 0.6, h, d: ns ? 0.6 : len, color: new THREE.Color('#222'), emissive: c.clone().multiplyScalar(1.6) }); }
  glow.count = n; glow.computeBoundingSphere(); root.add(glow); world.add({ object: root, bounce } as Part);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.8, 64, 32), new THREE.MeshStandardNodeMaterial({ color: '#bbbbbb', roughness: 1 })); ball.position.set(START.x, 0.8, START.z - 10); ball.castShadow = true; world.scene.add(ball); world.frame.focus.copy(ball.position);
  world.scene.updateMatrixWorld(true); const t = performance.now(); if (q.get('gi') !== '0') await world.bake(VOLUMES, GROUND, tiles()); Object.assign(window, { bakeMs: Math.round(performance.now() - t), n: world.specs.length });
  if (q.get('head')) {
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), lights = new Headlamps(world.scene, world.lamps, { anchors: { headlamps: [v(-0.7, 0.72, -2.5), v(0.7, 0.72, -2.5)], taillamps: [v(-0.85, 0.8, 3.1), v(0.85, 0.8, 3.1)] } } as unknown as CarModel, 2048), state = { position: v(START.x, 0, START.z), yaw: 0, heave: 0, pitch: 0 } as unknown as CarState;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.7, 0.3), wall); post.position.set(START.x + 1.6, 0.85, START.z - 14); post.castShadow = true; world.scene.add(post);
    lab.onFrame = () => lights.update(state, { head: true, brake: true, reverse: false, left: false, right: false });
  }
  return lab;
}) satisfies LabPage;
