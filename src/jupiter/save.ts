import { readJson, writeJson } from "../settings/storage";
import type { Checkpoint, DropSnapshot } from "./drop";

export interface DropSave {
  /** Where to continue, or null when no run is in progress. */
  current: DropSnapshot | null;
  finished: boolean;
  /** Whether the recorded letters came through, for the later missions and the ending. */
  voicesSaved: boolean;
}

const key = "interstellar.jupiter.v1";
const checkpoints: Checkpoint[] = ["fall", "skim", "dark", "out"];

export function parseSave(stored: unknown): DropSave {
  const raw = (stored && typeof stored === "object" ? stored : {}) as { current?: Partial<DropSnapshot>; finished?: unknown; voicesSaved?: unknown };
  const { checkpoint, elapsed, voices, gain } = raw.current ?? {};
  const valid = checkpoints.includes(checkpoint as Checkpoint) && typeof elapsed === "number" && elapsed >= 0;
  return {
    current: valid
      ? { checkpoint: checkpoint as Checkpoint, elapsed: elapsed as number, voices: voices === true, gain: typeof gain === "number" ? Math.min(1, Math.max(0, gain)) : 0 }
      : null,
    finished: raw.finished === true,
    voicesSaved: raw.voicesSaved === true
  };
}

export const loadSave = () => parseSave(readJson(key));
export const writeSave = (save: DropSave) => writeJson(key, save);
