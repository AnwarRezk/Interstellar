export const actions = {
  forward: "Throttle / walk forward",
  back: "Brake / walk back",
  left: "Steer or step left",
  right: "Steer or step right",
  pitchUp: "Nose up / look up",
  pitchDown: "Nose down / look down",
  yawLeft: "Turn left",
  yawRight: "Turn right",
  boost: "Boost / hurry",
  jump: "Jump / cross wormhole",
  interact: "Use / land",
  goal: "Show the current goal",
  takeoff: "Take off / restart"
} as const;

export type Action = keyof typeof actions;
export type Bindings = Record<Action, string[]>;

export const actionList = Object.keys(actions) as Action[];

export const defaultBindings: Bindings = {
  forward: ["KeyW"],
  back: ["KeyS"],
  left: ["KeyA"],
  right: ["KeyD"],
  pitchUp: ["ArrowUp"],
  pitchDown: ["ArrowDown"],
  yawLeft: ["ArrowLeft"],
  yawRight: ["ArrowRight"],
  boost: ["ShiftLeft", "ShiftRight"],
  jump: ["Space"],
  interact: ["KeyE"],
  goal: ["Tab"],
  takeoff: ["KeyR"]
};

/** Keys the game keeps for itself, so they can never be bound to an action. */
export const reservedCodes = new Set(["Escape", "KeyP"]);

/** Gives `code` to `action` and takes it away from any other action that used it. */
export function rebind(bindings: Bindings, action: Action, code: string): Bindings {
  if (reservedCodes.has(code)) return bindings;
  const next = {} as Bindings;
  actionList.forEach((name) => {
    next[name] = name === action ? [code] : bindings[name].filter((existing) => existing !== code);
  });
  return next;
}

export function keyName(code: string | undefined) {
  if (!code) return "not set";
  if (code === "Space") return "Space";
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Arrow")) return `${code.slice(5)} arrow`;
  return code.replace(/(Left|Right)$/, "").replace(/([a-z])([A-Z])/g, "$1 $2");
}
