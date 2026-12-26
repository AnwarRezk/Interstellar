import type { Line } from "../guide/cast";
import type { InputFrame } from "../input/frame";
import { body, makeCharacter, stepCharacter, type Character } from "../mission/character";
import type { Cue, Goal } from "../mission/mission";
import { bridge, chuteAt, chuteLength, flights, floorY, heaterIds, keeperPath, ladders, lift, onSlab, room, roomFloor, roomTop, shipAt, sleepDoor, sleepRoom, solidsNear, spots, stops, type HeaterId, type SpotId } from "./path";
import { lines } from "./script";

export type Phase = "arrive" | "battery" | "descend" | "slide" | "floor" | "thaw" | "power" | "log" | "wake" | "leave" | "out" | "ride" | "above" | "complete" | "failed";
export type Checkpoint = "rim" | "bridge" | "floor" | "awake";
export type FailReason = "cold";

export interface CanyonState {
  phase: Phase;
  checkpoint: Checkpoint;
  failReason: FailReason | null;
  elapsed: number;
  phaseTime: number;
  character: Character;
  /** Cells left in the battery. */
  cells: number;
  /** From 0, frozen, to 1. */
  warmth: number;
  heaters: Record<HeaterId, boolean>;
  /** How many of the stops on the way down have been reached. */
  stop: number;
  /** On a ladder: 1 when forward means up, -1 when it means down, 0 when not on one. */
  ladderWay: -1 | 0 | 1;
  /** How far down the frozen fall, in metres, and how fast. */
  slid: number;
  slideSpeed: number;
  lean: number;
  thaw: number;
  power: number;
  logRead: boolean;
  /** Clearing the glass of the pod, and then unlocking it. */
  glass: number;
  unlock: number;
  /** Seconds since the pod was unlocked, and how far the keeper has walked since, in metres. */
  risen: number;
  walked: number;
  sending: number;
  sent: boolean;
  /** The pod took the heat of the suit. */
  suitCold: boolean;
  /** How far from the relay the canyon's lamps have come on, in metres. */
  wake: number;
  gust: number;
  remark: number;
  said: Set<string>;
  radio: { line: Line; left: number; guidance: boolean }[];
}

export interface CanyonSnapshot {
  checkpoint: Checkpoint;
  elapsed: number;
  cells?: number;
  heaters?: HeaterId[];
}

export const startingCells = 6;
export const relayCells = 3;
export const arriveSeconds = 13;
export const rideSeconds = 36;
export const aboveSeconds = 15;
const thawSeconds = 3.6;
const powerSeconds = 4.2;
const sendSeconds = 3;
const glassSeconds = 2.2;
const unlockSeconds = 3.8;
/** The lid swings open, and then the keeper steps out. */
export const lidSeconds = 3.5;
export const stepOutSeconds = 7;
const reach = 2.3;
const gravity = 7.8;
const wakeSpeed = 46;

const towards = (rate: number, dt: number) => 1 - Math.exp(-dt * rate);
export const smooth = (value: number) => {
  const held = Math.min(1, Math.max(0, value));
  return held * held * held * (held * (held * 6 - 15) + 10);
};

const say = (state: CanyonState, line: Line) => {
  state.radio = state.radio.filter((entry) => !entry.guidance);
  state.radio.push({ line, left: line.seconds, guidance: false });
};
/** For moments when what is being said no longer matters. */
const interrupt = (state: CanyonState, line: Line) => {
  state.radio = [{ line, left: line.seconds, guidance: false }];
};
const once = (state: CanyonState, id: keyof typeof lines, now = false) => {
  if (state.said.has(id)) return;
  state.said.add(id);
  (now ? interrupt : say)(state, lines[id]);
};

const heaterNone = (): Record<HeaterId, boolean> => ({ heater1: false, heater2: false, heater3: false });

const startPlaces: Record<Checkpoint, { at: [number, number, number]; yaw: number; stop: number }> = {
  // Facing the ship, with the canyon behind.
  rim: { at: [9, 0, 15.5], yaw: -Math.PI / 2 - 0.25, stop: 0 },
  bridge: { at: [-59, bridge.y, 6.5], yaw: 0.35, stop: 7 },
  floor: { at: [-40, floorY, -141.5], yaw: 0, stop: 8 },
  awake: { at: [-46.6, roomFloor, -184], yaw: Math.PI / 2, stop: 10 }
};

export function createCanyon(from: CanyonSnapshot = { checkpoint: "rim", elapsed: 0 }): CanyonState {
  const { checkpoint } = from;
  const { at, yaw, stop } = startPlaces[checkpoint];
  const heaters = heaterNone();
  from.heaters?.forEach((id) => (heaters[id] = true));
  const least = checkpoint === "awake" ? 0 : relayCells;
  const most = checkpoint === "awake" ? startingCells - relayCells : startingCells;
  const state: CanyonState = {
    phase: checkpoint === "rim" ? "arrive" : checkpoint === "bridge" ? "descend" : checkpoint === "floor" ? "floor" : "log",
    checkpoint,
    failReason: null,
    elapsed: from.elapsed,
    phaseTime: 0,
    character: makeCharacter(...at, yaw),
    cells: Math.max(least, Math.min(most, Math.floor(from.cells ?? most))),
    warmth: checkpoint === "rim" || checkpoint === "awake" ? 1 : 0.85,
    heaters,
    stop,
    ladderWay: 0,
    slid: 0,
    slideSpeed: 0,
    lean: 0,
    thaw: checkpoint === "awake" ? 1 : 0,
    power: checkpoint === "awake" ? 1 : 0,
    logRead: false,
    glass: 0,
    unlock: 0,
    risen: 0,
    walked: 0,
    sending: 0,
    sent: false,
    suitCold: false,
    wake: 0,
    gust: 0,
    remark: 0,
    said: new Set(),
    radio: []
  };
  if (checkpoint === "rim") {
    say(state, lines.arriving);
    say(state, lines.nod);
  } else if (checkpoint === "bridge") once(state, "secondHeater");
  else if (checkpoint === "floor") once(state, "floor");
  else once(state, "doubt");
  return state;
}

export const snapshot = ({ checkpoint, elapsed, cells, heaters }: CanyonState): CanyonSnapshot => ({
  checkpoint,
  elapsed,
  cells,
  heaters: heaterIds.filter((id) => heaters[id])
});

function enter(state: CanyonState, phase: Phase) {
  state.phase = phase;
  state.phaseTime = 0;
}

export const isOnFoot = (phase: Phase) => phase === "battery" || phase === "descend" || phase === "floor" || phase === "thaw" || phase === "power" || phase === "log" || phase === "wake" || phase === "leave" || phase === "out";
export const inRoom = ({ character }: CanyonState) => character.y < roomTop - 1;
export const relayAwake = ({ power }: CanyonState) => power >= 1;
export const onLadder = ({ ladderWay, character }: CanyonState) => ladderWay !== 0 && character.climbing;

/** What could be used in this part of the mission. */
function usable(state: CanyonState): SpotId[] {
  const heaters = heaterIds.filter((id) => !state.heaters[id]);
  switch (state.phase) {
    case "battery":
      return ["battery"];
    case "descend":
    case "floor":
      return heaters;
    case "thaw":
      return ["panel"];
    case "power":
      return ["sockets"];
    case "log":
      return ["log"];
    case "wake":
      if (state.glass < 1) return ["glass"];
      // First a moment to see who is in there.
      return state.radio[0]?.line === lines.face || state.radio[0]?.line === lines.asleep ? [] : ["unlock"];
    case "leave":
      // Nobody can send it before they have heard what it is about.
      return state.sent || !state.said.has("asked") ? [] : ["send"];
    case "out":
      return ["lift"];
    default:
      return [];
  }
}

/** What the player can use right now: close enough and roughly in view. */
export function spotInReach(state: CanyonState): SpotId | null {
  const { character } = state;
  const lookX = -Math.sin(character.yaw);
  const lookZ = -Math.cos(character.yaw);
  let best: SpotId | null = null;
  let bestDistance = reach;
  usable(state).forEach((id) => {
    const [x, y, z] = spots[id].position;
    const [dx, dz] = [x - character.x, z - character.z];
    const flat = Math.hypot(dx, dz);
    const distance = Math.hypot(flat, (y - character.y - body.eye) * 0.6);
    if ((flat < 0.6 || (dx * lookX + dz * lookZ) / flat > 0.45) && distance < bestDistance) {
      best = id;
      bestDistance = distance;
    }
  });
  return best;
}

export const progress = (state: CanyonState, spot: SpotId | null) => (spot === "panel" ? state.thaw : spot === "sockets" ? state.power : spot === "glass" ? state.glass : spot === "unlock" ? state.unlock : spot === "send" ? state.sending : 0);

/** Things that can be walked past. The marker stays on beside them. */
export const isOptional = (spot: SpotId | null) => spot === "send" || (spot !== null && spot.startsWith("heater"));

export function litHeaterNear(state: CanyonState) {
  const { character } = state;
  return heaterIds.some((id) => {
    const [x, y, z] = spots[id].position;
    return state.heaters[id] && Math.hypot(x - character.x, y - character.y, z - character.z) < 7;
  });
}

/** Seconds from warm to frozen in the open. */
const coldSeconds = 95;
const windySeconds = 70;

function stepWarmth(state: CanyonState, assist: boolean, dt: number, cues: Cue[]) {
  const before = state.warmth;
  if (state.phase === "arrive" || state.phase === "battery" || state.phase === "above") return;
  if (state.suitCold) {
    // No heat left to spend. It gets very cold, but the lift is quicker than the frost.
    state.warmth += (0.1 - state.warmth) * towards(0.09, dt);
    return;
  }
  if (relayAwake(state) || litHeaterNear(state)) {
    state.warmth = Math.min(1, state.warmth + dt / 5);
    return;
  }
  const onBridge = state.character.x < bridge.from && state.character.x > bridge.to && state.character.z > 0;
  state.warmth -= dt / (onBridge ? windySeconds : coldSeconds);
  if (before >= 0.4 && state.warmth < 0.4) once(state, "cold");
  if (assist && state.warmth < 0.1) {
    if (state.cells > relayCells) {
      state.cells -= 1;
      state.warmth = 0.8;
      cues.push("breaker");
      interrupt(state, lines.burned);
    } else {
      state.warmth = Math.max(0.06, state.warmth);
      once(state, "noMore");
    }
  }
  if (state.warmth > 0) return;
  enter(state, "failed");
  state.failReason = "cold";
  state.radio = [];
  cues.push("fail");
}

const ladderAt = ({ x, y, z }: Character) =>
  ladders.find(({ min, max }) => x > min[0] - 0.05 && x < max[0] + 0.05 && z > min[2] && z < max[2] && y >= min[1] - 0.05 && y < max[1]);

/**
 * Walks, with simpler ladders than the station's. Forward keeps going the way the player came onto the ladder,
 * whichever way they look, so nobody hangs there wondering which key means down.
 */
function walk(state: CanyonState, input: InputFrame, holding: boolean, dt: number, cues: Cue[]) {
  const { character } = state;
  const ladder = ladderAt(character);
  const slow = state.warmth < 0.12;
  let frame = { ...input, boost: input.boost && !slow };
  let look = character.yaw;
  if (!ladder) state.ladderWay = 0;
  else {
    const rungs = ladder.facing === 1 ? -Math.PI / 2 : Math.PI / 2;
    const facingRungs = Math.cos(character.yaw - rungs) > 0.3;
    if (character.grounded) {
      if (state.ladderWay === -1 && input.moveY > 0.2 && facingRungs) frame.moveY = 0;
      else if (facingRungs && input.moveY > 0.2 && character.y < ladder.max[1] - 1) state.ladderWay = 1;
      else if (Math.abs(input.moveY) < 0.1) state.ladderWay = 0;
    } else if (state.ladderWay === 0) state.ladderWay = character.y > (ladder.min[1] + ladder.max[1]) / 2 ? -1 : 1;
    const climbing = state.ladderWay !== 0 && (!character.grounded || (state.ladderWay === 1 && facingRungs));
    if (climbing) {
      // The climbing itself only understands someone who looks at the rungs, so it is told that they do.
      look = character.yaw - input.aimX - input.turnX * 2.4 * dt;
      character.yaw = rungs;
      frame = { ...frame, aimX: 0, turnX: 0, moveX: 0, moveY: input.moveY * state.ladderWay, jump: false };
      stepOnce();
      character.yaw = look;
      return;
    }
  }
  stepOnce();

  function stepOnce() {
    const windy = state.phase === "descend" && character.x < bridge.from && character.x > bridge.to && character.z > 0;
    const near = solidsNear(character.x, character.y, character.z);
    const { landedFrom } = stepCharacter(
      character,
      frame,
      {
        solids: state.logRead ? near : [...near, sleepDoor],
        ladders,
        waterLevel: -Infinity,
        windX: 0,
        windZ: windy ? state.gust * 0.9 : 0,
        holding,
        gravity
      },
      dt
    );
    if (landedFrom > 1.4) cues.push("thump");
  }
}

function stepStops(state: CanyonState) {
  const { x, y, z } = state.character;
  // The furthest stop reached counts, so nobody is sent back for one they walked past.
  for (let index = stops.length - 1; index >= state.stop; index -= 1) {
    const { at, near = 3 } = stops[index];
    const [sx, sy, sz] = at;
    if (Math.hypot(sx - x, sz - z) < near && Math.abs(sy - y) < 1.5) {
      state.stop = index + 1;
      return index;
    }
  }
  return -1;
}

function useHeater(state: CanyonState, id: HeaterId, cues: Cue[]) {
  if (state.cells <= relayCells) {
    cues.push("fault");
    if (state.remark <= 0) interrupt(state, lines.keep);
    state.remark = 6;
    return;
  }
  state.cells -= 1;
  state.heaters[id] = true;
  state.warmth = Math.max(state.warmth, 0.5);
  cues.push("use", "breaker");
  if (state.said.has("lit")) state.radio = state.radio.filter((entry) => !entry.guidance);
  else once(state, "lit", true);
}

function stepDescend(state: CanyonState, spot: SpotId | null, input: InputFrame, cues: Cue[]) {
  if (spot && input.interact) useHeater(state, spot as HeaterId, cues);
  const { x, y, z } = state.character;
  const reached = stepStops(state);
  if (y < -3 && state.stop === 1) once(state, "clouds");
  if (reached === 1) once(state, "firstHeater", true);
  if (reached === 4) once(state, "bridge", true);
  if (reached === 6) {
    state.checkpoint = "bridge";
    once(state, "secondHeater", true);
  }
  if (onSlab(x, y, z) && state.character.grounded) once(state, "slab", true);
  if (y < -64 && z < -47) once(state, "chute");
  if (y > -67 && y < -64 && x < bridge.to && z < -51.6) {
    enter(state, "slide");
    state.slid = 0;
    state.slideSpeed = 2.5;
    cues.push("thump");
  }
}

function stepSlide(state: CanyonState, input: InputFrame, dt: number, cues: Cue[]) {
  const { character } = state;
  character.yaw -= input.aimX + input.turnX * 2.4 * dt;
  character.pitch = Math.max(-1.2, Math.min(1.2, character.pitch + input.aimY + input.turnY * 1.7 * dt));
  const share = state.slid / chuteLength;
  const top = share > 0.8 ? 19 - (share - 0.8) * 72 : 19;
  state.slideSpeed += (top - state.slideSpeed) * towards(share > 0.8 ? 2.4 : 0.55, dt);
  state.slid += Math.max(2.5, state.slideSpeed) * dt;
  state.lean += (input.moveX - state.lean) * towards(3, dt);
  const next = Math.min(1, state.slid / chuteLength);
  const [x, y, z] = chuteAt(next);
  const ahead = chuteAt(Math.min(1, next + 0.05));
  // The view turns with the fall unless the player looks round by themselves.
  if (Math.abs(input.aimX) + Math.abs(input.turnX) < 0.01 && next < 0.95) {
    const wanted = Math.atan2(x - ahead[0], z - ahead[2]);
    character.yaw += Math.atan2(Math.sin(wanted - character.yaw), Math.cos(wanted - character.yaw)) * towards(2.2, dt);
    character.pitch += (-0.22 - character.pitch) * towards(1.2, dt);
  }
  Object.assign(character, { x: x + state.lean * 0.8, y, z, vx: 0, vy: 0, vz: 0, grounded: true, climbing: false, fallFrom: y });
  if (next < 1) return;
  character.y = floorY;
  character.vz = -2;
  enter(state, "floor");
  state.stop = 8;
  state.checkpoint = "floor";
  cues.push("thump", "done");
  interrupt(state, lines.landed);
  once(state, "floor");
}

function stepFloor(state: CanyonState, spot: SpotId | null, input: InputFrame, cues: Cue[]) {
  if (spot && input.interact) useHeater(state, spot as HeaterId, cues);
  stepStops(state);
  if (state.character.z < -168) once(state, "hatch");
  if (!inRoom(state)) return;
  enter(state, "thaw");
  state.stop = stops.length;
  once(state, "frozen", true);
}

/** Fills up while the key is held, and slips back when it isn't. */
function hold(value: number, held: boolean, seconds: number, dt: number) {
  return Math.min(1, Math.max(0, value + (held ? dt / seconds : -dt * 0.2)));
}

function stepRelay(state: CanyonState, spot: SpotId | null, input: InputFrame, dt: number, cues: Cue[]) {
  if (state.phase === "thaw") {
    state.thaw = hold(state.thaw, spot === "panel" && input.interactHeld, thawSeconds, dt);
    if (state.thaw < 1) return;
    enter(state, "power");
    cues.push("done");
    once(state, "thawed", true);
    return;
  }
  const before = Math.floor(state.power * relayCells + 1e-6);
  // Each cell that is in stays in.
  state.power = Math.max(before / relayCells, hold(state.power, spot === "sockets" && input.interactHeld, powerSeconds, dt));
  const seated = Math.floor(state.power * relayCells + 1e-6);
  if (seated > before) {
    state.cells -= seated - before;
    cues.push("pump");
  }
  if (state.power < 1) return;
  state.power = 1;
  state.checkpoint = "awake";
  enter(state, "log");
  cues.push("breaker", "done");
  interrupt(state, lines.awake);
  once(state, "doubt");
}

function stepLog(state: CanyonState, spot: SpotId | null, input: InputFrame, cues: Cue[]) {
  if (spot !== "log" || !input.interact) return;
  state.logRead = true;
  enter(state, "wake");
  cues.push("use", "door");
  interrupt(state, lines.log);
  say(state, state.cells > 0 ? lines.podSpare : lines.podCold);
}

function stepWake(state: CanyonState, spot: SpotId | null, input: InputFrame, dt: number, cues: Cue[]) {
  const { character } = state;
  if (character.z > sleepRoom.z0 && state.glass === 0) once(state, "pods", true);
  if (state.glass < 1) {
    state.glass = hold(state.glass, spot === "glass" && input.interactHeld, glassSeconds, dt);
    if (state.glass < 1) return;
    cues.push("done");
    interrupt(state, lines.face);
    say(state, lines.asleep);
    say(state, lines.unlock);
    return;
  }
  state.unlock = hold(state.unlock, spot === "unlock" && input.interactHeld, unlockSeconds, dt);
  if (state.unlock < 1) return;
  if (state.cells > 0) state.cells -= 1;
  else state.suitCold = true;
  enter(state, "leave");
  cues.push("breaker", "door");
  interrupt(state, lines.spring);
  say(state, lines.years);
  say(state, lines.tooGood);
  if (state.suitCold) say(state, lines.heatGone);
  say(state, lines.lead);
  say(state, lines.choice);
}

function stepLeave(state: CanyonState, spot: SpotId | null, input: InputFrame, dt: number, cues: Cue[]) {
  const { character } = state;
  // Room for the lid, and for the keeper to step out.
  if (state.risen < 3 && character.z > sleepRoom.z0 + 4.2) character.z -= 1.3 * dt;
  if (state.radio[0]?.line === lines.choice) state.said.add("asked");
  if (!state.sent && state.said.has("asked")) {
    if (input.interact && spot === "send") state.said.add("sending");
    if (!input.interactHeld) state.said.delete("sending");
    state.sending = hold(state.sending, spot === "send" && input.interactHeld && state.said.has("sending"), sendSeconds, dt);
    if (state.sending >= 1) {
      state.sent = true;
      cues.push("done");
      interrupt(state, lines.sent);
      say(state, lines.sentReply);
    }
  }
  if (character.y < floorY - 0.3) return;
  enter(state, "out");
  if (state.sent) interrupt(state, lines.lights);
  else {
    interrupt(state, lines.unsent);
    say(state, lines.lights);
  }
  say(state, lines.lift);
}

const keeperLegs = keeperPath.slice(1).map((to, index) => Math.hypot(...to.map((value, axis) => value - keeperPath[index][axis])));
const keeperWay = keeperLegs.reduce((sum, leg) => sum + leg, 0);

/** The keeper wakes, says what there is to say, and then leads the way to the lift. */
function stepKeeper(state: CanyonState, dt: number) {
  if (state.unlock < 1) return;
  state.risen += dt;
  if (state.risen < lidSeconds) return;
  const standing = keeperLegs[0];
  if (state.walked < standing) {
    state.walked = Math.min(standing, state.walked + (standing / (stepOutSeconds - lidSeconds)) * dt);
    return;
  }
  if (state.phase === "ride") state.walked = keeperWay;
  // Hurries when the player is already ahead.
  else if (state.phase === "out" || state.said.has("asked")) state.walked = Math.min(keeperWay, state.walked + (state.phase === "out" ? 3.4 : 1.7) * dt);
}

export interface KeeperPlace {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Metres walked, for the swing of the legs, and whether they are walking now. */
  stride: number;
  moving: boolean;
  climbing: boolean;
  outside: boolean;
}

/** Where the keeper is: asleep in the pod, standing, walking, or in the lift beside the player. */
export function keeperPlace(state: CanyonState): KeeperPlace {
  const { walked, character } = state;
  let left = walked;
  let leg = 0;
  while (leg < keeperLegs.length - 1 && left > keeperLegs[leg]) left -= keeperLegs[leg++];
  const [from, to] = [keeperPath[leg], keeperPath[leg + 1]];
  const share = Math.min(1, left / keeperLegs[leg]);
  const [x, y, z] = [0, 1, 2].map((axis) => from[axis] + (to[axis] - from[axis]) * share);
  const climbing = Math.abs(to[1] - from[1]) > 1;
  const waiting = walked <= keeperLegs[0] || walked >= keeperWay;
  // Asleep, they face out of the pod. Standing still, they face whoever woke them.
  const yaw = walked === 0 ? 0 : waiting ? Math.atan2(x - character.x, z - character.z) : climbing ? -Math.PI / 2 : Math.atan2(from[0] - to[0], from[2] - to[2]);
  return { x, y: state.phase === "ride" ? liftHeight(state) : y, z, yaw, stride: walked, moving: walked > 0 && !(walked === keeperLegs[0]) && walked < keeperWay, climbing, outside: y > roomFloor + 1 || state.phase === "ride" };
}

function stepRide(state: CanyonState, input: InputFrame, dt: number, cues: Cue[]) {
  const { character } = state;
  character.yaw -= input.aimX + input.turnX * 2.4 * dt;
  character.pitch = Math.max(-1.45, Math.min(1.45, character.pitch + input.aimY + input.turnY * 1.7 * dt));
  const pull = towards(3, dt);
  character.x += (lift.x - character.x) * pull;
  character.z += (lift.z - character.z) * pull;
  character.y = liftHeight(state);
  if (state.phaseTime < rideSeconds) return;
  enter(state, "above");
  cues.push("done");
  interrupt(state, state.sent ? lines.endSent : lines.endUnsent);
}

export function liftHeight({ phase, phaseTime }: CanyonState) {
  if (phase === "above" || phase === "complete") return floorY + 0.25 + 112;
  if (phase !== "ride") return floorY + 0.25;
  const share = Math.min(1, phaseTime / rideSeconds);
  // Starts and stops gently, and runs evenly in between.
  const eased = share < 0.15 ? (share * share) / 0.3 : share > 0.85 ? 0.85 - (1 - share) ** 2 / 0.3 : share - 0.075;
  return floorY + 0.25 + (eased / 0.85) * 112;
}

/** Moves the whole mission forward and returns what should be heard and felt. */
export function stepCanyon(state: CanyonState, input: InputFrame, { assist }: { assist: boolean }, dt: number): Cue[] {
  const cues: Cue[] = [];
  state.phaseTime += dt;
  if (state.phase === "failed" || state.phase === "complete") return cues;
  state.elapsed += dt;
  state.remark = Math.max(0, state.remark - dt);
  if (state.radio.length) {
    const current = state.radio[0];
    if (current.left === current.line.seconds) cues.push("radio");
    current.left -= dt;
    if (current.left <= 0) state.radio.shift();
  }
  const into = state.elapsed % 8;
  if (into < dt && state.phase === "descend") cues.push("gust");
  state.gust = into < 3 ? Math.sin((into / 3) * Math.PI) : 0;

  const { phase } = state;
  if (phase === "arrive") {
    if (state.phaseTime < arriveSeconds && !input.interact) return cues;
    if (state.phaseTime < arriveSeconds) state.radio = [];
    enter(state, "battery");
    say(state, lines.battery);
    return cues;
  }
  if (phase === "above") {
    if (state.phaseTime >= aboveSeconds) enter(state, "complete");
    return cues;
  }
  stepWarmth(state, assist, dt, cues);
  if ((state.phase as Phase) === "failed") return cues;
  if (phase === "out" || phase === "ride") state.wake += wakeSpeed * dt;
  stepKeeper(state, dt);
  if (phase === "slide") {
    stepSlide(state, input, dt, cues);
    return cues;
  }
  if (phase === "ride") {
    const { phaseTime } = state;
    if (phaseTime >= 6 && phaseTime - dt < 6) {
      say(state, lines.riding);
      say(state, lines.ridingReply);
      say(state, state.suitCold ? lines.rideCold : lines.rideWarm);
    }
    stepRide(state, input, dt, cues);
    return cues;
  }

  const spot = spotInReach(state);
  const holding = input.interactHeld && (spot === "panel" || spot === "sockets" || spot === "glass" || spot === "unlock" || (spot === "send" && state.sending > 0));
  walk(state, input, holding, dt, cues);

  if (phase === "battery") {
    if (spot === "battery" && input.interact) {
      cues.push("use", "door");
      enter(state, "descend");
      interrupt(state, lines.taken);
      say(state, lines.wayDown);
    }
  } else if (phase === "descend") stepDescend(state, spot, input, cues);
  else if (phase === "floor") stepFloor(state, spot, input, cues);
  else if (phase === "thaw" || phase === "power") stepRelay(state, spot, input, dt, cues);
  else if (phase === "log") stepLog(state, spot, input, cues);
  else if (phase === "wake") stepWake(state, spot, input, dt, cues);
  else if (phase === "leave") stepLeave(state, spot, input, dt, cues);
  else if (phase === "out" && spot === "lift" && input.interact) {
    enter(state, "ride");
    cues.push("use", "pump");
  }
  return cues;
}

export function goal(state: CanyonState): Goal | null {
  switch (state.phase) {
    case "battery":
      return { title: "Take the battery", detail: "It's in the side of the Godwit, by the orange lamp." };
    case "descend":
      if (state.stop < 2) return { title: "Go down the steps", detail: "They start at the edge of the canyon and follow the wall. The first heater is at the bottom of them." };
      if (state.stop < 5) return { title: "Go down to the ice bridge", detail: "Down the ladder by the first heater, then along the wall." };
      if (state.stop < 7) return { title: "Cross the ice bridge", detail: "Jump the gap in the middle. If you miss, a ledge catches you." };
      return { title: "Go down to the frozen fall", detail: "Follow the steps along the west wall. A heater is on the left before they start." };
    case "floor":
      return { title: "Reach Relay Five", detail: "Follow the canyon floor to the base. The hatch is at the foot of the mast." };
    case "thaw":
      return { title: "Thaw the relay", detail: "The frozen panel on the far wall. Stand close and hold." };
    case "power":
      return { title: "Give the relay three cells", detail: "Same panel. Hold until all three are in." };
    case "log":
      return { title: "Read the keeper's log", detail: "It's on the desk under the lamp." };
    case "wake":
      if (state.glass < 1) return { title: "Find the pod that's still running", detail: "Through the door behind the desk, in the sleep room. Clear the frost off its glass." };
      return { title: "Wake the keeper", detail: state.cells > 0 ? "Unlock the pod. It takes the cell you saved." : "Unlock the pod. It takes your suit's heat." };
    case "leave":
      if (!state.sent) return { title: "Climb out with Abara", detail: "Before you go, you can send the true log from the desk. Or leave it." };
      return { title: "Climb out with Abara", detail: "Back up the ladder to the canyon floor." };
    case "out":
      return { title: "Ride the keeper's lift", detail: "The cage under the cable, past the mast." };
    default:
      return null;
  }
}

/** On the long flights, the marker keeps a little way ahead on the steps. A far one would sink out of the picture. */
const flightTo: Record<number, (typeof flights)[number]> = { 1: flights[0], 4: flights[1], 7: flights[2] };
const lead = 13;

export interface Waypoint {
  x: number;
  y: number;
  z: number;
  name: string;
  /** Replaces the name and distance, for when the marker isn't at the place itself. */
  label?: string;
}

const inPassage = ({ x, z }: Character) => z > room.z1 - 1.2 && x > -43.1 && x < -41.5 || z > sleepRoom.z0;

/** The next place to head for. */
export function waypoint(state: CanyonState): Waypoint | null {
  const { phase, character } = state;
  const at = (place: readonly [number, number, number], name: string, up = 0) => ({ x: place[0], y: place[1] + up, z: place[2], name });
  if (phase === "battery") return at(spots.battery.position, "Battery", 0.5);
  if (phase === "descend" || phase === "floor") {
    if (onSlab(character.x, character.y, character.z)) return at([-34.6, -47.4, 9], "Ladder");
    // Off the top of that ladder, the way on is round the end of the rope.
    if (character.z > bridge.z1 - 0.4 && character.x > -38.2 && character.x < bridge.gapTo + 1 && character.y > bridge.y - 1) return at([-36.8, bridge.y, 6.2], "Bridge", 1.5);
    const next = stops[Math.min(state.stop, stops.length - 1)];
    const flight = phase === "descend" ? flightTo[state.stop] : undefined;
    if (flight) {
      const { from, to, outer, inner } = flight;
      const way = Math.sign(to.z - from.z);
      const z = character.z + way * lead;
      if ((next.at[2] - z) * way > 0) {
        const share = Math.min(1, Math.max(0, (z - from.z) / (to.z - from.z)));
        const metres = Math.round(Math.hypot(next.at[0] - character.x, next.at[1] - character.y, next.at[2] - character.z));
        return { ...at([(outer + inner) / 2, from.y + (to.y - from.y) * share, z], next.name, from.y - to.y > 20 ? 3.2 : 2.4), label: `${next.name}, ${metres} m` };
      }
    }
    return at(next.at, next.name, 1.5);
  }
  if (phase === "thaw" || phase === "power") return at(spots.panel.position, "Relay Five", 0.5);
  // While the keeper is talking there is nowhere to hurry to.
  if (phase === "wake" && state.radio[0]?.line === lines.log) return null;
  if (phase === "log") return at(spots.log.position, "Keeper's log", 0.5);
  if (phase === "wake") return inPassage(character) ? at(spots.glass.position, "Pod", 0.5) : at([-42.3, roomFloor + 1.6, room.z1 + 0.5], "Sleep room");
  // The marker waits until the keeper has been heard.
  if (phase === "leave" && !state.said.has("asked")) return null;
  if (phase === "leave" && character.z > room.z1 - 1) return at([-42.3, roomFloor + 1.6, room.z1 - 1.6], "Way out");
  if (phase === "leave") return at([-40.6, roomFloor + 1.6, -184], "Ladder out");
  if (phase === "out") return inRoom(state) ? at([-40.6, roomFloor + 1.6, -184], "Ladder out") : at(spots.lift.position, "Lift", 0.8);
  return null;
}

/** Where the ship is while it comes in to land, and when it stands. */
export function shipPlace({ phase, phaseTime }: CanyonState) {
  const share = phase === "arrive" ? phaseTime / (arriveSeconds - 2) : 1;
  const across = smooth(share);
  const down = smooth((share - 0.35) / 0.65);
  return {
    x: shipAt.x - 52 * (1 - across),
    y: shipAt.y + 34 * (1 - down),
    z: shipAt.z - 330 * (1 - across),
    yaw: Math.PI * (1 - smooth((share - 0.45) / 0.5)),
    pitch: 0.1 * Math.sin(Math.PI * Math.min(1, share)),
    landed: share >= 1
  };
}
