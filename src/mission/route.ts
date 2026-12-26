import { body } from "./character";
import { platformTop, spots, type Box, type SpotId } from "./level";
import { activeSolids, guideSpot, padDistance, type MissionState } from "./mission";

type Place = readonly [number, number, number];

/** The walkable places on the station. Heights are at the feet. */
const places = {
  tieDown: [-28, 0, 4],
  boarding: [-28.4, 0, 0],
  padGate: [-26.6, 0, 0],
  bridgeEnd: [-9, 0, 0],
  stairTop: [-6.6, 0, -1.2],
  stairFoot: [-6.6, -6, -7.4],
  hallCorner: [-4, -6, -7.4],
  hallMiddle: [4.5, -6, 0],
  breaker: [-2, -6, 7.8],
  pumpA: [2, -6, -4.2],
  pumpB: [9.2, -6, -4],
  pumpC: [8, -6, 3.2],
  doorOut: [-5.6, 0, 0],
  room: [-2, 0, 0],
  roomMiddle: [4, 0, 0],
  log: [2, 0, -4.2],
  letters: [-1, 0, 4.2],
  ladderFoot: [6.9, 0, 0],
  roof: [8.7, 4.3, 0],
  roofCorner: [8.7, 4.3, 2],
  roofMiddle: [3.5, 4.3, 2],
  mastFoot: [1.9, 4.3, 0],
  dish: [-1.8, platformTop, 0]
} satisfies Record<string, Place>;

type PlaceId = keyof typeof places;

/** Joined places, and what to call the way through when it is worth naming. */
const links: [PlaceId, PlaceId][] = [
  ["tieDown", "boarding"],
  ["tieDown", "padGate"],
  ["boarding", "padGate"],
  ["padGate", "bridgeEnd"],
  ["bridgeEnd", "stairTop"],
  ["bridgeEnd", "doorOut"],
  ["stairTop", "doorOut"],
  ["stairTop", "stairFoot"],
  ["stairFoot", "hallCorner"],
  ["hallCorner", "hallMiddle"],
  ["hallCorner", "breaker"],
  ["hallCorner", "pumpA"],
  ["hallMiddle", "breaker"],
  ["hallMiddle", "pumpA"],
  ["hallMiddle", "pumpB"],
  ["hallMiddle", "pumpC"],
  ["pumpA", "pumpB"],
  ["doorOut", "room"],
  ["room", "roomMiddle"],
  ["room", "log"],
  ["room", "letters"],
  ["roomMiddle", "log"],
  ["roomMiddle", "letters"],
  ["roomMiddle", "ladderFoot"],
  ["ladderFoot", "roof"],
  ["roof", "roofCorner"],
  ["roofCorner", "roofMiddle"],
  ["roofMiddle", "mastFoot"],
  ["mastFoot", "dish"]
];

const names: Partial<Record<PlaceId, string>> = {
  padGate: "Bridge",
  bridgeEnd: "Bridge",
  stairTop: "Stairs",
  stairFoot: "Stairs",
  hallCorner: "Pump hall",
  hallMiddle: "Pump hall",
  doorOut: "Control room",
  room: "Control room",
  roomMiddle: "Control room",
  ladderFoot: "Ladder",
  roof: "Roof",
  roofCorner: "Roof",
  roofMiddle: "Roof",
  mastFoot: "Mast ladder"
};

const goals: Record<SpotId, { place: PlaceId; name: string }> = {
  clamp: { place: "tieDown", name: "Tie-down" },
  ship: { place: "boarding", name: "Godwit" },
  breaker: { place: "breaker", name: "Breaker" },
  pumpA: { place: "pumpA", name: "Pump A" },
  pumpB: { place: "pumpB", name: "Pump B" },
  pumpC: { place: "pumpC", name: "Pump C" },
  log: { place: "log", name: "Crew log" },
  letters: { place: "letters", name: "Letters" },
  dish: { place: "dish", name: "Dish crank" }
};

/** Stairs and ladders: in between the two ends, only the ends count. */
const climbs: { ends: [PlaceId, PlaceId]; min: Place; max: Place }[] = [
  { ends: ["stairTop", "stairFoot"], min: [-7.6, -5.9, -6.9], max: [-5.6, -0.1, -1.6] },
  { ends: ["ladderFoot", "roof"], min: [6.3, 0.1, -0.9], max: [7.8, 4.29, 0.9] },
  { ends: ["mastFoot", "dish"], min: [0.9, 4.4, -0.8], max: [2.1, platformTop - 0.01, 0.8] }
];

const ids = Object.keys(places) as PlaceId[];
const apart = (a: Place, b: Place) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Distance from every place to the goal, along the links. */
function distancesTo(goal: PlaceId) {
  const distances = new Map<PlaceId, number>([[goal, 0]]);
  const next = new Map<PlaceId, PlaceId>();
  const open = [goal];
  while (open.length) {
    const here = open.shift()!;
    links.forEach(([a, b]) => {
      const there = a === here ? b : b === here ? a : null;
      if (!there) return;
      const total = distances.get(here)! + apart(places[here], places[there]);
      if (total >= (distances.get(there) ?? Infinity)) return;
      distances.set(there, total);
      next.set(there, here);
      open.push(there);
    });
  }
  return { distances, next };
}

const routes = new Map<PlaceId, ReturnType<typeof distancesTo>>();

/** True if someone could walk straight there without a wall, a rail or a hole in the floor between. */
function clear(from: Place, to: Place, solids: readonly Box[]) {
  if (Math.abs(from[1] - to[1]) > 0.9) return false;
  const steps = Math.ceil(apart(from, to) / 0.4);
  for (let step = 1; step < steps; step += 1) {
    const share = step / steps;
    const x = from[0] + (to[0] - from[0]) * share;
    const y = from[1] + (to[1] - from[1]) * share + 0.7;
    const z = from[2] + (to[2] - from[2]) * share;
    if (solids.some(({ min, max }) => x > min[0] - 0.2 && x < max[0] + 0.2 && z > min[2] - 0.2 && z < max[2] + 0.2 && y > min[1] && y < max[1])) return false;
    // The bridge counts as whole even after its middle has gone, because the way out is over the gap.
    const onBridge = x > -26.5 && x < -7.5 && Math.abs(z) < 1.6;
    if (!onBridge && !solids.some(({ min, max }) => x > min[0] && x < max[0] && z > min[2] && z < max[2] && Math.abs(y - 0.7 - max[1]) < 0.5)) return false;
  }
  return true;
}

export interface Waypoint {
  /** Where to draw the marker. */
  x: number;
  y: number;
  z: number;
  name: string;
}

const pad: Place = [-34, 0, 0];

/** The next place to head for on the way to the current goal: a door, a ladder, or the thing itself. */
export function waypoint(state: MissionState): Waypoint | null {
  if (state.phase === "approach") {
    return padDistance(state) > 25 ? { x: pad[0], y: pad[1] + 3, z: pad[2], name: "Landing pad" } : null;
  }
  const spot = guideSpot(state);
  if (!spot) return null;
  const goal = goals[spot];
  if (!routes.has(goal.place)) routes.set(goal.place, distancesTo(goal.place));
  const { distances, next } = routes.get(goal.place)!;
  const { character } = state;
  const here: Place = [character.x, character.y, character.z];
  const solids = activeSolids(state);

  let best: PlaceId | null = null;
  let bestTotal = Infinity;
  const look = (mustSee: boolean) =>
    ids.forEach((id) => {
      const total = apart(here, places[id]) + (distances.get(id) ?? Infinity) + (mustSee ? 0 : Math.abs(here[1] - places[id][1]) * 4);
      if (total < bestTotal && (!mustSee || clear(here, places[id], solids))) {
        best = id;
        bestTotal = total;
      }
    });
  const climb = climbs.find(({ min, max }) => here.every((value, axis) => value > min[axis] && value < max[axis]));
  if (climb) {
    const [a, b] = climb.ends;
    const total = (id: PlaceId) => apart(here, places[id]) + (distances.get(id) ?? Infinity);
    best = total(a) < total(b) ? a : b;
  }
  if (!best) look(true);
  if (!best) look(false);
  if (!best) return null;
  let target: PlaceId = best;
  // Standing at a place, or already on the way from it, means looking to the one after it.
  if (target !== goal.place) {
    const [fromX, fromY, fromZ] = places[target];
    const [toX, , toZ] = places[next.get(target)!];
    const long = Math.hypot(toX - fromX, toZ - fromZ);
    const [wayX, wayZ] = [(toX - fromX) / long, (toZ - fromZ) / long];
    const along = (here[0] - fromX) * wayX + (here[2] - fromZ) * wayZ;
    const aside = Math.abs((here[0] - fromX) * wayZ - (here[2] - fromZ) * wayX);
    if (Math.abs(here[1] - fromY) < 1 && aside < 1.2 && along > -1.2 && along < long) target = next.get(target)!;
  }
  if (target === goal.place) {
    const [x, y, z] = spots[spot].position;
    return { x, y: y + 0.6, z, name: goal.name };
  }
  const [x, y, z] = places[target];
  return { x, y: y + body.eye - 0.1, z, name: names[target] ?? goal.name };
}
