import * as THREE from "three";
import { controlRoom, hallFloor } from "./level";
import type { Part, Pile, Vec } from "./pile";

/** Puts things against a wall that runs along x. Depth is measured from the wall into the room. */
function against(pile: Pile, wall: number, into: 1 | -1) {
  const z = (depth: number) => wall + into * depth;
  return {
    z,
    box(part: Part, x0: number, x1: number, y0: number, y1: number, near: number, far: number) {
      pile.box(part, [x0, y0, Math.min(z(near), z(far))], [x1, y1, Math.max(z(near), z(far))]);
    }
  };
}

function handwheel(pile: Pile, [x, y, z]: Vec, radius: number, axis: "x" | "y" | "z") {
  const place = (geometry: THREE.BufferGeometry) => {
    if (axis === "x") geometry.rotateY(Math.PI / 2);
    if (axis === "y") geometry.rotateX(Math.PI / 2);
    return geometry.translate(x, y, z);
  };
  pile.add("door", place(new THREE.TorusGeometry(radius, radius * 0.11, 8, 28)));
  for (let index = 0; index < 3; index += 1) {
    pile.add("door", place(new THREE.CylinderGeometry(radius * 0.07, radius * 0.07, radius * 2, 6).rotateZ((index / 3) * Math.PI)));
  }
  pile.add("steel", place(new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, radius * 0.4, 10).rotateX(Math.PI / 2)));
}

function gauge(pile: Pile, x: number, y: number, z: number, into: 1 | -1) {
  pile.add("dark", new THREE.CylinderGeometry(0.1, 0.1, 0.06, 20).rotateX(Math.PI / 2).translate(x, y, z));
  pile.add("paper", new THREE.CylinderGeometry(0.082, 0.082, 0.01, 20).rotateX(Math.PI / 2).translate(x, y, z + into * 0.031));
  pile.bar("door", [x, y, z + into * 0.04], [x + 0.045, y + 0.045, z + into * 0.04], 0.006, 4);
}

const flange = (pile: Pile, [x, y, z]: Vec, radius: number) =>
  pile.add("steel", new THREE.CylinderGeometry(radius * 1.55, radius * 1.55, 0.09, 18).translate(x, y, z));

/** The side of each pump that the player works from. */
const pumps: { x: number; z: number; front: [number, number] }[] = [
  { x: 2, z: -6, front: [0, 1] },
  { x: 11, z: -4, front: [-1, 0] },
  { x: 8, z: 5, front: [0, -1] }
];

export const pumpLampHeight = -3.66;

function pump(pile: Pile, { x, z, front: [fx, fz] }: (typeof pumps)[number]) {
  const ring = (part: Part, top: number, bottom: number, from: number, to: number, sides = 32) =>
    pile.add(part, new THREE.CylinderGeometry(top, bottom, to - from, sides).translate(x, (from + to) / 2, z));
  pile.box("steel", [x - 0.8, hallFloor, z - 0.8], [x + 0.8, hallFloor + 0.14, z + 0.8]);
  ring("machine", 0.62, 0.76, -5.86, -5.35);
  ring("steel", 0.74, 0.74, -5.35, -5.25);
  ring("machine", 0.44, 0.5, -5.25, -4.95);
  ring("steel", 0.64, 0.64, -4.95, -4.87);
  // The motor, with cooling fins and a domed cap.
  ring("machine", 0.46, 0.46, -4.87, -4.02);
  for (let index = 0; index < 28; index += 1) {
    const angle = (index / 28) * Math.PI * 2;
    pile.add("machine", new THREE.BoxGeometry(0.12, 0.72, 0.022).translate(0.51, -4.44, 0).rotateY(angle).translate(x, 0, z));
  }
  ring("dark", 0.5, 0.52, -4.05, -3.95);
  pile.add("machine", new THREE.SphereGeometry(0.44, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1).translate(x, -3.95, z));
  ring("dark", 0.05, 0.07, -3.8, pumpLampHeight - 0.05, 12);

  // Starter box on the working side.
  const at = (out: number, along: number, y: number): Vec => [x + fx * out + fz * along, y, z + fz * out - fx * along];
  const plate = (part: Part, out0: number, out1: number, a0: number, a1: number, y0: number, y1: number) => {
    const a = at(out0, a0, y0);
    const b = at(out1, a1, y1);
    pile.box(part, [Math.min(a[0], b[0]), y0, Math.min(a[2], b[2])], [Math.max(a[0], b[0]), y1, Math.max(a[2], b[2])]);
  };
  plate("fitting", 0.5, 0.78, -0.24, 0.24, -4.86, -4.24);
  plate("dark", 0.78, 0.795, -0.18, 0.18, -4.44, -4.3);
  plate("door", 0.78, 0.83, -0.05, 0.05, -4.68, -4.58);
  plate("dark", 0.78, 0.8, -0.16, -0.1, -4.68, -4.58);

  // Discharge pipe up through the deck, with a valve.
  const [px, , pz] = at(-0.95, 0, 0);
  pile.path("steel", [[x, -5.55, z], [px, -5.55, pz], [px, -0.35, pz]], 0.15, 16);
  [-4.9, -3.4, -1.5].forEach((y) => flange(pile, [px, y, pz], 0.15));
  pile.add("machine", new THREE.SphereGeometry(0.25, 20, 12).translate(px, -4.1, pz));
  const wheel = at(-0.6, 0, -4.1);
  pile.bar("steel", [px, -4.1, pz], wheel, 0.03);
  handwheel(pile, wheel, 0.2, fx ? "x" : "z");
}

export function pumpHall(pile: Pile) {
  pumps.forEach((one) => pump(pile, one));

  // Pipes along the walls, on brackets.
  const run = (part: Part, y: number, z: number, x0: number, radius: number) => {
    pile.path(part, [[x0, y, z], [13.9, y, z]], radius, 16);
    for (let x = x0 + 1.2; x < 13.6; x += 2.7) {
      pile.add("steel", new THREE.CylinderGeometry(radius * 1.45, radius * 1.45, 0.08, 16).rotateZ(Math.PI / 2).translate(x, y, z));
      pile.bar("steel", [x + 0.2, y, z], [x + 0.2, -0.3, z], 0.022, 6);
    }
  };
  run("steel", -1, 7.9, -7.9, 0.17);
  run("door", -0.75, 8.45, -7.9, 0.08);
  run("steel", -1.5, 8.55, -7.9, 0.06);
  run("steel", -1.1, -8, -5, 0.15);
  run("machine", -0.8, -8.55, -5, 0.09);
  handwheel(pile, [4.2, -1, 7.52], 0.2, "z");
  handwheel(pile, [9.7, -1.1, -7.63], 0.18, "z");
  gauge(pile, 4.8, -1.4, 8.5, -1);

  // Beams under the deck and ribs down the walls.
  for (let x = -6; x <= 13; x += 2.7) {
    pile.box("steel", [x - 0.03, -0.66, -9], [x + 0.03, -0.3, 9]);
    pile.box("steel", [x - 0.12, -0.7, -9], [x + 0.12, -0.64, 9]);
    [-8.92, 8.92].forEach((z) => pile.box("steel", [x - 0.12, hallFloor, z - 0.08], [x + 0.12, -0.3, z + 0.08]));
  }
  for (let z = -7.2; z <= 7.3; z += 2.4) {
    if (z > -7) pile.box("steel", [-8, hallFloor, z - 0.1], [-7.86, -0.3, z + 0.1]);
    pile.box("steel", [13.86, hallFloor, z - 0.1], [14, -0.3, z + 0.1]);
  }
  pile.box("steel", [-5.5, -0.7, -0.12], [14, -0.3, 0.12]);
  // Cable tray, and the lights that need the breaker.
  pile.box("dark", [-5.5, -0.86, 1.4], [13.9, -0.82, 1.75]);
  [1.45, 1.56, 1.67].forEach((z, index) => pile.bar(index === 1 ? "door" : "dark", [-5.5, -0.79, z], [13.9, -0.79, z], 0.03, 6));
  [0.6, 6, 11.4].forEach((x) => tube(pile, [x, -0.95, 0]));

  // Breaker cabinet: two doors, a row of switches, warning stripes and a conduit.
  const wall = against(pile, 9, -1);
  wall.box("fitting", -2.6, -1.4, -5.6, -3.4, 0, 0.26);
  wall.box("dark", -2.02, -2.0, -5.55, -3.45, 0.26, 0.268);
  wall.box("steel", -2.54, -2.08, -5.4, -4.3, 0.26, 0.28);
  wall.box("dark", -2.5, -1.45, -4.12, -3.72, 0.26, 0.275);
  for (let index = 0; index < 8; index += 1) wall.box("paper", -2.44 + index * 0.125, -2.39 + index * 0.125, -4.0, -3.86, 0.27, 0.3);
  for (let index = 0; index < 6; index += 1) wall.box(index % 2 ? "dark" : "stripe", -2.6 + index * 0.2, -2.4 + index * 0.2, -3.5, -3.4, 0.26, 0.272);
  wall.box("dark", -1.86, -1.54, -4.95, -4.25, 0.26, 0.3);
  pile.bar("steel", [-2, -3.4, 8.88], [-2, -0.3, 8.88], 0.06);
  pile.bar("steel", [-1.7, -3.4, 8.88], [-1.7, -0.3, 8.88], 0.04);

  // Crates, and tools on the east wall.
  pile.box("room", [12.1, hallFloor, 6.9], [13.6, -5.1, 8.6]);
  pile.box("fitting", [12.4, -5.1, 7.2], [13.5, -4.4, 8.4]);
  [12.3, 13.3].forEach((x) => pile.box("steel", [x, hallFloor, 6.87], [x + 0.08, -5.09, 8.63]));
  pile.box("machine", [13.93, -4.4, 0.2], [13.97, -3, 2.2]);
  [0.45, 0.8, 1.15].forEach((z, index) => {
    pile.bar("steel", [13.88, -3.2, z], [13.88, -3.9 - index * 0.12, z], 0.025, 6);
    pile.add("steel", new THREE.TorusGeometry(0.07, 0.022, 6, 14, 4.6).rotateY(Math.PI / 2).translate(13.88, -3.14, z));
  });
  pile.add("dark", new THREE.TorusGeometry(0.28, 0.04, 8, 24).rotateY(Math.PI / 2).translate(13.86, -3.6, 1.75));
}

/** A caged strip light. */
function tube(pile: Pile, [x, y, z]: Vec) {
  pile.box("dark", [x - 0.75, y + 0.05, z - 0.13], [x + 0.75, y + 0.11, z + 0.13]);
  [-0.06, 0.06].forEach((dz) => pile.bar("tube", [x - 0.68, y, z + dz], [x + 0.68, y, z + dz], 0.022));
  [-0.7, 0, 0.7].forEach((dx) => pile.path("dark", [[x + dx, y + 0.05, z - 0.13], [x + dx, y - 0.05, z - 0.11], [x + dx, y - 0.05, z + 0.11], [x + dx, y + 0.05, z + 0.13]], 0.007, 4));
}

/** Where the screens sit. The pictures on them are drawn in Interior.tsx. */
export const screens = {
  log: { position: [1.55, 1.36, -5.7] as Vec, width: 0.84, height: 0.52, turn: 0 },
  link: { position: [2.47, 1.32, -5.7] as Vec, width: 0.68, height: 0.44, turn: 0 },
  letters: { position: [-1, 1.4, 5.7] as Vec, width: 0.96, height: 0.58, turn: Math.PI }
};

function desk(pile: Pile, x0: number, x1: number, wallAt: number, into: 1 | -1) {
  const wall = against(pile, wallAt, into);
  const wide = x1 - x0;
  // Two drawer units and a gap for the knees.
  [[x0, x0 + wide * 0.3], [x1 - wide * 0.3, x1]].forEach(([a, b]) => {
    wall.box("fitting", a, b, 0.06, 0.88, 0.1, 0.74);
    wall.box("dark", a + 0.02, b - 0.02, 0, 0.06, 0.14, 0.7);
    [0.12, 0.38, 0.62].forEach((y) => {
      wall.box("fitting", a + 0.03, b - 0.03, y, y + 0.22, 0.74, 0.755);
      wall.box("steel", (a + b) / 2 - 0.09, (a + b) / 2 + 0.09, y + 0.14, y + 0.16, 0.755, 0.785);
    });
  });
  wall.box("dark", x0, x1, 0.2, 0.88, 0.1, 0.14);
  wall.box("steel", x0 - 0.02, x1 + 0.02, 0.88, 0.93, 0.08, 0.8);
  // Raised back panel with rows of keys and switches.
  wall.box("fitting", x0 + 0.02, x1 - 0.02, 0.93, 1.06, 0.1, 0.36);
  wall.box("dark", x0 + 0.06, x1 - 0.06, 0.95, 1.04, 0.36, 0.37);
  const count = Math.floor(wide / 0.09) - 1;
  for (let index = 0; index < count; index += 1) {
    const x = x0 + 0.1 + index * 0.09;
    wall.box(index % 5 === 2 ? "glass" : index % 7 === 3 ? "door" : "paper", x, x + 0.045, 0.975, 1.015, 0.37, 0.385);
  }
  // Keyboard.
  const middle = (x0 + x1) / 2 - 0.15;
  wall.box("dark", middle - 0.28, middle + 0.28, 0.93, 0.955, 0.5, 0.7);
  for (let row = 0; row < 4; row += 1)
    for (let key = 0; key < 12; key += 1)
      wall.box("fitting", middle - 0.262 + key * 0.044, middle - 0.226 + key * 0.044, 0.955, 0.966, 0.515 + row * 0.045, 0.55 + row * 0.045);
}

function monitor(pile: Pile, { position: [x, y, z], width, height }: (typeof screens)["log"], into: 1 | -1) {
  const wall = against(pile, z, into);
  const w = width / 2;
  const h = height / 2;
  wall.box("dark", x - w - 0.05, x + w + 0.05, y - h - 0.05, y + h + 0.05, -0.1, -0.004);
  wall.box("dark", x - w - 0.05, x + w + 0.05, y + h, y + h + 0.05, -0.1, 0.03);
  wall.box("dark", x - w - 0.05, x + w + 0.05, y - h - 0.05, y - h, -0.1, 0.03);
  wall.box("dark", x - w - 0.05, x - w, y - h, y + h, -0.1, 0.03);
  wall.box("dark", x + w, x + w + 0.05, y - h, y + h, -0.1, 0.03);
  wall.box("dark", x - w * 0.6, x + w * 0.6, y - h * 0.8, y + h * 0.7, -0.24, -0.1);
  wall.box("steel", x - 0.08, x + 0.08, 1.05, y - h, -0.12, -0.04);
}

function stool(pile: Pile, x: number, z: number) {
  pile.add("cloth", new THREE.CylinderGeometry(0.2, 0.19, 0.07, 24).translate(x, 0.52, z));
  pile.bar("steel", [x, 0.08, z], [x, 0.5, z], 0.03);
  pile.add("steel", new THREE.CylinderGeometry(0.2, 0.22, 0.04, 24).translate(x, 0.03, z));
}

export const windows: { position: Vec; turn: number; wide: number }[] = [
  { position: [-3.985, 2.42, -4.8], turn: Math.PI / 2, wide: 1.7 },
  { position: [-3.985, 2.42, 4.8], turn: Math.PI / 2, wide: 1.7 },
  { position: [-3.985, 2.42, -2.2], turn: Math.PI / 2, wide: 1.4 },
  { position: [-3.985, 2.42, 2.2], turn: Math.PI / 2, wide: 1.4 },
  { position: [-1.7, 2.42, -5.985], turn: 0, wide: 1.4 },
  { position: [6, 2.42, -5.985], turn: 0, wide: 1.6 },
  { position: [1.5, 2.42, 5.985], turn: Math.PI, wide: 1.6 },
  { position: [5, 2.42, 5.985], turn: Math.PI, wide: 1.6 }
];
export const windowTall = 0.72;

function windowFrames(pile: Pile) {
  windows.forEach(({ position: [x, y, z], turn, wide }) => {
    const piece = (w0: number, w1: number, h0: number, h1: number, deep: number) =>
      pile.add("steel", new THREE.BoxGeometry(w1 - w0, h1 - h0, deep).translate((w0 + w1) / 2, (h0 + h1) / 2, deep / 2 - 0.01).rotateY(turn).translate(x, y, z));
    const w = wide / 2;
    const h = windowTall / 2;
    piece(-w - 0.08, w + 0.08, h, h + 0.08, 0.09);
    piece(-w - 0.08, w + 0.08, -h - 0.08, -h, 0.13);
    piece(-w - 0.08, -w, -h, h, 0.09);
    piece(w, w + 0.08, -h, h, 0.09);
    piece(-0.02, 0.02, -h, h, 0.05);
  });
}

export function controlRoomFittings(pile: Pile) {
  const { x0, x1, z0, z1 } = controlRoom;
  const north = against(pile, z0, 1);
  const south = against(pile, z1, -1);

  desk(pile, 1, 3, z0, 1);
  monitor(pile, screens.log, 1);
  monitor(pile, screens.link, 1);
  desk(pile, -2, 0, z1, -1);
  monitor(pile, screens.letters, -1);
  stool(pile, 0.45, -5.3);
  stool(pile, -2.4, 5.2);
  windowFrames(pile);

  // The cup the last crew left behind, and their papers.
  const cup = [2.86, -5.42] as const;
  pile.add("paper", new THREE.CylinderGeometry(0.046, 0.038, 0.1, 20, 1, true).translate(cup[0], 0.98, cup[1]));
  pile.add("paper", new THREE.CylinderGeometry(0.043, 0.036, 0.098, 20, 1, true).scale(-1, 1, 1).translate(cup[0], 0.98, cup[1]));
  pile.add("rust", new THREE.CylinderGeometry(0.042, 0.042, 0.004, 20).translate(cup[0], 1.005, cup[1]));
  pile.add("paper", new THREE.TorusGeometry(0.028, 0.007, 6, 14).translate(cup[0] + 0.056, 0.985, cup[1]));
  [[1.18, -5.36, 0.2], [1.24, -5.4, -0.1]].forEach(([x, z, turn], index) =>
    pile.add("paper", new THREE.BoxGeometry(0.21, 0.004, 0.29).rotateY(turn).translate(x, 0.934 + index * 0.004, z))
  );

  // Bunks in the north-east corner, one of them slept in.
  [0.42, 1.36].forEach((y, index) => {
    north.box("steel", 5.2, 7.4, y - 0.05, y, 0.05, 1);
    north.box("cloth", 5.25, 7.35, y, y + 0.13, 0.08, 0.96);
    pile.add("paper", new THREE.SphereGeometry(0.3, 20, 10).scale(0.75, 0.28, 1).translate(7.05, y + 0.19, z0 + 0.52));
    pile.add("blanket", new THREE.CylinderGeometry(0.45, 0.45, index ? 1.5 : 0.9, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 0.24, 1).translate(index ? 6 : 5.75, y + 0.12, z0 + 0.52));
  });
  [5.2, 7.4].forEach((x) => [0.05, 1].forEach((depth) => pile.bar("steel", [x, 0, north.z(depth)], [x, 1.95, north.z(depth)], 0.025)));
  pile.bar("steel", [5.2, 1.62, north.z(1)], [6.4, 1.62, north.z(1)], 0.018);

  // Lockers along the west wall.
  for (let index = 0; index < 4; index += 1) {
    const z = -5.9 + index * 0.5;
    pile.box("fitting", [x0, 0.05, z], [x0 + 0.52, 1.88, z + 0.485]);
    pile.box("fitting", [x0 + 0.52, 0.1, z + 0.02], [x0 + 0.54, 1.84, z + 0.465]);
    [1.5, 1.56, 1.62, 1.68].forEach((y) => pile.box("dark", [x0 + 0.538, y, z + 0.12], [x0 + 0.545, y + 0.022, z + 0.36]));
    pile.box("steel", [x0 + 0.54, 0.95, z + 0.39], [x0 + 0.57, 1.08, z + 0.42]);
  }
  // Oilskins on hooks beside the door.
  [3.45, 3.85].forEach((z, index) => {
    pile.bar("steel", [x0, 1.72, z], [x0 + 0.1, 1.74, z], 0.012, 6);
    pile.add(index ? "stripe" : "door", new THREE.CylinderGeometry(0.07, 0.2, 0.95, 14, 3).scale(0.55, 1, 1).translate(x0 + 0.12, 1.25, z));
    pile.add("dark", new THREE.CylinderGeometry(0.06, 0.06, 0.28, 12).translate(x0 + 0.2, 0.14, z - 0.08));
    pile.add("dark", new THREE.CylinderGeometry(0.06, 0.06, 0.28, 12).translate(x0 + 0.2, 0.14, z + 0.1));
  });

  // Pigeonholes full of post, next to the letters console.
  south.box("fitting", 0.35, 2.35, 0.1, 1.9, 0, 0.03);
  for (let column = 0; column <= 8; column += 1) south.box("fitting", 0.35 + column * 0.25 - 0.01, 0.35 + column * 0.25 + 0.01, 0.1, 1.9, 0.03, 0.32);
  for (let row = 0; row <= 9; row += 1) south.box("fitting", 0.34, 2.36, 0.1 + row * 0.2 - 0.01, 0.1 + row * 0.2 + 0.01, 0.03, 0.32);
  for (let column = 0; column < 8; column += 1) {
    for (let row = 0; row < 9; row += 1) {
      const full = (column * 7 + row * 5 + column * row) % 9;
      for (let letter = 0; letter < Math.min(full, 5); letter += 1) {
        const y = 0.112 + row * 0.2 + letter * 0.016;
        south.box("paper", 0.38 + column * 0.25, 0.56 + column * 0.25, y, y + 0.012, 0.06, 0.28 + ((letter * 3 + row) % 4) * 0.02);
      }
    }
  }

  // Radio racks, with lights that come on with the breaker.
  [2.7, 3.45].forEach((x, rack) => {
    south.box("dark", x, x + 0.72, 0, 1.92, 0.02, 0.62);
    for (let unit = 0; unit < 7; unit += 1) {
      const y = 0.12 + unit * 0.25;
      south.box(unit % 3 === rack ? "steel" : "fitting", x + 0.03, x + 0.69, y, y + 0.225, 0.62, 0.64);
      [x + 0.08, x + 0.6].forEach((handle) => pile.bar("steel", [handle, y + 0.06, south.z(0.66)], [handle, y + 0.17, south.z(0.66)], 0.008, 5));
      for (let light = 0; light < 6; light += 1) {
        const on = (unit * 5 + light * 3 + rack) % 4;
        south.box(on === 0 ? "glass" : on === 1 ? "dark" : "screen", x + 0.15 + light * 0.05, x + 0.17 + light * 0.05, y + 0.15, y + 0.17, 0.64, 0.645);
      }
      for (let slot = 0; slot < 9; slot += 1) south.box("dark", x + 0.15 + slot * 0.045, x + 0.18 + slot * 0.045, y + 0.04, y + 0.11, 0.64, 0.643);
    }
  });

  // A table with a kettle and a lamp nobody turned off.
  south.box("steel", 5.2, 7, 0.72, 0.77, 0.05, 1);
  [5.26, 6.94].forEach((x) => [0.12, 0.94].forEach((depth) => pile.bar("steel", [x, 0, south.z(depth)], [x, 0.72, south.z(depth)], 0.022)));
  pile.add("steel", new THREE.CylinderGeometry(0.09, 0.12, 0.17, 24).translate(5.6, 0.86, south.z(0.45)));
  pile.add("dark", new THREE.TorusGeometry(0.085, 0.012, 6, 20, Math.PI).translate(5.6, 0.95, south.z(0.45)));
  pile.bar("steel", [5.7, 0.86, south.z(0.45)], [5.8, 0.93, south.z(0.45)], 0.018);
  [6.1, 6.3].forEach((x, index) => pile.add(index ? "door" : "paper", new THREE.CylinderGeometry(0.045, 0.038, 0.1, 18).translate(x, 0.82, south.z(0.4 + index * 0.14))));
  pile.box("paper", [6.45, 0.77, south.z(0.75)], [6.75, 0.8, south.z(0.35)]);

  // Cables and pipes under the ceiling, and the lights.
  pile.path("steel", [[x0, 3.55, -5.7], [x1 - 0.5, 3.55, -5.7]], 0.05);
  pile.path("door", [[x0, 3.7, -5.6], [x1 - 0.5, 3.7, -5.6]], 0.03);
  pile.path("dark", [[3.1, 1.92, 5.8], [3.1, 3.7, 5.8], [3.1, 3.75, -5.8], [2.2, 3.5, -5.8], [2.2, 1.6, -5.9]], 0.025, 6);
  for (let x = x0 + 1; x < 6.4; x += 2) pile.box("steel", [x - 0.05, 3.84, z0], [x + 0.05, 4, z1]);
  [[-1, 3.72, -2], [-1, 3.72, 2], [4, 3.72, -2], [4, 3.72, 2]].forEach((place) => tube(pile, place as unknown as Vec));
  // Skirting, and rubber matting from the door to the ladder.
  [z0, z1].forEach((z) => pile.box("dark", [x0, 0, z - 0.02], [x1, 0.1, z + 0.02]));
  pile.box("dark", [x0, 0, -0.6], [6.3, 0.012, 0.6]);
}
