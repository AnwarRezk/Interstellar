import { useEffect, useState } from "react";
import { actionList, actions, defaultBindings, keyName, rebind, reservedCodes, type Action } from "../input/bindings";
import type { Quality, Settings } from "../settings/settings";
import { Menu, type MenuRow } from "./Menu";
import { describeSpeed, speedMeter } from "./speed";

interface SettingsPanelProps {
  settings: Settings;
  onChange: (settings: Settings) => void;
  onBack: () => void;
}

type Page = "all" | "play" | "keys" | "picture";

const qualities: Quality[] = ["low", "medium", "high"];
const qualityNames: Record<Quality, string> = { low: "Low", medium: "Medium", high: "High" };
const giveUpAfter = 6000;

export function SettingsPanel({ settings, onChange, onBack }: SettingsPanelProps) {
  const [page, setPage] = useState<Page>("all");
  const [cameFrom, setCameFrom] = useState<Page>("play");
  const [listening, setListening] = useState<Action | null>(null);
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => onChange({ ...settings, [key]: value });

  useEffect(() => {
    if (!listening) return;
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      if (!reservedCodes.has(event.code)) onChange({ ...settings, bindings: rebind(settings.bindings, listening, event.code) });
      setListening(null);
    };
    const cancel = () => setListening(null);
    const timer = window.setTimeout(cancel, giveUpAfter);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", cancel);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", cancel);
    };
  }, [listening, settings, onChange]);

  const open = (next: Page) => {
    setCameFrom(page);
    setPage(next);
  };
  const toAll = () => {
    setCameFrom(page);
    setPage("all");
  };
  const back = (action: () => void): MenuRow => ({ id: "back", label: "Back", detail: "Changes are saved as you make them.", onSelect: action });

  const slider = (key: "sensitivity" | "cameraMotion" | "volume" | "music", label: string, detail: string, low: number, high: number): MenuRow => {
    const put = (value: number) => set(key, Math.min(high, Math.max(low, Math.round(value * 20) / 20)));
    return {
      id: key,
      label,
      detail,
      value: `${Math.round(settings[key] * 100)}%`,
      level: (settings[key] - low) / (high - low),
      onAdjust: (direction) => put(settings[key] + direction * (high > 1 ? 0.1 : 0.05)),
      onLevel: (level) => put(low + level * (high - low))
    };
  };
  const toggle = (key: "invertY" | "flightAssist" | "vibration", label: string, detail: string): MenuRow => ({
    id: key,
    label,
    detail,
    value: settings[key] ? "On" : "Off",
    onAdjust: () => set(key, !settings[key])
  });

  if (page === "play") {
    const guided = settings.guide === "guided";
    return (
      <Menu
        key={page}
        title="Play"
        compact
        volume={settings.volume}
        onBack={toAll}
        rows={[
          {
            id: "guide",
            label: "Guidance",
            value: guided ? "Guided" : "Explorer",
            detail: guided ? "Ultron points the way, and the next step glows." : "No glow and no pointers. Read the signs and find your own way.",
            onAdjust: () => set("guide", guided ? "explorer" : "guided")
          },
          toggle("flightAssist", "Flight assist", "Levels the ship, softens the wind and slows you near the pad."),
          slider("sensitivity", "Mouse speed", "How far a movement of the mouse turns you.", 0.2, 3),
          toggle("invertY", "Invert up and down", "Pull back to climb, like an aircraft."),
          toggle("vibration", "Gamepad vibration", "Feel the landings and the hull giving way."),
          back(toAll)
        ]}
      />
    );
  }
  if (page === "keys") {
    return (
      <Menu
        key={page}
        title="Keys"
        compact
        volume={settings.volume}
        active={listening === null}
        onBack={toAll}
        rows={[
          ...actionList.map((action) => {
            const code = settings.bindings[action][0];
            return {
              id: action,
              label: actions[action],
              value: listening === action ? "Press a key" : code ? keyName(code) : "No key",
              detail:
                listening === action
                  ? "Press the key you want. Esc keeps the old one."
                  : code
                    ? "Select it, then press the new key."
                    : "Another action took this key. Give it a new one.",
              onSelect: () => setListening(action)
            };
          }),
          { id: "reset", label: "Reset all keys", detail: "Puts every key back where it started.", onSelect: () => set("bindings", defaultBindings) },
          back(toAll)
        ]}
      />
    );
  }
  if (page === "picture") {
    const step = (direction: 1 | -1) => {
      const next = (qualities.indexOf(settings.quality) + direction + qualities.length) % qualities.length;
      set("quality", qualities[next]);
    };
    const speed = describeSpeed(speedMeter.read());
    return (
      <Menu
        key={page}
        title="Picture and sound"
        compact
        volume={settings.volume}
        onBack={toAll}
        rows={[
          { id: "quality", label: "Quality", value: qualityNames[settings.quality], detail: "Lower it if the game stutters. It changes when you resume.", onAdjust: step },
          { id: "speed", label: "Speed", ...speed },
          slider("cameraMotion", "Camera motion", "Shake and sway. Turn it down if the sea makes you queasy.", 0, 1),
          slider("volume", "Volume", "Everything you hear.", 0, 1),
          slider("music", "Music", "How loud the score is next to the wind and the engines.", 0, 1),
          back(toAll)
        ]}
      />
    );
  }
  return (
    <Menu
      key={page}
      title="Settings"
      volume={settings.volume}
      onBack={onBack}
      first={cameFrom === "all" ? "play" : cameFrom}
      rows={[
        { id: "play", label: "Play", detail: "Guidance, flight assist, mouse and gamepad.", onSelect: () => open("play") },
        { id: "keys", label: "Keys", detail: "Put every action where your hands want it.", onSelect: () => open("keys") },
        { id: "picture", label: "Picture and sound", detail: "Quality, camera motion and volume.", onSelect: () => open("picture") },
        back(onBack)
      ]}
    />
  );
}
