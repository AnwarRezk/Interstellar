import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { flashRate, flashSpread, standing } from "./clouds";
import { fallSlope, radius } from "./path";
import { glideSpeed, nosePitch, radiation, type DropState } from "./drop";
import { skyUniforms } from "./sky";

type StateRef = React.RefObject<DropState>;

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

/** Air so hot that it shines. It piles up under the nose and streams back past the ship. */
export function HotAir({ state }: { state: StateRef }) {
  const { mesh, uniforms } = useMemo(() => {
    const values = { heat: { value: 0 }, time: { value: 0 }, globe: skyUniforms.globe };
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: values,
      vertexShader: /* glsl */ `
        varying vec3 on, out_, seen;
        void main() {
          on = position;
          // Behind the wings the shell opens into a tail.
          vec3 place = position;
          float back = max(position.z, 0.0);
          place.z += back * back * 0.8;
          out_ = normalize(mat3(modelMatrix) * (normal / vec3(8.6, 3.2, 10.5)));
          vec4 there = modelMatrix * vec4(place * vec3(8.6, 3.2, 10.5), 1.0);
          seen = there.xyz - cameraPosition;
          gl_Position = projectionMatrix * viewMatrix * there;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float heat, time;
        uniform sampler2D globe;
        varying vec3 on, out_, seen;
        void main() {
          float round_ = atan(on.y, on.x) / 6.2831853;
          float broad = texture2D(globe, vec2(round_ * 2.0, on.z * 0.16 - time * 0.9)).g;
          float fine = texture2D(globe, vec2(round_ * 7.0, on.z * 0.3 - time * 2.3)).b;
          float streak = smoothstep(0.34, 0.75, broad * 0.6 + fine * 0.4);
          // Soft at the outline, or it would look like a bubble.
          float turned = 1.0 - abs(dot(normalize(out_), normalize(seen)));
          float rim = turned * smoothstep(1.0, 0.45, turned) * 1.6;
          // Hottest in front and underneath, gone at the end of the tail.
          float front = smoothstep(0.95, -0.7, on.z);
          float under = 0.35 + 0.65 * smoothstep(0.5, -0.7, on.y);
          float bright = heat * rim * (0.12 + 1.2 * streak * streak) * front * under;
          vec3 colour = mix(vec3(1.0, 0.24, 0.05), vec3(1.0, 0.72, 0.5), clamp(bright * 1.3, 0.0, 1.0));
          gl_FragColor = vec4(colour * bright * 0.62, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });
    const made = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), material);
    made.position.set(0, -0.4, 0);
    made.frustumCulled = false;
    made.renderOrder = 4;
    return { mesh: made, uniforms: values };
  }, []);
  useFrame(() => {
    const now = state.current;
    uniforms.heat.value = now.heat;
    uniforms.time.value = now.elapsed;
    mesh.visible = now.heat > 0.02;
    mesh.rotation.set(nosePitch(now), now.ship.yaw, now.ship.roll, "YXZ");
  });
  return <primitive object={mesh} />;
}

/** Now and then a tower's flash comes with a bolt down its side. */
export function Bolts({ state }: { state: StateRef }) {
  const { group, bolts } = useMemo(() => {
    const shape = (seed: number) => {
      const pick = (salt: number) => Math.abs(Math.sin(seed * 91.7 + salt * 47.3) * 43758.5453) % 1;
      const parts: THREE.BufferGeometry[] = [];
      const crack = (from: THREE.Vector3, fall: number, width: number, salt: number) => {
        const joints = [from];
        for (let step = 1; step <= 9; step += 1) {
          const last = joints[step - 1];
          joints.push(new THREE.Vector3(last.x + (pick(salt + step) - 0.5) * 0.26, last.y - (fall / 9) * (0.6 + 0.8 * pick(salt + step + 20)), last.z + (pick(salt + step + 40) - 0.3) * 0.12));
        }
        const line = new THREE.CurvePath<THREE.Vector3>();
        joints.slice(1).forEach((joint, index) => line.add(new THREE.LineCurve3(joints[index], joint)));
        parts.push(new THREE.TubeGeometry(line, 36, width, 4));
        return joints;
      };
      const main = crack(new THREE.Vector3(0, 0.8, 0.9), 0.8, 0.014, 1);
      crack(main[3], 0.35, 0.007, 100);
      crack(main[5], 0.25, 0.006, 200);
      return mergeGeometries(parts);
    };
    const shapes = [1, 2, 3].map(shape);
    const made = shapes.map((geometry) => {
      const material = new THREE.MeshBasicMaterial({ color: "#c9d6ff", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.visible = false;
      return { mesh, material };
    });
    const all = new THREE.Group();
    all.add(...made.map(({ mesh }) => mesh));
    return { group: all, bolts: made };
  }, []);
  useFrame(() => {
    const { ship, along, phase, elapsed } = state.current;
    bolts.forEach(({ mesh }) => (mesh.visible = false));
    if ((phase !== "dark" && phase !== "out" && phase !== "skim") || skyUniforms.day.value > 0.15) return;
    let used = 0;
    standing.forEach((tower, index) => {
      const ahead = tower.at - along;
      if (used === bolts.length || ahead < 1500 || ahead > 15000) return;
      const beat = elapsed * flashRate + tower.own * flashSpread;
      const since = (beat % 1) / flashRate;
      // About one flash in three.
      if (since > 0.4 || (Math.floor(beat) * 7 + index * 5) % 3 !== 0) return;
      const { mesh, material } = bolts[used];
      used += 1;
      // It flickers twice and is gone.
      material.color.set("#c9d6ff").multiplyScalar(2.4 * Math.exp(-since * 9) + 1.4 * Math.exp(-(((since - 0.2) / 0.05) ** 2)));
      mesh.visible = true;
      mesh.position.set(tower.x - ship.x, -(ahead * ahead) / (2 * radius) - ship.y, -ahead);
      // On the side that faces the ship.
      mesh.rotation.y = Math.atan2(-mesh.position.x, ahead);
      mesh.scale.set(tower.size, tower.height, tower.size);
    });
  });
  return <primitive object={group} />;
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

/** Amalthea, a small red moon shaped like a potato, close by as the fall begins. It shows how big Jupiter is. */
export function Amalthea({ state }: { state: StateRef }) {
  const moon = useRef<THREE.Mesh>(null);
  const rock = useMemo(() => {
    const geometry = new THREE.IcosahedronGeometry(1, 24);
    const points = geometry.getAttribute("position");
    const colours = new Float32Array(points.count * 3);
    const at = new THREE.Vector3();
    const red = new THREE.Color("#8d4a30");
    const pale = new THREE.Color("#c79a78");
    const shade = new THREE.Color();
    const craters = Array.from({ length: 46 }, (_, index) => {
      const up = 1 - (2 * (index + 0.5)) / 46;
      const round = index * 2.4 + Math.sin(index * 7.3);
      const flat = Math.sqrt(1 - up * up);
      return { way: new THREE.Vector3(Math.cos(round) * flat, up, Math.sin(round) * flat), size: 0.1 + 0.32 * Math.abs(Math.sin(index * 12.9)) ** 3 };
    });
    for (let index = 0; index < points.count; index += 1) {
      at.fromBufferAttribute(points, index).normalize();
      let height = 1 + 0.09 * Math.sin(at.x * 3.1 + 1) * Math.sin(at.y * 2.7) + 0.06 * Math.sin(at.z * 5.3 + at.x * 4) + 0.02 * Math.sin(at.y * 13 + at.z * 9);
      let bowl = 0;
      craters.forEach(({ way, size }) => {
        const far = at.distanceTo(way) / size;
        if (far < 1.4) bowl += (far < 1 ? far * far - 1 : (1.4 - far) * 0.5) * size * 0.28;
      });
      height += bowl;
      shade.copy(red).lerp(pale, THREE.MathUtils.clamp(0.25 + bowl * 9 + 0.2 * Math.sin(at.x * 9 + at.y * 7), 0, 1)).toArray(colours, index * 3);
      points.setXYZ(index, at.x * height * 1.45, at.y * height * 0.75, at.z * height * 0.85);
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
    // The points of neighbouring faces are joined, so the light runs smoothly over them.
    geometry.deleteAttribute("normal");
    geometry.deleteAttribute("uv");
    const joined = mergeVertices(geometry, 1e-4);
    joined.computeVertexNormals();
    return joined;
  }, []);
  useFrame(() => {
    const { phase, phaseTime, turn } = state.current;
    if (!moon.current) return;
    moon.current.visible = phase === "fall" && phaseTime < 24;
    // It drifts past on the right and falls behind.
    const slope = fallSlope(turn);
    const ahead = 7000 - phaseTime * 420;
    moon.current.position.set(2100 + phaseTime * 30, Math.sin(slope) * ahead + 700, -Math.cos(slope) * ahead);
    moon.current.rotation.set(0.5, phaseTime * 0.012, 0.3);
  });
  return (
    <mesh ref={moon} geometry={rock} scale={360} visible={false}>
      <meshStandardMaterial vertexColors roughness={1} />
    </mesh>
  );
}
