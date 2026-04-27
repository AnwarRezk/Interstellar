import type { GamePhase } from "../data/journey";

export interface HudState {
  title: string;
  body: string;
  phase: GamePhase;
  speed: number;
  distance: number;
  scanProgress: number;
  prompt: string;
  warning: string;
}

interface HUDProps {
  state: HudState;
}

export function HUD({ state }: HUDProps) {
  return (
    <div className="hud">
      <div className="reticle" />
      <section className="hud-panel">
        <p className="hud-kicker">Mission trajectory</p>
        <h1 className="hud-title">{state.title}</h1>
        <p className="hud-body">{state.body}</p>
        {state.scanProgress > 0 && state.scanProgress < 1 ? (
          <div className="scan-bar" aria-label="Scan progress">
            <div
              className="scan-fill"
              style={{ width: `${Math.round(state.scanProgress * 100)}%` }}
            />
          </div>
        ) : null}
      </section>

      <aside className="hud-grid">
        <div className="hud-card">
          <span className="hud-label">Speed</span>
          <span className="hud-value">{Math.round(state.speed)} u/s</span>
        </div>
        <div className="hud-card">
          <span className="hud-label">Distance</span>
          <span className="hud-value">{Math.max(0, Math.round(state.distance))}</span>
        </div>
        <div className="hud-card">
          <span className="hud-label">Phase</span>
          <span className="hud-value">{state.phase}</span>
        </div>
        <div className="hud-card">
          <span className="hud-label">Status</span>
          <span className="hud-value">{state.warning || "Nominal"}</span>
        </div>
      </aside>

      {state.prompt ? <div className="mission-prompt">{state.prompt}</div> : null}

      <div className="controls-strip">
        <span>W/S thrust</span>
        <span>A/D or arrows steer</span>
        <span>Shift boost</span>
        <span>E land / interact</span>
        <span>Space wormhole</span>
        <span>R take off</span>
      </div>
    </div>
  );
}
