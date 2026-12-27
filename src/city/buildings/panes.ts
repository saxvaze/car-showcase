import * as THREE from 'three/webgpu';
import { PANE } from './material';
import { at, type Face } from './shape';

/** Gathers the glass of the shops and the boards above them. Coordinates are those of the shop: u along the wall, y up, z into the room. */
export class Panes {
  private pos: number[] = []; private nor: number[] = []; private room: number[] = []; private shop: number[] = []; private pane: number[] = []; private wall: number[] = []; private idx: number[] = [];
  get tris() { return this.idx.length / 3; }
  private quad(p: number[][], n: number[], rooms: number[][], shop: number[], pane: number[], f: Face) { const o = this.pos.length / 3; for (let i = 0; i < 4; i++) { this.pos.push(...p[i]); this.nor.push(...n); this.room.push(...rooms[i]); this.shop.push(...shop); this.pane.push(...pane); this.wall.push(f.nx, f.nz); } this.idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  /** Glass parallel to the wall, `z` metres behind it. `left` is where the shop begins, `floor` the height of its floor. */
  glass(f: Face, u0: number, u1: number, v0: number, v1: number, z: number, s: { left: number; width: number; floor: number; high: number; deep: number; interior: number; seed: number; power: number }) {
    const c = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; this.quad(c.map(([u, v]) => at(f, u, v, -z)), [f.nx, 0, f.nz], c.map(([u, v]) => [u - s.left, v - s.floor, z]), [s.width, s.interior, s.seed, s.power], [PANE.shop, s.high, s.deep, 0], f);
  }
  /** Glass at the side of a doorway, from the street to `z`. `turn` 1 looks to the right, -1 to the left. */
  side(f: Face, u: number, v0: number, v1: number, z: number, turn: 1 | -1, s: Parameters<Panes['glass']>[6]) {
    const c = turn > 0 ? [[0.08, v0], [z, v0], [z, v1], [0.08, v1]] : [[z, v0], [0.08, v0], [0.08, v1], [z, v1]]; this.quad(c.map(([d, v]) => at(f, u, v, -d)), [f.tx * turn, 0, f.tz * turn], c.map(([d, v]) => [u - s.left, v - s.floor, d]), [s.width, s.interior, s.seed, s.power], [PANE.shop, s.high, s.deep, 0], f);
  }
  /** A board with a name. It keeps the proportions of the lettering and fills the rest with its own colour. */
  board(f: Face, u0: number, u1: number, v0: number, v1: number, out: number, name: number, power: number) {
    const h = v1 - v0, k = Math.max((u1 - u0) / (h * 8), 1), a = 0.5 - k / 2, b = 0.5 + k / 2; this.quad([at(f, u0, v0, out), at(f, u1, v0, out), at(f, u1, v1, out), at(f, u0, v1, out)], [f.nx, 0, f.nz], [[a, 0, 0], [b, 0, 0], [b, 1, 0], [a, 1, 0]], [u1 - u0, 0, 0, power], [PANE.name, 0, 0, name], f);
  }
  geometry(): THREE.BufferGeometry | null {
    if (!this.idx.length) return null; const g = new THREE.BufferGeometry(), a = (n: string, d: number[], s: number) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(d), s));
    a('position', this.pos, 3); a('normal', this.nor, 3); a('aRoom', this.room, 3); a('aShop', this.shop, 4); a('aPane', this.pane, 4); a('aWall', this.wall, 2); g.setIndex(this.idx); g.computeBoundingSphere(); return g;
  }
}
