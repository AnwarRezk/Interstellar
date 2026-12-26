import { describe, expect, it } from "vitest";
import { describeSpeed, Sharpness, SpeedMeter } from "./speed";

describe("speed readout", () => {
  it("says nothing until it has seen enough frames", () => {
    const meter = new SpeedMeter();
    for (let index = 0; index < 59; index += 1) meter.add(1 / 60);
    expect(meter.read()).toBeNull();
    expect(describeSpeed(meter.read()).value).toBe("Not measured yet");
  });

  it("reports the usual speed and the slow moments, and ignores pauses", () => {
    const meter = new SpeedMeter(200);
    for (let index = 0; index < 200; index += 1) meter.add(index % 10 === 0 ? 1 / 20 : 1 / 60);
    meter.add(12);
    expect(meter.read()).toEqual({ usual: 50, slow: 20 });
  });
});

describe("sharpness", () => {
  /** A computer that needs `cost` seconds for a full-size picture, on a 60 Hz screen. */
  const run = (cost: number, frames: number) => {
    const sharpness = new Sharpness();
    let changes = 0;
    for (let index = 0; index < frames; index += 1) {
      if (sharpness.step(Math.max(1 / 60, cost * sharpness.scale ** 2))) changes += 1;
    }
    return { scale: sharpness.scale, changes };
  };

  it("leaves a fast computer alone", () => {
    expect(run(1 / 120, 3000)).toEqual({ scale: 1, changes: 0 });
  });

  it("settles on a smaller picture on a slow one, without going back and forth", () => {
    const { scale, changes } = run(1 / 32, 20000);
    expect(1 / 32 * scale ** 2).toBeLessThan(1 / 49);
    expect(scale).toBeGreaterThan(0.6);
    expect(changes).toBeLessThan(8);
    expect(run(1 / 5, 3000).scale).toBe(0.5);
  });
});
