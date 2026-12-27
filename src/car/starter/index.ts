import * as THREE from 'three/webgpu';
import type { Design, Parts } from '../assemble';
import { add, aim, even, keyed, LAMP, net, outline, place, range, Shape, steps, through, type Tag, type V2, type V3 } from '../geo';
import { RECIPES } from '../materials';

/**
 * The plainest car that is complete: copy this folder to begin a new one (docs/adding-a-car.md). On its own:
 * `/?lab=car&car=starter`. Car space: x right, y up, z back, ground at 0, z 0 midway between the axles.
 */
const SIZE = { length: 4.5, width: 1.82, height: 1.31, wheelbase: 2.6, track: 1.5, wheelRadius: 0.33, frontOverhang: 0.85 };
const AXLE = SIZE.wheelbase / 2, NOSE = -AXLE - SIZE.frontOverhang, TAIL = NOSE + SIZE.length;

// ---- the body: three lines along the car, and one section that is stretched between them
/** z, then height of the middle, height of the sill, half the width. */
const LINES = keyed([[NOSE, 0.63, 0.35, 0.72], [-2.02, 0.73, 0.28, 0.81], [-1.7, 0.795, 0.22, 0.865], [-0.8, 0.875, 0.19, 0.9], [0.3, 0.9, 0.19, 0.905], [1.3, 0.91, 0.2, 0.9], [1.9, 0.875, 0.25, 0.86], [2.2, 0.79, 0.33, 0.795], [TAIL, 0.68, 0.42, 0.7]]);
/** From the middle over the shoulder down to the sill: share of the half width, share of the height. */
const SECTION: V2[] = [[0, 1], [0.3, 0.995], [0.58, 0.98], [0.79, 0.945], [0.92, 0.86], [0.985, 0.72], [1, 0.55], [0.99, 0.36], [0.96, 0.16], [0.9, 0]];
const skin = net([NOSE, -2.1, -2.02, -1.88, -1.7, -1.45, -1.15, -0.8, -0.4, 0, 0.4, 0.8, 1.15, 1.5, 1.75, 1.95, 2.1, 2.22, TAIL].map((z) => { const [top, sill, half] = LINES(z); return SECTION.map(([a, b]): V3 => [a * half, sill + (top - sill) * b, z]); }), { mirror: true });
/** Where the skin is, by z and by row of the section. */
const on = (z: number, row: number) => { let a = 0, b = skin.nu - 1; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (skin(m, row)[2] < z) a = m; else b = m; } return skin(a, row); };

// ---- the glass house: a line round its foot and one round the roof, from the front middle past the right side to the back
const round = (points: V3[]) => { const f = through(points), e = even(f, 160); return (t: number): V3 => { const x = Math.min(1, Math.max(0, t)) * 160, i = Math.min(159, Math.floor(x)); return add(e[i], add(e[i + 1], e[i], -1), x - i); }; };
const foot = round([[0, 0.872, -0.86], [0.4, 0.862, -0.8], [0.68, 0.845, -0.6], [0.765, 0.845, -0.3], [0.785, 0.85, 0.3], [0.765, 0.852, 0.95], [0.68, 0.86, 1.3], [0.4, 0.885, 1.5], [0, 0.893, 1.55]]);
const head = round([[0, 1.25, -0.3], [0.33, 1.245, -0.27], [0.53, 1.235, -0.17], [0.59, 1.23, 0], [0.6, 1.23, 0.3], [0.59, 1.225, 0.6], [0.52, 1.22, 0.78], [0.33, 1.215, 0.87], [0, 1.215, 0.9]]);
const house = (u: number, v: number, out = 0): V3 => { const a = foot(v), b = head(v), k = 0.035 * Math.sin(Math.PI * u) + out, side = Math.min(1, a[0] / 0.7); return [a[0] + (b[0] - a[0]) * u + k * side, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u + (v < 0.5 ? -k : k) * (1 - side)]; };

// ---- gaps between panels: closed lines, drawn into the paint by the shader where the distance changes its sign
const cabin = outline(range(0, 1, 60).map((t): V2 => { const p = foot(t); return [p[0] - 0.012, p[2]]; }).concat([[-1, 1.54], [-1, -0.85]]));
const door = outline([[-0.62, 0.95], [-0.66, 0.6], [-0.6, 0.27], [0.5, 0.27], [0.58, 0.6], [0.56, 0.95]]), bonnet = outline([[-1, -2.02], [0.6, -1.98], [0.7, -0.9], [0, -0.93], [-1, -0.93]]), boot = outline([[-1, 1.63], [0.55, 1.6], [0.6, 2.18], [-1, 2.2]]);
const gap = (p: V3) => Math.min(p[1] > 0.6 ? bonnet(p[0], p[2]) : 1, p[1] > 0.6 ? boot(p[0], p[2]) : 1, p[0] > 0.6 ? door(p[2], p[1]) : 1);
const arch = (p: V3) => (p[0] < 0.5 ? 1 : Math.min(...[-AXLE, AXLE].map((z) => Math.hypot(p[2] - z, p[1] - SIZE.wheelRadius) - 0.385)));

const BLACK: Tag = [0.006, 0.006, 0.006, 0.85], LEAD: V3[] = [[0.58, 0.575, NOSE - 0.012]], REAR: V3[] = [[0.56, 0.6, TAIL + 0.012]];

function parts(): Parts {
  const paint = new Shape(), chrome = new Shape(), dark = new Shape(), hide = new Shape(), glass = new Shape(), lamps = new Shape(), decal = new Shape(), tyre = new Shape(), cover = new Shape();
  // Paint: the body with its openings, the roof, the pillars.
  paint.both(() => {
    const cuts = paint.surface(skin, steps(skin.nu - 1, 6), steps(skin.nv - 1, 6), { keep: (p) => Math.min(p[1] > 0.7 ? cabin(p[0], p[2]) : 1, arch(p)), tag: (p) => [gap(p), 1, 0, 0] });
    for (const line of cuts) if (line[0].p[1] < 0.6) chrome.both(() => chrome.tube(line.filter((_, i) => i % 3 === 0).map((q) => add(q.p, q.n, 0.002)), 0.007, 8, { tag: [0, 0, 0, 0] }));
    paint.surface((u, v): V3 => { const e = head(v); return [e[0] * u * 1.012, 1.296 + (e[1] + 0.006 - 1.296) * u * u, 0.3 + (e[2] - 0.3) * u * 1.012]; }, range(0, 1, 24), range(0, 1, 60), { flip: true, tag: () => [1, 1, 0, 0] });
    for (const [a, b] of [[0.255, 0.285], [0.545, 0.56], [0.715, 0.79]]) paint.surface((u, v) => house(u, v, 0.006), range(0, 1, 16), range(a, b, 6), { tag: () => [1, 1, 0, 0] });
  });
  // Glass: tinted towards its rim.
  glass.both(() => glass.surface((u, v) => house(u, v), range(0, 1, 20), range(0, 1, 90), { tag: (_p, _n, u) => [Math.max(0, 1 - Math.min(u, 1 - u) / 0.08), 0, 0, 0] }));
  // Bright lines round the glass, bumpers, and a bar in the grille.
  const bar = (y: number, z: number, wide: number, bend: number, r: number) => chrome.tube(range(-1, 1, 40).map((t): V3 => [t * wide, y, z + bend * t ** 8]), r, 14);
  chrome.both(() => { chrome.tube(range(0, 1, 70).map((t) => add(foot(t), [0, 0.004, 0])), 0.008, 8, { caps: false }); chrome.tube(range(0, 1, 70).map((t) => head(t)), 0.009, 8, { caps: false }); });
  bar(0.4, NOSE - 0.045, 0.88, 0.32, 0.045); bar(0.46, TAIL + 0.045, 0.87, -0.35, 0.045); bar(0.525, NOSE - 0.02, 0.4, 0.01, 0.012);
  // Closed off at both ends and below, with wells behind the wheels.
  for (const [u, flip] of [[0, false], [skin.nu - 1, true]] as const) { const half = range(0, skin.nv - 1, 40).map((v) => skin(u, v)), ring = [...half, ...half.slice(1).reverse().map((p): V3 => [-p[0], p[1], p[2]])]; (flip ? paint : dark).fan(ring, !flip, flip ? [1, 1, 0, 0] : BLACK); }
  dark.box(1.5, 0.03, 4, 0.01, place(0, 0.24, 0.1), { tag: BLACK });
  dark.both(() => { for (const z of [-AXLE, AXLE]) dark.lathe([[0.02, 0], [0.4, 0], [0.4, 0.4]], 40, aim([0.48, SIZE.wheelRadius, z], [1, 0, 0]), { sharp: [1], tag: BLACK, arc: [Math.PI / 2, Math.PI * 1.5] }); });
  // Inside: dashboard, steering wheel, two benches.
  dark.box(1.36, 0.14, 0.2, 0.05, place(0, 0.8, -0.42), { tag: [0.02, 0.018, 0.016, 0.5] }); dark.tube(range(0, 1, 40).map((t): V3 => { const a = t * Math.PI * 2; return [-0.36 + Math.cos(a) * 0.19, 0.83 + Math.sin(a) * 0.17, -0.2 - Math.sin(a) * 0.08]; }), 0.012, 10, { closed: true, tag: [0.012, 0.012, 0.012, 0.35] });
  for (const z of [0.25, 1.0]) { hide.box(1.3, 0.2, 0.52, 0.07, place(0, 0.46, z), { tag: [1, 0.6, 0.8, 0], seg: 4 }); hide.box(1.3, 0.5, 0.16, 0.07, place(0, 0.7, z + 0.3, 0.2), { tag: [1, 0.6, 0.9, 0], seg: 4 }); }
  // Lamps: `LAMP` says which is which, uv runs -1..1 across the lens.
  const lens = (at: V3, back: boolean, kind: number, r: number, side = 1) => { const m = aim(at, [0, 0, back ? 1 : -1]), P: V2[] = [[r, 0], [r * 0.8, 0.012], [r * 0.4, 0.02], [0, 0.022]]; lamps.lathe(P, 40, m, { tag: [kind, side, 0, 0], uv: (i, j) => { const a = (i / 40) * Math.PI * 2; return [(Math.cos(a) * P[j][0]) / r, (Math.sin(a) * P[j][0]) / r]; } }); chrome.lathe([[r * 1.12, -0.03], [r * 1.14, 0.006], [r * 1.06, 0.014], [r * 0.98, 0.002]], 40, m); };
  lamps.both(() => chrome.both(() => { for (const p of LEAD) lens(p, false, LAMP.head, 0.085); lens([0.36, 0.45, NOSE - 0.012], false, LAMP.park, 0.035); for (const p of REAR) lens(p, true, LAMP.bullet, 0.06); lens([0.4, 0.6, TAIL + 0.012], true, LAMP.reverse, 0.035); }));
  // Plates.
  for (const back of [false, true]) decal.skin([1, 0].map((b) => [0, 1].map((a): V3 => [(back ? 1 : -1) * (a - 0.5) * 0.3, 0.42 + (b - 0.5) * 0.15, back ? TAIL + 0.095 : NOSE - 0.095])), { uv: (i, j) => [j * 0.5, 1 - i * 0.25], tag: [0, 0, 0, 0] });
  // One wheel, its good side towards +x.
  const axis = aim([0, 0, 0], [1, 0, 0]), R = SIZE.wheelRadius, T: V2[] = [[0.2, -0.08], [0.27, -0.1], [0.315, -0.088], [R, -0.065], [R, 0.065], [0.315, 0.088], [0.27, 0.1], [0.2, 0.08]];
  tyre.lathe(T, 80, axis, { sharp: [3, 4], tag: (_, j) => [0, j === 3 || j === 4 ? 1 : 0, 0, 0], uv: (i, j) => [i / 80, T[j][1]] }); tyre.lathe([[0, -0.05], [0.2, -0.05]], 40, axis, { tag: [0, 0, 3, 0], flip: true });
  cover.lathe([[0.205, 0.06], [0.206, 0.088], [0.195, 0.092], [0.17, 0.07], [0.12, 0.066], [0.085, 0.085], [0.05, 0.1], [0, 0.104]], 64, axis, { sharp: [2] });
  return { paint: paint.geometry(), chrome: chrome.geometry(), dark: dark.geometry(), hide: hide.geometry(), glass: glass.geometry(), lamps: lamps.geometry(), decal: decal.geometry(), tyre: tyre.geometry(), cover: cover.geometry() };
}

/** The picture for plates and dials. Everything not used stays black. */
function art(): THREE.Texture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = 1024; g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024);
  g.fillStyle = '#101010'; g.fillRect(0, 0, 512, 256); g.strokeStyle = g.fillStyle = '#e6b33a'; g.lineWidth = 6; g.strokeRect(12, 12, 488, 232); g.font = '700 120px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('CH 001', 256, 136);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

const both = (p: V3) => [-1, 1].map((k) => new THREE.Vector3(p[0] * k, p[1], p[2]));
export const starter: Design = {
  id: 'starter', name: 'Starter', year: 2000, category: 'american-classics', line: 'The plainest car that is complete.\nCopy it and make something of it.',
  facts: [{ label: 'Engine', value: '2.0 litre' }, { label: 'Power', value: '120 hp' }, { label: 'Length', value: '4.50 m' }, { label: 'Weight', value: '1.1 t' }],
  size: SIZE, paints: RECIPES, hide: [0.12, 0.06, 0.03], art, parts,
  // Only what differs from the Cadillac.
  nature: { pull: 1.1, brake: 1.15, soft: 0.6, idle: 780, full: 4200, loud: 0.75 }, views: { labels: { fins: 'Rear' }, shots: { fins: { to: [-0.2, 0.62, 1.7] } } },
  anchors: { headlamps: LEAD.flatMap(both), taillamps: REAR.flatMap(both), exhausts: both([0.5, 0.2, TAIL - 0.02]), eye: new THREE.Vector3(-0.36, 1.05, 0.2), bonnet: new THREE.Vector3(0, on(-0.95, 0)[1] + 0.17, -0.95) },
};
