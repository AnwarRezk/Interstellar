import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { controlRoom, platformTop, solids, type Box } from "./level";

export type Part = "hull" | "room" | "deck" | "machine" | "door" | "step" | "rail" | "steel" | "dark" | "stripe" | "glass" | "screen";

type Vec = readonly [number, number, number];

/** Collects simple shapes and joins them, so the whole station draws in a handful of calls. */
class Pile {
  private parts = new Map<Part, THREE.BufferGeometry[]>();

  add(part: Part, geometry: THREE.BufferGeometry) {
    const plain = geometry.index ? geometry.toNonIndexed() : geometry;
    plain.deleteAttribute("uv");
    this.parts.set(part, [...(this.parts.get(part) ?? []), plain]);
  }

  box(part: Part, min: Vec, max: Vec) {
    const geometry = new THREE.BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
    this.add(part, geometry.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2));
  }

  /** A round bar between two points. */
  bar(part: Part, from: Vec, to: Vec, radius: number, sides = 8) {
    const start = new THREE.Vector3(...from);
    const along = new THREE.Vector3(...to).sub(start);
    const geometry = new THREE.CylinderGeometry(radius, radius, along.length(), sides);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize()));
    start.addScaledVector(along, 0.5);
    this.add(part, geometry.translate(start.x, start.y, start.z));
  }

  path(part: Part, points: Vec[], radius: number, sides = 8) {
    points.slice(1).forEach((point, index) => this.bar(part, points[index], point, radius, sides));
    points.slice(1, -1).forEach((point) => this.add(part, new THREE.SphereGeometry(radius * 1.12, sides, 6).translate(...point)));
  }

  join() {
    return [...this.parts].map(([part, list]) => ({ part, geometry: mergeGeometries(list)! }));
  }
}

function rail(pile: Pile, solid: Box) {
  const [x0, y0, z0] = solid.min;
  const [x1, , z1] = solid.max;
  const alongX = x1 - x0 > z1 - z0;
  const length = alongX ? x1 - x0 : z1 - z0;
  const at = (share: number, height: number): Vec =>
    alongX ? [x0 + length * share, y0 + height, (z0 + z1) / 2] : [(x0 + x1) / 2, y0 + height, z0 + length * share];
  pile.bar("rail", at(0, 1.05), at(1, 1.05), 0.032);
  pile.bar("rail", at(0, 0.58), at(1, 0.58), 0.02);
  const posts = Math.max(1, Math.round(length / 1.7));
  for (let index = 0; index <= posts; index += 1) {
    const share = Math.min(1 - 0.03 / length, Math.max(0.03 / length, index / posts));
    pile.bar("rail", at(share, 0), at(share, 1.05), 0.028);
  }
  // Kick plate along the bottom.
  const thick = 0.012;
  pile.box("rail", alongX ? [x0, y0, (z0 + z1) / 2 - thick] : [(x0 + x1) / 2 - thick, y0, z0], alongX ? [x1, y0 + 0.11, (z0 + z1) / 2 + thick] : [(x0 + x1) / 2 + thick, y0 + 0.11, z1]);
}

function drawSolids(pile: Pile, list: Box[]) {
  list.forEach((solid) => {
    if (solid.look === "unseen" || solid.id === "mast") return;
    if (solid.look === "rail") rail(pile, solid);
    else pile.box(solid.id.startsWith("room-wall") ? "room" : solid.look, solid.min, solid.max);
  });
}

/** Two I-beams with a zigzag between them, under a bridge span. */
function truss(pile: Pile, x0: number, x1: number) {
  [-1.35, 1.35].forEach((z) => {
    pile.box("steel", [x0, -0.42, z - 0.1], [x1, -0.3, z + 0.1]);
    pile.box("steel", [x0, -1.15, z - 0.07], [x1, -1.05, z + 0.07]);
    const bays = Math.max(1, Math.round((x1 - x0) / 1.2));
    for (let index = 0; index < bays; index += 1) {
      const a = x0 + ((x1 - x0) * index) / bays;
      const b = x0 + ((x1 - x0) * (index + 1)) / bays;
      pile.bar("steel", index % 2 ? [a, -0.42, z] : [a, -1.1, z], index % 2 ? [b, -1.1, z] : [b, -0.42, z], 0.045, 6);
    }
  });
}

function lampPost(pile: Pile, x: number, z: number, height: number, armX: number, armZ: number) {
  pile.bar("steel", [x, 0, z], [x, height + 0.35, z], 0.055);
  pile.bar("steel", [x, height + 0.3, z], [x + armX, height + 0.3, z + armZ], 0.04);
  pile.box("steel", [x - 0.14, 0, z - 0.14], [x + 0.14, 0.03, z + 0.14]);
}

/** A caged lamp body hanging just above a light. */
function lampHead(pile: Pile, [x, y, z]: Vec) {
  pile.add("dark", new THREE.CylinderGeometry(0.1, 0.2, 0.16, 12).translate(x, y + 0.2, z));
  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2;
    const cx = x + Math.cos(angle) * 0.17;
    const cz = z + Math.sin(angle) * 0.17;
    pile.bar("dark", [cx, y + 0.14, cz], [cx, y - 0.16, cz], 0.009, 5);
  }
  pile.add("dark", new THREE.TorusGeometry(0.17, 0.01, 5, 16).rotateX(Math.PI / 2).translate(x, y - 0.16, z));
}

function floats(pile: Pile) {
  const float = (x: number, z0: number, z1: number, radius: number) => {
    const shape = new THREE.CylinderGeometry(radius, radius, z1 - z0, 28).rotateX(Math.PI / 2);
    pile.add("hull", shape.translate(x, -1.75, (z0 + z1) / 2));
    [z0, z1].forEach((z) => pile.add("hull", new THREE.SphereGeometry(radius, 28, 12).scale(1, 1, 0.45).translate(x, -1.75, z)));
    for (let z = z0 + 1.2; z < z1; z += 2.4) {
      pile.add("steel", new THREE.TorusGeometry(radius + 0.03, 0.06, 6, 28).translate(x, -1.75, z));
      pile.box("steel", [x - 0.3, -0.9, z - 0.12], [x + 0.3, -0.45, z + 0.12]);
    }
  };
  [-39.4, -34, -28.6].forEach((x) => float(x, -7.4, 7.4, 1.05));
  for (let z = -7; z <= 7; z += 2.8) pile.box("steel", [-42, -0.75, z - 0.12], [-26, -0.48, z + 0.12]);
  // Fenders along the edge of the pad and the hall.
  for (let z = -7; z <= 7.1; z += 2) {
    pile.add("dark", new THREE.TorusGeometry(0.42, 0.17, 8, 18).rotateY(Math.PI / 2).translate(-42.16, -0.85, z));
  }
  for (let x = -7; x <= 13.1; x += 2) {
    [-9.48, 9.48].forEach((z) => pile.add("dark", new THREE.TorusGeometry(0.42, 0.17, 8, 18).translate(x, -0.95, z)));
  }
}

function room(pile: Pile) {
  const { x0, x1, z0, z1 } = controlRoom;
  // Ribs and corner posts on the outside.
  for (let x = x0; x <= x1 + 0.01; x += 2) {
    [z0 - 0.36, z1 + 0.36].forEach((z) => pile.box("steel", [x - 0.05, 0, z - 0.06], [x + 0.05, 4, z + 0.06]));
  }
  [-6.3, -3.4, 3.4, 6.3].forEach((z) => pile.box("steel", [-4.42, 0, z - 0.05], [-4.3, 4, z + 0.05]));
  pile.box("steel", [-4.46, 3.86, -6.46], [9.9, 4.02, -6.3]);
  pile.box("steel", [-4.46, 3.86, 6.3], [9.9, 4.02, 6.46]);
  pile.box("steel", [-4.46, 3.86, -6.46], [-4.3, 4.02, 6.46]);

  // Door frame, hood and handwheel.
  pile.box("steel", [-4.4, 0, -1.06], [-4.28, 2.42, -0.9]);
  pile.box("steel", [-4.4, 0, 0.9], [-4.28, 2.42, 1.06]);
  pile.box("steel", [-4.4, 2.3, -1.06], [-4.28, 2.46, 1.06]);
  pile.box("steel", [-5.2, 2.62, -1.3], [-4.28, 2.69, 1.3]);
  [-1.2, 1.2].forEach((z) => pile.bar("steel", [-5.1, 2.64, z], [-4.3, 2.2, z], 0.025));

  // Windows: lit glass, deep frames and storm bars.
  const pane = (centre: Vec, wide: number, tall: number, onX: boolean, out: number) => {
    const [x, y, z] = centre;
    const plate = (part: Part, w0: number, w1: number, h0: number, h1: number, depth: number) =>
      onX
        ? pile.box(part, [Math.min(x, x + out * depth), y + h0, z + w0], [Math.max(x, x + out * depth), y + h1, z + w1])
        : pile.box(part, [x + w0, y + h0, Math.min(z, z + out * depth)], [x + w1, y + h1, Math.max(z, z + out * depth)]);
    plate("glass", -wide / 2, wide / 2, -tall / 2, tall / 2, 0.02);
    plate("steel", -wide / 2 - 0.09, wide / 2 + 0.09, tall / 2, tall / 2 + 0.09, 0.12);
    plate("steel", -wide / 2 - 0.09, wide / 2 + 0.09, -tall / 2 - 0.09, -tall / 2, 0.12);
    plate("steel", -wide / 2 - 0.09, -wide / 2, -tall / 2, tall / 2, 0.12);
    plate("steel", wide / 2, wide / 2 + 0.09, -tall / 2, tall / 2, 0.12);
    const bars = Math.max(1, Math.round(wide / 0.55));
    for (let index = 1; index < bars; index += 1) {
      const w = -wide / 2 + (wide * index) / bars;
      plate("steel", w - 0.018, w + 0.018, -tall / 2, tall / 2, 0.07);
    }
  };
  pane([-4.3, 2.35, -4.8], 1.8, 0.75, true, -1);
  pane([-4.3, 2.35, 4.8], 1.8, 0.75, true, -1);
  pane([-4.3, 2.35, -2.2], 1.5, 0.75, true, -1);
  pane([-4.3, 2.35, 2.2], 1.5, 0.75, true, -1);
  [-1.5, 6].forEach((x) => pane([x, 2.35, -6.3], 1.6, 0.75, false, -1));
  [1.5, 5].forEach((x) => pane([x, 2.35, 6.3], 1.6, 0.75, false, 1));

  // Pipes and cable along the walls and over the roof.
  pile.path("steel", [[-4.52, 0, -5.6], [-4.52, 3.3, -5.6], [-4.52, 3.3, -1.5], [-4.52, 4.5, -1.5], [-0.4, 4.5, -1.5]], 0.06);
  pile.path("dark", [[-4.5, 0, 5.75], [-4.5, 3.5, 5.75], [-4.5, 3.5, 1.4], [-4.5, 4.44, 1.4], [0, 4.44, 1.4]], 0.035);
  pile.path("steel", [[8.45, 0, 4.4], [8.45, 3.2, 4.4], [8.45, 3.2, -4], [8.45, 0, -4]], 0.09, 10);

  // Air handler, tank and crates.
  pile.box("machine", [3.2, 4.3, 4.1], [5.6, 5.3, 5.7]);
  for (let index = 0; index < 7; index += 1) pile.box("dark", [3.4, 4.45 + index * 0.11, 4.05], [5.4, 4.5 + index * 0.11, 4.11]);
  pile.add("room", new THREE.CylinderGeometry(0.75, 0.75, 2.6, 24).rotateZ(Math.PI / 2).translate(11.6, 1, 6.6));
  [10.7, 12.5].forEach((x) => pile.box("steel", [x - 0.08, 0, 6], [x + 0.08, 0.6, 7.2]));
  pile.box("machine", [9.4, 0, -7.8], [10.7, 0.95, -6.7]);
  pile.box("room", [10.9, 0, -7.9], [11.9, 0.7, -6.9]);
  pile.box("door", [9.6, 0.95, -7.6], [10.4, 1.5, -6.9]);
}

function mast(pile: Pile) {
  const legs: [number, number][] = [[0.06, -0.44], [0.94, -0.44], [0.06, 0.44], [0.94, 0.44]];
  legs.forEach(([x, z]) => pile.bar("steel", [x, 4.3, z], [x, 13.7, z], 0.05));
  const bays = 10;
  const tall = 9.4 / bays;
  const sides = [[0, 1], [1, 3], [3, 2], [2, 0]];
  for (let bay = 0; bay < bays; bay += 1) {
    const low = 4.3 + bay * tall;
    sides.forEach(([a, b], side) => {
      const [from, to] = (bay + side) % 2 ? [a, b] : [b, a];
      pile.bar("steel", [legs[from][0], low, legs[from][1]], [legs[to][0], low + tall, legs[to][1]], 0.022, 5);
      pile.bar("steel", [legs[a][0], low + tall, legs[a][1]], [legs[b][0], low + tall, legs[b][1]], 0.022, 5);
    });
  }
  // Wires that hold the mast, and brackets under the platform.
  [[-4, -6], [-4, 6], [9.4, -6], [9.4, 6]].forEach(([x, z]) => pile.bar("dark", [0.5, 13, 0], [x, 4.35, z], 0.014, 4));
  [-1.7, 1.7].forEach((z) => {
    pile.bar("steel", [0, 11.6, z * 0.26], [-3.2, 13.7, z], 0.05);
    pile.box("steel", [-3.4, 13.58, z - 0.06], [1, 13.7, z + 0.06]);
  });
  // Whip aerials and a red light at the very top.
  pile.bar("steel", [0.8, platformTop, 1.8], [0.8, platformTop + 4.4, 1.8], 0.02, 5);
  pile.bar("steel", [0.8, platformTop, -1.8], [0.8, platformTop + 3.2, -1.8], 0.02, 5);
}

function pumpHall(pile: Pile) {
  const pump = (x: number, z: number) => {
    pile.add("machine", new THREE.CylinderGeometry(0.62, 0.7, 0.5, 24).translate(x, -4.15, z));
    pile.add("steel", new THREE.TorusGeometry(0.66, 0.05, 6, 24).rotateX(Math.PI / 2).translate(x, -4.38, z));
    pile.path("steel", [[x + 0.55, -5, z], [x + 1.15, -5, z], [x + 1.15, -0.9, z]], 0.13, 12);
    [-0.7, 0.7].forEach((dz) => pile.box("steel", [x - 0.85, -6, z + dz - 0.1], [x + 0.85, -5.85, z + dz + 0.1]));
  };
  pump(2, -6);
  pump(11, -4);
  pump(8, 5);
  pile.path("steel", [[-7.6, -0.95, 7.4], [13.6, -0.95, 7.4]], 0.16, 12);
  pile.path("steel", [[-5, -1.1, -7.6], [13.6, -1.1, -7.6]], 0.13, 12);
  pile.path("door", [[-4.6, -0.8, 8.2], [13.6, -0.8, 8.2]], 0.08, 10);
  for (let x = -6; x <= 13; x += 2.7) {
    pile.box("steel", [x - 0.09, -0.62, -9], [x + 0.09, -0.3, 9]);
    [-8.92, 8.92].forEach((z) => pile.box("steel", [x - 0.12, -6, z - 0.08], [x + 0.12, -0.3, z + 0.08]));
  }
  // Breaker panel: a row of switches and the big lever.
  for (let index = 0; index < 5; index += 1) pile.box("dark", [-2.5 + index * 0.2, -4, 8.64], [-2.38 + index * 0.2, -3.8, 8.7]);
  pile.bar("door", [-1.65, -4.7, 8.66], [-1.65, -4.25, 8.45], 0.03);
}

function consoles(pile: Pile) {
  // Sloped desks with screens, against the north and south walls.
  pile.box("screen", [1.15, 1.02, -5.86], [1.95, 1.5, -5.8]);
  pile.box("dark", [1.1, 1, -5.95], [2.0, 1.56, -5.86]);
  pile.box("screen", [2.1, 1.02, -5.86], [2.85, 1.4, -5.8]);
  pile.box("dark", [2.05, 1, -5.95], [2.9, 1.46, -5.86]);
  pile.box("dark", [1.3, 1, -5.6], [2.5, 1.03, -5.3]);
  pile.box("screen", [-1.6, 1.02, 5.8], [-0.4, 1.6, 5.86]);
  pile.box("dark", [-1.66, 1, 5.86], [-0.34, 1.66, 5.95]);
  // The cup the last crew left behind.
  pile.add("rail", new THREE.CylinderGeometry(0.045, 0.038, 0.1, 14).translate(2.75, 1.05, -5.35));
}

function markings(pile: Pile) {
  // Worn hazard bars where the bridge meets the pad and the deck.
  for (let index = 0; index < 8; index += 1) {
    const z = -1.5 + index * 0.375;
    [-26.32, -8].forEach((x) => index % 2 === 0 && pile.box("stripe", [x, 0, z], [x + 0.3, 0.006, z + 0.375]));
  }
}

const isMiddle = (solid: Box) => solid.id.startsWith("bridge-middle");
const isDoor = (solid: Box) => solid.id === "room-door";

/** Everything that never moves, in world coordinates. */
export function buildStation() {
  const pile = new Pile();
  drawSolids(pile, solids.filter((solid) => !isMiddle(solid) && !isDoor(solid)));
  truss(pile, -26, -18.3);
  truss(pile, -15.9, -8);
  floats(pile);
  room(pile);
  mast(pile);
  pumpHall(pile);
  consoles(pile);
  markings(pile);
  lampPost(pile, -26.6, -2.7, 3, 0, 0.5);
  lampHead(pile, [-26.6, 3, -2.2]);
  lampPost(pile, -7.7, 2.2, 3, -0.7, -0.3);
  lampHead(pile, [-8.4, 3, 1.9]);
  lampPost(pile, 0.8, 1.7, platformTop + 2.5, -1.8, 0);
  lampHead(pile, [-1, 16.4, 1.7]);
  ([[-6.6, 1.8, -9.2], [-2, -2.4, 8.6], [6, -1, -8.6], [2, 3.6, 0], [8.8, 6.4, 2]] as Vec[]).forEach((place) => lampHead(pile, place));
  pile.bar("steel", [8.8, 4.3, 2], [8.8, 6.6, 2], 0.045);
  pile.bar("steel", [2, 3.8, 0], [2, 4, 0], 0.03);
  return pile.join();
}

export function buildBridgeMiddle() {
  const pile = new Pile();
  drawSolids(pile, solids.filter(isMiddle));
  truss(pile, -18.3, -15.9);
  return pile.join();
}

export function buildDoor() {
  const pile = new Pile();
  drawSolids(pile, solids.filter(isDoor));
  pile.add("steel", new THREE.TorusGeometry(0.2, 0.025, 8, 24).rotateY(Math.PI / 2).translate(-4.32, 1.15, 0));
  pile.bar("steel", [-4.32, 1.15, -0.2], [-4.32, 1.15, 0.2], 0.018);
  pile.bar("steel", [-4.32, 0.95, 0], [-4.32, 1.35, 0], 0.018);
  [0.35, 1.95].forEach((y) => pile.box("steel", [-4.29, y, -0.8], [-4.24, y + 0.09, 0.8]));
  return pile.join();
}

/** The dish, pointing along -x with its hub at the origin. */
export function buildDish() {
  const pile = new Pile();
  const deep = (radius: number) => (radius * radius) / 8.4;
  const curve = Array.from({ length: 17 }, (_, index) => new THREE.Vector2((index / 16) * 3, deep((index / 16) * 3)));
  const rim = deep(3);
  const turned = (geometry: THREE.BufferGeometry) => geometry.rotateZ(Math.PI / 2);
  pile.add("room", turned(new THREE.LatheGeometry(curve, 48)));
  pile.add("room", turned(new THREE.LatheGeometry(curve.map(({ x, y }) => new THREE.Vector2(x, y - 0.04)).reverse(), 48)));
  pile.add("steel", new THREE.TorusGeometry(3, 0.05, 8, 48).rotateY(Math.PI / 2).translate(-rim, 0, 0));
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2;
    const on = (radius: number, back: number): Vec => [-deep(radius) + back, Math.cos(angle) * radius, Math.sin(angle) * radius];
    pile.path("steel", [on(0.4, 0.4), on(1.6, 0.22), on(2.95, 0.06)], 0.03, 5);
  }
  for (let index = 0; index < 3; index += 1) {
    const angle = (index / 3) * Math.PI * 2;
    pile.bar("steel", [-rim, Math.cos(angle) * 2.9, Math.sin(angle) * 2.9], [-2.7, 0, 0], 0.03, 6);
  }
  pile.add("dark", new THREE.CylinderGeometry(0.16, 0.26, 0.5, 16).rotateZ(Math.PI / 2).translate(-2.7, 0, 0));
  pile.add("machine", new THREE.CylinderGeometry(0.45, 0.45, 0.7, 20).rotateZ(Math.PI / 2).translate(0.4, 0, 0));
  return pile.join();
}
