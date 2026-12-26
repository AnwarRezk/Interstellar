/** Places in the mission. The rings lie flat at y = 0, and Saturn is far away to the left. One unit is about a metre close by. */
export interface Place {
  x: number;
  y: number;
  z: number;
}

export const start: Place = { x: 0, y: 1750, z: 6000 };
/** Where the way down meets the rings. The ice is kept clear here. */
export const entry: Place = { x: 0, y: 0, z: 0 };
export const relay: Place = { x: -1500, y: 0, z: -3900 };
export const hole: Place = { x: 600, y: 5300, z: -11300 };
/** The narrowest part of the wormhole. */
export const throat = 420;

/** The ship waits here while it lends the relay its power. */
export const berth: Place = { x: relay.x + 16, y: relay.y + 3, z: relay.z + 74 };

/** The small moon that keeps the gap open. */
export const moonlet = { x: relay.x - 420, y: -30, z: relay.z - 520, size: 290 };

export const gapRadius = 560;
const entryRadius = 260;

export const away = (from: Place, to: Place) => Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);

/** The lamps that lead from the relay up to the wormhole. */
export const lampCount = 16;
export const lamps: Place[] = Array.from({ length: lampCount }, (_, index) => {
  const share = (index + 1) / (lampCount + 1);
  // They leave the relay steeply, clear of the ice, and bend over towards the wormhole.
  const bend = Math.sin(share * Math.PI) * 170;
  return {
    x: relay.x + (hole.x - relay.x) * share,
    y: relay.y + (hole.y - relay.y) * share + bend,
    z: relay.z + (hole.z - relay.z) * share
  };
});

export interface Chunk extends Place {
  size: number;
  /** A number of its own from 0 to 1, for its shape and how it turns. */
  own: number;
}

const cellSize = 170;
const perCell = 4;
const hash = (x: number, z: number, salt: number) => Math.abs(Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453) % 1;

const cells = new Map<string, Chunk[]>();
/** The ice in one square of the rings. It is always the same, so it needs no storing. */
function chunksIn(cellX: number, cellZ: number): Chunk[] {
  const key = `${cellX},${cellZ}`;
  const known = cells.get(key);
  if (known) return known;
  const made = Array.from({ length: perCell }, (_, index) => {
    const pick = (salt: number) => hash(cellX, cellZ, index * 7 + salt);
    // Many small pieces, and a few as big as a house.
    const size = 3 + 9 * pick(1) + 34 * pick(2) ** 7;
    return { x: (cellX + pick(3)) * cellSize, y: (pick(4) - 0.5) * 190, z: (cellZ + pick(5)) * cellSize, size, own: pick(6) };
  }).filter((chunk) => Math.hypot(chunk.x - relay.x, chunk.z - relay.z) > gapRadius && Math.hypot(chunk.x - entry.x, chunk.z - entry.z) > entryRadius);
  if (cells.size > 4000) cells.clear();
  cells.set(key, made);
  return made;
}

/** Every piece of ice in the squares that lie within `reach` of a place. */
export function chunksAround(x: number, z: number, reach: number): Chunk[] {
  const found: Chunk[] = [];
  const [x0, x1] = [Math.floor((x - reach) / cellSize), Math.floor((x + reach) / cellSize)];
  const [z0, z1] = [Math.floor((z - reach) / cellSize), Math.floor((z + reach) / cellSize)];
  for (let cellX = x0; cellX <= x1; cellX += 1) for (let cellZ = z0; cellZ <= z1; cellZ += 1) found.push(...chunksIn(cellX, cellZ));
  return found;
}
