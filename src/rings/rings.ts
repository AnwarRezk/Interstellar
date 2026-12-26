import { makeSteering, steer, type Steering } from "../flight/steering";
import type { Line } from "../guide/cast";
import type { InputFrame } from "../input/frame";
import type { Cue, Goal } from "../mission/mission";
import { away, berth, chunksAround, hole, lampCount, relay, start, throat, type Place } from "./path";
import { lines } from "./script";

export type Phase = "arrive" | "drift" | "near" | "berth" | "choice" | "climb" | "cross" | "beyond" | "called" | "complete" | "failed";
export type Checkpoint = "arrive" | "drift" | "climb" | "beyond";
export type FailReason = "ice" | "edge";

export interface RingsShip extends Place {
  vx: number;
  vy: number;
  vz: number;
  /** Positive is left, up, and rolled left. */
  yaw: number;
  pitch: number;
  roll: number;
  steering: Steering;
}

export interface RingsState {
  phase: Phase;
  checkpoint: Checkpoint;
  failReason: FailReason | null;
  elapsed: number;
  phaseTime: number;
  ship: RingsShip;
  burning: boolean;
  /** How loud the ship is, from 0 to 1. It takes a moment to die away. */
  noise: number;
  /** Tones heard so far, and how clear the last one was. */
  tones: number;
  clarity: number;
  /** Seconds the nose has been held on the tone. */
  held: number;
  /** Seconds the marker stays on the last place the tone was clear. */
  fix: number;
  fixes: number;
  /** Whether the tone has been heard at all yet. */
  silent: boolean;
  /** Seconds spent listening before the first fix. */
  listened: number;
  /** Fast enough to drift on without the engines. */
  coasting: boolean;
  /** The nose has been on the wormhole during the climb. */
  lined: boolean;
  bumps: number;
  /** How much of its power the ship has lent, from 0 to 1. */
  lent: number;
  /** Null until the question is settled. */
  answered: boolean | null;
  /** Lamps lit on the way up. */
  lit: number;
  /** The way through: from the wormhole back to where the ship came from, how far along it, and how far off the middle. */
  axis: Place;
  through: number;
  sideX: number;
  sideY: number;
  remark: number;
  radio: { line: Line; left: number; guidance: boolean }[];
}

export interface RingsSnapshot {
  checkpoint: Checkpoint;
  elapsed: number;
  answered?: boolean;
  bumps?: number;
}

export const toneEvery = 2.1;
export const fixSeconds = 13;
/** How far off the tone the nose may be to count as on it. */
export const toneWindow = 0.17;
/** Seconds of listening before the marker helps. */
const markerAfter = 8;
const nearRange = 600;
const berthRange = 190;
const lendSeconds = 4.5;
const choiceOpens = 12.5;
const choiceCloses = 34;
const crossFrom = 1500;
const farSide = -2700;
const edgeSide = 210;
export const callSeconds = 27;

const topSpeed: Partial<Record<Phase, number>> = { arrive: 330, drift: 125, near: 70, climb: 430 };

const towards = (rate: number, dt: number) => 1 - Math.exp(-dt * rate);
const between = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const smoothstep = (value: number, from: number, to: number) => {
  const share = between((value - from) / (to - from), 0, 1);
  return share * share * (3 - 2 * share);
};
const shortest = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

const say = (state: RingsState, line: Line) => {
  state.radio = state.radio.filter((entry) => !entry.guidance);
  state.radio.push({ line, left: line.seconds, guidance: false });
};
/** For moments when what is being said no longer matters. */
const interrupt = (state: RingsState, line: Line) => {
  state.radio = [{ line, left: line.seconds, guidance: false }];
};

/** The way the nose has to point to face a place. */
const facing = (from: Place, to: Place) => ({
  yaw: Math.atan2(from.x - to.x, from.z - to.z),
  pitch: Math.atan2(to.y - from.y, Math.hypot(to.x - from.x, to.z - from.z))
});

export const noseWay = ({ yaw, pitch }: { yaw: number; pitch: number }): Place => ({
  x: -Math.sin(yaw) * Math.cos(pitch),
  y: Math.sin(pitch),
  z: -Math.cos(yaw) * Math.cos(pitch)
});

function makeShip(at: Place, yaw: number, pitch: number, speed: number): RingsShip {
  const way = noseWay({ yaw, pitch });
  return { ...at, vx: way.x * speed, vy: way.y * speed, vz: way.z * speed, yaw, pitch, roll: 0, steering: makeSteering() };
}

/** The way through when a run starts beyond the wormhole. */
const straightAxis = () => {
  const far = away(hole, relay);
  return { x: (relay.x - hole.x) / far, y: (relay.y - hole.y) / far, z: (relay.z - hole.z) / far };
};

export function createRings(from: RingsSnapshot = { checkpoint: "arrive", elapsed: 0 }): RingsState {
  const { checkpoint } = from;
  const axis = straightAxis();
  const inward = facing(axis, { x: 0, y: 0, z: 0 });
  const down = facing(start, { x: 0, y: 0, z: 0 });
  const ship =
    checkpoint === "arrive"
      ? // A little off the marker, so there is something to put right.
        makeShip(start, down.yaw - 0.3, down.pitch + 0.16, 150)
      : checkpoint === "drift"
        ? makeShip({ x: 0, y: 30, z: -40 }, 0, 0, 40)
        : checkpoint === "climb"
          ? makeShip(berth, facing(berth, relay).yaw, 0.2, 0)
          : makeShip({ x: 0, y: 0, z: 0 }, inward.yaw, inward.pitch, 0);
  const state: RingsState = {
    phase: checkpoint,
    checkpoint,
    failReason: null,
    elapsed: from.elapsed,
    phaseTime: 0,
    ship,
    burning: false,
    noise: 0,
    tones: 0,
    clarity: 0,
    held: 0,
    fix: 0,
    fixes: 0,
    silent: false,
    listened: 0,
    coasting: false,
    lined: false,
    bumps: from.bumps ?? 0,
    lent: 0,
    answered: checkpoint === "climb" || checkpoint === "beyond" ? (from.answered ?? false) : null,
    lit: 0,
    axis,
    through: checkpoint === "beyond" ? farSide : 0,
    sideX: 0,
    sideY: 0,
    remark: 0,
    radio: []
  };
  if (checkpoint === "arrive") {
    say(state, lines.arriving);
    say(state, lines.down);
  } else if (checkpoint === "drift") say(state, lines.inside);
  else if (checkpoint === "climb") say(state, lines.climb);
  else arriveBeyond(state);
  return state;
}

function enter(state: RingsState, phase: Phase) {
  state.phase = phase;
  state.phaseTime = 0;
  state.remark = 0;
  if (phase === "drift" || phase === "climb" || phase === "beyond") state.checkpoint = phase;
}

function arriveBeyond(state: RingsState) {
  interrupt(state, state.answered ? lines.throughLight : lines.throughAlone);
  say(state, lines.turnRound);
}

function fail(state: RingsState, reason: FailReason, cues: Cue[]) {
  enter(state, "failed");
  state.failReason = reason;
  state.radio = [];
  cues.push("fail");
}

/** What the ship is steering for now, wherever that is, compared with the nose: positive is left, and up. */
export function offset(state: RingsState, to: Place) {
  const wanted = facing(state.ship, to);
  return { yaw: shortest(wanted.yaw - state.ship.yaw), pitch: wanted.pitch - state.ship.pitch };
}
export const toneOffset = (state: RingsState) => offset(state, relay);

/** The nose compared with the way through: towards the far side while crossing, and back towards home afterwards. */
export function holeOffset(state: RingsState) {
  const { axis, ship } = state;
  const home = state.phase === "beyond" || state.phase === "called" || state.phase === "complete";
  const sign = home ? 1 : -1;
  const wanted = facing({ x: 0, y: 0, z: 0 }, { x: axis.x * sign, y: axis.y * sign, z: axis.z * sign });
  return { yaw: shortest(wanted.yaw - ship.yaw), pitch: wanted.pitch - ship.pitch };
}
export const facingHome = (state: RingsState) => state.phase === "beyond" && Math.hypot(holeOffset(state).yaw, holeOffset(state).pitch) < 0.24;
export const canAnswer = (state: RingsState) => state.phase === "choice" && state.answered === null && state.phaseTime > choiceOpens + 3;
export const canCall = (state: RingsState) => facingHome(state) && state.phaseTime > 4;
export const speed = ({ ship }: RingsState) => Math.hypot(ship.vx, ship.vy, ship.vz);
/** Whether the relay's lamps are on. */
export const relayAwake = ({ phase }: RingsState) => phase === "choice" || phase === "climb" || phase === "cross";

function steerShip(state: RingsState, input: InputFrame, assist: boolean, dt: number) {
  const { ship, phase } = state;
  const turn = steer(ship.steering, input, 0.95, dt);
  const bank = assist ? 0 : ship.roll;
  ship.yaw += turn.yaw * Math.cos(bank) + turn.pitch * Math.sin(bank);
  ship.pitch += turn.pitch * Math.cos(bank) - turn.yaw * Math.sin(bank);
  ship.roll += turn.roll;
  if (assist) {
    ship.roll += (between(ship.steering.yawRate * 0.42, -0.36, 0.36) - ship.roll) * towards(2.4, dt);
    const handsOff = Math.abs(ship.steering.yawRate) + Math.abs(ship.steering.pitchRate) < 0.05;
    if (handsOff && state.silent && phase === "drift") {
      // Close to the tone, the ship settles onto it by itself.
      const off = toneOffset(state);
      if (Math.abs(off.yaw) < 0.35) ship.yaw += off.yaw * towards(1.1, dt);
    }
    if (handsOff && phase === "drift") ship.pitch -= ship.pitch * towards(0.35, dt);
    if (phase === "cross") {
      // Let go, and the ship looks for the middle by itself, a little lazily.
      const off = holeOffset(state);
      const pull = towards(handsOff ? 0.9 : 0.25, dt);
      ship.yaw += off.yaw * pull;
      ship.pitch += off.pitch * pull;
    }
  }
  ship.pitch += (between(ship.pitch, -1.25, 1.25) - ship.pitch) * towards(6, dt);
}

/** Pushes and brakes. Nothing else slows the ship down. */
function pushShip(state: RingsState, input: InputFrame, assist: boolean, dt: number) {
  const { ship, phase } = state;
  const top = topSpeed[phase] ?? 0;
  const way = noseWay(ship);
  if (state.burning) {
    const blend = towards(phase === "climb" ? 0.4 : 0.75, dt);
    ship.vx += (way.x * top - ship.vx) * blend;
    ship.vy += (way.y * top - ship.vy) * blend;
    ship.vz += (way.z * top - ship.vz) * blend;
  } else if (input.moveY < -0.3) {
    const keep = Math.exp(-dt * 0.95);
    ship.vx *= keep;
    ship.vy *= keep;
    ship.vz *= keep;
  }
  if (phase === "drift" || phase === "near") {
    // The rings are thin. The ship stays in them, so there is only left and right to think about.
    ship.vy += (-ship.y * 0.35 - ship.vy) * towards(1.1, dt);
    if (assist && phase === "near") slowDown(ship, 30 + away(ship, relay) * 0.08, dt);
  }
  if (assist && (phase === "climb" || (phase === "drift" && state.held > 0.4))) {
    // The path bends towards the nose even without a burn, so a small mistake doesn't last. In the ice, only while the nose is on the tone.
    const now = speed(state);
    const blend = towards(phase === "climb" ? 0.35 : 0.6, dt);
    ship.vx += (way.x * now - ship.vx) * blend;
    ship.vy += (way.y * now - ship.vy) * blend;
    ship.vz += (way.z * now - ship.vz) * blend;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  ship.z += ship.vz * dt;
}

function slowDown(ship: RingsShip, top: number, dt: number) {
  const now = Math.hypot(ship.vx, ship.vy, ship.vz);
  if (now <= top) return;
  const keep = 1 - (1 - top / now) * towards(1.2, dt);
  ship.vx *= keep;
  ship.vy *= keep;
  ship.vz *= keep;
}

const shipSize = 9;

/** Ice near the ship. Returns false if it ended the run. */
function meetIce(state: RingsState, assist: boolean, dt: number, cues: Cue[]) {
  const { ship } = state;
  const now = Math.hypot(ship.vx, ship.vz);
  for (const chunk of chunksAround(ship.x, ship.z, 170)) {
    const [dx, dy, dz] = [ship.x - chunk.x, ship.y - chunk.y, ship.z - chunk.z];
    const far = Math.hypot(dx, dy, dz) || 1;
    const touch = chunk.size * 0.95 + shipSize;
    if (far < touch) {
      if (!assist && speed(state) > 70) {
        fail(state, "ice", cues);
        return false;
      }
      // Knocked off it, slower than before.
      const into = Math.min(0, (ship.vx * dx + ship.vy * dy + ship.vz * dz) / far);
      const out = 14 - into * 1.3;
      ship.vx = (ship.vx + (dx / far) * out) * 0.6;
      ship.vy = (ship.vy + (dy / far) * out) * 0.6;
      ship.vz = (ship.vz + (dz / far) * out) * 0.6;
      ship.x = chunk.x + (dx / far) * (touch + 0.5);
      ship.y = chunk.y + (dy / far) * (touch + 0.5);
      ship.z = chunk.z + (dz / far) * (touch + 0.5);
      state.bumps += 1;
      cues.push("land");
      if (state.remark <= 0) {
        interrupt(state, state.bumps > 1 ? lines.iceAgain : lines.ice);
        state.remark = 10;
      }
      continue;
    }
    if (!assist || now < 5) continue;
    // With the assist on, small thrusters lean the path away from ice that lies ahead.
    const ahead = -(dx * ship.vx + dz * ship.vz) / now;
    const room = touch + 13;
    if (ahead < 0 || ahead > 165 || Math.abs(dy) > room) continue;
    const across = (dx * ship.vz - dz * ship.vx) / now;
    if (Math.abs(across) > room) continue;
    const lean = (across < 0 ? -1 : 1) * (1 - Math.abs(across) / room) * (1 - ahead / 190) * 1.5 * dt;
    const [vx, vz] = [ship.vx, ship.vz];
    ship.vx = vx * Math.cos(lean) + vz * Math.sin(lean);
    ship.vz = vz * Math.cos(lean) - vx * Math.sin(lean);
  }
  return true;
}

function stepArrive(state: RingsState, assist: boolean, dt: number, cues: Cue[]) {
  const { ship } = state;
  if (assist) {
    // The last stretch gathers everyone in at the clear place, and evens out.
    const far = Math.hypot(ship.x, ship.z);
    slowDown(ship, 70 + Math.max(0, ship.y) * 0.22 + far * 0.02, dt);
  }
  // However it is flown, the way down ends in the clear place.
  const wanted = facing(ship, { x: 0, y: 0, z: 0 });
  const now = Math.max(90, speed(state));
  const way = noseWay(wanted);
  const pull = towards(0.12 + 1.1 * smoothstep(state.phaseTime, 14, 40), dt);
  ship.vx += (way.x * now - ship.vx) * pull;
  ship.vy += (way.y * now - ship.vy) * pull;
  ship.vz += (way.z * now - ship.vz) * pull;
  if (ship.y > 60) return;
  enter(state, "drift");
  // Whatever way the ship came down, it goes on level.
  const level = Math.min(110, Math.hypot(ship.vx, ship.vz) + 20);
  const flat = Math.hypot(ship.vx, ship.vz) || 1;
  ship.vx *= level / flat;
  ship.vz *= level / flat;
  cues.push("done");
  interrupt(state, lines.inside);
}

/** The relay calls once every two seconds. How well it is heard depends on the nose, and on how quiet the ship is. */
function stepListen(state: RingsState, dt: number) {
  const off = toneOffset(state);
  const wide = Math.hypot(off.yaw, off.pitch);
  const heard = (1 - smoothstep(wide, toneWindow * 0.6, 2.2) * 0.9) * (1 - smoothstep(state.noise, 0.12, 0.6));
  state.clarity = heard;
  const before = Math.floor((state.elapsed - dt) / toneEvery);
  if (Math.floor(state.elapsed / toneEvery) > before) state.tones += 1;
  state.fix = Math.max(0, state.fix - dt);
  // Once the nose is on the tone it may wander a little.
  const on = state.silent && state.noise < 0.2 && wide < toneWindow * (state.held > 0 ? 1.8 : 1);
  state.held = on ? state.held + dt : Math.max(0, state.held - dt * 2);
  if (state.held < 0.6) return;
  // The marker only starts to fade once the nose or the burn leaves the tone.
  if (state.fix < fixSeconds - 0.5) state.fixes += state.fix > 0 ? 0 : 1;
  state.fix = fixSeconds;
}

function stepDrift(state: RingsState, assist: boolean, dt: number, cues: Cue[]) {
  const { ship } = state;
  const hadFix = state.fixes > 0;
  stepListen(state, dt);
  if (!state.silent && state.noise < 0.15 && state.phaseTime > 3.5) {
    state.silent = true;
    interrupt(state, lines.silent);
  }
  if (!hadFix && state.fixes > 0) {
    state.silent = true;
    cues.push("done");
    interrupt(state, lines.fix);
  }
  if (state.silent && !state.fixes) state.listened += dt;
  state.coasting = speed(state) > (state.coasting ? 40 : 72);
  if (!meetIce(state, assist, dt, cues)) return;
  const far = away(ship, relay);
  const leaving = (ship.vx * (ship.x - relay.x) + ship.vz * (ship.z - relay.z)) / far;
  if (far > 5000 && leaving > 0) {
    const keep = Math.exp(-dt * between((far - 5000) / 900, 0, 1.4));
    ship.vx *= keep;
    ship.vz *= keep;
  }
  if (state.silent && state.remark <= 0 && !state.radio.length) {
    if (leaving > 25 && !state.burning) {
      say(state, lines.lost);
      state.remark = 16;
    } else if (state.burning && !state.fixes && state.phaseTime > 12) {
      say(state, lines.loud);
      state.remark = 16;
    }
  }
  if (far > nearRange) return;
  enter(state, "near");
  interrupt(state, lines.near);
}

function stepNear(state: RingsState, assist: boolean, dt: number, cues: Cue[]) {
  const { ship } = state;
  if (!meetIce(state, assist, dt, cues)) return;
  const far = away(ship, berth);
  // The gap is a bowl: whoever comes in stays in, and ends up beside the relay.
  const pull = towards(0.18 + 0.5 * smoothstep(state.phaseTime, 15, 45), dt);
  const now = Math.max(26, speed(state));
  ship.vx += (((berth.x - ship.x) / far) * now - ship.vx) * pull;
  ship.vz += (((berth.z - ship.z) / far) * now - ship.vz) * pull;
  if (far > berthRange) return;
  enter(state, "berth");
  interrupt(state, lines.berth);
}

/** Ultron holds the ship beside the relay, nose towards it. */
function holdStill(state: RingsState, dt: number) {
  const { ship } = state;
  const pull = 0.5;
  // A damped spring, so the ship arrives without a jerk however fast it came.
  ship.vx += ((berth.x - ship.x) * pull - ship.vx * 1.5) * dt;
  ship.vy += ((berth.y - ship.y) * pull - ship.vy * 1.5) * dt;
  ship.vz += ((berth.z - ship.z) * pull - ship.vz * 1.5) * dt;
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  ship.z += ship.vz * dt;
  const wanted = facing(ship, relay);
  const turn = towards(0.9, dt);
  ship.yaw += shortest(wanted.yaw - ship.yaw) * turn;
  ship.pitch += (0.04 - ship.pitch) * turn;
  ship.roll -= ship.roll * turn;
}

export const atBerth = ({ phase, ship }: RingsState) => phase === "berth" && away(ship, berth) < 22;

function stepBerth(state: RingsState, input: InputFrame, dt: number, cues: Cue[]) {
  holdStill(state, dt);
  const before = state.lent;
  if (atBerth(state) && input.interactHeld) {
    if (before === 0) cues.push("pump");
    state.lent = Math.min(1, before + dt / lendSeconds);
  } else {
    if (before > 0.25 && before < 1 && state.remark <= 0) {
      interrupt(state, lines.slipped);
      state.remark = 9;
    }
    state.lent = Math.max(0, before - dt * 0.35);
  }
  if (state.lent < 1) return;
  enter(state, "choice");
  cues.push("breaker", "done");
  interrupt(state, lines.awake);
  say(state, lines.message);
}

function stepChoice(state: RingsState, input: InputFrame, dt: number, cues: Cue[]) {
  holdStill(state, dt);
  const { phaseTime } = state;
  if (phaseTime >= choiceOpens && phaseTime - dt < choiceOpens) say(state, lines.choice);
  if (!canAnswer(state) || !(input.interact || input.jump || phaseTime > choiceCloses)) return;
  state.answered = input.interact;
  enter(state, "climb");
  if (state.answered) {
    cues.push("use");
    interrupt(state, lines.answered);
    say(state, lines.dark);
  } else interrupt(state, lines.kept);
  say(state, lines.climb);
}

function stepClimb(state: RingsState, dt: number, cues: Cue[]) {
  const { ship, phaseTime } = state;
  const lit = Math.min(lampCount, Math.floor(phaseTime / 0.8));
  if (lit > state.lit) cues.push("use");
  state.lit = lit;
  const off = offset(state, hole);
  state.lined ||= Math.hypot(off.yaw, off.pitch) < 0.35;
  if (state.checkpoint === "climb" && phaseTime >= 15 && phaseTime - dt < 15) say(state, lines.first);
  const far = away(ship, hole);
  if (far > 10000) {
    // Too far the wrong way: the path bends back towards the wormhole.
    const pull = towards(4 * smoothstep(far, 10000, 12500), dt);
    ship.vx += (((hole.x - ship.x) / far) * 160 - ship.vx) * pull;
    ship.vy += (((hole.y - ship.y) / far) * 160 - ship.vy) * pull;
    ship.vz += (((hole.z - ship.z) / far) * 160 - ship.vz) * pull;
  }
  if (far > crossFrom) return;
  state.axis = { x: (ship.x - hole.x) / far, y: (ship.y - hole.y) / far, z: (ship.z - hole.z) / far };
  state.through = Math.sqrt(far * far - throat * throat);
  enter(state, "cross");
  interrupt(state, lines.cross);
}

/** Directions across the way through: to the ship's right, and up. */
export function acrossAxis({ axis }: RingsState): { right: Place; up: Place } {
  // Looking along -axis, right is (-axis) x (0, 1, 0).
  const flat = Math.hypot(axis.x, axis.z) || 1;
  const right = { x: axis.z / flat, y: 0, z: -axis.x / flat };
  return { right, up: { x: right.z * -axis.y, y: right.z * axis.x - right.x * axis.z, z: right.x * axis.y } };
}

function stepCross(state: RingsState, assist: boolean, dt: number, cues: Cue[]) {
  const { ship, phaseTime } = state;
  const before = state.through;
  // Slow through the middle, where there is most to see.
  const pace = 95 + 95 * smoothstep(Math.abs(state.through), 150, 1100);
  state.through -= pace * dt;
  const off = holeOffset(state);
  state.sideX += (off.yaw * pace + Math.sin(phaseTime * 0.55 + 0.6) * 20 + Math.sin(phaseTime * 1.3) * 9) * dt;
  state.sideY += (-off.pitch * pace + Math.sin(phaseTime * 0.7 + 2) * 15) * dt;
  const wide = Math.hypot(state.sideX, state.sideY);
  if (wide > 100 && state.remark <= 0) {
    say(state, lines.side);
    state.remark = 11;
  }
  if (!assist && wide > edgeSide) {
    fail(state, "edge", cues);
    return;
  }
  if (assist) {
    const back = wide > 150 ? 0.9 : 0.12;
    state.sideX -= state.sideX * towards(back, dt);
    state.sideY -= state.sideY * towards(back, dt);
  }
  // The burn does nothing in here, so the ship simply follows the way through.
  const r = Math.hypot(state.through, throat);
  Object.assign(ship, { x: hole.x + state.axis.x * r, y: hole.y + state.axis.y * r, z: hole.z + state.axis.z * r, vx: 0, vy: 0, vz: 0 });
  if (before > -500 && state.through <= -500) say(state, lines.middle);
  if (state.through > farSide) return;
  enter(state, "beyond");
  arriveBeyond(state);
}

function stepBeyond(state: RingsState, input: InputFrame, dt: number, cues: Cue[]) {
  state.through -= 26 * dt;
  state.sideX -= state.sideX * towards(0.3, dt);
  state.sideY -= state.sideY * towards(0.3, dt);
  if (!canCall(state) || !input.interact) return;
  enter(state, "called");
  cues.push("use");
  interrupt(state, lines.call);
  say(state, state.answered ? lines.replyWithLight : lines.replyAlone);
  say(state, lines.next);
}

function stepCalled(state: RingsState, dt: number, cues: Cue[]) {
  const { ship } = state;
  state.through -= 26 * dt;
  const off = holeOffset(state);
  const turn = towards(0.8, dt);
  ship.yaw += off.yaw * turn;
  ship.pitch += off.pitch * turn;
  ship.roll -= ship.roll * turn;
  if (state.phaseTime < callSeconds) return;
  enter(state, "complete");
  cues.push("done");
}

/** Moves the whole mission forward and returns what should be heard and felt. */
export function stepRings(state: RingsState, input: InputFrame, { assist }: { assist: boolean }, dt: number): Cue[] {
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

  const { phase } = state;
  // Both keys that mean "faster" elsewhere mean the burn here.
  state.burning = topSpeed[phase] !== undefined && (input.boost || input.moveY > 0.3);
  const loud = state.burning ? 1 : input.moveY < -0.3 && topSpeed[phase] !== undefined ? 0.3 : 0;
  state.noise += (loud - state.noise) * towards(loud > state.noise ? 6 : 1.5, dt);
  if (phase !== "berth" && phase !== "choice" && phase !== "called") steerShip(state, input, assist, dt);
  if (topSpeed[phase] !== undefined) pushShip(state, input, assist, dt);

  if (phase === "arrive") stepArrive(state, assist, dt, cues);
  else if (phase === "drift") stepDrift(state, assist, dt, cues);
  else if (phase === "near") stepNear(state, assist, dt, cues);
  else if (phase === "berth") stepBerth(state, input, dt, cues);
  else if (phase === "choice") stepChoice(state, input, dt, cues);
  else if (phase === "climb") stepClimb(state, dt, cues);
  else if (phase === "cross") stepCross(state, assist, dt, cues);
  else if (phase === "beyond") stepBeyond(state, input, dt, cues);
  else stepCalled(state, dt, cues);
  return cues;
}

export const snapshot = ({ checkpoint, elapsed, answered, bumps }: RingsState): RingsSnapshot => ({ checkpoint, elapsed, answered: answered === true, bumps });

export function goal(state: RingsState): Goal | null {
  switch (state.phase) {
    case "arrive":
      return { title: "Fly down to the rings", detail: "Put the nose on the marker, and burn." };
    case "drift":
      if (!state.silent) return { title: "Let go of the burn", detail: "The relay is too faint to hear over the engines." };
      if (!state.fixes) return { title: "Turn towards the tone", detail: "The circle is brightest on the side it comes from. Turn that way until all of it is bright." };
      if (!state.coasting) return { title: "Push towards the relay", detail: "Put the nose on the marker, and hold the burn until we're moving." };
      return { title: "Drift to the relay", detail: "Let go of the burn. Keep the marker in the middle, and steer round the ice." };
    case "near":
      return { title: "Drift up to the relay", detail: "Steer for the marker, on the small blinking lamp. The ship docks by itself." };
    case "berth":
      return { title: "Lend the relay your power", detail: "Hold the switch down until all its lamps are on." };
    case "choice":
      return canAnswer(state) ? { title: "Answer them, or keep your lamps", detail: "If you answer, they'll know you're coming, but you cross with your lamps out. Either way, the wormhole is next." } : null;
    case "climb":
      if (!state.lined) return { title: "Turn to the wormhole", detail: "It's the small ball high above the rings. The relay's lamps lead to it." };
      return { title: "Follow the lamps", detail: "Hold the burn. They lead up out of the rings, to the wormhole." };
    case "cross":
      return { title: "Hold the middle", detail: "Keep the nose on the centre of the ball." };
    case "beyond":
      return { title: "Turn round and call home", detail: "Point the ship at the ball you came out of." };
    default:
      return null;
  }
}

export interface Waypoint extends Place {
  name: string;
  /** Whether to add the distance. */
  range: boolean;
}

/** Straight behind, an arrow could point anywhere, so it points to the side to turn to. */
function turnTo({ ship }: RingsState, yaw: number, there: Waypoint): Waypoint {
  if (Math.abs(yaw) < 1.7) return there;
  const side = noseWay({ yaw: ship.yaw + Math.sign(yaw) * 1.5, pitch: 0 });
  return { x: side.x * 2000, y: side.y * 2000, z: side.z * 2000, name: there.name, range: false };
}

/** Where to go next, compared with the ship. */
export function waypoint(state: RingsState): Waypoint | null {
  const { ship, phase } = state;
  const to = (place: Place, name: string, range: boolean) => ({ x: place.x - ship.x, y: place.y - ship.y, z: place.z - ship.z, name, range });
  if (phase === "arrive") return to({ x: 0, y: 0, z: 0 }, "Way in", true);
  if (phase === "drift") {
    // First a chance to find it by ear. Once it has been heard clearly, the marker stays.
    if (!state.fixes && state.listened < markerAfter) return null;
    return turnTo(state, toneOffset(state).yaw, to(relay, state.fixes ? "Relay Three" : "The tone", state.fixes > 0));
  }
  if (phase === "near") return to(relay, "Relay Three", true);
  if (phase === "climb") return turnTo(state, offset(state, hole).yaw, to(hole, "Wormhole", true));
  if (phase === "beyond") return turnTo(state, holeOffset(state).yaw, { x: state.axis.x * 2000, y: state.axis.y * 2000, z: state.axis.z * 2000, name: "Home", range: false });
  return null;
}
