import { Canvas } from "@react-three/fiber";
import { useCallback, useEffect, useRef, useState } from "react";
import { StormAudio } from "./audio/StormAudio";
import { InterstellarGame, type JourneyView } from "./components/InterstellarGame";
import { Dialogue, HintView } from "./guide/Dialogue";
import { InputManager } from "./input/InputManager";
import { MillerMission, type MissionView } from "./mission/MillerMission";
import type { Checkpoint, MissionSnapshot } from "./mission/mission";
import { MissionHud } from "./mission/MissionHud";
import { loadSave, writeSave } from "./mission/save";
import { earthTime, watchTime } from "./mission/time";
import { loadSettings, pixelRatio, saveSettings, type Settings } from "./settings/settings";
import { Menu, type MenuRow } from "./ui/Menu";
import { SettingsPanel } from "./ui/SettingsPanel";
import { Sharpness, speedMeter } from "./ui/speed";
import titleArt from "./ui/title.jpg";

type Screen = "title" | "journey" | "mission" | "ending";
type Panel = "none" | "briefing" | "pause" | "settings" | "startOver";

const newRun: MissionSnapshot = { checkpoint: "approach", elapsed: 0 };

const checkpointNames: Record<Checkpoint, string> = {
  approach: "On the way in",
  secured: "Landed on the pad",
  pumped: "Pumps running",
  aligned: "Dish turned, station sinking"
};

export default function App() {
  const [screen, setScreen] = useState<Screen>("title");
  const [menu, setMenu] = useState<Panel>("none");
  const [cameFrom, setCameFrom] = useState<string>();
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [save, setSave] = useState(loadSave);
  const [run, setRun] = useState({ id: 0, start: newRun });
  const [journey, setJourney] = useState<JourneyView>({ line: null, hint: null });
  const [view, setView] = useState<MissionView | null>(null);
  const [result, setResult] = useState({ elapsed: 0, lettersSent: false });
  const [input] = useState(() => new InputManager(settings));
  const [audio] = useState(() => new StormAudio());
  const stage = useRef<HTMLDivElement>(null);
  const useMarker = useRef<HTMLDivElement>(null);
  const wayMarker = useRef<HTMLDivElement>(null);
  const sharpness = useRef(new Sharpness());
  const [, setSharpnessScale] = useState(1);
  const onFrame = useCallback((seconds: number) => {
    speedMeter.add(seconds);
    if (sharpness.current.step(seconds)) setSharpnessScale(sharpness.current.scale);
  }, []);

  const playing = screen === "journey" || screen === "mission";
  const paused = menu !== "none";
  // Resizing the picture while the game is paused would leave it black, so quality waits for the game to run.
  const quality = useRef(settings.quality);
  if (!paused && quality.current !== settings.quality) {
    quality.current = settings.quality;
    speedMeter.clear();
    sharpness.current = new Sharpness();
  }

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
    input.onInterrupted = () => {
      if (menu !== "none") return;
      setCameFrom(undefined);
      setMenu("pause");
    };
    input.onTogglePause = () => {
      if (menu === "none") {
        setCameFrom(undefined);
        setMenu("pause");
        input.unlock();
      } else if (menu === "pause") {
        resume();
      }
    };
  }, [input, menu, resume]);

  useEffect(() => audio.setPaused(paused || screen !== "mission"), [audio, paused, screen]);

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
    setCameFrom(undefined);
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

  const openPanel = (panel: Panel) => {
    setCameFrom(panel);
    setMenu(panel);
  };
  const closePanel = () => setMenu(playing ? "pause" : "none");
  const settingsRow: MenuRow = {
    id: "settings",
    label: "Settings",
    detail: "Guidance, keys, picture and sound.",
    onSelect: () => openPanel("settings")
  };
  const settingsPanel = <SettingsPanel settings={settings} onChange={setSettings} onBack={closePanel} />;
  const progress = save.current && save.current.checkpoint !== "approach" ? save.current : null;

  const titleRows: MenuRow[] = [
    ...(progress
      ? [
          {
            id: "continue",
            label: "Continue",
            detail: `Relay Four. ${checkpointNames[progress.checkpoint]}, ${earthTime(progress.elapsed)} gone on Earth.`,
            onSelect: () => playMission(progress)
          }
        ]
      : []),
    {
      id: "startOver",
      label: progress ? "Start over" : "Relay Four",
      detail: progress
        ? "Fly the mission again from the beginning."
        : "A relay station has gone quiet on Miller's planet. Get it talking before it sinks.",
      onSelect: () => openPanel(progress ? "startOver" : "briefing")
    },
    {
      id: "journey",
      label: "Free flight",
      detail: "From Earth to Gargantua, at your own pace.",
      onSelect: () => {
        setJourney({ line: null, hint: null });
        setRun((current) => ({ ...current, id: current.id + 1 }));
        setScreen("journey");
      }
    },
    settingsRow
  ];
  const pauseRows: MenuRow[] = [
    { id: "resume", label: "Resume", detail: "Pick up where you stopped.", onSelect: resume },
    ...(screen === "mission"
      ? [
          {
            id: "checkpoint",
            label: "Last checkpoint",
            detail: `Go back to: ${checkpointNames[(save.current ?? newRun).checkpoint].toLowerCase()}.`,
            onSelect: () => playMission(save.current ?? newRun)
          }
        ]
      : []),
    settingsRow,
    {
      id: "quit",
      label: "Leave",
      detail: screen === "mission" ? "Back to the title. Your last checkpoint is kept." : "Back to the title.",
      onSelect: quit
    }
  ];

  return (
    <main className={paused ? "app-shell paused" : "app-shell"}>
      {playing ? (
        <div className="stage" ref={stage}>
          <Canvas
            shadows={quality.current !== "low"}
            frameloop={paused ? "never" : "always"}
            dpr={Math.min(pixelRatio[quality.current], window.devicePixelRatio * (quality.current === "low" ? 0.75 : 1)) * sharpness.current.scale}
            camera={{ position: [0, 18, 48], fov: 68, near: 0.1, far: 24000 }}
            gl={{ antialias: quality.current !== "low", powerPreference: "high-performance" }}
            key={`${screen}-${run.id}`}
          >
            {screen === "journey" ? (
              <InterstellarGame input={input} onView={setJourney} onFrame={onFrame} />
            ) : (
              <MillerMission
                input={input}
                audio={audio}
                start={run.start}
                useMarker={useMarker}
                wayMarker={wayMarker}
                onFrame={onFrame}
                onView={setView}
                onCheckpoint={onCheckpoint}
                onComplete={onComplete}
              />
            )}
          </Canvas>
        </div>
      ) : null}

      {screen === "journey" ? (
        <div className="mission-hud">
          <div className="lower">
            {journey.hint ? <HintView hint={journey.hint} input={input} /> : null}
            {journey.line ? <Dialogue line={journey.line} /> : null}
          </div>
        </div>
      ) : null}
      {screen === "mission" && view ? <MissionHud view={view} input={input} useMarker={useMarker} wayMarker={wayMarker} /> : null}

      {screen === "title" ? (
        <div className="menu-screen title-screen">
          <img src={titleArt} alt="" />
          {menu === "settings" ? (
            settingsPanel
          ) : menu === "startOver" ? (
            <Menu
              key="startOver"
              title="Start over?"
              volume={settings.volume}
              onBack={closePanel}
              rows={[
                { id: "keep", label: "Keep my progress", detail: "Back to the title.", onSelect: closePanel },
                {
                  id: "clear",
                  label: "Start from the beginning",
                  detail: "This replaces your saved checkpoint.",
                  onSelect: () => openPanel("briefing")
                }
              ]}
            />
          ) : menu === "briefing" ? (
            <Menu
              key="briefing"
              title="Relay Four"
              volume={settings.volume}
              onBack={closePanel}
              rows={[
                { id: "go", label: "Fly in", detail: "The flight takes about half a minute. Pell talks you through the rest.", onSelect: () => playMission(newRun) },
                { id: "back", label: "Not yet", detail: "Back to the title.", onSelect: closePanel }
              ]}
            >
              <div className="briefing">
                <p>Every message between Earth and the far worlds goes through a relay station on Miller's planet. It has gone quiet.</p>
                <p>Land there, get the power and the pumps running, and turn the dish back to the wormhole. Then get out, because the station is sinking.</p>
                <p>Be quick. One minute there is two months on Earth.</p>
              </div>
            </Menu>
          ) : (
            <Menu key="title" title="Interstellar Journey" large volume={settings.volume} rows={titleRows} first={cameFrom} />
          )}
        </div>
      ) : null}

      {screen === "ending" ? (
        <div className="menu-screen ending">
          <Menu
            title="Relay Four is talking again"
            volume={settings.volume}
            onBack={quit}
            rows={[
              { id: "title", label: "Finish", detail: "Back to the title.", onSelect: quit },
              { id: "again", label: "Fly it again", detail: "Same storm. Maybe a different choice.", onSelect: () => playMission(newRun) }
            ]}
          >
            <dl>
              <div>
                <dt>Your watch</dt>
                <dd>{watchTime(result.elapsed)}</dd>
              </div>
              <div>
                <dt>Earth</dt>
                <dd>{earthTime(result.elapsed)}</dd>
              </div>
              <div>
                <dt>Old letters</dt>
                <dd>{result.lettersSent ? "412 sent" : "Lost"}</dd>
              </div>
            </dl>
          </Menu>
        </div>
      ) : null}

      {playing && paused ? (
        <div className="menu-screen pause">
          {menu === "settings" ? (
            settingsPanel
          ) : (
            <Menu key="pause" title="Paused" volume={settings.volume} rows={pauseRows} first={cameFrom === "settings" ? "settings" : undefined} onBack={resume} onStart={resume}>
              {screen === "mission" && view?.objective ? (
                <p className="goal">
                  {view.objective.title}. {view.objective.detail}
                  <span>
                    {watchTime(view.elapsed)} on your watch, {earthTime(view.elapsed)} on Earth
                  </span>
                </p>
              ) : null}
            </Menu>
          )}
        </div>
      ) : null}

      {playing ? (
        <div className="curtain" key={`curtain-${run.id}`} aria-hidden="true">
          <p>
            {screen === "mission" ? "Relay Four" : "Free flight"}
            <span>{screen === "mission" ? "Miller's planet" : "Leaving Earth"}</span>
          </p>
        </div>
      ) : null}
    </main>
  );
}

