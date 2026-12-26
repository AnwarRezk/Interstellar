import { readJson, writeJson } from "../settings/storage";
import { gates } from "./quay";
import type { Checkpoint, CollectionSnapshot } from "./collection";

export interface CollectionSave {
  /** Where to continue, or null when no run is in progress. */
  current: CollectionSnapshot | null;
  finished: boolean;
  /** Whether the loose sack came along, for the later missions and the ending. */
  sackSaved: boolean;
}

const key = "interstellar.collection.v1";
const checkpoints: Checkpoint[] = ["quay", "airborne", "orbit", "aboard"];

export function parseSave(stored: unknown): CollectionSave {
  const raw = (stored && typeof stored === "object" ? stored : {}) as { current?: Partial<CollectionSnapshot>; finished?: unknown; sackSaved?: unknown };
  const { checkpoint, elapsed, lamps } = raw.current ?? {};
  const valid = checkpoints.includes(checkpoint as Checkpoint) && typeof elapsed === "number" && elapsed >= 0;
  return {
    current: valid ? { checkpoint: checkpoint as Checkpoint, elapsed: elapsed as number, lamps: typeof lamps === "number" ? Math.min(gates.length, Math.max(0, Math.floor(lamps))) : 0 } : null,
    finished: raw.finished === true,
    sackSaved: raw.sackSaved === true
  };
}

export const loadSave = () => parseSave(readJson(key));
export const writeSave = (save: CollectionSave) => writeJson(key, save);
