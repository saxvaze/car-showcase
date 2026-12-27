import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { hash1, type N } from '../../core/bake';
import { clamp, damp } from '../../core/math';
import { LAYER, type Bounce, type Frame, type Kit } from '../../core/types';
import { ADS, Page, type Ad } from './ads';
import { IRON, STEEL, type Batch } from './batch';
import { SIGNS } from './plan';
import { Sheet } from './type';
import { pathOf, type Step } from './wall';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, abs, attribute, cameraPosition, dFdx, dFdy, dot, float, floor, fract, length, max, mix, normalWorld, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } = TSL as any;

/** The picture is held down so that lettering stays readable; the street gets the light such a wall really throws. */
const THROW = 2.2, DOWN = 3.4;
const WIDE = 2048, GUTTER = 8, STONE = new THREE.Color(0.02, 0.02, 0.022);
interface Tile { ad: Ad; x: number; y: number; w: number; h: number; quad: THREE.QuadMesh; path: Step[]; y0: number; y1: number; middle: THREE.Vector3; size: number; due: number; mean: THREE.Color; lamps: { light: THREE.SpotLight | THREE.PointLight; share: number }[] }

/**
 * All LED walls. Their films are drawn into one picture, a few tiles a frame and the near ones first; the walls only
 * read it. So they are one draw call, blur properly far away, and look the same in the wet road and in the paint.
 */
export class Screens {
  readonly mesh: THREE.Mesh; readonly bounce: Bounce[] = [];
  private rt: THREE.RenderTarget; private tiles: Tile[] = []; private time = uniform(0); private tall: number;
  private tiny = new THREE.RenderTarget(64, 1, { depthBuffer: false }); private small: THREE.QuadMesh; private asked = false; private wait = 0; private f = new THREE.Frustum(); private pv = new THREE.Matrix4(); private ball = new THREE.Sphere();
  /** How many films may be drawn in one frame. */
  private share: number;

  constructor(private kit: Kit, batch: Batch) {
    const sheet = new Sheet(2048, 2048, false), list = ADS.map((ad) => ({ ad, w: Math.round(ad.w * ad.ppm), h: Math.round(ad.h * ad.ppm) })).sort((a, b) => b.h - a.h), rows: { y: number; h: number; x: number }[] = []; let end = 0;
    this.share = { low: 1, medium: 2, high: 4, ultra: 6 }[kit.quality];
    // Tall ones first; a lower one goes on top of the shelf where it wastes least.
    const spots = list.map((o) => { const W = o.w + GUTTER, H = o.h + GUTTER; let r = rows.filter((a) => a.x + W <= WIDE && a.h >= H).sort((a, b) => a.h - b.h)[0]; if (!r) { r = { y: end, h: H, x: 0 }; rows.push(r); end += H; } const x = r.x + GUTTER / 2, y = r.y + GUTTER / 2; r.x += W; return { ...o, x, y }; });
    this.tall = Math.ceil(end / 64) * 64;
    this.rt = new THREE.RenderTarget(WIDE, this.tall, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); this.rt.texture.colorSpace = THREE.SRGBColorSpace; this.rt.texture.anisotropy = 8; this.rt.scissorTest = true;
    const pos: number[] = [], nor: number[] = [], uvs: number[] = [], wall: number[] = [], idx: number[] = [];
    for (const o of spots) {
      const signs = SIGNS.filter((s) => s.kind === 'screen' && s.art === o.ad.id); if (!signs.length) continue;
      const path = pathOf(signs), long = path[path.length - 1].s, y0 = signs[0].y - signs[0].h / 2, y1 = y0 + signs[0].h, page = new Page(sheet, uv().mul(vec2(o.ad.w, o.ad.h)), this.time, o.ad.ppm);
      const film = new THREE.NodeMaterial(); film.fragmentNode = vec4(o.ad.draw(page).clamp(0, 1), 1); film.depthTest = film.depthWrite = false; film.name = o.ad.id;
      const e = 0.6, u = (s: number) => (o.x + e + (o.w - 2 * e) * (s / long)) / WIDE, v0 = (o.y + e) / this.tall, v1 = (o.y + o.h - e) / this.tall, base = pos.length / 3;
      path.forEach((p, i) => { for (const [y, v] of [[y0, v0], [y1, v1]]) { pos.push(p.x, y, p.z); nor.push(p.nx, 0, p.nz); uvs.push(u(p.s), v); wall.push(p.s, y - y0, o.ad.gain); } if (i) { const k = base + i * 2; idx.push(k - 2, k, k + 1, k - 2, k + 1, k - 1); } });
      const mid = path[path.length >> 1], a = path[0], z = path[path.length - 1], middle = new THREE.Vector3((a.x + z.x + mid.x) / 3, (y0 + y1) / 2, (a.z + z.z + mid.z) / 3);
      this.tiles.push({ ad: o.ad, x: o.x, y: o.y, w: o.w, h: o.h, quad: new THREE.QuadMesh(film), path, y0, y1, middle, size: Math.hypot(long, y1 - y0) / 2, due: 0, mean: new THREE.Color(0.2, 0.2, 0.2), lamps: [] });
      this.cabinet(batch, path, y0, y1, signs[0].out, o.ad.id.startsWith('ticker'));
    }
    sheet.done();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setAttribute('wall', new THREE.Float32BufferAttribute(wall, 3)); g.setIndex(idx); g.computeBoundingSphere();
    this.mesh = new THREE.Mesh(g, this.material()); this.mesh.name = 'screens'; this.mesh.layers.enable(LAYER.PROBE);
    // The mean colour of every film, for the light it throws: one row of pixels, one for each tile.
    const reader = new THREE.NodeMaterial(); reader.depthTest = reader.depthWrite = false;
    reader.fragmentNode = Fn(() => { const k = floor(uv().x.mul(64)); let c: N = vec3(0); this.tiles.forEach((t, i) => { let sum: N = vec3(0); for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) sum = sum.add(texture(this.rt.texture, vec2((t.x + (t.w * (a + 0.5)) / 4) / WIDE, (t.y + (t.h * (b + 0.5)) / 4) / this.tall)).level(5).rgb); c = c.add(sum.div(16).mul(abs(k.sub(i)).lessThan(0.5).select(float(1), float(0)))); }); return vec4(c.sqrt(), 1); })();
    this.small = new THREE.QuadMesh(reader);
  }

  /** The box behind a screen: a frame, ribs, and a walkway for whoever changes the modules. */
  private cabinet(b: Batch, path: Step[], y0: number, y1: number, out: number, slim: boolean) {
    const e = slim ? 0.07 : 0.14, long = path[path.length - 1].s, end = (at: number, w: number): Step[] => { const p = at ? path[path.length - 1] : path[0], rx = p.nz, rz = -p.nx, k = at ? 0 : -w; return [{ ...p, x: p.x + rx * k, z: p.z + rz * k }, { ...p, x: p.x + rx * (k + w), z: p.z + rz * (k + w) }]; };
    b.ribbon(path, y0, y1, -out + 0.05, -0.03, IRON); b.ribbon(path, y1, y1 + e, -out + 0.02, 0.07, STEEL); b.ribbon(path, y0 - e, y0, -out + 0.02, 0.07, STEEL); for (const at of [0, 1]) b.ribbon(end(at, e), y0 - e, y1 + e, -out + 0.02, 0.07, STEEL);
    if (slim || long > 28 || y0 < 7.9) return;
    const y = y0 - 1.25, at = (s: number) => { const i = Math.max(1, path.findIndex((p) => p.s >= s)), p = path[i - 1], q = path[i], k = (s - p.s) / (q.s - p.s || 1); return { x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k, nx: p.nx + (q.nx - p.nx) * k, nz: p.nz + (q.nz - p.nz) * k, s }; };
    b.ribbon(path, y - 0.05, y, -out + 0.05, 0.5, IRON); for (const h of [0.52, 1.02]) b.ribbon(path, y + h, y + h + 0.035, 0.45, 0.485, STEEL);
    for (let s = 0.02, n = Math.round(long / 1.6); s < long; s += (long - 0.06) / n) { const p = at(s), q = at(Math.min(long, s + 0.04)); b.ribbon([p, q], y, y + 1.02, 0.45, 0.485, STEEL); b.ribbon([p, q], y - 0.32, y - 0.05, -out + 0.05, 0.42, STEEL); }
  }

  private material() {
    const m = new THREE.MeshBasicNodeMaterial(), size = vec2(WIDE, this.tall), wall = attribute('wall', 'vec3');
    m.colorNode = Fn(() => {
      const at = uv().mul(size).toVar(), foot = max(length(dFdx(at)), length(dFdy(at))).toVar(), near = smoothstep(0.5, 0.2, foot).toVar();
      // Far away a picture, close up single lamps on black.
      const soft = texture(this.rt.texture, uv()).rgb, hard = texture(this.rt.texture, floor(at).add(0.5).div(size)).level(0).rgb, cell = fract(at).sub(0.5), dot_ = smoothstep(0.4, 0.4 - 0.16, length(max(abs(cell).sub(0.14), 0)).add(0.12));
      const col = mix(soft, hard.mul(dot_).mul(1.75), near).toVar();
      // Panels of about a metre: hair-thin seams, and never two of quite the same brightness.
      const panel = wall.xy.div(0.96), seam = abs(fract(panel).sub(0.5)).toVar(), thin = length(TSL.fwidth(panel) as N);
      col.mulAssign(hash1(floor(panel)).mul(0.07).add(0.965)); col.mulAssign(smoothstep(0.494, 0.499, max(seam.x, seam.y)).mul(0.4).mul(smoothstep(0.06, 0.012, thin)).oneMinus());
      const look = cameraPosition.sub(positionWorld).normalize(), flat = dot(normalWorld, look).abs().clamp(0, 1); col.mulAssign(flat.pow(0.55).mul(0.8).add(0.2));
      return col.mul(wall.z).add(0.0035);
    })();
    return m;
  }

  private draw(list: Tile[]) {
    const r = this.kit.renderer, was = r.getRenderTarget(), clear = r.autoClear, tone = r.toneMapping; r.autoClear = false; r.toneMapping = THREE.NoToneMapping;
    list.forEach((t, i) => { this.rt.viewport.set(t.x, t.y, t.w, t.h); this.rt.scissor.set(t.x, t.y, t.w, t.h); this.rt.texture.generateMipmaps = i === list.length - 1; r.setRenderTarget(this.rt); t.quad.render(r); });
    r.setRenderTarget(was); r.autoClear = clear; r.toneMapping = tone;
  }

  /** Reads what the films shine like just now. */
  private async measure() {
    const r = this.kit.renderer, was = r.getRenderTarget(); r.setRenderTarget(this.tiny); this.small.render(r); r.setRenderTarget(was);
    const px = (await r.readRenderTargetPixelsAsync(this.tiny, 0, 0, 64, 1)) as Uint8Array; return this.tiles.map((_, i) => { const c = (k: number) => (px[i * 4 + k] / 255) ** 2; return new THREE.Color(c(0), c(1), c(2)); });
  }

  /** Draws every film a few times, hangs the lamps that carry their light and says how brightly each wall shines. */
  async open() {
    const sums = this.tiles.map(() => new THREE.Color(0, 0, 0)), times = [3, 7.5, 13]; for (const t of times) { this.time.value = t; this.draw(this.tiles); (await this.measure()).forEach((c, i) => sums[i].add(c)); }
    this.tiles.forEach((t, i) => {
      t.mean.copy(sums[i]).multiplyScalar(1 / times.length); const long = t.path[t.path.length - 1].s, high = t.y1 - t.y0, shine = t.mean.clone().multiplyScalar(t.ad.gain * THROW), y = (t.y0 + t.y1) / 2, slim = t.ad.id.startsWith('ticker');
      for (let k = 0; k + 1 < t.path.length; k++) { const p = t.path[k], q = t.path[k + 1], l = Math.hypot(q.x - p.x, q.z - p.z); if (l < 2) continue; this.bounce.push({ x: (p.x + q.x) / 2, y, z: (p.z + q.z) / 2, w: Math.abs(q.x - p.x) + Math.abs(p.nx) * 1.2, h: high, d: Math.abs(q.z - p.z) + Math.abs(p.nz) * 1.2, color: STONE, emissive: shine }); }
      // Lamps hang low on the wall and look down into the street, where the light is wanted.
      const spots = slim ? Math.round(long / 9) : t.path.length > 2 ? 2 : long > 15 ? 2 : 1; for (let k = 0; k < spots; k++) {
        const s = ((k + 0.5) / spots) * long, i1 = Math.max(1, t.path.findIndex((p) => p.s >= s)), p = t.path[i1 - 1], q = t.path[i1], f = (s - p.s) / (q.s - p.s), x = p.x + (q.x - p.x) * f, z = p.z + (q.z - p.z) * f, share = (long * high) / spots, h = t.y0 + Math.min(high * 0.4, 8), far = slim ? 4 : 14;
        const light = this.kit.lamps.add({ at: [x + p.nx * 0.5, slim ? t.y0 : h, z + p.nz * 0.5], color: '#ffffff', power: 1, reach: slim ? 13 : 60, cone: { to: [x + p.nx * (0.5 + far), slim ? 0 : h - 7, z + p.nz * (0.5 + far)], angle: 1.38, soft: 0.85 } }) as THREE.SpotLight; t.lamps.push({ light, share });
      }
      this.shine(t);
    });
  }
  private shine(t: Tile) { const top = Math.max(t.mean.r, t.mean.g, t.mean.b, 1e-3); for (const l of t.lamps) { l.light.color.copy(t.mean).multiplyScalar(1 / top); this.kit.lamps.power(l.light, top * t.ad.gain * l.share * THROW * DOWN); } }

  update(f: Frame, camera?: THREE.Camera) {
    this.time.value = f.t;
    if (camera) this.f.setFromProjectionMatrix(this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), THREE.WebGPUCoordinateSystem);
    // Whoever waited longest for its distance goes first; what is behind the camera still shines in the paint, but may stutter.
    for (const t of this.tiles) { const d = Math.max(8, t.middle.distanceTo(f.eye) - t.size), seen = !camera || this.f.intersectsSphere(this.ball.set(t.middle, t.size)); t.due += (f.dt * clamp((40 / d) * (seen ? 1 : 0.35), 0.03, 1)) * (t.ad.id.startsWith('ticker') ? 2 : 1); }
    if (f.dt > 0) { const next = this.tiles.filter((t) => t.due > 0.004).sort((a, b) => b.due - a.due).slice(0, this.share); if (next.length) { this.draw(next); for (const t of next) t.due = 0; } }
    if ((this.wait -= f.dt) < 0 && !this.asked && f.dt > 0) { this.wait = 0.35; this.asked = true; void this.measure().then((c) => { c.forEach((x, i) => (this.goal[i] = x)); this.asked = false; }); }
    this.goal.forEach((c, i) => { const m = this.tiles[i].mean; m.r = damp(m.r, c.r, 0.25, f.dt); m.g = damp(m.g, c.g, 0.25, f.dt); m.b = damp(m.b, c.b, 0.25, f.dt); this.shine(this.tiles[i]); });
  }
  private goal: THREE.Color[] = [];
}
