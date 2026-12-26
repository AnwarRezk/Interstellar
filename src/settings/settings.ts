import { actionList, defaultBindings, type Bindings } from "../input/bindings";
import { readJson, writeJson } from "./storage";

export type Quality = "low" | "medium" | "high";
export type GuideMode = "guided" | "explorer";

export interface Settings {
  sensitivity: number;
  invertY: boolean;
  flightAssist: boolean;
  cameraMotion: number;
  vibration: boolean;
  volume: number;
  /** How loud the music is, within the volume. */
  music: number;
  quality: Quality;
  guide: GuideMode;
  bindings: Bindings;
}

export const defaultSettings: Settings = {
  sensitivity: 1,
  invertY: false,
  flightAssist: true,
  cameraMotion: 1,
  vibration: true,
  volume: 0.7,
  music: 0.8,
  quality: "medium",
  guide: "guided",
  bindings: defaultBindings
};

export const pixelRatio: Record<Quality, number> = { low: 0.75, medium: 1.25, high: 2 };

const key = "interstellar.settings.v1";

const inRange = (value: unknown, low: number, high: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : fallback;
const flag = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);
const oneOf = <T extends string>(value: unknown, options: readonly T[], fallback: T) =>
  options.includes(value as T) ? (value as T) : fallback;

/** Turns whatever was stored into complete, valid settings. */
export function parseSettings(stored: unknown): Settings {
  const raw = (stored && typeof stored === "object" ? stored : {}) as Record<string, unknown>;
  const rawBindings = (raw.bindings && typeof raw.bindings === "object" ? raw.bindings : {}) as Record<string, unknown>;
  const bindings = {} as Bindings;
  actionList.forEach((action) => {
    const codes = rawBindings[action];
    bindings[action] =
      Array.isArray(codes) && codes.every((code) => typeof code === "string") ? codes : defaultBindings[action];
  });
  const base = defaultSettings;
  return {
    sensitivity: inRange(raw.sensitivity, 0.2, 3, base.sensitivity),
    invertY: flag(raw.invertY, base.invertY),
    flightAssist: flag(raw.flightAssist, base.flightAssist),
    cameraMotion: inRange(raw.cameraMotion, 0, 1, base.cameraMotion),
    vibration: flag(raw.vibration, base.vibration),
    volume: inRange(raw.volume, 0, 1, base.volume),
    music: inRange(raw.music, 0, 1, base.music),
    quality: oneOf(raw.quality, ["low", "medium", "high"], base.quality),
    guide: oneOf(raw.guide, ["guided", "explorer"], base.guide),
    bindings
  };
}

export const loadSettings = () => parseSettings(readJson(key));
export const saveSettings = (settings: Settings) => writeJson(key, settings);
