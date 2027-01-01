import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { ramp, bakeNormal, bakeTexture, pcells, pfbm, type N } from '../core/bake';
import { clamp, rng, smooth } from '../core/math';
import { LAYER, type Kit, type Part } from '../core/types';
import { share } from './course';
import { CELL, CELLS, cold, lakeAt, type Land, NEAR, NORTH, ROAD_MAP, SIZE, WEST } from './heights';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, abs, attribute, property, cameraPosition, cameraViewMatrix, float, ivec2, max, mix, positionWorld, screenCoordinate, texture, textureLoad, uv, vec2, vec3, vec4 } = TSL as any;

/** Where a place lies on the maps of the whole land, 0..1. */
export const onMap = (p: N): N => p.xz.sub(vec2(WEST, NORTH)).div(SIZE);

export interface Maps { /** Slope of the ground (x, z as 0..1), how much sun reaches it, how much sky it sees. */ light: THREE.Texture; /** How green, how snowy, forest floor, stones. */ kind: THREE.Texture }

/** Draws the light on the land once: where the mountains throw their shadow, and how much sky each hollow sees. */
export function lightMaps(renderer: THREE.WebGPURenderer, land: Land, sun: THREE.Vector3): Maps {
  const high = new THREE.DataTexture(land.wide as never, CELLS, CELLS, THREE.RedFormat, THREE.FloatType); high.needsUpdate = true;
  const h = (c: N) => textureLoad(high, ivec2(c).clamp(ivec2(0), ivec2(CELLS - 1))).x, flat = Math.hypot(sun.x, sun.z), way = vec2(sun.x / flat, sun.z / flat), climb = sun.y / flat;
  const light = bakeTexture(renderer, CELLS, Fn(() => {
    const c = screenCoordinate.floor().toVar(), y = h(c).toVar(), dx = h(c.add(vec2(1, 0))).sub(h(c.sub(vec2(1, 0)))), dz = h(c.add(vec2(0, 1))).sub(h(c.sub(vec2(0, 1)))), n = vec3(dx.negate(), 2 * CELL, dz.negate()).normalize();
    // Towards the sun in growing strides; how far the ray clears the ridge gives a soft edge.
    const lit = float(1).toVar(); for (let i = 0, s = 2.2; i < 56; i++, s = s * 1.075 + 0.35) { const d = s * CELL; lit.assign(lit.min(y.add(d * climb + 1.2).sub(h(c.add(way.mul(s)).add(0.5))).div(d * 0.045 + 0.8).add(0.5))); }
    const open = float(0).toVar(); for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 + 0.2, up = float(0).toVar(); for (const s of [1.6, 3.5, 7, 13, 24, 44, 80]) up.assign(max(up, h(c.add(vec2(Math.cos(a), Math.sin(a)).mul(s)).add(0.5)).sub(y).div(s * CELL))); open.addAssign(up.atan().sin().oneMinus().mul(0.1)); }
    return vec4(n.xz.mul(0.5).add(0.5), lit.clamp(0, 1), open.pow(1.25));
  })(), { repeat: false, aniso: 8 });
  const K = ROAD_MAP.n, data = new Uint8Array(K * K * 4);
  for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) {
    const x = WEST + ((i + 0.5) * SIZE) / K, z = NORTH + ((j + 0.5) * SIZE) / K, o = (j * K + i) * 4, mild = 1 - cold(x, z); const near = 1 - smooth(200, 560, ROAD_MAP.off[j * K + i]), s = ROAD_MAP.s[j * K + i], of = (id: Parameters<typeof share>[0]) => near * share(id, s);
    data[o] = 255 * clamp(0.16 + 0.3 * mild * smooth(300, 1500, z) * (1 - near) + 0.24 * of('lake') + 0.1 * of('pass') + 0.52 * of('pines') + 0.72 * of('leaves'), 0, 1); data[o + 1] = 255 * clamp(Math.max(cold(x, z), 0.78 * of('pass')) * (1 - of('leaves')) * (1 - 0.6 * of('pines')), 0, 1);
    data[o + 2] = 255 * clamp(of('pines') + 0.25 * of('leaves'), 0, 1); data[o + 3] = 255 * clamp(0.3 + 0.35 * of('pass') + 0.3 * smooth(1.6, 1.05, lakeAt(x, z)) - 0.15 * of('leaves'), 0, 1);
  }
  // Softened, so that one kind of country runs into the next without a seam. Running sums make this cheap.
  const line = new Float32Array(K), R = 4; for (let pass = 0; pass < 2; pass++) for (let c = 0; c < 4; c++) for (const [step, next] of [[4, K * 4], [K * 4, 4]]) for (let j = 0; j < K; j++) { const o = j * next + c; let sum = 0; for (let i = 0; i < K; i++) line[i] = data[o + i * step]; for (let i = -R; i <= R; i++) sum += line[clamp(i, 0, K - 1)]; for (let i = 0; i < K; i++) { data[o + i * step] = Math.round(sum / (2 * R + 1)); sum += line[Math.min(K - 1, i + R + 1)] - line[Math.max(0, i - R)]; } }
  const kind = new THREE.DataTexture(data, K, K); kind.minFilter = kind.magFilter = THREE.LinearFilter; kind.needsUpdate = true; return { light, kind };
}

/** Short grass seen from above, as thousands of strokes: red is light and shade, green how dry a blade is, blue its height. Repeats. */
function grassSheet(): THREE.CanvasTexture {
  const T = 1024, c = document.createElement('canvas'); c.width = c.height = T; const g = c.getContext('2d')!, r = rng(1871); g.fillStyle = 'rgb(74,120,30)'; g.fillRect(0, 0, T, T); g.lineCap = 'round';
  for (let i = 0; i < 26000; i++) { const k = i / 26000, x = r() * T, y = r() * T, a = r() * 6.28, l = r.range(9, 34), b = r.range(-0.5, 0.5), tone = Math.round(40 + 150 * k * r.range(0.55, 1.15)), dry = Math.round(255 * Math.pow(r(), 1.3)), w = r.range(1, 2.5); g.strokeStyle = `rgb(${Math.min(255, tone)},${dry},${Math.round(40 + 200 * k)})`; g.lineWidth = w; for (const ox of x < 40 ? [0, T] : x > T - 40 ? [0, -T] : [0]) for (const oy of y < 40 ? [0, T] : y > T - 40 ? [0, -T] : [0]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + Math.cos(a) * l * 0.6, y + oy + Math.sin(a) * l * 0.6, x + ox + Math.cos(a + b) * l, y + oy + Math.sin(a + b) * l); g.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; return t;
}

export interface Ground { /** Colour of the grass at a place (x, y, z), for blades as for the ground under them, and how much of it is bare earth (w). Give the fineness when asking from a vertex. */ meadow(p: N, lod?: number): N; /** Colour, roughness and normal (world) of bare ground. `near`: with what only shows within some metres. */ look(o: { normal: N; far: boolean }): { color: N; rough: N; normal: N; shade: N }; sheets: { grass: THREE.Texture; rock: THREE.Texture; rockBump: THREE.Texture; patch: THREE.Texture; gravel: THREE.Texture; gravelBump: THREE.Texture }; maps: Maps }

/** The ground as a material: dry and green grass, earth, scree, rock and snow, each where slope, height and place ask for it. */
export function createGround({ renderer }: Kit, maps: Maps): Ground {
  const edge = (at: N, n: number, o: number) => abs(pfbm(at, n, o)).mul(2.4).oneMinus().clamp(0, 1);
  const rockHigh = (at: N) => { const bent = at.add(vec2(pfbm(at, 3, 4), pfbm(at.add(0.37), 3, 4)).mul(0.11)), ledges = pfbm(bent, 5, 5).mul(5).fract(); return edge(bent, 4, 6).mul(0.42).add(edge(bent.add(0.21), 11, 5).mul(0.26)).add(ledges.mul(ledges.oneMinus()).mul(0.5)).add(pfbm(at, 9, 6).mul(0.45)).add(0.12); };
  const rock = bakeTexture(renderer, 1024, vec4(rockHigh(uv()).clamp(0, 1), pfbm(uv().add(0.13), 5, 5).mul(0.9).add(0.5), pfbm(uv().mul(vec2(1, 1)).add(0.4), 14, 4).add(0.5), 1)), rockBump = bakeNormal(renderer, 1024, rockHigh, 0.055);
  const pebbles = (at: N) => { const a = pcells(at, float(26)), b = pcells(at.add(0.43), float(41)); return max(a.x.mul(1.5).oneMinus().max(0).pow(0.6), b.x.mul(1.6).oneMinus().max(0).pow(0.6).mul(0.72)); }, stone = Fn(([at]: N) => { const c = at.mul(26).floor(); return c.x.mul(12.98).add(c.y.mod(26).mul(78.2)).sin().mul(43758.5).fract(); });
  const gravel = bakeTexture(renderer, 1024, vec4(pebbles(uv()), stone(uv()), pfbm(uv(), 9, 4).add(0.5), 1)), gravelBump = bakeNormal(renderer, 1024, pebbles, 0.022);
  const patch = bakeTexture(renderer, 1024, vec4(pfbm(uv(), 4, 7).mul(0.8).add(0.5), pfbm(uv().add(0.31), 9, 6).mul(0.8).add(0.5), pfbm(uv().add(0.77), 24, 5).mul(0.8).add(0.5), abs(pfbm(uv().add(0.5), 6, 5)).mul(1.6).oneMinus().clamp(0, 1))), grass = grassSheet(), sheets = { grass, rock, rockBump, patch, gravel, gravelBump };
  const c = (s: string) => vec3(...new THREE.Color(s).toArray());
  const meadow: Ground['meadow'] = (p, lod) => {
    const get = (t: THREE.Texture, at: N) => (lod === undefined ? texture(t, at) : texture(t, at).level(lod)), kind = get(maps.kind, onMap(p)), a = get(patch, p.xz.div(1900)), b = get(patch, p.xz.div(233).add(0.3)), d = get(patch, p.xz.div(41)), green = kind.x.add(a.x.sub(0.5).mul(0.5)).add(b.x.sub(0.5).mul(0.45)).clamp(0, 1);
    const own = mix(mix(c('#9c8a4a'), c('#75693a'), b.y), mix(c('#5d6b25'), c('#3b4f1a'), b.y), ramp(0.2, 0.75, green)), rusty = mix(own, c('#8a6b38'), ramp(0.56, 0.8, b.z.mul(0.6).add(a.y.mul(0.5))).mul(green.oneMinus()).mul(0.55));
    return vec4(rusty, ramp(0.56, 0.72, d.x.mul(0.55).add(b.y.mul(0.5)).add(kind.w.mul(0.14)).sub(green.mul(0.12))).mul(0.85));
  };
  const look: Ground['look'] = ({ normal: N0, far }) => {
    const p = positionWorld.toVar(), eye = p.sub(cameraPosition).length().toVar(), kind = texture(maps.kind, onMap(p)).toVar(), n = N0.toVar(), a = texture(patch, p.xz.div(1900)).toVar(), b = texture(patch, p.xz.div(233).add(0.3)).toVar(), d = texture(patch, p.xz.div(41)).toVar();
    const slope = n.y.oneMinus().toVar(), wide = a.x.sub(0.5), mid = b.x.sub(0.5), fine = d.y.sub(0.5);
    // Grass: gold on the dry plains, green in the mild places, worn to earth here and there.
    const green = kind.x.add(wide.mul(0.5)).add(mid.mul(0.45)).clamp(0, 1).toVar(), grown = meadow(p).toVar(), turf0 = grown.xyz.toVar();
    const close = ramp(95, 12, eye).toVar(), blades = far ? vec3(0.5) : texture(grass, p.xz.div(2.9)).rgb.mul(0.62).add(texture(grass, p.zx.div(7.3)).rgb.mul(0.38)).toVar();
    turf0.mulAssign(mix(float(1).add(d.z.sub(0.5).mul(0.7)).add(fine.mul(0.35)), blades.x.mul(1.75).add(0.28), far ? float(0) : close)); if (!far) turf0.assign(mix(turf0, turf0.mul(mix(vec3(0.82, 1.06, 0.7), vec3(1.25, 1.1, 0.95), blades.y)), close.mul(0.8)));
    const earth = mix(c('#6d5c42'), c('#8b7c62'), d.x).mul(d.z.mul(0.5).add(0.72)), bare = grown.w; turf0.assign(mix(turf0, earth, bare));
    turf0.assign(mix(turf0, mix(c('#4a3a22'), c('#2f3a16'), d.y).mul(d.z.mul(0.7).add(0.6)), kind.z.mul(ramp(0.35, 0.6, b.x.mul(0.6).add(d.x.mul(0.5)))).mul(0.8)));
    // Rock where it is steep: cold and dark, pale where it has broken off, with moss on its ledges. Seen from the side as well as from above, so that cliffs are not smeared.
    const side = abs(n.x).greaterThan(abs(n.z)).select(p.zy, p.xy), wall = ramp(0.06, 0.2, slope).toVar(), both = (k: number) => mix(texture(rock, p.xz.div(k)), texture(rock, side.div(k)), wall).toVar(), r1 = both(64), r2 = both(11.5), r3 = texture(rock, p.xz.div(190)).toVar();
    const streak = texture(rock, side.div(vec2(61, 330)).add(0.2)).x.mul(0.6).add(texture(rock, side.div(vec2(23, 140))).y.mul(0.4)).toVar(), stoneTone = streak.sub(0.4).mul(0.55).add(r1.x.mul(0.5)).add(r2.x.mul(0.35)).add(r3.x.mul(0.3)).toVar(), cliff = mix(c('#1b1f26'), c('#5a5853'), ramp(0.3, 0.95, stoneTone)).mul(mix(vec3(0.86, 0.94, 1.08), vec3(1.1, 1.0, 0.86), a.y)).mul(r1.z.mul(0.4).add(0.8)).mul(streak.mul(0.5).add(0.72)).toVar();
    const high = p.y.add(wide.mul(160)).add(mid.mul(70)).toVar(), crag = ramp(0.17, 0.34, slope.add(mid.mul(0.16)).add(r1.y.sub(0.5).mul(0.12)).add(ramp(240, 620, high).mul(0.16))).toVar();
    const scree = mix(c('#7c7870'), c('#9a958a'), r2.y).mul(r2.x.mul(0.6).add(0.68)), loose = ramp(0.1, 0.17, slope).mul(ramp(0.34, 0.2, slope)).mul(ramp(60, 260, high)).mul(ramp(0.42, 0.62, b.y.add(r3.y.sub(0.5)))).mul(kind.x.mul(1.4).oneMinus().clamp(0.1, 1));
    const moss = mix(c('#6b6430'), c('#3f4a1c'), green), ledge = ramp(0.5, 0.72, n.y.add(r1.x.sub(0.5).mul(0.35)).add(d.x.sub(0.5).mul(0.25))).mul(ramp(760, 300, high)).mul(0.85); cliff.assign(mix(cliff, moss, ledge.mul(ramp(0.35, 0.6, b.x.add(green.mul(0.2))))));
    const color = mix(mix(turf0, scree, loose), cliff, crag).toVar(), rough = mix(float(0.93), float(0.82), crag).toVar();
    // Snow lies high, on what is not too steep, longer in hollows, and in patches lower down.
    const line = mix(float(1250), float(250), kind.y), patchy = b.x.mul(0.55).add(d.x.mul(0.3)).add(r2.x.mul(0.25)), lies = ramp(line.sub(190), line.add(150), high.add(r1.x.sub(0.5).mul(150)).add(patchy.sub(0.5).mul(170))).max(ramp(0.68, 0.76, patchy.add(a.z.sub(0.5).mul(0.3)).add(ramp(40, 150, p.y).mul(0.1)).sub(ramp(0.03, 0.0, slope).mul(0.05))).mul(ramp(0.5, 0.75, kind.y)).mul(ramp(55, 105, p.y))), broad = texture(maps.light, onMap(p)).level(3.5).xy.sub(0.5).mul(2).toVar(), snow = lies.mul(ramp(0.5, 0.16, mix(slope, broad.dot(broad).oneMinus().max(0).sqrt().oneMinus(), 0.62).add(r1.y.sub(0.5).mul(0.34)).add(r1.x.sub(0.5).mul(0.3)).add(streak.sub(0.5).mul(0.3).mul(wall)))).toVar();
    color.assign(mix(color, vec3(0.8, 0.84, 0.9).mul(d.z.mul(0.12).add(0.92)), snow)); rough.assign(mix(rough, float(0.55), snow));
    // Wet sand and stones along the lake.
    const beach = ramp(2.6, 0.5, p.y.add(fine.mul(1.5))).mul(ramp(0.35, 0.1, slope)); color.assign(mix(color, mix(c('#7d7869'), c('#a39c8a'), r2.x).mul(ramp(-0.2, 0.5, p.y).mul(0.5).add(0.5)), beach));
    // Small relief.
    const bump = texture(rockBump, side.div(64)).xyz.sub(0.5).mul(2).mul(1.05).add(texture(rockBump, side.div(vec2(97, 410)).yx).yxz.sub(0.5).mul(0.7)).add(texture(rockBump, side.div(11.5)).xyz.sub(0.5).mul(2).mul(ramp(260, 30, eye)).mul(0.8)), t = abs(n.x).greaterThan(abs(n.z)).select(vec3(0, bump.y, bump.x), vec3(bump.x, bump.y, 0)), turf = vec3(blades.x.sub(0.5), 0, blades.z.sub(0.5)).mul(close).mul(0.5);
    const bent = n.add(t.mul(crag.mul(snow.mul(0.6).oneMinus())).mul(1.05)); if (!far) bent.addAssign?.(vec3(0)); return { color, rough, normal: (far ? bent : bent.add(turf.mul(crag.oneMinus()))).normalize(), shade: mix(float(1), r1.x.mul(0.5).add(r2.x.mul(0.5)).mul(1.5).clamp(0.45, 1), crag) };
  };
  return { look, meadow, sheets, maps };
}

const SIDE = 64;
/** The ground itself: squares of 64 by 64, the finer the closer to the road. */
export function createTerrain(kit: Kit, land: Land, ground: Ground): Part & { cut(eye: THREE.Vector3): void } {
  const object = new THREE.Group(); object.name = 'land'; const { maps } = ground;
  const make = (far: boolean, plain = false) => {
    const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 }) as N, light = texture(maps.light, onMap(positionWorld)), xz = light.xy.sub(0.5).mul(2), normal0 = (): N => far ? vec3(xz.x, xz.dot(xz).oneMinus().max(0.001).sqrt(), xz.y) : attribute('normal', 'vec3').normalize(), out = { rough: property('float', 'gRough'), normal: property('vec3', 'gNormal'), shade: property('float', 'gShade') };
    m.colorNode = Fn(() => { const l = ground.look({ normal: normal0(), far }); out.rough.assign(l.rough); out.normal.assign(l.normal); out.shade.assign(l.shade); return vec4(l.color, 1); })(); m.roughnessNode = out.rough; m.normalNode = cameraViewMatrix.mul(vec4(out.normal, 0)).xyz.normalize(); m.aoNode = plain ? light.w : light.w.mul(out.shade); m.envNode = vec3(0); return m as THREE.Material;
  };
  const fine = make(false), coarse = make(true), index = (skip: number) => {
    const n = SIDE + 3, out: number[] = [], rows = [0, ...Array.from({ length: SIDE / skip + 1 }, (_, i) => 1 + i * skip), n - 1]; // the outermost ring is the skirt that hides the cracks between squares of different fineness
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < rows.length - 1; i++) { const a = rows[j] * n + rows[i], b = rows[j] * n + rows[i + 1], c = rows[j + 1] * n + rows[i], d = rows[j + 1] * n + rows[i + 1]; out.push(a, c, b, b, c, d); } return new THREE.BufferAttribute(new Uint16Array(out), 1);
  }, INDEX = [index(1), index(2)], squares: { x: number; z: number; size: number; full: THREE.Mesh; thin: THREE.Mesh }[] = [];
  const offAt = (x: number, z: number, size: number) => { let d = 1e9; if (x + size > NEAR.x && z + size > NEAR.z && x < NEAR.x + NEAR.w * NEAR.cell && z < NEAR.z + NEAR.h * NEAR.cell) { const st = 16; for (let b = z; b <= z + size; b += st) for (let a = x; a <= x + size; a += st) d = Math.min(d, land.away(a, b)); } return d; };
  const build = (x0: number, z0: number, size: number) => {
    const cell = size / SIDE, n = SIDE + 3, P = new Float32Array(n * n * 3), Q = new Int16Array(n * n * 4), ball = new THREE.Box3(), v = new THREE.Vector3(), e = Math.max(1, cell * 0.5);
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
      const a = clamp(i - 1, 0, SIDE), b = clamp(j - 1, 0, SIDE), x = x0 + a * cell, z = z0 + b * cell, skirt = a !== i - 1 || b !== j - 1; const near = land.away(x, z), h = (px: number, pz: number) => (cell >= 8 && near > 60 ? land.mean(px, pz, cell) : land.y(px, pz)); let y = h(x, z);
      if (cell > 2) y -= Math.min(1.6, cell * 0.11) * (1 - smooth(5 + cell, 9 + cell * 2, near)); // coarse squares must not stick out of the road
      P[k * 3] = x; P[k * 3 + 1] = y - (skirt ? cell * 1.2 + 0.4 : 0); P[k * 3 + 2] = z; ball.expandByPoint(v.set(x, y, z));
      const nx = h(x - e, z) - h(x + e, z), nz = h(x, z - e) - h(x, z + e), l = Math.hypot(nx, 2 * e, nz); Q[k * 4] = (nx / l) * 32767; Q[k * 4 + 1] = ((2 * e) / l) * 32767; Q[k * 4 + 2] = (nz / l) * 32767; Q[k * 4 + 3] = clamp(near / 40, 0, 1) * 32767;
    }
    const pos = new THREE.BufferAttribute(P, 3), nor = new THREE.BufferAttribute(Q, 4, true), mesh = (ix: THREE.BufferAttribute) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', pos); g.setAttribute('normal', nor); g.setIndex(ix); g.boundingBox = ball; g.boundingSphere = ball.getBoundingSphere(new THREE.Sphere()); const m = new THREE.Mesh(g, cell <= 4 ? fine : coarse); m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = `land ${size}`; object.add(m); return m; };
    squares.push({ x: x0 + size / 2, z: z0 + size / 2, size, full: mesh(INDEX[0]), thin: mesh(INDEX[1]) });
  };
  const split = (x: number, z: number, size: number) => { const d = offAt(x, z, size), cx = x + size / 2 - (NEAR.x + NEAR.w), cz = z + size / 2 - (NEAR.z + NEAR.h), out = Math.max(Math.abs(cx) - NEAR.w - size / 2, Math.abs(cz) - NEAR.h - size / 2); const go = size > 2048 || (size > 1024 && out < 1500) || (size > 512 && out < 620) || (size > 256 && d < 160) || (size > 128 && d < 34); if (go) { const h = size / 2; split(x, z, h); split(x + h, z, h); split(x, z + h, h); split(x + h, z + h, h); } else build(x, z, size); };
  split(WEST, NORTH, SIZE);
  // One rough piece of the whole land, for the live reflections of the car.
  { const n = 129, c = SIZE / (n - 1), P = new Float32Array(n * n * 3), I: number[] = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = WEST + i * c, z = NORTH + j * c; P.set([x, land.y(x, z) - 2 - 5 * (1 - smooth(20, 90, land.away(x, z))), z], (j * n + i) * 3); if (i && j) { const d = j * n + i; I.push(d - n - 1, d - 1, d - n, d - n, d - 1, d); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(I); g.computeBoundingSphere(); const m = new THREE.Mesh(g, make(true, true)); m.name = 'land for reflections'; m.layers.set(LAYER.PROBE); object.add(m); }
  const cut = (eye: THREE.Vector3) => { for (const s of squares) { const d = Math.max(Math.abs(eye.x - s.x), Math.abs(eye.z - s.z)) - s.size / 2, far = d > s.size * 3.2; s.full.visible = !far; s.thin.visible = far; } }; cut(new THREE.Vector3());
  return { object, cut, update: (f) => cut(f.eye) };
}

