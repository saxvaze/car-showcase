import * as THREE from 'three/webgpu';
import { LAMPS, LOTS, START } from '../city/plan';
import { createStreet } from '../city/street';
import { headOf } from '../city/street/layout';
import { rng } from '../core/math';
import { Lab, type LabPage } from './lab';

/** The street between plain grey houses: enough windows and signs to judge what the wet ground does with light. */
const page: LabPage = async (engine) => {
  const lab = new Lab(engine), { world } = lab, r = rng(8), root = new THREE.Group();
  const wall = new THREE.MeshStandardNodeMaterial({ color: '#6f675d', roughness: 0.9 }), box = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wall, LOTS.length), m = new THREE.Matrix4(); LOTS.forEach((l, i) => box.setMatrixAt(i, m.makeScale(l.w, l.h, l.d).setPosition(l.x, l.h / 2, l.z))); box.computeBoundingSphere(); root.add(box);
  const pane = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicNodeMaterial(), 9000), o = new THREE.Object3D(), c = new THREE.Color(); let n = 0;
  const glow = (x: number, y: number, z: number, yaw: number, w: number, h: number, color: string, k: number) => { if (n >= 9000) return; o.position.set(x, y, z); o.rotation.y = yaw; o.scale.set(w, h, 1); o.updateMatrix(); pane.setMatrixAt(n, o.matrix); pane.setColorAt(n++, c.set(color).multiplyScalar(k)); };
  for (const l of LOTS) for (const f of l.faces) {
    const ns = f === 'n' || f === 's', s = f === 's' || f === 'e' ? 1 : -1, len = ns ? l.w : l.d, yaw = ns ? (s > 0 ? 0 : Math.PI) : (s * Math.PI) / 2, at = (a: number) => ({ x: l.x + (ns ? a : (l.w / 2 + 0.06) * s), z: l.z + (ns ? (l.d / 2 + 0.06) * s : a) }), quiet = l.district === 'stoops';
    for (let a = -len / 2 + 2.2; a < len / 2 - 1.8; a += 4) { const p = at(a); if (r.chance(quiet ? 0.3 : 0.7)) { const col = r.pick(['#ffca8a', '#ffe9cf', '#ffd6a0', '#bfe3ff']); glow(p.x, 1.9, p.z, yaw, 3, 2.5, col, r.range(0.8, 2.4)); if (r.chance(0.5)) world.lamps.add({ at: [p.x + (ns ? 0 : s * 1.2), 2.4, p.z + (ns ? s * 1.2 : 0)], color: col, power: 38, reach: 10 }); } for (let y = 6; y < Math.min(l.h - 2, 44); y += 3.6) if (r.chance(0.26)) glow(p.x, y, p.z, yaw, 1.5, 1.9, r.pick(['#ffd29a', '#ffe6c4', '#cfe2ff']), r.range(0.4, 1.3)); }
    if (!quiet && r.chance(l.district === 'square' || l.district === 'theatre' ? 0.95 : 0.4)) { const p = at(r.range(-len / 4, len / 4)), col = r.pick(['#ff2d55', '#2dc8ff', '#ff8a1f', '#9b5cff', '#ffffff', '#19e08a']), big = l.district === 'square'; glow(p.x + (ns ? 0 : s * 0.4), big ? 14 : 6.5, p.z + (ns ? s * 0.4 : 0), yaw, big ? 9 : 2.6, big ? 12 : 3.4, col, 3); world.lamps.add({ at: [p.x + (ns ? 0 : s * 2), big ? 11 : 6, p.z + (ns ? s * 2 : 0)], color: col, power: big ? 260 : 60, reach: big ? 26 : 14 }); }
  }
  // The far bank, for the water.
  for (let i = 0; i < 60; i++) { const z = -700 + i * 24, h = r.range(20, 150); for (let k = 0; k < 14; k++) glow(780, r.range(4, h), z + r.range(-9, 9), -Math.PI / 2, r.range(2, 5), r.range(1.5, 4), r.pick(['#ffd29a', '#ffe6c4', '#cfe2ff', '#ff9a4a']), r.range(1, 5)); }
  pane.count = n; pane.computeBoundingSphere(); pane.layers.enable(3); root.add(pane); world.scene.add(root);

  const t = performance.now(), street = world.add(await createStreet(world.kit)); Object.assign(window, { buildMs: Math.round(performance.now() - t) });
  if (!street.object.getObjectByName('furniture')) for (const l of LAMPS) { const h = headOf(l), k = l.avenue; world.lamps.add({ at: [h.x, h.y, h.z], color: k ? '#ffd3a0' : '#ffb870', power: k ? 420 : 260, reach: k ? 26 : 20, hero: true, cone: { to: [h.x - Math.sin(l.yaw), 0, h.z - Math.cos(l.yaw)], angle: 1.2, soft: 0.9 } }); }
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.9, 64, 48).scale(1, 0.72, 2.6), new THREE.MeshPhysicalNodeMaterial({ color: '#7a0710', metalness: 0.85, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.03 })); ball.castShadow = true; world.scene.add(ball); world.probe.hide(ball);
  const put = (x: number, z: number, yaw = 0) => { ball.position.set(x, 0.65, z); ball.rotation.y = yaw; world.frame.focus.set(x, 0, z); }; put(START.x, START.z - 18); (ball.material as THREE.MeshPhysicalNodeMaterial).envNode = world.probe.env();
  world.scene.add(new THREE.HemisphereLight('#2a3350', '#1c120c', 0.55)); Object.assign(window, { put });
  lab.look([START.x + 1.4, 1.7, START.z], [START.x, 1.1, START.z - 30], 46);
  return lab;
};
export default page;
