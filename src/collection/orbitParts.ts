import * as THREE from "three";
import { Pile, type Vec } from "../mission/pile";

/** Half the container's length, and where the ring sits: out on the side the camera is, so the line never hides behind the drum. */
export const halfLength = 4;
export const drumRadius = 1.7;
export const ringPlace = new THREE.Vector3(2.5, 0, halfLength);

const onDrum = (angle: number, radius: number, z: number): Vec => [Math.cos(angle) * radius, Math.sin(angle) * radius, z];

/** Container Nine: a mail drum with a towing end (+z), a door end (-z), and one side torn open. */
export function buildContainer() {
  const pile = new Pile();
  const torn = { from: 1.05, to: 1.75, z0: -1.9, z1: -0.35 };
  // Skin, in curved plates that stand a little proud of the frame.
  const plates = 12;
  const rings = [-3.3, -1.95, -0.3, 1.35, 3];
  pile.add("dark", new THREE.CylinderGeometry(drumRadius - 0.1, drumRadius - 0.1, 6.4, 24, 1).rotateX(Math.PI / 2).translate(0, 0, -0.15));
  rings.slice(1).forEach((z1, bay) => {
    const z0 = rings[bay];
    for (let index = 0; index < plates; index += 1) {
      const from = (index / plates) * Math.PI * 2;
      const middle = from + Math.PI / plates;
      const open = bay === 1 && middle > torn.from && middle < torn.to;
      if (open) continue;
      const wide = (Math.PI * 2) / plates - 0.022;
      const shape = new THREE.Shape();
      shape.absarc(0, 0, drumRadius, from + 0.011, from + 0.011 + wide, false);
      shape.absarc(0, 0, drumRadius - 0.09, from + 0.011 + wide, from + 0.011, true);
      const part = bay === 3 ? "door" : Math.abs(Math.cos(middle)) < 0.75 && (index * 5 + bay * 7) % 4 === 0 ? "fitting" : "hull";
      pile.add(part, new THREE.ExtrudeGeometry(shape, { depth: z1 - z0 - 0.07, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, z0 + 0.035));
    }
  });
  // What the tear left: bent strips of skin, and the sacks inside held by a net.
  [1.1, 1.35, 1.6].forEach((angle, index) => {
    const strip = new THREE.BoxGeometry(0.34, 0.03, 0.7 + index * 0.16);
    strip.translate(0, 0, 0.35).rotateX(-0.7 - index * 0.3).rotateZ(angle - Math.PI / 2);
    const [x, y] = onDrum(angle, drumRadius - 0.02, 0);
    pile.add("hull", strip.translate(x, y, -0.42 - index * 0.05).rotateY(0));
  });
  for (let index = 0; index < 5; index += 1) {
    const angle = 1.12 + (index % 3) * 0.28;
    const [x, y, z] = onDrum(angle, 1.33, -1.65 + index * 0.27);
    pile.add("cloth", new THREE.SphereGeometry(0.36, 14, 10).scale(1, 0.75, 1.15).rotateZ(index).translate(x, y, z));
  }
  for (let index = 0; index < 5; index += 1) {
    const angle = 1.1 + index * 0.15;
    pile.bar("rail", onDrum(angle, 1.66, -1.9), onDrum(angle, 1.66, -0.35), 0.012, 4);
    const z = -1.75 + index * 0.33;
    pile.path("rail", [onDrum(1.05, 1.66, z), onDrum(1.4, 1.69, z), onDrum(1.75, 1.66, z)], 0.012, 4);
  }
  // Hoops with lugs, and long rails for the hooks of a loading crane.
  rings.forEach((z) => {
    pile.add("steel", new THREE.TorusGeometry(drumRadius + 0.03, 0.075, 8, 48).translate(0, 0, z));
    for (let index = 0; index < 8; index += 1) {
      const angle = (index / 8) * Math.PI * 2 + 0.2;
      const lug = new THREE.BoxGeometry(0.2, 0.16, 0.2).rotateZ(angle);
      pile.add("steel", lug.translate(...onDrum(angle, drumRadius + 0.08, z)));
    }
  });
  [0.52, Math.PI - 0.52, Math.PI + 0.52, -0.52].forEach((angle) => {
    pile.bar("rail", onDrum(angle, drumRadius + 0.24, -3.1), onDrum(angle, drumRadius + 0.24, 2.8), 0.05);
    [-3.1, -1.6, 0, 1.4, 2.8].forEach((z) => pile.bar("steel", onDrum(angle, drumRadius - 0.02, z), onDrum(angle, drumRadius + 0.24, z), 0.04, 6));
  });
  // Door end: a dished lid with a wheel and clamps.
  pile.add("room", new THREE.SphereGeometry(1.95, 32, 8, 0, Math.PI * 2, 0, 0.98).rotateX(-Math.PI / 2).translate(0, 0, -2.42));
  pile.add("steel", new THREE.TorusGeometry(0.5, 0.045, 8, 28).translate(0, 0, -4.48));
  [0, 1, 2].forEach((spoke) => pile.bar("steel", onDrum((spoke * Math.PI) / 3, 0.5, -4.48), onDrum((spoke * Math.PI) / 3 + Math.PI, 0.5, -4.48), 0.03, 6));
  pile.bar("steel", [0, 0, -4.3], [0, 0, -4.52], 0.09, 10);
  for (let index = 0; index < 10; index += 1) {
    const angle = (index / 10) * Math.PI * 2;
    pile.bar("steel", onDrum(angle, 1.72, -3.36), onDrum(angle, 1.42, -3.72), 0.055, 6);
  }
  // Towing end: a cone, a cross bar, and braces to the hoop.
  pile.add("door", new THREE.CylinderGeometry(0.7, 1.62, 0.75, 32).rotateX(Math.PI / 2).translate(0, 0, 3.38));
  pile.add("steel", new THREE.CylinderGeometry(0.62, 0.7, 0.16, 24).rotateX(Math.PI / 2).translate(0, 0, 3.82));
  pile.bar("door", [-2.5, 0, 3.92], [2.5, 0, 3.92], 0.11, 12);
  [-1, 1].forEach((side) => {
    pile.bar("steel", [side * 2.2, 0, 3.9], [side * 1.55, 0.6, 3.05], 0.05, 6);
    pile.bar("steel", [side * 2.2, 0, 3.9], [side * 1.55, -0.6, 3.05], 0.05, 6);
    pile.add("steel", new THREE.CylinderGeometry(0.17, 0.17, 0.16, 14).rotateZ(Math.PI / 2).translate(side * 2.42, 0, 3.92));
  });
  // The eye that broke when it slipped off its hook.
  pile.add("steel", new THREE.TorusGeometry(0.42, 0.09, 8, 20, Math.PI * 1.15).rotateX(Math.PI / 2).rotateZ(0.3).translate(0, -1.95, 0.6));
  pile.box("steel", [-0.4, -1.86, 0.25], [0.4, -1.68, 0.95]);
  // A dead solar strip and a bent aerial.
  for (let index = 0; index < 6; index += 1) pile.box("screen", [-0.42, -1.76, -2.9 + index * 0.42], [0.42, -1.72, -2.54 + index * 0.42]);
  pile.path("dark", [[-0.9, 1.45, 2.3], [-1.05, 1.95, 2.35], [-1.6, 2.15, 2.6]], 0.02, 5);
  return pile.join();
}

/** Curved panels for the stencils, one on each side. */
export function markPanel(side: 1 | -1) {
  const long = 4.4;
  const tall = 1.25;
  const geometry = new THREE.PlaneGeometry(long, tall, 1, 10);
  const { position } = geometry.attributes;
  for (let index = 0; index < position.count; index += 1) {
    const angle = position.getY(index);
    const along = position.getX(index);
    position.setXYZ(index, side * Math.cos(angle) * (drumRadius + 0.012), Math.sin(angle) * (drumRadius + 0.012), -side * along - 0.3);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export const picketHooks = 9;
/** Middle height and direction of each arm of the Picket. */
export const picketArm = (index: number) => ({ y: -30 + index * 8, side: index % 2 ? 1 : -1 });

/** The Picket: a lattice mast with a hook for every container, two solar blades, and a lamp on top. */
export function buildPicket() {
  const pile = new Pile();
  const wide = 1.5;
  const [low, high] = [-46, 45];
  const legs: [number, number][] = [[-wide, -wide], [wide, -wide], [wide, wide], [-wide, wide]];
  legs.forEach(([x, z]) => pile.bar("room", [x, low, z], [x, high, z], 0.2, 8));
  const bays = 26;
  const tall = (high - low) / bays;
  for (let bay = 0; bay < bays; bay += 1) {
    const y = low + bay * tall;
    legs.forEach(([x, z], leg) => {
      const [nx, nz] = legs[(leg + 1) % 4];
      pile.bar("steel", [x, y, z], [nx, y, nz], 0.09, 5);
      pile.bar("steel", (bay + leg) % 2 ? [x, y, z] : [nx, y, nz], (bay + leg) % 2 ? [nx, y + tall, nz] : [x, y + tall, z], 0.075, 5);
    });
  }
  for (let index = 0; index < picketHooks; index += 1) {
    const { y, side } = picketArm(index);
    const at = (x: number, up: number, z = 0): Vec => [side * x, y + up, z];
    pile.bar("room", at(1.2, 0), at(13, 0.6), 0.3, 10);
    pile.bar("steel", at(1.4, 4.4), at(10.8, 0.7), 0.09, 6);
    [-1, 1].forEach((z) => pile.bar("steel", at(1.4, 0, z * 1.5), at(8, 0.35, 0), 0.1, 6));
    pile.add("steel", new THREE.CylinderGeometry(0.6, 0.6, 0.9, 16).rotateX(Math.PI / 2).translate(...at(13, 0.6)));
    pile.bar("steel", at(13, 0.4), at(13, -1.4), 0.12, 8);
    pile.add("door", new THREE.TorusGeometry(1.15, 0.24, 8, 22, Math.PI * 1.35).rotateZ(side > 0 ? Math.PI * 0.95 : Math.PI * 0.7).translate(...at(13, -2.5)));
    // Two padded arms that used to steady a container.
    [-1, 1].forEach((z) => {
      pile.path("steel", [at(11.6, 0.5), at(11.6, -1.2, z * 1.7), at(11.9, -3.4, z * 2.1)], 0.1, 6);
      pile.add("dark", new THREE.CylinderGeometry(0.28, 0.28, 0.9, 10).translate(...at(11.9, -3.6, z * 2.1)));
    });
    const plate = at(4.6, 0.35);
    pile.box("fitting", [plate[0] - 1, plate[1] - 1, 0.32], [plate[0] + 1, plate[1] + 1, 0.42]);
    pile.box("fitting", [plate[0] - 1, plate[1] - 1, -0.42], [plate[0] + 1, plate[1] + 1, -0.32]);
  }
  // Power, tanks and thrusters at the foot.
  pile.box("machine", [-2.6, -45, -2.6], [2.6, -40, 2.6]);
  [-1, 1].forEach((side) => {
    pile.bar("steel", [side * 2.6, -42.5, 0], [side * 24, -42.5, 0], 0.16, 8);
    for (let panel = 0; panel < 6; panel += 1) {
      const x = side * (5.2 + panel * 3.3);
      pile.box("screen", [x - 1.5, -46.4, -0.06], [x + 1.5, -38.6, 0.06]);
      pile.box("room", [x - 1.62, -46.5, -0.09], [x - 1.5, -38.5, 0.09]);
      pile.box("room", [x + 1.5, -46.5, -0.09], [x + 1.62, -38.5, 0.09]);
    }
    pile.add("room", new THREE.SphereGeometry(1.7, 24, 16).translate(side * 1.9, -36.6, 2.6));
  });
  pile.add("machine", new THREE.CylinderGeometry(1.1, 1.9, 2.4, 20, 1, true).translate(0, -46.6, 0));
  // Lamp house: a gallery, a cage and a ribbed lens.
  pile.add("steel", new THREE.CylinderGeometry(3.6, 2.6, 0.5, 24).translate(0, 45.2, 0));
  pile.add("rail", new THREE.TorusGeometry(3.5, 0.09, 6, 32).rotateX(Math.PI / 2).translate(0, 46.9, 0));
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2;
    pile.bar("rail", [Math.cos(angle) * 3.5, 45.4, Math.sin(angle) * 3.5], [Math.cos(angle) * 3.5, 46.9, Math.sin(angle) * 3.5], 0.06, 5);
    if (index % 2 === 0) pile.bar("steel", [Math.cos(angle) * 2.5, 45.4, Math.sin(angle) * 2.5], [Math.cos(angle) * 2.5, 51.6, Math.sin(angle) * 2.5], 0.09, 6);
  }
  for (let index = 0; index < 7; index += 1) {
    const share = Math.abs(index - 3) / 3;
    pile.add("glass", new THREE.CylinderGeometry(1.9 - share * 0.5, 1.9 - share * 0.5, 0.6, 24).translate(0, 46.4 + index * 0.72, 0));
  }
  pile.add("door", new THREE.ConeGeometry(3.1, 1.8, 24).translate(0, 52.5, 0));
  pile.bar("steel", [0, 53, 0], [0, 58, 0], 0.07, 6);
  return pile.join();
}
