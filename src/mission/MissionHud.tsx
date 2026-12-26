import type { RefObject } from "react";
import { Dialogue, HintView, KeyCap } from "../guide/Dialogue";
import type { InputManager } from "../input/InputManager";
import type { FailReason as CanyonFail } from "../canyon/canyon";
import type { FailReason as CollectionFail } from "../collection/collection";
import type { FailReason as DropFail } from "../jupiter/drop";
import type { FailReason as WaveFail } from "../lowwater/shallows";
import type { FailReason as RingsFail } from "../rings/rings";
import type { FailReason } from "./mission";
import type { MissionView } from "./MillerMission";
import { earthTime } from "./time";

const failText: Record<FailReason | CollectionFail | DropFail | RingsFail | CanyonFail | WaveFail, string> = {
  sea: "The sea took you.",
  fall: "You fell too far.",
  flooded: "The pump hall filled before the pumps ran.",
  sunk: "The station went under with you on it.",
  crash: "The ship didn't make it.",
  struck: "You hit the container.",
  low: "You dropped too low, and the air took the ship.",
  burned: "You flew too low, and the ship burned up.",
  cloud: "You flew into a storm cloud.",
  ice: "You hit the ice too fast.",
  edge: "The edge of the wormhole tore the ship apart.",
  cold: "The cold got you.",
  wave: "The wave took you."
};

/** What any mission can put on the screen. */
export interface HudView extends Pick<MissionView, "goal" | "outside" | "use" | "progress" | "hint" | "line" | "elapsed" | "announceTime" | "seaUrgency"> {
  phase: string;
  failReason: keyof typeof failText | null;
  /** How hot the ship is, from 0 to 1. */
  heat?: number;
  /** How far the frost has crept over the visor, from 0 to 1. */
  frost?: number;
  /** A part of the ship that has just stopped, or come back. */
  notice?: { text: string; working: boolean } | null;
}

interface MissionHudProps {
  view: HudView;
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
      {view.heat ? <div className="danger hot" style={{ opacity: view.heat }} /> : null}
      {view.frost ? <div className="frost" style={{ "--frost": view.frost } as React.CSSProperties} /> : null}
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
      {view.notice ? (
        <p className={view.notice.working ? "notice working" : "notice"} key={`${view.notice.text}${view.notice.working}`}>
          <b>{view.notice.text}</b> {view.notice.working ? "working again" : "lost"}
        </p>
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
