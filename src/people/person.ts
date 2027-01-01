import { clamp, damp, lerp, rng, smooth, turn } from '../core/math';
import type { Kind } from './cast';
import { hop, stand, walk, type Gait, type Going, type Legs } from './gait';
import type { V3 } from './geo';
import { Body, Bones, pose, type Pose } from './rig';

/** What the arms do when there is nothing to do. */
export type Habit = 'free' | 'pockets' | 'one' | 'strap' | 'umbrella';
/** What somebody is busy with besides walking, from the rules. */
export interface Doing {
  /** Looks there; null looks where the feet go. */
  look: V3 | null;
  /** 0 the eyes only, 1 with the shoulders too. */
  turn: number;
  act: 'none' | 'point' | 'photo' | 'video' | 'talk' | 'listen' | 'wave';
  /** Seconds since that began, and how long it goes on. */
  t: number; long: number; joy: number;
}
/** The steps of taking a picture, seconds from the start: out of the pocket, up to the eye, down to look at it, away. */
export const SHOT = { grab: 0.5, up: 1.35, look: 1.0, away: 0.6 };

/** One human being: walks, looks, breathes, holds things. */
export class Person {
  readonly body: Body; readonly legs: Legs; readonly pose: Pose = pose(); gait: Gait; readonly doing: Doing = { look: null, turn: 0.3, act: 'none', t: 0, long: 0, joy: 0 };
  /** Where the lens and the screen of the telephone are, once it is up. */
  lens: V3 = [0, 0, 0]; screen: V3 = [0, 0, 0]; phoneUp = 0; reading = false; /** What is on it. */ private low: V3 = [0, 0, 0];
  private r; private blink = 2; private lean = 0; private leanTo = 0.7; private leanIn = 3; private wander: V3 = [0, 0, 0]; private wanderIn = 1; private headYaw = 0; private headPitch = 0; private eyeYaw = 0; private eyePitch = 0; private twist = 0; private smile = 0; private breath: number; /** Arms up, 0..1; knees that give after a leap, metres; was in the air. */ private fling = 0; private give = 0; private flew = false; /** Where the body was last. */ private was = { x: 0, z: 0 };
  constructor(readonly kind: Kind, bones: Bones, readonly scale: number, readonly habit: Habit, seed: number, b: { x: number; z: number; yaw: number }, readonly ground: (x: number, z: number) => number) {
    const f = kind.frame, r = (this.r = rng(seed)); this.body = new Body(bones, scale, kind.id); this.breath = r.range(0, 9);
    this.was.x = b.x; this.was.z = b.z; this.legs = { half: f.hipX * 1.02 * scale, step: kind.gait.step * r.range(0.96, 1.05), size: (f.tall * scale) / 1.75, ankle: f.ankle * scale, heel: 0.052 * scale, ball: 0.13 * scale, out: 0.13 + r.range(0, 0.08) }; this.gait = stand(b, this.legs, ground);
  }
  /** Begins to do something with the hands. */
  begin(act: Doing['act'], long: number) { const d = this.doing; if (d.act === act && act === 'none') return; d.act = act; d.t = 0; d.long = long; this.reading = false; this.body.ease(); }
  /** Puts them somewhere else, already in their stride. */
  put(to: Going) { const b = { ...to, x: to.x - to.vx * 1.6, z: to.z - to.vz * 1.6 }; this.gait = stand(b, this.legs, this.ground); this.body.reset(); this.reading = false; for (let i = 0; i < 96; i++) { b.x += b.vx / 60; b.z += b.vz / 60; walk(this.gait, b, this.legs, this.ground, 1 / 60); } this.headYaw = this.twist = this.eyeYaw = 0; this.doing.act = 'none'; this.phoneUp = this.fling = this.give = 0; this.flew = false; this.was.x = b.x; this.was.z = b.z; }

  move(b: Going, dt: number) {
    if (dt <= 0) return;
    // Hands are placed against where the body is now, not where it was: in a run that is a hand's width.
    const { P } = this.body, gx = b.x - this.was.x, gz = b.z - this.was.z; for (let i = 0; i < P.length; i += 3) { P[i] += gx; P[i + 2] += gz; } this.was.x = b.x; this.was.z = b.z;
    const { pose: p, doing: d, r, gait: g } = this, st = this.kind.gait, k = (this.kind.frame.tall * this.scale) / 1.75; walk(g, b, this.legs, this.ground, dt); this.breath += dt * lerp(1.5, 1.9, g.go);
    // Weight goes from one leg to the other now and then.
    this.leanIn -= dt; if (this.leanIn < 0) { this.leanIn = r.range(3.5, 9); this.leanTo = -Math.sign(this.leanTo) * r.range(0.45, 1); } this.lean = damp(this.lean, g.go < 0.12 && g.L.down && g.R.down ? this.leanTo : 0, 0.34, dt); p.lean = this.lean; p.sink = 0.012 * Math.abs(this.lean);
    // A leap: the body goes up with the feet, and the knees give when it comes down.
    const air = b.air ?? 0; if (air > 0 && !this.flew) this.body.ease(); this.flew = air > 0; this.fling = damp(this.fling, air > 0 && air < 0.75 ? 1 : 0, air > 0 ? 0.06 : 0.14, dt); this.give = damp(this.give, air > 0.55 ? 0.085 : 0, air > 0.55 ? 0.05 : 0.11, dt); p.sink += (this.give - hop(air)) / this.scale;
    p.stoop = st.stoop; p.breath = Math.sin(this.breath); p.roll = 0; p.pitch = -0.16 * this.fling; p.shrug = this.fling * 0.8; p.headRoll = this.lean * -0.03;

    // Where to look. Eyes first, then the head, the shoulders last.
    this.wanderIn -= dt; if (this.wanderIn < 0) { this.wanderIn = r.range(1.2, 4.5); this.wander = [r.range(-0.55, 0.55) * (r.chance(0.6) ? 0.4 : 1.4), r.range(-0.16, 0.05), 0]; if (r.chance(0.35)) this.blink = Math.min(this.blink, 0.02); }
    let wantYaw = this.wander[0], wantPitch = this.wander[1]; const eye: V3 = this.body.spot('head', [0, 0.086 * this.kind.frame.skull, -0.07]);
    const at = this.reading ? this.low : d.look; if (at) { const dx = at[0] - eye[0], dy = at[1] - eye[1], dz = at[2] - eye[2]; wantYaw = turn(b.yaw, Math.atan2(-dx, -dz)); wantPitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.9, 0.5); if (Math.abs(wantYaw) > 2.2) wantYaw = Math.sign(this.headYaw || wantYaw) * 1.2; }
    const busy = d.look ? 1 : 0, share = d.turn; this.twist = damp(this.twist, clamp(wantYaw * 0.32 * share, -0.45, 0.45), 0.3, dt); const rest = wantYaw - this.twist * 0.8;
    this.headYaw = damp(this.headYaw, clamp(rest * lerp(0.72, 0.92, busy) * (d.look ? smooth(-0.2, 0.25, share) : 1), -1.15, 1.15), 0.13, dt); this.headPitch = damp(this.headPitch, clamp(wantPitch * 0.75, -0.7, 0.35), 0.13, dt);
    const ey = clamp(rest - this.headYaw, -0.62, 0.62), ep = clamp(wantPitch - this.headPitch, -0.45, 0.35); if (Math.abs(ey - this.eyeYaw) > 0.45 && this.blink > 0.25) this.blink = 0.03; this.eyeYaw = damp(this.eyeYaw, ey, 0.024, dt); this.eyePitch = damp(this.eyePitch, ep, 0.024, dt);
    p.twist = this.twist; p.headYaw = this.headYaw; p.headPitch = this.headPitch; p.eyeYaw = this.eyeYaw; p.eyePitch = this.eyePitch;
    this.blink -= dt; p.blink = this.blink < 0 ? Math.sin(clamp(-this.blink / 0.17, 0, 1) * Math.PI) ** 0.7 : 0; if (this.blink < -0.17) this.blink = r.range(1.6, 5.5);
    this.smile = damp(this.smile, d.joy, 0.22, dt); p.smile = this.smile; p.brow = this.smile * 0.5 + (d.act === 'none' && d.look ? 0.5 : 0) + 0.6 * this.fling; p.jaw = 0.55 * this.fling;

    // Arms at rest.
    for (const [a, side] of [[p.L, -1], [p.R, 1]] as const) {
      a.reach = 0; a.swing = -0.04 - st.stoop * 0.4; a.out = 0.13; a.elbow = 0.27; a.turn = -0.25; a.wrist = 0.05; a.curl = [0.25, 0.22, 0.34];
      const left = side < 0; if (this.habit === 'pockets' || (this.habit === 'one' && !left) || (this.habit === 'umbrella' && !left && this.kind.id === 'overcoat')) this.pocket(a, side, 1, k); if (this.habit === 'umbrella' && left) { a.curl = [0.9, 1.25, 1.35]; a.elbow = 0.2; a.out = 0.27; }
      if (this.habit === 'strap' && left) { a.reach = 1; a.at = this.body.spot('chest', [side * 0.14, -0.075, -0.17]); a.elbowTo = this.way('chest', [side * 0.6, -1, 0.1]); a.along = this.way('chest', [side * 0.04, 1, 0.1]); a.thumb = this.way('chest', [-side * 0.75, -0.25, 0.6]); a.curl = [0.8, 1.2, 1.3]; }
    }
    // Arms fly up and out; a hand that holds the umbrella or a strap keeps it.
    if (this.fling > 0.001) for (let i = 0; i < 2; i++) { if (!i && (this.habit === 'umbrella' || this.habit === 'strap')) continue; const a = i ? p.R : p.L, w = this.fling; a.reach *= 1 - w; a.swing = lerp(a.swing, 0.45, w); a.out = lerp(a.out, 0.85, w); a.elbow = lerp(a.elbow, 1.15, w); for (let n = 0; n < 3; n++) a.curl[n] = lerp(a.curl[n], 0.12, w); }
    p.phone.on = 0; this.phoneUp = 0; if (d.act !== 'none') { d.t += dt; this.perform(d, p, b, k, eye, dt); if (d.t >= d.long) this.begin('none', 0); }
    this.body.solve(b.x, b.z, b.yaw, g, this.legs, p, st, dt);
  }

  private way(bone: 'chest' | 'head' | 'pelvis', v: V3): V3 { const o = this.body.spot(bone), q = this.body.spot(bone, v); return [q[0] - o[0], q[1] - o[1], q[2] - o[2]]; }
  /** Hand in the coat pocket. */
  private pocket(a: Pose['L'], side: number, w: number, k: number) { a.reach = Math.max(a.reach, w); a.at = this.body.spot('pelvis', [side * this.kind.pocket * k, (this.kind.id === 'camel' || this.kind.id === 'overcoat' ? 0.035 : 0.1) * k, -0.035 * k]); a.elbowTo = this.way('pelvis', [side * 0.6, -0.4, 0.85]); a.along = this.way('pelvis', [-side * 0.36, -0.93, -0.1]); a.thumb = this.way('pelvis', [side * 0.1, 0.1, -1]); a.curl = [0.4, 0.4, 0.5]; }

  private perform(d: Doing, p: Pose, b: Going, k: number, eye: V3, dt: number) {
    const t = d.t, out = d.long - t, from = this.body.spot('armR'), to = d.look ?? [b.x - Math.sin(b.yaw) * 6, 1, b.z - Math.cos(b.yaw) * 6], dx = to[0] - eye[0], dy = to[1] - eye[1], dz = to[2] - eye[2], n = Math.hypot(dx, dy, dz) || 1, D: V3 = [dx / n, dy / n, dz / n], h = Math.hypot(D[0], D[2]) || 1, X: V3 = [-D[2] / h, 0, D[0] / h], Y: V3 = [-D[0] * D[1] / h, h, -D[2] * D[1] / h]; void dt;
    if (d.act === 'point') {
      const w = smooth(0, 0.55, t) * smooth(0, 0.5, out), jab = 0.02 * Math.sin(t * 9) * smooth(1.6, 0.6, t), a = p.R; a.reach = w; a.at = [from[0] + (D[0] * 0.5 + jab * D[0]) * k + X[0] * 0.03, from[1] + (D[1] * 0.5 + 0.03) * k, from[2] + (D[2] * 0.5 + jab * D[2]) * k + X[2] * 0.03]; a.elbowTo = [X[0] * 0.6, -1, X[2] * 0.6]; a.along = D; a.thumb = Y; a.curl = [0.7 * w, lerp(0.25, 0.02, w), lerp(0.3, 1.45, w)];
    } else if (d.act === 'wave') { const w = smooth(0, 0.5, t) * smooth(0, 0.5, out), a = p.R, s = Math.sin(t * 8.5) * 0.09; a.reach = w; a.at = [from[0] + (X[0] * (0.2 + s) + D[0] * 0.2) * k, from[1] + 0.2 * k, from[2] + (X[2] * (0.2 + s) + D[2] * 0.2) * k]; a.elbowTo = [X[0], -0.9, X[2]]; a.along = [X[0] * s * 3.5, 1, X[2] * s * 3.5]; a.thumb = [-X[0], 0, -X[2]]; a.curl = [0.1, 0.1, 0.12]; }
    else if (d.act === 'talk') {
      // Hands that follow the words, a head that nods to them.
      const beat = Math.sin(t * 5.1 + Math.sin(t * 1.7) * 2), say = clamp(Math.sin(t * 0.9 + this.breath * 0) + 0.65, 0, 1); p.headPitch += 0.035 * beat * say; p.headYaw += 0.05 * Math.sin(t * 1.3); p.jaw = say * (0.45 + 0.45 * Math.sin(t * 13 + Math.sin(t * 7))) * smooth(0, 0.4, t); if (this.habit !== 'pockets') { const a = p.R, w = say * 0.8 * smooth(0, 0.6, t) * smooth(0, 0.6, out); a.reach = w; const c = this.body.spot('chest', [0.17 * k + 0.05 * Math.sin(t * 1.9), (-0.14 + 0.05 * beat) * k, -0.27 * k]); a.at = c; a.elbowTo = this.way('chest', [0.6, -1, 0.5]); a.along = this.way('chest', [-0.35, 0.35 + 0.2 * beat, -0.9]); a.thumb = this.way('chest', [0.1, 1, 0.3]); a.curl = [0.2, 0.25, 0.4]; }
    } else if (d.act === 'listen') { p.headPitch += 0.05 * Math.max(0, Math.sin(t * 6.3)) * smooth(0.6, 1, Math.sin(t * 0.8)); p.headRoll += 0.05 * Math.sin(t * 0.35); }
    else {
      // Picture or film: hand to the pocket, telephone up, follow, tap, down, look at what came out, away.
      const wide = d.act === 'video', T = d.long, down = T - SHOT.away - SHOT.look, a = p.R, raise = smooth(SHOT.grab, SHOT.up, t) * smooth(down + 0.55, down, t), read = smooth(down, down + 0.55, t) * smooth(T - 0.15, T - SHOT.away, t) , hip = this.body.spot('pelvis', [0.2 * k, 0.05 * k, -0.07 * k]);
      const sway = Math.sin(t * 1.7) * 0.004, reachOut = wide ? 0.36 : 0.33, up: V3 = [eye[0] + D[0] * reachOut * k + X[0] * (wide ? 0 : 0.035) + X[0] * sway, eye[1] + (D[1] * reachOut - (wide ? 0.05 : 0.045)) * k + sway, eye[2] + D[2] * reachOut * k + X[2] * (wide ? 0 : 0.035) + X[2] * sway], F: V3 = [-Math.sin(b.yaw + this.twist), 0, -Math.cos(b.yaw + this.twist)], S: V3 = [-F[2], 0, F[0]], chest: V3 = [eye[0] + F[0] * 0.27 * k + S[0] * 0.04, eye[1] - 0.3 * k, eye[2] + F[2] * 0.27 * k + S[2] * 0.04];
      const w0 = Math.max(0, 1 - raise - read), c: V3 = [0, 1, 2].map((i) => up[i] * raise + chest[i] * read + hip[i] * w0) as V3, tilt = read * 0.75 + w0 * 0.4; // the screen looks up to the face when it is held low
      const N: V3 = [lerp(-D[0], -F[0] * 0.75, clamp(read + w0, 0, 1)), lerp(-D[1], 0.62, clamp(tilt, 0, 1)), lerp(-D[2], -F[2] * 0.75, clamp(read + w0, 0, 1))], nl = Math.hypot(...N); N[0] /= nl; N[1] /= nl; N[2] /= nl; const R0: V3 = [lerp(X[0], S[0], read), 0, lerp(X[2], S[2], read)], rl = Math.hypot(R0[0], R0[2]) || 1; R0[0] /= rl; R0[2] /= rl; const V: V3 = [N[1] * R0[2] - N[2] * R0[1], N[2] * R0[0] - N[0] * R0[2], N[0] * R0[1] - N[1] * R0[0]], quarter = wide ? smooth(0.25, 1, raise) * Math.PI * 0.5 : 0, cq = Math.cos(quarter), sq = Math.sin(quarter), mixv = (u: V3, v: V3, i: number, j: number): V3 => [u[0] * i + v[0] * j, u[1] * i + v[1] * j, u[2] * i + v[2] * j];
      const px = mixv(R0, V, cq, -sq), py = mixv(R0, V, sq, cq); p.phone.on = t > SHOT.grab - 0.06 && out > 0.12 ? 1 : 0; p.phone.at = c; p.phone.x = px; p.phone.y = py;
      const o = wide ? raise : 0, tap = 0.014 * bumpAt(t, d.long, wide); a.reach = smooth(0, SHOT.grab, t) * smooth(0, 0.3, out); const along = mixv(R0, V, lerp(-0.42, -0.72, o), lerp(0.9, 0.62, o)), off = (i: number) => c[i] - along[i] * (0.088 - 0.012 * o) * k + R0[i] * lerp(0.006, 0.05, o) - N[i] * (0.016 + tap * 0) * k; a.at = [off(0), off(1), off(2)]; a.along = along; a.thumb = mixv(R0, V, 0.75, 0.42); a.elbowTo = [S[0] * 0.55 - F[0] * 0.1, -1, S[2] * 0.55 - F[2] * 0.1]; a.curl = [0.9 + tap * 8, 0.5, 0.62];
      if (wide) { const l = p.L, along2 = mixv(R0, V, 0.72, 0.62), w = raise; l.reach = Math.max(l.reach * (1 - w), smooth(SHOT.grab, SHOT.up, t) * smooth(down + 0.95, down + 0.05, t)); l.at = [0, 1, 2].map((i) => c[i] - along2[i] * 0.076 * k - R0[i] * 0.05 - N[i] * 0.016 * k) as V3; l.along = along2; l.thumb = mixv(R0, V, -0.75, 0.42); l.elbowTo = [-S[0] * 0.55, -1, -S[2] * 0.55]; l.curl = [0.9, 0.5, 0.62]; }
      this.phoneUp = raise; this.lens = [c[0] - N[0] * 0.02, c[1] - N[1] * 0.02 + 0.05, c[2] - N[2] * 0.02]; this.screen = [c[0] + N[0] * 0.05, c[1] + N[1] * 0.05, c[2] + N[2] * 0.05]; p.shrug = 0.5 * raise; this.reading = read > 0.4; this.low = c;
    }
  }
}
/** When the pictures are taken, seconds from the start. */
export const clicks = (long: number, wide: boolean) => (wide ? [] : long > 6.2 ? [2.1, 3.5] : [2.2]);
const bumpAt = (t: number, long: number, wide: boolean) => clicks(long, wide).reduce((a, c) => a + Math.exp(-(((t - c + 0.05) / 0.09) ** 2)), 0);
