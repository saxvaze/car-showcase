import * as THREE from 'three/webgpu';
import { createBuildings, createSkyline } from '../city/buildings';
import { GROUND, tiles, VOLUMES } from '../city/light';
import { AVENUES, BLOCKS, BOUNDS, KERB, LAMPS, START, STREETS, WATER_X, WATER_Y } from '../city/plan';
import type { Part } from '../core/types';
import { Lab, type LabPage } from './lab';

/** The whole city without its street furniture: buildings, skyline, plain wet roads, the real street lamps. `&gi=1` bakes the bounced light too. */
export default (async (engine) => {
  const lab = new Lab(engine), { world } = lab, q = new URLSearchParams(location.search), root = new THREE.Group();
  const flat = (x0: number, z0: number, x1: number, z1: number, y: number, m: THREE.Material) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), m); p.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); p.receiveShadow = true; root.add(p); };
  const road = new THREE.MeshStandardNodeMaterial({ color: '#17181b', roughness: 0.42 }); road.emissiveNode = world.mirror.at(0.24 as never, new THREE.Vector3(0, 1, 0) as never); flat(-300, -330, BOUNDS.x1, 330, 0, road);
  flat(WATER_X, -1100, 1000, 1100, WATER_Y, road);
  const pave = new THREE.MeshStandardNodeMaterial({ color: '#5a5752', roughness: 0.7 }); for (const { kerb: b } of BLOCKS) { const p = new THREE.Mesh(new THREE.BoxGeometry(b.x1 - b.x0, KERB, b.z1 - b.z0), pave); p.position.set((b.x0 + b.x1) / 2, KERB / 2, (b.z0 + b.z1) / 2); p.receiveShadow = true; root.add(p); }
  for (const l of LAMPS) world.lamps.add({ at: [l.x - Math.sin(l.yaw) * 2, 8.5, l.z - Math.cos(l.yaw) * 2], color: '#ffc27d', power: 400, reach: 26, hero: true, cone: { to: [l.x - Math.sin(l.yaw) * 3, 0, l.z - Math.cos(l.yaw) * 3], angle: 1.2, soft: 0.9 } });
  const beads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.08, 0.3), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('#ffc27d').multiplyScalar(14) }), LAMPS.length), at = new THREE.Matrix4(); LAMPS.forEach((l, i) => beads.setMatrixAt(i, at.makeTranslation(l.x - Math.sin(l.yaw) * 2, 8.62, l.z - Math.cos(l.yaw) * 2))); beads.computeBoundingSphere(); root.add(beads);
  world.add({ object: root } as Part);
  const t0 = performance.now(), n0 = world.lamps.all.length; world.add(await createBuildings(world.kit)); const t1 = performance.now(); world.add(createSkyline(world.kit)); const t2 = performance.now();
  world.frame.focus.set(START.x, 0, START.z); world.scene.updateMatrixWorld(true); if (q.get('gi') === '1') await world.bake(VOLUMES, GROUND, tiles());
  for (const p of world.parts) p.update?.(world.frame);
  if (q.get('day') === '1') { world.scene.add(new THREE.HemisphereLight('#cfd8ea', '#6a5a4a', 3)); const sun = new THREE.DirectionalLight('#fff0d8', 3.5); sun.position.set(60, 90, 80); world.scene.add(sun); }
  world.capture([START.x, 6, 60], 1);
  let mine = 0, tris = 0; world.parts.slice(1).forEach((p) => p.object.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { mine++; tris += (m.geometry.index?.count ?? 0) / 3; } }));
  // What the buildings alone cost in this view: draws and triangles of what the camera, the mirror and the car's reflections see.
  const share = () => { const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(world.camera.projectionMatrix, world.camera.matrixWorldInverse)), out = { camera: 0, mirror: 0, tris: 0, probe: 0 }; world.parts.slice(1).forEach((p) => p.object.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || !m.visible) return; if (m.layers.isEnabled(3)) out.probe++; if (!f.intersectsObject(m)) return; const n = (m.geometry.index?.count ?? 0) / 3; if (m.layers.isEnabled(0) || m.layers.isEnabled(1)) { out.camera++; out.tris += n; } if (m.layers.isEnabled(0)) { out.mirror++; out.tris += n; } })); return out; };
  // Drives along every road in both directions and reports the dearest view.
  const worst = () => { let top = { calls: 0, camera: 0, mirror: 0, probe: 0, tris: 0, at: '' }, tris = 0, where = ''; const cam = world.camera, old = cam.position.clone(), turn = cam.quaternion.clone(), test = (x: number, z: number, dx: number, dz: number) => { cam.position.set(x, 1.6, z); cam.lookAt(x + dx, 1.9, z + dz); cam.updateMatrixWorld(true); world.frame.eye.copy(cam.position); world.parts.slice(1).forEach((p) => p.update?.(world.frame)); const n = share(), at = `${x},${z} to ${dx},${dz}`; if (n.camera + n.mirror > top.calls) top = { ...n, calls: n.camera + n.mirror, at }; if (n.tris > tris) { tris = n.tris; where = at; } }; for (const a of AVENUES) for (let z = -236; z <= 236; z += 12) for (const d of [-1, 1]) test(a.at, z, 0, d); for (const s of STREETS) for (let x = -176; x <= 176; x += 12) for (const d of [-1, 1]) test(x, s.at, d, 0); cam.position.copy(old); cam.quaternion.copy(turn); return { ...top, mostTriangles: tris, where }; };
  Object.assign(window, { worst, built: { buildings: Math.round(t1 - t0), skyline: Math.round(t2 - t1), lamps: world.lamps.all.length - n0, meshes: mine, triangles: Math.round(tris) }, share });
  lab.look([START.x, 1.6, START.z], [START.x, 6, START.z - 60], 42);
  return lab;
}) satisfies LabPage;
