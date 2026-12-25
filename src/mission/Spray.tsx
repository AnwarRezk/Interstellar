import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { airUniforms } from "./atmosphere";
import { lampGlowShader, shelterShader } from "./shelter";
import type { WeatherFrame } from "./Weather";

const vertex = /* glsl */ `
  uniform float time;
  uniform float pixels;
  uniform float seaLevel;
  uniform float gust;
  uniform float clearing;
  uniform float flash;
  uniform vec3 air;
  attribute vec3 out_;
  attribute vec4 seed;
  varying vec3 tint;
  varying float strength;
  varying float fine;
  ${shelterShader}
  ${lampGlowShader}
  float chance(float n) { return fract(sin(n * 78.233) * 43758.5453); }
  void main() {
    // Every burst has its own beat. Each time it picks a new strength and a new place along the edge.
    float period = 3.2 + chance(seed.w) * 3.4;
    float beat = time / period + chance(seed.w + 3.1);
    float turn = floor(beat);
    float age = fract(beat) * period - abs(seed.x - 0.5) * 0.5;
    float force = 0.35 + 0.65 * chance(seed.w * 1.7 + turn) + gust * 0.45;
    fine = step(0.45, seed.z);
    vec3 along = vec3(-out_.z, 0.0, out_.x);
    vec3 speed = out_ * (1.2 + seed.y * 1.4) + along * (seed.x - 0.5) * 7.0;
    speed.y = (1.5 + seed.y * 7.0) * force * (1.0 - 1.2 * abs(seed.x - 0.5));
    vec3 wind = vec3(3.0, 0.0, 4.2) * (0.7 + gust);
    float drag = mix(1.0, 0.45, fine);
    vec3 place = position + along * ((chance(seed.w + turn * 2.3) - 0.5) * 3.0 + (seed.x - 0.5) * 5.5);
    place.y = seaLevel + 0.4;
    place += speed * age + wind * age * age * 0.5 * drag + vec3(0.0, -mix(3.4, 7.0, fine), 0.0) * age * age * 0.5;
    float life = mix(2.4, 1.7, fine);
    strength = smoothstep(0.0, 0.12, age) * smoothstep(life, life * 0.35, age) * force;
    vec4 seen = viewMatrix * vec4(place, 1.0);
    float away = -seen.z;
    float size = mix(0.6 + age * 1.7, 0.045 + seed.y * 0.07, fine);
    gl_PointSize = min(pixels * size / max(away, 0.5), pixels * 0.3);
    strength *= smoothstep(0.8, 3.0, away) * smoothstep(190.0, 70.0, away);
    tint = air * 3.2 + vec3(0.25, 0.3, 0.34) * flash + vec3(1.0, 0.6, 0.34) * clearing * 0.22 + min(lampGlow(place), vec3(0.9)) * 2.6;
    gl_Position = projectionMatrix * seen;
    if (age < 0.0 || age > life || place.y < seaLevel - 0.2 || sheltered(place)) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  }
`;

const fragment = /* glsl */ `
  varying vec3 tint;
  varying float strength;
  varying float fine;
  void main() {
    float reach = length(gl_PointCoord * 2.0 - 1.0);
    float body = fine > 0.5 ? smoothstep(1.0, 0.2, reach) * 0.75 : pow(max(1.0 - reach, 0.0), 1.3) * 0.36;
    gl_FragColor = vec4(tint, body * strength);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** The edges the sea breaks against: from, to, and the way out to sea. */
const edges = [
  { from: [-42.3, -7], to: [-42.3, 7], out: [-1, 0], bursts: 7 },
  { from: [-41, -8.3], to: [-27, -8.3], out: [0, -1], bursts: 6 },
  { from: [-41, 8.3], to: [-27, 8.3], out: [0, 1], bursts: 4 },
  { from: [-24, -1.9], to: [-10, -1.9], out: [0, -1], bursts: 4 },
  { from: [-8.6, -8], to: [-8.6, -3], out: [-1, 0], bursts: 3 },
  { from: [-6, -9.6], to: [12, -9.6], out: [0, -1], bursts: 8 },
  { from: [-6, 9.6], to: [12, 9.6], out: [0, 1], bursts: 5 },
  { from: [14.6, -8], to: [14.6, 8], out: [1, 0], bursts: 4 }
];
const perBurst = 64;

function makeSpray() {
  const positions: number[] = [];
  const outs: number[] = [];
  const seeds: number[] = [];
  let burstNumber = 0;
  edges.forEach(({ from, to, out, bursts }) => {
    for (let burst = 0; burst < bursts; burst += 1) {
      const share = (burst + 0.5) / bursts;
      burstNumber += 1;
      for (let index = 0; index < perBurst; index += 1) {
        positions.push(from[0] + (to[0] - from[0]) * share, 0, from[1] + (to[1] - from[1]) * share);
        outs.push(out[0], 0, out[1]);
        seeds.push(Math.random(), Math.random(), Math.random(), burstNumber);
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("out_", new THREE.Float32BufferAttribute(outs, 3));
  geometry.setAttribute("seed", new THREE.Float32BufferAttribute(seeds, 4));
  return geometry;
}

/** Waves bursting against the hull and blowing across the deck. It is all worked out on the graphics card. */
export function Spray({ frame }: { frame: React.RefObject<WeatherFrame> }) {
  const geometry = useMemo(makeSpray, []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        uniforms: { ...airUniforms, seaLevel: { value: -2 }, gust: { value: 0 } }
      }),
    []
  );
  useFrame(() => {
    material.uniforms.seaLevel.value = frame.current.seaLevel;
    material.uniforms.gust.value = frame.current.gust;
  });
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={1} />;
}
