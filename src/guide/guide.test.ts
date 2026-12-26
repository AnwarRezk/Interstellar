import { describe, expect, it } from "vitest";
import { idleInput, type InputFrame } from "../input/frame";
import { createMission, stepMission } from "../mission/mission";
import { Coach } from "./Coach";
import { JourneyGuide, type JourneyMoment } from "./journeyGuide";
import { MissionGuide } from "./missionGuide";

const dt = 1 / 30;

function play(seconds: number, input: Partial<InputFrame>, guide: MissionGuide, state = createMission(), guided = true) {
  const heard = new Set<string>();
  let hint = null;
  for (let time = 0; time < seconds; time += dt) {
    const frame = { ...idleInput, ...input };
    stepMission(state, frame, { assist: true }, dt);
    hint = guide.step(state, frame, guided, dt);
    if (state.radio[0]) heard.add(state.radio[0].line.text);
  }
  return { state, hint, heard: [...heard] };
}

describe("mission guidance", () => {
  it("lets the opening line finish, then teaches steering, then throttle, then goes quiet", () => {
    const guide = new MissionGuide(new Coach(new Set()));
    const { state, hint } = play(3, {}, guide);
    expect(hint).toBeNull();
    expect(play(5, {}, guide, state).hint?.control).toBe("look");
    play(1, { turnX: 0.3 }, guide, state);
    expect(play(5, {}, guide, state).hint?.control).toBe("forward");
    play(1, { moveY: 1 }, guide, state);
    expect(play(1, {}, guide, state).hint).toBeNull();
  });

  it("never teaches what the player has already done", () => {
    const guide = new MissionGuide(new Coach(new Set()));
    const { state } = play(3, { turnX: 0.2, turnY: 0.2, moveY: 1 }, guide);
    expect(play(8, {}, guide, state).hint).toBeNull();
  });

  it("helps a lost player when guided, and stays out of the way when exploring", () => {
    const start = () => createMission({ checkpoint: "pumped", elapsed: 0 });
    const known = () => new MissionGuide(new Coach(new Set()));
    expect(play(20, {}, known(), start()).heard.join()).toContain("orange door");
    expect(play(20, {}, known(), start(), false).heard).toEqual([]);
  });

  it("drops waiting guidance when the story moves on", () => {
    const { state } = play(16, {}, new MissionGuide(new Coach(new Set())), createMission({ checkpoint: "pumped", elapsed: 0 }));
    expect(state.radio[0].guidance).toBe(true);
    Object.assign(state.character, { x: 2, y: 0, z: -4, yaw: 0 });
    stepMission(state, { ...idleInput, interact: true }, { assist: true }, dt);
    expect(state.phase).toBe("dish");
    expect(state.radio.every((entry) => !entry.guidance)).toBe(true);
  });
});

describe("free flight guidance", () => {
  const cruising: JourneyMoment = {
    phase: "cruise",
    near: null,
    landed: false,
    canLand: false,
    canCross: false,
    crossed: false,
    tooHot: false,
    tooHeavy: false
  };

  it("introduces each world once and shows a control only when it works", () => {
    const guide = new JourneyGuide(new Coach(new Set(["steer", "throttle", "boost"])));
    expect(guide.step({ ...cruising, near: "moon-flyby" }, idleInput, dt).line?.text).toContain("Moon");
    for (let time = 0; time < 20; time += dt) guide.step({ ...cruising, near: "moon-flyby" }, idleInput, dt);
    const later = guide.step({ ...cruising, near: "moon-flyby", canLand: true }, idleInput, dt);
    expect(later.line).toBeNull();
    expect(later.hint?.verb).toBe("Land");
  });

  it("talks over everything when Gargantua takes hold", () => {
    const guide = new JourneyGuide(new Coach(new Set(["steer", "throttle", "boost"])));
    guide.step({ ...cruising, near: "gargantua", crossed: true }, idleInput, dt);
    expect(guide.step({ ...cruising, near: "gargantua", crossed: true, tooHeavy: true }, idleInput, dt).line?.text).toContain("burn");
  });
});
