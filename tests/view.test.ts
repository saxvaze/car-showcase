import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { type Engine, View } from '../src/core/engine';

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
/** The steps of the picture for a screen of which only a share is really drawn. Nothing is drawn here. */
const view = (scale: number) => { const engine = { renderer: {}, quality: 'high', scale } as unknown as { scale: number }, v = new View(engine as unknown as Engine, new THREE.Scene(), new THREE.PerspectiveCamera()) as Any; v.build(); return { engine, v, up: v.steps.find((s: Any) => s.isTAAUNode), pass: v.pass }; };

// It looks up depth and motion by counting the points of the picture it is given. Once that picture was blown up first: it then read the
// motion of other places, and everything but a full-size picture was smeared and drawn double.
it('the smoothing over time gets its picture in the size of depth and motion', () => { for (const s of [0.45, 0.63, 0.8]) { const { up, pass } = view(s); expect(pass.getResolutionScale()).toBe(s); expect(up.beautyNode.getResolutionScale()).toBe(s); } });
it('and still does after the size has changed while driving', () => { const { engine, v, up, pass } = view(0.63); engine.scale = 0.5; v.fit(); expect(pass.getResolutionScale()).toBe(0.5); expect(up.beautyNode.getResolutionScale()).toBe(0.5); });
it('draws every step in full where nothing is rebuilt', () => { const { v, up } = view(1); expect(up).toBeUndefined(); expect(v.pass.getResolutionScale()).toBe(1); });
