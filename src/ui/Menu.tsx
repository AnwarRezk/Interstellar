import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { playUi } from "../audio/UiSounds";
import { keyCommand, MenuPad, type MenuCommand } from "./menuInput";

export interface MenuRow {
  id: string;
  label: string;
  /** One sentence, shown while the row is chosen. */
  detail: string;
  value?: string;
  /** 0 to 1, drawn as a bar that can be dragged. */
  level?: number;
  onSelect?: () => void;
  /** Left and right, for rows that hold a value. */
  onAdjust?: (direction: 1 | -1) => void;
  onLevel?: (level: number) => void;
}

interface MenuProps {
  title: string;
  children?: ReactNode;
  rows: MenuRow[];
  volume: number;
  onBack?: () => void;
  /** The Start button or P. */
  onStart?: () => void;
  /** The row to start on. */
  first?: string;
  compact?: boolean;
  large?: boolean;
  /** Off while something else, such as a key being chosen, needs the keyboard. */
  active?: boolean;
}

/** Every menu in the game: one lit row, moved the same way by mouse, keyboard and gamepad. */
export function Menu({ title, children, rows, volume, onBack, onStart, first, compact, large, active = true }: MenuProps) {
  const [chosenId, setChosenId] = useState(first ?? rows[0].id);
  const index = Math.max(0, rows.findIndex((row) => row.id === chosenId));
  const chosen = rows[index];
  const elements = useRef(new Map<string, HTMLButtonElement>());

  const choose = (id: string) => {
    if (id === chosen.id) return;
    playUi("move", volume);
    setChosenId(id);
  };
  const select = (row: MenuRow) => {
    if (row.onSelect) {
      playUi("select", volume);
      row.onSelect();
    } else if (row.onAdjust && row.level === undefined) {
      playUi("adjust", volume);
      row.onAdjust(1);
    }
  };
  const run = (command: MenuCommand) => {
    if (command === "up" || command === "down") {
      const step = command === "up" ? -1 : 1;
      choose(rows[(index + step + rows.length) % rows.length].id);
    } else if (command === "left" || command === "right") {
      if (!chosen.onAdjust) return;
      playUi("adjust", volume);
      chosen.onAdjust(command === "left" ? -1 : 1);
    } else if (command === "select") {
      select(chosen);
    } else {
      const leave = command === "start" ? onStart : onBack;
      if (!leave) return;
      playUi("back", volume);
      leave();
    }
  };
  const latest = useRef(run);
  latest.current = run;

  useEffect(() => {
    elements.current.get(chosen.id)?.focus({ focusVisible: false } as FocusOptions);
  }, [chosen.id, active]);

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.repeat && (event.code === "Enter" || event.code === "Space")) event.preventDefault();
      const command = keyCommand(event.code);
      if (!command) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat && (command === "back" || command === "start")) return;
      latest.current(command);
    };
    const pad = new MenuPad();
    let frame = 0;
    const poll = (now: number) => {
      pad.read(navigator.getGamepads?.() ?? [], now).forEach((command) => latest.current(command));
      frame = requestAnimationFrame(poll);
    };
    frame = requestAnimationFrame(poll);
    window.addEventListener("keydown", onKey, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [active]);

  const drag = (row: MenuRow, event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    row.onLevel?.(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)));
  };

  return (
    <nav className={`menu${compact ? " compact" : ""}${large ? " large" : ""}`} aria-label={title}>
      <h1>{title}</h1>
      {children}
      <ul>
        {rows.map((row, order) => (
          <li key={row.id} style={{ animationDelay: `${Math.min(order, 8) * 35}ms` }}>
            <button
              type="button"
              ref={(element) => {
                if (element) elements.current.set(row.id, element);
                else elements.current.delete(row.id);
              }}
              className={row.id === chosen.id ? "chosen" : ""}
              aria-label={row.value ? `${row.label}: ${row.value}` : row.label}
              aria-describedby="menu-detail"
              // Movement, not entry, so a mouse left lying on the screen doesn't steal the choice.
              onPointerMove={(event) => {
                if (event.movementX || event.movementY) choose(row.id);
              }}
              onFocus={() => choose(row.id)}
              onClick={() => select(row)}
            >
              <span className="label">{row.label}</span>
              {row.level !== undefined ? (
                <span
                  className="level"
                  onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    drag(row, event);
                  }}
                  onPointerMove={(event) => {
                    if (event.buttons & 1) drag(row, event);
                  }}
                >
                  <span style={{ width: `${row.level * 100}%` }} />
                </span>
              ) : null}
              {row.value ? <span className={row.onAdjust && row.level === undefined ? "value choice" : "value"}>{row.value}</span> : null}
            </button>
          </li>
        ))}
      </ul>
      <p className="detail" id="menu-detail" key={chosen.id}>
        {chosen.detail}
      </p>
    </nav>
  );
}
