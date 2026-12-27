import { rng } from '../../core/math';
import { AVENUES, LOTS, STREETS, type Lot, type Side } from '../plan';
import { NAMES } from './names';
import type { Box } from './shape';

/** The rules of the city's shape, without graphics: how plots become stepped volumes, what hides what, which shop is where. */

export interface Tier extends Box { y0: number; y1: number }
export interface Mass { lot: Lot; tiers: Tier[]; /** Height of the ground zone: shops, or a tall lobby. */ base: number; /** How high each side is hidden by the house next door (0 on the street). */ cover: Record<Side, number>; tall: boolean }

export const SHOP_H = 4.6;
const SIDES: Side[] = ['n', 's', 'e', 'w'];
export const plotOf = (l: Lot): Box => ({ x0: l.x - l.w / 2, x1: l.x + l.w / 2, z0: l.z - l.d / 2, z1: l.z + l.d / 2 });
const inset = (b: Box, x: number, z: number): Box => ({ x0: b.x0 + x, x1: b.x1 - x, z0: b.z0 + z, z1: b.z1 - z });

function tiersOf(l: Lot): Tier[] {
  const r = rng(l.seed ^ 0x51ab), plot = plotOf(l), small = Math.min(l.w, l.d), out: Tier[] = []; let box: Box = plot, y = 0;
  // A step back takes a share of the narrow side, never more than leaves a building worth the name.
  const step = (to: number, k: number) => { out.push({ ...box, y0: y, y1: to }); y = to; box = inset(box, Math.min((box.x1 - box.x0) * 0.24, small * k), Math.min((box.z1 - box.z0) * 0.24, small * k)); };
  if (l.landmark === 'crown') { step(58, 0.085); step(118, 0.075); step(168, 0.07); step(196, 0.1); out.push({ ...box, y0: y, y1: l.h - 26 }); return out; }
  if (l.style === 'deco' && l.h > 62) { const a = Math.min(74, l.h * r.range(0.46, 0.58)); step(a, 0.095); step(a + (l.h - a) * r.range(0.46, 0.6), 0.085); if (l.h > 95) step(l.h - (l.h - y) * 0.36, 0.1); out.push({ ...box, y0: y, y1: l.h }); return out; }
  if (l.h > 80) {
    if (r.chance(0.5)) step(l.style === 'glass' ? r.range(15, 26) : r.range(58, 76), 0.1);
    step(l.h - r.range(5, 8), 0.12); out.push({ ...box, y0: y, y1: l.h }); return out;
  }
  if (l.h > 46 && l.style !== 'castiron') { step(l.h * r.range(0.72, 0.84), 0.12); out.push({ ...box, y0: y, y1: l.h }); return out; }
  return [{ ...plot, y0: 0, y1: l.h }];
}

/** How high a side is hidden: the lowest first step of the houses that touch it, 0 where any part of it is free. */
function coverOf(l: Lot, side: Side, first: Map<number, Tier>): number {
  if (l.faces.includes(side)) return 0;
  const p = plotOf(l), ns = side === 'n' || side === 's', edge = side === 'n' ? p.z0 : side === 's' ? p.z1 : side === 'w' ? p.x0 : p.x1, a0 = ns ? p.x0 : p.z0, a1 = ns ? p.x1 : p.z1;
  let hidden = 0, low = Infinity;
  for (const o of LOTS) {
    if (o === l) continue; const q = first.get(o.id)!, other = side === 'n' ? q.z1 : side === 's' ? q.z0 : side === 'w' ? q.x1 : q.x0; if (Math.abs(other - edge) > 0.05) continue;
    const s = Math.min(a1, ns ? q.x1 : q.z1) - Math.max(a0, ns ? q.x0 : q.z0); if (s > 0.05) { hidden += s; low = Math.min(low, q.y1); }
  }
  return hidden > (a1 - a0) - 0.6 ? low : 0;
}

export const MASSES: Mass[] = (() => {
  const tiers = new Map(LOTS.map((l) => [l.id, tiersOf(l)])), first = new Map([...tiers].map(([id, t]) => [id, t[0]]));
  return LOTS.map((lot) => {
    const tall = lot.h > 80 && lot.faces.length > 0;
    return { lot, tiers: tiers.get(lot.id)!, tall, base: lot.district === 'stoops' ? 0 : tall ? 9.2 : SHOP_H, cover: Object.fromEntries(SIDES.map((s) => [s, coverOf(lot, s, first)])) as Record<Side, number> };
  });
})();

export const SHOPS = ['diner', 'bodega', 'bar', 'barber', 'records', 'florist', 'books', 'jeweler', 'pharmacy', 'pizza', 'cleaner', 'hotel', 'bank', 'gallery'] as const;
export type ShopKind = (typeof SHOPS)[number];
/** What is written over the doors. One kind has several names, so a street never says the same thing twice in a row. */
/** One unit of a ground floor. `u0`..`u1` are metres from the left end of that side of the plot, seen from the street. */
export interface Front { lot: number; side: Side; u0: number; u1: number; kind: ShopKind | 'lobby' | 'closed' | 'service'; name: number; seed: number; lit: boolean }

/** Which trades a street has. */
const TRADES: Record<string, ShopKind[]> = {
  towers: ['bank', 'gallery', 'jeweler', 'hotel', 'diner', 'books'], theatre: ['bar', 'diner', 'pizza', 'hotel', 'records', 'bodega'], square: ['diner', 'records', 'jeweler', 'pizza', 'pharmacy', 'bar'],
  midtown: ['bodega', 'florist', 'books', 'barber', 'pharmacy', 'cleaner', 'diner', 'bar', 'jeweler', 'gallery'], underline: ['bodega', 'bar', 'pizza', 'cleaner', 'barber', 'records', 'diner'], edge: ['bodega', 'cleaner', 'pharmacy', 'bar'], stoops: ['bodega'],
};

/** The road a side of a plot looks at. */
export const roadOf = (l: Lot, side: Side): string => { const av = side === 'e' || side === 'w', at = av ? l.x + (side === 'e' ? 1 : -1) * (l.w / 2 + 15) : l.z + (side === 's' ? 1 : -1) * (l.d / 2 + 10); return (av ? AVENUES : STREETS).reduce((a, b) => (Math.abs(b.at - at) < Math.abs(a.at - at) ? b : a)).id; };

/** Hands out names: none twice on a road, no trade twice in a row, and only a few hotels and banks on each. */
class Register {
  private used = new Map<string, Set<number>>(); private recent = new Map<string, ShopKind[]>();
  pick(road: string, trades: ShopKind[], r: () => number, corner: number[]): number {
    const used = this.used.get(road) ?? new Set<number>(), recent = this.recent.get(road) ?? []; this.used.set(road, used); this.recent.set(road, recent);
    const left = new Map<ShopKind, number[]>(); NAMES.forEach((n, i) => { if (!used.has(i) && !corner.includes(i)) left.set(n.shop, [...(left.get(n.shop) ?? []), i]); });
    const count = (k: ShopKind) => [...used].filter((i) => NAMES[i].shop === k).length, weight = (k: ShopKind) => ((k === 'hotel' || k === 'bank') && count(k) > 2 ? 0 : (left.get(k)?.length ?? 0) * (trades.includes(k) ? 3 : k === 'hotel' || k === 'bank' ? 0 : 0.35));
    let kinds = SHOPS.filter((k) => weight(k) > 0 && !recent.slice(-2).includes(k)); if (!kinds.length) kinds = SHOPS.filter((k) => weight(k) > 0); if (!kinds.length) return -1;
    let q = r() * kinds.reduce((a, k) => a + weight(k), 0), kind = kinds[0]; for (const k of kinds) { kind = k; q -= weight(k); if (q <= 0) break; }
    const all = left.get(kind)!, name = all[Math.min(all.length - 1, Math.floor(r() * all.length))]; used.add(name); recent.push(kind); return name;
  }
}

export const FRONTS: Front[] = (() => {
  const out: Front[] = [], register = new Register(), gone: { front: Front; road: string; trades: ShopKind[]; r: () => number }[] = [];
  for (const m of MASSES) {
    const l = m.lot; if (l.district === 'stoops') continue;
    const main = [...l.faces].sort((a, b) => (a === 'n' || a === 's' ? l.w : l.d) - (b === 'n' || b === 's' ? l.w : l.d)).pop();
    for (const side of l.faces) {
      const r = rng(l.seed ^ (side.charCodeAt(0) * 7919)), len = side === 'n' || side === 's' ? l.w : l.d, spans: { u0: number; u1: number; lobby: boolean }[] = [];
      const shops = (a: number, b: number) => { if (b - a < 3.2) return; const n = Math.max(1, Math.round((b - a) / 6.6)), s = (b - a) / n; for (let i = 0; i < n; i++) spans.push({ u0: a + i * s, u1: a + (i + 1) * s, lobby: false }); };
      if (m.tall && side === main) { const w = Math.min(len, Math.max(8, Math.min(13, len * 0.42))), a = len < 21 ? 0 : (len - w) / 2; if (len < 21) { spans.push({ u0: 0, u1: w, lobby: true }); shops(w, len); } else { shops(0, a); spans.push({ u0: a, u1: a + w, lobby: true }); shops(a + w, len); } }
      else shops(0, len);
      for (const s of spans) {
        const seed = r.int(1, 1e9); if (s.lobby) { out.push({ lot: l.id, side, u0: s.u0, u1: s.u1, kind: 'lobby', name: -1, seed, lit: true }); continue; }
        const x = r(), quiet = l.district === 'underline' || l.district === 'edge' ? 0.3 : l.district === 'midtown' ? 0.2 : 0.09;
        const trades = TRADES[l.district], road = roadOf(l, side);
        if (x < quiet) { const front: Front = { lot: l.id, side, u0: s.u0, u1: s.u1, kind: r.chance(0.72) ? 'closed' : 'service', name: -1, seed, lit: false }; out.push(front); if (front.kind === 'closed') gone.push({ front, road, trades, r }); continue; }
        const name = register.pick(road, trades, r, out.filter((o) => o.lot === l.id).map((o) => o.name)); out.push({ lot: l.id, side, u0: s.u0, u1: s.u1, kind: name < 0 ? 'closed' : NAMES[name].shop, name, seed, lit: name >= 0 });
      }
    }
  }
  // Shops that have closed take what is left; some boards are simply blank.
  for (const g of gone) if (g.r() < 0.8) g.front.name = register.pick(g.road, g.trades, g.r, out.filter((o) => o.lot === g.front.lot).map((o) => o.name));
  return out;
})();
