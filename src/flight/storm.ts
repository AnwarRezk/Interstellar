import type { InputFrame } from "../input/frame";
import { makeSteering, steer, type Steering } from "./steering";

/** Flight inside Miller's atmosphere: heading, climb angle and bank, with the assist doing the fine work. */
export interface StormShip {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  steering: Steering;
}

export interface StormOptions {
  assist: boolean;
  /** Distance to the landing pad in metres. */
  padDistance: number;
  seaLevel: number;
  time: number;
}

export const landingRange = 75;
export const landingSpeed = 42;
/** The assisted ship lands itself inside this distance. */
export const autoLandRange = 42;
const cruise = 48;
const slowest = 8;
const fastest = 72;
const boosted = 110;

export function makeStormShip(x: number, y: number, z: number, yaw: number): StormShip {
  return { x, y, z, yaw, pitch: -0.08, roll: 0, speed: cruise, steering: makeSteering() };
}

export function stepStormShip(ship: StormShip, input: InputFrame, options: StormOptions, dt: number) {
  const turn = steer(ship.steering, input, 1.15, dt);
  // The assist keeps turns level. Without it, a banked ship turns along its own axes, so rolling matters.
  const bankAngle = options.assist ? 0 : ship.roll;
  const cos = Math.cos(bankAngle);
  const sin = Math.sin(bankAngle);
  ship.yaw += turn.yaw * cos + turn.pitch * sin;
  ship.pitch = Math.max(-1.2, Math.min(1.2, ship.pitch + turn.pitch * cos - turn.yaw * sin));
  ship.roll += turn.roll;

  let target = input.moveY > 0.05 ? (input.boost ? boosted : fastest) : input.moveY < -0.05 ? slowest : cruise;
  if (options.assist) {
    const bank = Math.max(-0.5, Math.min(0.5, ship.steering.yawRate * 0.45));
    if (Math.abs(input.moveX) < 0.05) ship.roll += (bank - ship.roll) * (1 - Math.exp(-dt * 2.6));
    if (options.padDistance < 260) {
      const near = Math.max(0, (options.padDistance - 60) / 200);
      target = Math.min(target, 22 + near * 50);
    }
    const clearance = ship.y - options.seaLevel;
    if (clearance < 26 && ship.pitch < 0) {
      ship.pitch += (0.06 * (1 - clearance / 26) - ship.pitch) * (1 - Math.exp(-dt * 5 * (1 - clearance / 26)));
    }
  }
  ship.speed += (target - ship.speed) * (1 - Math.exp(-dt * 1.3));

  const level = Math.cos(ship.pitch);
  const wind = options.assist ? 0.35 : 1;
  ship.x += (-Math.sin(ship.yaw) * level * ship.speed + Math.sin(options.time * 0.7) * 5 * wind) * dt;
  ship.y += (Math.sin(ship.pitch) * ship.speed + Math.sin(options.time * 1.3) * 3 * wind) * dt;
  ship.z += (-Math.cos(ship.yaw) * level * ship.speed + Math.cos(options.time * 0.9) * 5 * wind) * dt;
  if (options.assist) ship.y = Math.max(ship.y, options.seaLevel + 5);
}
