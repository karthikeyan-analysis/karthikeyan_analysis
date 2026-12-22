/**
 * Counts how many seconds of a video a student really watched. A seek or a
 * pause must not count as watching, so only small forward steps in the media
 * clock while playing are added up.
 */
export class WatchAccumulator {
  private last: number | null = null;
  private pending = 0;
  /** Biggest forward jump still treated as normal playback (timeupdate fires ~4×/s). */
  private readonly maxStep: number;

  constructor(maxStepSeconds = 2.5) {
    this.maxStep = maxStepSeconds;
  }

  /** Call from `timeupdate` with the media position and whether it is playing. */
  tick(currentTime: number, playing: boolean): void {
    if (!Number.isFinite(currentTime)) return;
    if (playing && this.last !== null) {
      const step = currentTime - this.last;
      if (step > 0 && step <= this.maxStep) this.pending += step;
    }
    this.last = currentTime;
  }

  /** Seconds not yet reported; clears them. Returns whole seconds, keeping the remainder. */
  takeSeconds(): number {
    const whole = Math.floor(this.pending);
    this.pending -= whole;
    return whole;
  }

  get pendingSeconds(): number {
    return this.pending;
  }
}
