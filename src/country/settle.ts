import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { ramp, type N } from '../core/bake';
import { LAYER, type Part } from '../core/types';
import { Build, buildMaterial } from './build';
import { at, lean } from './course';
import type { Land } from './heights';
import { barn, cabin, farm, hut } from './houses';
import { BRIDGES, MILL, type Site, SITES } from './sites';
import { createSmoke } from './smoke';
import { POLE, POLES } from './stand';
import type { Ground } from './terrain';
import { bridge, factory, mill, pole, span, station } from './works';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, attribute, cameraViewMatrix, mix, positionWorld, property, texture, varying, vec3, vec4 } = TSL as any;

/** A painted sign. Names are made up. */
function sign(s: { text: string[]; w: number; h: number; back: string; ink: string }): THREE.Mesh {
  const c = document.createElement('canvas'), round = s.w === s.h; c.width = 1024; c.height = Math.max(64, Math.round((1024 * s.h) / s.w)); const g = c.getContext('2d')!, H = c.height; g.fillStyle = s.back; g.fillRect(0, 0, 1024, H); g.fillStyle = g.strokeStyle = s.ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (round) { g.lineWidth = 26; g.beginPath(); g.arc(512, 512, 470, 0, 7); g.stroke(); g.font = '900 430px "Arial Black", Impact, sans-serif'; g.fillText(s.text[1], 512, 600, 800); g.font = '800 130px "Arial Narrow", Arial, sans-serif'; g.fillText(s.text[0], 512, 290, 690); } else { g.font = `900 ${H * 0.62}px Georgia, serif`; g.fillText(s.text[0], 512, H * 0.54, 970); }
  g.globalCompositeOperation = 'source-atop'; for (let i = 0; i < 260; i++) { const a = Math.sin(i * 12.9898) * 43758.5, x = (a - Math.floor(a)) * 1024, b = Math.sin(i * 78.233) * 12543.1, y = (b - Math.floor(b)) * H; g.fillStyle = `rgba(${i % 3 ? '120,96,70' : '60,40,26'},${0.05 + 0.1 * (i % 4)})`; g.beginPath(); g.ellipse(x, y, 3 + (i % 9) * 2, 2 + (i % 5), i, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const mesh = new THREE.Mesh(round ? new THREE.CircleGeometry(s.w / 2, 40) : new THREE.PlaneGeometry(s.w, s.h), new THREE.MeshStandardNodeMaterial({ map: t, roughness: 0.55 })); mesh.receiveShadow = true; return mesh;
}

/** Everything people have built out here. */
export function createSettle(land: Land, ground: Ground, sun: THREE.Vector3): Part & { wheel: THREE.Object3D; material: THREE.Material } {
  const object = new THREE.Group(), material = buildMaterial(ground), hold = (s: { x: number; z: number; yaw: number }, y: number) => { const g = new THREE.Group(); g.position.set(s.x, y, s.z); g.rotation.y = s.yaw; object.add(g); return g; }; object.name = 'built';
  // Gravel where wheels and feet have worn the grass away. It hugs the ground and frays into it.
  const oN = property('vec3', 'yN'), dust = new THREE.MeshStandardNodeMaterial({ metalness: 0, roughness: 0.95 }) as N; dust.colorNode = Fn(() => { const p = positionWorld.xz, e = varying(attribute('edge', 'float')), a = texture(ground.sheets.gravel, p.div(1.1)).toVar(), b = texture(ground.sheets.patch, p.div(9)).toVar(), c = texture(ground.sheets.patch, p.div(2.3)).toVar(), t = texture(ground.sheets.gravelBump, p.div(1.1)).xy.sub(0.5).mul(1.2); oN.assign(vec3(t.x, 1, t.y).normalize()); const color = mix(mix(vec3(0.19, 0.155, 0.105), vec3(0.26, 0.22, 0.16), b.x), mix(vec3(0.13, 0.12, 0.1), vec3(0.36, 0.335, 0.29), a.y).mul(a.x.mul(0.6).add(0.5)), ramp(0.35, 0.6, c.y)); return vec4(color.mul(b.z.mul(0.3).add(0.82)), ramp(0.42, 0.56, e.mul(1.15).add(c.x.sub(0.5).mul(1.3)).add(b.y.sub(0.5).mul(0.8)).add(a.x.mul(0.12)))); })(); dust.normalNode = cameraViewMatrix.mul(vec4(oN, 0)).xyz.normalize(); dust.alphaTest = 0.5; dust.polygonOffset = true; dust.polygonOffsetFactor = -1; dust.polygonOffsetUnits = -3; dust.envMapIntensity = 0;
  /** `inside(x, z)` in the space of the site: 1 in the middle of the yard, 0 outside. */
  const yard = (s: Site, x0: number, x1: number, z0: number, z1: number, inside: (x: number, z: number) => number) => {
    const st = 1, w = Math.round((x1 - x0) / st) + 1, h = Math.round((z1 - z0) / st) + 1, P: number[] = [], E: number[] = [], I: number[] = [], c = Math.cos(s.yaw), k = Math.sin(s.yaw); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = x0 + i * st, z = z0 + j * st, X = s.x + x * c + z * k, Z = s.z - x * k + z * c, off = land.away(X, Z); P.push(X, land.y(X, Z) + 0.035, Z); E.push(off < 3.9 ? 0 : inside(x, z)); if (i && j) { const q = j * w + i; if (Math.max(E[q], E[q - 1], E[q - w], E[q - w - 1]) > 0) I.push(q - w - 1, q - 1, q - w, q - w, q - 1, q); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('edge', new THREE.Float32BufferAttribute(E, 1)); g.setIndex(I); g.computeVertexNormals(); const m = new THREE.Mesh(g, dust); m.receiveShadow = true; m.name = `yard ${s.id}`; object.add(m);
  }, soft = (d: number) => Math.min(1, Math.max(0, 1 - d)), box = (x: number, z: number, a: number, b: number, c: number, d: number, e = 2) => soft(Math.hypot(Math.max(a - x, 0, x - b), Math.max(c - z, 0, z - d)) / e);
  let smoke: THREE.Mesh | null = null; SITES.forEach((s, i) => {
    const y = land.y(s.x, s.z), g = hold(s, y); let b: Build; const reach = Math.abs(s.d);
    if (s.id === 'station') { const t = station(); b = t.build; for (const q of t.signs) { const m = sign(q); m.position.copy(q.at); m.rotation.y = q.turn + Math.PI; g.add(m); } yard(s, -24, 24, -22, 12, (x, z) => Math.max(box(x, z, -13, 13, -14, 9, 3), box(x, z, -19, -9, -22, -8, 3), box(x, z, 9, 19, -22, -8, 3))); }
    else if (s.id === 'factory') { const f = factory(); b = f.build; g.updateMatrixWorld(true); smoke = createSmoke(f.mouths.map((m) => ({ ...m, at: m.at.clone().applyMatrix4(g.matrixWorld) })), ground, sun); yard(s, -62, 62, -48, 52, (x, z) => box(x, z, -44, 52, -32, 38, 9)); }
    else { b = s.id === 'farm' ? farm(41 + i) : s.id === 'barn' ? barn(41 + i) : s.id === 'cabin' ? cabin(41 + i) : hut(41 + i); const a = Math.cos(s.turn), k = Math.sin(s.turn); yard(s, -12, 12, -Math.ceil(reach) - 4, 8, (x, z) => { const bend = x - (z < -6 ? ((-z - 6) * k) / a : 0); return Math.max(box(x, z, -4.5, 4.5, s.id === 'hut' ? -4 : -9, 5, 3) * 0.7, z < -3 ? box(bend + Math.sin(z * 0.16) * 0.7, 0, -1.5, 1.5, 0, 0, 1.2) * (Math.abs(bend + Math.sin(z * 0.16) * 0.7) < 0.35 ? 0.35 : 1) : 0); }); }
    g.add(b.mesh(material, s.id));
  }); if (smoke) object.add(smoke);
  // The mill stands on the level of the river; its wheel turns with the water.
  const w = mill(), level = BRIDGES.reduce((a, c) => Math.max(a, c.level), 0), place = hold(MILL, level + 0.1); place.add(w.build.mesh(material, 'mill')); const wheel = w.wheel.mesh(material, 'mill wheel'); wheel.position.copy(w.hub); place.add(wheel);
  for (const b of BRIDGES) { const p = at(b.s), g = new THREE.Group(); g.position.set(p.x, p.y, p.z); g.rotation.set(Math.atan(p.rise), p.yaw, Math.atan(lean(p.k)), 'YXZ'); g.add(bridge(b.cross, p.y - b.level).mesh(material, 'bridge')); object.add(g); }
  // A line of poles brings power to the farm and the filling station.
  const line = new Build(900), a = new THREE.Vector3(), e = new THREE.Vector3(); let had = false; for (const s of POLES) { const p = at(s), d = POLE; a.set(p.x + Math.cos(p.yaw) * d, 0, p.z - Math.sin(p.yaw) * d); a.y = land.y(a.x, a.z); pole(line, a.x, a.y, a.z, p.yaw); if (had) span(line, e, a, p.yaw); e.copy(a); had = true; } object.add(line.mesh(material, 'poles'));
  object.traverse((o) => { if ((o as THREE.Mesh).isMesh && ['factory', 'mill', 'farm', 'barn', 'station'].includes(o.name)) o.layers.enable(LAYER.PROBE); });
  return { object, wheel, material, update: (f) => { wheel.rotation.z = -f.t * 0.55; } };
}
