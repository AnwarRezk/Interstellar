import type { InputFrame } from "../input/frame";
import type { Box, Ladder } from "./level";

export interface Character {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** 0 looks north (-z). Positive turns left, as in three.js. */
  yaw: number;
  pitch: number;
  grounded: boolean;
  climbing: boolean;
  /** Height the current fall started from. */
  fallFrom: number;
}

export interface Surroundings {
  solids: readonly Box[];
  ladders: readonly Ladder[];
  /** Water height at the character's position, or -Infinity where it is dry. */
  waterLevel: number;
  windX: number;
  windZ: number;
  /** Set while both hands are busy, for example turning the dish. */
  holding: boolean;
  /** Metres per second squared. Miller's planet unless it says otherwise. */
  gravity?: number;
}

export const body = { half: 0.3, height: 1.8, eye: 1.65, stepUp: 0.45 };
/** Miller's planet pulls a third harder than Earth. */
export const gravity = 12.8;
const walkSpeed = 3.6;
const hurrySpeed = 5.2;
const wadeSpeed = 2.3;
const jumpSpeed = 5;
const climbSpeed = 2.8;
const turnSpeed = 2.4;
const maxStep = 1 / 60;

export function makeCharacter(x: number, y: number, z: number, yaw: number): Character {
  return { x, y, z, vx: 0, vy: 0, vz: 0, yaw, pitch: 0, grounded: true, climbing: false, fallFrom: y };
}

function overlaps(x: number, y: number, z: number, solid: Box) {
  return (
    x + body.half > solid.min[0] &&
    x - body.half < solid.max[0] &&
    y + body.height > solid.min[1] &&
    y < solid.max[1] &&
    z + body.half > solid.min[2] &&
    z - body.half < solid.max[2]
  );
}

const hitAt = (x: number, y: number, z: number, solids: readonly Box[]) =>
  solids.find((solid) => overlaps(x, y, z, solid));

export function waterDepth(character: Character, waterLevel: number) {
  return Math.max(0, waterLevel - character.y);
}

function moveSideways(character: Character, axis: "x" | "z", distance: number, solids: readonly Box[]) {
  if (distance === 0) return;
  const target = { x: character.x, z: character.z };
  target[axis] += distance;
  const hit = hitAt(target.x, character.y, target.z, solids);
  if (!hit) {
    character[axis] = target[axis];
    return;
  }
  const rise = hit.max[1] - character.y;
  if (character.grounded && rise > 0 && rise <= body.stepUp && !hitAt(target.x, hit.max[1], target.z, solids)) {
    character[axis] = target[axis];
    character.y = hit.max[1];
    return;
  }
  if (axis === "x") character.vx = 0;
  else character.vz = 0;
}

function moveVertically(character: Character, distance: number, solids: readonly Box[]) {
  const target = character.y + distance;
  const hits = solids.filter((solid) => overlaps(character.x, target, character.z, solid));
  if (!hits.length) {
    character.y = target;
    character.grounded = false;
    return;
  }
  if (distance <= 0) {
    character.y = Math.max(...hits.map((solid) => solid.max[1]));
    character.grounded = true;
  } else {
    character.y = Math.min(...hits.map((solid) => solid.min[1])) - body.height;
  }
  character.vy = 0;
}

function subStep(character: Character, input: InputFrame, jump: boolean, around: Surroundings, dt: number) {
  const forwardX = -Math.sin(character.yaw);
  const forwardZ = -Math.cos(character.yaw);
  const rightX = Math.cos(character.yaw);
  const rightZ = -Math.sin(character.yaw);
  const length = Math.max(1, Math.hypot(input.moveX, input.moveY));
  const moveX = around.holding ? 0 : input.moveX / length;
  const moveY = around.holding ? 0 : input.moveY / length;
  const depth = waterDepth(character, around.waterLevel);
  const swimming = depth > 1.35;

  const ladder = around.ladders.find(
    (candidate) =>
      character.x > candidate.min[0] - 0.05 &&
      character.x < candidate.max[0] + 0.05 &&
      character.z > candidate.min[2] &&
      character.z < candidate.max[2] &&
      character.y >= candidate.min[1] - 0.05 &&
      character.y < candidate.max[1]
  );
  const towardRungs = ladder ? forwardX * ladder.facing : 0;
  const wantsUp = ladder !== undefined && moveY * towardRungs > 0.15;
  character.climbing = ladder !== undefined && (wantsUp || !character.grounded) && !jump;

  if (character.climbing && ladder) {
    const climb = Math.abs(towardRungs) > 0.3 ? moveY * Math.sign(towardRungs) : 0;
    character.vy = climb * climbSpeed;
    // Lean into the rungs only, so climbing down never walks you off backwards.
    character.vx = climb > 0 ? ladder.facing * 1.6 : 0;
    const middle = (ladder.min[2] + ladder.max[2]) / 2;
    character.vz = Math.max(-1.2, Math.min(1.2, (middle - character.z) * 6));
    character.fallFrom = character.y;
  } else {
    const speed = depth > 0.5 ? wadeSpeed : input.boost ? hurrySpeed : walkSpeed;
    const wishX = (forwardX * moveY + rightX * moveX) * speed;
    const wishZ = (forwardZ * moveY + rightZ * moveX) * speed;
    const grip = 1 - Math.exp(-dt * (character.grounded ? 10 : swimming ? 4 : 2.2));
    character.vx += (wishX - character.vx) * grip;
    character.vz += (wishZ - character.vz) * grip;
    if (jump && (character.grounded || ladder)) {
      character.vy = jumpSpeed;
      character.grounded = false;
    }
    if (swimming) {
      // Float with the head just above the surface.
      const rise = Math.min(1.6, (depth - 1.4) * 3);
      character.vy += (rise - character.vy) * (1 - Math.exp(-dt * 5));
      character.fallFrom = character.y;
    } else {
      character.vy -= (around.gravity ?? gravity) * dt;
    }
  }

  const braced = around.holding || character.climbing;
  // Someone standing still leans into the wind and is hardly moved by it.
  const standing = character.grounded && moveX === 0 && moveY === 0;
  const push = braced ? 0 : standing ? 0.15 : 1;
  const windX = around.windX * push;
  const windZ = around.windZ * push;
  moveSideways(character, "x", (character.vx + windX) * dt, around.solids);
  moveSideways(character, "z", (character.vz + windZ) * dt, around.solids);
  moveVertically(character, character.vy * dt, around.solids);
  character.fallFrom = Math.max(character.fallFrom, character.y);
}

export interface CharacterResult {
  /** Metres fallen, on the frame of landing. */
  landedFrom: number;
}

export function stepCharacter(character: Character, input: InputFrame, around: Surroundings, dt: number): CharacterResult {
  character.yaw -= input.aimX + input.turnX * turnSpeed * dt;
  character.pitch = Math.max(-1.45, Math.min(1.45, character.pitch + input.aimY + input.turnY * turnSpeed * 0.7 * dt));

  let landedFrom = 0;
  const count = Math.max(1, Math.ceil(dt / maxStep));
  for (let index = 0; index < count; index += 1) {
    const wasGrounded = character.grounded;
    const fallFrom = character.fallFrom;
    subStep(character, input, input.jump && index === 0, around, dt / count);
    if (!wasGrounded && character.grounded) landedFrom = Math.max(landedFrom, fallFrom - character.y);
    if (character.grounded) character.fallFrom = character.y;
  }
  return { landedFrom };
}
