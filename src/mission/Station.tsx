import { useFrame } from "@react-three/fiber";
import { memo, useMemo, useRef } from "react";
import * as THREE from "three";
import { hall, hallFloor, platformTop, solids, spots, type Box } from "./level";
import { doorOpen, type MissionState } from "./mission";

const colours: Record<Exclude<Box["look"], "unseen" | "rail">, string> = {
  hull: "#7c868c",
  deck: "#626b70",
  machine: "#8c8574",
  door: "#a3622d",
  step: "#6c757a"
};

const lampColour = "#ff9a3c";

function Solid({ solid }: { solid: Box }) {
  const size = solid.max.map((value, index) => value - solid.min[index]) as [number, number, number];
  const centre = solid.max.map((value, index) => (value + solid.min[index]) / 2) as [number, number, number];
  if (solid.look === "unseen") return null;
  if (solid.look !== "rail") {
    return (
      <mesh position={centre} receiveShadow castShadow>
        <boxGeometry args={size} />
        <meshStandardMaterial color={colours[solid.look]} roughness={0.85} metalness={0.1} />
      </mesh>
    );
  }
  // Rails collide as a solid wall but are drawn as bars and posts.
  const alongX = size[0] > size[2];
  const length = alongX ? size[0] : size[2];
  const bar: [number, number, number] = alongX ? [length, 0.06, 0.06] : [0.06, 0.06, length];
  const posts = Math.max(2, Math.round(length / 2.4) + 1);
  return (
    <group position={[centre[0], solid.min[1], centre[2]]}>
      {[1.05, 0.55].map((height) => (
        <mesh key={height} position={[0, height, 0]}>
          <boxGeometry args={bar} />
          <meshStandardMaterial color="#c0a060" roughness={0.7} />
        </mesh>
      ))}
      {Array.from({ length: posts }, (_, index) => {
        const offset = (index / (posts - 1) - 0.5) * (length - 0.08);
        return (
          <mesh key={index} position={[alongX ? offset : 0, 0.53, alongX ? 0 : offset]}>
            <boxGeometry args={[0.07, 1.06, 0.07]} />
            <meshStandardMaterial color="#c0a060" roughness={0.7} />
          </mesh>
        );
      })}
    </group>
  );
}

function Rungs({ x, z, from, to, across }: { x: number; z: number; from: number; to: number; across: number }) {
  const count = Math.floor((to - from) / 0.35);
  return (
    <group>
      {Array.from({ length: count }, (_, index) => (
        <mesh key={index} position={[x, from + 0.3 + index * 0.35, z]}>
          <boxGeometry args={[0.06, 0.05, across]} />
          <meshStandardMaterial color="#ffb65c" emissive="#5a3000" roughness={0.6} />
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
      <meshBasicMaterial map={texture} toneMapped={false} />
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
  letters: ["UNSENT", "412 LETTERS"]
};

/** Lamps that are lit from the start, and lamps that need the breaker. */
const lamps: { position: [number, number, number]; always: boolean; reach: number }[] = [
  { position: [-26.6, 3, -2.2], always: true, reach: 26 },
  { position: [-8.4, 3, 1.9], always: true, reach: 18 },
  { position: [-6.6, 1.8, -9.2], always: true, reach: 14 },
  { position: [-2, -2.4, 8.6], always: true, reach: 15 },
  { position: [6, -1, -8.6], always: false, reach: 22 },
  { position: [2, 3.6, 0], always: false, reach: 16 },
  { position: [8.8, 6.4, 2], always: false, reach: 14 },
  { position: [-1, 16.4, 1.7], always: false, reach: 14 }
];

export const Station = memo(function Station({ state }: { state: React.RefObject<MissionState> }) {
  const door = useRef<THREE.Group>(null);
  const middle = useRef<THREE.Group>(null);
  const water = useRef<THREE.Mesh>(null);
  const dish = useRef<THREE.Group>(null);
  const lampLights = useRef<THREE.Group>(null);
  const pumpLamps = useRef<THREE.Group>(null);
  const clampPin = useRef<THREE.Mesh>(null);
  const fall = useRef(0);

  useFrame((_, rawDt) => {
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
    if (water.current) water.current.position.y = now.flood;
    if (dish.current) dish.current.rotation.y = (1 - now.dish) * 1.9;
    lampLights.current?.children.forEach((child, index) => {
      const lit = lamps[index].always || now.breakerOn;
      const sinking = now.phase === "escape" && Math.sin(now.elapsed * 23 + index * 4) > 0.86;
      child.visible = lit && !sinking;
    });
    pumpLamps.current?.children.forEach((child, index) => {
      if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.MeshBasicMaterial)) return;
      const running = now.pumpsStarted > ["pumpB", "pumpC", "pumpA"].indexOf(["pumpA", "pumpB", "pumpC"][index]);
      child.material.color.set(running ? "#6dff9a" : now.breakerOn ? lampColour : "#5a1d14");
    });
    if (clampPin.current) clampPin.current.rotation.z = now.checkpoint === "approach" ? 0.9 : 0;
  });

  const fixed = solids.filter((solid) => solid.id !== "room-door" && !solid.id.startsWith("bridge-middle"));
  const span = solids.filter((solid) => solid.id.startsWith("bridge-middle"));
  const doorBox = solids.filter((solid) => solid.id === "room-door");

  return (
    <group>
      {fixed.map((solid) => (
        <Solid key={solid.id} solid={solid} />
      ))}
      <group ref={middle}>
        {span.map((solid) => (
          <Solid key={solid.id} solid={solid} />
        ))}
      </group>
      <group ref={door}>
        {doorBox.map((solid) => (
          <Solid key={solid.id} solid={solid} />
        ))}
      </group>

      {[-39, -29].map((x) =>
        [-6, 6].map((z) => (
          <mesh key={`${x}${z}`} position={[x, -3.5, z]}>
            <cylinderGeometry args={[0.9, 0.9, 6, 12]} />
            <meshStandardMaterial color="#4b5358" roughness={0.9} />
          </mesh>
        ))
      )}

      <Rungs x={7.5} z={0} from={0} to={4.3} across={0.9} />
      <Rungs x={1.06} z={0} from={4.3} to={platformTop} across={0.8} />

      <mesh ref={water} position={[(hall.x0 + hall.x1) / 2, -4.7, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[hall.x1 - hall.x0, hall.z1 - hall.z0]} />
        <meshStandardMaterial color="#0d2a30" transparent opacity={0.82} roughness={0.12} metalness={0.2} side={THREE.DoubleSide} />
      </mesh>

      <group ref={pumpLamps}>
        {[spots.pumpA, spots.pumpB, spots.pumpC].map((spot, index) => {
          const [x, z] = [[2, -6], [11, -4], [8, 5]][index];
          return (
            <mesh key={spot.id} position={[x, -4.2, z]}>
              <sphereGeometry args={[0.2, 16, 12]} />
              <meshBasicMaterial color="#5a1d14" toneMapped={false} />
            </mesh>
          );
        })}
      </group>
      <Sign text={signs.a} position={[2, -3.2, -8.95]} turn={0} width={2} />
      <Sign text={signs.b} position={[13.95, -3.2, -4]} turn={-Math.PI / 2} width={2} />
      <Sign text={signs.c} position={[8, -3.2, 8.95]} turn={Math.PI} width={2} />
      <Sign text={signs.order} position={[0.6, -3.6, 8.95]} turn={Math.PI} width={3} />
      <Sign text={signs.stationClock} position={[0.6, 2.3, -5.95]} turn={0} />
      <Sign text={signs.earthClock} position={[3.4, 2.3, -5.95]} turn={0} />
      <Sign text={signs.letters} position={[-1, 2.1, 5.95]} turn={Math.PI} />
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
        <mesh position={[-0.9, 1.5, 0]}>
          <cylinderGeometry args={[0.12, 0.16, 3, 12]} />
          <meshStandardMaterial color="#7c868c" />
        </mesh>
        <mesh position={[-2.2, 4.4, 0]} rotation={[0, 0, Math.PI / 2 + 0.35]}>
          <sphereGeometry args={[3, 32, 12, 0, Math.PI * 2, 0, 0.95]} />
          <meshStandardMaterial color="#a9b2b6" side={THREE.DoubleSide} roughness={0.6} />
        </mesh>
      </group>

      <group ref={lampLights}>
        {lamps.map((lamp) => (
          <group key={lamp.position.join()} position={lamp.position}>
            <pointLight color={lampColour} intensity={lamp.reach * 3.2} distance={lamp.reach} decay={1.7} />
            <mesh>
              <sphereGeometry args={[0.16, 12, 10]} />
              <meshBasicMaterial color="#ffd09a" toneMapped={false} />
            </mesh>
          </group>
        ))}
      </group>

      <mesh position={[(hall.x0 + hall.x1) / 2, hallFloor - 1, 0]}>
        <boxGeometry args={[hall.x1 - hall.x0 + 0.6, 1.4, hall.z1 - hall.z0 + 0.6]} />
        <meshStandardMaterial color="#3d4448" />
      </mesh>
    </group>
  );
});
