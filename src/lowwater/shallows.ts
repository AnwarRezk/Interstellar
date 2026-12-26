import type { Line } from "../guide/cast";
import type { InputFrame } from "../input/frame";
import { gravity, makeCharacter, type Character } from "../mission/character";
import type { Cue, Goal } from "../mission/mission";
import { bounds, calmSea, groundAt, lane, obstacles, pieceOrder, runLength, shipBody, shipRest, spots, type SpotId } from "./path";
import { lines } from "./script";
import { waterAt, waveHeight, waveSpeed } from "./wave";

export type Phase = "arrive" | "search" | "reveal" | "run" | "engines" | "climb" | "over" | "complete" | "failed";
export type Checkpoint = "landing" | "cell" | "wave" | "aboard";
export type FailReason = "wave";
export type { Cue };

export interface ShallowsState {
  phase: Phase;
  checkpoint: Checkpoint;
  failReason: FailReason | null;
  /** Seconds on your own watch. */
  elapsed: number;
  phaseTime: number;
  character: Character;
  /** How many pieces of the relay have been picked up. */
  found: number;
  pull: number;
  lifting: number;
  /** Carrying the mail drum. */
  drum: boolean;
  /** Height of the calm water. It sinks before the wave comes. */
  sea: number;
  /** Metres from the ship's landing place to the crest. Infinity while nobody has seen it. */
  wave: number;
  /** How much of the wave stands above the horizon, from 0 to 1. */
  risen: number;
  /** How far back to the ship, from 0 to 1. The best so far. */
  progress: number;
  /** Seconds without getting any closer to the ship, and how far it was then. */
  stalled: number;
  mark: number;
  engines: number;
  ship: { x: number; y: number; vx: number; vy: number; burn: number };
  said: Set<string>;
  radio: { line: Line; left: number; guidance: boolean }[];
}

export interface ShallowsSnapshot {
  checkpoint: Checkpoint;
  elapsed: number;
  drum?: boolean;
}

export const arriveSeconds = 14;
export const revealSeconds = 6.5;
export const overSeconds = 25;
const enginesSeconds = 2.6;
const pullSeconds = 2.4;
const liftSeconds = 1.6;
const reach = 2.5;
const firstSeen = 4300;
/** Its foot reaches far ahead of its crest, so nearer than this it's already here. */
const closest = 560;
/** With flight assist on, it holds back here until the player is aboard. */
const heldBack = 690;

const towards = (rate: number, dt: number) => 1 - Math.exp(-dt * rate);
export const smooth = (value: number) => {
  const held = Math.min(1, Math.max(0, value));
  return held * held * held * (held * (held * 6 - 15) + 10);
};

const say = (state: ShallowsState, line: Line) => {
  state.radio = state.radio.filter((entry) => !entry.guidance);
  state.radio.push({ line, left: line.seconds, guidance: false });
};
/** For moments when what is being said no longer matters. */
const interrupt = (state: ShallowsState, line: Line) => {
  state.radio = [{ line, left: line.seconds, guidance: false }];
};
const once = (state: ShallowsState, id: keyof typeof lines, now = false) => {
  if (state.said.has(id)) return;
  state.said.add(id);
  (now ? interrupt : say)(state, lines[id]);
};

function enter(state: ShallowsState, phase: Phase) {
  state.phase = phase;
  state.phaseTime = 0;
}

const startPlaces: Record<Checkpoint, { x: number; z: number; yaw: number; found: number; phase: Phase }> = {
  // Beside the cabin, looking out along the wreck.
  landing: { x: 3.6, z: 10.5, yaw: Math.PI + 0.2, found: 0, phase: "arrive" },
  cell: { x: 9.4 + lane(78.6), z: 78.6, yaw: Math.PI + 0.35, found: 2, phase: "search" },
  wave: { x: -12.6 + lane(126.4), z: 126.4, yaw: Math.PI / 2, found: 3, phase: "reveal" },
  aboard: { x: 2.6, z: 9.6, yaw: 0, found: 3, phase: "engines" }
};

export function createShallows(from: ShallowsSnapshot = { checkpoint: "landing", elapsed: 0 }): ShallowsState {
  const { checkpoint } = from;
  const { x, z, yaw, found, phase } = startPlaces[checkpoint];
  const chased = checkpoint === "wave" || checkpoint === "aboard";
  const state: ShallowsState = {
    phase,
    checkpoint,
    failReason: null,
    elapsed: from.elapsed,
    phaseTime: 0,
    character: makeCharacter(x, groundAt(x, z), z, yaw),
    found,
    pull: found > 2 ? 1 : 0,
    lifting: 0,
    drum: checkpoint === "aboard" && from.drum === true,
    sea: calmSea,
    wave: checkpoint === "aboard" ? boardingDistance : chased ? firstSeen : Infinity,
    risen: checkpoint === "aboard" ? 1 : 0,
    progress: checkpoint === "aboard" ? 1 : 0,
    stalled: 0,
    mark: 0,
    engines: 0,
    ship: { x: 0, y: shipRest, vx: 0, vy: 0, burn: 0 },
    said: new Set(),
    radio: []
  };
  state.sea = seaWanted(state);
  if (checkpoint === "landing") {
    say(state, lines.arriving);
    say(state, lines.shallow);
  } else if (checkpoint === "cell") once(state, "cell");
  else if (checkpoint === "wave") once(state, "see");
  else once(state, "aboard");
  return state;
}

export const snapshot = ({ checkpoint, elapsed, drum }: ShallowsState): ShallowsSnapshot => ({ checkpoint, elapsed, drum });

export const isOnFoot = (phase: Phase) => phase === "search" || phase === "run";
/** Seen from outside the ship. */
export const isOutside = (phase: Phase) => phase === "arrive" || phase === "engines" || phase === "climb" || phase === "over" || phase === "complete";

/** The sea draws back while the wave is far, and comes back just before it. */
function seaWanted({ phase, found, progress }: ShallowsState) {
  if (phase === "run") return progress > 0.74 ? 0.02 : -0.3;
  if (phase === "reveal") return -0.3;
  if (phase === "search") return found === 2 ? -0.14 : calmSea;
  return calmSea;
}

function usable(state: ShallowsState): SpotId[] {
  if (state.phase === "search") return [pieceOrder[state.found]];
  if (state.phase === "run") return state.drum ? ["hatch"] : ["hatch", "drum"];
  return [];
}

/** What the player can use right now: close enough and roughly in view. */
export function spotInReach(state: ShallowsState): SpotId | null {
  const { character } = state;
  const lookX = -Math.sin(character.yaw);
  const lookZ = -Math.cos(character.yaw);
  return (
    usable(state).find((id) => {
      const [x, , z] = spots[id].position;
      const [dx, dz] = [x - character.x, z - character.z];
      const flat = Math.hypot(dx, dz);
      return flat < (id === "hatch" ? 3.2 : id === "drum" ? 3.8 : reach) && (flat < 0.8 || (dx * lookX + dz * lookZ) / flat > 0.35);
    }) ?? null
  );
}

export const isOptional = (spot: SpotId | null) => spot === "drum";
export const progress = (state: ShallowsState, spot: SpotId | null) => (spot === "memory" ? state.pull : spot === "drum" ? state.lifting : 0);
export const depthAt = (state: ShallowsState) => Math.max(0, state.sea - state.character.y);

/** Fast on sand, slow in water, and slower still with something heavy. */
export function paceIn(depth: number, hurry: boolean, drum: boolean) {
  const wade = Math.min(1, depth / 0.5);
  const top = hurry ? 5.1 + (2.7 - 5.1) * wade ** 0.7 : 3.5 + (2.2 - 3.5) * wade ** 0.7;
  return drum ? top * 0.84 : top;
}

function walk(state: ShallowsState, input: InputFrame, holding: boolean, dt: number, cues: Cue[]) {
  const { character } = state;
  character.yaw -= input.aimX + input.turnX * 2.4 * dt;
  character.pitch = Math.max(-1.45, Math.min(1.45, character.pitch + input.aimY + input.turnY * 1.7 * dt));
  const steps = Math.max(1, Math.ceil(dt * 60));
  const part = dt / steps;
  for (let index = 0; index < steps; index += 1) {
    const depth = depthAt(state);
    const length = Math.max(1, Math.hypot(input.moveX, input.moveY));
    const [ahead, across] = holding ? [0, 0] : [input.moveY / length, input.moveX / length];
    const speed = paceIn(depth, input.boost, state.drum);
    const [sin, cos] = [Math.sin(character.yaw), Math.cos(character.yaw)];
    // Getting going takes effort here, most of all in water.
    const grip = towards(character.grounded ? 6 - 3 * Math.min(1, depth / 0.4) : 1.2, part);
    character.vx += ((-sin * ahead + cos * across) * speed - character.vx) * grip;
    character.vz += ((-cos * ahead - sin * across) * speed - character.vz) * grip;
    // The shallows run towards the wave, and pull at whoever is walking in them.
    const moving = Math.hypot(ahead, across) > 0.1;
    const pullWest = state.phase === "run" && moving ? -0.7 * Math.min(1, depth / 0.3) : 0;
    let x = character.x + (character.vx + pullWest) * part;
    let z = character.z + character.vz * part;
    if (z > shipBody.z0 && z < shipBody.z1 && Math.abs(x) < shipBody.halfX) {
      if (character.z >= shipBody.z1 || character.z <= shipBody.z0) z = character.z;
      else x = Math.sign(character.x || 1) * shipBody.halfX;
    }
    obstacles.forEach((thing) => {
      const [dx, dz] = [x - thing.x, z - thing.z];
      const away = Math.hypot(dx, dz) || 0.001;
      if (away >= thing.r) return;
      x = thing.x + (dx / away) * thing.r;
      z = thing.z + (dz / away) * thing.r;
    });
    character.x = Math.max(bounds.x0, Math.min(bounds.x1, x));
    character.z = Math.max(bounds.z0, Math.min(bounds.z1, z));
    const ground = groundAt(character.x, character.z);
    if (input.jump && index === 0 && character.grounded && !holding) {
      character.vy = state.drum ? 3 : 4.2;
      character.grounded = false;
    }
    if (character.grounded) character.y = ground;
    else {
      character.vy -= gravity * part;
      character.y += character.vy * part;
      if (character.y <= ground) {
        Object.assign(character, { y: ground, vy: 0, grounded: true });
        cues.push("thump");
      }
    }
    character.fallFrom = character.y;
  }
}

/** Fills up while the key is held, and slips back when it isn't. */
const hold = (value: number, held: boolean, seconds: number, dt: number) => Math.min(1, Math.max(0, value + (held ? dt / seconds : -dt * 0.25)));

function stepSearch(state: ShallowsState, spot: SpotId | null, input: InputFrame, dt: number, cues: Cue[]) {
  const { character, found } = state;
  if (character.z > 17) once(state, "slow");
  if (found === 1 && character.z > 50) once(state, "drumSeen");
  if (found === 2 && character.z > 95) once(state, "odd");
  if (found === 2 && Math.hypot(character.x - spots.memory.position[0], character.z - spots.memory.position[2]) < 7) once(state, "memory");
  if (found < 2) {
    if (!spot || !input.interact) return;
    state.found += 1;
    cues.push("use", "done");
    interrupt(state, found === 0 ? lines.mast : lines.cell);
    if (found === 1) state.checkpoint = "cell";
    return;
  }
  state.pull = hold(state.pull, spot === "memory" && input.interactHeld, pullSeconds, dt);
  if (state.pull < 1) return;
  state.found = 3;
  state.checkpoint = "wave";
  state.wave = firstSeen;
  enter(state, "reveal");
  cues.push("thump", "done");
  interrupt(state, lines.got);
  once(state, "see");
}

/** For a moment the view goes to the wave by itself. Moving the mouse takes it back. */
function stepReveal(state: ShallowsState, input: InputFrame, dt: number) {
  const { character } = state;
  character.vx = character.vz = 0;
  character.yaw -= input.aimX + input.turnX * 2.4 * dt;
  character.pitch = Math.max(-1.45, Math.min(1.45, character.pitch + input.aimY + input.turnY * 1.7 * dt));
  if (Math.abs(input.aimX) + Math.abs(input.turnX) < 0.004) {
    const off = Math.PI / 2 - character.yaw;
    character.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * towards(2.2, dt);
    character.pitch += (0.06 - character.pitch) * towards(1.8, dt);
  }
  if (state.phaseTime < revealSeconds) return;
  enter(state, "run");
  interrupt(state, lines.run);
  once(state, "sandbars");
}

const boardingDistance = 760;

function stepWave(state: ShallowsState, assist: boolean, dt: number) {
  if (state.phase === "reveal") {
    state.risen = smooth(state.phaseTime / 7.5);
    state.wave -= waveSpeed * dt * 0.6;
    return;
  }
  state.risen = Math.min(1, state.risen + dt / 6);
  // It keeps pace with the run, so it's close for everyone who gets to the ship. With help on, it also holds back.
  const wanted = boardingDistance + (firstSeen - 300 - boardingDistance) * Math.max(0, 1 - state.progress / 0.97);
  const pace = 0.95 + (state.wave - wanted) / 600;
  const held = assist ? Math.min(1, Math.max(0, (state.wave - heldBack) / 250)) : 1;
  state.wave -= waveSpeed * Math.min(1.8, Math.max(0.5, pace)) * held * dt;
}

function stepRun(state: ShallowsState, spot: SpotId | null, input: InputFrame, assist: boolean, dt: number, cues: Cue[]) {
  const { character } = state;
  const now = Math.min(1, Math.max(0, 1 - (character.z - spots.hatch.position[2]) / runLength));
  state.stalled += dt;
  if (now > state.mark + 0.02) {
    state.mark = now;
    state.stalled = 0;
  }
  state.progress = Math.max(state.progress, now);
  stepWave(state, assist, dt);
  const [drumX, , drumZ] = spots.drum.position;
  if (!state.drum && character.z - drumZ < 17 && character.z > drumZ + 3 && Math.abs(character.x - drumX) < 25) once(state, "drumChoice", true);
  if (now > 0.66) once(state, "half");
  if (now > 0.76) once(state, "returning", true);
  if (now > 0.9) once(state, "close");
  if (state.stalled > 7) {
    state.stalled = 0;
    once(state, "behind");
  }
  if (!state.drum) {
    state.lifting = hold(state.lifting, spot === "drum" && input.interactHeld, liftSeconds, dt);
    if (state.lifting >= 1) {
      state.drum = true;
      cues.push("done");
      interrupt(state, lines.drumTaken);
    }
  }
  if (spot === "hatch" && input.interact) {
    state.checkpoint = "aboard";
    state.progress = 1;
    // Seen from outside now, so nobody sees it move closer or further.
    state.wave = Math.min(boardingDistance, Math.max(710, state.wave));
    enter(state, "engines");
    cues.push("use", "door");
    interrupt(state, lines.aboard);
    return;
  }
  if (!assist && state.wave < closest) fail(state, cues);
}

function fail(state: ShallowsState, cues: Cue[]) {
  enter(state, "failed");
  state.failReason = "wave";
  state.radio = [];
  cues.push("fail", "bridge");
}

/** Metres between the ship and the crest behind it. Negative once the ship is over. */
export const lead = ({ ship, wave }: ShallowsState) => ship.x + wave;

function stepShip(state: ShallowsState, input: InputFrame, assist: boolean, dt: number, cues: Cue[]) {
  const { ship } = state;
  const burning = input.moveY > 0.2 || input.boost || input.interactHeld;
  ship.burn += ((burning ? 1 : 0) - ship.burn) * towards(burning ? 3 : 5, dt);
  if (state.phase === "engines") {
    // The last stretch is drawn out a little, so there is time to feel it.
    state.wave -= waveSpeed * (assist ? Math.max(0, Math.min(1, (state.wave - 610) / 60)) * 0.5 : 0.5) * dt;
    const before = Math.floor(state.engines * 3);
    state.engines = hold(state.engines, burning, enginesSeconds, dt);
    if (Math.floor(state.engines * 3) > before) cues.push("pump");
    if (state.engines >= 1) {
      enter(state, "climb");
      cues.push("breaker");
      interrupt(state, lines.clear);
    } else if (!assist && state.wave < closest) fail(state, cues);
    return;
  }
  const over = state.phase === "over";
  const power = over ? 0.75 : ship.burn;
  ship.vx += ((over ? 34 : 16 + 32 * power) - ship.vx) * towards(0.5, dt);
  ship.vy += ((over ? 7 : -4 + 44 * power) - ship.vy) * towards(over ? 0.35 : 0.7, dt);
  ship.x += ship.vx * dt;
  ship.y = Math.max(shipRest, ship.y + ship.vy * dt);
  state.wave -= waveSpeed * dt;
  const ahead = lead(state);
  const water = waterAt(ahead);
  if (over) {
    ship.y = Math.max(ship.y, water + 16);
    if (state.phaseTime > 4) {
      once(state, "more");
      once(state, state.drum ? "endDrum" : "endNoDrum");
    }
    if (state.phaseTime < overSeconds) return;
    enter(state, "complete");
    return;
  }
  if (!burning && state.phaseTime > 1.5) once(state, "letGo", true);
  if (water > 60) once(state, "face", true);
  if (!assist && ship.burn < 0.4 && ship.y < water + 4) return fail(state, cues);
  // The water piles up under the ship and carries it. It starts a little early, because near the crest it is steep.
  const carried = waterAt(Math.max(0, ahead - 110)) + 16;
  if (ship.y < carried) ship.y += (carried - ship.y) * towards(3.2, dt);
  if (ahead > -25) return;
  enter(state, "over");
  cues.push("done");
  interrupt(state, lines.over);
}

/** Moves the whole mission forward and returns what should be heard and felt. */
export function stepShallows(state: ShallowsState, input: InputFrame, { assist }: { assist: boolean }, dt: number): Cue[] {
  const cues: Cue[] = [];
  state.phaseTime += dt;
  if (state.phase === "failed") {
    state.wave -= waveSpeed * dt;
    return cues;
  }
  if (state.phase === "complete") return cues;
  state.elapsed += dt;
  if (state.radio.length) {
    const current = state.radio[0];
    if (current.left === current.line.seconds) cues.push("radio");
    current.left -= dt;
    if (current.left <= 0) state.radio.shift();
  }
  state.sea += (seaWanted(state) - state.sea) * towards(state.phase === "run" && state.progress > 0.74 ? 0.7 : 0.28, dt);

  switch (state.phase) {
    case "arrive":
      if (state.phaseTime < arriveSeconds && !input.interact) break;
      if (state.phaseTime < arriveSeconds) state.radio = [];
      enter(state, "search");
      once(state, "down");
      break;
    case "search": {
      const spot = spotInReach(state);
      walk(state, input, spot === "memory" && input.interactHeld, dt, cues);
      stepSearch(state, spot, input, dt, cues);
      break;
    }
    case "reveal":
      stepReveal(state, input, dt);
      stepWave(state, assist, dt);
      break;
    case "run": {
      const spot = spotInReach(state);
      walk(state, input, spot === "drum" && input.interactHeld, dt, cues);
      stepRun(state, spot, input, assist, dt, cues);
      break;
    }
    default:
      stepShip(state, input, assist, dt, cues);
  }
  return cues;
}

export function goal(state: ShallowsState): Goal | null {
  switch (state.phase) {
    case "search":
      if (state.found === 0) return { title: "Find the antenna", detail: "By the leaning mast, straight ahead of the ship. Follow the marker." };
      if (state.found === 1) return { title: "Find the power cell", detail: "Further out. Look for the blinking lamp." };
      return { title: "Find the relay's memory", detail: "The last piece, half buried in the sand." };
    case "run":
      return { title: "Get back to the Godwit", detail: "Run on the pale sand. The water slows you down." };
    case "engines":
      return { title: "Clear the engines", detail: "Hold the burn until they catch." };
    case "climb":
      return { title: "Climb over the wave", detail: "Keep holding the burn." };
    default:
      return null;
  }
}

export interface Waypoint {
  x: number;
  y: number;
  z: number;
  name: string;
}

const names: Record<SpotId, string> = { mast: "Antenna", cell: "Power cell", memory: "Memory", drum: "Mail drum", hatch: "Godwit" };

/** The next place to head for. */
export function waypoint(state: ShallowsState): Waypoint | null {
  if (!isOnFoot(state.phase)) return null;
  const id = state.phase === "run" ? "hatch" : pieceOrder[state.found];
  const [x, y, z] = spots[id].position;
  return { x, y: y + 0.9, z, name: names[id] };
}

/** How much the wave fills the world, from 0 far away to 1 on top of you. For sound, light and shaking. */
export const nearness = (state: ShallowsState) => (state.wave === Infinity ? 0 : state.risen * Math.min(1, Math.max(0, 1 - (lead(state) - 200) / 4000)) ** 2.2);
export { waveHeight };
