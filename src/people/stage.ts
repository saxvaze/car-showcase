import * as THREE from 'three/webgpu';
import { LAYER } from '../core/types';
import type { Cut } from './geo';
import type { Dressing } from './look';

/** How much of a person is drawn: close to the eye, further off and in the wet road, and only as a shadow. */
export const NEAR = 0, FAR = 1, SHADOW = 2;

/**
 * Draws everybody. All people of one kind are one draw call for each level of detail; where their bones are comes
 * out of a table. Which list is drawn depends on who is looking, so it is settled just before each drawing.
 */
export class Stage {
  readonly group = new THREE.Group();
  readonly triangles: number[][] = [];
  private lists: { who: THREE.InstancedBufferAttribute; seen: number; all: number }[][] = [];

  constructor(d: Dressing, kinds: Cut[][]) {
    kinds.forEach((levels, kind) => {
      this.triangles.push(levels.map((c) => c.triangles));
      this.lists.push(levels.map((cut, level) => {
        const g = cut.build(), who = new THREE.InstancedBufferAttribute(new Float32Array(d.rows), 1); who.setUsage(THREE.DynamicDrawUsage); g.setAttribute('who', who); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
        const mesh = new THREE.Mesh(g, d.material), list = { who, seen: 0, all: 0 }; mesh.name = `people-${kind}-${level}`; mesh.frustumCulled = false; mesh.castShadow = level === SHADOW; mesh.receiveShadow = true;
        let shadow = false; mesh.onBeforeShadow = () => { shadow = true; };
        mesh.onBeforeRender = (_r, _s, camera) => {
          const eye = (camera.layers.mask & (1 << LAYER.FINE)) !== 0;
          g.instanceCount = shadow ? (level === SHADOW ? list.all : 0) : level === SHADOW ? 0 : eye ? list.seen : level === FAR ? list.all : 0; shadow = false;
        };
        this.group.add(mesh); return list;
      }));
    });
  }

  /** Who is drawn: rows of people of one kind, those near the eye first in `near`. */
  show(kind: number, near: number[], far: number[], shade: (row: number) => boolean = () => true) {
    const [a, b, c] = this.lists[kind], put = (l: typeof a, rows: number[], seen: number) => { for (let i = 0; i < rows.length; i++) l.who.array[i] = rows[i]; l.who.needsUpdate = true; l.seen = seen; l.all = rows.length; };
    put(a, near, near.length); put(b, [...far, ...near], far.length); put(c, [...near, ...far].filter(shade), 0);
  }
}
