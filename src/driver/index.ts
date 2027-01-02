import * as THREE from 'three/webgpu';
import type { Helm } from '../car/dash';
import { caster, hullGeometry, weld } from '../core/cast';
import { LAYER, type CarState, type Kit } from '../core/types';
import { BONES } from '../people/bones';
import { Cut } from '../people/geo';
import { paintFace } from '../people/head';
import { dress, dressing, type Dressing } from '../people/look';
import { Bones } from '../people/rig';
import { FACE, FRAME, head, LOOK, PAINT, suit } from './man';
import { Sitter, type Seat } from './sit';

/** Somebody at the wheel of one car. His meshes hang on the car's body and move with it. */
export interface Driver { object: THREE.Group; update(s: CarState, dt: number): void; /** From his own eyes his head is left out. */ head(on: boolean): void }

/** What is the same in every car: clothes, face and the table of his bones. Only one car is driven at a time, so one table is enough. */
interface Wardrobe { d: Dressing; body: THREE.BufferGeometry; head: THREE.BufferGeometry; coarse: Cut; bones: Bones }
const wardrobes = new WeakMap<THREE.WebGPURenderer, Wardrobe>();
const DETAIL = 0.85, SHADOW = 0.3;

function wardrobe(renderer: THREE.WebGPURenderer): Wardrobe {
  let w = wardrobes.get(renderer); if (w) return w;
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; paintFace(c.getContext('2d')!, S, 0, FACE, PAINT); const face = new THREE.CanvasTexture(c); face.anisotropy = 8;
  const d = dressing(renderer, face, 1, 1), cut = (sew: ((c: Cut) => void)[], fine: number) => { const q = new Cut(fine); for (const f of sew) f(q); q.shade(); return q; }; dress(d, 0, 0, LOOK.wears, LOOK.stuff);
  // One man needs no list of instances: every point belongs to the first row.
  const plain = (q: Cut) => { const from = q.build(), g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(from.attributes)) g.setAttribute(n, a as THREE.BufferAttribute); g.setAttribute('who', new THREE.BufferAttribute(new Float32Array(from.attributes.position.count), 1)); g.setIndex(from.index); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(-0.4, 0.8, 0.1), 1.3); return g; };
  w = { d, body: plain(cut([suit], DETAIL)), head: plain(cut([head], DETAIL)), coarse: cut([suit, head], SHADOW), bones: new Bones(FRAME, undefined, 0.09) }; wardrobes.set(renderer, w); return w;
}

/** His shape as he sits, moved by the processor once: what the lamps see of him is a shadow without moving hands. */
function still(c: Cut, m: Float32Array) {
  const out = new Float32Array(c.p.length);
  for (let i = 0; i < out.length; i += 3) for (let b = 0; b < 4; b++) { const v = (i / 3) * 4 + b, w = c.w[v], o = c.j[v] * 12; if (w) for (let k = 0; k < 3; k++) out[i + k] += w * (m[o + k * 4] * c.p[i] + m[o + k * 4 + 1] * c.p[i + 1] + m[o + k * 4 + 2] * c.p[i + 2] + m[o + k * 4 + 3]); }
  return hullGeometry(weld(out, c.i, 0.03));
}

export function createDriver(kit: Pick<Kit, 'renderer'>, seat: Seat, helm: Helm): Driver {
  const w = wardrobe(kit.renderer), { d } = w, sitter = new Sitter(w.bones, seat, helm), object = new THREE.Group(), half = d.bones.length / 2; object.name = 'driver';
  const put = (g: THREE.BufferGeometry, name: string) => { const mesh = new THREE.Mesh(g, d.material); mesh.name = name; mesh.receiveShadow = true; mesh.layers.set(LAYER.FINE); object.add(mesh); return mesh; };
  put(w.body, 'suit'); const top = put(w.head, 'head');
  const straight = { steer: 0, speed: 0, throttle: 0, brake: 0, rpm: 0, pitch: 0, reverse: false } as CarState, first = new Float32Array(BONES * 12); sitter.sit(straight, 0); sitter.write(first, 0); d.bones.set(first); d.bones.set(first, half);
  object.add(caster(still(w.coarse, first), new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })));
  return {
    object, head(on) { top.visible = on; },
    update(s, dt) { d.bones.copyWithin(half, 0, half); sitter.sit(s, dt); sitter.write(d.bones, 0); d.boneTex.needsUpdate = true; },
  };
}
