import type { RefObject } from "react";
import { Dialogue, HintView, KeyCap } from "../guide/Dialogue";
import type { InputManager } from "../input/InputManager";
import type { FailReason } from "./mission";
import type { MissionView } from "./MillerMission";
import { earthTime } from "./time";

const failText: Record<FailReason, string> = {
  sea: "The sea took you.",
  fall: "You fell too far.",
  flooded: "The pump hall filled before the pumps ran.",
  sunk: "The station went under with you on it.",
  crash: "The ship didn't make it."
};

interface MissionHudProps {
  view: MissionView;
  input: InputManager;
  useMarker: RefObject<HTMLDivElement | null>;
  wayMarker: RefObject<HTMLDivElement | null>;
}

/** Nothing here is permanent. An empty screen is the normal state. */
export function MissionHud({ view, input, useMarker, wayMarker }: MissionHudProps) {
  const failed = view.phase === "failed";
  return (
    <div className="mission-hud">
      {view.seaUrgency > 0 ? <div className="danger" style={{ opacity: view.seaUrgency * view.seaUrgency }} /> : null}
      <div className="way" ref={wayMarker} hidden>
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <path className="point" d="M20 4 30 18H10z" />
          <circle cx="20" cy="26" r="6" />
        </svg>
        <span />
      </div>
      <div className="cut" key={view.outside ? "outside" : "onFoot"} />
      {view.goal ? (
        <div className="goal-card" key={view.goal.title}>
          <b>{view.goal.title}</b>
          <span>{view.goal.detail}</span>
        </div>
      ) : null}
      {view.announceTime ? (
        <p className="time-passed">
          <b>{earthTime(view.elapsed)}</b> gone on Earth
        </p>
      ) : null}
      <div className="use" ref={useMarker} hidden={!view.use}>
        <span className="ring" style={{ "--done": view.progress } as React.CSSProperties}>
          <KeyCap caps={input.caps("interact")} />
        </span>
        {view.use}
      </div>
      <div className="lower">
        {view.hint ? <HintView hint={view.hint} input={input} /> : null}
        {view.line ? <Dialogue line={view.line} /> : null}
      </div>
      {failed && view.failReason ? (
        <div className="failed">
          <p>{failText[view.failReason]}</p>
        </div>
      ) : null}
    </div>
  );
}
