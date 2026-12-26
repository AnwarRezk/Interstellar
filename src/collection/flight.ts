import { steer } from "../flight/steering";
import type { StormShip } from "../flight/storm";
import type { InputFrame } from "../input/frame";

/** A ship in orbit. It keeps its speed until something changes it. */
export interface SpaceShip extends StormShip {
  vx: number;
  vy: number;
  vz: number;
}

export interface SpaceOptions {
  /** Points the way the ship moves along its nose. Without it, only thrust changes the course. */
  assist: boolean;
  /** The assist never goes faster than this. */
  limit: number;
}

export const spaceCruise = 70;
const spaceBoost = 130;
const push = 30;

export function stepSpaceShip(ship: SpaceShip, input: InputFrame, { assist, limit }: SpaceOptions, dt: number) {
  const turn = steer(ship.steering, input, 1.1, dt);
  const bank = assist ? 0 : ship.roll;
  ship.yaw += turn.yaw * Math.cos(bank) + turn.pitch * Math.sin(bank);
  ship.pitch = Math.max(-1.35, Math.min(1.35, ship.pitch + turn.pitch * Math.cos(bank) - turn.yaw * Math.sin(bank)));
  ship.roll += turn.roll;

  const level = Math.cos(ship.pitch);
  const nose = [-Math.sin(ship.yaw) * level, Math.sin(ship.pitch), -Math.cos(ship.yaw) * level];
  const thrust = input.moveY * push * (input.boost && input.moveY > 0 ? 2 : 1);
  if (assist) {
    ship.roll += (Math.max(-0.4, Math.min(0.4, ship.steering.yawRate * 0.4)) - ship.roll) * (1 - Math.exp(-dt * 2.6));
    const fastest = input.boost ? spaceBoost : Math.max(spaceCruise, Math.min(ship.speed, spaceBoost));
    ship.speed = Math.max(0, Math.min(fastest, ship.speed + thrust * dt));
    if (ship.speed > limit) ship.speed += (limit - ship.speed) * (1 - Math.exp(-dt * 2.4));
    const follow = 1 - Math.exp(-dt * 3);
    ship.vx += (nose[0] * ship.speed - ship.vx) * follow;
    ship.vy += (nose[1] * ship.speed - ship.vy) * follow;
    ship.vz += (nose[2] * ship.speed - ship.vz) * follow;
  } else {
    ship.vx += nose[0] * thrust * dt;
    ship.vy += nose[1] * thrust * dt;
    ship.vz += nose[2] * thrust * dt;
    ship.speed = Math.hypot(ship.vx, ship.vy, ship.vz);
    if (ship.speed > spaceBoost) {
      const cut = spaceBoost / ship.speed;
      ship.vx *= cut;
      ship.vy *= cut;
      ship.vz *= cut;
      ship.speed = spaceBoost;
    }
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  ship.z += ship.vz * dt;
}
