import type { Settings } from "../settings/settings";
import { keyName, type Action } from "./bindings";
import { deadzone, type InputFrame } from "./frame";

type Pressable = "interact" | "jump" | "takeoff" | "goal" | "pause";

const mouseRadiansPerPixel = 0.0022;
/** A single mouse event larger than this is a browser glitch on lock, not a hand movement. */
const maxMouseStep = 250;

/** Standard gamepad mapping: https://w3c.github.io/gamepad/#remapping */
const pad = { a: 0, b: 1, x: 2, y: 3, up: 12, lt: 6, rt: 7, start: 9 };

export class InputManager {
  settings: Settings;
  /** The player asked to pause or resume. */
  onTogglePause: (() => void) | null = null;
  /** The game lost the mouse or the window, so it should pause if it is running. */
  onInterrupted: (() => void) | null = null;
  usingPad = false;

  private held = new Set<string>();
  private pressed = new Set<Pressable>();
  private padHeld = new Set<Pressable>();
  private mouseX = 0;
  private mouseY = 0;
  private lockRefused = false;
  /** Where the free mouse is, from -1 to 1 across the picture. Only used when the browser won't hold the mouse. */
  private cursor = { x: 0, y: 0 };
  private element: HTMLElement | null = null;

  constructor(settings: Settings) {
    this.settings = settings;
  }

  attach(element: HTMLElement) {
    this.element = element;
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    window.addEventListener("mousemove", this.onMouseMove);
    element.addEventListener("click", this.lock);
    document.addEventListener("pointerlockchange", this.onLockChange);
    document.addEventListener("pointerlockerror", this.onLockRefused);
    document.documentElement.addEventListener("mouseleave", this.onMouseLeave);
    return () => {
      window.removeEventListener("keydown", this.onKeyDown);
      window.removeEventListener("keyup", this.onKeyUp);
      window.removeEventListener("blur", this.onBlur);
      window.removeEventListener("mousemove", this.onMouseMove);
      element.removeEventListener("click", this.lock);
      document.removeEventListener("pointerlockchange", this.onLockChange);
      document.removeEventListener("pointerlockerror", this.onLockRefused);
      document.documentElement.removeEventListener("mouseleave", this.onMouseLeave);
      if (document.pointerLockElement === element) document.exitPointerLock();
      this.element = null;
      this.clear();
    };
  }

  /** Captures the mouse. Browsers only allow this straight after a click. */
  lock = () => {
    if (!this.element || document.pointerLockElement === this.element) return;
    try {
      const request = this.element.requestPointerLock() as Promise<void> | undefined;
      request?.catch(this.onLockRefused);
    } catch {
      this.lockRefused = true;
    }
  };

  private onLockRefused = () => {
    this.lockRefused = true;
  };

  private onMouseLeave = () => {
    this.cursor = { x: 0, y: 0 };
  };

  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /** Forgets everything pressed so far. A button still down has to be let go before it counts again. */
  clear() {
    this.readPad();
    this.held.clear();
    this.pressed.clear();
    this.mouseX = 0;
    this.mouseY = 0;
  }

  private isBound(action: Action, code: string) {
    return this.settings.bindings[action].includes(code);
  }

  private onKeyDown = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLElement && event.target.closest("button, input, select")) return;
    if (event.code === "KeyP" || event.code === "Escape") {
      if (!event.repeat) this.onTogglePause?.();
      return;
    }
    this.usingPad = false;
    if (!event.repeat) {
      if (this.isBound("interact", event.code)) this.pressed.add("interact");
      if (this.isBound("jump", event.code)) this.pressed.add("jump");
      if (this.isBound("takeoff", event.code)) this.pressed.add("takeoff");
      if (this.isBound("goal", event.code)) this.pressed.add("goal");
    }
    this.held.add(event.code);
    if (Object.values(this.settings.bindings).some((codes) => codes.includes(event.code))) event.preventDefault();
  };

  private onKeyUp = (event: KeyboardEvent) => {
    this.held.delete(event.code);
  };

  private onBlur = () => {
    this.clear();
    this.onInterrupted?.();
  };

  private onMouseMove = (event: MouseEvent) => {
    const locked = document.pointerLockElement === this.element;
    if (!locked && !this.lockRefused) return;
    if (Math.abs(event.movementX) > maxMouseStep || Math.abs(event.movementY) > maxMouseStep) return;
    if (!locked && this.element) {
      const box = this.element.getBoundingClientRect();
      this.cursor = { x: ((event.clientX - box.left) / box.width) * 2 - 1, y: ((event.clientY - box.top) / box.height) * 2 - 1 };
    }
    this.mouseX += event.movementX;
    this.mouseY += event.movementY;
  };

  private wasLocked = false;
  private onLockChange = () => {
    const locked = document.pointerLockElement === this.element;
    // Escape releases the mouse before any key event reaches the page, so treat release as pause.
    if (this.wasLocked && !locked) this.onInterrupted?.();
    if (locked) {
      this.lockRefused = false;
      this.cursor = { x: 0, y: 0 };
    }
    this.wasLocked = locked;
  };

  private down(action: Action) {
    return this.settings.bindings[action].some((code) => this.held.has(code));
  }

  private axis(positive: Action, negative: Action) {
    return Number(this.down(positive)) - Number(this.down(negative));
  }

  private readPad() {
    const device = navigator.getGamepads?.().find((candidate) => candidate?.connected && candidate.mapping === "standard");
    if (!device) return null;
    const press = (name: Pressable, index: number) => {
      const isDown = device.buttons[index]?.pressed ?? false;
      if (isDown && !this.padHeld.has(name)) this.pressed.add(name);
      if (isDown) this.padHeld.add(name);
      else this.padHeld.delete(name);
      return isDown;
    };
    press("jump", pad.a);
    press("takeoff", pad.y);
    press("goal", pad.up);
    press("pause", pad.start);
    const interactHeld = press("interact", pad.x);
    const state = {
      leftX: deadzone(device.axes[0] ?? 0),
      leftY: -deadzone(device.axes[1] ?? 0),
      rightX: deadzone(device.axes[2] ?? 0),
      rightY: -deadzone(device.axes[3] ?? 0),
      throttle: (device.buttons[pad.rt]?.value ?? 0) - (device.buttons[pad.lt]?.value ?? 0),
      boost: device.buttons[pad.b]?.pressed ?? false,
      interactHeld
    };
    if (Math.abs(state.leftX) + Math.abs(state.leftY) + Math.abs(state.throttle) > 0.1 || this.padHeld.size) {
      this.usingPad = true;
    }
    return state;
  }

  /** Reads and clears everything that happened since the last call. */
  poll(mode: "flight" | "foot"): InputFrame {
    this.mode = mode;
    const device = this.readPad();
    if (this.pressed.delete("pause")) this.onTogglePause?.();
    const invert = this.settings.invertY ? -1 : 1;
    const scale = mouseRadiansPerPixel * this.settings.sensitivity;
    const clampUnit = (value: number) => Math.max(-1, Math.min(1, value));

    const padTurnX = device ? (mode === "flight" ? device.leftX : device.rightX) : 0;
    const padTurnY = device ? (mode === "flight" ? device.leftY : device.rightY) : 0;
    const padMoveX = device ? (mode === "flight" ? device.rightX : device.leftX) : 0;
    const padMoveY = device ? (mode === "flight" ? device.throttle : device.leftY) : 0;

    // A free mouse stops at the edge of the picture, so resting it there keeps turning.
    const edge = (place: number) => Math.sign(place) * Math.max(0, (Math.abs(place) - 0.7) / 0.3);
    const free = this.lockRefused && !this.usingPad;
    const edgeX = free ? edge(this.cursor.x) : 0;
    const edgeY = free ? -edge(this.cursor.y) * 0.6 * invert : 0;
    // With flight assist the ship banks by itself, so left and right steer. Without it they roll.
    const sideways = clampUnit(this.axis("right", "left") + padMoveX);
    const sidewaysTurns = mode === "flight" && this.settings.flightAssist;

    const frame: InputFrame = {
      aimX: this.mouseX * scale,
      aimY: -this.mouseY * scale * invert,
      turnX: clampUnit(this.axis("yawRight", "yawLeft") + padTurnX + edgeX + (sidewaysTurns ? sideways : 0)),
      turnY: clampUnit(this.axis("pitchUp", "pitchDown") + padTurnY * invert + edgeY),
      moveX: sidewaysTurns ? 0 : sideways,
      moveY: clampUnit(this.axis("forward", "back") + padMoveY),
      boost: this.down("boost") || Boolean(device?.boost),
      interactHeld: this.down("interact") || Boolean(device?.interactHeld),
      interact: this.pressed.has("interact"),
      jump: this.pressed.has("jump"),
      takeoff: this.pressed.has("takeoff"),
      goal: this.pressed.has("goal")
    };
    this.mouseX = 0;
    this.mouseY = 0;
    this.pressed.clear();
    return frame;
  }

  private mode: "flight" | "foot" = "flight";

  /** The keys, buttons or mouse to draw for a control, for the device in use. */
  caps(control: Action | "look" | "move"): string[] {
    const flying = this.mode === "flight";
    if (this.usingPad) {
      const padNames: Partial<Record<Action | "look" | "move", string>> = {
        interact: "X",
        jump: "A",
        takeoff: "Y",
        boost: "B",
        goal: "D-pad up",
        look: flying ? "Left stick" : "Right stick",
        move: "Left stick",
        forward: flying ? "RT" : "Left stick",
        back: flying ? "LT" : "Left stick"
      };
      const name = padNames[control];
      if (name) return [name];
    }
    if (control === "look") return ["Mouse"];
    const keys: Action[] = control === "move" ? ["forward", "left", "back", "right"] : [control];
    return keys.map((action) => keyName(this.settings.bindings[action][0]));
  }

  rumble(strength: number, milliseconds: number) {
    if (!this.usingPad || !this.settings.vibration) return;
    const device = navigator.getGamepads?.().find((candidate) => candidate?.connected);
    void device?.vibrationActuator
      ?.playEffect("dual-rumble", { duration: milliseconds, strongMagnitude: strength, weakMagnitude: strength * 0.6 })
      .catch(() => undefined);
  }
}
