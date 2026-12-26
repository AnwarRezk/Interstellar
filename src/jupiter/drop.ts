import { makeSteering, steer, type Steering } from "../flight/steering";
import type { Line } from "../guide/cast";
import type { InputFrame } from "../input/frame";
import { smoother, type Cue, type Goal } from "../mission/mission";
import {
  darkEnd,
  fallAlong,
  fallHeight,
  fallSlope,
  fallStart,
  kmPerUnit,
  lowHeight,
  radius,
  rows,
  saturnAt,
  saturnSide,
  skimEnd,
  skyWay,
  track,
  towers,
  type Place
} from "./path";
import { lines, type Instrument } from "./script";

export type Phase = "fall" | "skim" | "dark" | "out" | "burn" | "complete" | "failed";
export type Checkpoint = "fall" | "skim" | "dark" | "out";
export type FailReason = "burned" | "cloud";

export interface DropShip {
  /** Sideways from the middle of the way, and above the cloud tops. */
  x: number;
  y: number;
  /** The nose, compared with the way the ship is falling. Positive is left, and up. */
  yaw: number;
  pitch: number;
  roll: number;
  steering: Steering;
}

export interface DropState {
  phase: Phase;
  checkpoint: Checkpoint;
  failReason: FailReason | null;
  elapsed: number;
  phaseTime: number;
  ship: DropShip;
  /** How far round Jupiter, in radians, and how far over the clouds since the skim began (less than 0 before it). */
  turn: number;
  along: number;
  /** Speed compared with a plain glide. */
  pace: number;
  /** Above or below the line of the fall. */
  lift: number;
  burning: boolean;
  /** 0 to 1: how much of the push Jupiter could give was taken. */
  gain: number;
  /** 0 cool, 1 glowing. */
  heat: number;
  lined: boolean;
  /** Null until the shutter question is settled. */
  voices: boolean | null;
  lost: Instrument[];
  /** The latest thing that stopped or came back, for the notice on the screen. */
  notice: { instrument: Instrument; working: boolean; left: number } | null;
  /** Rows of cloud already passed, and how many were hit. */
  row: number;
  bumps: number;
  /** Seconds of flying too high, and until the next remark about how the ship is flown. */
  high: number;
  steady: number;
  praised: boolean;
  remark: number;
  radio: { line: Line; left: number; guidance: boolean }[];
}

export interface DropSnapshot {
  checkpoint: Checkpoint;
  elapsed: number;
  voices?: boolean;
  gain?: number;
}

/** Radians a second round Jupiter at a plain glide. */
export const turnRate = 0.034;
/** Slower on the way down, so there is time to look and to choose. */
const fallRate = 0.0272;
export const glideSpeed = turnRate * track;
const choiceOpens = 23;
const choiceCloses = 43;
export const burnSeconds = 27;
const laneHalfWidth = 2400;
const glowFrom = 880;
const floorHeight = 500;
const ceiling = 2500;
/** How far off Saturn the nose may be for the last burn. */
export const starWindow = 0.17;

const say = (state: DropState, line: Line) => {
  state.radio = state.radio.filter((entry) => !entry.guidance);
  state.radio.push({ line, left: line.seconds, guidance: false });
};
/** For moments when what is being said no longer matters. */
const interrupt = (state: DropState, line: Line) => {
  state.radio = [{ line, left: line.seconds, guidance: false }];
};

function lose(state: DropState, instrument: Instrument, cues: Cue[]) {
  if (state.lost.includes(instrument)) return;
  state.lost.push(instrument);
  state.notice = { instrument, working: false, left: 5 };
  cues.push("fault");
}

function restore(state: DropState, instrument: Instrument, cues: Cue[]) {
  if (!state.lost.includes(instrument)) return;
  state.lost = state.lost.filter((other) => other !== instrument);
  state.notice = { instrument, working: true, left: 3 };
  cues.push("use");
}

const beginning: Record<Checkpoint, { turn: number; along: number; row: number }> = {
  fall: { turn: fallStart, along: fallAlong(fallStart), row: 0 },
  skim: { turn: 0, along: 0, row: 0 },
  dark: { turn: skimEnd, along: skimEnd * track, row: rows.findIndex((row) => row.at > skimEnd * track) },
  out: { turn: darkEnd, along: darkEnd * track, row: rows.length }
};

export function createDrop(from: DropSnapshot = { checkpoint: "fall", elapsed: 0 }): DropState {
  const { checkpoint } = from;
  const state: DropState = {
    phase: checkpoint,
    checkpoint,
    failReason: null,
    elapsed: from.elapsed,
    phaseTime: 0,
    ship: { x: 0, y: lowHeight, yaw: 0, pitch: 0, roll: 0, steering: makeSteering() },
    ...beginning[checkpoint],
    pace: 1,
    lift: 0,
    burning: false,
    gain: from.gain ?? 0,
    heat: 0,
    lined: checkpoint !== "fall",
    voices: checkpoint === "fall" ? null : (from.voices ?? false),
    lost: [],
    notice: null,
    bumps: 0,
    high: 0,
    steady: 0,
    praised: false,
    remark: 0,
    radio: []
  };
  if (checkpoint === "fall") {
    // A little off the line, so there is something to put right.
    Object.assign(state.ship, { y: fallHeight(fallStart), yaw: 0.42, pitch: 0.16 });
    say(state, lines.falling);
  } else {
    state.lost = checkpoint === "out" ? ["radio", "range", "marker", "cameras"] : ["radio", "range"];
    if (checkpoint === "dark" && state.voices) state.lost.push("marker");
    say(state, checkpoint === "skim" ? lines.skim : checkpoint === "dark" ? lines.sunset : lines.star);
  }
  return state;
}

function enter(state: DropState, phase: Phase) {
  state.phase = phase;
  state.phaseTime = 0;
  if (phase === "skim" || phase === "dark" || phase === "out") state.checkpoint = phase;
}

function fail(state: DropState, reason: FailReason, cues: Cue[]) {
  enter(state, "failed");
  state.failReason = reason;
  state.radio = [];
  cues.push("fail");
}

/** The way the nose points, seen from the ship. */
export function nosePitch(state: DropState) {
  return state.ship.pitch + (state.phase === "fall" ? fallSlope(state.turn) : 0);
}

/** Where Saturn is, compared with the nose: positive is left, and up. */
export function starOffset(state: DropState) {
  const way = skyWay(saturnAt, state.turn, saturnSide);
  return { yaw: Math.atan2(-way.x, -way.z) - state.ship.yaw, pitch: Math.atan2(way.y, Math.hypot(way.x, way.z)) - state.ship.pitch };
}
export const onStar = (state: DropState) => state.phase === "out" && Math.hypot(starOffset(state).yaw, starOffset(state).pitch) < starWindow;
export const canCover = (state: DropState) => state.phase === "fall" && state.voices === null && state.phaseTime > choiceOpens + 4;

/** How hard the particles hit, from 0 to 1. They are thickest a little way above the clouds. */
export function radiation(state: DropState) {
  const { phase, ship, phaseTime } = state;
  if (phase === "burn") return Math.max(0, 0.22 - phaseTime * 0.03);
  if (phase !== "fall") return phase === "skim" ? 0.4 : 0.24;
  const out = ship.y / radius;
  return out > 0.6 ? Math.max(0, 1 - (out - 0.6) / 1.2) ** 1.5 : 0.4 + 0.6 * Math.max(0, (out - 0.005) / 0.595);
}

const towards = (rate: number, dt: number) => 1 - Math.exp(-dt * rate);
const between = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

function steerShip(state: DropState, input: InputFrame, assist: boolean, dt: number) {
  const { ship, phase } = state;
  const turn = steer(ship.steering, input, 0.8, dt);
  const bank = assist ? 0 : ship.roll;
  ship.yaw += turn.yaw * Math.cos(bank) + turn.pitch * Math.sin(bank);
  ship.pitch += turn.pitch * Math.cos(bank) - turn.yaw * Math.sin(bank);
  ship.roll += turn.roll;
  const lookingUp = phase === "out";
  const handsOff = Math.abs(ship.steering.yawRate) + Math.abs(ship.steering.pitchRate) < 0.05;
  if (assist) {
    ship.roll += (between(ship.steering.yawRate * 0.55, -0.45, 0.45) - ship.roll) * towards(2.6, dt);
    // Let go, and the ship settles back along the way it is falling, and drifts in from the edges of the lane.
    if (handsOff && !lookingUp && (phase !== "fall" || state.lined)) {
      const inward = phase === "fall" ? 0 : Math.sign(ship.x) * between((Math.abs(ship.x) - 1100) / 6000, 0, 0.15);
      ship.yaw += (inward - ship.yaw) * towards(0.45, dt);
      ship.pitch -= ship.pitch * towards(0.8, dt);
    }
  }
  // Falling this fast, nobody turns round. The ship can only lean away from its course.
  const [low, high] = lookingUp ? [-0.35, 1.25] : [-0.42, 0.42];
  const ease = towards(5, dt);
  ship.yaw += (between(ship.yaw, -0.62, 0.62) - ship.yaw) * ease;
  ship.pitch += (between(ship.pitch, low, high) - ship.pitch) * ease;
}

/** Moves the ship over the clouds, and keeps it in the lane. */
function moveShip(state: DropState, assist: boolean, dt: number) {
  const { ship, phase } = state;
  const speed = glideSpeed * state.pace;
  // Far out, leaning to one side changes little. The clouds are where it counts.
  ship.x -= Math.sin(ship.yaw) * speed * (phase === "fall" ? 0.2 : 1) * dt;
  if (phase === "fall") ship.x -= ship.x * towards(0.05, dt);
  const over = Math.abs(ship.x) - laneHalfWidth;
  if (over > 0 && phase !== "out") ship.yaw += (Math.sign(ship.x) * Math.min(0.3, over / 1500) - ship.yaw) * towards(3, dt);

  if (phase === "fall") {
    state.lift = between(state.lift + Math.sin(ship.pitch) * speed * 0.5 * dt, -1500, 1500);
    // The last part of the fall gathers everyone in at the height of the skim.
    state.lift -= state.lift * towards(state.turn > -0.5 ? 1.2 : 0.1, dt);
    ship.y = fallHeight(state.turn) + state.lift;
    return;
  }
  // On the way out the nose is on a star while the ship still skims, so only part of the climb counts.
  ship.y += Math.sin(ship.pitch) * speed * (phase === "out" ? 0.12 : 0.62) * dt;
  if (assist) {
    if (ship.y < 640 && ship.pitch < 0.07) ship.pitch += (0.07 - ship.pitch) * towards(3 * (1 - (ship.y - floorHeight) / 140), dt);
    if (ship.y < floorHeight) ship.y += (floorHeight - ship.y) * towards(6, dt);
  }
  if (phase !== "out" && ship.y > ceiling) {
    ship.pitch += (-0.05 - ship.pitch) * towards(3, dt);
    ship.y += (ceiling - ship.y) * towards(1.5, dt);
  }
}

const smoothstep = (value: number, from: number, to: number) => {
  const share = between((value - from) / (to - from), 0, 1);
  return share * share * (3 - 2 * share);
};
/** How much a burn is worth here. */
const worth = ({ ship, heat }: DropState) => between(1 - (ship.y - 950) / 1700, 0.25, 1) * (1 - 0.75 * smoothstep(heat, 0.55, 0.9));

/** Heat, clouds and what Ultron has to say about them. Returns false if it ended the run. */
function stepWeather(state: DropState, assist: boolean, dt: number, cues: Cue[]) {
  const { ship } = state;
  const hot = 1 - smoothstep(ship.y, floorHeight, glowFrom);
  state.heat += (hot - state.heat) * towards(2.2, dt);
  state.remark = Math.max(0, state.remark - dt);
  if (state.heat > 0.72 && state.remark <= 0) {
    interrupt(state, lines.tooLow);
    state.remark = 12;
  }
  if (!assist && ship.y < 170) {
    fail(state, "burned", cues);
    return false;
  }

  const row = rows[state.row];
  if (row && state.along > row.at - row.size * 0.5) {
    const hit = towers.find((tower) => tower.row === state.row && Math.abs(tower.x - ship.x) < tower.size * 0.86 && ship.y < tower.height);
    if (hit) {
      if (!assist) {
        fail(state, "cloud", cues);
        return false;
      }
      cues.push("land");
      state.bumps += 1;
      state.pace = 0.72;
      interrupt(state, state.bumps > 1 ? lines.cloudAgain : lines.cloud);
      state.remark = 8;
      // Thrown out of the side that is nearer to the gap.
      ship.yaw = Math.sign(hit.x - row.gap) * 0.26;
      ship.steering = makeSteering();
    }
    state.row += 1;
  }
  return true;
}

function stepFall(state: DropState, input: InputFrame, dt: number, cues: Cue[]) {
  const { phaseTime, ship } = state;
  const passed = (time: number) => phaseTime >= time && phaseTime - dt < time;
  if (passed(10.6)) {
    lose(state, "radio", cues);
    interrupt(state, lines.radioLost);
    if (!state.lined) say(state, lines.lineUp);
  }
  if (!state.lined && Math.hypot(ship.yaw, ship.pitch) < 0.1) {
    state.lined = true;
    cues.push("done");
    if (state.lost.includes("radio") && phaseTime < choiceOpens - 4) interrupt(state, lines.lined);
  }
  if (passed(choiceOpens)) say(state, lines.shutter);
  if (canCover(state) && (input.interact || phaseTime > choiceCloses)) {
    state.voices = input.interact;
    if (input.interact) cues.push("door");
    interrupt(state, input.interact ? lines.covered : lines.kept);
  }
  if (passed(49)) {
    lose(state, "range", cues);
    interrupt(state, lines.rangeLost);
  }
  if (passed(56)) say(state, lines.ready);
  if (state.turn < 0) return;
  state.lined = true;
  state.voices ??= false;
  state.along = 0;
  enter(state, "skim");
  interrupt(state, lines.skim);
}

function stepSkim(state: DropState, dt: number, cues: Cue[]) {
  if (state.burning) state.gain = Math.min(1, state.gain + (worth(state) * dt) / 28);
  if (state.voices && state.phaseTime > 9) {
    if (!state.lost.includes("marker")) say(state, lines.markerLostByDay);
    lose(state, "marker", cues);
  }
  const well = state.burning && state.heat < 0.5 && state.ship.y < 1450;
  state.steady = well ? state.steady + dt : 0;
  state.high = state.burning && state.ship.y > 1650 ? state.high + dt : 0;
  if (!state.radio.length && state.remark <= 0) {
    if (state.high > 2.5) {
      say(state, lines.tooHigh);
      state.remark = 12;
    } else if (state.steady > 9 && !state.praised) {
      say(state, lines.good);
      state.praised = true;
    }
  }
  if (state.turn < skimEnd) return;
  enter(state, "dark");
  interrupt(state, lines.sunset);
}

function stepDark(state: DropState, dt: number, cues: Cue[]) {
  const { phaseTime, ship } = state;
  const passed = (time: number) => phaseTime >= time && phaseTime - dt < time;
  if (passed(7)) {
    lose(state, "marker", cues);
    interrupt(state, lines.markerLostByNight);
  }
  if (passed(16)) {
    lose(state, "cameras", cues);
    interrupt(state, lines.blind);
    say(state, lines.blindReply);
  }
  const comingBack = ship.yaw * Math.sign(ship.x) > 0.16;
  if (Math.abs(ship.x) > 1750 && !comingBack && !state.radio.length && state.remark <= 0) {
    say(state, ship.x < 0 ? lines.driftLeft : lines.driftRight);
    state.remark = 12;
  }
  if (state.turn < darkEnd) return;
  ["marker", "cameras"].forEach((instrument) => lose(state, instrument as Instrument, cues));
  enter(state, "out");
  interrupt(state, lines.star);
}

function stepOut(state: DropState, wantsBurn: boolean, dt: number) {
  const { ship } = state;
  if (!onStar(state)) return;
  // Close enough: the ship helps with the last bit.
  const off = starOffset(state);
  ship.yaw += off.yaw * towards(1.2, dt);
  ship.pitch += off.pitch * towards(1.2, dt);
  if (!wantsBurn) return;
  enter(state, "burn");
  state.radio = [];
}

/** Up and away along the line to Saturn, out of the shadow and into the sunrise. */
function stepBurn(state: DropState, dt: number, cues: Cue[]) {
  const { ship, phaseTime } = state;
  const passed = (time: number) => phaseTime >= time && phaseTime - dt < time;
  const settle = towards(0.9, dt);
  const off = starOffset(state);
  ship.yaw += off.yaw * settle;
  ship.pitch += off.pitch * settle;
  ship.roll -= ship.roll * settle;
  state.heat -= state.heat * settle;
  state.pace += (2.2 - state.pace) * towards(0.4, dt);
  ship.y += 5750 * smoother(Math.min(1, phaseTime / 9)) * dt;
  if (passed(5.5)) restore(state, "range", cues);
  if (passed(6.7)) restore(state, "marker", cues);
  if (passed(7.9)) {
    restore(state, "cameras", cues);
    say(state, lines.awake);
    say(state, state.voices ? lines.voicesSafe : lines.voicesHurt);
  }
  if (passed(18.8)) {
    restore(state, "radio", cues);
    interrupt(state, lines.goesOn);
  }
  if (phaseTime < burnSeconds) return;
  enter(state, "complete");
  cues.push("done");
}

/** Moves the whole mission forward and returns what should be heard and felt. */
export function stepDrop(state: DropState, input: InputFrame, { assist }: { assist: boolean }, dt: number): Cue[] {
  const cues: Cue[] = [];
  state.phaseTime += dt;
  if (state.phase === "failed" || state.phase === "complete") return cues;
  state.elapsed += dt;

  if (state.notice) {
    state.notice.left -= dt;
    if (state.notice.left <= 0) state.notice = null;
  }
  if (state.radio.length) {
    const current = state.radio[0];
    if (current.left === current.line.seconds) cues.push("radio");
    current.left -= dt;
    if (current.left <= 0) state.radio.shift();
  }

  // Both keys that mean "faster" elsewhere mean the burn here.
  const wantsBurn = input.boost || input.moveY > 0.3;
  if (state.phase === "burn") {
    state.burning = true;
    // Round far enough to meet the sun, and no further.
    const round = 0.066 * smoother(Math.min(1, state.phaseTime / 4)) * (1 - 0.8 * smoother(between((state.phaseTime - 8) / 6, 0, 1))) * dt;
    state.turn += round;
    state.along += glideSpeed * state.pace * dt + round * radius * smoothstep(state.ship.y, 2000, 40000);
    stepBurn(state, dt, cues);
    return cues;
  }

  state.burning = state.phase === "skim" && wantsBurn;
  const wantedPace = state.burning ? 1.12 : input.moveY < -0.3 && state.phase !== "fall" ? 0.88 : 1;
  state.pace += (wantedPace - state.pace) * towards(0.9, dt);
  steerShip(state, input, assist, dt);
  // The last star hangs still for as long as it takes to find it.
  const slow = state.phase === "out" ? 0.04 + 0.96 * Math.exp(-state.phaseTime * 0.7) : 1;
  const rate = state.phase === "fall" ? fallRate + (turnRate - fallRate) * smoothstep(state.turn, -0.3, 0) : turnRate;
  state.turn += rate * state.pace * slow * dt;
  if (state.phase === "fall") state.along = fallAlong(state.turn);
  else state.along += glideSpeed * state.pace * dt;
  moveShip(state, assist, dt);

  if (state.phase === "fall") stepFall(state, input, dt, cues);
  else if (stepWeather(state, assist, dt, cues)) {
    if (state.phase === "skim") stepSkim(state, dt, cues);
    else if (state.phase === "dark") stepDark(state, dt, cues);
    else stepOut(state, wantsBurn, dt);
  }
  return cues;
}

export const snapshot = ({ checkpoint, elapsed, voices, gain }: DropState): DropSnapshot => ({ checkpoint, elapsed, voices: voices === true, gain });

export function goal(state: DropState): Goal | null {
  const markerWorks = !state.lost.includes("marker");
  switch (state.phase) {
    case "fall":
      if (canCover(state)) return { title: "Save the voices, or keep the marker", detail: "The shutter covers one of them. Do nothing to keep the marker." };
      if (!state.lined) return { title: "Line up with the marker", detail: "Steer until it is in the middle of the picture." };
      return { title: "Fall towards Jupiter", detail: "Keep the nose on the marker. Nothing else to do yet." };
    case "skim":
      return markerWorks
        ? { title: "Skim the clouds", detail: "Hold the burn and follow the marker. If the air glows orange, lift the nose." }
        : { title: "Skim along the stripes", detail: "Hold the burn and go round the tall clouds. If the air glows orange, lift the nose." };
    case "dark":
      return { title: "Follow the bright line", detail: "It's Jupiter's ring, straight ahead. Go round the clouds that flash." };
    case "out":
      return { title: "Aim for Saturn", detail: "The steady yellow star, up and to the right of the bright line. Put the nose on it, then burn." };
    default:
      return null;
  }
}

export interface Waypoint extends Place {
  name: string;
  /** The distance as the instruments give it, or nothing once they can't. */
  range: string | null;
}

/** The marker, for as long as it works. */
export function waypoint(state: DropState): Waypoint | null {
  const { ship, phase, lost } = state;
  if (lost.includes("marker") || (phase !== "fall" && phase !== "skim" && phase !== "dark")) return null;
  if (phase === "fall") {
    const slope = fallSlope(state.turn);
    const range = lost.includes("range") ? null : `${(Math.round((ship.y * kmPerUnit) / 1000) * 1000).toLocaleString("en")} km up`;
    return { x: 0, y: Math.sin(slope) * 9000, z: -Math.cos(slope) * 9000, name: "Way in", range };
  }
  const row = rows[state.row];
  const next = row && row.at - state.along < 13000 ? row : null;
  // Level with the skim, not down where the clouds curve away, so flying at it keeps the right height.
  return { x: (next ? next.gap : 0) - ship.x, y: 1000 - ship.y, z: -(next ? next.at - state.along : 9000), name: "Way through", range: null };
}

/** The speed the ship keeps after leaving Jupiter, in km a second, from the push it got at the bottom. */
export const leavingSpeed = (gain: number) => Math.sqrt(arrivingSpeed ** 2 + 2 * 60 * (0.6 + 1.6 * gain));
export const arrivingSpeed = 6;

/** The next row of clouds that can be seen, for anyone flying by eye. */
export const nextRow = (state: DropState) => rows.slice(state.row).find((row) => row.at - state.along < 17000) ?? null;

