import type { InputFrame } from "../input/frame";

/**
 * Turns mouse movement and held turning into smooth, limited turn rates.
 * Mouse movement is stored and spent, so a still mouse always means a straight ship.
 */
export interface Steering {
  pendingYaw: number;
  pendingPitch: number;
  yawRate: number;
  pitchRate: number;
  rollRate: number;
}

export const makeSteering = (): Steering => ({ pendingYaw: 0, pendingPitch: 0, yawRate: 0, pitchRate: 0, rollRate: 0 });

/** How far ahead of the ship the mouse may get, in radians. */
const maxPending = 0.7;
const response = 6;

const limit = (value: number, size: number) => Math.max(-size, Math.min(size, value));

/** Returns this frame's rotation in radians: yaw positive left, pitch positive up, roll positive left. */
export function steer(steering: Steering, input: InputFrame, maxRate: number, dt: number) {
  steering.pendingYaw = limit(steering.pendingYaw - input.aimX, maxPending);
  steering.pendingPitch = limit(steering.pendingPitch + input.aimY, maxPending);

  const wantYaw = limit(steering.pendingYaw * response - input.turnX * maxRate, maxRate);
  const wantPitch = limit(steering.pendingPitch * response + input.turnY * maxRate, maxRate);
  const blend = 1 - Math.exp(-dt * 9);
  steering.yawRate += (wantYaw - steering.yawRate) * blend;
  steering.pitchRate += (wantPitch - steering.pitchRate) * blend;
  steering.rollRate += (-input.moveX * 1.9 - steering.rollRate) * blend;

  const yaw = steering.yawRate * dt;
  const pitch = steering.pitchRate * dt;
  const spend = (pending: number, turned: number) =>
    Math.sign(turned) === Math.sign(pending) ? Math.sign(pending) * Math.max(0, Math.abs(pending) - Math.abs(turned)) : pending;
  steering.pendingYaw = spend(steering.pendingYaw, yaw);
  steering.pendingPitch = spend(steering.pendingPitch, pitch);
  return { yaw, pitch, roll: steering.rollRate * dt };
}
