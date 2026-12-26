import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import type { CollectionState } from "./collection";
import { skyUniforms } from "./sky";

const threads = 260;
const room = 90;

/** Threads of cloud that rush past while the ship climbs, so speed can be seen where there is nothing else to see. */
export function Vapour({ state }: { state: React.RefObject<CollectionState> }) {
  const lines = useRef<THREE.LineSegments>(null);
  const last = useRef(new THREE.Vector3());
  const { geometry, material } = useMemo(() => {
    const seeds = new Float32Array(threads * 6);
    const ends = new Float32Array(threads * 2);
    for (let index = 0; index < threads; index += 1) {
      const seed = [Math.random(), Math.random(), Math.random()];
      seeds.set([...seed, ...seed], index * 6);
      ends.set([0, 1], index * 2);
    }
    const made = new THREE.BufferGeometry();
    made.setAttribute("position", new THREE.BufferAttribute(seeds, 3));
    made.setAttribute("end", new THREE.BufferAttribute(ends, 1));
    return {
      geometry: made,
      material: new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { flow: { value: new THREE.Vector3() }, strength: { value: 0 }, sun: skyUniforms.sun },
        vertexShader: /* glsl */ `
          uniform vec3 flow;
          uniform float strength;
          attribute float end;
          varying float shade;
          varying vec3 way;
          void main() {
            // The threads stand still in the air and the box they live in follows the camera.
            vec3 near = mod(position * ${room.toFixed(1)} - cameraPosition, ${room.toFixed(1)}) - ${(room / 2).toFixed(1)};
            vec3 place = cameraPosition + near - flow * end * (0.05 + 0.05 * position.x);
            way = normalize(near);
            float far = length(near);
            shade = strength * (1.0 - end) * smoothstep(4.0, 12.0, far) * smoothstep(${(room / 2).toFixed(1)}, 22.0, far);
            gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 sun;
          varying float shade;
          varying vec3 way;
          void main() {
            gl_FragColor = vec4(mix(vec3(0.5, 0.56, 0.66), vec3(1.0, 0.7, 0.5), max(dot(way, sun), 0.0)), shade * 0.42);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `
      })
    };
  }, []);
  useFrame((_, rawDt) => {
    const { phase, ship } = state.current;
    const dt = Math.max(0.001, Math.min(rawDt, 0.1));
    const { flow, strength } = material.uniforms;
    const moved = last.current.set(ship.x - last.current.x, ship.y - last.current.y, ship.z - last.current.z).divideScalar(dt);
    if (moved.length() < 1500) flow.value.lerp(moved, 1 - Math.exp(-dt * 6));
    last.current.set(ship.x, ship.y, ship.z);
    const thin = 1 - THREE.MathUtils.smoothstep(ship.y, 900, 1700);
    const wanted = phase === "climb" ? THREE.MathUtils.smoothstep(ship.y, 60, 260) * thin : 0;
    strength.value += (wanted - strength.value) * (1 - Math.exp(-dt * 2));
    if (lines.current) lines.current.visible = strength.value > 0.01;
  });
  return <lineSegments ref={lines} geometry={geometry} material={material} frustumCulled={false} renderOrder={3} />;
}
