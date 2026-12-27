import * as THREE from 'three/webgpu';
import type { LabPage } from './lab';
import { Lab } from './lab';

/** The engine itself: paint, chrome and matt balls on a wet street under the night sky. */
const page: LabPage = (engine) => {
  const lab = new Lab(engine), { world } = lab; lab.street();
  const env = world.probe.env(), group = new THREE.Group(); world.scene.add(group); world.probe.hide(group);
  const ball = (x: number, m: THREE.MeshStandardNodeMaterial) => { m.envNode = env; const b = new THREE.Mesh(new THREE.SphereGeometry(0.8, 64, 48), m); b.position.set(x, 0.8, 0); b.castShadow = b.receiveShadow = true; group.add(b); };
  ball(-1.9, new THREE.MeshPhysicalNodeMaterial({ color: '#7a0710', metalness: 0.85, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.03 })); ball(0, new THREE.MeshStandardNodeMaterial({ color: '#e8e8ea', metalness: 1, roughness: 0.05 })); ball(1.9, new THREE.MeshStandardNodeMaterial({ color: '#8a8175', roughness: 0.8 }));
  lab.onFrame = (_, t) => { group.position.z = Math.sin(t * 0.3) * 6; world.frame.focus.copy(group.position); };
  lab.look([0, 1.7, 11], [0, 1.4, 0], 42);
  return lab;
};
export default page;
