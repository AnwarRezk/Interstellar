/** One frame of player intent, whatever device it came from. */
export interface InputFrame {
  /** Mouse movement since the last frame, in radians after sensitivity. */
  aimX: number;
  aimY: number;
  /** Held turning from arrow keys or a stick, -1 to 1. Positive x is right, positive y is up. */
  turnX: number;
  turnY: number;
  /** Forward is positive y, right is positive x, -1 to 1. */
  moveX: number;
  moveY: number;
  boost: boolean;
  interactHeld: boolean;
  /** True only on the frame the button went down. */
  interact: boolean;
  jump: boolean;
  takeoff: boolean;
  /** Asks what to do now. */
  goal: boolean;
}

export const idleInput: InputFrame = {
  aimX: 0,
  aimY: 0,
  turnX: 0,
  turnY: 0,
  moveX: 0,
  moveY: 0,
  boost: false,
  interactHeld: false,
  interact: false,
  jump: false,
  takeoff: false,
  goal: false
};

export function deadzone(value: number, zone = 0.16) {
  const size = Math.abs(value);
  if (size < zone) return 0;
  return (Math.sign(value) * (Math.min(size, 1) - zone)) / (1 - zone);
}
