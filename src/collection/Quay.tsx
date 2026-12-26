import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Part } from "../mission/pile";
import { wornMetal } from "../mission/wornMetal";
import type { CollectionState } from "./collection";
import { gateHalfWidth, gates, quayLamps, shedLamp, spots, waterHeight } from "./quay";
import { boatPlace, buildBoat, buildQuay } from "./quayParts";
import { makeSackGeometry, makeSackMaterial } from "./sack";
import { quaySign, shipBoard } from "./signs";
import { cloudTop, dawnShader, skyUniforms } from "./sky";
import { makeTimberMaterial } from "./timber";

/** Every lamp that shows in the water: where it is, and how strong. */
const lampPlaces = [
  ...gates.flatMap(({ x, z }) => [-1, 1].map((side) => new THREE.Vector4(x + side * gateHalfWidth, 10.6, z, 1.5))),
  ...quayLamps.map(([x, y, z]) => new THREE.Vector4(x, y, z, 0.42))
];

/** Wet sand and shallow water, with the deep channel running out to sea between the lamps. */
function Flats() {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          ...skyUniforms,
          bends: { value: [new THREE.Vector2(0, 40), ...gates.map(({ x, z }) => new THREE.Vector2(x, z)), new THREE.Vector2(-20, -9000)] },
          lampAt: { value: lampPlaces }
        },
        vertexShader: /* glsl */ `
          varying vec3 place;
          void main() {
            place = (modelMatrix * vec4(position, 1.0)).xyz;
            gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float time, cloud;
          uniform vec3 sun;
          uniform sampler2D globe;
          uniform vec2 bends[${gates.length + 2}];
          uniform vec4 lampAt[${lampPlaces.length}];
          varying vec3 place;
          ${dawnShader}
          void main() {
            vec2 p = place.xz;
            float middle = bends[0].x;
            for (int i = 0; i < ${gates.length + 1}; i++) {
              float share = clamp((bends[i].y - p.y) / (bends[i].y - bends[i + 1].y), 0.0, 1.0);
              middle += (bends[i + 1].x - bends[i].x) * share * share * (3.0 - 2.0 * share);
            }
            float distant = length(cameraPosition - place);
            float broad = texture2D(globe, p / 1900.0).r;
            float small = texture2D(globe, p * vec2(1.0, 0.6) / 260.0).g;
            float grit = texture2D(globe, p / 9.0).b;
            float open = smoothstep(-1700.0, -2700.0, p.y);
            // The channel is narrow beside the quay, where the birds feed, and wide out at sea.
            float home = smoothstep(-230.0, -70.0, p.y);
            float aside = middle - p.x;
            float deep = 1.0 - smoothstep(mix(26.0, 12.0, home), mix(60.0, 21.0, home), abs(aside) + (small - 0.5) * mix(70.0, 22.0, home));
            // Height of the ground: above 0.5 it stands out of the water.
            float bank = broad * 0.55 + small * 0.45 + (grit - 0.5) * 0.025 - deep * 0.3 - open * 0.4;
            bank += 0.16 * home * smoothstep(10.0, 26.0, aside) * smoothstep(210.0, 60.0, aside) * smoothstep(-0.25, 0.35, small - 0.3);
            // Ridges that the tide leaves behind, with water lying between them.
            float warp = (texture2D(globe, p / 40.0).g - 0.5) * 9.0;
            float ridge = sin((p.y * 0.95 + p.x * 0.3 + warp) * 5.2) * 0.5 + 0.5;
            float close = 1.0 - smoothstep(25.0, 130.0, distant);
            bank += (ridge - 0.5) * 0.02 * close;
            float sand = smoothstep(0.462, 0.478, bank);
            float shallow = smoothstep(0.3, 0.47, bank);

            vec2 wave = vec2(texture2D(globe, p / 24.0 + time * vec2(0.004, 0.009)).b, texture2D(globe, p / 17.0 - time * vec2(0.008, 0.003)).b) - 0.5;
            wave += (vec2(texture2D(globe, p / 5.0 + time * 0.02).b, texture2D(globe, p / 6.0 - time * 0.017).g) - 0.5) * 0.7;
            vec3 look = normalize(place - cameraPosition);
            float rough = mix(mix(0.15, 0.05, shallow), 0.1, sand) / (1.0 + distant * 0.0011);
            wave = mix(wave, vec2(0.3, 0.95) * cos((p.y * 0.95 + p.x * 0.3 + warp) * 5.2) * close + (grit - 0.5) * 0.6, sand);
            vec3 normal = normalize(vec3(wave.x * rough * 2.0, 1.0, wave.y * rough * 2.0));
            vec3 mirror = reflect(look, normal);
            mirror.y = abs(mirror.y);
            float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(-look, normal), 0.0), 4.2);
            vec3 sky = dawnClouds(dawnColour(mirror, sun), mirror, sun, time);
            vec3 water = mix(vec3(0.006, 0.018, 0.024), vec3(0.045, 0.04, 0.03), shallow);
            vec3 ground = mix(vec3(0.05, 0.035, 0.026), vec3(0.115, 0.082, 0.056), small * 0.6 + grit * 0.5) * (0.75 + 0.35 * ridge * close + 0.2 * (1.0 - close));
            float wet = sand * (0.32 + 0.4 * smoothstep(0.53, 0.47, bank));
            vec3 colour = mix(mix(water, ground, sand), sky, fresnel * mix(1.0, wet, sand));
            // The sun on the water, broken up by the waves.
            float toSun = max(dot(mirror, sun), 0.0);
            colour += vec3(1.0, 0.52, 0.22) * (pow(toSun, mix(420.0, 90.0, sand)) * mix(5.0, 0.7, sand) + pow(toSun, 28.0) * 0.16);
            // Lamplight on the water.
            vec3 lamps = vec3(0.0);
            for (int i = 0; i < ${lampPlaces.length}; i++) {
              vec3 to = lampAt[i].xyz - place;
              float along = max(dot(to, mirror), 0.0);
              float miss = dot(to, to) - along * along;
              lamps += lampAt[i].w * vec3(1.0, 0.5, 0.17) / (1.0 + miss * 2.2 / (lampAt[i].w * lampAt[i].w + 0.0004 * along * along));
            }
            colour += lamps * (0.12 + fresnel) * mix(1.0, 0.35, sand);
            // Foam where the water runs out on the sand.
            float edge = smoothstep(0.44, 0.462, bank + 0.006 * sin(time * 0.5 + small * 40.0)) * (1.0 - sand);
            colour += (dawnColour(vec3(look.x, 0.2, look.z), sun) * 0.5 + 0.03) * edge * smoothstep(0.45, 0.7, grit) * close;
            vec3 air = dawnColour(vec3(look.x, 0.0, look.z), sun);
            // Mist lies low over the flats.
            float mist = 1.0 - exp(-pow(distant / 2600.0, 1.4));
            colour = mix(colour, air, mist);
            colour = mix(colour, insideCloud(look, sun, cameraPosition.y), cloud);
            gl_FragColor = vec4(colour, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `
      }),
    []
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ camera }) => {
    // The flats go wherever the camera goes, because their pattern belongs to the world and not to the mesh.
    mesh.current?.position.set(camera.position.x, waterHeight, camera.position.z);
  });
  return (
    <mesh ref={mesh} rotation-x={-Math.PI / 2} material={material} frustumCulled={false}>
      <planeGeometry args={[24000, 24000]} />
    </mesh>
  );
}

const birdCount = 70;

/** Two wings, a round body, a small head, a long bill and two long legs. Everything but the wings lies close to x = 0. */
function birdShape() {
  const wings = [0, 0.1, -0.28, 0, 0.1, 0.3, 1, 0.1, 0.16, 0, 0.1, -0.28, -1, 0.1, 0.16, 0, 0.1, 0.3];
  const body = new THREE.OctahedronGeometry(1, 1).scale(0.12, 0.14, 0.4);
  const head = new THREE.OctahedronGeometry(0.085).translate(0, 0.27, -0.46);
  const neck = new THREE.CylinderGeometry(0.045, 0.09, 0.28, 4).rotateX(-0.75).translate(0, 0.17, -0.37).toNonIndexed();
  const bill = new THREE.ConeGeometry(0.026, 0.4, 4).rotateX(-Math.PI / 2 - 0.12).translate(0, 0.23, -0.7).toNonIndexed();
  const legs = [-0.05, 0.05].map((x) => new THREE.CylinderGeometry(0.013, 0.013, 0.44, 3).translate(x, -0.3, 0.04).toNonIndexed());
  return [wings, ...[body, head, neck, bill, ...legs].map((shape) => [...shape.attributes.position.array])].flat();
}

/** Godwits feeding on the sand, until the engines start. */
function Birds({ state }: { state: React.RefObject<CollectionState> }) {
  const left = useRef(0);
  const { geometry, material } = useMemo(() => {
    const wing = new THREE.BufferGeometry();
    wing.setAttribute("position", new THREE.Float32BufferAttribute(birdShape(), 3));
    const birds = new THREE.InstancedBufferGeometry().copy(wing as THREE.InstancedBufferGeometry);
    birds.instanceCount = birdCount;
    let seed = 41;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const home = new Float32Array(birdCount * 3);
    const nature = new Float32Array(birdCount * 3);
    for (let index = 0; index < birdCount; index += 1) {
      home.set([-15 - random() * 50, waterHeight + 0.3, -14 - random() * 55], index * 3);
      nature.set([random(), random(), random()], index * 3);
    }
    birds.setAttribute("home", new THREE.InstancedBufferAttribute(home, 3));
    birds.setAttribute("nature", new THREE.InstancedBufferAttribute(nature, 3));
    return {
      geometry: birds,
      material: new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: { up: { value: 0 }, time: skyUniforms.time },
        vertexShader: /* glsl */ `
          uniform float up, time;
          attribute vec3 home, nature;
          varying float shade;
          void main() {
            float flown = max(up - nature.x * 1.6, 0.0);
            float beat = sin(time * (13.0 + nature.y * 4.0) + nature.z * 6.3);
            vec3 p = position * (0.5 + nature.y * 0.15);
            float open = smoothstep(0.0, 0.4, flown);
            float wing = step(0.13, abs(position.x));
            p.y += wing * mix(-0.02, beat * 0.42, open);
            p.x *= mix(1.0, mix(0.11, 1.0, open), wing);
            // Legs trail behind in the air.
            if (position.y < -0.09) p = mix(p, vec3(p.x, -0.04, 0.3 - p.y), open);
            // On the ground they walk a few steps and probe the sand.
            float probe = (1.0 - open) * smoothstep(0.55, 0.9, sin(time * (0.5 + nature.y * 0.5) + nature.z * 40.0));
            p.yz += probe * smoothstep(-0.1, -0.5, position.z) * vec2(-0.3 + 0.05 * sin(time * 9.0 + nature.x * 9.0), 0.12);
            float turn = 0.5 + nature.z * 0.9 + sin(flown * 0.5 + nature.x * 5.0) * 0.4;
            p.xz = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * p.xz;
            float run = flown * flown / (flown + 1.2);
            vec3 way = vec3(-sin(turn), 0.0, -cos(turn)) * run * (12.0 + nature.y * 4.0);
            way.y = (1.0 - exp(-flown * 0.45)) * (13.0 + nature.x * 16.0) + sin(flown * 1.7 + nature.z * 6.0) * 0.6 * open;
            shade = 0.5 + 0.5 * nature.y;
            gl_Position = projectionMatrix * viewMatrix * vec4(home + way + p, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          varying float shade;
          void main() {
            gl_FragColor = vec4(mix(vec3(0.05, 0.035, 0.03), vec3(0.2, 0.12, 0.08), shade), 1.0);
            #include <colorspace_fragment>
          }
        `
      })
    };
  }, []);
  useFrame((_, dt) => {
    const { phase, phaseTime } = state.current;
    const startled = !(phase === "bag" || phase === "walk" || (phase === "liftoff" && phaseTime < 0.7));
    left.current = startled ? left.current + Math.min(dt, 0.1) : 0;
    material.uniforms.up.value = left.current;
  });
  return <mesh geometry={geometry} material={material} frustumCulled={false} />;
}

const warm = "#ffa64d";

/** One set of materials for the quay. */
const makeMaterials = (): Partial<Record<Part, THREE.Material>> => ({
  room: wornMetal({ paint: "#8f8a78", rust: 0.42, wet: 0.45, dry: true, metalness: 0.3 }),
  machine: wornMetal({ paint: "#4f6b60", rust: 0.4, wet: 0.4, dry: true }),
  rail: wornMetal({ paint: "#b88a34", rust: 0.38, wet: 0.4, dry: true, metalness: 0.35 }),
  door: wornMetal({ paint: "#b4501c", rust: 0.3, wet: 0.4, dry: true }),
  steel: wornMetal({ paint: "#50585a", rust: 0.55, wet: 0.5, dry: true, metalness: 0.5 }),
  dark: new THREE.MeshStandardMaterial({ color: "#14110f", roughness: 0.7, metalness: 0.2 }),
  cloth: new THREE.MeshStandardMaterial({ color: "#7d6645", roughness: 1 }),
  paper: new THREE.MeshStandardMaterial({ color: "#c9bb9c", roughness: 0.9 }),
  glass: new THREE.MeshBasicMaterial({ color: "#ffd9a0", toneMapped: false })
});

function Glow({ position, map, size, colour = warm }: { position: [number, number, number]; map: THREE.Texture; size: number; colour?: string }) {
  return (
    <sprite position={position} scale={size}>
      <spriteMaterial map={map} color={colour} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </sprite>
  );
}

function Mailbag({ state }: { state: React.RefObject<CollectionState> }) {
  const bag = useRef<THREE.Mesh>(null);
  const [geometry, material] = useMemo(() => [makeSackGeometry(), makeSackMaterial()], []);
  useFrame(() => {
    if (bag.current) bag.current.visible = state.current.phase === "bag";
  });
  const [x, , z] = spots.bag.position;
  return <mesh ref={bag} geometry={geometry} material={material} position={[x - 0.1, 0.9, z]} rotation-y={0.6} scale={[0.86, 0.78, 0.86]} castShadow receiveShadow />;
}

/** Water and mist blown off the boards when the engines light. */
function Downwash({ state }: { state: React.RefObject<CollectionState> }) {
  const points = useRef<THREE.Points>(null);
  const { geometry, material } = useMemo(() => {
    const count = 420;
    const made = new THREE.BufferGeometry();
    made.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    made.setAttribute("seed", new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, () => Math.random()), 3));
    return {
      geometry: made,
      material: new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { time: skyUniforms.time, sun: skyUniforms.sun, strength: { value: 0 }, ship: { value: new THREE.Vector3() }, floorHeight: { value: 0 } },
        vertexShader: /* glsl */ `
          uniform float time, strength, floorHeight;
          uniform vec3 sun, ship;
          attribute vec3 seed;
          varying float shade;
          varying vec3 tint;
          void main() {
            float age = fract(time * (0.5 + seed.y * 0.35) + seed.z);
            float angle = seed.x * 6.2831853;
            float reach = 1.5 + age * (9.0 + seed.y * 8.0);
            vec3 place = vec3(ship.x + cos(angle) * reach, floorHeight + 0.2 + age * age * (1.5 + seed.y * 2.5), ship.z + 5.0 + sin(angle) * reach);
            vec4 seen = viewMatrix * vec4(place, 1.0);
            gl_PointSize = min(projectionMatrix[1][1] * 420.0 * (0.5 + age * 2.6) / max(-seen.z, 1.0), 260.0);
            shade = strength * smoothstep(0.0, 0.12, age) * (1.0 - age) * (0.5 + seed.y * 0.5);
            // Lit from behind, spray glows.
            float through = pow(max(dot(normalize(place - cameraPosition), sun), 0.0), 3.0);
            tint = mix(vec3(0.16, 0.2, 0.27), vec3(1.1, 0.58, 0.3), 0.2 + through * 0.8);
            gl_Position = shade > 0.003 ? projectionMatrix * seen : vec4(0.0, 0.0, 2.0, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          varying float shade;
          varying vec3 tint;
          void main() {
            float body = max(1.0 - length(gl_PointCoord * 2.0 - 1.0), 0.0);
            gl_FragColor = vec4(tint, body * body * shade * 0.34);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `
      })
    };
  }, []);
  useFrame((_, dt) => {
    const { phase, phaseTime, ship } = state.current;
    const { strength, ship: at, floorHeight } = material.uniforms;
    const lifting = phase === "liftoff" && phaseTime > 0.5;
    // Flying low, the ship draws a trail of spray over the channel.
    const low = phase === "channel" || lifting ? THREE.MathUtils.smoothstep(26 - ship.y, 0, 15) : 0;
    strength.value += ((lifting ? Math.max(low, 0.4) : low * 0.55) - strength.value) * (1 - Math.exp(-Math.min(dt, 0.1) * 3));
    at.value.set(ship.x, ship.y, ship.z);
    floorHeight.value = ship.z > -10 && lifting ? 0 : waterHeight;
    if (points.current) points.current.visible = strength.value > 0.01;
  });
  return <points ref={points} geometry={geometry} material={material} frustumCulled={false} renderOrder={2} />;
}

function Sign({ make, position, turn, size }: { make: () => THREE.Texture; position: [number, number, number]; turn: number; size: [number, number] }) {
  const map = useMemo(make, [make]);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <mesh position={position} rotation-y={turn}>
      <planeGeometry args={size} />
      <meshStandardMaterial map={map} emissiveMap={map} emissive="#ffffff" emissiveIntensity={0.16} transparent roughness={0.85} polygonOffset polygonOffsetFactor={-2} />
    </mesh>
  );
}

/** The quay, the flats and the channel. Hidden once the ship is above the cloud. */
export function Quay({ state, glow }: { state: React.RefObject<CollectionState>; glow: THREE.Texture }) {
  const group = useRef<THREE.Group>(null);
  const boat = useRef<THREE.Mesh>(null);
  const built = useMemo(() => ({ ...buildQuay(), boat: buildBoat(), timber: makeTimberMaterial(), metal: makeMaterials() }), []);
  useEffect(
    () => () => {
      [built.wood, built.boat, ...built.pieces.map(({ geometry }) => geometry)].forEach((geometry) => geometry.dispose());
      [built.timber, ...Object.values(built.metal)].forEach((material) => material.dispose());
    },
    [built]
  );
  useFrame(({ camera }) => {
    if (group.current) group.current.visible = camera.position.y < cloudTop;
    const time = state.current.elapsed;
    boat.current?.position.set(boatPlace[0], boatPlace[1] + Math.sin(time * 0.9) * 0.03, boatPlace[2]);
    boat.current?.rotation.set(Math.sin(time * 0.7) * 0.012, 0.12, Math.sin(time * 1.1 + 1) * 0.03);
  });

  return (
    <group ref={group}>
      <Flats />
      <Birds state={state} />
      <mesh geometry={built.wood} material={built.timber} castShadow receiveShadow />
      <mesh ref={boat} geometry={built.boat} material={built.timber} castShadow receiveShadow />
      {built.pieces.map(({ part, geometry }) => (
        <mesh key={part} geometry={geometry} material={built.metal[part]} castShadow={part !== "glass"} receiveShadow={part !== "glass"} />
      ))}
      <Sign make={quaySign} position={[9.5, 3.95, 39.96]} turn={Math.PI} size={[4.6, 0.575]} />
      <Sign make={shipBoard} position={[5.09, 1.85, 45.75]} turn={Math.PI / 2} size={[1.2, 1.4]} />
      {quayLamps.map(([x, y, z]) => (
        <Glow key={`${x},${z}`} position={[x + (x > 9.5 ? -0.35 : 0.35), y, z]} map={glow} size={2.4} />
      ))}
      {gates.flatMap(({ x, z }) =>
        [-1, 1].map((side) => <Glow key={`${z},${side}`} position={[x + side * gateHalfWidth, 10.6, z]} map={glow} size={15} />)
      )}
      <pointLight position={[shedLamp[0], shedLamp[1] - 0.1, shedLamp[2]]} color="#ff9d4a" intensity={16} distance={11} />
      <pointLight position={[10.6, 3.1, 13]} color="#ff9440" intensity={22} distance={13} />
      <pointLight position={[8.4, 3.1, 21.2]} color="#ff9440" intensity={18} distance={11} />
      <Glow position={[...shedLamp]} map={glow} size={1.3} />
      <Mailbag state={state} />
      <Downwash state={state} />
    </group>
  );
}
