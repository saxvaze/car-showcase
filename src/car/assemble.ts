import * as THREE from 'three/webgpu';
import { caster, hullOf } from '../core/cast';
import type { Driver } from '../driver';
import type { Seat } from '../driver/sit';
import { LAYER, type CarEntry, type CarModel, type CarState, type Kit } from '../core/types';
import { facing, type Gauge, type Glass, type Helm, helmAngle, needle, pane, reading, standing } from './dash';
import { Shape } from './geo';
import { materials, swatches, type Recipe } from './materials';

/**
 * The parts of a car, one geometry for each material. Car space: metres, x right, y up, z back, the ground at y 0 and
 * z 0 midway between the axles. `tyre` and `cover` are one wheel about the x axis, its good side towards +x.
 * What the vertex attribute `tag` means for each of them is written in `materials.ts`.
 */
export const PARTS = ['paint', 'chrome', 'dark', 'hide', 'glass', 'lamps', 'decal', 'helm', 'tyre', 'cover'] as const;
export type Parts = Record<(typeof PARTS)[number], THREE.BufferGeometry>;

/** One car, complete: what the garage says about it, its shape, its colours and, if they differ from the Cadillac's, its manners. */
export interface Design extends Omit<CarEntry, 'paints' | 'build'> {
  /** Called once; garage and city share the result. */
  parts(): Parts;
  anchors: CarModel['anchors'];
  /** The first one is what it is shown in. `RECIPES` in `materials.ts` are the colours of the house. */
  paints: Recipe[];
  /** One square picture for everything printed: plates, dials, crest. Its band from v 0.425 to 0.48 is the raised lettering of the tyre, white on black. */
  art(): THREE.Texture;
  /** Colour of the seats, linear. */
  hide: [number, number, number];
  /** The steering wheel: its geometry is the part `helm`, this is how it turns. */
  helm: Helm;
  /** Dials with live hands. */
  gauges: Gauge[];
  /** The inside mirror. */
  mirror: Glass;
  /** Where the driver sits and where his feet are. His eyes come out at `anchors.eye`; `tests/driver.test.ts` measures it. */
  seat: Seat;
  /** How much wider the back wheels are; 1 if left out. */
  rear?: number;
}

/** What throws the car's shadow: outer skin, what lies inside it, one wheel. Two or three centimetres are all a soft shadow can show. */
interface Made { parts: Parts; skin: THREE.BufferGeometry; inside: THREE.BufferGeometry; wheel: THREE.BufferGeometry }
const shade = (parts: Parts): Made => ({ parts, skin: hullOf([parts.paint, parts.chrome], 0.025), inside: hullOf([parts.dark, parts.hide, parts.helm], 0.04), wheel: hullOf([parts.tyre, parts.cover], 0.03) });
const SKIN = new THREE.MeshBasicNodeMaterial(), OPEN = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });

/** What the rest of the game sees of a design. */
export function entryOf(design: Design): CarEntry {
  let made: Made | null = null; const { parts, anchors: _a, paints, art: _t, hide: _h, rear: _r, helm: _w, gauges: _g, mirror: _m, seat: _s, ...said } = design;
  return { ...said, paints: swatches(paints), build: async (kit) => assemble(kit, design, (made ??= shade(parts()))) };
}

/** Puts parts, materials and wheels together to a car that steers, rolls and leans. The same for every car. */
function assemble(kit: Kit, { id, size, anchors, paints, art, hide, helm, gauges, mirror, seat, rear = 1 }: Design, { parts: g, skin, inside, wheel }: Made): CarModel {
  const m = materials(kit, { paints, art: art(), hide, dials: gauges[0].at }), root = new THREE.Group(), body = new THREE.Group(); root.name = id; root.add(body);
  const put = (name: keyof Parts, material: THREE.Material, parent: THREE.Object3D) => { const mesh = new THREE.Mesh(g[name], material); mesh.name = name; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  put('paint', m.paint, body); put('chrome', m.chrome, body); put('dark', m.dark, body); put('hide', m.hide, body); put('lamps', m.lamps, body); put('decal', m.decal, body); body.add(caster(skin, SKIN), caster(inside, OPEN));
  const glass = put('glass', m.glass, body); glass.receiveShadow = false; glass.renderOrder = 4;

  // The steering wheel is made where it stands, so it turns about its own middle and axis.
  const axis = new THREE.Vector3(...helm.axis).normalize(), hub = new THREE.Group(); hub.position.set(...helm.at); body.add(hub); put('helm', m.helm, hub).position.set(-helm.at[0], -helm.at[1], -helm.at[2]);
  const hands = gauges.map((g) => { const s = new Shape(), at = new THREE.Group(), hand = new THREE.Mesh(s.geometry(), m.needle); needle(s, g); hand.geometry = s.geometry(); hand.name = `hand ${g.of}`; at.position.set(...g.at); at.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...g.dir).normalize()); at.add(hand); body.add(at); return { g, hand }; });
  const glassy = new THREE.Mesh(pane(mirror), kit.rear.face(kit.probe.env())); glassy.name = 'mirror'; glassy.layers.set(LAYER.FINE); glassy.applyMatrix4(facing(mirror, [anchors.eye.x, anchors.eye.y, anchors.eye.z])); body.add(glassy);

  // Each wheel: a knee that steers, inside it the part that turns. The left ones are the same part, facing the other way.
  const wheels = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([side, end]) => {
    const knee = new THREE.Group(), hub = new THREE.Group(), face = new THREE.Group(); knee.position.set((side * size.track) / 2, size.wheelRadius, (end * size.wheelbase) / 2); if (side < 0) face.rotation.y = Math.PI; if (end > 0) face.scale.x = rear; hub.add(face); knee.add(hub); root.add(knee);
    put('tyre', m.rubber, face); put('cover', m.chrome, face); face.add(caster(wheel, SKIN)); return { knee, hub, side, front: end < 0 };
  });
  m.setPaint(paints[0].id); m.setLights({ head: false, brake: false, reverse: false, left: false, right: false });

  let driver: Driver | null = null;
  return {
    root, size: { ...size }, anchors, mirror: glassy, setLights: m.setLights, setPaint: m.setPaint,
    async board() { if (driver) return; const { createDriver } = await import('../driver'); driver = createDriver(kit, seat, helm); body.add(driver.object); },
    inside(on) { driver?.head(!on); },
    update(f) { if (f.car) driver?.update(f.car, f.dt); },
    pose(s: CarState) {
      // The body leans about its roll centre, a little above the road; the wheels stay where they are.
      body.rotation.set(s.pitch, 0, -s.roll, 'YXZ'); body.position.set(-Math.sin(s.roll) * 0.18, s.heave, 0);
      hub.quaternion.setFromAxisAngle(axis, helmAngle(helm, s.steer));
      for (const { g, hand } of hands) { const t = standing(g, reading(g.of, s)); if (g.strip) hand.position.x = t; else hand.rotation.z = -t; }
      for (const w of wheels) {
        // Front wheels: the inner one turns further, and both lean into the turn like a car of its time.
        const inner = w.side * s.steer < 0 ? 1.09 : 0.93; w.knee.rotation.set(0, w.front ? s.steer * inner : 0, 0); w.hub.rotation.x = -(w.front ? s.spin : s.spinRear ?? s.spin);
      }
    },
  };
}
