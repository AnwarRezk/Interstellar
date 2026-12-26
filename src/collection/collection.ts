import { makeStormShip, stepStormShip } from "../flight/storm";
import type { Line } from "../guide/cast";
import type { InputFrame } from "../input/frame";
import { body, makeCharacter, stepCharacter, type Character } from "../mission/character";
import { glide, shipRestHeight, shortAngle, smoother, type Cue, type Goal } from "../mission/mission";
import { stepSpaceShip, type SpaceShip } from "./flight";
import { gap, gateHalfWidth, gates, jettyX, solids, spots, waterHeight, type QuaySpot } from "./quay";
import { lines } from "./script";
import { facing, isStill, makeTumble, settleTumble, stepTumble, stopped, swingingAway, type Tumble } from "./tumble";

export type Phase =
  | "bag"
  | "walk"
  | "liftoff"
  | "channel"
  | "climb"
  | "quiet"
  | "find"
  | "hold"
  | "throw"
  | "pull"
  | "stow"
  | "choose"
  | "burn"
  | "complete"
  | "failed";

export type Checkpoint = "quay" | "airborne" | "orbit" | "aboard";
export type FailReason = "crash" | "struck" | "low";

export interface Place {
  x: number;
  y: number;
  z: number;
}

export interface CollectionState {
  phase: Phase;
  checkpoint: Checkpoint;
  failReason: FailReason | null;
  elapsed: number;
  phaseTime: number;
  character: Character;
  /** Seconds spent in the mud, and how often it has happened. */
  mud: number;
  falls: number;
  ship: SpaceShip;
  /** The next pair of lamps, and how many were flown through. */
  gate: number;
  lamps: number;
  /** High enough to stop the engines. */
  readyToCoast: boolean;
  container: Place;
  tumble: Tumble;
  /** Where the ship was when it started to hold still, and where it is going. */
  holdFrom: (Place & { vx: number; vy: number; vz: number; yaw: number; pitch: number; roll: number }) | null;
  holdAt: Place & { yaw: number; pitch: number };
  /** Seconds until a line that missed is back. */
  reeling: number;
  misses: number;
  pulling: boolean;
  goodPulls: number;
  /** Seconds of pulling at the wrong time. */
  wrongPull: number;
  /** 0 out at the end of the line, 1 in the cradle under the ship. */
  winched: number;
  picket: Place;
  sack: Place;
  sackSaved: boolean;
  radio: { line: Line; left: number; guidance: boolean }[];
}

export interface CollectionSnapshot {
  checkpoint: Checkpoint;
  elapsed: number;
  /** Channel lamps flown through so far. */
  lamps?: number;
}

export const orbitHeight = 3000;
const coastHeight = 2550;
const flyingHeight = 15;
const liftoffSeconds = 7;
export const quietSeconds = 9.5;
const holdSeconds = 4.5;
const settleSeconds = 2.6;
const winchSeconds = 6;
export const burnSeconds = 13;
const holdDistance = 27;
const autoHoldRange = 44;
const picketRange = 170;
const sackRange = 20;
const reach = 2.4;
const earthGravity = 9.8;

const say = (state: CollectionState, line: Line) => {
  state.radio = state.radio.filter((entry) => !entry.guidance);
  state.radio.push({ line, left: line.seconds, guidance: false });
};

/** For moments when what is being said no longer matters. */
const interrupt = (state: CollectionState, line: Line) => {
  state.radio = [{ line, left: line.seconds, guidance: false }];
};

const apart = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const containerDistance = (state: CollectionState) => apart(state.ship, state.container);
export const picketDistance = (state: CollectionState) => apart(state.ship, state.picket);
export const sackDistance = (state: CollectionState) => apart(state.ship, state.sack);

const ahead = (from: Place, yaw: number, distance: number, rise = 0): Place => ({
  x: from.x - Math.sin(yaw) * distance,
  y: from.y + rise,
  z: from.z - Math.cos(yaw) * distance
});

/** Puts the container, the Picket and the loose sack around wherever the climb ended. */
function placeOrbit(state: CollectionState) {
  const { ship } = state;
  const heading = ship.yaw - 0.5;
  state.container = ahead(ship, heading, 950, 30);
  state.picket = ahead(state.container, heading - 1.15, 900, 60);
  state.sack = ahead(state.container, heading + 0.95, 260, -55);
}

function placeHold(state: CollectionState) {
  const { ship, container } = state;
  const away = Math.atan2(ship.x - container.x, ship.z - container.z);
  state.holdAt = {
    x: container.x + Math.sin(away) * holdDistance,
    y: container.y + 7,
    z: container.z + Math.cos(away) * holdDistance,
    yaw: away,
    pitch: -0.12
  };
}

export function createCollection(from: CollectionSnapshot = { checkpoint: "quay", elapsed: 0 }): CollectionState {
  const nowhere = { x: 0, y: orbitHeight, z: 0 };
  const state: CollectionState = {
    phase: "bag",
    checkpoint: from.checkpoint,
    failReason: null,
    elapsed: from.elapsed,
    phaseTime: 0,
    character: makeCharacter(jettyX, 0, 45.4, 0),
    mud: 0,
    falls: 0,
    ship: { ...makeStormShip(0, shipRestHeight, 0, 0), pitch: 0, speed: 0, vx: 0, vy: 0, vz: 0 },
    gate: 0,
    lamps: from.lamps ?? 0,
    readyToCoast: false,
    container: { ...nowhere },
    tumble: makeTumble(),
    holdFrom: null,
    holdAt: { ...nowhere, yaw: 0, pitch: 0 },
    reeling: 0,
    misses: 0,
    pulling: false,
    goodPulls: 0,
    wrongPull: 0,
    winched: 0,
    picket: { ...nowhere },
    sack: { ...nowhere },
    sackSaved: false,
    radio: []
  };
  const { ship } = state;
  if (from.checkpoint === "quay") {
    say(state, lines.morning);
  } else if (from.checkpoint === "airborne") {
    state.phase = "channel";
    Object.assign(ship, { y: flyingHeight, z: -90, speed: 48 });
  } else {
    Object.assign(ship, { y: orbitHeight, speed: 25, vz: -25 });
    placeOrbit(state);
    if (from.checkpoint === "orbit") {
      state.phase = "find";
      say(state, lines.container);
    } else {
      Object.assign(ship, ahead(state.container, Math.PI - 0.5, holdDistance, 7), { yaw: -0.5, speed: 0, vz: 0 });
      state.phase = "choose";
      state.winched = 1;
      Object.assign(state.tumble, { angle: 0, rate: 0 });
      say(state, lines.choice);
    }
  }
  return state;
}

function enter(state: CollectionState, phase: Phase) {
  state.phase = phase;
  state.phaseTime = 0;
}

function fail(state: CollectionState, reason: FailReason, cues: Cue[]) {
  enter(state, "failed");
  state.failReason = reason;
  state.radio = [];
  cues.push("fail");
}

export const isOnFoot = (phase: Phase) => phase === "bag" || phase === "walk";

/** What the use key would do now, if anything. */
export function usable(state: CollectionState): QuaySpot | "line" | null {
  if (state.phase === "throw") return facing(state.tumble) && state.reeling <= 0 ? "line" : null;
  if (state.phase === "pull") return "line";
  if (!isOnFoot(state.phase)) return null;
  const id: QuaySpot = state.phase === "bag" ? "bag" : "board";
  const [x, y, z] = spots[id].position;
  const { character } = state;
  const flat = Math.hypot(x - character.x, z - character.z);
  const facesIt = flat < 0.6 || (-(x - character.x) * Math.sin(character.yaw) - (z - character.z) * Math.cos(character.yaw)) / flat > 0.45;
  return facesIt && Math.hypot(flat, (y - character.y - body.eye) * 0.6) < reach ? id : null;
}

/** Without the assist, the player asks for the ship to be held still. */
export const canHold = (state: CollectionState) => state.phase === "find" && containerDistance(state) < autoHoldRange && state.ship.speed < 14;
export const canBurn = (state: CollectionState) => state.phase === "choose" && picketDistance(state) < picketRange;

function stepOnFoot(state: CollectionState, input: InputFrame, dt: number, cues: Cue[]) {
  const { character } = state;
  const { landedFrom } = stepCharacter(
    character,
    input,
    { solids, ladders: [], waterLevel: waterHeight, windX: 0, windZ: 0, holding: state.mud > 0, gravity: earthGravity },
    dt
  );
  if (landedFrom > 0.8) cues.push("thump");
  if (character.y < waterHeight + 0.3) {
    state.mud += dt;
    if (state.mud < 1.1) return;
    // Back on the boards, on whichever side of the gap the player had reached.
    const near = character.z < gap.z0 - 0.2;
    const inShed = character.z > 40;
    Object.assign(state, { mud: 0, falls: state.falls + 1 });
    Object.assign(character, makeCharacter(jettyX, 0, inShed ? 41.5 : near ? Math.max(-8, character.z) : gap.z1 + 5, 0));
    state.radio = state.radio.filter((entry) => !entry.guidance);
    say(state, state.falls > 1 ? lines.wetAgain : lines.wet);
    return;
  }
  const spot = usable(state);
  if (!input.interact || !spot) return;
  cues.push("use");
  if (spot === "bag") {
    enter(state, "walk");
    state.radio = [];
    say(state, lines.bag);
    say(state, lines.bagReply);
  } else {
    enter(state, "liftoff");
    cues.push("door");
    interrupt(state, lines.aboard);
  }
}

function stepLiftoff(state: CollectionState, dt: number) {
  const { ship, phaseTime } = state;
  const up = smoother(Math.min(1, Math.max(0, phaseTime - 1.4) / (liftoffSeconds - 1.4)));
  const run = smoother(Math.min(1, Math.max(0, phaseTime - 3) / (liftoffSeconds - 3)));
  ship.y = shipRestHeight + (flyingHeight - shipRestHeight) * up;
  ship.speed = 48 * run;
  ship.pitch = 0.07 * Math.sin(run * Math.PI);
  ship.z -= ship.speed * dt;
  if (phaseTime < liftoffSeconds) return;
  ship.pitch = 0;
  state.checkpoint = "airborne";
  enter(state, "channel");
}

function stepAir(state: CollectionState, input: InputFrame, assist: boolean, dt: number, cues: Cue[]) {
  const { ship } = state;
  const before = { x: ship.x, y: ship.y, z: ship.z };
  stepStormShip(ship, input, { assist, padDistance: Infinity, seaLevel: waterHeight, time: state.elapsed }, dt);
  if (ship.y < waterHeight + 1.4) return fail(state, "crash", cues);

  if (state.phase === "channel") {
    const gate = gates[state.gate];
    if (ship.z < gate.z) {
      if (Math.abs(ship.x - gate.x) < gateHalfWidth + 6 && ship.y < 60) {
        state.lamps += 1;
        cues.push("use");
      }
      state.gate += 1;
    }
    const early = ship.y > 110;
    if (!early && state.gate < gates.length) return;
    enter(state, "climb");
    if (early) say(state, lines.early);
    else if (state.lamps === gates.length) say(state, lines.allLamps);
    return;
  }

  // The air thins as the ship climbs, so the same engines push it faster and faster.
  const powered = input.boost;
  if (powered && assist && ship.pitch < 0.8) ship.pitch += (0.8 - ship.pitch) * (1 - Math.exp(-dt * 0.7));
  const thin = 1 + (powered ? 2.6 : 0.5) * Math.min(1, Math.max(0, ship.y) / 1700);
  ship.x += (ship.x - before.x) * (thin - 1);
  ship.z += (ship.z - before.z) * (thin - 1);
  const rise = (ship.y - before.y) * thin;
  ship.y = before.y + rise * Math.min(1, Math.max(0, (orbitHeight + 40 - before.y) / 420));

  if (!state.readyToCoast && ship.y > coastHeight) {
    state.readyToCoast = true;
    state.phaseTime = 0;
    if (powered) interrupt(state, lines.letGo);
  }
  if (!state.readyToCoast) return;
  const tooLong = state.phaseTime > 9;
  if (powered && !tooLong) return;
  enter(state, "quiet");
  state.radio = [];
  if (tooLong) say(state, lines.tookOver);
}

function stepQuiet(state: CollectionState, dt: number) {
  const { ship, phaseTime } = state;
  const settle = 1 - Math.exp(-dt * 0.7);
  ship.pitch += (0 - ship.pitch) * settle;
  ship.roll += (0 - shortAngle(ship.roll)) * settle;
  ship.speed += (25 - ship.speed) * (1 - Math.exp(-dt * 0.9));
  ship.y += (orbitHeight - ship.y) * settle;
  ship.x -= Math.sin(ship.yaw) * ship.speed * dt;
  ship.z -= Math.cos(ship.yaw) * ship.speed * dt;
  if (phaseTime > 5.5 && phaseTime - dt <= 5.5) say(state, lines.quiet);
  if (phaseTime < quietSeconds) return;
  Object.assign(ship, { steering: makeStormShip(0, 0, 0, 0).steering, vx: -Math.sin(ship.yaw) * ship.speed, vy: 0, vz: -Math.cos(ship.yaw) * ship.speed });
  placeOrbit(state);
  state.checkpoint = "orbit";
  enter(state, "find");
  say(state, lines.container);
}

/** Flying in orbit. Returns false if it ended the run. */
function stepOrbit(state: CollectionState, input: InputFrame, assist: boolean, limit: number, dt: number, cues: Cue[]) {
  const { ship } = state;
  stepSpaceShip(ship, input, { assist, limit }, dt);
  if (assist) ship.y += (Math.min(orbitHeight + 700, Math.max(orbitHeight - 500, ship.y)) - ship.y) * (1 - Math.exp(-dt * 3));
  if (ship.y < orbitHeight - 1100) {
    fail(state, "low", cues);
    return false;
  }
  return true;
}

function stepFind(state: CollectionState, input: InputFrame, assist: boolean, dt: number, cues: Cue[]) {
  const limit = 9 + Math.max(0, containerDistance(state) - autoHoldRange) * 0.24;
  if (!stepOrbit(state, input, assist, limit, dt, cues)) return;
  if (containerDistance(state) < 8) return fail(state, "struck", cues);
  if (assist ? containerDistance(state) > autoHoldRange : !(canHold(state) && input.interact)) return;
  const { x, y, z, vx, vy, vz, yaw, pitch, roll } = state.ship;
  state.holdFrom = { x, y, z, vx, vy, vz, yaw, pitch, roll };
  placeHold(state);
  enter(state, "hold");
  interrupt(state, lines.holding);
}

function stepHold(state: CollectionState) {
  const { ship, holdAt } = state;
  const from = state.holdFrom!;
  const share = Math.min(1, state.phaseTime / holdSeconds);
  const eased = smoother(share);
  ship.x = glide(from.x, from.vx, holdAt.x, share, holdSeconds);
  ship.y = glide(from.y, from.vy, holdAt.y, share, holdSeconds);
  ship.z = glide(from.z, from.vz, holdAt.z, share, holdSeconds);
  ship.yaw = from.yaw + shortAngle(holdAt.yaw - from.yaw) * eased;
  ship.pitch = from.pitch + (holdAt.pitch - from.pitch) * eased;
  ship.roll = shortAngle(from.roll) * (1 - eased);
  ship.speed = 0;
  if (share >= 1) enter(state, "throw");
}

function stepThrow(state: CollectionState, input: InputFrame, dt: number, cues: Cue[]) {
  state.reeling = Math.max(0, state.reeling - dt);
  if (!input.interact || state.reeling > 0) return;
  if (facing(state.tumble)) {
    cues.push("door");
    enter(state, "pull");
    interrupt(state, lines.caught);
    return;
  }
  cues.push("fault");
  state.misses += 1;
  state.reeling = 1.8;
  if (state.misses < 4) interrupt(state, lines.missed);
}

function stepPull(state: CollectionState, input: InputFrame, assist: boolean, dt: number, cues: Cue[]) {
  const { tumble } = state;
  const away = swingingAway(tumble);
  const pulling = input.interactHeld;
  if (pulling && away && !state.pulling) {
    cues.push("pump");
    state.goodPulls += 1;
    if (state.goodPulls === 2) interrupt(state, lines.goodPull);
  }
  state.pulling = pulling && away;
  // A moment's overlap is only a slow finger. Longer than that means the idea hasn't landed yet.
  state.wrongPull = pulling && !away ? state.wrongPull + dt : 0;
  if (state.wrongPull > 0.9 && state.wrongPull - dt <= 0.9 && state.phaseTime > 4) {
    const line = assist ? lines.wrongWay : lines.faster;
    if (state.radio[0]?.line !== line) interrupt(state, line);
  }
  stepTumble(tumble, pulling, assist, dt);
  if (!isStill(tumble)) return;
  enter(state, "stow");
  state.pulling = false;
  cues.push("done");
  interrupt(state, lines.still);
}

function stepStow(state: CollectionState, dt: number, cues: Cue[]) {
  settleTumble(state.tumble, dt);
  state.winched = smoother(Math.min(1, Math.max(0, state.phaseTime - settleSeconds) / winchSeconds));
  if (state.phaseTime < settleSeconds + winchSeconds) return;
  Object.assign(state.tumble, { angle: 0, rate: 0 });
  Object.assign(state.ship, { steering: makeStormShip(0, 0, 0, 0).steering, vx: 0, vy: 0, vz: 0, speed: 0 });
  state.checkpoint = "aboard";
  enter(state, "choose");
  cues.push("land");
  say(state, lines.stowed);
  say(state, lines.last);
  say(state, lines.choice);
}

function stepChoose(state: CollectionState, input: InputFrame, assist: boolean, dt: number, cues: Cue[]) {
  // Close to the Picket the assist slows down, so nobody shoots past the lamp.
  const limit = 25 + Math.max(0, picketDistance(state) - 60) * 0.35;
  if (!stepOrbit(state, input, assist, limit, dt, cues)) return;
  if (!state.sackSaved && sackDistance(state) < sackRange) {
    state.sackSaved = true;
    cues.push("done");
    interrupt(state, lines.sack);
  }
  if (!canBurn(state) || !input.boost) return;
  enter(state, "burn");
  state.radio = [];
  say(state, state.sackSaved ? lines.burnWithSack : lines.burnWithout);
}

/** Away from the Picket, climbing a little, with the Earth falling behind. */
function stepBurn(state: CollectionState, dt: number, cues: Cue[]) {
  const { ship, phaseTime, picket, container } = state;
  const settle = 1 - Math.exp(-dt * 0.8);
  const course = Math.atan2(container.x - picket.x, container.z - picket.z);
  ship.yaw += shortAngle(course + 0.35 - ship.yaw) * settle;
  ship.pitch += (0.12 - ship.pitch) * settle;
  ship.roll += (0 - shortAngle(ship.roll)) * settle;
  ship.speed += (30 + 900 * smoother(Math.min(1, phaseTime / burnSeconds)) - ship.speed) * (1 - Math.exp(-dt * 2));
  const level = Math.cos(ship.pitch);
  ship.x -= Math.sin(ship.yaw) * level * ship.speed * dt;
  ship.y += Math.sin(ship.pitch) * ship.speed * dt;
  ship.z -= Math.cos(ship.yaw) * level * ship.speed * dt;
  if (phaseTime > 9.2 && phaseTime - dt <= 9.2) interrupt(state, lines.farewell);
  if (phaseTime < burnSeconds + 5) return;
  enter(state, "complete");
  cues.push("done");
}

/** Moves the whole mission forward and returns what should be heard and felt. */
export function stepCollection(state: CollectionState, input: InputFrame, { assist }: { assist: boolean }, dt: number): Cue[] {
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
  if (state.phase === "find" || state.phase === "hold" || state.phase === "throw") stepTumble(state.tumble, false, true, dt);

  switch (state.phase) {
    case "bag":
    case "walk":
      stepOnFoot(state, input, dt, cues);
      break;
    case "liftoff":
      stepLiftoff(state, dt);
      break;
    case "channel":
    case "climb":
      stepAir(state, input, assist, dt, cues);
      break;
    case "quiet":
      stepQuiet(state, dt);
      break;
    case "find":
      stepFind(state, input, assist, dt, cues);
      break;
    case "hold":
      stepHold(state);
      break;
    case "throw":
      stepThrow(state, input, dt, cues);
      break;
    case "pull":
      stepPull(state, input, assist, dt, cues);
      break;
    case "stow":
      stepStow(state, dt, cues);
      break;
    case "choose":
      stepChoose(state, input, assist, dt, cues);
      break;
    case "burn":
      stepBurn(state, dt, cues);
  }
  return cues;
}

export const snapshot = (state: CollectionState): CollectionSnapshot => ({ checkpoint: state.checkpoint, elapsed: state.elapsed, lamps: state.lamps });

export function goal(state: CollectionState): Goal | null {
  switch (state.phase) {
    case "bag":
      return { title: "Take the mailbag", detail: "It's on the bench, to your left." };
    case "walk":
      return { title: "Board the Godwit", detail: "Along the jetty. Mind the missing boards." };
    case "channel":
      return { title: "Follow the lamps", detail: "They mark the channel out to sea. Fly between each pair." };
    case "climb":
      return state.readyToCoast ? null : { title: "Climb to orbit", detail: "Point the nose at the sky and hold the boost." };
    case "find":
      return { title: "Catch up with Container Nine", detail: "Turn until its light is in the middle. Slow down as you get close." };
    case "throw":
      return { title: "Throw the line", detail: "When the lamp turns white, that end is facing you." };
    case "pull":
      return { title: "Stop the tumbling", detail: "Hold the line while the lamp end swings away. Let go while it comes back." };
    case "choose":
      return state.sackSaved
        ? { title: "Head for the Picket", detail: "Its big lamp marks the way out." }
        : { title: "Head for the Picket", detail: "Its big lamp marks the way out. The loose sack is up to you." };
    default:
      return null;
  }
}

export interface Waypoint extends Place {
  name: string;
}

/** How far off the nose something is, in radians. */
function offNose({ ship }: CollectionState, place: Place) {
  const level = Math.cos(ship.pitch);
  const [x, y, z] = [place.x - ship.x, place.y - ship.y, place.z - ship.z];
  const along = -Math.sin(ship.yaw) * level * x + Math.sin(ship.pitch) * y - Math.cos(ship.yaw) * level * z;
  return Math.acos(Math.max(-1, Math.min(1, along / Math.max(0.001, Math.hypot(x, y, z)))));
}

/** The next place to head for. */
export function waypoint(state: CollectionState): Waypoint | null {
  switch (state.phase) {
    case "bag":
    case "walk": {
      const id = state.phase === "bag" ? "bag" : "board";
      const [x, y, z] = spots[id].position;
      // Out through the front of the shed, along the jetty, and only then across to the ship.
      if (id === "board" && state.character.z > 39.6) return { x: jettyX, y: 1.5, z: 38.6, name: "Jetty" };
      if (id === "board" && state.character.z > 11.4) return { x: jettyX, y: 1.5, z: 10, name: "Godwit" };
      return { x, y: y + 0.6, z, name: id === "bag" ? "Mailbag" : "Godwit" };
    }
    case "channel": {
      const { x, z } = gates[state.gate];
      return { x, y: 11, z, name: "Lamps" };
    }
    case "find":
      return { ...state.container, name: "Container Nine" };
    case "choose": {
      // The marker follows the player's interest: look at the sack, and it leads there instead.
      const wantsSack = !state.sackSaved && offNose(state, state.sack) < 0.45 && offNose(state, state.sack) < offNose(state, state.picket);
      return wantsSack ? { ...state.sack, name: "Loose sack" } : { ...state.picket, name: "The Picket" };
    }
    default:
      return null;
  }
}

/** What to show beside the container: how far the tumbling has been stopped, from 0 to 1. */
export const pullProgress = (state: CollectionState) => (state.phase === "pull" ? stopped(state.tumble) : 0);
