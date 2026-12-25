import { useFrame } from "@react-three/fiber";
import { memo, useMemo, useRef } from "react";
import * as THREE from "three";
import { airShader, airUniforms, noiseShader } from "./atmosphere";
import { hall, spots } from "./level";
import type { MissionState } from "./mission";
import { pumpLampHeight, screens, windows, windowTall } from "./rooms";

type StateRef = React.RefObject<MissionState>;

const ink = "#7ff0cf";
const dim = "#2f7f6d";

interface ScreenProps {
  state: StateRef;
  place: (typeof screens)["log"];
  /** The picture is only drawn again when this changes. */
  watch: (state: MissionState) => string;
  draw: (context: CanvasRenderingContext2D, state: MissionState) => void;
}

function Screen({ state, place, watch, draw }: ScreenProps) {
  const material = useRef<THREE.MeshBasicMaterial>(null);
  const shown = useRef<string | null>(null);
  const [context, texture] = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 320;
    const picture = new THREE.CanvasTexture(canvas);
    picture.colorSpace = THREE.SRGBColorSpace;
    picture.anisotropy = 4;
    return [canvas.getContext("2d")!, picture] as const;
  }, []);
  useFrame((_, dt) => {
    const now = state.current;
    const wanted = watch(now);
    if (wanted !== shown.current) {
      shown.current = wanted;
      context.fillStyle = "#04100e";
      context.fillRect(0, 0, 512, 320);
      draw(context, now);
      context.fillStyle = "rgba(0,0,0,0.22)";
      for (let y = 0; y < 320; y += 4) context.fillRect(0, y, 512, 1.5);
      texture.needsUpdate = true;
    }
    if (material.current) {
      const glow = now.breakerOn ? 0.94 + 0.06 * Math.sin(now.elapsed * 41) : 0.02;
      const old = material.current.color.r;
      material.current.color.setScalar(old + (glow - old) * (1 - Math.exp(-Math.min(dt, 0.1) * 4)));
    }
  });
  return (
    <mesh position={[...place.position]} rotation={[0, place.turn, 0]}>
      <planeGeometry args={[place.width, place.height]} />
      <meshBasicMaterial ref={material} map={texture} color="#050505" toneMapped={false} />
    </mesh>
  );
}

function write(context: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, colour = ink) {
  context.fillStyle = colour;
  context.font = `600 ${size}px "Archivo Variable", Arial, sans-serif`;
  context.fillText(text, x, y);
}

function drawLog(context: CanvasRenderingContext2D) {
  write(context, "RELAY 4   CREW LOG", 28, 46, 24, dim);
  context.fillStyle = dim;
  context.fillRect(28, 62, 456, 2);
  write(context, "Last entry, 26 minutes ago", 28, 104, 26);
  ["Dish has blown off its mark.", "Pumps are holding. Just.", "Our ride is here, so we are off.", "Back before the tea is cold."].forEach((line, index) =>
    write(context, line, 28, 156 + index * 40, 27)
  );
}

function drawLink(context: CanvasRenderingContext2D, state: MissionState) {
  const open = state.dish >= 1;
  write(context, "WORMHOLE LINK", 28, 46, 24, dim);
  context.strokeStyle = open ? ink : dim;
  context.lineWidth = 4;
  context.beginPath();
  for (let x = 28; x <= 484; x += 4) {
    const swing = open ? Math.sin(x * 0.09) * 52 * Math.sin((x - 28) * 0.0069) : ((x * 7919) % 17) - 8;
    context.lineTo(x, 160 + swing);
  }
  context.stroke();
  write(context, open ? "Open" : "No signal", 28, 278, 46, open ? ink : "#ff9a3c");
}

const lettersLeft = (state: MissionState) => (state.lettersSent ? 0 : Math.round(412 * (1 - state.letters)));

function drawLetters(context: CanvasRenderingContext2D, state: MissionState) {
  const left = lettersLeft(state);
  write(context, "PERSONAL POST TO EARTH", 28, 46, 24, dim);
  write(context, left ? String(left) : "All sent", 26, 176, left ? 128 : 92);
  if (left) write(context, "letters waiting", 30, 220, 28);
  context.fillStyle = "#0e3a31";
  context.fillRect(28, 256, 456, 22);
  context.fillStyle = ink;
  context.fillRect(28, 256, 456 * (1 - left / 412), 22);
}

const windowVertex = /* glsl */ `
  varying vec3 place;
  varying vec2 pane;
  void main() {
    pane = uv;
    place = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
  }
`;

const windowFragment = /* glsl */ `
  #define OCTAVES 3
  varying vec3 place;
  varying vec2 pane;
  ${noiseShader}
  ${airShader}
  void main() {
    // Water running down the glass bends the view behind it.
    vec2 glass = pane * vec2(1.7, 0.72);
    float lane = floor(glass.x * 16.0);
    float wander = (noise(vec2(lane * 3.1, glass.y * 5.0)) - 0.5) * 0.5;
    float across = fract(glass.x * 16.0) - 0.5 + wander;
    float slide = fract(glass.y * 1.3 + time * (0.12 + hash(vec2(lane, 2.0)) * 0.3) + hash(vec2(lane, 7.0)));
    float run = smoothstep(0.26, 0.08, abs(across)) * smoothstep(0.0, 0.08, slide) * smoothstep(0.75, 0.1, slide) * step(0.35, hash(vec2(lane, 5.0)));
    float mist = fbm(glass * 9.0);

    vec3 look = normalize(place - cameraPosition);
    look = normalize(look + vec3(across * run * 0.35, run * 0.12, across * run * 0.35));
    float up = look.y;
    vec3 colour = airColour(vec3(look.x, max(up, 0.0), look.z));
    vec2 sheet = look.xz / (max(up, 0.0) + 0.2);
    colour *= mix(0.6, 1.4, smoothstep(0.3, 0.7, fbm(sheet * 0.9 + time * 0.03)));
    vec3 sea = vec3(0.012, 0.022, 0.026) + airColour(vec3(look.x, 0.1, look.z)) * 0.25 * fbm(look.xz / max(-up, 0.03) * 1.2 + time * 0.4);
    colour = mix(sea, colour, smoothstep(-0.05, 0.01, up));
    colour = mix(colour, air * 0.75, 0.12 + 0.3 * smoothstep(0.35, 0.75, mist) * (1.0 - run));
    colour += air * run * 0.35;
    vec2 edge = min(pane, 1.0 - pane) * vec2(1.7, 0.72);
    colour *= smoothstep(0.0, 0.07, min(edge.x, edge.y)) * 0.65 + 0.35;
    gl_FragColor = vec4(colour * 1.25, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const waterVertex = /* glsl */ `
  varying vec3 place;
  void main() {
    place = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
  }
`;

const waterFragment = /* glsl */ `
  #define OCTAVES 3
  uniform float time;
  uniform float power;
  varying vec3 place;
  ${noiseShader}
  float surface(vec2 p) {
    float lift = fbm(p * 0.9 + time * vec2(0.16, 0.11)) * 0.07 + fbm(p * 2.7 - time * vec2(0.22, 0.3)) * 0.025;
    // Rings under the leaks.
    vec2 leaks[3];
    leaks[0] = vec2(-6.6, -5.6); leaks[1] = vec2(4.6, 1.6); leaks[2] = vec2(10.4, 6.2);
    for (int i = 0; i < 3; i++) {
      float reach = length(p - leaks[i]);
      lift += sin(reach * 11.0 - time * 9.0) * 0.011 * exp(-reach * 0.9);
    }
    return lift;
  }
  // The mirror image of a lamp, pulled long by the ripples.
  vec3 lamp(vec3 bounce, vec3 from, vec3 at, vec3 light) {
    vec3 way = at - from;
    float reach = length(way);
    float hit = max(dot(bounce, way / reach), 0.0);
    return light * (pow(hit, 420.0) * 3.0 + pow(hit, 40.0) * 0.1) / (1.0 + reach * 0.12);
  }
  void main() {
    vec2 p = place.xz;
    float e = 0.03;
    float here = surface(p);
    vec3 normal = normalize(vec3(here - surface(p + vec2(e, 0.0)), e * 1.3, here - surface(p + vec2(0.0, e))));
    vec3 toEye = normalize(cameraPosition - place);
    float mirror = 0.03 + 0.97 * pow(1.0 - max(dot(normal, toEye), 0.0), 5.0);
    vec3 bounce = reflect(-toEye, normal);
    bounce.y = abs(bounce.y);
    vec3 orange = vec3(1.0, 0.42, 0.12);
    vec3 white = vec3(1.0, 0.82, 0.58);
    vec3 colour = vec3(0.004, 0.008, 0.007) * (1.0 + power * 0.8);
    // A rough picture of the walls and beams above.
    float beams = smoothstep(0.35, 0.5, abs(fract((place.x + bounce.x * 4.0 + 6.0) / 2.7 + 0.5) - 0.5));
    colour += mirror * (vec3(0.05, 0.035, 0.022) + white * 0.05 * power) * (0.4 + 0.6 * beams);
    colour += lamp(bounce, place, vec3(-2.0, -2.4, 8.6), orange) * (0.3 + mirror);
    for (int i = 0; i < 3; i++) colour += lamp(bounce, place, vec3(0.6 + 5.4 * float(i), -0.95, 0.0), white) * power * (0.3 + mirror);
    colour += lamp(bounce, place, vec3(-6.6, 2.0, -6.0), vec3(0.4, 0.52, 0.6)) * 0.4;
    // Scum that gathers in slow swirls, and foam along the walls.
    vec2 swirl = p * 0.6 + vec2(fbm(p * 0.35 + time * 0.03), fbm(p * 0.35 - time * 0.025)) * 3.0;
    float scum = smoothstep(0.52, 0.68, fbm(swirl)) * smoothstep(0.3, 0.6, fbm(p * 5.0));
    vec2 wall = min(p - vec2(${hall.x0.toFixed(1)}, ${hall.z0.toFixed(1)}), vec2(${hall.x1.toFixed(1)}, ${hall.z1.toFixed(1)}) - p);
    float rim = smoothstep(0.22, 0.02, min(wall.x, wall.y) + (fbm(p * 4.0) - 0.4) * 0.25);
    float reach = length(place - vec3(-2.0, -2.4, 8.6));
    vec3 lightOnScum = orange * 1.6 / (4.0 + reach * reach) + white * power * 0.1 + 0.008;
    colour += lightOnScum * (scum * 0.12 + rim * 0.45);
    gl_FragColor = vec4(colour, mix(0.9, 1.0, mirror));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const leakVertex = /* glsl */ `
  uniform float time;
  uniform float flood;
  attribute vec3 seed;
  varying float shade;
  void main() {
    float age = fract(time * 1.05 + seed.x);
    float top = -0.7;
    vec3 place = position;
    place.xz += (seed.yz - 0.5) * 0.22 * (0.3 + age);
    place.y = top - 5.6 * age * age - uv.y * (0.03 + 0.2 * age);
    vec4 seen = viewMatrix * vec4(place, 1.0);
    seen.x += (uv.x - 0.5) * 0.012;
    shade = place.y > flood ? 1.0 : 0.0;
    gl_Position = projectionMatrix * seen;
  }
`;

const leakFragment = /* glsl */ `
  varying float shade;
  void main() {
    if (shade < 0.5) discard;
    gl_FragColor = vec4(0.55, 0.5, 0.42, 0.42);
  }
`;

function makeLeaks() {
  const positions: number[] = [];
  const corners: number[] = [];
  const seeds: number[] = [];
  const faces: number[] = [];
  [[4.6, 1.6, 46], [10.4, 6.2, 30]].forEach(([x, z, count]) => {
    for (let drop = 0; drop < count; drop += 1) {
      const first = positions.length / 3;
      const seed = [Math.random(), Math.random(), Math.random()];
      [[0, 0], [1, 0], [1, 1], [0, 1]].forEach((corner) => {
        positions.push(x, 0, z);
        corners.push(...corner);
        seeds.push(...seed);
      });
      faces.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(corners, 2));
  geometry.setAttribute("seed", new THREE.Float32BufferAttribute(seeds, 3));
  geometry.setIndex(faces);
  return geometry;
}

const pumpIds = ["pumpA", "pumpB", "pumpC"] as const;
const startOrder = ["pumpB", "pumpC", "pumpA"];
const pumpPlaces = [[2, -6], [11, -4], [8, 5]];

/** Everything inside the station that moves, glows or shows something. */
export const Interior = memo(function Interior({ state, steel }: { state: StateRef; steel: THREE.Material }) {
  const water = useRef<THREE.Mesh>(null);
  const barrel = useRef<THREE.Mesh>(null);
  const lever = useRef<THREE.Group>(null);
  const pumpLamps = useRef<THREE.Group>(null);
  const leaks = useMemo(makeLeaks, []);
  const [windowMaterial, waterMaterial, leakMaterial] = useMemo(
    () => [
      new THREE.ShaderMaterial({ vertexShader: windowVertex, fragmentShader: windowFragment, uniforms: { ...airUniforms } }),
      new THREE.ShaderMaterial({
        vertexShader: waterVertex,
        fragmentShader: waterFragment,
        transparent: true,
        side: THREE.DoubleSide,
        uniforms: { time: airUniforms.time, power: { value: 0 } }
      }),
      new THREE.ShaderMaterial({
        vertexShader: leakVertex,
        fragmentShader: leakFragment,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { time: airUniforms.time, flood: { value: -5 } }
      })
    ],
    []
  );

  useFrame((_, rawDt) => {
    const now = state.current;
    const settle = 1 - Math.exp(-Math.min(rawDt, 0.1) * 5);
    const power = waterMaterial.uniforms.power;
    power.value += ((now.breakerOn ? 1 : 0) - power.value) * settle;
    leakMaterial.uniforms.flood.value = now.flood;
    if (water.current) water.current.position.y = now.flood;
    if (barrel.current) {
      barrel.current.position.set(12.4 + Math.sin(now.elapsed * 0.31) * 0.3, Math.max(now.flood + 0.05, -5.7) + Math.sin(now.elapsed * 1.3) * 0.03, 2.6 + Math.sin(now.elapsed * 0.23) * 0.5);
      barrel.current.rotation.set(Math.PI / 2 + Math.sin(now.elapsed * 0.9) * 0.08, 0, 0.4 + now.elapsed * 0.05);
    }
    if (lever.current) lever.current.rotation.x += ((now.breakerOn ? 0.75 : -0.75) - lever.current.rotation.x) * settle * 1.6;
    pumpLamps.current?.children.forEach((child, index) => {
      if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.MeshBasicMaterial)) return;
      const running = now.pumpsStarted > startOrder.indexOf(pumpIds[index]);
      child.material.color.set(running ? "#6dff9a" : now.breakerOn ? "#ff9a3c" : "#5a1d14");
    });
  });

  return (
    <group>
      <Screen state={state} place={screens.log} watch={() => "log"} draw={drawLog} />
      <Screen state={state} place={screens.link} watch={(now) => String(now.dish >= 1)} draw={drawLink} />
      <Screen state={state} place={screens.letters} watch={(now) => String(lettersLeft(now))} draw={drawLetters} />
      {windows.map(({ position, turn, wide }) => (
        <mesh key={position.join()} position={[...position]} rotation={[0, turn, 0]} material={windowMaterial}>
          <planeGeometry args={[wide, windowTall]} />
        </mesh>
      ))}

      <mesh ref={water} position={[(hall.x0 + hall.x1) / 2, -4.7, 0]} rotation={[-Math.PI / 2, 0, 0]} material={waterMaterial}>
        <planeGeometry args={[hall.x1 - hall.x0, hall.z1 - hall.z0]} />
      </mesh>
      <mesh geometry={leaks} material={leakMaterial} frustumCulled={false} renderOrder={1} />
      <mesh ref={barrel} material={steel}>
        <cylinderGeometry args={[0.28, 0.28, 0.85, 24]} />
      </mesh>

      <group ref={lever} position={[-1.7, -4.6, 8.7]} rotation={[-0.75, 0, 0]}>
        <mesh position={[0, 0, -0.16]} rotation={[Math.PI / 2, 0, 0]} material={steel}>
          <cylinderGeometry args={[0.02, 0.025, 0.32, 10]} />
        </mesh>
        <mesh position={[0, 0, -0.34]}>
          <sphereGeometry args={[0.055, 18, 12]} />
          <meshStandardMaterial color="#b3261a" roughness={0.35} />
        </mesh>
      </group>
      <group ref={pumpLamps}>
        {pumpIds.map((id, index) => (
          <mesh key={spots[id].id} position={[pumpPlaces[index][0], pumpLampHeight, pumpPlaces[index][1]]}>
            <sphereGeometry args={[0.085, 16, 12]} />
            <meshBasicMaterial color="#5a1d14" toneMapped={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
});
