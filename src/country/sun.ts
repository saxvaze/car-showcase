import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from '../core/bake';
import { LAYER, type Frame, type Quality } from '../core/types';
// three's node types fight more than they help, so shader code is untyped on purpose.
const { Fn, If, float, mix, positionWorld, shadow, shadowPositionWorld, smoothstep, uniform, vec4 } = TSL as any;

/** Half the width of each ring in metres, and how many frames may pass until it is drawn again. The car and the grass beside it are in the first. */
const RINGS = [{ half: 15, every: 1, deep: 160 }, { half: 62, every: 2, deep: 420 }, { half: 260, every: 24, deep: 1100 }];
const SIZES: Record<Quality, number[]> = { low: [1024, 1024, 1024], medium: [1536, 1536, 1024], high: [2048, 2048, 2048], ultra: [3072, 3072, 2048] };

interface Ring { light: THREE.Object3D & { target: THREE.Object3D; shadow: THREE.DirectionalLightShadow; castShadow: boolean }; node: N; half: number; every: number; deep: number; texel: number; at: N; age: number }
const Base = (THREE as N).ShadowBaseNode as new (light: THREE.Light) => N;

/**
 * Sun shadows in three rings round the car, each coarser and wider than the one before. Only the first is drawn in
 * every frame: trees and hills hardly move, so the outer rings are kept and drawn again now and then. Beyond them,
 * and for the shadow of whole mountains, `far` answers from a picture made while loading.
 */
class RingShadow extends Base {
  readonly rings: Ring[] = []; private right = uniform(new THREE.Vector3()); private up = uniform(new THREE.Vector3()); private frame = 0; private q = new THREE.Vector3(); private ahead = new THREE.Vector3(); private e = { x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3() };
  constructor(readonly sun: THREE.DirectionalLight, readonly toSun: THREE.Vector3, sizes: number[], private far: (p: N) => N, parent: THREE.Object3D) {
    super(sun); const m = new THREE.Matrix4().lookAt(toSun, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)); m.extractBasis(this.e.x, this.e.y, this.e.z); this.right.value.copy(this.e.x); this.up.value.copy(this.e.y);
    RINGS.forEach((r, i) => {
      const light = Object.assign(new THREE.Object3D(), { target: new THREE.Object3D(), castShadow: true }) as unknown as Ring['light'], s = sun.shadow.clone() as THREE.DirectionalLightShadow; light.shadow = s;
      s.mapSize.set(sizes[i], sizes[i]); s.autoUpdate = false; s.needsUpdate = true; s.camera = new THREE.OrthographicCamera(-r.half, r.half, r.half, -r.half, 1, r.deep * 2); s.camera.layers.set(LAYER.CAST); const texel = (r.half * 2) / sizes[i]; s.bias = -[0.00022, 0.0003, 0.0006][i]; s.normalBias = [0.02, 0.07, 0.3][i]; s.radius = [1.3, 1.1, 1][i];
      parent.add(light, light.target); this.rings.push({ light, node: shadow(light as never, s), half: r.half, every: r.every, deep: r.deep, texel, at: uniform(new THREE.Vector3(1e6, 0, 0)), age: 99 });
    });
  }
  /** Moves the rings along. In whole grains of the picture, so that edges do not crawl. */
  follow(at: THREE.Vector3, eye: THREE.Vector3, all = false) {
    this.frame++; const { x, y, z } = this.e; this.ahead.copy(at).sub(eye).setY(0); const l = this.ahead.length(); if (l > 0.01) this.ahead.divideScalar(l);
    this.rings.forEach((r, i) => {
      r.age++; const q = this.q.copy(at).addScaledVector(this.ahead, i === 0 ? 2 : r.half * 0.45), gone = r.at.value.distanceTo(q); if (!(all || r.age >= r.every || gone > r.half * 0.25) || (i === 2 && !all && gone < 9 && r.age < 90)) return;
      if (i === 1 && !all && gone < r.half * 0.25 && this.frame % 2) return; r.age = 0;
      const a = Math.round(q.dot(x) / r.texel) * r.texel, b = Math.round(q.dot(y) / r.texel) * r.texel, c = q.dot(z); q.set(0, 0, 0).addScaledVector(x, a).addScaledVector(y, b).addScaledVector(z, c); r.at.value.copy(q);
      r.light.target.position.copy(q); r.light.position.copy(q).addScaledVector(this.toSun, r.deep); r.light.updateMatrixWorld(true); r.light.target.updateMatrixWorld(true); r.light.shadow.needsUpdate = true;
    });
  }
  setup(builder: N) {
    return Fn(() => {
      this.setupShadowPosition(builder); const p = shadowPositionWorld, lit = float(1).toVar(), edge = (r: Ring) => { const o = p.sub(r.at); return o.dot(this.right).abs().max(o.dot(this.up).abs()).div(r.half); }, [a, b, c] = this.rings, ea = edge(a).toVar(), eb = edge(b).toVar(), ec = edge(c).toVar();
      If(ec.lessThan(0.98).and(eb.greaterThan(0.86)), () => { lit.assign(mix(c.node.x, float(1), smoothstep(0.85, 0.98, ec))); });
      If(eb.lessThan(0.98).and(ea.greaterThan(0.84)), () => { lit.assign(mix(b.node.x, lit, smoothstep(0.87, 0.97, eb))); });
      If(ea.lessThan(0.98), () => { lit.assign(mix(a.node.x, lit, smoothstep(0.85, 0.97, ea))); });
      return vec4(lit.mul(this.far(positionWorld)));
    })();
  }
}

export class Sun {
  readonly light: THREE.DirectionalLight; readonly shade: RingShadow; readonly sky: THREE.HemisphereLight;
  constructor(scene: THREE.Scene, toSun: THREE.Vector3, quality: Quality, o: { color: THREE.ColorRepresentation; power: number; sky: THREE.ColorRepresentation; ground: THREE.ColorRepresentation; soft: number }, far: (p: N) => N) {
    const l = (this.light = new THREE.DirectionalLight(o.color, o.power)); l.castShadow = true; l.position.copy(toSun).multiplyScalar(100); scene.add(l, l.target); this.shade = new RingShadow(l, toSun.clone().normalize(), SIZES[quality], far, scene); (l.shadow as N).shadowNode = this.shade;
    this.sky = new THREE.HemisphereLight(o.sky, o.ground, o.soft); scene.add(this.sky);
  }
  update(f: Frame) { this.shade.follow(f.focus, f.eye); }
}
