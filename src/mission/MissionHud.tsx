import type { FailReason } from "./mission";
import type { MissionView } from "./MillerMission";
import { earthTime, watchTime } from "./time";

const failText: Record<FailReason, string> = {
  sea: "The sea took you.",
  fall: "You fell too far.",
  flooded: "The pump hall filled before the pumps ran.",
  sunk: "The station went under with you on it.",
  crash: "The ship didn't make it."
};

export function MissionHud({ view, subtitles }: { view: MissionView; subtitles: boolean }) {
  const flying = view.phase === "approach";
  const failed = view.phase === "failed";
  return (
    <div className="mission-hud">
      {view.objective ? <p className="objective">{view.objective}</p> : null}
      <dl className="clocks">
        <div>
          <dt>Your watch</dt>
          <dd>{watchTime(view.elapsed)}</dd>
        </div>
        <div className="earth">
          <dt>Gone on Earth</dt>
          <dd>{earthTime(view.elapsed)}</dd>
        </div>
      </dl>
      {flying ? (
        <p className="flight-line">
          <span>{Math.round(view.speed)} m/s</span>
          <span>{Math.round(view.distance)} m to the light</span>
        </p>
      ) : null}
      {view.phase !== "approach" && !failed ? <div className="dot" /> : null}
      {view.seaUrgency > 0 ? <div className="danger" style={{ opacity: view.seaUrgency * view.seaUrgency }} /> : null}
      <div className="lower">
        {view.progress !== null ? (
          <div className="hold" role="progressbar" aria-valuenow={Math.round(view.progress * 100)}>
            <div style={{ width: `${view.progress * 100}%` }} />
          </div>
        ) : null}
        {view.prompt ? <p className="use">{view.prompt}</p> : null}
        {subtitles && view.subtitle ? (
          <p className="subtitle">
            <b>{view.speaker}</b> {view.subtitle}
          </p>
        ) : null}
      </div>
      {failed && view.failReason ? (
        <div className="failed">
          <p>{failText[view.failReason]}</p>
        </div>
      ) : null}
    </div>
  );
}
