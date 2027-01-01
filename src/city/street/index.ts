import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from '../../core/bake';
import { rng } from '../../core/math';
import { type Bounce, type Frame, type Kit, LAYER, type Part } from '../../core/types';
import { AVENUES, BLOCKS, KERB, LAMPS, NODES, STREETS } from '../plan';
import { halos, Steam, type Halo } from './air';
import { avenueLamp, furniture, lensSpots, oldLamp, scaffold, shelter, signalPost } from './furniture';
import { createGround } from './ground';
import { headOf, isLow, paveY, POSTS, SCAFFOLDS, THIN, THINGS, TREES, VENTS } from './layout';
import { createPlaza } from './plaza';
import { makePrints } from './prints';
import { Pieces, propsMaterial } from './props';
import { createRail } from './rail';
import { createRiver } from './river';
import { Heap, sculpt, type Shape } from './sculpt';
import { KINDS, lensOn } from './signals';
import { groundMaps } from './tar';
import { Trees } from './trees';
import { Topple } from './topple';
const { attribute, int, ivec2, mix, float, texture, textureLoad, uv, vec3, vec4 } = TSL as any;

/** The L, so that the sound can follow it: `z` is the middle of the train, `on` whether any of it is on the map. */
export const train = { z: -1e4, on: false };

const breathe = () => new Promise((r) => setTimeout(r)), GOLD = '#ffd3a1', SODIUM = '#ff9a45', OLD = '#ffc183';

export async function createStreet(kit: Kit): Promise<Part> {
  const object = new THREE.Group(), bounce: Bounce[] = [], halo: Halo[] = [], vents = [...VENTS], r = rng(1959); object.name = 'street';
  const maps = groundMaps(kit.renderer), prints = makePrints(), at = prints.at; await breathe();
  object.add(createGround(kit, maps)); await breathe();
  for (const b of BLOCKS) bounce.push({ x: (b.kerb.x0 + b.kerb.x1) / 2, y: KERB - 1, z: (b.kerb.z0 + b.kerb.z1) / 2, w: b.kerb.x1 - b.kerb.x0, h: 2, d: b.kerb.z1 - b.kerb.z0, color: new THREE.Color(0.2, 0.19, 0.175) });

  const pieces = new Pieces(), trees = new Trees(), props = propsMaterial(prints, maps), color = (c: string, k: number) => new THREE.Color(c).multiplyScalar(k);

  // ---- street lamps ----
  const posts = { gold: avenueLamp(GOLD, 17), sodium: avenueLamp(SODIUM, 14), low: avenueLamp(SODIUM, 14, 2.8), crook: oldLamp(OLD, 11, false), twin: oldLamp(OLD, 11, true) };
  const heads = new Map<object, number>(); // their light is handed to a shadow lamp when the car is near, so we remember how strong they are
  for (const l of LAMPS) {
    const h = headOf(l), low = isLow(l), sodium = low || r.chance(0.3), twin = !l.avenue && Math.abs(l.z - STREETS[1].at) < 9, dx = -Math.sin(l.yaw), dz = -Math.cos(l.yaw); pieces.put(l.avenue ? (low ? posts.low : sodium ? posts.sodium : posts.gold) : twin ? posts.twin : posts.crook, l.x, KERB, l.z, l.yaw);
    const c = l.avenue ? (sodium ? SODIUM : GOLD) : OLD, power = l.avenue ? (low ? 300 : 600) : 300; heads.set(kit.lamps.add({ at: [h.x, h.y + KERB - 0.12, h.z], color: c, power, reach: l.avenue ? 30 : 20, hero: true, cone: { to: [h.x + dx * 1.1, 0, h.z + dz * 1.1], angle: l.avenue ? 1.24 : 1.32, soft: 0.62 } }), power);
    halo.push({ x: h.x, y: h.y + KERB - 0.06, z: h.z, size: l.avenue ? 2.5 : 1.8, color: color(c, l.avenue ? 0.85 : 0.6), beam: l.avenue ? h.y : undefined });
    // The old lanterns shine all round, up into the leaves as well.
    if (!l.avenue) kit.lamps.add({ at: [h.x, h.y + KERB - 0.05, h.z], color: OLD, power: 90, reach: 12 });
    if (twin) { const bx = l.x - dx * 1.25, bz = l.z - dz * 1.25; kit.lamps.add({ at: [bx, h.y + KERB, bz], color: OLD, power: 90, reach: 12 }); halo.push({ x: bx, y: h.y + KERB, z: bz, size: 1.6, color: color(OLD, 0.55) }); }
  }
  // ---- crossings ----
  const lenses = new Heap(), arms = new Map<string, Shape>(), signalLamps: { light: ReturnType<Kit['lamps']['add']>; node: number; av: boolean }[] = [];
  for (const p of POSTS) {
    const av = p.serves === 'n' || p.serves === 's', node = NODES.indexOf(p.node), arm = av ? 6.7 : 5.2, end = p.node.arms.length < 4 && !p.node.arms.includes(p.serves), key = `${p.node.col},${p.node.row},${av},${end}`;
    let shape = arms.get(key); if (!shape) arms.set(key, (shape = signalPost({ avenue: at['name:' + AVENUES[p.node.col].id], street: at['name:' + STREETS[p.node.row].id], arm, armIsAvenue: av, oneway: end && p.node.arms.length < 4 && r.chance(0.5) ? at['oneway:right'] : undefined })));
    pieces.put(shape, p.x, KERB, p.z, p.yaw);
    const spots = lensSpots(arm, av ? 'av' : 'st'), one = sculpt((s) => { for (const l of spots) s.use({ c: l.print === 'hand' ? [1, 0.2, 0.05] : l.print === 'man' ? [0.95, 0.97, 1] : ([[1, 0.06, 0.03], [1, 0.5, 0.05], [0.08, 1, 0.55]] as const)[l.kind % 3], r: (node + 0.5) / 255, m: (l.kind + 0.5) / 255 }).at(l.x, l.y, l.z, (q) => q.at(0, 0, 0, (f) => f.print(l.size, l.size, at[l.print]), { y: Math.PI }), { y: l.yaw }); }); lenses.put(one, p.x, KERB, p.z, p.yaw);
    // A small coloured light in front of the outermost signal, so the wet road answers.
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw), lx = -0.55, lz = -arm + 0.12; signalLamps.push({ light: kit.lamps.add({ at: [p.x + lx * c + lz * s, 4.9, p.z + lz * c - lx * s], color: '#ff2a18', power: 24, reach: 12 }), node, av });
  }
  await breathe();

  // ---- everything on the pavement ----
  const things = furniture(at), glass = new Heap(), small = new Set(['hydrant', 'meter', 'news', 'rack', 'callbox', 'regs', 'bags', 'cone', 'bin', 'bollard', 'guard']), topple = new Topple(); let poster = 0;
  for (const t of THINGS) {
    const y = KERB, near = (dx: number, dz: number) => { const c = Math.cos(t.yaw), s = Math.sin(t.yaw); return [t.x + dx * c + dz * s, t.z + dz * c - dx * s] as const; };
    if (t.kind === 'tree') { trees.put(pieces, t.x, y, t.z, t.seed); if (Math.abs(t.z - STREETS[4].at) < 9) pieces.put(things.guard[0], t.x, y, t.z, t.yaw, { fine: true }); continue; }
    if (t.kind === 'shelter') { const s = shelter(at, poster++), [px, pz] = near(3.1, 0), [qx, qz] = near(0.8, 0); pieces.put(s.frame, t.x, y, t.z, t.yaw); glass.put(s.glass, t.x, y, t.z, t.yaw); kit.lamps.add({ at: [px, 1.5, pz], color: '#ffe3bd', power: 7, reach: 10 }); kit.lamps.add({ at: [qx, 1.4, qz], color: '#ffe3bd', power: 6, reach: 6 }); continue; }
    const kinds = things[t.kind], place = pieces.put(kinds[t.seed % kinds.length], t.x, y, t.z, t.yaw + (t.kind === 'cone' ? t.seed : t.kind === 'barrier' ? 0.1 * Math.sin(t.seed) : 0), { fine: small.has(t.kind) }); if (place && THIN[t.kind]) topple.add(t, place);
    if (t.kind === 'cart') { const [lx, lz] = near(0.46, -0.9); kit.lamps.add({ at: [lx, 1.75, lz], color: '#ffbf72', power: 48, reach: 9 }); const [mx, mz] = near(0.2, 1.0); kit.lamps.add({ at: [mx, 2, mz], color: '#ffbf72', power: 36, reach: 8 }); halo.push({ x: lx, y: 1.75, z: lz, size: 1.1, color: color('#ffb060', 0.35) }); const [sx, sz] = near(-0.55, 0); vents.push({ x: sx, y: 1.7, z: sz, strength: 0.28, seed: t.seed }); }
    if (t.kind === 'barrier') halo.push({ x: near(0.75, 0)[0], y: 1.45, z: near(0.75, 0)[1], size: 0.7, color: color('#ff9a20', 0.5) });
  }
  for (const s of SCAFFOLDS) { const e = s.edge, len = s.to - s.from, ns = e.along === 'x', yaw = e.yaw, flip = e.side === 's' || e.side === 'w', start = flip ? s.to : s.from; pieces.put(scaffold(len, e.pave, at), ns ? start : e.at, KERB, ns ? e.at : start, yaw); const n = Math.round(len / 2.5); for (let i = 1; i < n; i += 2) { const a = s.from + (i / n) * len, d = e.pave / 2, dx = Math.sin(yaw) * d, dz = Math.cos(yaw) * d; kit.lamps.add({ at: [ns ? a : e.at + dx, 2.7, ns ? e.at + dz : a], color: '#ffd9a4', power: 26, reach: 7 }); } }
  await breathe();

  const rail = createRail(kit, pieces, props, prints, halo, bounce); object.add(rail.object); await breathe();
  createPlaza(kit, pieces, trees, prints, halo, bounce); object.add(createRiver(kit, pieces, trees, maps, halo)); await breathe();
  const stand = new THREE.Group(); stand.name = 'furniture'; object.add(stand); pieces.build(props, stand); await breathe(); trees.build(stand, kit.quality === 'low' ? 0.6 : 1);
  const street = TREES.filter((t) => Math.abs(t.z - STREETS[4].at) < 9), dirs = (yaw: number) => [-Math.sin(yaw), -Math.cos(yaw)] as const;
  trees.litter(stand, TREES.flatMap((t) => { const [dx, dz] = dirs(t.yaw), many = Math.abs(t.z - STREETS[4].at) < 9; return [{ x: t.x, z: t.z, reach: 2.4, n: many ? 34 : 16, y: (x: number, z: number) => ((x - t.x) * dx + (z - t.z) * dz > 0.85 ? 0.002 : paveY(x, z)) }, { x: t.x + dx * 1.35, z: t.z + dz * 1.35, reach: 0.85, n: many ? 26 : 10, y: (x: number, z: number) => ((x - t.x) * dx + (z - t.z) * dz > 0.85 ? 0.002 : KERB) }]; }), street.filter((_, i) => i % 2 === 0));

  // ---- lenses: one mesh for every signal in the city, told what is lit by a tiny picture ----
  const state = new Uint8Array(NODES.length * KINDS), board = new THREE.DataTexture(state, NODES.length, KINDS, THREE.RedFormat, THREE.UnsignedByteType), lens = new THREE.MeshBasicNodeMaterial() as N, tint = attribute('tint', 'vec4'), who = attribute('surf', 'vec4'); board.minFilter = board.magFilter = THREE.NearestFilter; board.unpackAlignment = 1;
  const on = textureLoad(board, ivec2(int(who.x.mul(255)), int(who.y.mul(255))), int(0)).r.toVarying(), shape = texture(prints.texture, uv()).r; lens.colorNode = vec4(tint.rgb.mul(tint.rgb).mul(shape).mul(mix(float(0.018), float(6.5), on)).add(vec3(0.004)), 1); lens.alphaTestNode = null; lens.transparent = false;
  const hand = who.y.mul(255).greaterThan(6); lens.depthWrite = false; lens.transparent = true; lens.blending = THREE.AdditiveBlending; void hand; const lensMesh = new THREE.Mesh(lenses.build(), lens); lensMesh.name = 'signals'; object.add(lensMesh);

  if (!glass.empty) { const m = new THREE.MeshStandardNodeMaterial({ color: '#0c1211', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }); const g = new THREE.Mesh(glass.build(), m); g.name = 'glass'; g.layers.set(LAYER.FINE); g.renderOrder = 3; object.add(g); }
  const vapour = new Steam(vents, maps, kit, heads); object.add(halos(halo), vapour.mesh); await breathe();

  let shown = -1; const last = signalLamps.map(() => ''), hues: Record<string, THREE.Color> = { red: new THREE.Color('#ff2010'), amber: new THREE.Color('#ffa01e'), green: new THREE.Color('#28f09a') };
  const update = (f: Frame) => {
    const tick = Math.floor(f.t * 10);
    if (tick !== shown) {
      shown = tick; for (const [i, n] of NODES.entries()) for (let k = 0; k < KINDS; k++) state[k * NODES.length + i] = lensOn(k, n, f.t) * 255; board.needsUpdate = true;
      signalLamps.forEach((l, i) => { const o = l.av ? 0 : 3, k = state[(o + 2) * NODES.length + l.node] ? 'green' : state[(o + 1) * NODES.length + l.node] ? 'amber' : 'red'; if (last[i] !== k) { last[i] = k; l.light.color.copy(hues[k]); } });
    }
    topple.update(f.dt); rail.update(f, train); pieces.see(f.eye, f.focus); vapour.update(f);
  };
  return { object, bounce, update };
}
