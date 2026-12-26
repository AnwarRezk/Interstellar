/** Remembers how long recent frames took, so Settings can say how fast the game runs on this computer. */
export class SpeedMeter {
  private times: number[] = [];

  constructor(private readonly keep = 600) {}

  add(seconds: number) {
    // Longer gaps are pauses, hidden tabs and loading, not slow drawing.
    if (seconds <= 0 || seconds > 0.5) return;
    this.times.push(seconds);
    if (this.times.length > this.keep) this.times.shift();
  }

  clear() {
    this.times = [];
  }

  /** Frames each second on average, and in the slowest twentieth. Null until there is enough to judge. */
  read(): { usual: number; slow: number } | null {
    if (this.times.length < 60) return null;
    const total = this.times.reduce((sum, time) => sum + time, 0);
    const slowest = [...this.times].sort((a, b) => b - a)[Math.floor(this.times.length * 0.05)];
    return { usual: Math.round(this.times.length / total), slow: Math.round(1 / slowest) };
  }
}

export const speedMeter = new SpeedMeter();

export function describeSpeed(speed: ReturnType<SpeedMeter["read"]>): { value: string; detail: string } {
  if (!speed) return { value: "Not measured yet", detail: "Play for a few seconds, then look here again." };
  const advice = speed.usual >= 55 ? "Smooth." : speed.usual >= 40 ? "Fine, but a lower quality would be smoother." : "Slow. Try a lower quality.";
  return { value: `${speed.usual} frames a second`, detail: `${advice} The slowest moments ran at ${speed.slow}.` };
}

const windowFrames = 40;

/**
 * Draws fewer pixels when the computer can't keep up, and tries a sharper picture again once.
 * The result is multiplied into the resolution that the quality setting allows.
 */
export class Sharpness {
  scale = 1;
  private times: number[] = [];
  private calm = 0;
  private ceiling = 1;

  /** Returns true when the scale has changed. */
  step(seconds: number): boolean {
    if (seconds <= 0 || seconds > 0.5) return false;
    this.times.push(seconds);
    if (this.times.length < windowFrames) return false;
    const usual = this.times.sort((a, b) => a - b)[windowFrames >> 1];
    this.times = [];
    if (usual > 1 / 50 && this.scale > 0.5) {
      // Falling back after a try means the sharper picture was too much, so stop trying.
      if (this.calm < 0) this.ceiling = this.scale - 0.01;
      this.calm = 0;
      this.scale = Math.max(0.5, this.scale * Math.max(0.7, Math.sqrt(1 / 58 / usual)));
      return true;
    }
    this.calm += usual < 1 / 57 ? 1 : 0;
    const sharper = Math.min(1, this.scale * 1.15);
    if (this.calm >= 15 && sharper <= this.ceiling && sharper > this.scale) {
      this.scale = sharper;
      this.calm = -4;
      return true;
    }
    return false;
  }
}
