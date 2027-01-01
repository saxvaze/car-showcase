import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, float, floor, fract, int, Loop, mix, mod, sin, uv, vec2, vec3, vec4, dot } = TSL as any;


/** A shader node of any type. */
export type N = any;

/**
 * Textures drawn once by the GPU while loading, instead of downloaded. `node` is a TSL colour over uv 0..1.
 * Use the p* noises below: they repeat, so the texture tiles without a seam.
 */
export function bakeTexture(renderer: THREE.WebGPURenderer, size: number | [number, number], node: N, o: { srgb?: boolean; repeat?: boolean; aniso?: number; half?: boolean; mips?: boolean } = {}): THREE.Texture {
  const [w, h] = typeof size === 'number' ? [size, size] : size;
  const rt = new THREE.RenderTarget(w, h, { depthBuffer: false, type: o.half ? THREE.HalfFloatType : THREE.UnsignedByteType, generateMipmaps: o.mips !== false, minFilter: o.mips === false ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  rt.texture.wrapS = rt.texture.wrapT = o.repeat === false ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  rt.texture.anisotropy = o.aniso ?? 8;
  if (o.srgb) rt.texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.NodeMaterial(); material.fragmentNode = vec4(node); material.depthTest = material.depthWrite = false;
  const quad = new THREE.QuadMesh(material), before = renderer.getRenderTarget(), tone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(rt); quad.render(renderer); renderer.setRenderTarget(before); renderer.toneMapping = tone;
  material.dispose();
  return rt.texture;
}

/** A tangent-space normal map from a height: `height(uv)` returns 0..1, `depth` is how deep that is compared with the width of the tile. */
export function bakeNormal(renderer: THREE.WebGPURenderer, size: number, height: (at: N) => N, depth: number, o: { rough?: (at: N) => N } = {}): THREE.Texture {
  const e = 1 / size, at = uv();
  const dx = height(at.add(vec2(e, 0))).sub(height(at.sub(vec2(e, 0)))), dy = height(at.add(vec2(0, e))).sub(height(at.sub(vec2(0, e))));
  const n = vec3(dx.mul(-depth / (2 * e)), dy.mul(-depth / (2 * e)), 1).normalize();
  // Alpha is free: put the roughness (or the height) there and save a texture.
  return bakeTexture(renderer, size, vec4(n.mul(0.5).add(0.5), o.rough ? o.rough(at) : height(at)));
}

export const hash2 = Fn(([p]: N) => { const q = fract(vec3(p.xyx).mul(vec3(0.1031, 0.103, 0.0973))).toVar(); q.addAssign(dot(q, q.yzx.add(33.33))); return fract(q.xx.add(q.yz).mul(q.zy)); });
export const hash1 = Fn(([p]: N) => { const q = fract(vec3(p.xyx).mul(0.1031)).toVar(); q.addAssign(dot(q, q.yzx.add(33.33))); return fract(q.x.add(q.y).mul(q.z)); });

/** Gradient noise that repeats every `period` cells. About -0.7..0.7. */
export const pnoise = Fn(([p, period]: N) => {
  const i = floor(p), f = fract(p), u = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10));
  const g = (o: N) => { const a = hash1(mod(i.add(o), period).add(0.5)).mul(6.2831853); return dot(vec2(sin(a), sin(a.add(1.5707963))), f.sub(o)); };
  return mix(mix(g(vec2(0, 0)), g(vec2(1, 0)), u.x), mix(g(vec2(0, 1)), g(vec2(1, 1)), u.x), u.y).mul(1.4);
});

/** Layers of it. `freq` whole cells across the tile. Centred on 0. */
export const pfbm = (at: N, freq: number, octaves = 4, gain = 0.5): N => {
  let sum: N = float(0), a = 1, f = freq, total = 0;
  for (let i = 0; i < octaves; i++) { sum = sum.add(pnoise(at.mul(f), float(f)).mul(a)); total += a; a *= gain; f *= 2; }
  return sum.div(total);
};

/** Cells that repeat: x is the distance to the nearest point, y to the second nearest (y - x is thin at the borders: cracks, stones). */
export const pcells = Fn(([at, freq]: N) => {
  const p = at.mul(freq), i = floor(p), f = fract(p), near = float(9).toVar(), next = float(9).toVar();
  Loop({ start: int(-1), end: int(1), condition: '<=', name: 'cy' } as N, ({ cy }: N) => {
    Loop({ start: int(-1), end: int(1), condition: '<=', name: 'cx' } as N, ({ cx }: N) => {
      const o = vec2(float(cx), float(cy)), c = hash2(mod(i.add(o), freq).add(0.5)), d = o.add(c).sub(f).length().toVar();
      next.assign(d.lessThan(near).select(near, next.min(d))); near.assign(near.min(d));
    });
  });
  return vec2(near, next);
});

/** Like `smoothstep`, but its ends may also lie the other way round, which the built-in one does not promise on every chip. */
export const ramp = (a: N, b: N, x: N): N => { const t = (TSL as any).float(x).sub(a).div((TSL as any).float(b).sub(a)).clamp(0, 1).toVar(); return t.mul(t).mul((TSL as any).float(3).sub(t.mul(2))); };
