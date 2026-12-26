import { readJson, writeJson } from "../settings/storage";
import type { CanyonSnapshot, Checkpoint } from "./canyon";
import { heaterIds } from "./path";

export interface CanyonSave {
  /** Where to continue, or null when no run is in progress. */
  current: CanyonSnapshot | null;
  finished: boolean;
  /** Whether the keeper's true log was sent, for the last mission. */
  logSent: boolean;
}

const key = "interstellar.canyon.v1";
const checkpoints: Checkpoint[] = ["rim", "bridge", "floor", "awake"];

export function parseSave(stored: unknown): CanyonSave {
  const raw = (stored && typeof stored === "object" ? stored : {}) as { current?: Partial<CanyonSnapshot>; finished?: unknown; logSent?: unknown };
  const { checkpoint, elapsed, cells, heaters } = raw.current ?? {};
  const valid = checkpoints.includes(checkpoint as Checkpoint) && typeof elapsed === "number" && elapsed >= 0;
  return {
    current: valid
      ? {
          checkpoint: checkpoint as Checkpoint,
          elapsed: elapsed as number,
          cells: typeof cells === "number" && Number.isFinite(cells) ? cells : undefined,
          heaters: Array.isArray(heaters) ? heaterIds.filter((id) => heaters.includes(id)) : []
        }
      : null,
    finished: raw.finished === true,
    logSent: raw.logSent === true
  };
}

export const loadSave = () => parseSave(readJson(key));
export const writeSave = (save: CanyonSave) => writeJson(key, save);
