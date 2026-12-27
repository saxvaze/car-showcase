import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bakeTexture, pfbm, pnoise } from '../core/bake';
import type { Engine } from '../core/engine';
import { clamp, damp, rng, smooth } from '../core/math';
import { Probe } from '../core/probe';
import { LAYER, type Bounce, type CarModel, type Look } from '../core/types';
import { World } from '../core/world';
const { Fn, attribute, cameraPosition, float, instanceColor, length, mix, output, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } = TSL as any;

export interface Garage {
  readonly world: World;
  /** Puts a car on the turntable. The first one is revealed: the lights come on along its body. */
  setCar(model: CarModel): void;
  /** Lights out, then on again, one after another. */
  reveal(): void;
  update(dt: number): void;
  /** Whether the table turns. It glides to a stop and away again, and waits by itself while the camera is within about 4 m of its middle. */
  spin: boolean;
  /** Where the table stands, radians. */
  yaw: number;
  /** Keeps the lens sharp on the part of the car it points at. Turn off to set `world.view.look.focus` yourself. */
  autoFocus: boolean;
}

/** The hall: half its width and length, the height of the ceiling and of the light raft. */
const HX = 13, HZ = 17, TOP = 5.7, RAFT = 4.9, TABLE = 3.7, TURN = (Math.PI * 2) / 75;
const LOOK: Look = {
  exposure: 1.12, bloom: { strength: 0.2, radius: 0.8, threshold: 1.6 }, saturation: 1.08, contrast: 1.1, shadows: '#010205', lights: '#050302',
  vignette: 0.42, grain: 0.02, motionBlur: 0.25, fringe: 0.0009, focus: { at: 7, range: 11, size: 2.2 },
};
/** One tube of the raft: which line it belongs to and how far along. Lines light from the middle out, each from nose to tail. */
const LINES = [-4.6, -2.3, 0, 2.3, 4.6], PIECES = 5, PIECE = 2.6;
const delayOf = (line: number, piece: number) => 0.35 + Math.abs(line - 2) * 0.62 + (line > 2 ? 0.16 : 0) + piece * 0.24;
const REVEAL = 4.6;

export async function createGarage(engine: Engine): Promise<Garage> {
  const world = new World(engine, { sky: null, look: structuredClone(LOOK) }), { scene, lamps, mirror } = world, r = rng(1959);
  scene.background = new THREE.Color('#020306'); world.camera.near = 0.1; world.camera.far = 2400; world.camera.updateProjectionMatrix();
  // The hall stands still, so its picture for the paint can be large: it is only taken while the lights change.
  const probe = new Probe(engine.renderer, scene, engine.quality === 'low' ? 256 : 512, 6); (world as { probe: Probe }).probe = probe; probe.half.value.set(HX, RAFT - world.probeHeight, HZ);
  const clock = uniform(REVEAL + 2), carYaw = uniform(0), carHalf = uniform(new THREE.Vector2(1.03, 2.86)), there = uniform(0), power = uniform(1);
  const col = (c: string, k = 1) => new THREE.Color(c).multiplyScalar(k), box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const put = (g: THREE.BufferGeometry, m: THREE.Material, o: { fine?: boolean; probe?: boolean; shade?: boolean } = {}) => { const mesh = new THREE.Mesh(g, m); if (o.fine) mesh.layers.set(LAYER.FINE); if (o.probe) mesh.layers.enable(LAYER.PROBE); mesh.receiveShadow = o.shade ?? false; scene.add(mesh); return mesh; };

  // Haze: how much light the air between the eye and a point throws back, worked out for each lamp of the raft.
  const airlight = Fn(() => {
    const ray = positionWorld.sub(cameraPosition).toVar(), far = length(ray).toVar(), dir = ray.div(far).toVar(), end = far.min(30).toVar(), sum = vec3(0).toVar();
    for (const [x, y, z, k] of [[-2.3, RAFT, -4, 1], [2.3, RAFT, -4, 1], [0, RAFT, 0, 1.4], [-2.3, RAFT, 4, 1], [2.3, RAFT, 4, 1], [-HX, 2.4, 0, 1.1]]) {
      const to = vec3(x, y, z).sub(cameraPosition).toVar(), mid = to.dot(dir).toVar(), h = to.dot(to).sub(mid.mul(mid)).max(0.6).sqrt().toVar();
      sum.addAssign(vec3(0.0052, 0.0056, 0.0064).mul(k).mul(end.sub(mid).div(h).atan().add(mid.div(h).atan())).div(h));
    }
    return sum.mul(power);
  });
  scene.fogNode = vec4(output.rgb.mul(0.985).add(airlight()), output.a);

  // Floor: one sheet of poured black resin. The table is cut out of it and differs only by its ring and its turning polish.
  const cloud = bakeTexture(engine.renderer, 1024, Fn(() => { const p = uv(); return vec4(pfbm(p, 3, 5, 0.55).mul(0.8).add(0.5), pfbm(p.add(0.31), 7, 4, 0.55).mul(0.9).add(0.5), pnoise(p.mul(vec2(180, 180)), float(180)).mul(0.6).add(0.5), pfbm(p.add(0.7), 2, 3, 0.4).mul(0.8).add(0.5)); })());
  const floor = new THREE.MeshPhysicalNodeMaterial({ specularIntensity: 0 }), flat = positionWorld.xz, spun = Fn(() => { const c = carYaw.cos(), s = carYaw.sin(); return vec2(flat.x.mul(c).sub(flat.y.mul(s)), flat.x.mul(s).add(flat.y.mul(c))); })();
  const onTable = smoothstep(TABLE + 0.01, TABLE, length(flat)), place = mix(flat, spun, onTable), big = texture(cloud, place.div(7.3)), small = texture(cloud, place.div(2.1).add(0.4));
  // The car is a soft box: nothing says "it stands there" like the dark under it.
  const under = Fn(() => { const q = spun.abs().sub(carHalf.sub(0.42)).toVar(), d = length(q.max(0)).add(q.x.max(q.y).min(0)).sub(0.42).toVar(); return mix(float(1), smoothstep(-0.55, 0.75, d).pow(1.4).mul(0.94).add(0.06), there); })();
  const joint = Fn(() => { const g = flat.div(vec2(3.25, 3.4)).add(0.5).fract().sub(0.5).abs().mul(vec2(3.25, 3.4)).toVar(); return smoothstep(0.003, 0.009, g.x.min(g.y)).max(onTable); })();
  floor.colorNode = mix(vec3(0.0145, 0.0152, 0.017), vec3(0.029, 0.0295, 0.031), big.r.mul(0.65).add(small.g.mul(0.35))).mul(onTable.mul(0.5).oneMinus()).mul(joint.mul(0.75).add(0.25)).mul(under);
  const gloss = mix(mix(float(0.17), float(0.34), big.g.mul(0.55).add(small.a.mul(0.45)).pow(1.4)), float(0.09).add(small.g.mul(0.05)), onTable);
  floor.roughnessNode = gloss.add(joint.oneMinus().mul(0.4)); floor.envNode = vec3(0);
  const wave = 1 / 512, lean = (a: any) => { const t = (o: any) => texture(cloud, a.add(o)); return vec2(t(vec2(wave, 0)).r.sub(t(vec2(-wave, 0)).r), t(vec2(0, wave)).a.sub(t(vec2(0, -wave)).a)); };
  const tilt = lean(place.div(5.2)).mul(mix(float(0.05), float(0.012), onTable)), normal = vec3(tilt.x, 1, tilt.y).normalize();
  floor.emissiveNode = mirror.at(gloss.mul(0.62), normal).mul(joint.mul(0.6).add(0.4)).mul(under.mul(0.35).add(0.65));
  put(new THREE.PlaneGeometry(HX * 2, HZ * 2).rotateX(-Math.PI / 2), floor, { shade: true });

  // The ring: brushed steel, engraved like the bezel of a watch, so that the slow turning can be seen.
  const table = new THREE.Group(), steel = new THREE.MeshPhysicalNodeMaterial({ metalness: 1, anisotropy: 0.6 }); scene.add(table); steel.envNode = probe.env().mul(0.2);
  const around = uv().x, mark = Fn(() => { const w = TABLE * Math.PI * 2, one = around.mul(360).fract().sub(0.5).abs().mul(w / 360), ten = around.mul(36).fract().sub(0.5).abs().mul(w / 36), v = uv().y; return smoothstep(0.0022, 0.0008, one).mul(smoothstep(0.62, 0.6, v)).max(smoothstep(0.0036, 0.0016, ten).mul(smoothstep(0.86, 0.84, v))).mul(smoothstep(0.2, 0.22, v)); })();
  const brush = texture(cloud, vec2(uv().y.mul(1.7), around.mul(3))).b;
  steel.colorNode = vec3(0.058, 0.058, 0.06).mul(brush.mul(0.3).add(0.8)).mul(mark.mul(0.82).oneMinus()); steel.roughnessNode = brush.mul(0.12).add(0.36).add(mark.mul(0.4));
  const lip = [[TABLE - 0.05, 0], [TABLE - 0.048, 0.009], [TABLE - 0.044, 0.012], [TABLE + 0.012, 0.012], [TABLE + 0.018, 0.009], [TABLE + 0.02, 0]].reverse().map(([x, y]) => new THREE.Vector2(x, y));
  const ring = new THREE.Mesh(new THREE.LatheGeometry(lip, 256), steel); ring.receiveShadow = true; table.add(ring);
  put(new THREE.RingGeometry(TABLE + 0.02, TABLE + 0.034, 200).rotateX(-Math.PI / 2).translate(0, 0.002, 0), new THREE.MeshBasicNodeMaterial({ color: '#000000' }), { fine: true });

  // The hall itself, dark: concrete ceiling on beams, a fluted wall behind, round columns.
  const plaster = new THREE.MeshStandardNodeMaterial({ roughness: 0.82 }), wall = positionWorld.xy.add(positionWorld.zy); plaster.envNode = vec3(0);
  plaster.colorNode = vec3(0.075, 0.074, 0.076).mul(texture(cloud, wall.div(4.7)).r.mul(0.7).add(0.62)).mul(texture(cloud, wall.div(1.1)).g.mul(0.3).add(0.85));
  const hall: THREE.BufferGeometry[] = [box(HX * 2 + 1, 0.3, HZ * 2 + 1, 0, TOP + 0.15, 0)]; for (let z = -HZ + 1.7; z < HZ; z += 3.4) hall.push(box(HX * 2, 0.42, 0.34, 0, TOP - 0.2, z));
  hall.push(box(0.4, TOP, HZ * 2, -HX - 0.2, TOP / 2, 0));
  const flutes: [number, number][] = []; const n = 116, w = (HX * 2) / n; for (let i = 0; i < n; i++) for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI; flutes.push([-HX + i * w + (1 - Math.cos(a)) * w * 0.5, HZ - Math.sin(a) * w * 0.52]); } flutes.push([HX, HZ]);
  const ribs = new THREE.BufferGeometry(), rp: number[] = [], rn: number[] = [], ri: number[] = [], ru: number[] = [];
  flutes.forEach(([x, z], i) => { const a = flutes[Math.max(0, i - 1)], b = flutes[Math.min(flutes.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; for (const y of [0, TOP]) { rp.push(x, y, z); rn.push(dz / l, 0, -dx / l); ru.push(0, 0); } if (i) { const k = i * 2; ri.push(k - 2, k - 1, k, k, k - 1, k + 1); } });
  ribs.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); ribs.setAttribute('normal', new THREE.Float32BufferAttribute(rn, 3)); ribs.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2)); ribs.setIndex(ri); const seen = plaster.clone(); seen.side = THREE.DoubleSide; seen.envNode = vec3(0);
  put(ribs, seen, { probe: true });
  const POSTS: [number, number][] = [[-9.9, -10.2], [-9.9, 0], [-9.9, 10.2], [9.9, -10.2], [9.9, 0], [9.9, 10.2]];
  for (const [x, z] of POSTS) hall.push(new THREE.CylinderGeometry(0.29, 0.29, TOP - 0.05, 48).translate(x, TOP / 2 + 0.05, z));
  put(mergeGeometries(hall.map((g) => g.toNonIndexed())), plaster, { probe: true, shade: true });
  const bronze = new THREE.MeshStandardNodeMaterial({ color: '#15130f', metalness: 0.85, roughness: 0.34 }), frame: THREE.BufferGeometry[] = POSTS.map(([x, z]) => new THREE.CylinderGeometry(0.3, 0.3, 0.07, 48).translate(x, 0.035, z));
  for (let i = 0; i <= 10; i++) frame.push(box(0.07, TOP, 0.16, -HX + i * 2.6, TOP / 2, -HZ)); for (let i = 1; i <= 13; i++) frame.push(box(0.16, TOP, 0.07, HX, TOP / 2, -HZ + i * (HZ * 2 / 13)));
  frame.push(box(HX * 2, 0.09, 0.12, 0, 0.045, -HZ), box(0.12, 0.09, HZ * 2, HX, 0.045, 0), box(HX * 2, 0.05, 0.1, 0, 3.7, -HZ), box(0.1, 0.05, HZ * 2, HX, 3.7, 0));

  // The light raft: five lines of tubes in slim housings, hung on rods.
  for (const x of LINES) { frame.push(box(0.2, 0.09, PIECES * PIECE + 0.1, x, RAFT + 0.06, 0)); for (const z of [-5.2, 0, 5.2]) frame.push(box(0.014, TOP - RAFT, 0.014, x, (TOP + RAFT) / 2, z)); }
  for (const z of [-5.2, 0, 5.2]) frame.push(box(LINES[4] * 2, 0.03, 0.05, 0, RAFT + 0.13, z));
  put(mergeGeometries(frame.map((g) => g.toNonIndexed())), bronze, { probe: false });
  const tubes = LINES.flatMap((x, l) => Array.from({ length: PIECES }, (_, p) => ({ x, z: (p - (PIECES - 1) / 2) * PIECE, delay: delayOf(l, p) })));
  const strip = (k: number, width: number, layer: number) => {
    const g = new THREE.BoxGeometry(width, 0.03, PIECE - 0.03); g.setAttribute('delay', new THREE.InstancedBufferAttribute(new Float32Array(tubes.map((t) => t.delay)), 1));
    const m = new THREE.MeshBasicNodeMaterial(), t = clock.sub(attribute('delay', 'float')); m.fog = false;
    // A lamp warms up: first a dull amber, then white, with a breath too much before it settles.
    m.colorNode = mix(vec3(1, 0.5, 0.2), vec3(1, 0.93, 0.84), smoothstep(0.05, 0.6, t)).mul(smoothstep(0, 0.7, t)).mul(smoothstep(0.5, 0.8, t).mul(smoothstep(1.5, 0.8, t)).mul(0.25).add(1)).mul(k);
    const mesh = new THREE.InstancedMesh(g, m, tubes.length), at = new THREE.Matrix4(); tubes.forEach((q, i) => mesh.setMatrixAt(i, at.makeTranslation(q.x, RAFT, q.z))); mesh.layers.set(layer); mesh.computeBoundingSphere(); scene.add(mesh);
  };
  strip(7, 0.13, LAYER.ALL); strip(15, 0.17, LAYER.PROBE);

  // The light wall: a softbox as long as two cars. It gives the flanks their slow gradient.
  const wash = Fn(() => { const p = uv().sub(0.5).mul(2); return smoothstep(1.02, 0.25, p.x.abs()).mul(smoothstep(-1.5, 0.5, p.y)).mul(smoothstep(1.6, 0.5, p.y)).mul(0.9).add(0.1); })(), woken = smoothstep(REVEAL - 1.6, REVEAL, clock);
  const sheet = new THREE.MeshBasicNodeMaterial(); sheet.fog = false; sheet.colorNode = vec3(1, 0.9, 0.78).mul(wash).mul(woken).mul(1.5);
  const sheets = new THREE.PlaneGeometry(14.6, 3.7).rotateY(Math.PI / 2).translate(-HX + 0.05, 2.3, 0); put(sheets, sheet).layers.set(LAYER.PROBE);
  const reed = new THREE.MeshBasicNodeMaterial(), across = uv().x.mul(14.6 / 0.05).fract().sub(0.5).mul(2); reed.fog = false;
  reed.colorNode = vec3(1, 0.86, 0.7).mul(wash.pow(1.5)).mul(woken).mul(across.mul(across).mul(-0.42).add(1).add(across.mul(0.16))).mul(0.4);
  put(sheets, reed); const lattice: THREE.BufferGeometry[] = []; for (let i = 0; i <= 10; i++) lattice.push(box(0.08, 3.8, 0.05, -HX + 0.09, 2.3, -7.3 + i * 1.46)); for (const y of [0.43, 4.17]) lattice.push(box(0.1, 0.07, 14.7, -HX + 0.09, y, 0));
  put(mergeGeometries(lattice), bronze);
  // Behind the camera hangs a large cool card, as on a film set: only paint and chrome can see it. Without it the grille would face a black window.
  const card = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), veil = Fn(() => { const p = uv().sub(0.5).abs().mul(2); return smoothstep(1, 0.2, p.x).mul(smoothstep(1, 0.3, p.y)); })(); card.fog = false; card.colorNode = vec3(0.86, 0.93, 1).mul(veil).mul(woken).mul(0.95);
  put(mergeGeometries([new THREE.PlaneGeometry(15, 2.9).translate(-1.5, 3.5, -HZ + 0.3), new THREE.PlaneGeometry(12, 1.7).rotateY(Math.PI / 2).translate(HX - 0.3, 4.1, 1)]), card).layers.set(LAYER.PROBE);
  // What chrome sees below its middle: the pool of light on the floor. The real floor cannot be drawn there, it is a mirror itself.
  const pool = new THREE.MeshBasicNodeMaterial(); pool.fog = false; pool.colorNode = vec3(0.23, 0.217, 0.205).mul(smoothstep(8.5, 2.2, length(positionWorld.xz)).pow(1.6).mul(smoothstep(1.1, 3.4, length(positionWorld.xz)).mul(0.94).add(0.06)).add(0.025)).mul(power);
  put(new THREE.PlaneGeometry(HX * 2, HZ * 2).rotateX(-Math.PI / 2).translate(0, -0.01, 0), pool).layers.set(LAYER.PROBE);

  // Outside: the house stands on a hill above the city. Its lights are far out of focus, so they are drawn as the discs a lens makes of them.
  const spots: { x: number; y: number; z: number; s: number; c: THREE.Color }[] = [], tint = ['#ffb877', '#ffc88f', '#ffdcb4', '#fff3e4', '#ffab66', '#e6edff', '#ffc27f', '#ffd9ac'];
  const spot = (x: number, y: number, z: number, k: number, c = r.pick(tint)) => { const d = Math.hypot(x, z); spots.push({ x, y, z, s: d * r.range(0.0042, 0.0066), c: col(c, k * Math.min(1, 260 / d) ** 0.4) }); };
  const turned = (u: number, v: number, a: number) => [u * Math.cos(a) - v * Math.sin(a), u * Math.sin(a) + v * Math.cos(a)];
  for (let i = 0; i < 2600; i++) {
    // Streets run in two directions; most lamps stand along them.
    const v = 90 + 1300 * r() ** 1.9, lane = Math.round(r.range(-14, 14)) * 74 + r.range(-3, 3), across = r.chance(0.35), [x, z] = turned(across ? r.range(-1000, 1000) : lane, across ? Math.round(v / 95) * 95 : v, -0.75 * Math.PI + 0.12);
    if (x > 60 || z < -60) spot(x, -34 + r.range(0, 7), z, r.range(0.25, 0.9) * (r.chance(0.07) ? 2 : 1), r.chance(0.05) ? r.pick(['#ff3a26', '#53e0a0', '#6fb4ff']) : undefined);
  }
  for (let i = 0; i < 20; i++) { const a = r.range(-0.15, Math.PI / 2 + 0.15), d = r.range(330, 700), x = Math.sin(a) * d, z = -Math.cos(a) * d, tall = r.range(16, 62), wide = r.range(9, 20), warm = r.pick(['#ffcf94', '#ffe6c8', '#dbe6ff', '#ffbf7a']); for (let y = 0; y < tall; y += 9) for (let q = -wide; q <= wide; q += 9) if (r.chance(0.42)) spot(x + Math.cos(a) * q, -30 + y, z + Math.sin(a) * q, r.range(0.16, 0.55), warm); if (r.chance(0.5)) spot(x, -24 + tall, z, 0.3, '#ff3a26'); }
  const disc = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), rr = length(uv().sub(0.5)).mul(2); disc.fog = false;
  disc.colorNode = instanceColor.mul(smoothstep(1, 0.88, rr)).mul(smoothstep(0.5, 0.95, rr).mul(0.4).add(0.72)).mul(0.5);
  const city = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), disc, spots.length), pose = new THREE.Object3D(); city.renderOrder = 1;
  spots.forEach((s, i) => { pose.position.set(s.x, s.y, s.z); pose.lookAt(0, 1.4, 0); pose.scale.setScalar(s.s); pose.updateMatrix(); city.setMatrixAt(i, pose.matrix); city.setColorAt(i, s.c); }); city.layers.enable(LAYER.PROBE); city.frustumCulled = false; scene.add(city);
  // Midtown, a mile off: soft dark towers with a few people still up. Far ones are drawn first and are closer in colour to the sky.
  const towers: { a: number; d: number; w: number; h: number; seed: number }[] = [];
  for (let i = 0; i < 150; i++) {
    // Three clusters: one behind each view the camera likes.
    const a = r.range(-0.4, 2.6), d = r.range(760, 1500), crowd = [0.42, 1.3, 2.1].reduce((s, c) => s + Math.exp(-(((a - c) / 0.18) ** 2)), 0), h = (r.range(40, 92) + crowd * r.range(30, 165)) * (d / 1100), w = r.range(26, 62), seed = r.range(0, 90);
    towers.push({ a, d, w, h, seed }); if (h > 120 && r.chance(0.6)) towers.push({ a, d: d + 1, w: w * r.range(0.4, 0.66), h: h * r.range(1.12, 1.34), seed: seed + 7 });
  }
  towers.sort((p, q) => q.d - p.d);
  const block = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), tower = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }); tower.fog = false;
  block.setAttribute('tower', new THREE.InstancedBufferAttribute(new Float32Array(towers.flatMap((t) => [t.w, t.h, t.seed, t.d])), 4));
  const own = attribute('tower', 'vec4'), dice = (p: any) => p.dot(vec2(12.9898, 78.233)).sin().mul(4375.85).fract(), metres = uv().mul(own.xy), grid = metres.div(vec2(7.5, 8.5)), cell = grid.floor(), chance = dice(cell.add(own.z)), late = dice(vec2(cell.y, own.z)), glow = smoothstep(0.62, 0.12, length(grid.fract().sub(0.5)));
  const people = glow.mul(chance.lessThan(late.lessThan(0.09).select(float(0.62), float(0.15))).select(float(1), float(0))).mul(dice(cell.add(own.z.add(3.7))).mul(0.8).add(0.25)), crown = smoothstep(26, 4, own.y.sub(metres.y)).mul(dice(vec2(own.z, 5.1)).greaterThan(0.72).select(float(1), float(0)));
  tower.colorNode = mix(vec3(0.0026, 0.0038, 0.0078), vec3(0.0078, 0.0098, 0.0165), smoothstep(760, 1500, own.w)).add(mix(vec3(1, 0.68, 0.36), vec3(0.72, 0.84, 1), dice(cell.add(own.z.mul(1.7))).pow(2.4)).mul(people).mul(0.058)).add(vec3(1, 0.72, 0.42).mul(crown).mul(0.012));
  tower.opacityNode = smoothstep(0, 4, metres.x.min(own.x.sub(metres.x))).mul(smoothstep(0, 5, own.y.sub(metres.y)));
  const skyline = new THREE.InstancedMesh(block, tower, towers.length); skyline.renderOrder = 0; skyline.frustumCulled = false; skyline.layers.enable(LAYER.PROBE);
  towers.forEach((t, i) => { pose.position.set(Math.sin(t.a) * t.d, -34, -Math.cos(t.a) * t.d); pose.rotation.set(0, -t.a, 0); pose.scale.set(t.w, t.h, 1); pose.updateMatrix(); skyline.setMatrixAt(i, pose.matrix); }); scene.add(skyline);
  const dome = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false }), up = positionWorld.sub(vec3(0, 1.4, 0)).normalize().y; dome.fog = false;
  dome.colorNode = mix(mix(vec3(0.0125, 0.0155, 0.0265), vec3(0.0018, 0.0032, 0.0084), smoothstep(-0.01, 0.24, up).pow(0.7)).add(vec3(0.021, 0.0105, 0.005).mul(smoothstep(0.05, 0, up))), vec3(0.0065, 0.006, 0.0075), smoothstep(-0.002, -0.05, up));
  const night = put(new THREE.SphereGeometry(1900, 48, 32), dome, { probe: true }); night.renderOrder = -1; night.frustumCulled = false;
  // The panes: at night they show the room as much as the city.
  const pane = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); pane.fog = false;
  // They must not show the card, which is not there; it hangs before the two glass walls. The light wall is brighter for the paint than for the eye, so it is taken back here.
  const { reflectVector: back } = TSL as any, tx = back.x.greaterThan(0).select(float(HX), float(-HX)).sub(positionWorld.x).div(back.x), tz = back.z.greaterThan(0).select(float(HZ), float(-HZ)).sub(positionWorld.z).div(back.z);
  pane.colorNode = mirrorOf(probe).mul(0.05).mul(tx.lessThan(tz).select(back.x.greaterThan(0).select(float(0), float(0.26)), back.z.lessThan(0).select(float(0), float(1))));
  put(mergeGeometries([new THREE.PlaneGeometry(HX * 2, TOP).translate(0, TOP / 2, -HZ + 0.02), new THREE.PlaneGeometry(HZ * 2, TOP).rotateY(-Math.PI / 2).translate(HX - 0.02, TOP / 2, 0)]), pane, { fine: true }).renderOrder = 2;

  // Lamps that go with the shining things. Three of them can throw the car's shadow.
  const lit: { light: ReturnType<typeof lamps.add>; power: number; from: number }[] = [], lamp = (spec: Parameters<typeof lamps.add>[0], from: number) => lit.push({ light: lamps.add(spec), power: spec.power, from });
  for (const [x, z, p, l] of [[0, -3.4, 34, 2], [-2.3, 1.2, 26, 1], [2.3, 4.2, 26, 3]]) lamp({ at: [x, RAFT - 0.05, z], color: '#ffe9d2', power: p, reach: 14, hero: true, cone: { to: [x * 0.6, 0, z * 0.9], angle: 1.12, soft: 1 } }, delayOf(l, 2));
  // One strong lamp leaves one hot blob on metal paint. A row of weak ones under the tubes melts into a band that runs along the body.
  for (const l of [1, 3]) for (let p = 0; p < PIECES; p++) lamp({ at: [LINES[l] * 1.15, RAFT - 0.05, (p - 2) * PIECE], color: '#ffe9d2', power: 20, reach: 10 }, delayOf(l, p));
  for (const [x, z] of POSTS) lamp({ at: [x * 0.945, TOP - 0.5, z], color: '#ffc98f', power: 26, reach: 7, cone: { to: [x * 0.975, 0, z], angle: 0.42, soft: 1 } }, 2.4 + Math.abs(z) * 0.06);
  for (let x = -10.4; x < 12; x += 5.2) lamp({ at: [x, TOP - 0.25, HZ - 0.75], color: '#ffbf80', power: 42, reach: 9, cone: { to: [x, 0, HZ - 0.12], angle: 0.75, soft: 1 } }, 3 + Math.abs(x) * 0.05);

  // Light that bounces: baked once with everything on, then dimmed together with the lamps.
  scene.updateMatrixWorld(true);
  const stone = new THREE.Color(0.075, 0.074, 0.076), shut = new THREE.Color(0.02, 0.02, 0.02), b = (x: number, y: number, z: number, w: number, h: number, d: number, color = stone, emissive?: THREE.Color): Bounce => ({ x, y, z, w, h, d, color, emissive });
  const boxes: Bounce[] = [b(0, -0.2, 0, HX * 2, 0.4, HZ * 2, shut), b(0, TOP + 0.2, 0, HX * 2, 0.4, HZ * 2), b(-HX - 0.2, TOP / 2, 0, 0.4, TOP, HZ * 2), b(0, TOP / 2, HZ + 0.1, HX * 2, TOP, 0.4), b(-HX + 0.1, 2.35, 0, 0.4, 3, 13, stone, col('#ffe6cc', 0.85)), b(0, 1.6, -HZ - 0.2, HX * 2, 2.4, 0.4, shut, col('#ffb070', 0.035)), b(HX + 0.2, 1.6, 0, 0.4, 2.4, HZ * 2, shut, col('#ffb070', 0.035)),
    ...POSTS.map(([x, z]) => b(x, TOP / 2, z, 0.5, TOP, 0.5)), ...LINES.map((x) => b(x, RAFT, 0, 0.4, 0.4, PIECES * PIECE, stone, col('#ffeedd', 2.1)))];
  const grids = await world.bake([{ center: [0, TOP / 2, 0], size: [HX * 2, TOP, HZ * 2], step: [1.7, 1.42], voxel: 0.4, priority: 0, rays: 192, bounces: 2 }], boxes, []);
  world.capture([0, 1.4, 0], 0.9);

  let car: CarModel | null = null, dirty = 3, since = REVEAL + 2, speed = 0, sharp = 7;
  const take = probe.update.bind(probe); probe.update = (at, all) => { if (dirty > 0 || all) { dirty--; take(at, all); } };
  const size = new THREE.Vector3(1.03, 1.37, 2.86), eye = new THREE.Vector3(), ahead = new THREE.Vector3();
  /** Metres from the lens to the car along the line of sight, or to its middle when that misses it. */
  const distance = (yaw: number) => {
    const c = world.camera, s = Math.sin(-yaw), k = Math.cos(-yaw); c.getWorldDirection(ahead); eye.copy(c.position);
    const px = eye.x * k + eye.z * s, pz = -eye.x * s + eye.z * k, dx = ahead.x * k + ahead.z * s, dz = -ahead.x * s + ahead.z * k, hit = [[px, dx, -size.x * 0.92, size.x * 0.92], [eye.y, ahead.y, 0.15, size.y * 0.9], [pz, dz, -size.z * 0.96, size.z * 0.96]]; let near = 0, far = 1e3;
    for (const [p, d, lo, hi] of hit) { const i = 1 / (Math.abs(d) < 1e-5 ? 1e-5 : d), a = (lo - p) * i, e = (hi - p) * i; near = Math.max(near, Math.min(a, e)); far = Math.min(far, Math.max(a, e)); }
    return near < far && near > 0 ? near : Math.max(0.6, -(eye.x * ahead.x + (eye.y - 0.7) * ahead.y + eye.z * ahead.z) - 0.8);
  };
  const dim = () => { clock.value = since; let sum = 0; for (const l of lit) { const on = smooth(l.from, l.from + 0.8, since); lamps.power(l.light, l.power * on); sum += on; } const all = smooth(0.4, REVEAL, since); power.value = 0.04 + 0.96 * all; for (const g of grids) (g as unknown as { intensity: number }).intensity = 0.03 + 0.97 * all; scene.environmentIntensity = 0.05 + 0.85 * all; void sum; };

  const garage: Garage = {
    world, spin: true, yaw: 0.0, autoFocus: true,
    setCar(model) {
      if (car) { table.remove(car.root); } const first = !car; car = model; table.add(model.root); probe.hide(model.root); world.clear(); dirty = 2; size.set(model.size.width / 2, model.size.height, model.size.length / 2); carHalf.value.set(size.x, size.z);
      // The model's origin lies midway between the axles; the table turns around the middle of the body.
      model.root.position.set(0, 0, model.size.length / 2 - model.size.frontOverhang - model.size.wheelbase / 2 > 0 ? -(model.size.length / 2 - model.size.frontOverhang - model.size.wheelbase / 2) : 0);
      there.value = 1; if (first) garage.reveal();
    },
    reveal() { since = 0; dim(); dirty = 2; },
    update(dt) {
      const step = Math.min(dt, 0.05), before = since; since = Math.min(REVEAL + 2, since + step); if (since !== before) { dim(); dirty = 2; }
      // Nobody can look at a wheel that walks away: the table waits while the camera is close.
      const c = world.camera.position; speed = damp(speed, garage.spin ? TURN * smooth(3.9, 5.4, Math.hypot(c.x, c.z)) : 0, 0.7, step); garage.yaw += speed * step; carYaw.value = garage.yaw; table.rotation.y = garage.yaw; car?.update?.(world.frame);
      if (garage.autoFocus) { const f = world.view.look.focus, d = distance(garage.yaw); sharp = damp(sharp, d, 0.12, step); f.at = sharp + clamp(sharp * 0.12, 0.05, 0.9); f.range = clamp(sharp * 2, 1.8, 16); }
    },
  };
  return garage;
}

/** The surroundings of the car as a flat pane reflects them. */
function mirrorOf(probe: Probe) {
  const { cubeTexture, reflectVector } = TSL as any;
  return cubeTexture(probe.target.texture, probe.bend(reflectVector)).level(1.3).rgb;
}
