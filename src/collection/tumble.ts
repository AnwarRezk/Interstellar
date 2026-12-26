/**
 * The container turns end over end with a ring on one end. `angle` is 0 when the ring faces the ship,
 * and `rate` is how fast it turns, in radians a second.
 * A line from the ship pulls the ring towards it. That slows the turn while the ring swings away,
 * and would speed it up again while the ring comes back.
 */
export interface Tumble {
  angle: number;
  rate: number;
}

const startRate = 0.95;
/** Pull of the line, as turning acceleration when it is square to the container. */
const lineStrength = 0.075;
const nearlyStill = 0.24;
/** How far from facing the ship the ring may be when the line is thrown. */
export const catchWindow = 0.75;

export const makeTumble = (): Tumble => ({ angle: 2.6, rate: startRate });

const turnRound = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

export const facing = (tumble: Tumble) => Math.abs(tumble.angle) < catchWindow;
/** True while a pull slows the container down. */
export const swingingAway = (tumble: Tumble) => Math.sin(tumble.angle) * tumble.rate > 0;
export const isStill = (tumble: Tumble) => Math.abs(tumble.rate) < nearlyStill;
/** 0 at the start, 1 when it has stopped. */
export const stopped = (tumble: Tumble) =>
  Math.min(1, Math.max(0, (startRate - Math.abs(tumble.rate)) / (startRate - nearlyStill)));

export function stepTumble(tumble: Tumble, pulling: boolean, assist: boolean, dt: number) {
  const slack = assist && !swingingAway(tumble);
  if (pulling && !slack) tumble.rate -= lineStrength * Math.sin(tumble.angle) * dt;
  tumble.angle = turnRound(tumble.angle + tumble.rate * dt);
}

/** Eases a nearly still container round until its ring faces the ship. */
export function settleTumble(tumble: Tumble, dt: number) {
  tumble.rate += (-tumble.angle * 2.2 - tumble.rate * 2.8) * dt;
  tumble.angle += tumble.rate * dt;
}
