/** The music for First collection, Jupiter drop and Through the rings. Written by tools/score/compose.py, which also says what each piece is for. */
export interface Piece {
  /** Files that play together. The second one is a layer that comes and goes. */
  files: [string] | [string, string];
  /** Seconds until the next round starts, or null for a piece that plays once. The files ring on for longer. */
  round: number | null;
  /** Pieces that may come next, so they are ready in time. */
  next: PieceName[];
}

export type PieceName = "quay" | "air" | "quiet" | "orbit" | "awayHome" | "awayShort" | "fall" | "skim" | "night" | "thrownVoices" | "thrownHiss" | "rings" | "held" | "lamps" | "through" | "beyond" | "calledLight" | "calledDark";

const file = {
  quay: new URL("../assets/score/quay.mp3", import.meta.url).href,
  air: new URL("../assets/score/air.mp3", import.meta.url).href,
  airClimb: new URL("../assets/score/air-climb.mp3", import.meta.url).href,
  quiet: new URL("../assets/score/quiet.mp3", import.meta.url).href,
  orbit: new URL("../assets/score/orbit.mp3", import.meta.url).href,
  orbitLine: new URL("../assets/score/orbit-line.mp3", import.meta.url).href,
  awayHome: new URL("../assets/score/away-home.mp3", import.meta.url).href,
  awayShort: new URL("../assets/score/away-short.mp3", import.meta.url).href,
  fall: new URL("../assets/score/fall.mp3", import.meta.url).href,
  fallNear: new URL("../assets/score/fall-near.mp3", import.meta.url).href,
  skim: new URL("../assets/score/skim.mp3", import.meta.url).href,
  skimBurn: new URL("../assets/score/skim-burn.mp3", import.meta.url).href,
  night: new URL("../assets/score/night.mp3", import.meta.url).href,
  nightStar: new URL("../assets/score/night-star.mp3", import.meta.url).href,
  thrownVoices: new URL("../assets/score/thrown-voices.mp3", import.meta.url).href,
  thrownHiss: new URL("../assets/score/thrown-hiss.mp3", import.meta.url).href,
  rings: new URL("../assets/score/rings.mp3", import.meta.url).href,
  held: new URL("../assets/score/held.mp3", import.meta.url).href,
  lamps: new URL("../assets/score/lamps.mp3", import.meta.url).href,
  lampsHigh: new URL("../assets/score/lamps-high.mp3", import.meta.url).href,
  through: new URL("../assets/score/through.mp3", import.meta.url).href,
  beyond: new URL("../assets/score/beyond.mp3", import.meta.url).href,
  beyondLight: new URL("../assets/score/beyond-light.mp3", import.meta.url).href,
  calledLight: new URL("../assets/score/called-light.mp3", import.meta.url).href,
  calledDark: new URL("../assets/score/called-dark.mp3", import.meta.url).href
};

export const pieces: Record<PieceName, Piece> = {
  quay: { files: [file.quay], round: 64, next: ["air"] },
  air: { files: [file.air, file.airClimb], round: 48, next: ["quiet", "orbit"] },
  quiet: { files: [file.quiet], round: null, next: ["orbit"] },
  orbit: { files: [file.orbit, file.orbitLine], round: 72, next: ["awayHome", "awayShort"] },
  awayHome: { files: [file.awayHome], round: null, next: [] },
  awayShort: { files: [file.awayShort], round: null, next: [] },
  fall: { files: [file.fall, file.fallNear], round: 64, next: ["skim"] },
  skim: { files: [file.skim, file.skimBurn], round: 40, next: ["night"] },
  night: { files: [file.night, file.nightStar], round: 36, next: ["thrownVoices", "thrownHiss"] },
  thrownVoices: { files: [file.thrownVoices], round: null, next: [] },
  thrownHiss: { files: [file.thrownHiss], round: null, next: [] },
  rings: { files: [file.rings], round: 56, next: ["held"] },
  held: { files: [file.held], round: 25.2, next: ["lamps"] },
  lamps: { files: [file.lamps, file.lampsHigh], round: 32, next: ["through"] },
  through: { files: [file.through], round: 48, next: ["beyond"] },
  beyond: { files: [file.beyond, file.beyondLight], round: 32, next: ["calledLight", "calledDark"] },
  calledLight: { files: [file.calledLight], round: null, next: [] },
  calledDark: { files: [file.calledDark], round: null, next: [] }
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
