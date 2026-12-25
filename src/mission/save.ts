import { readJson, writeJson } from "../settings/storage";
import type { Checkpoint, MissionSnapshot } from "./mission";

export interface MissionSave {
  /** Where to continue, or null when no run is in progress. */
  current: MissionSnapshot | null;
  finished: boolean;
}

const key = "interstellar.miller.v1";
const checkpoints: Checkpoint[] = ["approach", "secured", "pumped", "aligned"];

export function parseSave(stored: unknown): MissionSave {
  const raw = (stored && typeof stored === "object" ? stored : {}) as { current?: Partial<MissionSnapshot>; finished?: unknown };
  const { checkpoint, elapsed } = raw.current ?? {};
  const valid = checkpoints.includes(checkpoint as Checkpoint) && typeof elapsed === "number" && elapsed >= 0;
  return { current: valid ? { checkpoint: checkpoint as Checkpoint, elapsed: elapsed as number } : null, finished: raw.finished === true };
}

export const loadSave = () => parseSave(readJson(key));
export const writeSave = (save: MissionSave) => writeJson(key, save);
