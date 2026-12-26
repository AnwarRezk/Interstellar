import { useFrame } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { platformTop } from "./level";
import { doorOpen, type MissionState } from "./mission";
import { Interior } from "./Interior";
import type { Part } from "./pile";
import { buildBridgeMiddle, buildDish, buildDoor, buildStation } from "./stationParts";
import { wornMetal } from "./wornMetal";

const lampColour = "#ff9a3c";

/** One set of materials for the whole station. */
function makeMaterials(): Record<Part, THREE.Material> {
  return {
    hull: wornMetal({ paint: "#55686b", rust: 0.36, plates: [2.4, 1.6], wet: 0.7 }),
    room: wornMetal({ paint: "#b9b5a6", rust: 0.23, plates: [2, 1.33], wet: 0.5 }),
    deck: wornMetal({ paint: "#4a5459", rust: 0.4, plates: [2.6, 2.6], grip: true, wet: 0.85, metalness: 0.4 }),
    machine: wornMetal({ paint: "#6d7f6a", rust: 0.4, wet: 0.4 }),
    door: wornMetal({ paint: "#c2571d", rust: 0.38, wet: 0.5 }),
    step: wornMetal({ paint: "#59636a", rust: 0.45, grip: true, wet: 0.7, metalness: 0.4 }),
    rail: wornMetal({ paint: "#c98f2a", rust: 0.4, wet: 0.5 }),
    steel: wornMetal({ paint: "#50585a", rust: 0.5, wet: 0.6, metalness: 0.55 }),
    dark: new THREE.MeshStandardMaterial({ color: "#15181a", roughness: 0.75 }),
    stripe: wornMetal({ paint: "#d69a24", rust: 0.45, wet: 0.6 }),
    glass: new THREE.MeshStandardMaterial({ color: "#1a120a", emissive: "#ff9b45", emissiveIntensity: 0, roughness: 0.15 }),
    screen: new THREE.MeshStandardMaterial({ color: "#061012", emissive: "#58d6b4", emissiveIntensity: 0, roughness: 0.2 }),
    tube: new THREE.MeshStandardMaterial({ color: "#8d8878", emissive: "#ffe2b4", emissiveIntensity: 0, roughness: 0.4 }),
    fitting: wornMetal({ paint: "#8f9a88", rust: 0.12, wet: 0.35, metalness: 0.1 }),
    cloth: new THREE.MeshStandardMaterial({ color: "#5d5a4c", roughness: 0.95 }),
    blanket: new THREE.MeshStandardMaterial({ color: "#5a3327", roughness: 1, side: THREE.DoubleSide }),
    paper: new THREE.MeshStandardMaterial({ color: "#cfc7b2", roughness: 0.85 }),
    rust: new THREE.MeshStandardMaterial({ color: "#3a1d0c", roughness: 0.15 })
  };
}

function Built({ pieces, materials }: { pieces: { part: Part; geometry: THREE.BufferGeometry }[]; materials: Record<Part, THREE.Material> }) {
  return (
    <>
      {pieces.map(({ part, geometry }) => (
        <mesh key={part} geometry={geometry} material={materials[part]} castShadow={part !== "glass"} receiveShadow />
      ))}
    </>
  );
}

function Rungs({ x, z, from, to, across }: { x: number; z: number; from: number; to: number; across: number }) {
  const count = Math.floor((to - from) / 0.35);
  return (
    <group>
      {Array.from({ length: count }, (_, index) => (
        <mesh key={index} position={[x, from + 0.3 + index * 0.35, z]}>
          <boxGeometry args={[0.05, 0.05, across]} />
          <meshStandardMaterial color="#d8982f" emissive="#3a1c00" roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

function Sign({ text, position, turn, width = 2.4 }: { text: string[]; position: [number, number, number]; turn: number; width?: number }) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 256;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#1d2327";
    context.fillRect(0, 0, 512, 256);
    context.strokeStyle = lampColour;
    context.lineWidth = 8;
    context.strokeRect(8, 8, 496, 240);
    context.fillStyle = "#ffe3bd";
    context.textAlign = "center";
    context.textBaseline = "middle";
    text.forEach((line, index) => {
      const big = index > 0 || text.length === 1;
      context.font = `700 ${big ? (line.length > 12 ? 50 : 96) : 40}px Arial, sans-serif`;
      context.fillText(line, 256, text.length === 1 ? 132 : 76 + index * 100, 470);
    });
    const result = new THREE.CanvasTexture(canvas);
    result.colorSpace = THREE.SRGBColorSpace;
    return result;
  }, [text]);
  return (
    <mesh position={position} rotation={[0, turn, 0]}>
      <planeGeometry args={[width, width / 2]} />
      <meshStandardMaterial map={texture} emissiveMap={texture} emissive="#ffffff" emissiveIntensity={0.28} roughness={0.45} />
    </mesh>
  );
}

/** Light scattered by the rain around a lamp. */
function makeHalo() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.12, "rgba(255,255,255,0.45)");
  gradient.addColorStop(0.4, "rgba(255,255,255,0.12)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

/** The station's number and landing ring, painted on the pad and scuffed by years of landings. */
function PadMarking() {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1024;
    const context = canvas.getContext("2d")!;
    context.strokeStyle = context.fillStyle = "#d9d2bf";
    context.lineWidth = 30;
    context.beginPath();
    context.arc(512, 512, 455, 0, Math.PI * 2);
    context.stroke();
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.font = '800 560px "Archivo Variable", Arial, sans-serif';
    context.fillText("4", 512, 540);
    context.globalCompositeOperation = "destination-out";
    for (let index = 0; index < 2600; index += 1) {
      context.globalAlpha = Math.random() * 0.8;
      const size = Math.random() ** 3 * 26 + 1;
      context.fillRect(Math.random() * 1024, Math.random() * 1024, size * (1 + Math.random() * 5), size * 0.5);
    }
    const result = new THREE.CanvasTexture(canvas);
    result.colorSpace = THREE.SRGBColorSpace;
    result.anisotropy = 8;
    return result;
  }, []);
  return (
    <mesh position={[-34.4, 0.008, 0]} rotation={[-Math.PI / 2, 0, -Math.PI / 2]} receiveShadow>
      <planeGeometry args={[14.4, 14.4]} />
      <meshStandardMaterial map={texture} transparent opacity={0.92} emissive="#d9d2bf" emissiveMap={texture} emissiveIntensity={0.07} roughness={0.55} polygonOffset polygonOffsetFactor={-2} depthWrite={false} />
    </mesh>
  );
}

const signs = {
  order: ["PUMP START ORDER", "B   C   A"],
  a: ["A"],
  b: ["B"],
  c: ["C"],
  stationClock: ["SINCE LAST CREW, HERE", "26 MINUTES"],
  earthClock: ["SINCE LAST CREW, EARTH", "4 Y 4 M"],
  hall: ["DOWN", "PUMP HALL"],
  letters: ["TO EARTH", "OUTGOING POST"]
};

const working = "#ffd9a6";

/** Lamps that are lit from the start, and lamps that need the breaker. Strip lights have no bulb or halo of their own. */
const lamps: { position: [number, number, number]; always: boolean; reach: number; strip?: boolean }[] = [
  { position: [-26.6, 3, -2.2], always: true, reach: 26 },
  { position: [-8.4, 3, 1.9], always: true, reach: 18 },
  { position: [-6.6, 1.8, -9.2], always: true, reach: 14 },
  { position: [-2, -2.4, 8.6], always: true, reach: 15 },
  { position: [4.6, -1.3, 0], always: false, reach: 24, strip: true },
  { position: [1.5, 3.3, 0], always: false, reach: 15, strip: true },
  { position: [8.8, 6.4, 2], always: false, reach: 14 },
  { position: [-1, 16.4, 1.7], always: false, reach: 14 }
];

/**
 * Each slot is one light. Slots with two lamps give it to the one the player can see:
 * lights cost time on every surface, so rooms and open air share them.
 */
const lightSlots: { above: number; below: number; split: "hall" | "roof" | null }[] = [
  { above: 0, below: 4, split: "hall" },
  { above: 7, below: 3, split: "hall" },
  { above: 6, below: 5, split: "roof" },
  { above: 1, below: 1, split: null },
  { above: 2, below: 2, split: null }
];

/** Small lights around the edge of the pad and on its ring, so it can't be mistaken for water. */
const padLights = [
  ...Array.from({ length: 5 }, (_, index) => -7.95 + index * 3.975).flatMap((side) => [
    [-42 + (side + 7.95), 1.12, -7.95],
    [-42 + (side + 7.95), 1.12, 7.95],
    [-41.95, 1.12, side]
  ]),
  ...Array.from({ length: 12 }, (_, index) => (index / 12) * Math.PI * 2).map((angle) => [-34.4 + Math.cos(angle) * 6.4, 0.05, Math.sin(angle) * 6.4])
].flat();
const padLightPlaces = new Float32Array(padLights);

export const Station = memo(function Station({ state }: { state: React.RefObject<MissionState> }) {
  const door = useRef<THREE.Group>(null);
  const middle = useRef<THREE.Group>(null);
  const dish = useRef<THREE.Group>(null);
  const lampLights = useRef<THREE.Group>(null);
  const clampPin = useRef<THREE.Mesh>(null);
  const lights = useRef<(THREE.PointLight | null)[]>([]);
  const showing = useRef(lightSlots.map(({ above }) => above));
  const fade = useRef(lightSlots.map(() => 1));
  const fall = useRef(0);
  const sincePower = useRef(state.current.breakerOn ? 9 : 0);
  const materials = useMemo(makeMaterials, []);
  const halo = useMemo(makeHalo, []);
  const built = useMemo(() => ({ station: buildStation(), middle: buildBridgeMiddle(), door: buildDoor(), dish: buildDish() }), []);
  useEffect(
    () => () => {
      Object.values(materials).forEach((material) => material.dispose());
      Object.values(built).forEach((pieces) => pieces.forEach(({ geometry }) => geometry.dispose()));
    },
    [materials, built]
  );

  useFrame(({ camera }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const now = state.current;
    if (door.current) {
      const target = doorOpen(now) ? 2.2 : 0;
      door.current.position.y += (target - door.current.position.y) * (1 - Math.exp(-dt * 2.5));
    }
    if (middle.current) {
      fall.current = now.bridgeBroken ? fall.current + dt : 0;
      middle.current.position.y = -4.5 * fall.current * fall.current;
      middle.current.rotation.z = fall.current * 0.35;
      middle.current.visible = fall.current < 3;
    }
    if (dish.current) dish.current.rotation.y = (1 - now.dish) * 1.9;
    // The windows and screens come on with the breaker.
    const power = now.breakerOn ? 1 : 0;
    const settle = 1 - Math.exp(-dt * 3);
    // Strip lights stutter before they catch.
    sincePower.current = now.breakerOn ? sincePower.current + dt : 0;
    const catching = sincePower.current < 1.3 && Math.sin(sincePower.current * 47) + Math.sin(sincePower.current * 31) < 0.4;
    const strip = now.breakerOn && !catching ? 1 : 0;
    if (materials.tube instanceof THREE.MeshStandardMaterial) materials.tube.emissiveIntensity = strip * 2.6;
    [materials.glass, materials.screen].forEach((material, index) => {
      if (!(material instanceof THREE.MeshStandardMaterial)) return;
      material.emissiveIntensity += (power * (index ? 1.6 : 1.1) - material.emissiveIntensity) * settle;
    });
    const isLit = (index: number) => {
      const lamp = lamps[index];
      const lit = lamp.always || (lamp.strip ? strip > 0 : now.breakerOn);
      return lit && !(now.phase === "escape" && Math.sin(now.elapsed * 23 + index * 4) > 0.86);
    };
    lampLights.current?.children.forEach((child, index) => {
      child.visible = isLit(index) && !lamps[index].strip;
    });
    const { x, y, z } = camera.position;
    const inHall = y < -0.3 || (y < 3 && x > -9 && x < -4.6 && z > -9 && z < 0);
    lightSlots.forEach(({ above, below, split }, slot) => {
      const light = lights.current[slot];
      if (!light) return;
      const wanted = split === "hall" ? (inHall ? below : above) : split === "roof" ? (y < 4.2 ? below : above) : above;
      const shown = showing.current[slot];
      const lamp = lamps[shown];
      const full = isLit(shown) ? lamp.reach * (lamp.strip ? 3.4 : 3.2) : 0;
      if (wanted === shown) {
        fade.current[slot] = Math.min(1, fade.current[slot] + dt * 5);
      } else {
        fade.current[slot] -= dt * 5;
        if (fade.current[slot] <= 0) {
          fade.current[slot] = 0;
          showing.current[slot] = wanted;
          light.position.set(...lamps[wanted].position);
          light.distance = lamps[wanted].reach;
          light.color.set(lamps[wanted].strip ? working : lampColour);
        }
      }
      // Dim lights instead of removing them: a new number of lights would make every material compile again.
      light.intensity = full * Math.max(0, fade.current[slot]);
    });
    if (clampPin.current) clampPin.current.rotation.z = now.checkpoint === "approach" ? 0.9 : 0;
  });

  return (
    <group>
      <Built pieces={built.station} materials={materials} />
      <group ref={middle}>
        <Built pieces={built.middle} materials={materials} />
      </group>
      <group ref={door}>
        <Built pieces={built.door} materials={materials} />
      </group>
      <PadMarking />

      <Rungs x={7.5} z={0} from={0} to={4.3} across={0.9} />
      <Rungs x={1.06} z={0} from={4.3} to={platformTop} across={0.8} />

      <Interior state={state} steel={materials.machine} />
      <Sign text={signs.a} position={[3.6, -2.6, -8.8]} turn={0} width={2} />
      <Sign text={signs.b} position={[13.84, -2.6, -5.7]} turn={-Math.PI / 2} width={2} />
      <Sign text={signs.c} position={[9.7, -2.6, 8.8]} turn={Math.PI} width={2} />
      <Sign text={signs.order} position={[0.6, -3.6, 8.8]} turn={Math.PI} width={3} />
      <Sign text={signs.stationClock} position={[0.6, 2.3, -5.95]} turn={0} />
      <Sign text={signs.earthClock} position={[3.4, 2.3, -5.95]} turn={0} />
      <Sign text={signs.letters} position={[-1, 2.42, 5.95]} turn={Math.PI} width={1.9} />
      <Sign text={signs.hall} position={[-6.6, 1.6, -8.85]} turn={0} width={1.8} />

      <mesh ref={clampPin} position={[-28, 0.45, 5]}>
        <boxGeometry args={[0.16, 0.9, 0.16]} />
        <meshStandardMaterial color="#ffb65c" emissive="#6a3600" />
      </mesh>

      <group ref={dish} position={[-1.8, platformTop, 0]}>
        <mesh position={[-0.75, 1.0, 0]}>
          <boxGeometry args={[0.12, 0.12, 1.1]} />
          <meshStandardMaterial color="#ffb65c" emissive="#5a3000" />
        </mesh>
        <mesh position={[-0.9, 1.9, 0]} material={materials.steel} castShadow>
          <cylinderGeometry args={[0.13, 0.2, 3.8, 16]} />
        </mesh>
        <group position={[-1.5, 4.2, 0]} rotation={[0, 0, -0.35]}>
          <Built pieces={built.dish} materials={materials} />
        </group>
      </group>

      {lightSlots.map(({ above }, slot) => (
        <pointLight
          key={slot}
          ref={(light) => {
            lights.current[slot] = light;
          }}
          position={lamps[above].position}
          color={lampColour}
          intensity={0}
          distance={lamps[above].reach}
          decay={1.7}
        />
      ))}
      <points frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[padLightPlaces, 3]} />
        </bufferGeometry>
        <pointsMaterial map={halo} color="#ffb060" size={0.9} transparent depthWrite={false} blending={THREE.AdditiveBlending} fog={false} toneMapped={false} />
      </points>

      <group ref={lampLights}>
        {lamps.map((lamp) => (
          <group key={lamp.position.join()} position={lamp.position}>
            <mesh>
              <sphereGeometry args={[0.1, 12, 10]} />
              <meshBasicMaterial color="#ffe0b8" toneMapped={false} />
            </mesh>
            <sprite scale={lamp.reach * 0.13}>
              <spriteMaterial map={halo} color="#ff9440" transparent opacity={0.5} depthWrite={false} blending={THREE.AdditiveBlending} />
            </sprite>
          </group>
        ))}
      </group>
    </group>
  );
});
