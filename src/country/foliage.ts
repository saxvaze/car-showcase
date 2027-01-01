import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { ramp, type N } from '../core/bake';
import { LeafMaterial } from './leaf';
import { gustAt, wind, WIND } from './wind';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, attribute, cameraPosition, cameraViewMatrix, cos, float, interleavedGradientNoise, mix, positionGeometry, positionPrevious, screenCoordinate, sin, texture, uniform, uv, varying, vec2, vec3, vec4 } = TSL as any;

/** Colour of the green at tint 0 and 1, of the bark, and how much sun comes through a leaf. */
export interface Green { /** They multiply what is painted on the sheet: red, green, blue, 1 leaves it as it is. */ a: readonly [number, number, number]; b: readonly [number, number, number]; bark: [THREE.ColorRepresentation, THREE.ColorRepresentation]; through: number; /** How easily it bends. */ give: number }
const col = (c: THREE.ColorRepresentation) => { const k = new THREE.Color(c); return vec3(k.r, k.g, k.b); };

/** How much nearer a long lens brings things: 1 for a normal one, 0.5 for one that doubles their size. Set by `Crowd`. */
export const lens = uniform(1);

/** 1 where this pixel belongs to this level while two levels dissolve into each other. See `Crowd`. */
export const shown = (): N => { const f = varying(attribute('fade', 'float')), n = interleavedGradientNoise(screenCoordinate.xy); return f.greaterThanEqual(0).select(n.greaterThanEqual(f), n.lessThan(f.add(1))).select(1, 0); };
/** Turns a point or direction of the plant the way this one stands. */
export const turned = (p: N, yaw: N): N => { const c = cos(yaw), s = sin(yaw); return vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s))); };

/** Colour (with alpha) of a point of a plant, from the painted sheet or the bark. */
function paint(sheet: THREE.Texture, bark: THREE.Texture, g: Green, tint: N, far: N): N {
  return Fn(() => { const q = uv(), grain = varying(attribute('grain', 'vec4')), a = texture(sheet, q).toVar(), own = grain.y, green = a.rgb.mul(mix(vec3(...g.a), vec3(...g.b), tint.mul(0.7).add(own.mul(0.3)))).mul(own.mul(0.35).add(0.83)), b = texture(bark, vec2(q.x.mul(2), q.y.mul(0.22))).toVar(), c = texture(bark, vec2(q.x, q.y.mul(0.9)).add(0.4)), wood = mix(col(g.bark[0]), col(g.bark[1]), ramp(0.35, 0.65, b.x.mul(0.6).add(c.y.mul(0.4)))).mul(b.z.mul(0.6).add(0.6)); return vec4(mix(wood, green, grain.w), mix(float(1), a.a.mul(far), grain.w)); })();
}

/** Plants as they stand in the country, moved by the wind: the stem leans slowly, boughs dip, needles and leaves tremble at their ends. */
export function plantMaterial(sheet: THREE.Texture, bark: THREE.Texture, g: Green, shadow = false): THREE.Material {
  const spot = attribute('spot', 'vec4'), own = attribute('own', 'vec4'), grain = attribute('grain', 'vec4');
  const move = Fn(() => {
    const p = turned(positionGeometry, own.x).mul(spot.w).toVar(), foot = spot.xyz, flex = grain.x, phase = grain.y.mul(6.283).add(own.z.mul(20));
    const at = (t: N) => { const w = gustAt(foot.xz, t).toVar(), lean = flex.mul(flex).mul(spot.w).mul(g.give).mul(w.mul(0.3).add(sin(t.mul(1.05).add(own.z.mul(6.283))).mul(0.07).mul(w))), dip = sin(t.mul(1.8).add(phase)).mul(flex).mul(grain.w).mul(0.06).mul(w.add(0.15)), tremble = vec3(sin(t.mul(5.1).add(phase.mul(3))), sin(t.mul(6.3).add(phase.mul(5))), sin(t.mul(4.4).add(phase.mul(2)))).mul(grain.w).mul(flex).mul(0.022).mul(w); return foot.add(p).add(vec3(lean.mul(WIND.x), dip.sub(lean.mul(0.12)), lean.mul(WIND.z))).add(tremble); };
    positionPrevious.assign(at(wind.before)); return at(wind.now);
  });
  const n = varying(turned(attribute('normal', 'vec3'), own.x)).normalize(), off = varying(spot.xyz.sub(cameraPosition).length()), far = shadow ? float(1.2) : off.mul(0.011).add(1).min(1.9);
  const m = new LeafMaterial({ normal: cameraViewMatrix.mul(vec4(n, 0)).xyz.normalize(), shade: varying(grain.z), through: varying(grain.w).mul(g.through), shine: varying(grain.w).mul(0.03) }) as N;
  const c = paint(sheet, bark, g, varying(own.y), far); m.positionNode = move(); m.colorNode = shadow ? c : Fn(() => { const k = c.toVar(); return vec4(k.rgb, k.a.mul(shown())); })(); m.alphaTest = 0.42; return m;
}

const VIEWS = 8, TILE = [192, 384] as const;
/** The plant seen from eight sides, for far away: two small triangles instead of thousands. Its directions are kept too, so the sun still models it. */
export function farLevel(renderer: THREE.WebGPURenderer, from: THREE.BufferGeometry, sheet: THREE.Texture, bark: THREE.Texture, g: Green): { geometry: THREE.BufferGeometry; material: THREE.Material } {
  from.computeBoundingBox(); const box = from.boundingBox!, p = from.getAttribute('position'); let half = 0; for (let i = 0; i < p.count; i++) half = Math.max(half, Math.hypot(p.getX(i), p.getZ(i))); half *= 1.02; const low = box.min.y, high = box.max.y * 1.01;
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-half, half, high, low, 0.1, half * 4 + 2), mesh = new THREE.Mesh(from); mesh.frustumCulled = false; scene.add(mesh);
  const shoot = (node: N, clear: THREE.Color) => {
    const rt = new THREE.RenderTarget(TILE[0] * VIEWS, TILE[1], { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 2 }), m = new THREE.NodeMaterial(); m.side = THREE.DoubleSide; m.fragmentNode = node; mesh.material = m; const was = renderer.getRenderTarget(), auto = renderer.autoClear, color = renderer.getClearColor(new THREE.Color() as never), alpha = renderer.getClearAlpha(); renderer.setClearColor(clear, 0); renderer.setRenderTarget(rt); renderer.autoClear = true; rt.scissorTest = false;
    for (let i = 0; i < VIEWS; i++) { const a = (i / VIEWS) * Math.PI * 2; cam.position.set(Math.sin(a) * (half * 2 + 1), 0, Math.cos(a) * (half * 2 + 1)); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true); rt.viewport.set(i * TILE[0], 0, TILE[0], TILE[1]); renderer.render(scene, cam); renderer.autoClear = false; }
    renderer.setRenderTarget(was); renderer.autoClear = auto; renderer.setClearColor(color as never, alpha); m.dispose(); return rt.texture;
  };
  const cut = (v: (alpha: N) => N) => Fn(() => { const c = paint(sheet, bark, { ...g }, float(0.5), float(1.25)).toVar(); c.a.lessThan(0.4).discard(); return v(c); })(), mid = new THREE.Color((g.a[0] + g.b[0]) * 0.05, (g.a[1] + g.b[1]) * 0.09, (g.a[2] + g.b[2]) * 0.02), grain = varying(attribute('grain', 'vec4'));
  const color = shoot(cut((c) => vec4(c.rgb.mul(2).sqrt(), 1)), new THREE.Color(Math.sqrt(mid.r * 2), Math.sqrt(mid.g * 2), Math.sqrt(mid.b * 2))), shape = shoot(cut(() => vec4(varying(attribute('normal', 'vec3')).normalize().mul(0.5).add(0.5), grain.z)), new THREE.Color(0.5, 0.75, 0.5));
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); geometry.setIndex([0, 1, 2, 2, 1, 3]);
  const spot = attribute('spot', 'vec4'), own = attribute('own', 'vec4'), q = attribute('position', 'vec3'), flat = vec2(cameraPosition.x.sub(spot.x), cameraPosition.z.sub(spot.z)).normalize(), at = spot.xyz.add(vec3(flat.y.mul(q.x).mul(half), q.y.mul(high - low).add(low), flat.x.mul(q.x).mul(-half)).mul(spot.w));
  const view = varying(flat.x.atan(flat.y).sub(own.x).div(Math.PI * 2).add(8).mul(VIEWS)), corner = varying(vec2(q.x.mul(0.5).add(0.5), q.y)), yaw = varying(own.x);
  const where = vec2(corner.x.clamp(0.01, 0.99).add(view.add(interleavedGradientNoise(screenCoordinate.xy.add(7.3))).floor().mod(VIEWS)).div(VIEWS), corner.y.oneMinus()), off = varying(spot.xyz.sub(cameraPosition).length());
  // The tile is chosen anew for each pixel, so the fineness of the picture has to come from the distance.
  const level = off.mul(lens).mul(0.0011).div(spotSize(high - low)).mul(TILE[1]).log2().clamp(0, 4), c = texture(color, where).level(level), s0 = texture(shape, where).level(level), s = s0.div(texture(color, where).level(level).a.max(0.04)), n = turned(s.xyz.sub(0.5).mul(2), yaw);
  const m = new LeafMaterial({ normal: cameraViewMatrix.mul(vec4(n, 0)).xyz.normalize(), shade: s.w, through: float(g.through * 0.45), shine: float(0.01) }) as N; m.positionNode = Fn(() => { positionPrevious.assign(at); return at; })(); m.colorNode = Fn(() => { const k = c.toVar(); k.rgb.divAssign(k.a.max(0.04)); return vec4(k.rgb.mul(k.rgb).div(2).mul(varying(own.y).sub(0.5).mul(0.3).add(0.84)), k.a.mul(level.mul(0.16).add(1)).mul(shown())); })(); m.alphaTest = 0.42; return { geometry, material: m };
}
/** Height of a plant in metres as a number for the shader. */
const spotSize = (h: number): N => float(h);
