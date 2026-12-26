import { readJson, writeJson } from "../settings/storage";
import type { Checkpoint, RingsSnapshot } from "./rings";

export interface RingsSave {
  /** Where to continue, or null when no run is in progress. */
  current: RingsSnapshot | null;
  finished: boolean;
  /** Whether the message from beyond the wormhole got an answer, for the later missions and the ending. */
  answered: boolean;
}

const key = "interstellar.rings.v1";
const checkpoints: Checkpoint[] = ["arrive", "drift", "climb", "beyond"];

export function parseSave(stored: unknown): RingsSave {
  const raw = (stored && typeof stored === "object" ? stored : {}) as { current?: Partial<RingsSnapshot>; finished?: unknown; answered?: unknown };
  const { checkpoint, elapsed, answered, bumps } = raw.current ?? {};
  const valid = checkpoints.includes(checkpoint as Checkpoint) && typeof elapsed === "number" && elapsed >= 0;
  return {
    current: valid
      ? { checkpoint: checkpoint as Checkpoint, elapsed: elapsed as number, answered: answered === true, bumps: typeof bumps === "number" && bumps > 0 ? Math.floor(bumps) : 0 }
      : null,
    finished: raw.finished === true,
    answered: raw.answered === true
  };
}

export const loadSave = () => parseSave(readJson(key));
export const writeSave = (save: RingsSave) => writeJson(key, save);
