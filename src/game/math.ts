import * as THREE from "three";

export const tmpVec3A = new THREE.Vector3();
export const tmpVec3B = new THREE.Vector3();
export const tmpQuat = new THREE.Quaternion();

export function damp(current: number, target: number, lambda: number, dt: number) {
  return THREE.MathUtils.damp(current, target, lambda, dt);
}

export function vec3FromTuple(tuple: [number, number, number]) {
  return new THREE.Vector3(tuple[0], tuple[1], tuple[2]);
}

export function clampVectorLength(vector: THREE.Vector3, max: number) {
  const length = vector.length();
  if (length > max && length > 0) {
    vector.multiplyScalar(max / length);
  }
  return vector;
}
