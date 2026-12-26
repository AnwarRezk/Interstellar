import * as THREE from "three";
import { Pile, type Vec } from "../mission/pile";

export const hoopRadius = 13;
export const hoopLamps = 10;
export const hoopLamp = (index: number): Vec => {
  const angle = (index / hoopLamps) * Math.PI * 2;
  return [Math.cos(angle) * hoopRadius, Math.sin(angle) * hoopRadius + 5, 1.4];
};
/** The one lamp that was still on. */
export const lastLamp: Vec = [0, 30, 0];

/** Relay Three: a mast through a wheel of lamps, a listening bowl made of slats, and three anchors in the ice. */
export function buildRelay() {
  const pile = new Pile();
  // Mast and hub.
  pile.add("room", new THREE.CylinderGeometry(2.6, 3.2, 17, 8).translate(0, 3, 0));
  [-4.5, 0, 4.5, 9].forEach((y) => pile.add("steel", new THREE.CylinderGeometry(3.35, 3.35, 0.5, 8).translate(0, y, 0)));
  pile.add("door", new THREE.CylinderGeometry(1.9, 2.6, 2.4, 8).translate(0, 12.7, 0));
  // Three bands for Relay Three.
  [5.7, 6.7, 7.7].forEach((y) => pile.add("door", new THREE.CylinderGeometry(2.86, 2.9, 0.55, 8).translate(0, y, 0)));
  [0, 1, 2].forEach((leg) => {
    const angle = (leg / 3) * Math.PI * 2 + 0.5;
    const [x, z] = [Math.cos(angle), Math.sin(angle)];
    pile.bar("steel", [x * 1.6, 13.5, z * 1.6], [x * 0.3, 28, z * 0.3], 0.16, 6);
    for (let rung = 0; rung < 6; rung += 1) {
      const next = angle + (Math.PI * 2) / 3;
      const wide = 1.6 - rung * 0.21;
      const y = 14 + rung * 2.3;
      pile.bar("steel", [x * wide, y, z * wide], [Math.cos(next) * wide, y, Math.sin(next) * wide], 0.09, 5);
    }
    // Long legs that end in screws, drilled into the moon's ice once, and hanging loose since.
    pile.bar("steel", [x * 2.4, -4, z * 2.4], [x * 13, -23, z * 13], 0.34, 8);
    pile.bar("steel", [x * 2.4, 1, z * 2.4], [x * 9, -16, z * 9], 0.16, 6);
    pile.add("machine", new THREE.CylinderGeometry(0.8, 0.8, 3, 10).translate(x * 13, -24, z * 13));
    pile.add("steel", new THREE.ConeGeometry(0.7, 4, 10).rotateX(Math.PI).translate(x * 13, -27.4, z * 13));
  });
  // The wheel, on spokes.
  pile.add("rail", new THREE.TorusGeometry(hoopRadius, 0.42, 8, 60).translate(0, 5, 0));
  pile.add("steel", new THREE.TorusGeometry(hoopRadius - 1.6, 0.16, 6, 60).translate(0, 5, 0));
  for (let index = 0; index < hoopLamps; index += 1) {
    const [x, y] = hoopLamp(index);
    pile.bar("steel", [x * 0.24, 5 + (y - 5) * 0.24, 0], [x, y, 0], 0.14, 6);
    pile.add("dark", new THREE.CylinderGeometry(0.8, 0.95, 1.1, 12).rotateX(Math.PI / 2).translate(x, y, 0.55));
  }
  // The bowl looks up, towards the wormhole. Slats with gaps, so ice falls through.
  const bowl = new THREE.Matrix4().compose(new THREE.Vector3(0, 20, -3), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.22, 0.57, -0.79)), new THREE.Vector3(1, 1, 1));
  for (let slat = 0; slat < 7; slat += 1) {
    const wide = 2.2 + slat * 1.35;
    const lift = wide * wide * 0.034;
    pile.add(slat === 6 ? "door" : "fitting", new THREE.CylinderGeometry(wide + 0.95, wide, 0.55, 40, 1, true).translate(0, lift, 0).applyMatrix4(bowl));
  }
  for (let rib = 0; rib < 8; rib += 1) {
    const angle = (rib / 8) * Math.PI * 2;
    const at = (wide: number): Vec => {
      const place = new THREE.Vector3(Math.cos(angle) * wide, wide * wide * 0.034 - 0.35, Math.sin(angle) * wide).applyMatrix4(bowl);
      return [place.x, place.y, place.z];
    };
    pile.path("steel", [at(1), at(4), at(7.5), at(11.2)], 0.15, 5);
  }
  const tip = new THREE.Vector3(0, 9, 0).applyMatrix4(bowl);
  [0, 1, 2].forEach((leg) => {
    const foot = new THREE.Vector3(Math.cos(leg * 2.09) * 6, 1.4, Math.sin(leg * 2.09) * 6).applyMatrix4(bowl);
    pile.bar("steel", [foot.x, foot.y, foot.z], [tip.x, tip.y, tip.z], 0.1, 5);
  });
  pile.add("door", new THREE.SphereGeometry(0.8, 14, 10).translate(tip.x, tip.y, tip.z));
  // Boxes and a cable drum round the foot.
  pile.box("machine", [-4.4, -5, 1.2], [-1.6, -1.6, 4.4]);
  pile.box("fitting", [1.8, -4.4, 1.6], [4.6, -1, 3.8]);
  pile.add("steel", new THREE.CylinderGeometry(1.5, 1.5, 2.6, 18).rotateZ(Math.PI / 2).translate(0, -6.6, 1));
  return pile.join();
}

/** Ice that has grown on it. It lets go when the relay warms up. */
export const crust = Array.from({ length: 34 }, (_, index) => {
  const pick = (salt: number) => Math.abs(Math.sin(index * 91.7 + salt * 47.3) * 43758.5453) % 1;
  const angle = pick(1) * Math.PI * 2;
  const onHoop = index % 2 === 0;
  const place: Vec = onHoop
    ? [Math.cos(angle) * hoopRadius, 5 + Math.sin(angle) * hoopRadius, 0.2]
    : [Math.cos(angle) * 2.9, -5 + pick(2) * 17, Math.sin(angle) * 2.9];
  return { place, size: 0.7 + pick(3) * 1.5, way: [Math.cos(angle) * (onHoop ? 1 : 0.8), (onHoop ? Math.sin(angle) : 0.2) + pick(4) * 0.4 - 0.2, Math.sin(angle) * 0.7 + 0.5] as Vec, own: pick(5) };
});
