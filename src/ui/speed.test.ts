import { describe, expect, it } from "vitest";
import { describeSpeed, SpeedMeter } from "./speed";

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
