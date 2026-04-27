import { useEffect, useRef } from "react";

export interface KeyState {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  boost: boolean;
  scan: boolean;
  transition: boolean;
  takeoff: boolean;
  scanPressed: boolean;
  transitionPressed: boolean;
  takeoffPressed: boolean;
}

const initialKeys: KeyState = {
  forward: false,
  back: false,
  left: false,
  right: false,
  up: false,
  down: false,
  boost: false,
  scan: false,
  transition: false,
  takeoff: false,
  scanPressed: false,
  transitionPressed: false,
  takeoffPressed: false
};

export function useKeyboard() {
  const keys = useRef<KeyState>({ ...initialKeys });

  useEffect(() => {
    const setKey = (event: KeyboardEvent, value: boolean) => {
      switch (event.code) {
        case "KeyW":
          keys.current.forward = value;
          break;
        case "KeyS":
          keys.current.back = value;
          break;
        case "KeyA":
          keys.current.left = value;
          break;
        case "KeyD":
          keys.current.right = value;
          break;
        case "ArrowUp":
          keys.current.up = value;
          break;
        case "ArrowDown":
          keys.current.down = value;
          break;
        case "ArrowLeft":
          keys.current.left = value;
          break;
        case "ArrowRight":
          keys.current.right = value;
          break;
        case "ShiftLeft":
        case "ShiftRight":
          keys.current.boost = value;
          break;
        case "KeyE":
          if (value && !keys.current.scan) keys.current.scanPressed = true;
          keys.current.scan = value;
          break;
        case "Space":
          if (value && !keys.current.transition) keys.current.transitionPressed = true;
          keys.current.transition = value;
          break;
        case "KeyR":
          if (value && !keys.current.takeoff) keys.current.takeoffPressed = true;
          keys.current.takeoff = value;
          break;
        default:
          return;
      }
      event.preventDefault();
    };

    const onKeyDown = (event: KeyboardEvent) => setKey(event, true);
    const onKeyUp = (event: KeyboardEvent) => setKey(event, false);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  return keys;
}
