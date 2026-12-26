/** The music for First collection. Written by tools/score/compose.py, which also says what each piece is for. */
export interface Piece {
  /** Files that play together. The second one is a layer that comes and goes. */
  files: [string] | [string, string];
  /** Seconds until the next round starts, or null for a piece that plays once. The files ring on for longer. */
  round: number | null;
  /** Pieces that may come next, so they are ready in time. */
  next: PieceName[];
}

export type PieceName = "quay" | "air" | "quiet" | "orbit" | "awayHome" | "awayShort";

const file = {
  quay: new URL("../assets/score/quay.mp3", import.meta.url).href,
  air: new URL("../assets/score/air.mp3", import.meta.url).href,
  airClimb: new URL("../assets/score/air-climb.mp3", import.meta.url).href,
  quiet: new URL("../assets/score/quiet.mp3", import.meta.url).href,
  orbit: new URL("../assets/score/orbit.mp3", import.meta.url).href,
  orbitLine: new URL("../assets/score/orbit-line.mp3", import.meta.url).href,
  awayHome: new URL("../assets/score/away-home.mp3", import.meta.url).href,
  awayShort: new URL("../assets/score/away-short.mp3", import.meta.url).href
};

export const pieces: Record<PieceName, Piece> = {
  quay: { files: [file.quay], round: 48, next: ["air"] },
  air: { files: [file.air, file.airClimb], round: 41.28, next: ["quiet", "orbit"] },
  quiet: { files: [file.quiet], round: null, next: ["orbit"] },
  orbit: { files: [file.orbit, file.orbitLine], round: 60, next: ["awayHome", "awayShort"] },
  awayHome: { files: [file.awayHome], round: null, next: [] },
  awayShort: { files: [file.awayShort], round: null, next: [] }
};

/** What should be heard now. */
export interface Music {
  piece: PieceName | null;
  /** How much of the second layer is heard, from 0 to 1. */
  layer: number;
  /** Seconds for the piece before it to fade away. */
  leave: number;
}

export const silence: Music = { piece: null, layer: 0, leave: 0.6 };
