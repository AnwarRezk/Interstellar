import { Canvas } from "@react-three/fiber";
import { useCallback, useEffect, useRef, useState } from "react";
import { StormAudio } from "./audio/StormAudio";
import type { CanyonSnapshot, Checkpoint as CanyonCheckpoint } from "./canyon/canyon";
import { CanyonMission, type CanyonResult, type CanyonView } from "./canyon/CanyonMission";
import * as canyonSave from "./canyon/save";
import { type Checkpoint as CollectionCheckpoint, type CollectionSnapshot } from "./collection/collection";
import { CollectionMission, type CollectionView } from "./collection/CollectionMission";
import { gates } from "./collection/quay";
import * as collectionSave from "./collection/save";
import { InterstellarGame, type JourneyView } from "./components/InterstellarGame";
import { Dialogue, HintView } from "./guide/Dialogue";
import { InputManager } from "./input/InputManager";
import { arrivingSpeed, leavingSpeed, type Checkpoint as DropCheckpoint, type DropSnapshot } from "./jupiter/drop";
import { JupiterMission, type DropResult, type DropView } from "./jupiter/JupiterMission";
import * as dropSave from "./jupiter/save";
import { LowWaterMission, type ShallowsResult, type ShallowsView } from "./lowwater/LowWaterMission";
import * as shallowsSave from "./lowwater/save";
import type { Checkpoint as ShallowsCheckpoint, ShallowsSnapshot } from "./lowwater/shallows";
import { MillerMission, type MissionView } from "./mission/MillerMission";
import type { Checkpoint, MissionSnapshot } from "./mission/mission";
import { MissionHud } from "./mission/MissionHud";
import { loadSave, writeSave } from "./mission/save";
import { earthTime, watchTime } from "./mission/time";
import type { Checkpoint as RingsCheckpoint, RingsSnapshot } from "./rings/rings";
import { RingsMission, type RingsResult, type RingsView } from "./rings/RingsMission";
import * as ringsSave from "./rings/save";
import { loadSettings, pixelRatio, saveSettings, type Settings } from "./settings/settings";
import { readJson, writeJson } from "./settings/storage";
import { Menu, type MenuRow } from "./ui/Menu";
import { SettingsPanel } from "./ui/SettingsPanel";
import { Sharpness, speedMeter } from "./ui/speed";
import titleArt from "./ui/title.jpg";

type MissionId = "collection" | "jupiter" | "rings" | "relay" | "shallows" | "canyon";
type Screen = "title" | "journey" | "mission" | "ending";
type Panel = "none" | "briefing" | "pause" | "settings" | "startOver";

const newRun: MissionSnapshot = { checkpoint: "approach", elapsed: 0 };
const newCollection: CollectionSnapshot = { checkpoint: "quay", elapsed: 0 };
const newDrop: DropSnapshot = { checkpoint: "fall", elapsed: 0 };
const newRings: RingsSnapshot = { checkpoint: "arrive", elapsed: 0 };
const newShallows: ShallowsSnapshot = { checkpoint: "landing", elapsed: 0 };
const newCanyon: CanyonSnapshot = { checkpoint: "rim", elapsed: 0 };
/** In the order of the story. */
const missionOrder: MissionId[] = ["collection", "jupiter", "rings", "relay", "shallows", "canyon"];

const checkpointNames: Record<Checkpoint, string> = {
  approach: "On the way in",
  secured: "Landed on the pad",
  pumped: "Pumps running",
  aligned: "Dish turned, station sinking"
};

const collectionCheckpoints: Record<CollectionCheckpoint, string> = {
  quay: "On the mail quay",
  airborne: "In the channel",
  orbit: "In orbit",
  aboard: "With Container Nine aboard"
};

const dropCheckpoints: Record<DropCheckpoint, string> = {
  fall: "Falling towards Jupiter",
  skim: "Skimming the clouds",
  dark: "On the night side",
  out: "Looking for Saturn"
};

const ringsCheckpoints: Record<RingsCheckpoint, string> = {
  arrive: "On the way down to the rings",
  drift: "Drifting in the rings",
  climb: "Following the lamps",
  beyond: "Beyond the wormhole"
};

const shallowsCheckpoints: Record<ShallowsCheckpoint, string> = {
  landing: "Landing in the shallows",
  cell: "At the power cell",
  wave: "When the wave appeared",
  aboard: "Back aboard the ship"
};

const canyonCheckpoints: Record<CanyonCheckpoint, string> = {
  rim: "On the rim of the canyon",
  bridge: "Across the ice bridge",
  floor: "On the canyon floor",
  awake: "With Relay Five awake"
};

const lastPlayedKey = "interstellar.lastMission.v1";

export default function App() {
  const [screen, setScreen] = useState<Screen>("title");
  const [menu, setMenu] = useState<Panel>("none");
  const [cameFrom, setCameFrom] = useState<string>();
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [save, setSave] = useState(loadSave);
  const [collection, setCollection] = useState(collectionSave.loadSave);
  const [mission, setMission] = useState<MissionId>(() => missionOrder.find((id) => id === readJson(lastPlayedKey)) ?? "collection");
  const [drop, setDrop] = useState(dropSave.loadSave);
  const [run, setRun] = useState({ id: 0, start: newRun });
  const [collectionStart, setCollectionStart] = useState(newCollection);
  const [dropStart, setDropStart] = useState(newDrop);
  const [rings, setRings] = useState(ringsSave.loadSave);
  const [ringsStart, setRingsStart] = useState(newRings);
  const [shallows, setShallows] = useState(shallowsSave.loadSave);
  const [shallowsStart, setShallowsStart] = useState(newShallows);
  const [canyon, setCanyon] = useState(canyonSave.loadSave);
  const [canyonStart, setCanyonStart] = useState(newCanyon);
  const [journey, setJourney] = useState<JourneyView>({ line: null, hint: null });
  const [view, setView] = useState<MissionView | CollectionView | DropView | RingsView | ShallowsView | CanyonView | null>(null);
  const [result, setResult] = useState({ elapsed: 0, lettersSent: false });
  const [collected, setCollected] = useState({ elapsed: 0, sackSaved: false, lamps: 0 });
  const [dropped, setDropped] = useState<DropResult>({ elapsed: 0, voicesSaved: false, gain: 0, bumps: 0 });
  const [crossed, setCrossed] = useState<RingsResult>({ elapsed: 0, answered: false, bumps: 0 });
  const [escaped, setEscaped] = useState<ShallowsResult>({ elapsed: 0, drumSaved: false });
  const [climbed, setClimbed] = useState<CanyonResult>({ elapsed: 0, logSent: false, cellsSaved: 0 });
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
  useEffect(() => collectionSave.writeSave(collection), [collection]);
  useEffect(() => dropSave.writeSave(drop), [drop]);
  useEffect(() => ringsSave.writeSave(rings), [rings]);
  useEffect(() => shallowsSave.writeSave(shallows), [shallows]);
  useEffect(() => canyonSave.writeSave(canyon), [canyon]);
  useEffect(() => writeJson(lastPlayedKey, mission), [mission]);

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

  // The last piece of music rings on over the ending.
  const heard = screen === "mission" || (screen === "ending" && mission !== "relay");
  useEffect(() => audio.setPaused((playing && paused) || !heard), [audio, playing, paused, heard]);

  // The stage only exists once a game screen is showing, so take the mouse right after it mounts.
  useEffect(() => {
    if (playing) input.lock();
  }, [input, playing]);

  const begin = (id: MissionId) => {
    audio.start();
    audio.score?.hush();
    setMission(id);
    setView(null);
    setMenu("none");
    setScreen("mission");
  };
  const playMission = (start: MissionSnapshot) => {
    setSave((current) => ({ ...current, current: start }));
    setRun((current) => ({ id: current.id + 1, start }));
    begin("relay");
  };
  const playCollection = (start: CollectionSnapshot) => {
    setCollection((current) => ({ ...current, current: start }));
    setCollectionStart(start);
    setRun((current) => ({ ...current, id: current.id + 1 }));
    begin("collection");
  };
  const playDrop = (start: DropSnapshot) => {
    setDrop((current) => ({ ...current, current: start }));
    setDropStart(start);
    setRun((current) => ({ ...current, id: current.id + 1 }));
    begin("jupiter");
  };

  const playRings = (start: RingsSnapshot) => {
    setRings((current) => ({ ...current, current: start }));
    setRingsStart(start);
    setRun((current) => ({ ...current, id: current.id + 1 }));
    begin("rings");
  };

  const playShallows = (start: ShallowsSnapshot) => {
    setShallows((current) => ({ ...current, current: start }));
    setShallowsStart(start);
    setRun((current) => ({ ...current, id: current.id + 1 }));
    begin("shallows");
  };

  const playCanyon = (start: CanyonSnapshot) => {
    setCanyon((current) => ({ ...current, current: start }));
    setCanyonStart(start);
    setRun((current) => ({ ...current, id: current.id + 1 }));
    begin("canyon");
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

  const onCollectionCheckpoint = useCallback((current: CollectionSnapshot) => setCollection((old) => ({ ...old, current })), []);
  const onCollected = useCallback(
    (outcome: { elapsed: number; sackSaved: boolean; lamps: number }) => {
      setCollected(outcome);
      setCollection({ current: null, finished: true, sackSaved: outcome.sackSaved });
      input.unlock();
      setScreen("ending");
      setMenu("none");
    },
    [input]
  );

  const onDropCheckpoint = useCallback((current: DropSnapshot) => setDrop((old) => ({ ...old, current })), []);
  const onDropped = useCallback(
    (outcome: DropResult) => {
      setDropped(outcome);
      setDrop({ current: null, finished: true, voicesSaved: outcome.voicesSaved });
      input.unlock();
      setScreen("ending");
      setMenu("none");
    },
    [input]
  );

  const onRingsCheckpoint = useCallback((current: RingsSnapshot) => setRings((old) => ({ ...old, current })), []);
  const onCrossed = useCallback(
    (outcome: RingsResult) => {
      setCrossed(outcome);
      setRings({ current: null, finished: true, answered: outcome.answered });
      input.unlock();
      setScreen("ending");
      setMenu("none");
    },
    [input]
  );

  const onShallowsCheckpoint = useCallback((current: ShallowsSnapshot) => setShallows((old) => ({ ...old, current })), []);
  const onEscaped = useCallback(
    (outcome: ShallowsResult) => {
      setEscaped(outcome);
      setShallows({ current: null, finished: true, drumSaved: outcome.drumSaved });
      input.unlock();
      setScreen("ending");
      setMenu("none");
    },
    [input]
  );

  const onCanyonCheckpoint = useCallback((current: CanyonSnapshot) => setCanyon((old) => ({ ...old, current })), []);
  const onClimbed = useCallback(
    (outcome: CanyonResult) => {
      setClimbed(outcome);
      setCanyon({ current: null, finished: true, logSent: outcome.logSent });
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
  const relayProgress = save.current && save.current.checkpoint !== "approach" ? save.current : null;
  const collectionProgress = collection.current && collection.current.checkpoint !== "quay" ? collection.current : null;
  const dropProgress = drop.current && drop.current.checkpoint !== "fall" ? drop.current : null;

  const ringsProgress = rings.current && rings.current.checkpoint !== "arrive" ? rings.current : null;

  const shallowsProgress = shallows.current && shallows.current.checkpoint !== "landing" ? shallows.current : null;

  const canyonProgress = canyon.current && canyon.current.checkpoint !== "rim" ? canyon.current : null;

  /** Everything the menus need to know about each mission. */
  const missions = {
    collection: {
      name: "First collection",
      place: "The mail quay, Earth",
      about: "Fly the last mail off Earth, and catch a container that is tumbling in orbit.",
      going: collectionProgress ? `First collection. ${collectionCheckpoints[collectionProgress.checkpoint]}.` : null,
      back: collectionCheckpoints[(collection.current ?? newCollection).checkpoint],
      restart: () => playCollection(newCollection),
      resume: () => playCollection(collection.current ?? newCollection)
    },
    jupiter: {
      name: "Jupiter drop",
      place: "Falling towards Jupiter",
      about: "Skim Jupiter's clouds for speed, and lose your instruments one by one.",
      going: dropProgress ? `Jupiter drop. ${dropCheckpoints[dropProgress.checkpoint]}.` : null,
      back: dropCheckpoints[(drop.current ?? newDrop).checkpoint],
      restart: () => playDrop(newDrop),
      resume: () => playDrop(drop.current ?? newDrop)
    },
    rings: {
      name: "Through the rings",
      place: "Saturn's rings",
      about: "Shut the engines down, listen for a lost relay, and follow its lamps through the wormhole.",
      going: ringsProgress ? `Through the rings. ${ringsCheckpoints[ringsProgress.checkpoint]}.` : null,
      back: ringsCheckpoints[(rings.current ?? newRings).checkpoint],
      restart: () => playRings(newRings),
      resume: () => playRings(rings.current ?? newRings)
    },
    relay: {
      name: "Relay Four",
      place: "Miller's planet",
      about: "A relay station has gone quiet on Miller's planet. Get it talking before it sinks.",
      going: relayProgress ? `Relay Four. ${checkpointNames[relayProgress.checkpoint]}, ${earthTime(relayProgress.elapsed)} gone on Earth.` : null,
      back: checkpointNames[(save.current ?? newRun).checkpoint],
      restart: () => playMission(newRun),
      resume: () => playMission(save.current ?? newRun)
    },
    shallows: {
      name: "Low water",
      place: "The shallows, Miller's planet",
      about: "Search the shallows for a lost radio. Then look at the horizon, and run.",
      going: shallowsProgress ? `Low water. ${shallowsCheckpoints[shallowsProgress.checkpoint]}.` : null,
      back: shallowsCheckpoints[(shallows.current ?? newShallows).checkpoint],
      restart: () => playShallows(newShallows),
      resume: () => playShallows(shallows.current ?? newShallows)
    },
    canyon: {
      name: "All well",
      place: "Mann's planet",
      about: "Climb down an ice canyon with one battery, and find out who is still at the bottom.",
      going: canyonProgress ? `All well. ${canyonCheckpoints[canyonProgress.checkpoint]}.` : null,
      back: canyonCheckpoints[(canyon.current ?? newCanyon).checkpoint],
      restart: () => playCanyon(newCanyon),
      resume: () => playCanyon(canyon.current ?? newCanyon)
    }
  } satisfies Record<MissionId, object>;
  const chosen = missions[mission];
  // The one played last comes first, and another one if only that has progress.
  const unfinished = [mission, ...missionOrder].find((id) => missions[id].going !== null);
  const missionRow = (id: MissionId): MenuRow => ({
    id,
    label: missions[id].name,
    detail: missions[id].about,
    onSelect: () => {
      setMission(id);
      openPanel(missions[id].going ? "startOver" : "briefing");
      setCameFrom(id);
    }
  });

  /** From one mission's ending to the start of another. */
  const goOn = (id: MissionId) => {
    setMission(id);
    setScreen("title");
    openPanel(missions[id].going ? "startOver" : "briefing");
  };

  const titleRows: MenuRow[] = [
    ...(unfinished ? [{ id: "continue", label: "Continue", detail: missions[unfinished].going!, onSelect: missions[unfinished].resume }] : []),
    ...missionOrder.map(missionRow),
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
            detail: `Go back to: ${chosen.back[0].toLowerCase()}${chosen.back.slice(1)}.`,
            onSelect: chosen.resume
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
            ) : mission === "collection" ? (
              <CollectionMission
                input={input}
                audio={audio}
                start={collectionStart}
                useMarker={useMarker}
                wayMarker={wayMarker}
                onFrame={onFrame}
                onView={setView}
                onCheckpoint={onCollectionCheckpoint}
                onComplete={onCollected}
              />
            ) : mission === "jupiter" ? (
              <JupiterMission
                input={input}
                audio={audio}
                start={dropStart}
                wayMarker={wayMarker}
                onFrame={onFrame}
                onView={setView}
                onCheckpoint={onDropCheckpoint}
                onComplete={onDropped}
              />
            ) : mission === "rings" ? (
              <RingsMission
                input={input}
                audio={audio}
                start={ringsStart}
                useMarker={useMarker}
                wayMarker={wayMarker}
                onFrame={onFrame}
                onView={setView}
                onCheckpoint={onRingsCheckpoint}
                onComplete={onCrossed}
              />
            ) : mission === "shallows" ? (
              <LowWaterMission
                input={input}
                audio={audio}
                start={shallowsStart}
                useMarker={useMarker}
                wayMarker={wayMarker}
                onFrame={onFrame}
                onView={setView}
                onCheckpoint={onShallowsCheckpoint}
                onComplete={onEscaped}
              />
            ) : mission === "canyon" ? (
              <CanyonMission
                input={input}
                audio={audio}
                start={canyonStart}
                useMarker={useMarker}
                wayMarker={wayMarker}
                onFrame={onFrame}
                onView={setView}
                onCheckpoint={onCanyonCheckpoint}
                onComplete={onClimbed}
              />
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
              title={chosen.name}
              volume={settings.volume}
              onBack={closePanel}
              rows={[
                { id: "keep", label: "Continue", detail: chosen.going ?? "", onSelect: chosen.resume },
                {
                  id: "clear",
                  label: "Start from the beginning",
                  detail: "This replaces your saved checkpoint.",
                  onSelect: () => openPanel("briefing")
                },
                { id: "back", label: "Not yet", detail: "Back to the title.", onSelect: closePanel }
              ]}
            />
          ) : menu === "briefing" ? (
            <Menu
              key="briefing"
              title={chosen.name}
              volume={settings.volume}
              onBack={closePanel}
              rows={[
                mission === "collection"
                  ? { id: "go", label: "Start", detail: "About five minutes. Every control is explained when you need it.", onSelect: chosen.restart }
                  : mission === "jupiter"
                    ? { id: "go", label: "Let go", detail: "About three minutes. Ultron talks you through all of it.", onSelect: chosen.restart }
                    : mission === "rings"
                      ? { id: "go", label: "Go down", detail: "About five minutes. It's best with sound on.", onSelect: chosen.restart }
                      : mission === "shallows"
                      ? { id: "go", label: "Go down", detail: "About three minutes, mostly on foot. Ultron talks you through it.", onSelect: chosen.restart }
                      : mission === "canyon"
                        ? { id: "go", label: "Set down", detail: "About five minutes, all on foot. Ultron talks you through it.", onSelect: chosen.restart }
                        : { id: "go", label: "Fly in", detail: "The flight takes about half a minute. Ultron talks you through the rest.", onSelect: chosen.restart },
                { id: "back", label: "Not yet", detail: "Back to the title.", onSelect: closePanel }
              ]}
            >
              {mission === "collection" ? (
                <div className="briefing">
                  <p>The mail run is closing. There is one bag left on Earth, one container left in orbit, and one pilot.</p>
                  <p>Carry the bag to your ship, the Godwit, and fly up. Then stop the container tumbling and bring it aboard.</p>
                  <p>Take your time. Nothing here is in a hurry except the tide.</p>
                </div>
              ) : mission === "jupiter" ? (
                <div className="briefing">
                  <p>The Godwit can't carry enough fuel to reach Saturn. Jupiter can throw it there.</p>
                  <p>Fall in, skim just above the clouds, and hold the burn at the bottom. Then glide round the dark side and leave towards Saturn.</p>
                  <p>Jupiter's radiation will knock out your instruments one at a time. When something stops, Ultron tells you what to look for instead.</p>
                </div>
              ) : mission === "rings" ? (
                <div className="briefing">
                  <p>Relay Three is lost somewhere in Saturn's rings. It still calls, but so faintly that your own engines drown it out.</p>
                  <p>Fly in, let go of the burn, and listen. Turn until the tone is clear, push that way, and drift.</p>
                  <p>When you have woken it, its lamps lead up to the wormhole. Nothing here is chasing you.</p>
                </div>
              ) : mission === "shallows" ? (
                <div className="briefing">
                  <p>Relay Four has gone down on Miller's planet, with everyone's messages in its memory. The wreck lies in water you can stand in.</p>
                  <p>Land, wade out, and bring back three pieces: the antenna, the power cell and the memory. The marker always shows the next one.</p>
                  <p>You weigh a third more here, and one minute is two months on Earth. If the water starts to leave, so should you.</p>
                </div>
              ) : mission === "canyon" ? (
                <div className="briefing">
                  <p>Mann's planet is ice all the way up, even the clouds. At the bottom of a canyon lies a base, Relay Five. Every morning it reports that all is well, and nobody believes it any more.</p>
                  <p>You have one battery with six cells. The relay needs three. The other three can keep you warm on the way down, at the heaters the keeper left behind.</p>
                  <p>Frost on your visor means you are getting cold. The marker always shows the way.</p>
                </div>
              ) : (
                <div className="briefing">
                  <p>Every message between Earth and the far worlds goes through a relay station on Miller's planet. It has gone quiet.</p>
                  <p>Land there, get the power and the pumps running, and turn the dish back to the wormhole. Then get out, because the station is sinking.</p>
                  <p>Be quick. One minute there is two months on Earth.</p>
                </div>
              )}
            </Menu>
          ) : (
            <Menu key="title" title="Interstellar Journey" large volume={settings.volume} rows={titleRows} first={cameFrom} />
          )}
        </div>
      ) : null}

      {screen === "ending" && mission === "collection" ? (
        <div className="menu-screen ending">
          <Menu
            title="The last mail is on its way"
            volume={settings.volume}
            onBack={quit}
            rows={[
              {
                id: "next",
                label: "Go on to Jupiter",
                detail: "The next mission: Jupiter drop.",
                onSelect: () => goOn("jupiter")
              },
              { id: "title", label: "Finish", detail: "Back to the title.", onSelect: quit },
              { id: "again", label: "Fly it again", detail: "Same tide. Maybe a different choice.", onSelect: missions.collection.restart }
            ]}
          >
            <dl>
              <div>
                <dt>Your watch</dt>
                <dd>{watchTime(collected.elapsed)}</dd>
              </div>
              <div>
                <dt>Channel lamps</dt>
                <dd>
                  {collected.lamps} of {gates.length}
                </dd>
              </div>
              <div>
                <dt>Loose sack</dt>
                <dd>{collected.sackSaved ? "Brought along" : "Left behind"}</dd>
              </div>
            </dl>
          </Menu>
        </div>
      ) : null}

      {screen === "ending" && mission === "jupiter" ? (
        <div className="menu-screen ending">
          <Menu
            title="Jupiter let go"
            volume={settings.volume}
            onBack={quit}
            rows={[
              {
                id: "next",
                label: "Go on to Saturn",
                detail: "The next mission: Through the rings.",
                onSelect: () => goOn("rings")
              },
              { id: "title", label: "Finish", detail: "Back to the title.", onSelect: quit },
              { id: "again", label: "Fly it again", detail: "Same fall. Maybe a different choice.", onSelect: missions.jupiter.restart }
            ]}
          >
            <dl>
              <div>
                <dt>Speed arriving</dt>
                <dd>{arrivingSpeed} km/s</dd>
              </div>
              <div>
                <dt>Speed leaving</dt>
                <dd>{leavingSpeed(dropped.gain).toFixed(1)} km/s</dd>
              </div>
              <div>
                <dt>Recorded voices</dt>
                <dd>{dropped.voicesSaved ? "All 300 safe" : "About half lost"}</dd>
              </div>
            </dl>
          </Menu>
        </div>
      ) : null}

      {screen === "ending" && mission === "rings" ? (
        <div className="menu-screen ending">
          <Menu
            title="The mail is through"
            volume={settings.volume}
            onBack={quit}
            rows={[
              {
                id: "next",
                label: "Go on to Relay Four",
                detail: "The next mission: a sinking station on the water world.",
                onSelect: () => goOn("relay")
              },
              { id: "title", label: "Finish", detail: "Back to the title.", onSelect: quit },
              { id: "again", label: "Fly it again", detail: "Same rings. Maybe a different choice.", onSelect: missions.rings.restart }
            ]}
          >
            <dl>
              <div>
                <dt>Your watch</dt>
                <dd>{watchTime(crossed.elapsed)}</dd>
              </div>
              <div>
                <dt>Relay Three</dt>
                <dd>Awake</dd>
              </div>
              <div>
                <dt>The message</dt>
                <dd>{crossed.answered ? "Answered" : "Not answered"}</dd>
              </div>
            </dl>
          </Menu>
        </div>
      ) : null}

      {screen === "ending" && mission === "relay" ? (
        <div className="menu-screen ending">
          <Menu
            title="Relay Four is talking again"
            volume={settings.volume}
            onBack={quit}
            rows={[
              {
                id: "next",
                label: "Go on to the shallows",
                detail: "The next mission: Low water.",
                onSelect: () => goOn("shallows")
              },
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

      {screen === "ending" && mission === "shallows" ? (
        <div className="menu-screen ending">
          <Menu
            title="Over the top"
            volume={settings.volume}
            onBack={quit}
            rows={[
              {
                id: "next",
                label: "Go on to Mann's planet",
                detail: "The next mission: All well.",
                onSelect: () => goOn("canyon")
              },
              { id: "title", label: "Finish", detail: "Back to the title.", onSelect: quit },
              { id: "again", label: "Run it again", detail: "Same wave. Maybe a different choice.", onSelect: missions.shallows.restart }
            ]}
          >
            <dl>
              <div>
                <dt>Your watch</dt>
                <dd>{watchTime(escaped.elapsed)}</dd>
              </div>
              <div>
                <dt>Earth</dt>
                <dd>{earthTime(escaped.elapsed)}</dd>
              </div>
              <div>
                <dt>Mail drum</dt>
                <dd>{escaped.drumSaved ? "Carried out" : "Left to the sea"}</dd>
              </div>
            </dl>
          </Menu>
        </div>
      ) : null}

      {screen === "ending" && mission === "canyon" ? (
        <div className="menu-screen ending">
          <Menu
            title="Relay Five is awake"
            volume={settings.volume}
            onBack={quit}
            rows={[
              { id: "title", label: "Finish", detail: "Back to the title.", onSelect: quit },
              { id: "again", label: "Climb down again", detail: "Same canyon. Maybe a different choice.", onSelect: missions.canyon.restart }
            ]}
          >
            <dl>
              <div>
                <dt>Your watch</dt>
                <dd>{watchTime(climbed.elapsed)}</dd>
              </div>
              <div>
                <dt>Cells left over</dt>
                <dd>{climbed.cellsSaved}</dd>
              </div>
              <div>
                <dt>The keeper's log</dt>
                <dd>{climbed.logSent ? "Sent to everyone" : "Left on the desk"}</dd>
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
            <Menu
              key="pause"
              title="Paused"
              volume={settings.volume}
              rows={pauseRows}
              first={cameFrom === "settings" ? "settings" : undefined}
              onBack={resume}
              onStart={resume}
            >
              {screen === "mission" && view?.objective ? (
                <p className="goal">
                  {view.objective.title}. {view.objective.detail}
                  <span>
                    {watchTime(view.elapsed)} on your watch
                    {mission === "relay" || mission === "shallows" ? `, ${earthTime(view.elapsed)} on Earth` : ""}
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
            {screen === "mission" ? chosen.name : "Free flight"}
            <span>{screen === "mission" ? chosen.place : "Leaving Earth"}</span>
          </p>
        </div>
      ) : null}
    </main>
  );
}
