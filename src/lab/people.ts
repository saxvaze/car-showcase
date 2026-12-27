import * as THREE from 'three/webgpu';
import type { LabPage } from './lab';
import { Lab } from './lab';
import { BONES } from '../people/bones';
import { CAST } from '../people/cast';
import { Cut } from '../people/geo';
import { paintFace } from '../people/head';
import { dress, dressing } from '../people/look';
import { Stage } from '../people/stage';

const page: LabPage = (engine) => {
  const q = new URLSearchParams(location.search), studio = q.has('lineup'), lab = new Lab(engine), { world } = lab; if (!studio) lab.street(); const t0 = performance.now();
  const S = 1024, c = document.createElement('canvas'); c.width = S * 4; c.height = S; const x = c.getContext('2d')!; CAST.forEach((k, i) => paintFace(x, S, i, k.face, k.paint)); const tex = new THREE.CanvasTexture(c); tex.anisotropy = 8;
  const t1 = performance.now(), d = dressing(engine.renderer, tex, 8), cuts = CAST.map((k) => [1, 0.5, 0.33].map((f) => { const cut = new Cut(f); k.build(cut); cut.shade(); return cut; })), stage = new Stage(d, cuts); world.scene.add(stage.group);
  console.warn('paint', (t1 - t0).toFixed(), 'build', (performance.now() - t1).toFixed(), JSON.stringify(stage.triangles), JSON.stringify(cuts.map((c) => c[0].bill)));
  CAST.forEach((k, i) => { const v = Number(q.get('v') ?? 0), L = k.looks[v]; dress(d, i, i, L.wears, L.stuff); for (let b = 0; b < BONES; b++) for (const half of [0, 8]) d.bones.set([1, 0, 0, (i - 1.5) * 0.9, 0, 1, 0, 0.15, 0, 0, 1, 0], ((i + half) * BONES + b) * 12); stage.show(i, [i], []); }); d.boneTex.needsUpdate = true;
  if (studio) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#3a3b3e', roughness: 0.8 })); g.position.y = 0.15; g.receiveShadow = true; world.scene.add(g);
    for (const [px, py, pz, c, k] of [[-3.2, 3.6, -4.2, '#fff1e2', 95], [4.5, 2.4, -3, '#a9c4ff', 26], [1.5, 3.4, 4, '#ffd9b0', 60]] as const) world.lamps.add({ at: [px, py, pz], color: c, power: k, reach: 30, cone: { to: [0, 0.9, 0], angle: 0.8, soft: 0.6 }, hero: true });
    world.scene.add(new THREE.HemisphereLight('#aab4c8', '#5a4a40', 0.55));
  }
  lab.look([0, 1.7, -3], [0, 1.6, 0], 40);
  return lab;
};
export default page;
