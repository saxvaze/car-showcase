import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { hash1, pcells, pfbm, pnoise, type N } from '../../core/bake';
const { abs, atan, cos, float, floor, fract, length, max, min, mix, mod, sin, smoothstep, step, uv, vec2, vec3, vec4 } = TSL as any;

/** Layers of the wall textures. */
export const LAYER_OF = { brick: 0, ashlar: 1, rustic: 2, stone: 3, metal: 4, granite: 5, tar: 6, ribs: 7, planks: 8, grime: 9, chevron: 10, carved: 11 } as const;
/** Metres one repeat of each layer covers. */
export const TILE = [2.04, 2.4, 2.4, 3, 2, 2.4, 3, 1.28, 1.6, 9, 1.2, 1.4];

interface Skin { /** Metres from the lowest to the highest point. */ depth: number; height: (p: N) => N; /** Brightness around 0.5, may be coloured. */ color: (p: N, h: N) => N; /** 1 takes the colour of the building, 0 stays grey (mortar). */ own?: (p: N, h: N) => N; rough: (p: N, h: N) => N }

/** Stones in rows, every other row shifted by half: distance to the joint in metres, and a number per stone. */
const courses = (p: N, across: number, up: number, tile: number) => {
  const v = p.y.mul(up), row = floor(v), u = p.x.mul(across).add(mod(row, 2).mul(0.5)), col = mod(floor(u), across), f = vec2(fract(u), fract(v));
  const d = min(float(0.5).sub(abs(f.x.sub(0.5))).mul(tile / across), float(0.5).sub(abs(f.y.sub(0.5))).mul(tile / up));
  return { d, id: hash1(vec2(col, row).add(0.37)), id2: hash1(vec2(row, col).add(9.7)), f };
};
const grain = (p: N, f: number) => pnoise(p.mul(f), float(f));

const SKINS: Skin[] = [
  // Brick, ten long and thirty high.
  { depth: 0.014, height: (p) => { const c = courses(p, 10, 30, 2.04); return smoothstep(0.002, 0.0095, c.d.add(grain(p, 90).mul(0.0022))).mul(c.id.mul(0.28).add(0.6)).add(grain(p, 128).mul(0.10)).add(c.f.x.sub(0.5).mul(c.id2.sub(0.5)).mul(0.25)); },
    color: (p, _h) => { const c = courses(p, 10, 30, 2.04), k = c.id.mul(0.5).add(0.68).mul(step(0.93, c.id2).mul(-0.42).add(1)).mul(pfbm(p, 24, 3).mul(0.5).add(1)); return mix(vec3(0.42), vec3(k, k.mul(c.id2.mul(0.16).add(0.9)), k.mul(c.id2.mul(0.22).add(0.86))).mul(0.5), smoothstep(0.003, 0.0075, c.d)); },
    own: (p) => smoothstep(0.003, 0.0075, courses(p, 10, 30, 2.04).d).mul(0.82).add(0.18), rough: (p, h) => h.mul(-0.12).add(0.96).add(grain(p, 60).mul(0.1)) },
  // Smooth limestone in courses with thin joints.
  { depth: 0.007, height: (p) => { const c = courses(p, 2, 4, 2.4); return smoothstep(0.001, 0.008, c.d).mul(0.7).add(pfbm(p, 40, 3).mul(0.22)).add(c.id.mul(0.1)); },
    color: (p) => { const c = courses(p, 2, 4, 2.4), k = c.id.mul(0.16).add(0.92).mul(pfbm(p, 5, 5).mul(0.55).add(1)).mul(pfbm(p, 60, 2).mul(0.25).add(1)); return vec3(k, k.mul(c.id2.mul(0.05).add(0.965)), k.mul(c.id2.mul(0.09).add(0.93))).mul(0.5).mul(smoothstep(0, 0.006, c.d).mul(0.45).add(0.55)); }, rough: (p) => pfbm(p, 12, 4).mul(0.25).add(0.88) },
  // Heavy blocks with deep grooves, for the feet of buildings.
  { depth: 0.05, height: (p) => { const c = courses(p, 2, 4, 2.4); return smoothstep(0.004, 0.036, c.d).mul(0.86).add(pfbm(p, 24, 4).mul(0.09)).add(pfbm(p, 90, 2).mul(0.03)); },
    color: (p) => { const c = courses(p, 2, 4, 2.4), k = c.id.mul(0.2).add(0.9).mul(pfbm(p, 6, 5).mul(0.6).add(1)); return vec3(k, k.mul(0.98), k.mul(0.955)).mul(0.5).mul(smoothstep(0.0, 0.03, c.d).mul(0.62).add(0.38)); }, rough: (p) => pfbm(p, 16, 4).mul(0.25).add(0.88) },
  // Cast stone and render: no joints, small pores.
  { depth: 0.004, height: (p) => pfbm(p, 18, 5).mul(0.6).add(0.5).sub(smoothstep(0.16, 0.02, pcells(p, float(34)).x).mul(0.5)), color: (p) => { const k = pfbm(p, 3, 5).mul(0.42).add(1).mul(pfbm(p, 48, 3).mul(0.3).add(1)); return vec3(k, k.mul(0.99), k.mul(0.97)).mul(0.5); }, rough: (p) => pfbm(p, 8, 4).mul(0.3).add(0.84) },
  // Painted iron: runs of old paint, a few chips of rust.
  { depth: 0.0018, height: (p) => pfbm(p, 22, 3).mul(0.5).add(0.5).add(pnoise(p.mul(vec2(40, 4)), vec2(40, 4)).mul(0.22)), color: (p) => { const k = pfbm(p, 4, 4).mul(0.26).add(1), chip = smoothstep(0.30, 0.42, pfbm(p, 14, 4)); return mix(vec3(k.mul(0.5)), vec3(0.42, 0.24, 0.13), chip.mul(0.55)); }, rough: (p) => pfbm(p, 9, 4).mul(0.45).add(0.5) },
  // Polished granite slabs.
  { depth: 0.003, height: (p) => smoothstep(0.001, 0.005, courses(p, 2, 2, 2.4).d), color: (p) => { const c = courses(p, 2, 2, 2.4), s = pcells(p, float(70)).x, k = s.mul(0.7).add(0.6).mul(pfbm(p, 90, 2).mul(0.7).add(1)).mul(c.id.mul(0.14).add(0.93)); return vec3(k).mul(0.5).mul(smoothstep(0, 0.004, c.d).mul(0.6).add(0.4)); }, rough: (p) => pfbm(p, 7, 4).mul(0.18).add(0.2) },
  // Tar roof.
  { depth: 0.01, height: (p) => pfbm(p, 12, 5).mul(0.6).add(0.5), color: (p) => vec3(pfbm(p, 5, 5).mul(0.8).add(1).mul(0.5)), rough: (p) => pfbm(p, 4, 4).mul(0.7).add(0.72) },
  // Roller shutter: sixteen slats.
  { depth: 0.022, height: (p) => sin(fract(p.y.mul(16)).mul(Math.PI)).max(0).pow(0.6).mul(0.9), color: (p) => { const f = fract(p.y.mul(16)), k = pfbm(p, 3, 5).mul(0.6).add(0.95).mul(smoothstep(0.0, 0.2, f).mul(0.5).add(0.5)); return vec3(k.mul(0.5)); }, rough: (p) => pfbm(p, 9, 4).mul(0.35).add(0.45) },
  // Upright boards.
  { depth: 0.014, height: (p) => { const f = fract(p.x.mul(12)); return smoothstep(0, 0.09, float(0.5).sub(abs(f.sub(0.5)))).mul(0.8).add(pnoise(p.mul(vec2(96, 6)), vec2(96, 6)).mul(0.14)); }, color: (p) => { const id = hash1(vec2(floor(p.x.mul(12)), 3.3)), k = id.mul(0.5).add(0.72).mul(pnoise(p.mul(vec2(72, 5)), vec2(72, 5)).mul(0.5).add(1)); return vec3(k.mul(0.5)); }, rough: () => float(0.86) },
  // Not a wall but its dirt. Red: runs, green: patches, blue: fine grain (in the colour); the rest is unused.
  { depth: 0.002, height: (p) => pfbm(p, 6, 4).mul(0.5).add(0.5), color: (p) => vec3(pnoise(p.mul(vec2(64, 3)), vec2(64, 3)).mul(0.6).add(pnoise(p.mul(vec2(150, 5)).add(0.3), vec2(150, 5)).mul(0.35)).add(0.5), pfbm(p, 4, 6, 0.55).mul(0.95).add(0.5), pfbm(p, 70, 3).mul(0.7).add(0.5)), rough: () => float(0.9) },
  // Deco: chevrons and a middle rib, for the panels between windows.
  { depth: 0.05, height: (p) => { const x = abs(p.x.sub(0.5)).mul(2), y = fract(p.y.mul(3).add(x.mul(1.1))), rib = smoothstep(0.09, 0.05, x); return max(smoothstep(0, 0.12, y).mul(smoothstep(0.62, 0.5, y)).mul(0.7), rib).mul(smoothstep(1, 0.93, x)).add(pfbm(p, 40, 2).mul(0.03)); }, color: (p, h) => vec3(h.mul(0.5).add(0.62).mul(pfbm(p, 9, 4).mul(0.4).add(1)).mul(0.5)), rough: (p) => pfbm(p, 9, 3).mul(0.3).add(0.72) },
  // Carved panel: a rosette in a frame with leaves in the corners.
  { depth: 0.055, height: (p) => { const q = p.sub(0.5), r = length(q).mul(2), a = atan(q.y, q.x), leaf = cos(a.mul(8)).mul(0.5).add(0.5), petal = smoothstep(0.62, 0.4, r.sub(leaf.mul(0.14))).mul(leaf.mul(0.45).add(0.5)).mul(smoothstep(0.1, 0.22, r)), knob = smoothstep(0.17, 0.05, r); const c = abs(q).sub(0.36), k = length(c).mul(2), corner = smoothstep(0.24, 0.1, k.add(sin(atan(c.y, c.x).mul(5)).mul(0.05))).mul(0.65), e = max(abs(q.x), abs(q.y)), frame = smoothstep(0.455, 0.47, e).mul(0.9); return max(max(petal, knob), max(corner, frame)).add(pfbm(p, 50, 2).mul(0.04)); }, color: (p, h) => vec3(h.mul(0.6).add(0.55).mul(pfbm(p, 8, 4).mul(0.4).add(1)).mul(0.5)), rough: () => float(0.88) },
];

export interface Skins { color: THREE.Texture; relief: THREE.Texture }

/** All wall textures in two stacks, drawn by the GPU. Colour: brightness, and how much of the building's own colour it takes. Relief: slope, roughness, height. */
export async function bakeSkins(renderer: THREE.WebGPURenderer, size: number): Promise<Skins> {
  const make = () => { const rt = new THREE.RenderTarget(size, size, { depthBuffer: false, depth: SKINS.length, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); rt.texture.wrapS = rt.texture.wrapT = THREE.RepeatWrapping; rt.texture.anisotropy = 8; return rt; };
  const color = make(), relief = make(), before = renderer.getRenderTarget(), tone = renderer.toneMapping, p = uv(), e = 1 / size;
  for (const [i, s] of SKINS.entries()) {
    const h = s.height(p).clamp(0, 1), k = (s.depth / TILE[i]) / (2 * e);
    const dx = s.height(p.add(vec2(e, 0))).sub(s.height(p.sub(vec2(e, 0)))).mul(-k), dy = s.height(p.add(vec2(0, e))).sub(s.height(p.sub(vec2(0, e)))).mul(-k), n = vec3(dx, dy, 1).normalize();
    for (const [rt, node] of [[color, vec4(s.color(p, h), s.own ? s.own(p, h) : float(1))], [relief, vec4(n.xy.mul(0.5).add(0.5), s.rough(p, h).clamp(0.03, 1), h)]] as [THREE.RenderTarget, N][]) {
      const m = new THREE.NodeMaterial(); m.fragmentNode = node.clamp(0, 1); m.depthTest = m.depthWrite = false; const quad = new THREE.QuadMesh(m);
      renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(rt, i); quad.render(renderer); renderer.setRenderTarget(before); renderer.toneMapping = tone; m.dispose();
    }
    if (i % 3 === 2) await new Promise((r) => setTimeout(r));
  }
  return { color: color.texture, relief: relief.texture };
}
