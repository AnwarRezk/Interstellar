import { readJson, writeJson } from "../settings/storage";
import type { Checkpoint, ShallowsSnapshot } from "./shallows";

export interface ShallowsSave {
  /** Where to continue, or null when no run is in progress. */
  current: ShallowsSnapshot | null;
  finished: boolean;
  /** Whether the mail drum was carried out, for the last mission. */
  drumSaved: boolean;
}

const key = "interstellar.lowwater.v1";
const checkpoints: Checkpoint[] = ["landing", "cell", "wave", "aboard"];

export function parseSave(stored: unknown): ShallowsSave {
  const raw = (stored && typeof stored === "object" ? stored : {}) as { current?: Partial<ShallowsSnapshot>; finished?: unknown; drumSaved?: unknown };
  const { checkpoint, elapsed, drum } = raw.current ?? {};
  const valid = checkpoints.includes(checkpoint as Checkpoint) && typeof elapsed === "number" && elapsed >= 0;
  return {
    current: valid ? { checkpoint: checkpoint as Checkpoint, elapsed: elapsed as number, drum: drum === true } : null,
    finished: raw.finished === true,
    drumSaved: raw.drumSaved === true
  };
}

export const loadSave = () => parseSave(readJson(key));
export const writeSave = (save: ShallowsSave) => writeJson(key, save);
