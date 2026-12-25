import { useEffect, useState } from "react";
import { actionList, actions, defaultBindings, keyName, rebind, reservedCodes, type Action } from "../input/bindings";
import type { Settings } from "../settings/settings";

interface SettingsPanelProps {
  settings: Settings;
  onChange: (settings: Settings) => void;
  onBack: () => void;
}

export function SettingsPanel({ settings, onChange, onBack }: SettingsPanelProps) {
  const [listening, setListening] = useState<Action | null>(null);
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => onChange({ ...settings, [key]: value });

  useEffect(() => {
    if (!listening) return;
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (!reservedCodes.has(event.code)) set("bindings", rebind(settings.bindings, listening, event.code));
      setListening(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const slider = (key: "sensitivity" | "cameraMotion" | "volume", label: string, min: number, max: number) => (
    <label>
      <span>{label}</span>
      <input type="range" min={min} max={max} step={0.05} value={settings[key]} onChange={(event) => set(key, Number(event.target.value))} />
    </label>
  );
  const toggle = (key: "invertY" | "flightAssist" | "vibration" | "subtitles", label: string) => (
    <label>
      <span>{label}</span>
      <input type="checkbox" checked={settings[key]} onChange={(event) => set(key, event.target.checked)} />
    </label>
  );

  return (
    <div className="settings">
      <h2>Settings</h2>
      <div className="settings-columns">
        <section>
          <h3>Play</h3>
          <label>
            <span>Guidance</span>
            <select value={settings.guide} onChange={(event) => set("guide", event.target.value as Settings["guide"])}>
              <option value="guided">Guided: light the next step</option>
              <option value="explorer">Explorer: follow the signs</option>
            </select>
          </label>
          {toggle("flightAssist", "Flight assist")}
          {slider("sensitivity", "Mouse speed", 0.2, 3)}
          {toggle("invertY", "Invert up and down")}
          {toggle("vibration", "Gamepad vibration")}
          <h3>Picture and sound</h3>
          <label>
            <span>Quality</span>
            <select value={settings.quality} onChange={(event) => set("quality", event.target.value as Settings["quality"])}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>
          {slider("cameraMotion", "Camera motion", 0, 1)}
          {slider("volume", "Volume", 0, 1)}
          {toggle("subtitles", "Subtitles")}
        </section>
        <section>
          <h3>Keys</h3>
          {actionList.map((action) => (
            <div className="binding" key={action}>
              <span>{actions[action]}</span>
              <button type="button" onClick={() => setListening(action)}>
                {listening === action ? "Press a key" : keyName(settings.bindings[action][0])}
              </button>
            </div>
          ))}
          <button type="button" className="quiet" onClick={() => set("bindings", defaultBindings)}>
            Reset keys
          </button>
        </section>
      </div>
      <button type="button" onClick={onBack}>
        Back
      </button>
    </div>
  );
}
