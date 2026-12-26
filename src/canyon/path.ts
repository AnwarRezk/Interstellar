import type { Box, Ladder } from "../mission/level";

/**
 * The ice canyon, in metres. It runs north (-z) and south, about 66 wide at the rim and 110 deep.
 * The rim is at y = 0. The way down starts on the east side (x = 0), crosses to the west side by a bridge,
 * and ends on the canyon floor.
 */
export type Vec = readonly [number, number, number];

const box = (id: string, look: Box["look"], x: readonly [number, number], y: readonly [number, number], z: readonly [number, number]): Box => ({
  id,
  look,
  min: [x[0], y[0], z[0]],
  max: [x[1], y[1], z[1]]
});

export const floorY = -110;
export const roomFloor = -117.2;
export const roomTop = -114;
/** Ship origin height when its skids touch the ice. */
export const shipAt = { x: 17, y: 2.08, z: 14 };

/** The three long flights of steps the keeper cut. `inner` is the wall side. */
export const flights = [
  { id: "a", outer: -4, inner: 0, from: { z: 4, y: 0 }, to: { z: -52, y: -22 } },
  { id: "b", outer: -8, inner: -4, from: { z: -53, y: -32 }, to: { z: 2, y: -46 } },
  { id: "c", outer: -58, inner: -62, from: { z: 1, y: -46 }, to: { z: -46, y: -66 } }
] as const;

const intoWall = 9;
const thick = 2.6;

function cutSteps({ id, outer, inner, from, to }: (typeof flights)[number]): Box[] {
  const long = Math.abs(to.z - from.z);
  const count = Math.round(long / 0.55);
  const way = Math.sign(to.z - from.z);
  const x: [number, number] = outer < inner ? [outer, inner + intoWall] : [inner - intoWall, outer];
  return Array.from({ length: count }, (_, index) => {
    const [near, far] = [from.z + (way * long * index) / count, from.z + (way * long * (index + 1)) / count];
    const top = from.y + ((to.y - from.y) * (index + 1)) / count;
    return box(`steps-${id}-${index}`, "step", x, [top - thick, top], [Math.min(near, far), Math.max(near, far)]);
  });
}

/** A rope along the open side. The wall that stops people is taller than the rope that shows it. */
function ropeBeside({ id, outer, from, to }: (typeof flights)[number]): Box[] {
  const pieces = 14;
  const side: [number, number] = id === "c" ? [outer, outer + 0.1] : [outer - 0.1, outer];
  return Array.from({ length: pieces }, (_, index) => {
    const at = (share: number) => ({ z: from.z + (to.z - from.z) * share, y: from.y + (to.y - from.y) * share });
    const [near, far] = [at(index / pieces), at((index + 1) / pieces)];
    return box(`rope-${id}-${index}`, "unseen", side, [Math.min(near.y, far.y) - 1, Math.max(near.y, far.y) + 3], [Math.min(near.z, far.z), Math.max(near.z, far.z)]);
  });
}

const wall = (id: string, x: readonly [number, number], y: readonly [number, number], z: readonly [number, number]) => box(id, "unseen", x, y, z);
const ice = (id: string, x: readonly [number, number], y: readonly [number, number], z: readonly [number, number]) => box(id, "deck", x, y, z);

export const bridge = { y: -46, z0: 5, z1: 8, from: -8, to: -58, gapFrom: -31.8, gapTo: -35 };
export const slabY = -49;
export const hatch = { x0: -41.2, x1: -40, z0: -184.8, z1: -183.2 };
export const room = { x0: -49, x1: -40, z0: -190, z1: -178 };
/** Where the keeper sleeps: a room of its own, through a short passage. Three pods stand against its far wall. */
export const sleepRoom = { x0: -49, x1: -40, z0: -174, z1: -166 };
export const passage = { x0: -43.3, x1: -41.3 };
export const pods = { xs: [-46.9, -44.5, -42.1], sleeper: 1, front: -167.1 };
/** The part of the base that stands out of the ice: long huts lying north and south, sunk to their windows. */
export const huts = [
  { x: -45.8, z0: -190.5, z1: -179, radius: 2.7 },
  { x: -46, z0: -175.5, z1: -161, radius: 2.7 },
  { x: -32.6, z0: -178, z1: -158, radius: 3.1 }
];
export const lift = { x: -40, z: -200, half: 1.8 };

export const solids: Box[] = [
  // The rim, and the edges of the part that can be walked on
  wall("rim", [0, 60], [-6, 0], [-40, 60]),
  wall("rim-edge-n", [-0.1, 0], [0, 4], [-20, 4.2]),
  wall("rim-edge-s", [-0.1, 0], [0, 4], [9.8, 40]),
  wall("rim-north", [0, 40], [0, 4], [-16, -15.9]),
  wall("rim-south", [0, 40], [0, 4], [35.9, 36]),
  wall("rim-east", [35.9, 36], [0, 4], [-16, 36]),
  wall("ship-hull", [shipAt.x - 2.2, shipAt.x + 2.2], [0, 4], [shipAt.z - 5.8, shipAt.z + 6.6]),

  // First flight, down to the first heater
  ice("top-step", [-4, 6], [-thick, 0], [4, 10]),
  wall("top-step-west", [-4.1, -4], [0, 3], [4, 10]),
  wall("top-step-south", [-4, 0], [0, 3], [9.9, 10]),
  ...flights.flatMap(cutSteps),
  ...flights.flatMap(ropeBeside),
  wall("wall-a", [0, 0.5], [-25, 4], [-62, 4]),
  ice("shelf-1", [-4, intoWall], [-22 - thick, -22], [-62, -52]),
  wall("shelf-1-north", [-4, 0], [-22, -19], [-62.1, -62]),
  wall("shelf-1-rope-a", [-4.1, -4], [-22, -19], [-62, -58.1]),
  wall("shelf-1-rope-b", [-4.1, -4], [-22, -19], [-56.3, -52]),

  // Ladder, second flight, and the shelf where the bridge starts
  wall("wall-b", [-4, -3.5], [-49, -24.6], [-62, 12]),
  ice("shelf-2", [-8, intoWall], [-32 - thick, -32], [-62, -53]),
  wall("shelf-2-west", [-8.1, -8], [-32, -29], [-62, -53]),
  wall("shelf-2-north", [-8, -4], [-32, -29], [-62.1, -62]),
  ice("shelf-3", [-8, intoWall], [-46 - thick, -46], [2, 11]),
  wall("shelf-3-west-a", [-8.1, -8], [-46, -43], [2, 5]),
  wall("shelf-3-west-b", [-8.1, -8], [-46, -43], [8, 11]),
  wall("shelf-3-south", [-8, -4], [-46, -43], [11, 11.1]),

  // The bridge, its gap, and the ledge under the gap
  ice("bridge-east", [bridge.gapFrom, bridge.from], [-47.8, bridge.y], [bridge.z0, bridge.z1]),
  ice("bridge-west", [bridge.to, bridge.gapTo], [-47.8, bridge.y], [bridge.z0, bridge.z1]),
  wall("bridge-rope-n", [bridge.to, bridge.from], [slabY, -42], [bridge.z0 - 0.1, bridge.z0]),
  wall("bridge-rope-s-east", [bridge.gapFrom, bridge.from], [slabY, -42], [bridge.z1, bridge.z1 + 0.1]),
  wall("bridge-rope-s-gap", [bridge.gapTo, bridge.gapFrom], [-46.2, -42], [bridge.z1, bridge.z1 + 0.1]),
  wall("bridge-rope-s-west", [bridge.to, -38], [slabY, -42], [bridge.z1, bridge.z1 + 0.1]),
  ice("slab", [-38, -30], [-51, slabY], [4.6, 10]),
  wall("slab-south", [-38, -30], [slabY, -42], [9.9, 10]),
  wall("slab-east", [-31.8, -31.7], [slabY, -46], [4.6, 10]),
  wall("slab-south-east", [-31.8, -31.7], [slabY, -42], [8, 10]),
  ice("side-step", [-38, -35], [-49, bridge.y], [8, 10]),
  wall("side-step-west", [-38.1, -38], [-46, -42], [8, 10]),

  // West side: second heater and the third flight
  ice("shelf-4", [-62 - intoWall, -58], [-46 - thick, -46], [1, 12]),
  wall("shelf-4-east-a", [-58, -57.9], [-46, -43], [1, 5]),
  wall("shelf-4-east-b", [-58, -57.9], [-46, -43], [8, 12]),
  wall("shelf-4-south", [-62, -58], [-46, -43], [12, 12.1]),
  wall("wall-c", [-62.5, -62], [-70, -40], [-56, 12]),
  ice("shelf-5", [-62 - intoWall, -58], [-66 - thick, -66], [-56, -46]),
  wall("shelf-5-east", [-58, -57.9], [-66, -63], [-56, -46]),
  wall("shelf-5-north", [-62, -58], [-66, -63], [-56.1, -56]),

  // The canyon floor, with the hatch cut out of it. It is as thick as the shaft is long.
  wall("floor-south", [-52, -28], [roomTop, floorY], [hatch.z1, -128]),
  wall("floor-north", [-52, -28], [roomTop, floorY], [-216, hatch.z0]),
  wall("floor-west", [-52, hatch.x0], [roomTop, floorY], [hatch.z0, hatch.z1]),
  wall("floor-east", [hatch.x1, -28], [roomTop, floorY], [hatch.z0, hatch.z1]),
  wall("floor-wall-west", [-49.5, -49], [floorY, -104], [-216, -128]),
  wall("floor-wall-east", [-31, -30.5], [floorY, -104], [-216, -128]),
  wall("floor-end-south", [-49, -31], [floorY, -104], [-136, -135.5]),
  wall("floor-end-north", [-49, -31], [floorY, -104], [-208, -207.5]),
  ...huts.map(({ x, z0, z1, radius }, index) => wall(`hut-${index}`, [x - radius, x + radius], [floorY, floorY + 4], [z0, z1])),
  wall("mast", [-35.6, -34.4], [floorY, -100], [-186.6, -185.4]),

  // Relay Five
  wall("room-floor", [room.x0, room.x1 + 1], [roomFloor - 0.4, roomFloor], [room.z0, room.z1]),
  wall("room-west", [room.x0 - 0.3, room.x0], [roomFloor, roomTop], [room.z0, room.z1]),
  wall("room-east", [room.x1, room.x1 + 0.3], [roomFloor, roomTop], [room.z0, room.z1]),
  wall("room-north", [room.x0, room.x1], [roomFloor, roomTop], [room.z0 - 0.3, room.z0]),
  wall("room-south-w", [room.x0, passage.x0], [roomFloor, roomTop], [room.z1, sleepRoom.z0]),
  wall("room-south-e", [passage.x1, room.x1], [roomFloor, roomTop], [room.z1, sleepRoom.z0]),
  wall("sleep-floor", [sleepRoom.x0, sleepRoom.x1], [roomFloor - 0.4, roomFloor], [room.z1, sleepRoom.z1]),
  wall("sleep-west", [sleepRoom.x0 - 0.3, sleepRoom.x0], [roomFloor, roomTop], [sleepRoom.z0, sleepRoom.z1]),
  wall("sleep-east", [sleepRoom.x1, sleepRoom.x1 + 0.3], [roomFloor, roomTop], [sleepRoom.z0, sleepRoom.z1]),
  wall("sleep-pods", [sleepRoom.x0, sleepRoom.x1], [roomFloor, roomTop], [pods.front - 0.75, sleepRoom.z1]),
  wall("sleep-bunk", [sleepRoom.x0, sleepRoom.x0 + 1], [roomFloor, roomFloor + 0.7], [-173.6, -171.4]),
  wall("sleep-table", [-41, sleepRoom.x1], [roomFloor, roomFloor + 0.8], [-172.4, -170.6]),
  wall("relay-cabinet", [room.x0, room.x0 + 0.9], [roomFloor, roomFloor + 2.2], [-186.2, -181.8]),
  wall("relay-desk", [-46, -43.4], [roomFloor, roomFloor + 0.85], [room.z0, room.z0 + 0.9])
];

/** Shut until the relay has power and the log has been read. */
export const sleepDoor = wall("sleep-door", [passage.x0, passage.x1], [roomFloor, roomTop], [room.z1, room.z1 + 0.3]);

export const ladders: Ladder[] = [
  { min: [-5, -32, -58], max: [-4, -21.4, -56.4], facing: 1 },
  { min: [-35, slabY, 8.3], max: [-34, -45.4, 9.7], facing: -1 },
  { min: [hatch.x0, roomFloor, hatch.z0], max: [hatch.x1, floorY + 0.6, hatch.z1], facing: 1 }
];

/** Only what is near the player matters, and the steps alone are hundreds of boxes. */
export function solidsNear(x: number, y: number, z: number) {
  const reach = 3;
  return solids.filter(
    ({ min, max }) => x > min[0] - reach && x < max[0] + reach && z > min[2] - reach && z < max[2] + reach && y > min[1] - 14 && y < max[1] + 14
  );
}

export type HeaterId = "heater1" | "heater2" | "heater3";
export type SpotId = "battery" | HeaterId | "panel" | "sockets" | "log" | "glass" | "unlock" | "send" | "lift";

export const heaterIds: HeaterId[] = ["heater1", "heater2", "heater3"];

export const spots: Record<SpotId, { position: Vec; label: string }> = {
  battery: { position: [shipAt.x - 2.3, 1.25, shipAt.z], label: "Take the battery" },
  heater1: { position: [-1, -21.1, -60.6], label: "Give the heater a cell" },
  heater2: { position: [-60.9, -45.1, 10.6], label: "Give the heater a cell" },
  heater3: { position: [-46.8, floorY + 0.9, -148], label: "Give the heater a cell" },
  panel: { position: [room.x0 + 1, roomFloor + 1.3, -184], label: "Hold to thaw the relay" },
  sockets: { position: [room.x0 + 1, roomFloor + 1.3, -184], label: "Hold to give it three cells" },
  log: { position: [-44.7, roomFloor + 1.1, room.z0 + 0.8], label: "Read the keeper's log" },
  glass: { position: [pods.xs[pods.sleeper], roomFloor + 1.45, pods.front], label: "Hold to clear the glass" },
  unlock: { position: [pods.xs[pods.sleeper], roomFloor + 1.45, pods.front], label: "Hold to unlock the pod" },
  send: { position: [-44.7, roomFloor + 1.1, room.z0 + 0.8], label: "Hold to send the log" },
  lift: { position: [lift.x + 0.9, floorY + 1.2, lift.z], label: "Ride the lift" }
};

/** The frozen waterfall, from the last shelf down to the floor. */
const chuteBends: Vec[] = [
  [-60, -65.8, -52.5],
  [-60, -66.6, -57],
  [-57.5, -72, -67],
  [-51, -80, -81],
  [-43, -89, -95],
  [-38.5, -98, -109],
  [-39, -105.5, -122],
  [-40, -109.4, -133],
  [-40, floorY, -141]
];

/** A point on the smooth curve through the bends. `share` runs from 0 to 1. */
export function chuteAt(share: number): Vec {
  const spans = chuteBends.length - 1;
  const along = Math.min(0.9999, Math.max(0, share)) * spans;
  const index = Math.floor(along);
  const t = along - index;
  const at = (offset: number) => chuteBends[Math.min(spans, Math.max(0, index + offset))];
  const [a, b, c, d] = [at(-1), at(0), at(1), at(2)];
  return [0, 1, 2].map((axis) => {
    const [p, q, r, s] = [a[axis], b[axis], c[axis], d[axis]];
    return 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t * t * t);
  }) as unknown as Vec;
}

/** Length of the chute, measured once in small pieces. */
export const chuteLength = Array.from({ length: 200 }, (_, index) => {
  const [a, b] = [chuteAt(index / 200), chuteAt((index + 1) / 200)];
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}).reduce((sum, piece) => sum + piece, 0);

/** The way down, in order. The marker always shows the first one not reached yet. `near` is how close counts as there. */
export const stops: { at: Vec; name: string; near?: number }[] = [
  { at: [-2.2, 0, 6.5], name: "Way down", near: 1.1 },
  { at: [-2, -22, -55], name: "First heater" },
  { at: [-4.7, -22, -57.2], name: "Ladder", near: 1.2 },
  { at: [-6, -32, -54], name: "Steps down" },
  { at: [-6.4, -46, 6.5], name: "Ice bridge", near: 1.2 },
  { at: [-30, -46, 6.5], name: "Gap" },
  { at: [-60, -46, 6], name: "Second heater" },
  { at: [-60, -66, -51], name: "Frozen fall" },
  { at: [-41, floorY, -147], name: "Third heater" },
  { at: [-40.6, floorY, -183.9], name: "Hatch" }
];

/** The way the keeper walks once awake: out of the pod, along the passage, up the ladder and into the lift. */
export const keeperPath: Vec[] = [
  [pods.xs[pods.sleeper], roomFloor, -166.6],
  [-43.7, roomFloor, -168.3],
  [-42.3, roomFloor, -172],
  [-42.3, roomFloor, -180],
  [-40.7, roomFloor, -183.6],
  [-40.5, roomFloor, -184],
  [-40.5, floorY, -184],
  [-41.6, floorY, -186.5],
  [-41, floorY, -196],
  [lift.x - 1.2, floorY, lift.z - 0.95]
];

/** Whether someone is on the ledge under the gap. */
export const onSlab = (x: number, y: number, z: number) => y < bridge.y - 1 && y > slabY - 1 && z > 0 && x > -39 && x < -29;
