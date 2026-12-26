import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { fallSlope, overClouds, radius, towers } from "./path";
import { glideSpeed, radiation, type DropState } from "./drop";
import { skyUniforms } from "./sky";

type StateRef = React.RefObject<DropState>;

/** More clouds outside the lane, only to look at. */
const scenery = Array.from({ length: 34 }, (_, index) => {
  const pick = (salt: number) => Math.abs(Math.sin(index * 127.1 + salt * 311.7) * 43758.5453) % 1;
  return { at: 9000 + index * 3300 + pick(1) * 1500, x: (index % 2 ? 1 : -1) * (4600 + pick(2) * 5200), size: 700 + pick(3) * 900, height: 1500 + pick(4) * 2200 };
});
const standing = [...towers, ...scenery];

/** Storm clouds in plain shapes. They follow the curve of Jupiter, and flash from inside at night. */
export function Towers({ state }: { state: StateRef }) {
  const { mesh, place } = useMemo(() => {
    // A stack of round lumps, narrow in the middle and spread out at the top, one unit wide and one high.
    const lumps = [
      [0, 0.05, 0, 0.95],
      [0.35, 0.2, 0.2, 0.55],
      [-0.4, 0.24, -0.1, 0.5],
      [0.05, 0.38, -0.2, 0.62],
      [-0.12, 0.56, 0.18, 0.58],
      [0.2, 0.7, 0, 0.6],
      [-0.3, 0.82, -0.1, 0.55],
      [0.42, 0.88, 0.15, 0.48],
      [0, 0.92, 0, 0.7]
    ].map(([x, y, z, size]) => new THREE.IcosahedronGeometry(size, 3).scale(1, 0.24, 1).translate(x, y - 0.1, z));
    const geometry = mergeGeometries(lumps);
    geometry.setAttribute("seed", new THREE.InstancedBufferAttribute(Float32Array.from(standing, (_, index) => (index * 0.618) % 1), 1));
    const material = new THREE.ShaderMaterial({
      uniforms: { sun: skyUniforms.sun, time: skyUniforms.time, globe: skyUniforms.globe, day: skyUniforms.day },
      vertexShader: /* glsl */ `
        attribute float seed;
        varying vec3 out_, seen, on;
        varying float pick;
        void main() {
          pick = seed;
          on = position;
          vec4 place = instanceMatrix * vec4(position, 1.0);
          out_ = normalize(mat3(instanceMatrix) * (normal / vec3(1.0, 9.0, 1.0)));
          seen = place.xyz - cameraPosition;
          gl_Position = projectionMatrix * viewMatrix * place;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 sun;
        uniform float time, day;
        uniform sampler2D globe;
        varying vec3 out_, seen, on;
        varying float pick;
        void main() {
          vec3 normal = normalize(out_);
          float rough = texture2D(globe, vec2(on.x * 0.4 + on.z * 0.3 + pick, on.y * 0.9)).b;
          float light = smoothstep(-0.35, 0.9, dot(normal, sun) + (rough - 0.5) * 0.9);
          vec3 warm = mix(vec3(1.0, 0.45, 0.2), vec3(1.0, 0.95, 0.88), smoothstep(0.0, 0.4, sun.y));
          vec3 colour = mix(vec3(0.3, 0.19, 0.15), vec3(1.0, 0.94, 0.85), light) * warm * day;
          // At night: a dim blue outline all the time, and slow flashes from inside.
          float beat = time * 0.36 + pick * 7.0;
          float share = fract(beat);
          float flash = smoothstep(0.0, 0.03, share) * exp(-share * 7.0) + 0.5 * smoothstep(0.2, 0.23, share) * exp(-max(share - 0.2, 0.0) * 9.0);
          float edge = pow(1.0 - abs(dot(normal, normalize(seen))), 2.0);
          vec3 inside = vec3(0.55, 0.62, 1.0) * flash * (0.35 + rough) * (1.0 - 0.5 * abs(on.y - 0.6));
          colour += (vec3(0.02, 0.035, 0.07) * (0.5 + rough) + vec3(0.05, 0.09, 0.16) * edge + inside) * (1.0 - day);
          gl_FragColor = vec4(colour, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });
    const made = new THREE.InstancedMesh(geometry, material, standing.length);
    made.frustumCulled = false;
    return { mesh: made, place: { matrix: new THREE.Matrix4(), at: new THREE.Vector3(), lean: new THREE.Quaternion(), size: new THREE.Vector3(), side: new THREE.Vector3(1, 0, 0) } };
  }, []);

  useFrame(() => {
    const { ship, along, phase } = state.current;
    mesh.visible = phase !== "fall" && phase !== "burn";
    if (!mesh.visible) return;
    standing.forEach((tower, index) => {
      const ahead = tower.at - along;
      const near = ahead > -6000 && ahead < 21500;
      const { x, y, z } = overClouds(ship, ahead, tower.x, 0);
      place.at.set(x, y, z);
      place.lean.setFromAxisAngle(place.side, -ahead / radius);
      place.size.set(tower.size, tower.height, tower.size).multiplyScalar(near ? 1 : 0);
      mesh.setMatrixAt(index, place.matrix.compose(place.at, place.lean, place.size));
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={mesh} />;
}

const threads = 200;
const room = 240;

/** Threads of thin air that rush past low down, so the speed can be seen. */
export function Threads({ state }: { state: StateRef }) {
  const { lines, uniforms } = useMemo(() => {
    const seeds = new Float32Array(threads * 6);
    const ends = new Float32Array(threads * 2);
    for (let index = 0; index < threads; index += 1) {
      const seed = [Math.random(), Math.random(), Math.random()];
      seeds.set([...seed, ...seed], index * 6);
      ends.set([0, 1], index * 2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(seeds, 3));
    geometry.setAttribute("end", new THREE.BufferAttribute(ends, 1));
    const values = { moved: { value: new THREE.Vector3() }, strength: { value: 0 }, heat: { value: 0 }, day: skyUniforms.day };
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: values,
      vertexShader: /* glsl */ `
        uniform vec3 moved;
        uniform float strength;
        attribute float end;
        varying float shade;
        void main() {
          vec3 near = mod(position * ${room.toFixed(1)} - moved, ${room.toFixed(1)}) - ${(room / 2).toFixed(1)};
          float far = length(near);
          shade = strength * (1.0 - end) * smoothstep(9.0, 30.0, far) * smoothstep(${(room / 2).toFixed(1)}, 60.0, far);
          gl_Position = projectionMatrix * viewMatrix * vec4(near + vec3(0.0, 0.0, end * (14.0 + 16.0 * position.x)), 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float heat, day;
        varying float shade;
        void main() {
          gl_FragColor = vec4(mix(vec3(0.5, 0.55, 0.62) * (0.35 + 0.65 * day), vec3(1.0, 0.45, 0.14), heat), shade * (0.3 + 0.6 * heat));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });
    const made = new THREE.LineSegments(geometry, material);
    made.frustumCulled = false;
    made.renderOrder = 3;
    return { lines: made, uniforms: values };
  }, []);
  useFrame((_, rawDt) => {
    const { ship, phase, pace, heat } = state.current;
    const dt = Math.min(rawDt, 0.1);
    const low = phase === "skim" || phase === "dark" || phase === "out" ? 1 - THREE.MathUtils.smoothstep(ship.y, 1300, 2600) : 0;
    uniforms.strength.value += (low - uniforms.strength.value) * (1 - Math.exp(-dt * 2));
    uniforms.heat.value = heat;
    // Slower than the ship really goes. At full speed they would only flicker.
    const speed = glideSpeed * pace * 0.3 * dt;
    const { moved } = uniforms;
    moved.value.x = (moved.value.x - Math.sin(ship.yaw) * speed) % room;
    moved.value.z = (moved.value.z - speed) % room;
    lines.visible = uniforms.strength.value > 0.01;
  });
  return <primitive object={lines} />;
}

/** White specks where fast particles hit the camera. They thicken as the radiation does. */
export function Specks({ state }: { state: StateRef }) {
  const { mesh, uniforms } = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const values = { level: { value: 0 }, time: { value: 0 }, tall: { value: 900 } };
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      uniforms: values,
      vertexShader: `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float level, time, tall;
        float hash(vec3 p) {
          p = fract(p * vec3(443.897, 441.423, 437.195));
          p += dot(p, p.yzx + 19.19);
          return fract((p.x + p.y) * p.z);
        }
        void main() {
          vec2 place = gl_FragCoord.xy / tall * 46.0;
          vec3 cell = vec3(floor(place), floor(time * 11.0) * 0.137);
          float hit = step(1.0 - level * 0.045, hash(cell));
          if (hit < 0.5) discard;
          // Most are dots. A few cross the camera at a slant and leave a short scratch.
          vec2 off = fract(place) - 0.5;
          float slant = hash(cell + 2.0) * 6.28;
          vec2 turned = vec2(off.x * cos(slant) + off.y * sin(slant), off.y * cos(slant) - off.x * sin(slant));
          float stretch = hash(cell + 5.0) > 0.8 ? 7.0 : 1.4;
          float bright = smoothstep(0.075, 0.02, length(turned * vec2(1.0 / stretch, 1.0))) * (0.25 + 0.6 * hash(cell + 9.0));
          gl_FragColor = vec4(vec3(0.86, 0.92, 1.0) * bright, bright);
        }
      `
    });
    const made = new THREE.Mesh(geometry, material);
    made.frustumCulled = false;
    made.renderOrder = 10;
    return { mesh: made, uniforms: values };
  }, []);
  useFrame(({ gl }) => {
    uniforms.level.value = radiation(state.current);
    uniforms.time.value = state.current.elapsed;
    uniforms.tall.value = gl.domElement.height;
    mesh.visible = uniforms.level.value > 0.01;
  });
  return <primitive object={mesh} />;
}

/** The moon Io, close by as the fall begins. */
export function Io({ state }: { state: StateRef }) {
  const moon = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const { phase, phaseTime, turn } = state.current;
    if (!moon.current) return;
    moon.current.visible = phase === "fall" && phaseTime < 24;
    // It drifts past on the right and falls behind.
    const slope = fallSlope(turn);
    const ahead = 9500 - phaseTime * 560;
    moon.current.position.set(3600 + phaseTime * 30, Math.sin(slope) * ahead + 900, -Math.cos(slope) * ahead);
    moon.current.rotation.y = phaseTime * 0.01;
  });
  return (
    <mesh ref={moon} visible={false}>
      <sphereGeometry args={[850, 48, 32]} />
      <meshStandardMaterial color="#e0c65a" roughness={1} />
    </mesh>
  );
}
