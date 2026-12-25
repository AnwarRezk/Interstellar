import { Canvas } from "@react-three/fiber";
import { useCallback, useEffect, useRef, useState } from "react";
import { StormAudio } from "./audio/StormAudio";
import { HUD, type HudState } from "./components/HUD";
import { InterstellarGame } from "./components/InterstellarGame";
import { InputManager } from "./input/InputManager";
import { MillerMission, type MissionView } from "./mission/MillerMission";
import type { MissionSnapshot } from "./mission/mission";
import { MissionHud } from "./mission/MissionHud";
import { loadSave, writeSave } from "./mission/save";
import { earthTime, watchTime } from "./mission/time";
import { loadSettings, pixelRatio, saveSettings, type Settings } from "./settings/settings";
import { SettingsPanel } from "./ui/SettingsPanel";
import titleArt from "./ui/title.jpg";

type Screen = "title" | "journey" | "mission" | "ending";
type Menu = "none" | "pause" | "settings";

const initialHud: HudState = {
  title: "Earth Launch",
  body: "Ignition sequence complete. Follow the trajectory through the solar system toward Saturn.",
  phase: "launch",
  speed: 0,
  distance: 0,
  scanProgress: 0,
  prompt: "",
  warning: ""
};

const newRun: MissionSnapshot = { checkpoint: "approach", elapsed: 0 };

export default function App() {
  const [screen, setScreen] = useState<Screen>("title");
  const [menu, setMenu] = useState<Menu>("none");
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [save, setSave] = useState(loadSave);
  const [run, setRun] = useState({ id: 0, start: newRun });
  const [hud, setHud] = useState<HudState>(initialHud);
  const [view, setView] = useState<MissionView | null>(null);
  const [result, setResult] = useState({ elapsed: 0, lettersSent: false });
  const [input] = useState(() => new InputManager(settings));
  const [audio] = useState(() => new StormAudio());
  const stage = useRef<HTMLDivElement>(null);

  const playing = screen === "journey" || screen === "mission";
  const paused = menu !== "none";

  useEffect(() => {
    input.settings = settings;
    saveSettings(settings);
  }, [input, settings]);

  useEffect(() => writeSave(save), [save]);

  useEffect(() => {
    if (!playing || !stage.current) return;
    return input.attach(stage.current);
  }, [input, playing]);

  const resume = useCallback(() => {
    input.clear();
    input.lock();
    setMenu("none");
  }, [input]);

  useEffect(() => {
    input.onInterrupted = () => setMenu((current) => (current === "none" ? "pause" : current));
    input.onTogglePause = () => {
      if (menu === "none") {
        setMenu("pause");
        input.unlock();
      } else if (menu === "pause") {
        resume();
      }
    };
  }, [input, menu, resume]);

  useEffect(() => audio.setPaused(paused || screen !== "mission"), [audio, paused, screen]);

  // The pad is normally read while the game runs, so watch for Start here while it is paused.
  useEffect(() => {
    if (menu !== "pause") return;
    let wasDown = true;
    const timer = window.setInterval(() => {
      const down = navigator.getGamepads?.().some((pad) => pad?.buttons[9]?.pressed) ?? false;
      if (down && !wasDown) resume();
      wasDown = down;
    }, 50);
    return () => window.clearInterval(timer);
  }, [menu, resume]);

  // The stage only exists once a game screen is showing, so take the mouse right after it mounts.
  useEffect(() => {
    if (playing) input.lock();
  }, [input, playing]);

  const playMission = (start: MissionSnapshot) => {
    audio.start();
    setSave((current) => ({ ...current, current: start }));
    setView(null);
    setRun((current) => ({ id: current.id + 1, start }));
    setMenu("none");
    setScreen("mission");
  };

  const quit = () => {
    input.unlock();
    setMenu("none");
    setScreen("title");
  };

  const onCheckpoint = useCallback((current: MissionSnapshot) => setSave((old) => ({ ...old, current })), []);
  const onComplete = useCallback(
    (outcome: { elapsed: number; lettersSent: boolean }) => {
      setResult(outcome);
      setSave({ current: null, finished: true });
      input.unlock();
      setScreen("ending");
      setMenu("none");
    },
    [input]
  );

  const settingsPanel = <SettingsPanel settings={settings} onChange={setSettings} onBack={() => setMenu(playing ? "pause" : "none")} />;
  const key = (action: Parameters<InputManager["label"]>[0]) => input.label(action);

  return (
    <main className="app-shell">
      {playing ? (
        <div className="stage" ref={stage}>
          <Canvas
            shadows={screen === "journey"}
            frameloop={paused ? "never" : "always"}
            dpr={Math.min(pixelRatio[settings.quality], window.devicePixelRatio * (settings.quality === "low" ? 0.75 : 1))}
            camera={{ position: [0, 18, 48], fov: 68, near: 0.1, far: 24000 }}
            gl={{ antialias: settings.quality !== "low", powerPreference: "high-performance" }}
            key={`${screen}-${run.id}`}
          >
            {screen === "journey" ? (
              <InterstellarGame input={input} onHudUpdate={setHud} />
            ) : (
              <MillerMission
                input={input}
                audio={audio}
                start={run.start}
                onView={setView}
                onCheckpoint={onCheckpoint}
                onComplete={onComplete}
              />
            )}
          </Canvas>
        </div>
      ) : null}

      {screen === "journey" ? (
        <HUD
          state={hud}
          hints={[
            "Mouse or arrows steer",
            `${key("forward")}/${key("back")} throttle`,
            `${key("left")}/${key("right")} roll`,
            `${key("boost")} boost`,
            `${key("interact")} land`,
            "Esc pause"
          ]}
        />
      ) : null}
      {screen === "mission" && view ? <MissionHud view={view} subtitles={settings.subtitles} /> : null}

      {screen === "title" ? (
        <div className="title-screen" style={{ backgroundImage: `url(${titleArt})` }}>
          {menu === "settings" ? (
            settingsPanel
          ) : (
            <div className="title-menu">
              <h1>Interstellar Journey</h1>
              <p>Relay Four has gone quiet. Every minute on Miller's planet costs two months on Earth.</p>
              {save.current && save.current.checkpoint !== "approach" ? (
                <button type="button" onClick={() => playMission(save.current!)}>
                  Continue mission
                </button>
              ) : null}
              <button type="button" onClick={() => playMission(newRun)}>
                {save.finished || (save.current && save.current.checkpoint !== "approach") ? "Restart mission" : "Start mission"}
              </button>
              <button type="button" onClick={() => setScreen("journey")}>
                Free flight
              </button>
              <button type="button" onClick={() => setMenu("settings")}>
                Settings
              </button>
              <p className="keys">
                Mouse to look and steer. {keyLine(settings)} A gamepad works too. The mission is an early version in plain shapes.
              </p>
            </div>
          )}
        </div>
      ) : null}

      {screen === "ending" ? (
        <div className="ending">
          <h1>Relay Four is talking again</h1>
          <dl>
            <div>
              <dt>On your watch</dt>
              <dd>{watchTime(result.elapsed)}</dd>
            </div>
            <div>
              <dt>On Earth</dt>
              <dd>{earthTime(result.elapsed)}</dd>
            </div>
            <div>
              <dt>Old letters</dt>
              <dd>{result.lettersSent ? "412 sent" : "Lost with the station"}</dd>
            </div>
          </dl>
          <button type="button" onClick={() => playMission(newRun)}>
            Play again
          </button>
          <button type="button" onClick={quit}>
            Main menu
          </button>
        </div>
      ) : null}

      {playing && paused ? (
        <div className="pause">
          {menu === "settings" ? (
            settingsPanel
          ) : (
            <div className="title-menu">
              <h1>Paused</h1>
              <button type="button" onClick={resume}>
                Resume
              </button>
              {screen === "mission" ? (
                <button type="button" onClick={() => playMission(save.current ?? newRun)}>
                  Restart from checkpoint
                </button>
              ) : null}
              <button type="button" onClick={() => setMenu("settings")}>
                Settings
              </button>
              <button type="button" onClick={quit}>
                Main menu
              </button>
            </div>
          )}
        </div>
      ) : null}
    </main>
  );
}

function keyLine(settings: Settings) {
  const first = (action: keyof Settings["bindings"]) => settings.bindings[action][0]?.replace(/^Key/, "") ?? "?";
  return `${first("forward")}, ${first("left")}, ${first("back")}, ${first("right")} to move, ${first("interact")} to use, Esc to pause.`;
}
