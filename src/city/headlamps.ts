import * as THREE from 'three/webgpu';
import { lerp, smooth } from '../core/math';
import { LAYER, type CarLights, type CarModel, type CarState } from '../core/types';
import type { Lamps } from '../core/lamps';

/** What two old sealed beams throw on the road: two warm lobes that run together, cut off at the top. */
function beam(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.globalCompositeOperation = 'lighter';
  const lobe = (x: number, y: number, rx: number, ry: number, a: number) => { g.save(); g.translate(x, y); g.scale(rx, ry); const f = g.createRadialGradient(0, 0, 0, 0, 0, 1); f.addColorStop(0, `rgba(255,246,226,${a})`); f.addColorStop(0.35, `rgba(255,238,206,${a * 0.55})`); f.addColorStop(1, 'rgba(255,220,170,0)'); g.fillStyle = f; g.fillRect(-1, -1, 2, 2); g.restore(); };
  for (const x of [98, 158]) { lobe(x, 136, 46, 22, 0.85); lobe(x, 146, 84, 46, 0.4); } lobe(128, 158, 120, 72, 0.22);
  const cut = g.createLinearGradient(0, 96, 0, 134); cut.addColorStop(0, 'rgba(0,0,0,0.9)'); cut.addColorStop(1, 'rgba(0,0,0,0)'); g.globalCompositeOperation = 'source-over'; g.fillStyle = cut; g.fillRect(0, 0, 256, 134);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** The light the player's car throws: one beam with a real shadow in front, a red glow behind. */
export class Headlamps {
  private beam: THREE.SpotLight; private tails: (THREE.PointLight | THREE.SpotLight)[]; private front = new THREE.Vector3(); private back: THREE.Vector3[] = [];
  private v = new THREE.Vector3();

  constructor(scene: THREE.Scene, private lamps: Lamps, model: CarModel, shadow: number) {
    this.beam = new THREE.SpotLight('#ffe9c8', 0, 60, 0.62, 0.5, 2); this.beam.map = beam(); this.beam.castShadow = true; this.beam.shadow.autoUpdate = false; this.beam.shadow.mapSize.set(shadow, shadow);
    this.beam.shadow.camera.near = 0.4; this.beam.shadow.bias = -0.0008; this.beam.shadow.normalBias = 0.03; this.beam.shadow.radius = 2; this.beam.shadow.camera.layers.set(LAYER.CAST); scene.add(this.beam, this.beam.target);
    this.tails = [0, 1].map(() => lamps.add({ at: [0, -20, 0], color: '#ff1a0c', power: 0.1, reach: 7 })); this.fit(model);
  }

  /** Moves the lights to another car. */
  fit(model: CarModel) {
    const h = model.anchors.headlamps; h.reduce((a, b) => a.add(b), this.front.set(0, 0, 0)).divideScalar(h.length || 1); this.front.z -= 0.25;
    const t = model.anchors.taillamps, side = (s: number) => { const l = t.filter((p) => Math.sign(p.x) === s); const m = l.reduce((a, b) => a.add(b), new THREE.Vector3()).divideScalar(l.length || 1); m.z += 0.35; return m; };
    this.back = [side(-1), side(1)];
  }

  /** Seen from the front, the beam would burn a white hole into the wet road, so from there (`eye`) it is turned down, as a film crew would. */
  update(s: CarState, on: CarLights, eye?: THREE.Vector3) {
    const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), put = (p: THREE.Vector3, out: THREE.Vector3) => out.set(s.position.x + p.x * cos + p.z * sin, s.position.y + p.y + s.heave, s.position.z - p.x * sin + p.z * cos);
    put(this.front, this.beam.position); put(this.v.set(this.front.x, this.front.y - 0.42 + s.pitch * 14, this.front.z - 16), this.beam.target.position);
    let glare = 0; if (eye) { const dx = eye.x - this.beam.position.x, dz = eye.z - this.beam.position.z; glare = smooth(-0.1, 0.75, -(dx * sin + dz * cos) / (Math.hypot(dx, dz) + 0.01)); }
    this.beam.intensity = on.head ? lerp(3200, 200, glare) : 0; this.beam.shadow.needsUpdate = on.head; this.beam.visible = on.head;
    this.back.forEach((p, i) => { put(p, this.tails[i].position); this.lamps.power(this.tails[i], (on.head ? 1.6 : 0) + (on.brake ? 5 : 0)); });
  }
}
