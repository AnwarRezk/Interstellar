import type { InputFrame } from "../input/frame";
import { landingRange, landingSpeed, makeStormShip, stepStormShip, type StormShip } from "../flight/storm";
import { body, makeCharacter, stepCharacter, type Character } from "./character";
import { controlRoom, hall, hallFloor, ladders, padCentre, platformTop, pumpOrder, solids, spots, type Box, type SpotId } from "./level";
import type { Line } from "../guide/cast";
import { lines, type LineId } from "./script";

export type Phase =
  | "approach"
  | "landing"
  | "secure"
  | "breaker"
  | "pumps"
  | "log"
  | "dish"
  | "escape"
  | "liftoff"
  | "complete"
  | "failed";

export type Checkpoint = "approach" | "secured" | "pumped" | "aligned";
export type FailReason = "sea" | "fall" | "flooded" | "sunk" | "crash";
export type Cue = "use" | "breaker" | "pump" | "fault" | "door" | "gust" | "radio" | "bridge" | "land" | "thump" | "done" | "fail";

export interface MissionState {
  phase: Phase;
  checkpoint: Checkpoint;
  failReason: FailReason | null;
  /** Seconds on your own watch. One second here is one day on Earth. */
  elapsed: number;
  phaseTime: number;
  ship: StormShip;
  landingFrom: { x: number; y: number; z: number; yaw: number; pitch: number; roll: number } | null;
  character: Character;
  breakerOn: boolean;
  pumpsStarted: number;
  /** Water height inside the pump hall. */
  flood: number;
  seaLevel: number;
  dish: number;
  letters: number;
  lettersSent: boolean;
  bridgeBroken: boolean;
  gust: { x: number; z: number; strength: number };
  radio: { line: Line; left: number; guidance: boolean }[];
}

export interface MissionOptions {
  assist: boolean;
}

export interface MissionSnapshot {
  checkpoint: Checkpoint;
  elapsed: number;
}

export const daysPerSecond = 1;
export const escapeSeconds = 110;
export const bridgeBreaksAt = 50;
const landingSeconds = 5;
export const liftoffSeconds = 14;
const dishSeconds = 14;
const letterSeconds = 18;
const calmSea = -2;
const sunkSea = 0.15;
const floodStart = -4.75;
const floodRise = 0.007;
const reach = 2.3;
/** Ship origin height when its skids touch the pad. */
export const shipRestHeight = 2.08;

const parked = { x: padCentre.x, y: shipRestHeight, z: padCentre.z };

export function createMission(from: MissionSnapshot = { checkpoint: "approach", elapsed: 0 }): MissionState {
  const state: MissionState = {
    phase: "approach",
    checkpoint: from.checkpoint,
    failReason: null,
    elapsed: from.elapsed,
    phaseTime: 0,
    ship: makeStormShip(-1250, 240, 520, Math.atan2(-(padCentre.x + 1250), -(padCentre.z - 520))),
    landingFrom: null,
    character: makeCharacter(-28.2, 0, 2, 0),
    breakerOn: false,
    pumpsStarted: 0,
    flood: floodStart,
    seaLevel: calmSea,
    dish: 0,
    letters: 0,
    lettersSent: false,
    bridgeBroken: false,
    gust: { x: 0, z: 0, strength: 0 },
    radio: []
  };
  if (from.checkpoint === "approach") {
    say(state, "arrive");
    return state;
  }

  Object.assign(state.ship, { ...parked, yaw: 0, pitch: 0, roll: 0, speed: 0 });
  if (from.checkpoint === "secured") {
    state.phase = "breaker";
    state.character = makeCharacter(-27, 0, 0, -Math.PI / 2);
    say(state, "secured");
    return state;
  }

  state.breakerOn = true;
  state.pumpsStarted = 3;
  if (from.checkpoint === "pumped") {
    state.phase = "log";
    state.flood = -5.2;
    state.character = makeCharacter(-6.6, 0, 1, -Math.PI / 2);
    return state;
  }

  state.phase = "escape";
  state.flood = -5.6;
  state.dish = 1;
  state.character = makeCharacter(-1.8, platformTop, 0, -Math.PI / 2);
  say(state, "dishDone");
  return state;
}

/** Story lines push any waiting guidance aside, because the moment it was for has passed. */
function say(state: MissionState, id: LineId) {
  state.radio = state.radio.filter((entry) => !entry.guidance);
  state.radio.push({ line: lines[id], left: lines[id].seconds, guidance: false });
}

/** Queues a line of guidance behind whatever is being said. */
export function tell(state: MissionState, line: Line) {
  state.radio.push({ line, left: line.seconds, guidance: true });
}

function enter(state: MissionState, phase: Phase) {
  state.phase = phase;
  state.phaseTime = 0;
}

function fail(state: MissionState, reason: FailReason, cues: Cue[]) {
  if (state.phase === "failed" || state.phase === "complete") return;
  enter(state, "failed");
  state.failReason = reason;
  state.radio = [];
  cues.push("fail");
}

export const doorOpen = (state: MissionState) => state.pumpsStarted === 3;

const openBridge = solids.filter((solid) => !solid.id.startsWith("bridge-middle"));
const withoutDoor = (list: Box[]) => list.filter((solid) => solid.id !== "room-door");
const solidSets = {
  shut: solids,
  open: withoutDoor(solids),
  openBroken: withoutDoor(openBridge)
};

export function activeSolids(state: MissionState): readonly Box[] {
  if (!doorOpen(state)) return solidSets.shut;
  return state.bridgeBroken ? solidSets.openBroken : solidSets.open;
}

/** The spot the current step is about, used by the guide lights and objective marker. */
export function guideSpot(state: MissionState): SpotId | null {
  switch (state.phase) {
    case "secure":
      return "clamp";
    case "breaker":
      return "breaker";
    case "pumps":
      return pumpOrder[state.pumpsStarted] ?? null;
    case "log":
      return "log";
    case "dish":
      return "dish";
    case "escape":
      return "ship";
    default:
      return null;
  }
}

export function objective(state: MissionState): string {
  switch (state.phase) {
    case "approach":
      return "Find the orange light and land beside it";
    case "landing":
      return "Setting down";
    case "secure":
      return "Lash the ship to the pad";
    case "breaker":
      return "Restore power in the pump hall";
    case "pumps":
      return "Start the three pumps in the order on the wall";
    case "log":
      return "Read the log in the control room";
    case "dish":
      return "Climb the mast and turn the dish";
    case "escape":
      return "Get back to the ship";
    default:
      return "";
  }
}

const usable: Partial<Record<Phase, SpotId[]>> = {
  secure: ["clamp"],
  breaker: ["breaker"],
  pumps: ["pumpA", "pumpB", "pumpC"],
  log: ["log"],
  dish: ["dish"],
  escape: ["ship", "letters"]
};

/** Which spot the player can use right now: close enough and roughly in view. */
export function spotInReach(state: MissionState): SpotId | null {
  const { character } = state;
  const eyeY = character.y + body.eye;
  const lookX = -Math.sin(character.yaw);
  const lookZ = -Math.cos(character.yaw);
  let best: SpotId | null = null;
  let bestDistance = reach;
  (usable[state.phase] ?? []).forEach((id) => {
    if (id === "letters" && state.lettersSent) return;
    const [x, y, z] = spots[id].position;
    const dx = x - character.x;
    const dz = z - character.z;
    const flat = Math.hypot(dx, dz);
    const distance = Math.hypot(flat, (y - eyeY) * 0.6);
    const facing = flat < 0.6 || (dx * lookX + dz * lookZ) / flat > 0.45;
    if (facing && distance < bestDistance) {
      best = id;
      bestDistance = distance;
    }
  });
  return best;
}

export function padDistance(state: MissionState) {
  return Math.hypot(state.ship.x - padCentre.x, state.ship.y - padCentre.y, state.ship.z - padCentre.z);
}

export const canLand = (state: MissionState) =>
  state.phase === "approach" && padDistance(state) < landingRange && state.ship.speed < landingSpeed;

const inHall = (x: number, y: number, z: number) =>
  x > hall.x0 && x < hall.x1 && z > hall.z0 && z < hall.z1 && y < 0 && y > hallFloor - 0.5;

export function isIndoors(state: MissionState) {
  const { x, y, z } = state.character;
  if (y < -1.5 && inHall(x, y, z)) return true;
  return x > controlRoom.x0 && x < controlRoom.x1 && z > controlRoom.z0 && z < controlRoom.z1 && y < 3.5 && y >= 0;
}

export function waterAt(state: MissionState, x: number, y: number, z: number) {
  return inHall(x, y, z) ? state.flood : state.seaLevel;
}

function updateGust(state: MissionState, cues: Cue[]) {
  const period = 9;
  const blowing = 2.6;
  const into = state.elapsed % period;
  const before = state.gust.strength;
  state.gust.strength = into < blowing ? Math.sin((into / blowing) * Math.PI) : 0;
  if (before === 0 && state.gust.strength > 0) cues.push("gust");
  const high = state.character.y > 6 ? 1.5 : 0.8;
  const push = isIndoors(state) ? 0 : state.gust.strength * high;
  state.gust.x = push * 0.5;
  state.gust.z = push;
}

function useSpot(state: MissionState, id: SpotId, cues: Cue[]) {
  if (id === "clamp") {
    cues.push("use");
    state.checkpoint = "secured";
    enter(state, "breaker");
    say(state, "secured");
  } else if (id === "breaker") {
    cues.push("breaker");
    state.breakerOn = true;
    enter(state, "pumps");
    say(state, "breaker");
  } else if (id === "pumpA" || id === "pumpB" || id === "pumpC") {
    if (pumpOrder.slice(0, state.pumpsStarted).includes(id)) return;
    if (id !== pumpOrder[state.pumpsStarted]) {
      cues.push("fault");
      state.pumpsStarted = 0;
      state.breakerOn = false;
      enter(state, "breaker");
      say(state, "wrongPump");
      return;
    }
    cues.push("pump");
    state.pumpsStarted += 1;
    if (state.pumpsStarted === pumpOrder.length) {
      cues.push("door");
      state.checkpoint = "pumped";
      enter(state, "log");
      say(state, "pumpsDone");
    }
  } else if (id === "log") {
    cues.push("use");
    enter(state, "dish");
    say(state, "log");
    say(state, "gust");
  } else if (id === "ship") {
    cues.push("use");
    enter(state, "liftoff");
    state.radio = [];
    say(state, "aboard");
    say(state, state.lettersSent ? "replyWithLetters" : "replyWithout");
  }
}

function stepApproach(state: MissionState, input: InputFrame, options: MissionOptions, dt: number, cues: Cue[]) {
  const { ship } = state;
  if (canLand(state) && input.interact) {
    state.landingFrom = { x: ship.x, y: ship.y, z: ship.z, yaw: ship.yaw, pitch: ship.pitch, roll: ship.roll };
    enter(state, "landing");
    cues.push("use");
    return;
  }
  stepStormShip(ship, input, { assist: options.assist, padDistance: padDistance(state), seaLevel: state.seaLevel, time: state.elapsed }, dt);
  if (ship.y < state.seaLevel + 1.2) fail(state, "crash", cues);
  const overStation = ship.x > -12 && ship.x < 18 && Math.abs(ship.z) < 14 && ship.y < 20;
  const overPad = Math.abs(ship.x - padCentre.x) < 12 && Math.abs(ship.z) < 12 && ship.y < 2;
  if (overStation || overPad) fail(state, "crash", cues);
}

const smooth = (value: number) => value * value * (3 - 2 * value);
const shortAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

function stepLanding(state: MissionState, cues: Cue[]) {
  const from = state.landingFrom!;
  const { ship } = state;
  const across = smooth(Math.min(1, state.phaseTime / (landingSeconds * 0.6)));
  const down = smooth(Math.min(1, Math.max(0, state.phaseTime / landingSeconds - 0.45) / 0.55));
  const hover = Math.max(from.y, 14);
  ship.x = from.x + (parked.x - from.x) * across;
  ship.z = from.z + (parked.z - from.z) * across;
  ship.y = from.y + (hover - from.y) * across + (parked.y - hover) * down;
  ship.yaw = from.yaw + shortAngle(-from.yaw) * across;
  ship.pitch = from.pitch * (1 - across);
  ship.roll = shortAngle(from.roll) * (1 - across);
  ship.speed = landingSpeed * (1 - across);
  if (state.phaseTime >= landingSeconds) {
    Object.assign(ship, { ...parked, yaw: 0, pitch: 0, roll: 0, speed: 0 });
    enter(state, "secure");
    cues.push("land");
    say(state, "landed");
  }
}

function stepLiftoff(state: MissionState, dt: number, cues: Cue[]) {
  const { ship } = state;
  ship.speed = Math.min(95, ship.speed + dt * 14);
  ship.pitch = Math.min(0.75, ship.pitch + dt * 0.12);
  ship.y += (4 + Math.sin(ship.pitch) * ship.speed) * dt;
  ship.z -= Math.cos(ship.pitch) * ship.speed * Math.min(1, state.phaseTime / 3) * dt;
  if (state.phaseTime >= liftoffSeconds) {
    enter(state, "complete");
    cues.push("done");
  }
}

function stepWater(state: MissionState, dt: number) {
  if (state.phase === "escape") {
    const progress = Math.min(1, state.phaseTime / escapeSeconds);
    state.seaLevel = calmSea + (sunkSea - calmSea) * progress;
    state.flood = Math.min(-0.4, state.flood + dt * 0.06);
  } else if (doorOpen(state)) {
    state.flood = Math.max(-5.6, state.flood - dt * 0.05);
  } else {
    state.flood += dt * floodRise;
  }
}

function stepOnFoot(state: MissionState, input: InputFrame, dt: number, cues: Cue[]) {
  stepWater(state, dt);
  updateGust(state, cues);
  const { character } = state;
  const spot = spotInReach(state);

  const turningDish = state.phase === "dish" && spot === "dish" && input.interactHeld;
  const sendingLetters = state.phase === "escape" && spot === "letters" && input.interactHeld;
  const { landedFrom } = stepCharacter(
    character,
    input,
    {
      solids: activeSolids(state),
      ladders,
      waterLevel: waterAt(state, character.x, character.y, character.z),
      windX: state.gust.x,
      windZ: state.gust.z,
      holding: turningDish || sendingLetters
    },
    dt
  );
  if (landedFrom > 1.2) cues.push("thump");

  if (turningDish) {
    // The wind fights the dish: it slips back a little at the height of each gust.
    const rate = state.gust.strength > 0.6 ? -0.35 : 1;
    state.dish = Math.max(0, state.dish + (rate * dt) / dishSeconds);
    if (state.dish >= 1) {
      state.dish = 1;
      state.checkpoint = "aligned";
      enter(state, "escape");
      cues.push("done");
      say(state, "dishDone");
    }
  } else if (sendingLetters) {
    state.letters += dt / letterSeconds;
    if (state.letters >= 1) {
      state.letters = 1;
      state.lettersSent = true;
      cues.push("done");
      say(state, "lettersSent");
    }
  } else if (input.interact && spot && spot !== "dish" && spot !== "letters") {
    useSpot(state, spot, cues);
  }

  if (state.phase === "escape") {
    if (!state.bridgeBroken && state.phaseTime > bridgeBreaksAt) {
      const onMiddle = character.x > -19 && character.x < -15.2;
      // Never drop the player through the floor they are standing on.
      if (!onMiddle) {
        state.bridgeBroken = true;
        cues.push("bridge");
        say(state, "bridge");
      }
    }
    if (state.phaseTime >= escapeSeconds) fail(state, "sunk", cues);
  }

  if (landedFrom > 6) fail(state, "fall", cues);
  else if (!inHall(character.x, character.y, character.z) && character.y < state.seaLevel - 0.4) fail(state, "sea", cues);
  else if (!doorOpen(state) && state.flood > -1) fail(state, "flooded", cues);
}

/** Moves the whole mission forward and returns what should be heard and felt. */
export function stepMission(state: MissionState, input: InputFrame, options: MissionOptions, dt: number): Cue[] {
  const cues: Cue[] = [];
  state.phaseTime += dt;
  if (state.phase === "failed" || state.phase === "complete") return cues;
  state.elapsed += dt;

  if (state.radio.length) {
    const current = state.radio[0];
    if (current.left === current.line.seconds) cues.push("radio");
    current.left -= dt;
    if (current.left <= 0) state.radio.shift();
  }

  if (state.phase === "approach") stepApproach(state, input, options, dt, cues);
  else if (state.phase === "landing") stepLanding(state, cues);
  else if (state.phase === "liftoff") stepLiftoff(state, dt, cues);
  else stepOnFoot(state, input, dt, cues);
  return cues;
}

export const snapshot = (state: MissionState): MissionSnapshot => ({ checkpoint: state.checkpoint, elapsed: state.elapsed });
