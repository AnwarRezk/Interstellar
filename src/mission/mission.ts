import type { InputFrame } from "../input/frame";
import { autoLandRange, landingRange, landingSpeed, makeStormShip, stepStormShip, type StormShip } from "../flight/storm";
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

/** Where the ship was, and how it moved, when the autopilot took it. */
export interface Landing {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  /** Seconds to get above the pad. */
  over: number;
}

export interface MissionState {
  phase: Phase;
  checkpoint: Checkpoint;
  failReason: FailReason | null;
  /** Seconds on your own watch. One second here is one day on Earth. */
  elapsed: number;
  phaseTime: number;
  ship: StormShip;
  landing: Landing | null;
  touchedDown: boolean;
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
const hoverHeight = 11;
const descendSeconds = 4;
const settleSeconds = 1.4;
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
    landing: null,
    touchedDown: from.checkpoint !== "approach",
    // Facing the tie-down, with the ship on the right.
    character: makeCharacter(-28.2, 0, 1.2, Math.PI),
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
export function tell(state: Pick<MissionState, "radio">, line: Line) {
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

export interface Goal {
  /** What to do now. */
  title: string;
  /** Where, or why. */
  detail: string;
}

export function goal(state: MissionState): Goal | null {
  switch (state.phase) {
    case "approach":
      return { title: "Land on Relay Four", detail: "Fly to the orange light. The Godwit sets itself down when you get close." };
    case "secure":
      return { title: "Tie down the ship", detail: "The orange pin on the deck, before the wind takes the Godwit." };
    case "breaker":
      return { title: "Turn the power on", detail: "The breaker is in the pump hall, down the stairs at the far end of the bridge." };
    case "pumps": {
      const left = pumpOrder.slice(state.pumpsStarted).map((id) => id.slice(-1));
      return {
        title: `Start pump ${left[0]}`,
        detail: left.length > 1 ? `Then ${left.slice(1).join(", then ")}. The water has to go down before the control room opens.` : "The last one. Then the control room opens."
      };
    }
    case "log":
      return { title: "Read the crew log", detail: "Up the stairs and through the orange door. It's on the left-hand desk." };
    case "dish":
      return { title: "Turn the dish", detail: "Up the ladder to the roof, then up the mast. Without the dish, no message gets home." };
    case "escape":
      return { title: "Get back to the ship", detail: "The station is sinking. The letters in the control room are up to you." };
    default:
      return null;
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

/** Speed away from the pad. Turning back needs more time. */
function awayFromPad(ship: StormShip) {
  const [x, z] = [ship.x - parked.x, ship.z - parked.z];
  const speed = (-Math.sin(ship.yaw) * x - Math.cos(ship.yaw) * z) / Math.max(1, Math.hypot(x, z));
  return Math.max(0, speed * ship.speed);
}

function stepApproach(state: MissionState, input: InputFrame, options: MissionOptions, dt: number, cues: Cue[]) {
  const { ship } = state;
  // Close in, the assisted ship lands itself, so nobody circles the pad looking for the right moment.
  if (canLand(state) && (input.interact || (options.assist && padDistance(state) < autoLandRange))) {
    const level = Math.cos(ship.pitch) * ship.speed;
    state.landing = {
      ...{ x: ship.x, y: ship.y, z: ship.z, yaw: ship.yaw, pitch: ship.pitch, roll: ship.roll },
      vx: -Math.sin(ship.yaw) * level,
      vy: Math.sin(ship.pitch) * ship.speed,
      vz: -Math.cos(ship.yaw) * level,
      over: Math.min(6.5, 2.4 + Math.hypot(ship.x - parked.x, ship.y - hoverHeight, ship.z - parked.z) / 16 + awayFromPad(ship) * 0.045)
    };
    enter(state, "landing");
    cues.push("use");
    return;
  }
  stepStormShip(ship, input, { assist: options.assist, padDistance: padDistance(state), seaLevel: state.seaLevel, time: state.elapsed }, dt);
  if (options.assist) {
    // Lift the ship over the station instead of letting it fly into the mast.
    const near = Math.max(0, 1 - Math.hypot(Math.max(0, Math.abs(ship.x - 3) - 13), Math.max(0, Math.abs(ship.z) - 11)) / 30);
    const safe = 27 * near;
    if (ship.y < safe) ship.y += (safe - ship.y) * (1 - Math.exp(-dt * 3.2));
  }
  if (ship.y < state.seaLevel + 1.2) fail(state, "crash", cues);
  const overStation = ship.x > -12 && ship.x < 18 && Math.abs(ship.z) < 14 && ship.y < 20;
  const overPad = Math.abs(ship.x - padCentre.x) < 12 && Math.abs(ship.z) < 12 && ship.y < 2;
  if (overStation || overPad) fail(state, "crash", cues);
}

/** Starts and ends without any speed or any jolt. */
export const smoother = (value: number) => value * value * value * (value * (value * 6 - 15) + 10);
export const shortAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Eases from a moving start to a standstill, keeping the speed the ship came in with. */
export function glide(from: number, speed: number, to: number, share: number, seconds: number) {
  const left = 1 - share;
  // A quintic with no acceleration at either end.
  const carry = share * left * left * left * (1 + 3 * share);
  return from + (to - from) * smoother(share) + speed * seconds * carry;
}

export const landingSeconds = (landing: Landing) => landing.over + descendSeconds + settleSeconds;

function stepLanding(state: MissionState, cues: Cue[]) {
  const from = state.landing!;
  const { ship } = state;
  const time = state.phaseTime;
  const across = Math.min(1, time / from.over);
  // The descent starts while the ship is still easing to a stop, so it never hangs still in the air.
  const down = Math.min(1, Math.max(0, (time - from.over * 0.86) / (descendSeconds + from.over * 0.14)));
  ship.x = glide(from.x, from.vx, parked.x, across, from.over);
  ship.z = glide(from.z, from.vz, parked.z, across, from.over);
  ship.y = Math.max(glide(from.y, from.vy, hoverHeight, across, from.over), parked.y + 1.5) + (parked.y - hoverHeight) * smoother(down);
  const turned = smoother(Math.min(1, time / (from.over + descendSeconds * 0.45)));
  const turn = shortAngle(-from.yaw);
  ship.yaw = from.yaw + turn * turned;
  const steady = Math.exp(-time * 1.1) * (1 - across) ** 2;
  const flare = Math.sin(across * Math.PI);
  ship.pitch = from.pitch * steady + 0.1 * flare * flare;
  ship.roll = shortAngle(from.roll) * steady + Math.max(-0.12, Math.min(0.12, turn * 0.07)) * flare;
  ship.speed = Math.hypot(from.vx, from.vz) * (1 - across);

  const touched = time - from.over - descendSeconds;
  if (touched >= 0) {
    // The skids take the weight: one soft dip.
    ship.y = parked.y - 0.25 * (touched * 6.5) ** 2 * Math.exp(-touched * 6.5);
    if (!state.touchedDown) {
      state.touchedDown = true;
      cues.push("land");
    }
  }
  if (time >= landingSeconds(from)) {
    Object.assign(ship, { ...parked, yaw: 0, pitch: 0, roll: 0, speed: 0 });
    enter(state, "secure");
    say(state, "landed");
  }
}

function stepLiftoff(state: MissionState, dt: number, cues: Cue[]) {
  const { ship } = state;
  // Straight up first, then the nose lifts and the engines take over.
  const climb = smoother(Math.min(1, state.phaseTime / 4));
  const run = smoother(Math.min(1, Math.max(0, state.phaseTime - 2) / 6));
  ship.speed = 100 * run;
  ship.pitch = 0.7 * run;
  ship.y += (5.5 * climb + Math.sin(ship.pitch) * ship.speed) * dt;
  ship.z -= Math.cos(ship.pitch) * ship.speed * dt;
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
