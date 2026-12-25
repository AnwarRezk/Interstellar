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
}

/** Nothing here is permanent. An empty screen is the normal state. */
export function MissionHud({ view, input, useMarker }: MissionHudProps) {
  const failed = view.phase === "failed";
  return (
    <div className="mission-hud">
      {view.seaUrgency > 0 ? <div className="danger" style={{ opacity: view.seaUrgency * view.seaUrgency }} /> : null}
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
