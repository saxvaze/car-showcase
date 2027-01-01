/** Everything of one kind: east, height, south, scale, and turn, tint, and two free numbers. */
export class Spots { data: number[] = []; get count() { return this.data.length / 8; } add(x: number, y: number, z: number, k: number, yaw: number, tint: number, a = 0, b = 0) { this.data.push(x, y, z, k, yaw, tint, a, b); } }
