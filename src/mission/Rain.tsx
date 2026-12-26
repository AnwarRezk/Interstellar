import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { airUniforms } from "./atmosphere";
import { controlRoom } from "./level";
import { lampGlowShader, shelterShader } from "./shelter";

const dropCount = 1500;
const splashCount = 3200;

const dropVertex = /* glsl */ `
  uniform float time;
  uniform vec3 eye;
  attribute vec2 corner;
  varying float along;
  varying vec3 tint;
  const vec3 size = vec3(40.0, 26.0, 40.0);
  ${shelterShader}
  ${lampGlowShader}
  void main() {
    const vec3 fall = vec3(6.5, -25.0, 9.0);
    vec3 drop = mod(position * size + fall * time - eye + size * 0.5, size) - size * 0.5 + eye;
    vec3 toEye = eye - drop;
    float away = length(toEye);
    // Never thinner than about a pixel far away, so distant rain does not sparkle.
    float width = max(0.0025, away * 0.0006);
    vec3 side = normalize(cross(fall, toEye)) * width;
    along = corner.y;
    tint = vec3(0.5, 0.6, 0.66) * (0.4 + 0.6 * smoothstep(20.0, 5.0, away)) + lampGlow(drop) * 5.0;
    tint *= smoothstep(20.0, 12.0, away) * smoothstep(1.2, 4.0, away);
    if (sheltered(drop)) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    gl_Position = projectionMatrix * viewMatrix * vec4(drop + side * corner.x - fall * corner.y * 0.03, 1.0);
  }
`;

const dropFragment = /* glsl */ `
  varying float along;
  varying vec3 tint;
  void main() {
    gl_FragColor = vec4(tint * (1.0 - along) * 0.3, 1.0);
  }
`;

const splashVertex = /* glsl */ `
  uniform float time;
  uniform float pixels;
  attribute float seed;
  varying vec3 tint;
  varying float age;
  ${lampGlowShader}
  void main() {
    float beat = time * 2.2 + seed * 31.0;
    age = fract(beat) * 4.0;
    vec3 place = position;
    place.xz += (fract(vec2(seed * 91.7, seed * 57.3) + floor(beat) * vec2(0.37, 0.71)) - 0.5) * 0.9;
    vec4 seen = viewMatrix * vec4(place, 1.0);
    float away = -seen.z;
    gl_Position = projectionMatrix * seen;
    gl_PointSize = pixels * 0.13 / max(away, 0.4);
    tint = (vec3(0.4, 0.48, 0.52) + lampGlow(place) * 4.0) * smoothstep(24.0, 8.0, away);
    if (age > 1.0 || away > 24.0) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  }
`;

const splashFragment = /* glsl */ `
  varying vec3 tint;
  varying float age;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    p.y = 1.0 - gl_PointCoord.y;
    // A small crown that opens and falls apart.
    float open_ = 0.25 + age * 0.6;
    float crown = smoothstep(0.16, 0.0, abs(length(p * vec2(1.0, 1.5)) - open_)) * smoothstep(0.75, 0.2, p.y);
    gl_FragColor = vec4(tint * crown * (1.0 - age) * 1.1, 1.0);
  }
`;

/** Everything flat that the rain lands on: x0, x1, z0, z1, height. */
const wetGround = [
  [-42, -26, -8, 8, 0],
  [-26, -8, -1.5, 1.5, 0],
  [-8, controlRoom.x0 - 0.3, -1.8, 9, 0],
  [controlRoom.x0, 14, 6.3, 9, 0],
  [-5.6, 14, -9, -6.3, 0],
  [8.3, 14, -6.3, 6.3, 0],
  [-4.3, 9.8, -6.3, 6.3, controlRoom.roof],
  [-3.4, 1, -2, 2, 14]
];

function makeDrops() {
  const positions = new Float32Array(dropCount * 12);
  const corners = new Float32Array(dropCount * 8);
  const faces: number[] = [];
  for (let index = 0; index < dropCount; index += 1) {
    const place = [Math.random(), Math.random(), Math.random()];
    positions.set([...place, ...place, ...place, ...place], index * 12);
    corners.set([-1, 0, 1, 0, 1, 1, -1, 1], index * 8);
    const a = index * 4;
    faces.push(a, a + 1, a + 2, a, a + 2, a + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("corner", new THREE.BufferAttribute(corners, 2));
  geometry.setIndex(faces);
  return geometry;
}

function makeSplashes() {
  const areas = wetGround.map(([x0, x1, z0, z1]) => (x1 - x0) * (z1 - z0));
  const total = areas.reduce((sum, area) => sum + area, 0);
  const positions: number[] = [];
  wetGround.forEach(([x0, x1, z0, z1, y], index) => {
    const count = Math.round((areas[index] / total) * splashCount);
    for (let spot = 0; spot < count; spot += 1) {
      positions.push(x0 + 0.5 + Math.random() * (x1 - x0 - 1), y + 0.03, z0 + 0.5 + Math.random() * (z1 - z0 - 1));
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("seed", new THREE.Float32BufferAttribute(positions.slice(0, positions.length / 3).map(() => Math.random()), 1));
  return geometry;
}

const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

export function Rain() {
  const [drops, splashes] = useMemo(() => [makeDrops(), makeSplashes()], []);
  const [dropMaterial, splashMaterial] = useMemo(
    () => [
      new THREE.ShaderMaterial({
        ...additive,
        side: THREE.DoubleSide,
        vertexShader: dropVertex,
        fragmentShader: dropFragment,
        uniforms: { time: airUniforms.time, eye: { value: new THREE.Vector3() } }
      }),
      new THREE.ShaderMaterial({
        ...additive,
        vertexShader: splashVertex,
        fragmentShader: splashFragment,
        uniforms: { time: airUniforms.time, pixels: airUniforms.pixels }
      })
    ],
    []
  );
  useFrame(({ camera }) => {
    dropMaterial.uniforms.eye.value.copy(camera.position);
  });
  return (
    <>
      <mesh geometry={drops} material={dropMaterial} frustumCulled={false} renderOrder={3} />
      <points geometry={splashes} material={splashMaterial} frustumCulled={false} renderOrder={2} />
    </>
  );
}
