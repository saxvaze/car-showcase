/**
 * Keeps the picture smooth: when frames come late it draws fewer pixels, when there is time to spare it goes back up.
 * Slow to change its mind, because every change of size costs the picture its memory of the last frames.
 */
export class Pace {
  ease = 1; private late = 0; private spare = 0; private rest = 2;
  /** `frame` is seconds since the last frame, `gpu` milliseconds the graphics chip was busy (null when unknown). */
  update(frame: number, gpu: number | null): number {
    if (frame > 0.12) return this.ease; // a tab that was asleep, not a slow computer
    this.rest -= frame; const slow = gpu !== null ? gpu > 14.5 : frame > 1 / 50, quick = gpu !== null ? gpu < 9.5 : false;
    this.late = slow ? this.late + frame : Math.max(0, this.late - frame * 2); this.spare = quick ? this.spare + frame : 0;
    if (this.rest <= 0 && this.late > 0.7 && this.ease > 0.4) { this.ease = Math.max(0.4, this.ease * 0.82); this.rest = 1.5; this.late = 0; this.spare = 0; }
    else if (this.rest <= 0 && this.spare > 6 && this.ease < 1) { this.ease = Math.min(1, this.ease * 1.12); this.rest = 4; this.spare = 0; }
    return this.ease;
  }
}
