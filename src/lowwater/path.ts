/**
 * The shallows, in metres. The wave comes from the west (-x), so on the way back to the ship (-z) it fills
 * one whole side of the view. The ship stands at the origin, with its cabin towards the wreck (+z).
 */
export type PieceId = "mast" | "cell" | "memory";
export type SpotId = PieceId | "drum" | "hatch";
type Place = readonly [number, number, number];

/** The sand under the shallows, and the sea when it is calm. */
export const sand = -0.5;
export const calmSea = 0;

/** The wreck lies along a slant, so the way back heads a little towards the wave and it stands in view. */
export const lane = (z: number) => 0.32 * Math.max(0, z - 8);
const along = (x: number, y: number, z: number): Place => [x + lane(z), y, z];

/** Long bars of higher sand. They only show when the sea draws back. */
export const bars = [
  { x: -7, z: 111, long: 13, wide: 4.2 },
  { x: 5, z: 91, long: 13, wide: 4 },
  { x: -3, z: 69, long: 14, wide: 4.4 },
  { x: 7, z: 46, long: 14, wide: 4 },
  { x: 0, z: 25, long: 12, wide: 4.4 },
  { x: -34, z: 80, long: 26, wide: 6 },
  { x: 36, z: 62, long: 30, wide: 6 },
  { x: -30, z: 20, long: 22, wide: 5 },
  { x: 30, z: 122, long: 22, wide: 5 }
].map((bar) => ({ ...bar, x: bar.x + lane(bar.z) }));
const barHeight = 0.42;

const ease = (value: number) => {
  const held = Math.min(1, Math.max(0, value));
  return held * held * (3 - 2 * held);
};

/** Height of the sand. Drawing and walking both use this, so what looks dry is dry. */
export function groundAt(x: number, z: number) {
  let height = 0;
  bars.forEach((bar) => {
    const edge = 1 + 0.16 * Math.sin(z * 0.41 + bar.x) + 0.1 * Math.sin(z * 0.93 + bar.z);
    const reach = Math.hypot((x - bar.x - 0.32 * (z - bar.z)) / (bar.wide * edge), (z - bar.z) / bar.long);
    height = Math.max(height, barHeight * ease((1 - reach) / 0.55));
  });
  return sand + height + 0.03 * Math.sin(x * 0.7 + z * 0.23) * Math.sin(z * 0.31 - x * 0.11);
}

export const spots: Record<SpotId, { position: Place; label: string }> = {
  mast: { position: along(-9, 0.75, 40), label: "Take the antenna" },
  cell: { position: along(11, 0.5, 80), label: "Take the power cell" },
  memory: { position: along(-14, 0.45, 128), label: "Hold to pull it free" },
  drum: { position: along(-7.8, 0.55, 58), label: "Hold to lift the mail drum" },
  hatch: { position: [2.6, 1.2, 8.6], label: "Climb aboard" }
};

export const pieceOrder: PieceId[] = ["mast", "cell", "memory"];

/** Round things nobody can walk through: where, and how wide. */
export const obstacles = [
  { x: -10.6, z: 40.6, r: 1.3 },
  { x: 12.4, z: 81, r: 1.1 },
  { x: -15.2, z: 129.4, r: 1 }
].map((thing) => ({ ...thing, x: thing.x + lane(thing.z) }));
export const shipBody = { halfX: 3.1, z0: -7, z1: 7.2 };
/** Ship origin height when its skids stand on the sand. */
export const shipRest = 2.08 + sand;

/** How far anyone may stray. */
export const bounds = { x0: -46, x1: 84, z0: -24, z1: 150 };
export const runLength = spots.memory.position[2] - spots.hatch.position[2];
