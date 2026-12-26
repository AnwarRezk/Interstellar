import * as THREE from "three";

/** A canvas mail sack, one metre tall, standing on its base: sagging, folded towards the neck, and tied. */
export function makeSackGeometry() {
  const profile: [number, number][] = [[0, 0], [0.24, 0.0], [0.34, 0.05], [0.39, 0.17], [0.385, 0.33], [0.34, 0.5], [0.25, 0.64], [0.14, 0.73], [0.085, 0.77], [0.1, 0.8], [0.17, 0.88], [0.19, 0.95], [0.12, 0.92], [0, 0.9]];
  const curve = new THREE.CatmullRomCurve3(profile.map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const outline = curve.getPoints(42).map(({ x, y }) => new THREE.Vector2(Math.max(0, x), y));
  const geometry = new THREE.LatheGeometry(outline, 56);
  const { position } = geometry.attributes;
  const colours = new Float32Array(position.count * 3);
  const canvas = new THREE.Color("#b08a55");
  const cord = new THREE.Color("#3f6257");
  const mixed = new THREE.Color();
  for (let index = 0; index < position.count; index += 1) {
    const [x, y, z] = [position.getX(index), position.getY(index), position.getZ(index)];
    const angle = Math.atan2(x, z);
    const neck = THREE.MathUtils.smoothstep(y, 0.42, 0.76);
    const folds = Math.sin(angle * 13) * 0.5 + Math.sin(angle * 7 + 1) * 0.5;
    // Letters and parcels push the canvas out, and it leans a little.
    const lumps = Math.sin(angle * 3 + y * 9) * 0.045 + Math.sin(angle * 5 - y * 14 + 2) * 0.03 + Math.sin(y * 23 + angle * 2) * 0.012;
    const size = 1 + folds * 0.13 * neck + lumps * (1 - neck);
    position.setXYZ(index, x * size + y * y * 0.05, y * (1 + 0.02 * Math.sin(angle * 2)), z * size * 0.92);
    const crease = 1 - 0.38 * neck * (0.5 - folds * 0.5) - 0.3 * THREE.MathUtils.smoothstep(0.12 - y, 0, 0.12);
    const tied = y > 0.745 && y < 0.79;
    const band = Math.abs(y - 0.36) < 0.035;
    mixed.copy(tied || band ? cord : canvas).multiplyScalar(crease * (0.86 + 0.14 * Math.sin(index * 12.9898)));
    mixed.toArray(colours, index * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export const makeSackMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
