import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Part = "hull" | "room" | "deck" | "machine" | "door" | "step" | "rail" | "steel" | "dark" | "stripe" | "glass" | "screen" | "tube" | "fitting" | "cloth" | "blanket" | "paper" | "rust";

export type Vec = readonly [number, number, number];

/** Collects simple shapes and joins them, so the whole station draws in a handful of calls. */
export class Pile {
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
