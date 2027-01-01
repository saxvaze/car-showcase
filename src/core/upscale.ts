import TAAUNode from 'three/addons/tsl/display/TAAUNode.js';
// @ts-expect-error three ships no types for these three helpers
import { clipAABB, flickerReduction, sampleCurrentDepth } from 'three/addons/tsl/utils/TAAUtils.js';
import * as TSL from 'three/tsl';
import type { N } from './bake';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { float, Fn, ivec2, max, mix, safeHalfFloat, smoothstep, uv, vec2, vec4 } = TSL as any;

/** Share of the new frame in the picture: where nothing moves, and where the picture moves. Less is calmer, more is fresher. */
const NEW = { still: 0.04, moving: 0.1 };
/** How far an old colour may lie outside of what its surroundings show now, in standard deviations. */
const LEEWAY = { still: 1.25, moving: 1.1 };

/** Reads the last picture between its points with a filter that keeps edges (Catmull-Rom). The usual soft one blurs a little in every frame, and a moving picture goes through it dozens of times. */
const sharply = (map: N, at: N): N => {
  const size = vec2(map.size()).toConst(), p = at.mul(size).toConst(), mid = p.sub(0.5).floor().add(0.5).toConst(), f = p.sub(mid).toConst(), f2 = f.mul(f).toConst(), f3 = f2.mul(f).toConst();
  const w0 = f2.sub(f.add(f3).mul(0.5)).toConst(), w3 = f3.sub(f2).mul(0.5).toConst(), w2 = f.mul(0.5).add(f2.mul(2)).sub(f3.mul(1.5)).toConst(), w1 = f2.mul(-2.5).add(f3.mul(1.5)).add(1).toConst(), w12 = w1.add(w2).toConst();
  const a = mid.sub(1).div(size).toConst(), b = mid.add(w2.div(w12)).div(size).toConst(), c = mid.add(2).div(size).toConst(), sum = vec4(0).toVar(), all = float(0).toVar();
  // The four corners weigh next to nothing, so five reads do the work of sixteen.
  for (const [x, y, w] of [[b.x, b.y, w12.x.mul(w12.y)], [a.x, b.y, w0.x.mul(w12.y)], [c.x, b.y, w3.x.mul(w12.y)], [b.x, a.y, w12.x.mul(w0.y)], [b.x, c.y, w12.x.mul(w3.y)]]) { sum.addAssign(safeHalfFloat(map.sample(vec2(x, y))).mul(w)); all.addAssign(w); }
  return max(sum.div(all), 0);
};

/**
 * Rebuilds the finished picture from smaller ones, a different set of points each frame. Everything around it is three's `TAAUNode`;
 * how the old and the new picture are put together is our own, because three's version is made for a calm camera: in a drive its old
 * picture grows softer with every frame, and it holds on to single old points where a shadow has long moved on.
 */
class Upscale extends (TAAUNode as unknown as new (...args: N[]) => N) {
  setup(builder: N) {
    const shown = super.setup(builder), old = this._historyTextureNode;
    this._resolveMaterial.fragmentNode = Fn(() => {
      const at = uv(), size = this.beautyNode.size(), sizeF = vec2(size), here = at.mul(sizeF).toConst(), nearest = here.sub(vec2(0.5).add(this._jitterOffset)).round().toConst();
      const d = sampleCurrentDepth(this.depthNode, nearest, this._cameraNearFar), close = d.get('closestDepth'), from = this._reprojection.getHistoryUV(at, d.get('closestPositionTexel')).toConst(), before = this._reprojection.getPreviousDepth(from, this._cameraNearFar);
      // Was this place to be seen in the last picture at all?
      const inside = from.greaterThanEqual(0).all().and(from.lessThanEqual(1).all()), edge = d.get('farthestDepth').sub(close).greaterThan(this.edgeDepthDiff), hidden = close.sub(before).greaterThan(this.depthThreshold), known = inside.and(edge.or(hidden.not())).toConst();
      const moved = at.sub(from).mul(vec2(old.size())).length().toConst(), moving = smoothstep(0.05, 1, moved).toConst();
      // The new colour: the nine points around, those nearby most of all (Lanczos). Also what range of colours there is. At rest a point counts only for its own
      // small spot, and the spots fill up over time. In motion it counts for all around it: else some places would be renewed sooner than others, and a shadow passing by looks like a comb.
      const narrow = known.select(mix(vec2(old.size()).div(sizeF).min(1.99), vec2(1), moving.mul(0.75)), vec2(1)).toConst(), sum = vec4(0).toVar(), weight = float(0).toVar(), m1 = vec4(0).toVar(), m2 = vec4(0).toVar(); let centre: N, low: N, high: N;
      for (const [x, y] of [[0, 0], [-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) {
        const tap = ivec2(nearest).add(ivec2(x, y)), off = here.sub(vec2(tap).add(vec2(0.5).add(this._jitterOffset))).mul(narrow), d2 = off.dot(off), taper = d2.mul(0.25).oneMinus().max(0), w = d2.oneMinus().mul(taper.mul(taper)).mul(taper), c = safeHalfFloat(this.beautyNode.load(tap.clamp(ivec2(0), ivec2(size).sub(1)))).toConst();
        if (!centre) centre = low = high = c; else { low = low.min(c); high = high.max(c); } sum.addAssign(c.mul(w)); weight.addAssign(w); m1.addAssign(c); m2.addAssign(c.mul(c));
      }
      const covered = weight.greaterThan(1e-5), fresh = covered.select(sum.div(weight.max(1e-5)).clamp(low, high), centre).toConst();
      // The old colour, held within what is there now: otherwise a shadow or a reflection that moves on would stay behind.
      const mean = m1.div(9).toConst(), room = m2.div(9).sub(mean.mul(mean)).max(0).sqrt().mul(mix(float(LEEWAY.still), float(LEEWAY.moving), moving)).toConst();
      const past = clipAABB(mean, sharply(old, from), mean.sub(room), mean.add(room));
      const share = covered.select(weight.mul(narrow.x.mul(narrow.y)), 0).mul(mix(float(NEW.still), float(NEW.moving), moving)).add(moved.div(this.maxVelocityLength * 4)).clamp(0, 1);
      return flickerReduction(fresh, past, known.select(share, 1));
    })();
    return shown;
  }
}
export const upscale = (picture: N, depth: N, motion: N, camera: N): N => new Upscale(picture, depth, motion, camera);
