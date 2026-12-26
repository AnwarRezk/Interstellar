import * as THREE from "three";
import { Pile, type Vec } from "../mission/pile";
import { gap, gateHalfWidth, gates, jettyX, quayLamps, shedLamp, shedWindow } from "./quay";
import { bare, Timber, type Coat } from "./timber";

// The colours of the mail service: the same green, bone and orange as the Godwit.
const green: Coat = ["#587f70", 0.72];
const bone: Coat = ["#b9ab8c", 0.6];
const orange: Coat = ["#c26a34", 0.68];

/** Small, repeatable differences, so nothing looks measured. */
const odd = (index: number) => (Math.sin(index * 127.1 + 311.7) * 43758.5453) % 1;

/** A rope that hangs between two points. */
function rope(pile: Pile, from: Vec, to: Vec, sag: number, radius = 0.022) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const points = Array.from({ length: 9 }, (_, index) => {
    const share = index / 8;
    const at = a.clone().lerp(b, share);
    at.y -= Math.sin(share * Math.PI) * sag;
    return at;
  });
  pile.add("cloth", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 16, radius, 5));
}

function coil(pile: Pile, [x, y, z]: Vec, turns: number) {
  for (let index = 0; index < turns; index += 1) {
    pile.add("cloth", new THREE.TorusGeometry(0.3 - index * 0.035, 0.03, 5, 18).rotateX(Math.PI / 2).translate(x, y + 0.03 + index * 0.028, z));
  }
}

function bollard(pile: Pile, x: number, z: number) {
  pile.add("dark", new THREE.CylinderGeometry(0.12, 0.15, 0.42, 14).translate(x, 0.21, z));
  pile.add("dark", new THREE.CylinderGeometry(0.2, 0.16, 0.1, 14).translate(x, 0.45, z));
  pile.box("dark", [x - 0.24, 0, z - 0.24], [x + 0.24, 0.03, z + 0.24]);
}

/** A caged lantern under a tin shade. */
function lantern(pile: Pile, [x, y, z]: Vec, size = 1) {
  pile.add("room", new THREE.CylinderGeometry(0.05 * size, 0.3 * size, 0.16 * size, 18, 1, true).translate(x, y + 0.22 * size, z));
  pile.add("dark", new THREE.CylinderGeometry(0.06 * size, 0.06 * size, 0.12 * size, 10).translate(x, y + 0.32 * size, z));
  for (let index = 0; index < 6; index += 1) {
    const angle = (index / 6) * Math.PI * 2;
    const [cx, cz] = [x + Math.cos(angle) * 0.13 * size, z + Math.sin(angle) * 0.13 * size];
    pile.bar("dark", [cx, y + 0.15 * size, cz], [cx, y - 0.17 * size, cz], 0.008 * size, 4);
  }
  pile.add("dark", new THREE.TorusGeometry(0.13 * size, 0.012 * size, 5, 14).rotateX(Math.PI / 2).translate(x, y - 0.17 * size, z));
  pile.add("glass", new THREE.SphereGeometry(0.095 * size, 12, 10).scale(1, 1.3, 1).translate(x, y, z));
}

function deck(wood: Timber, x0: number, x1: number, z0: number, z1: number, wide: number, thick = 0.09) {
  // Boards run across the way people walk, in one or more lengths.
  const lengths = Math.max(1, Math.round((x1 - x0) / 5.8));
  let row = 0;
  for (let z = z0; z < z1 - 0.05; z += wide) {
    row += 1;
    const shift = lengths > 1 ? (row % 3) * 1.3 - 1.3 : 0;
    for (let part = 0; part < lengths; part += 1) {
      const from = part === 0 ? x0 + odd(row) * 0.04 : x0 + ((x1 - x0) * part) / lengths + shift;
      const to = part === lengths - 1 ? x1 + odd(row + 50) * 0.04 : x0 + ((x1 - x0) * (part + 1)) / lengths + shift;
      const lift = odd(row * 7 + part) * 0.006;
      wood.board([from + 0.006, lift - thick, z + 0.012], [to - 0.006, lift, Math.min(z + wide, z1) - 0.012]);
    }
  }
}

function stage(wood: Timber, pile: Pile) {
  deck(wood, -11, 12, -12, 12, 0.29);
  // Bearers and piles underneath.
  for (let x = -10; x <= 11.1; x += 3.5) wood.board([x - 0.15, -0.42, -11.9], [x + 0.15, -0.1, 11.9]);
  for (let z = -11; z <= 11; z += 5.5) {
    wood.board([-10.9, -0.75, z - 0.15], [11.9, -0.42, z + 0.15]);
    for (let x = -10.7; x <= 11.8; x += 7.45) wood.post([x, -5, z], [x, -0.7, z], 0.2);
    [-1, 1].forEach((side) => {
      const x = side < 0 ? -11.12 : 12.12;
      wood.post([x, -5, z], [x, 0.5 + odd(z) * 0.08, z], 0.19);
      pile.add("room", new THREE.ConeGeometry(0.21, 0.09, 12).translate(x, 0.6 + odd(z) * 0.08, z));
      wood.post([x, -1.7, z], [x - side * 3.2, -0.5, z], 0.09);
    });
  }
  // A low kerb, open where the jetty comes in.
  wood.board([-11.05, 0, -12.05], [-10.8, 0.15, 12.05], orange);
  wood.board([11.8, 0, -12.05], [12.05, 0.15, 12.05], orange);
  wood.board([-10.8, 0, -12.05], [11.8, 0.15, -11.8], orange);
  wood.board([-10.8, 0, 11.8], [7.7, 0.15, 12.05], orange);
  // Fenders along the side where boats lie.
  for (let z = -9; z <= 9; z += 3) {
    pile.add("dark", new THREE.TorusGeometry(0.4, 0.15, 8, 18).rotateY(Math.PI / 2).translate(12.24, -0.85, z));
    pile.bar("dark", [12.18, 0, z], [12.24, -0.5, z], 0.02, 4);
  }
  [[-10.2, -8], [-10.2, 8], [11.2, 1.6], [11.2, 9.2]].forEach(([x, z]) => bollard(pile, x, z));
  coil(pile, [10.3, 0, 9.5], 5);
  rope(pile, [11.2, 0.3, 1.6], [13.6, -1.2, 3.2], 0.25);
  rope(pile, [11.2, 0.3, 9.2], [13.9, -1.2, 7.3], 0.3);

  // Freight that nobody will send now.
  const crate = (x: number, y: number, z: number, wide: number, tall: number, deep: number, coat: Coat) => {
    for (let index = 0; index < 4; index += 1) {
      const low = y + (tall * index) / 4 + 0.008;
      wood.board([x, low, z], [x + wide, low + tall / 4 - 0.016, z + deep], coat);
    }
    [x - 0.02, x + wide - 0.07].forEach((edge) => [z - 0.02, z + deep - 0.07].forEach((side) => wood.board([edge, y, side], [edge + 0.09, y + tall, side + 0.09])));
  };
  crate(10.1, 0, 4.7, 1.1, 0.9, 1.2, bone);
  crate(10.45, 0, 6.2, 1, 0.8, 1, green);
  crate(10.25, 0.92, 4.85, 0.8, 0.55, 0.8, bare);
  [[11.35, 6.1], [11.4, 5.3]].forEach(([x, z]) => {
    pile.add("machine", new THREE.CylinderGeometry(0.29, 0.29, 0.88, 20).translate(x, 0.44, z));
    [0.05, 0.3, 0.58, 0.86].forEach((y) => pile.add("machine", new THREE.TorusGeometry(0.295, 0.016, 5, 20).rotateX(Math.PI / 2).translate(x, y, z)));
  });

  // The derrick that used to load the containers.
  pile.add("rail", new THREE.CylinderGeometry(0.16, 0.2, 4.2, 14).translate(10.8, 2.1, -10.4));
  pile.box("steel", [10.4, 0, -10.8], [11.2, 0.08, -10]);
  pile.bar("rail", [10.8, 3.2, -10.4], [6.2, 6.4, -8.6], 0.1, 10);
  pile.bar("dark", [10.8, 4.2, -10.4], [6.2, 6.4, -8.6], 0.018, 5);
  pile.bar("dark", [6.2, 6.4, -8.6], [6.2, 3.6, -8.6], 0.016, 5);
  pile.add("steel", new THREE.TorusGeometry(0.14, 0.035, 8, 16, Math.PI * 1.5).rotateZ(Math.PI * 0.9).translate(6.2, 3.4, -8.6));
  pile.add("steel", new THREE.CylinderGeometry(0.2, 0.2, 0.12, 14).rotateX(Math.PI / 2).translate(6.2, 6.35, -8.6));
  pile.add("machine", new THREE.CylinderGeometry(0.2, 0.2, 0.5, 14).rotateZ(Math.PI / 2).translate(10.8, 1.1, -10.1));
}

function jetty(wood: Timber, pile: Pile) {
  [[12, gap.z0], [gap.z1, 40]].forEach(([from, to]) => {
    deck(wood, 7.95, 11.05, from, to, 0.3);
    [8.35, 10.65].forEach((x) => wood.board([x - 0.13, -0.4, from], [x + 0.13, -0.09, to]));
  });
  // The last board on each side of the gap is painted, so the edge can be read.
  [gap.z0 - 0.3, gap.z1].forEach((z) => wood.board([7.92, -0.005, z], [11.08, 0.018, z + 0.3], orange));
  // What is left of the missing boards.
  wood.board([8.3, -0.38, gap.z0], [8.42, -0.2, gap.z0 + 0.7]);
  wood.post([10.7, -0.9, gap.z1 + 0.1], [10.2, -1.75, gap.z1 - 1.3], 0.07);

  const posts = [12.3, 15.4, 18.8, gap.z0 - 0.25, gap.z1 + 0.25, 27.4, 31, 34.7, 39.3];
  posts.forEach((z, index) => {
    [7.86, 11.14].forEach((x) => {
      const top = 0.95 + odd(index * 3 + x) * 0.07;
      wood.post([x + odd(index + x) * 0.05, -5, z], [x, top, z], 0.13);
      pile.add("room", new THREE.ConeGeometry(0.145, 0.07, 10).translate(x, top + 0.03, z));
      pile.add("cloth", new THREE.TorusGeometry(0.135, 0.028, 5, 14).rotateX(Math.PI / 2).translate(x, 0.8, z));
      const next = posts[index + 1];
      if (next && index !== 3) rope(pile, [x, 0.8, z], [x, 0.8, next], 0.22);
    });
    wood.board([7.8, -0.68, z - 0.1], [11.2, -0.4, z + 0.1]);
    wood.post([7.9, -1.9, z], [11.1, -0.6, z], 0.07);
  });

  quayLamps.forEach(([x, y, z]) => {
    wood.post([x, z > 12 ? -5 : 0, z], [x, y + 0.5, z], 0.075);
    const inward = x > 9.5 ? -1 : 1;
    pile.path("dark", [[x, y + 0.42, z], [x + inward * 0.35, y + 0.46, z]], 0.02, 6);
    lantern(pile, [x + inward * 0.35, y, z], 1.15);
  });
}

/** Timber beacons that mark the channel: a flat board on the left side, a pointed one on the right. */
function beacons(wood: Timber, pile: Pile) {
  gates.forEach(({ x, z }) =>
    [-1, 1].forEach((side) => {
      const at = x + side * gateHalfWidth;
      for (let leg = 0; leg < 3; leg += 1) {
        const angle = (leg / 3) * Math.PI * 2 + 0.5;
        const foot = (height: number, reach: number): Vec => [at + Math.cos(angle) * reach, height, z + Math.sin(angle) * reach];
        wood.post(foot(-6, 2.5), foot(9.3, 0.45), 0.24, leg === 0 ? orange : bone, 8);
        const next = angle + (Math.PI * 2) / 3;
        [2.4, 6].forEach((height) => {
          const reach = 2.5 - (2.05 * (height + 6)) / 15.3;
          wood.post(foot(height, reach), [at + Math.cos(next) * reach, height, z + Math.sin(next) * reach], 0.1, bare, 6);
        });
      }
      const coat: Coat = side < 0 ? ["#c26a34", 0.8] : ["#c9bd9f", 0.8];
      for (let row = 0; row < 6; row += 1) {
        const wide = side < 0 ? 1.5 : 1.75 - row * 0.3;
        wood.board([at - wide, 5.6 + row * 0.42, z + 0.62], [at + wide, 5.96 + row * 0.42, z + 0.7], coat);
      }
      wood.board([at - 0.95, 9.2, z - 0.95], [at + 0.95, 9.36, z + 0.95]);
      lantern(pile, [at, 10.6, z], 5.2);
    })
  );
}

function shed(wood: Timber, pile: Pile) {
  const [x0, x1, z0, z1] = [5, 14, 40, 48];
  const eaves = 3.45;
  deck(wood, x0, x1, z0, z1, 0.26);
  // Upright boards for the walls, painted outside and in.
  const wall = (from: number, to: number, y0: number, y1: number, place: (a: number, b: number) => [Vec, Vec], coat: Coat) => {
    const count = Math.round((to - from) / 0.24);
    for (let index = 0; index < count; index += 1) {
      const a = from + ((to - from) * index) / count;
      const b = from + ((to - from) * (index + 1)) / count;
      const [low, high] = place(a + 0.005, b - 0.005);
      wood.board([low[0], y0, low[2]], [high[0], y1, high[2]], coat);
    }
  };
  const { y0, y1, z0: w0, z1: w1 } = shedWindow;
  const west = (a: number, b: number): [Vec, Vec] => [[x0, 0, a], [x0 + 0.06, 0, b]];
  wall(z0, w0, 0, eaves, west, green);
  wall(w1, z1, 0, eaves, west, green);
  wall(w0, w1, 0, y0, west, green);
  wall(w0, w1, y1, eaves, west, green);
  wall(z0, z1, 0, eaves, (a, b) => [[x1 - 0.06, 0, a], [x1, 0, b]], green);
  wall(x0, x1, 0, eaves, (a, b) => [[a, 0, z1 - 0.06], [b, 0, z1]], green);
  wall(x0, 6, 0, eaves, (a, b) => [[a, 0, z0], [b, 0, z0 + 0.06]], green);
  wall(13, x1, 0, eaves, (a, b) => [[a, 0, z0], [b, 0, z0 + 0.06]], green);
  // Frame.
  const studs: [number, number][] = [[5.13, 40.13], [5.13, 47.87], [13.87, 40.13], [13.87, 47.87], [5.13, 44.6], [13.87, 44], [9.5, 47.87]];
  studs.forEach(([x, z]) => wood.board([x - 0.07, 0, z - 0.07], [x + 0.07, eaves, z + 0.07]));
  [6, 13].forEach((x) => wood.board([x - 0.09, 0, z0 - 0.04], [x + 0.09, eaves, z0 + 0.18], bone));
  [z0 + 0.12, z1 - 0.12].forEach((z) => wood.board([x0, eaves - 0.2, z - 0.09], [x1, eaves, z + 0.09]));
  [x0 + 0.12, x1 - 0.12].forEach((x) => wood.board([x - 0.08, eaves - 0.18, z0], [x + 0.08, eaves, z1]));

  // Gable ends, with a painted edge board, and rafters.
  const ridge = 5;
  const middle = (x0 + x1) / 2;
  [z0, z1 - 0.06].forEach((z) => {
    for (let x = x0; x < x1 - 0.1; x += 0.225) {
      const top = ridge - ((ridge - eaves) * Math.abs(x + 0.1125 - middle)) / 4.5;
      wood.board([x + 0.005, eaves, z], [x + 0.22, top + 0.03, z + 0.06], green);
    }
  });
  [z0 - 0.1, z1 + 0.1].forEach((z) =>
    [-1, 1].forEach((side) => {
      wood.post([middle + side * 5, eaves - 0.17, z], [middle, ridge + 0.03, z], 0.13, bone, 4, 1);
    })
  );
  for (let z = 41.2; z < 47.9; z += 1.6) {
    [-1, 1].forEach((side) => wood.post([middle + side * 4.5, eaves, z], [middle, ridge - 0.1, z], 0.07, bare, 4, 1));
    wood.board([x0 + 0.1, eaves - 0.02, z - 0.05], [x1 - 0.1, eaves + 0.12, z + 0.05]);
  }
  // Ribbed tin roof.
  [-1, 1].forEach((side) => {
    const slope = Math.atan2(ridge - eaves, 4.5);
    const long = 5.15 / Math.cos(slope);
    const sheet = new THREE.PlaneGeometry(long, 9, 1, 118).rotateX(-Math.PI / 2);
    const { position } = sheet.attributes;
    for (let index = 0; index < position.count; index += 1) position.setY(index, Math.sin(position.getZ(index) * 41) * 0.022);
    sheet.computeVertexNormals();
    const under = sheet.clone();
    under.index!.array.reverse();
    under.computeVertexNormals();
    [sheet, under].forEach((face, layer) =>
      pile.add("room", face.rotateZ(-side * slope).translate(middle + side * 2.55, (ridge + eaves) / 2 + 0.07 - layer * 0.02, 44))
    );
  });
  pile.bar("steel", [middle, ridge + 0.12, 39.5], [middle, ridge + 0.12, 48.5], 0.09);

  // Window over the bench: frame, bars and a shelf.
  wood.board([x0 - 0.06, y0 - 0.09, w0 - 0.09], [x0 + 0.16, y0, w1 + 0.09], bone);
  wood.board([x0 - 0.06, y1, w0 - 0.09], [x0 + 0.14, y1 + 0.09, w1 + 0.09], bone);
  [w0 - 0.045, (w0 + w1) / 2, w1 + 0.045].forEach((z) => wood.board([x0 - 0.04, y0, z - 0.045], [x0 + 0.12, y1, z + 0.045], bone));
  wood.board([x0, (y0 + y1) / 2 - 0.02, w0], [x0 + 0.05, (y0 + y1) / 2 + 0.02, w1], bone);
}

function shedInside(wood: Timber, pile: Pile) {
  // Bench.
  for (let index = 0; index < 4; index += 1) wood.board([5.22 + index * 0.295, 0.83, 41.4], [5.5 + index * 0.295, 0.9, 44.6]);
  [41.5, 43, 44.4].forEach((z) => [5.35, 6.2].forEach((x) => wood.board([x - 0.05, 0, z - 0.05], [x + 0.05, 0.83, z + 0.05])));
  wood.board([5.3, 0.25, 41.45], [6.25, 0.3, 44.5]);
  wood.board([6.2, 0.68, 41.42], [6.26, 0.83, 44.58], green);
  // Mail scales: a post, a beam and two pans.
  pile.box("dark", [5.55, 0.9, 41.65], [5.95, 0.96, 42.2]);
  pile.bar("rail", [5.75, 0.96, 41.92], [5.75, 1.42, 41.92], 0.02);
  pile.bar("rail", [5.75, 1.38, 41.62], [5.75, 1.44, 42.22], 0.014);
  [[41.62, 1.1], [42.22, 1.16]].forEach(([z, y]) => {
    pile.add("rail", new THREE.CylinderGeometry(0.14, 0.1, 0.03, 20).translate(5.75, y, z));
    [-0.1, 0.1].forEach((x) => pile.bar("dark", [5.75 + x, y, z], [5.75, 1.41, z], 0.004, 4));
  });
  // Tin mug, stamps and a tied stack of letters.
  pile.add("room", new THREE.CylinderGeometry(0.05, 0.045, 0.1, 16).translate(6.1, 0.95, 44.2));
  pile.add("room", new THREE.TorusGeometry(0.03, 0.008, 5, 12).translate(6.16, 0.95, 44.2));
  [43.72, 43.86].forEach((z) => {
    pile.add("dark", new THREE.CylinderGeometry(0.035, 0.035, 0.05, 12).translate(5.45, 0.925, z));
    pile.add("door", new THREE.CylinderGeometry(0.014, 0.022, 0.09, 10).translate(5.45, 0.99, z));
  });
  for (let index = 0; index < 6; index += 1) {
    const skew = odd(index + 9) * 0.02;
    pile.box("paper", [5.45 + skew, 0.9 + index * 0.012, 44.05 + skew], [5.67 + skew, 0.91 + index * 0.012, 44.37 + skew]);
  }
  pile.box("cloth", [5.55, 0.9, 44.03], [5.57, 0.98, 44.4]);

  // Pigeonholes. Almost all of them are empty.
  const [rx0, rx1, rz0, rz1] = [13.3, 13.85, 41.4, 46.6];
  const columns = 10;
  const rows = 6;
  wood.board([rx1 - 0.03, 0, rz0], [rx1, 2.2, rz1], green);
  for (let row = 0; row <= rows; row += 1) {
    const y = 0.86 + (1.32 * row) / rows;
    wood.board([rx0, y - 0.012, rz0], [rx1, y + 0.012, rz1], green);
  }
  for (let column = 0; column <= columns; column += 1) {
    const z = rz0 + ((rz1 - rz0) * column) / columns;
    wood.board([rx0 + 0.005, 0.86, z - 0.012], [rx1, 2.18, z + 0.012], green);
  }
  for (let index = 0; index < 4; index += 1) wood.board([12.92 + index * 0.24, 0.78, rz0], [13.15 + index * 0.24, 0.84, rz1]);
  [rz0 + 0.05, 43.1, 44.9, rz1 - 0.05].forEach((z) => wood.board([12.95, 0, z - 0.04], [13.03, 0.78, z + 0.04]));
  wood.board([12.95, 0.22, rz0], [13.8, 0.26, rz1]);
  const cell = (rz1 - rz0) / columns;
  [[1, 4], [3, 2], [6, 3], [7, 1], [8, 4]].forEach(([column, row], hole) => {
    const y = 0.875 + (1.32 * row) / rows;
    for (let letter = 0; letter < 2 + (hole % 3); letter += 1) {
      const z = rz0 + cell * column + 0.08 + odd(hole * 5 + letter) * 0.03;
      pile.box("paper", [rx0 + 0.04 + odd(letter) * 0.03, y + letter * 0.012, z], [rx1 - 0.1, y + 0.009 + letter * 0.012, z + 0.32]);
    }
  });
  // A bone-white label under every hole.
  for (let row = 0; row < rows; row += 1)
    for (let column = 0; column < columns; column += 1) {
      const y = 0.86 + (1.32 * row) / rows;
      const z = rz0 + cell * (column + 0.5);
      pile.box("paper", [rx0 - 0.008, y - 0.014, z - 0.07], [rx0 - 0.002, y + 0.016, z + 0.07]);
    }
  // Folded sacks and a hand cart's worth of nothing.
  [0, 1, 2].forEach((index) => pile.box("cloth", [13, 0.27 + index * 0.07, 42 + odd(index) * 0.05], [13.65, 0.33 + index * 0.07, 42.8 + odd(index) * 0.05]));

  // Stove with a pipe through the wall.
  pile.add("dark", new THREE.CylinderGeometry(0.3, 0.34, 0.75, 18).translate(5.8, 0.52, 47.1));
  pile.add("dark", new THREE.CylinderGeometry(0.36, 0.36, 0.05, 18).translate(5.8, 0.92, 47.1));
  pile.path("dark", [[5.8, 0.9, 47.1], [5.8, 2.7, 47.1], [5.8, 4.6, 47.4]], 0.08, 10);
  [[5.6, 46.9], [6, 46.9], [5.6, 47.3], [6, 47.3]].forEach(([x, z]) => pile.bar("dark", [x, 0, z], [x, 0.2, z], 0.025, 5));
  pile.add("room", new THREE.CylinderGeometry(0.1, 0.14, 0.17, 16).translate(5.8, 1.03, 47.05));
  pile.bar("room", [5.9, 1.05, 47], [6.02, 1.12, 46.92], 0.018, 6);

  const [lx, ly, lz] = shedLamp;
  pile.bar("dark", [lx, 3.45, lz], [lx, ly + 0.4, lz], 0.008, 4);
  lantern(pile, [lx, ly, lz], 1.3);
}

/** Everything on the quay that never moves. */
export function buildQuay() {
  const wood = new Timber();
  const pile = new Pile();
  stage(wood, pile);
  jetty(wood, pile);
  beacons(wood, pile);
  shed(wood, pile);
  shedInside(wood, pile);
  return { wood: wood.join(), pieces: pile.join() };
}

/** A flat-bottomed boat, with its middle at the origin and its bow along -z. */
export function buildBoat() {
  const wood = new Timber();
  const half = (z: number) => 0.78 * Math.sqrt(Math.max(0.03, 1 - Math.pow(Math.abs(z + 0.3) / 2.6, 2.6)));
  const steps = 9;
  for (let row = 0; row < 3; row += 1) {
    for (let step = 0; step < steps; step += 1) {
      const [a, b] = [-2.4 + (4.6 * step) / steps, -2.4 + (4.6 * (step + 1)) / steps];
      const lift = (z: number) => 0.05 + row * 0.17 + Math.max(0, -z - 0.8) ** 2 * 0.07;
      [-1, 1].forEach((side) => {
        const out = 0.8 + row * 0.1;
        const [p, q] = [new THREE.Vector3(side * half(a) * out, lift(a), a), new THREE.Vector3(side * half(b) * out, lift(b), b)];
        wood.strake(p, q, 0.19, row === 2 ? orange : bone);
      });
    }
  }
  wood.board([-0.55, -0.02, -1.7], [0.55, 0.03, 2]);
  [-0.9, 0.5, 1.7].forEach((z) => wood.board([-half(z) * 0.9, 0.3, z - 0.13], [half(z) * 0.9, 0.34, z + 0.13]));
  wood.board([-0.42, 0, 2.12], [0.42, 0.52, 2.18], bone);
  wood.post([-0.35, 0.4, -1.4], [0.25, 0.46, 1.9], 0.025);
  return wood.join();
}

/** Where the boat lies, and the height of the water there. */
export const boatPlace: Vec = [14.1, -1.62, 5.2];
