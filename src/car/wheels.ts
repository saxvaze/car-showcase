import { aim, range, Shape, type V2, type V3 } from './geo';

/** One wheel about the x axis, its good side towards +x. Tags of the rubber: white wall, tread, picture. */
export function wheel(): { rubber: Shape; bright: Shape } {
  const rubber = new Shape(), bright = new Shape(), axis = aim([0, 0, 0], [1, 0, 0]);
  // Inner bead, shoulder, four grooves, outer shoulder, wide white band, bead.
  const side: V2[] = [[0.205, -0.082], [0.225, -0.096], [0.262, -0.105], [0.3, -0.1], [0.325, -0.088], [0.34, -0.074]], g = 0.009, tread: V2[] = [];
  for (const x of [-0.045, -0.015, 0.015, 0.045]) { const r = 0.35 - 3.2 * x * x * 0.45; tread.push([r, x - 0.0042], [r - g, x - 0.0028], [r - g, x + 0.0028], [r, x + 0.0042]); }
  const out: V2[] = [[0.3405, 0.074], [0.333, 0.0815], [0.325, 0.088], [0.3165, 0.0935], [0.306, 0.0975], [0.3005, 0.0985], [0.2985, 0.1015], [0.2935, 0.1035], [0.278, 0.1065], [0.262, 0.1075], [0.245, 0.1065], [0.23, 0.1025], [0.217, 0.0955], [0.2095, 0.087], [0.205, 0.08]];
  const P: V2[] = [...side, [0.3445, -0.068], ...tread, [0.3445, 0.068], ...out], t0 = side.length, white = P.length - out.length + 6;
  const sharp = [t0, ...tread.map((_, i) => t0 + 1 + i), t0 + tread.length + 1];
  rubber.lathe(P, 112, axis, { sharp, tag: (_, j) => [j >= white ? 1 : 0, j > t0 && j <= t0 + tread.length ? 1 : 0, 0, 0], uv: (i, j) => [i / 112, P[j][1]] });
  // Painted ring of the rim, a thin red line between white wall and cover.
  rubber.lathe([[0.2135, 0.086], [0.2125, 0.0925], [0.209, 0.0935], [0.2065, 0.088]], 72, axis, { tag: [0, 0, 2, 0] });
  // "Sombrero": turned-up brim, deep dish, crown with fine rings, small crest in the middle.
  const cover: V2[] = [[0.2085, 0.066], [0.209, 0.084], [0.2075, 0.0925], [0.203, 0.0965], [0.1965, 0.0955], [0.188, 0.0895], [0.176, 0.08], [0.162, 0.0725], [0.148, 0.0705], [0.135, 0.0745], [0.1245, 0.083], [0.1175, 0.095], [0.113, 0.108], [0.1085, 0.1195], [0.101, 0.1285], [0.0905, 0.1335], [0.08, 0.1345], [0.0745, 0.132], [0.071, 0.1315], [0.068, 0.1335], [0.0645, 0.1318], [0.061, 0.1342], [0.0575, 0.1325], [0.054, 0.1352], [0.0505, 0.134], [0.047, 0.1368], [0.042, 0.1376], [0.0385, 0.136], [0.037, 0.132], [0, 0.132]];
  bright.lathe(cover, 96, axis, { sharp: [28] });
  rubber.lathe([[0.0365, 0.1325], [0.026, 0.1365], [0.013, 0.1385], [0, 0.139]], 36, axis, { tag: [0, 0, 1, 0], uv: (i, j) => { const k = [1, 0.72, 0.36, 0][j], a = (i / 36) * Math.PI * 2; return [0.625 + Math.sin(a) * k * 0.12, 0.875 + Math.cos(a) * k * 0.12]; } });
  // Back of the wheel: drum and plate, seen past the tyre when the wheels are turned.
  rubber.lathe([[0, -0.06], [0.13, -0.06], [0.15, -0.05], [0.16, 0.0], [0.2, 0.01], [0.208, 0.03]], 48, axis, { tag: [0, 0, 3, 0] });
  void range; return { rubber, bright };
}
export const WHEELS: { at: V3; front: boolean; left: boolean }[] = [];
