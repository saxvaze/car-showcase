import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { LabPage } from './lab';
import { Lab } from './lab';
import { CARS } from '../car';
import type { CarState } from '../core/types';
import { PlayerCamera } from '../drive/cameras';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { abs, faceDirection, fract, mix, reflectVector, select, smoothstep, vec3 } = TSL as any;

/**
 * A car on its own: `&car=cobra-427`, the first one if left out. `&paint=black`, `&studio=1` strip lights over a dark floor, `&zebra=1` stripes that show every ripple,
 * `&back=1` surfaces that face the wrong way in pink, `&drive=1` rolls slowly past the lamps, `&driver=0` leaves the driver out, `&cabin=1` looks out of the driver's eyes, with the inside mirror live, `&wheel=1` swings the steering wheel from side to side, `&lights=head,brake,left,reverse`.
 */
const page: LabPage = async (engine) => {
  const q = new URLSearchParams(location.search), studio = q.has('studio'), lab = new Lab(engine, studio ? { sky: null } : {}), { world } = lab, { scene } = world;
  const only = (m: THREE.Mesh) => { m.layers.set(3); scene.add(m); return m; };
  if (studio) {
    scene.background = new THREE.Color('#020203');
    const floor = new THREE.MeshStandardNodeMaterial({ color: '#0a0a0b', roughness: 0.4 }); floor.emissiveNode = world.mirror.at(0.2 as never, new THREE.Vector3(0, 1, 0) as never); const ground = new THREE.Mesh(new THREE.CircleGeometry(14, 64).rotateX(-Math.PI / 2), floor); ground.receiveShadow = true; ground.layers.enable(3); scene.add(ground);
    const strip = (w: number, l: number, x: number, y: number, z: number, rz: number, k: number, color = '#fff4e6') => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide })); m.rotation.set(Math.PI / 2, 0, 0); const g = new THREE.Group(); g.add(m); g.rotation.z = rz; g.position.set(x, y, z); m.layers.enable(3); scene.add(g); };
    strip(0.35, 9, 0, 4.2, 0, 0, 5); strip(0.5, 8, -3.4, 3.4, 0, 0.7, 4); strip(0.5, 8, 3.4, 3.4, 0, -0.7, 4); strip(0.14, 9, -5.6, 1.5, 0, 1.45, 3, '#dfe9ff'); strip(0.14, 9, 5.6, 1.5, 0, -1.45, 3, '#dfe9ff');
    for (const [x, z] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) world.lamps.add({ at: [x, 4.4, z], color: '#ffeedd', power: 34, reach: 14, hero: z < 0, cone: { to: [x * 0.2, 0, z * 0.4], angle: 0.9, soft: 0.9 } });
    scene.add(new THREE.HemisphereLight('#8a93a8', '#1a1614', 0.5)); world.probe.half.value.set(7, 4.4, 9);
  } else {
    lab.street();
    // The real street is seen by the paint; the bench's ground is not, so give the probe one of its own.
    only(new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#17181b', roughness: 0.8 })));
  }
  const t0 = performance.now(), entry = CARS.find((c) => c.id === (q.get('car') ?? CARS[0].id))!, car = await entry.build(world.kit); console.warn(`car built in ${(performance.now() - t0).toFixed(0)} ms`);
  if (q.get('driver') !== '0') await car.board?.();
  car.setPaint(q.get('paint') ?? 'ruby'); world.probe.hide(car.root); scene.add(car.root);
  const on = (q.get('lights') ?? 'head').split(','); car.setLights({ head: on.includes('head'), brake: on.includes('brake'), reverse: on.includes('reverse'), left: on.includes('left'), right: on.includes('right') });
  // A little behind the lenses, as in the city: right on them it would light the lens itself.
  if (on.includes('head')) for (const p of car.anchors.taillamps) world.lamps.add({ at: [p.x, p.y, p.z + 0.25], color: '#ff1a10', power: 1.6, reach: 4 });

  if (q.has('zebra') || q.has('back')) {
    const look = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), wave = reflectVector.y.asin().mul(9).add(reflectVector.x.mul(1.2)), stripes = smoothstep(0.42, 0.5, abs(fract(wave).sub(0.5)).mul(2)).mul(0.9).add(0.03), lit = reflectVector.y.mul(0.35).add(0.45);
    (look as any).colorNode = mix(vec3(1, 0, 1), vec3(q.has('back') ? lit : stripes), select(faceDirection.greaterThan(0), 1, 0));
    car.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (q.has('back') ? !['dark', 'hide', 'glass'].includes(m.name) : m.name === 'paint')) m.material = look; });
  }
  const state: CarState = { position: car.root.position, yaw: 0, speed: 0, steer: Number(q.get('steer') ?? 0), spin: 0.4, pitch: 0, roll: 0, heave: 0, throttle: 0, brake: 0, reverse: false, rpm: 0.2, gear: 1 };
  car.pose(state); world.frame.car = state; Object.assign(window, { car, state });
  const cam = new PlayerCamera(); cam.mode = 'cabin'; cam.anchors = car.anchors; if (q.has('cabin')) { car.inside?.(true); world.rear.watch(car.mirror ?? null); world.camera.near = 0.12; }
  lab.onFrame = (dt, t) => {
    if (q.has('drive')) { state.speed = 5; const z = 16 - ((t * 5) % 34); state.spin += (state.speed * dt) / car.size.wheelRadius; car.root.position.z = z; state.roll = Math.sin(t * 0.9) * 0.012; state.pitch = Math.sin(t * 1.3) * 0.006; car.pose(state); }
    if (q.has('wheel')) state.steer = Math.sin(t * 1.6) * 0.5;
    car.pose(state); car.update?.(world.frame); world.frame.focus.copy(car.root.position);
    if (q.has('cabin')) cam.update(dt, state, world.camera, world.frame);
  };
  lab.look([4.5, 1.5, 6], [0, 0.7, 0], 35);
  return lab;
};
export default page;
