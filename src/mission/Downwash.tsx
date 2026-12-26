import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import { airUniforms } from "./atmosphere";
import { padCentre } from "./level";
import type { MissionState } from "./mission";

const vertex = /* glsl */ `
  uniform float time;
  uniform float pixels;
  uniform float strength;
  uniform vec3 air;
  attribute vec3 seed;
  varying float shade;
  varying vec3 tint;
  void main() {
    float age = fract(time * (0.55 + seed.y * 0.3) + seed.z);
    float angle = seed.x * 6.2831853;
    float reach = 1.0 + age * (6.0 + seed.y * 4.0);
    vec3 place = position + vec3(cos(angle) * reach, 0.15 + age * age * (0.8 + seed.y), sin(angle) * reach);
    vec4 seen = viewMatrix * vec4(place, 1.0);
    gl_PointSize = min(pixels * (0.5 + age * 2.2) / max(-seen.z, 1.0), pixels * 0.25);
    shade = strength * smoothstep(0.0, 0.15, age) * (1.0 - age);
    tint = air * 2.6 + vec3(0.32, 0.2, 0.1);
    gl_Position = shade > 0.003 ? projectionMatrix * seen : vec4(0.0, 0.0, 2.0, 1.0);
  }
`;

const fragment = /* glsl */ `
  varying float shade;
  varying vec3 tint;
  void main() {
    float body = max(1.0 - length(gl_PointCoord * 2.0 - 1.0), 0.0);
    gl_FragColor = vec4(tint, body * body * shade * 0.3);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Rainwater blown off the pad while the ship comes down or leaves. */
export function Downwash({ state }: { state: React.RefObject<MissionState> }) {
  const geometry = useMemo(() => {
    const count = 220;
    const made = new THREE.BufferGeometry();
    made.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    made.setAttribute("seed", new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, () => Math.random()), 3));
    for (let index = 0; index < count; index += 1) made.attributes.position.setXYZ(index, padCentre.x, 0, padCentre.z);
    return made;
  }, []);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        uniforms: { time: airUniforms.time, pixels: airUniforms.pixels, air: airUniforms.air, strength: { value: 0 } }
      }),
    []
  );
  useFrame((_, dt) => {
    const { phase, ship, touchedDown } = state.current;
    const near = Math.max(0, 1 - Math.hypot(ship.x - padCentre.x, (ship.y - 2) * 1.1, ship.z - padCentre.z) / 14);
    const wanted = (phase === "landing" && !touchedDown) || phase === "liftoff" ? near : 0;
    const { strength } = material.uniforms;
    strength.value += (wanted - strength.value) * (1 - Math.exp(-Math.min(dt, 0.1) * 3));
  });
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={2} />;
}
