import * as THREE from 'three/webgpu';
import { Engine } from '../core/engine';
import type { SkyLook } from '../core/sky';
import type { Look, Quality } from '../core/types';
import { World } from '../core/world';

/**
 * Development only. A bench for looking hard at one thing: `/?lab=car` runs `src/lab/car.ts`, whose default export
 * gets a Lab. In the page: `look([x,y,z],[x,y,z],fov)` places the camera, `cost()` measures, `lab` is everything.
 */
export class Lab {
  readonly world: World;
  /** Called every frame before drawing, with seconds since the last one and since the start. */
  onFrame: (dt: number, t: number) => void = () => {};
  constructor(readonly engine: Engine, o: { look?: Look; sky?: SkyLook | null; /** One that is there already. */ world?: World } = {}) { this.world = o.world ?? new World(engine, o); this.look([4, 1.6, 8], [0, 0.8, 0], 40); }

  look(from: number[], to: number[], fov = 40) { const c = this.world.camera; c.position.set(from[0], from[1], from[2]); c.lookAt(to[0], to[1], to[2]); if (c.fov !== fov) { c.fov = fov; c.updateProjectionMatrix(); } c.updateMatrixWorld(true); }

  /** Two street lamps, a warm window side and a cool sign side, on a plain wet road: enough light to judge a thing by when the city is not there. */
  street(o: { ground?: boolean } = {}) {
    const { world } = this;
    if (o.ground !== false) { const m = new THREE.MeshStandardNodeMaterial({ color: '#0b0c0e', roughness: 0.42 }); m.emissiveNode = world.mirror.at(0.24 as never, new THREE.Vector3(0, 1, 0) as never); const g = new THREE.Mesh(new THREE.PlaneGeometry(240, 240).rotateX(-Math.PI / 2), m); g.receiveShadow = true; world.scene.add(g); }
    for (const [x, z] of [[-6.5, -5], [6.5, 7], [6.5, -17], [-6.5, 19]]) world.lamps.add({ at: [x * 0.72, 8.2, z], color: '#ffb46b', power: 420, reach: 26, hero: true, cone: { to: [x * 0.5, 0, z], angle: 1.15, soft: 0.9 } });
    const glow = (w: number, h: number, x: number, y: number, z: number, turn: number, color: string, k: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.y = turn; m.layers.enable(3); world.scene.add(m); };
    for (let i = 0; i < 9; i++) { glow(3.4, 2.6, -12, 1.9, -20 + i * 5, Math.PI / 2, i % 3 ? '#ffca8a' : '#ffe9cf', 1.6); glow(1.2, i % 2 ? 6 : 3, 12, 5 + (i % 3) * 2, -20 + i * 5, -Math.PI / 2, ['#38c6ff', '#ff3d7a', '#ffffff'][i % 3], 3); world.lamps.add({ at: [-11, 2, -20 + i * 5], color: '#ffc98c', power: 30, reach: 11 }); if (i % 2) world.lamps.add({ at: [11, 5, -20 + i * 5], color: ['#38c6ff', '#ff3d7a', '#ffffff'][i % 3], power: 45, reach: 13 }); }
    for (const [x, z] of [[-6.5, -5], [6.5, 7], [6.5, -17], [-6.5, 19]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.08, 0.3), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('#ffb46b').multiplyScalar(12) })); b.position.set(x * 0.72, 8.3, z); b.layers.enable(3); world.scene.add(b); }
    world.scene.add(new THREE.HemisphereLight('#2a3350', '#1c120c', 0.7));
  }

  /** GPU and CPU time of a frame (median of 40), draw calls and triangles of everything drawn in one frame. */
  async cost() {
    const { renderer, timer } = this.engine, gpu: number[] = [], cpu: number[] = []; this.held = true; await new Promise((r) => setTimeout(r, 60));
    for (let i = 0; i < 48; i++) { const a = performance.now(); timer.begin(); this.step(1 / 60); const p = timer.end(); if (i > 7) cpu.push(performance.now() - a); const g = await p; if (g && i > 7) gpu.push(g.delta); await new Promise((r) => requestAnimationFrame(r)); }
    this.held = false; const mid = (a: number[]) => +(a.sort((x, y) => x - y)[a.length >> 1] ?? NaN).toFixed(2);
    renderer.info.autoReset = false; renderer.info.reset(); this.step(1 / 60); const r = renderer.info.render, out = { gpu: mid(gpu), cpu: mid(cpu), calls: r.drawCalls, triangles: r.triangles, lamps: this.world.lamps.all.length, inner: this.engine.scale, pixels: renderer.domElement.width + 'x' + renderer.domElement.height }; renderer.info.autoReset = true; return out;
  }

  held = false; private t = 0;
  step(dt: number) { this.t += dt; this.onFrame(dt, this.t); this.world.update(dt); this.world.render(dt); }
  start() { let last = performance.now(); this.engine.renderer.setAnimationLoop(() => { const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; if (!this.held) this.step(dt); }); }
}

export type LabPage = (engine: Engine) => Promise<Lab> | Lab;

export async function runLab(name: string) {
  const fail = (e: unknown) => { const failed = e instanceof Error ? e.stack ?? e.message : String(e); document.body.textContent = failed; Object.assign(window, { failed }); };
  try {
    // A plain address, not import.meta.glob: the dev server would remember the list from its first look and miss new pages.
    const q = new URLSearchParams(location.search), page = (await import(/* @vite-ignore */ `${location.origin}/src/lab/${name}.ts`)) as { default: LabPage };
    const engine = await Engine.create(document.body, (q.get('q') as Quality) ?? 'high'), lab = await page.default(engine);
    Object.assign(window, { lab, THREE, look: lab.look.bind(lab), cost: lab.cost.bind(lab) });
    lab.world.scene.updateMatrixWorld(true); if (!lab.world.scene.environmentNode) lab.world.capture([0, 3, 0]);
    lab.start(); await new Promise((r) => setTimeout(r, 1200)); Object.assign(window, { ready: true });
  } catch (e) { fail(e); }
}
