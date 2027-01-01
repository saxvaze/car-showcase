import * as THREE from 'three/webgpu';
import { LAYER, type Bounce, type Frame, type Kit, type LampSpec, type Part } from '../../core/types';
import { BLOCKS, type Lot } from '../plan';
import { crown } from './crown';
import { build, facades } from './facade';
import { groundFloor, type Shine } from './ground';
import { FRONTS, MASSES, plotOf, SHOP_H, type Front } from './massing';
import { clock, facadeMaterial, farMaterial, shopMaterial } from './material';
import { Panes } from './panes';
import { drawNames, drawRooms, drawShops } from './pictures';
import { roof } from './roofs';
import { faceOf, Shape } from './shape';
import { rowhouse } from './stoops';
import { bakeSkins } from './textures';
import { hidden, type Seen } from './sight';

export { createSkyline } from './skyline';

/** Which piece of the city a plot is drawn with: a block, or a third of an outer row. */
const pieceOf = (l: Lot) => { const third = (v: number, a: number, b: number) => Math.min(2, Math.max(0, Math.floor(((v - a) / (b - a)) * 3))); return l.z < -246 ? 'n' + third(l.x, -230, 200) : l.z > 246 ? 's' + third(l.x, -230, 200) : l.x < -190 ? 'w' + third(l.z, -250, 250) : `${Math.floor((l.x + 180) / 120)}${Math.floor((l.z + 240) / 120)}`; };

/** Metres from which sills, stairs and door handles are no longer drawn. */
const FINE_REACH = 125;
/** Real lamps the buildings may use; the whole city has 1024. */
const LAMP_LIMIT = 400;

export async function createBuildings(kit: Kit): Promise<Part> {
  const root = new THREE.Group(), fineQ = kit.quality === 'low' ? 256 : 512; root.name = 'buildings';
  let last = performance.now(); const breathe = async () => { if (performance.now() - last > 14) { await new Promise((r) => setTimeout(r)); last = performance.now(); } };
  const skins = await bakeSkins(kit.renderer, fineQ), pics = { shops: await drawShops(kit.quality === 'low' || kit.quality === 'medium' ? 0.5 : 1), rooms: await drawRooms(), names: await drawNames(kit.quality === 'low' || kit.quality === 'medium' ? 0.5 : 0.75) };
  const facade = facadeMaterial(skins, pics), glass = shopMaterial(pics), mains = new Map<string, Shape>(), fines = new Map<string, Shape>(), panes = new Map<string, Panes>(), spans = new Map<string, Seen>(), far = new Shape(), shine: Shine = { lamps: [], bounce: [] }, bounce: Bounce[] = [];
  const get = <T>(map: Map<string, T>, key: string, make: () => T) => { let v = map.get(key); if (!v) map.set(key, (v = make())); return v; };
  const fronts = new Map<string, Front[]>(); for (const f of FRONTS) get(fronts, f.lot + f.side, () => []).push(f);

  for (const m of MASSES) {
    const l = m.lot, piece = pieceOf(l), main = get(mains, piece, () => new Shape()), plot = plotOf(l);
    const b = build(m, main, far, (side) => get(fines, piece + side, () => new Shape()));
    for (const side of l.faces) { const f = faceOf(plot, side), s = get(spans, piece + side, () => ({ x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity, nx: f.nx, nz: f.nz })); const ex = f.x + f.tx * f.len, ez = f.z + f.tz * f.len; s.x0 = Math.min(s.x0, f.x, ex); s.x1 = Math.max(s.x1, f.x, ex); s.z0 = Math.min(s.z0, f.z, ez); s.z1 = Math.max(s.z1, f.z, ez); }
    if (l.district === 'stoops') { rowhouse(b, shine); facades(b, true); }
    else {
      facades(b);
      for (const side of l.faces) {
        const list = fronts.get(l.id + side) ?? [], f = faceOf(plot, side); groundFloor(b, side, list, get(panes, piece + side, () => new Panes()), shine);
        far.brush = b.wall; far.flat(f, 0, f.len, 0, m.base, -0.03);
        for (const q of list) if (q.lit) { const tall = q.kind === 'lobby'; far.glowing([1, 0.72, 0.42], tall ? 0.8 : 1.05, () => far.flat(f, q.u0 + 0.35, q.u1 - 0.35, 0.6, tall ? 7 : SHOP_H - 1.4, 0)); }
      }
    }
    if (l.landmark === 'crown') crown(b);
    roof(b);
    const w = b.wall.tint, lit = b.share * b.power * 0.16; for (const t of m.tiers) bounce.push({ x: (t.x0 + t.x1) / 2, y: (t.y0 + t.y1) / 2, z: (t.z0 + t.z1) / 2, w: t.x1 - t.x0, h: t.y1 - t.y0, d: t.z1 - t.z0, color: new THREE.Color(Math.min(0.5, w[0] * 1.1 + 0.02), w[1] + 0.015, w[2] * 0.95 + 0.01), emissive: l.district === 'stoops' ? undefined : new THREE.Color(lit, lit * 0.72, lit * 0.45) });
    await breathe();
  }

  const place = (g: THREE.BufferGeometry | null, m: THREE.Material, name: string) => { if (!g) return null; const o = new THREE.Mesh(g, m); o.name = name; o.matrixAutoUpdate = false; root.add(o); return o; };
  const near: { mesh: THREE.Mesh; span: Seen; reach: number }[] = [];
  for (const [k, s] of mains) { place(s.geometry(), facade, 'walls ' + k); await breathe(); }
  for (const [k, s] of fines) { const o = place(s.geometry(), facade, 'trim ' + k); if (o) { o.layers.set(LAYER.FINE); near.push({ mesh: o, span: spans.get(k)!, reach: FINE_REACH }); } await breathe(); }
  for (const [k, s] of panes) { const o = place(s.geometry(), glass, 'shops ' + k); if (o) near.push({ mesh: o, span: spans.get(k)!, reach: 1e9 }); }
  // The car's paint sees one cheap copy of the whole city.
  const copy = place(far.geometry(), farMaterial({ street: true }), 'city for reflections')!; copy.layers.set(LAYER.PROBE);
  for (const s of thin(shine.lamps)) kit.lamps.add(s);
  bounce.push(...shine.bounce);

  const walls = BLOCKS.filter((b) => b.kind === 'lots').map((b) => b.inner);
  const was = new THREE.Vector3(Infinity);
  return { object: root, bounce, update(f: Frame) { clock.value = f.t; if (was.distanceToSquared(f.eye) < 0.01) return; was.copy(f.eye); for (const n of near) n.mesh.visible = !hidden(f.eye, n.span, n.reach, walls); } };
}

/** At most one lamp every few metres: the nearest two melt into a stronger one between them, until the city can afford them all. */
function thin(all: LampSpec[]): LampSpec[] {
  let list = all.slice(), gap = 5;
  while (list.length > LAMP_LIMIT && gap < 16) {
    const out: LampSpec[] = [], cells = new Map<string, LampSpec[]>(); gap += 1;
    for (const l of list) {
      const i = Math.floor(l.at[0] / 16), j = Math.floor(l.at[2] / 16); let mate: LampSpec | undefined;
      for (let a = -1; a < 2 && !mate; a++) for (let b = -1; b < 2 && !mate; b++) mate = cells.get(`${i + a},${j + b}`)?.find((o) => Math.hypot(o.at[0] - l.at[0], o.at[2] - l.at[2]) < gap && (Math.abs(o.at[0] - l.at[0]) < 0.1 || Math.abs(o.at[2] - l.at[2]) < 0.1) && !!o.cone && !!l.cone);
      if (mate) { const p = mate.power, q = l.power, k = q / (p + q), mix = (a: readonly number[], b: readonly number[]) => a.map((v, n) => v + (b[n] - v) * k) as [number, number, number]; mate.at = mix(mate.at, l.at); mate.cone = { ...mate.cone!, to: mix(mate.cone!.to, l.cone!.to) }; mate.power = (p + q) * 0.72; mate.reach = Math.min(10, Math.max(mate.reach, l.reach) + 0.7); mate.color = new THREE.Color(mate.color).lerp(new THREE.Color(l.color), k); continue; }
      const copy = { ...l }, key = `${i},${j}`; out.push(copy); if (!cells.has(key)) cells.set(key, []); cells.get(key)!.push(copy);
    }
    list = out;
  }
  return list;
}
