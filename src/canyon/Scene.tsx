import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import gargantuaUrl from "../assets/gargantua.jpg";
import { Pile, type Part, type Vec } from "../mission/pile";
import { wornMetal } from "../mission/wornMetal";
import { liftHeight, relayCells, startingCells, type CanyonState } from "./canyon";
import { iceUniforms, makeIceMaterial, makeLampMaterial, makeSkyMaterial } from "./ice";
import { bridge, chuteAt, flights, floorY, hatch, heaterIds, ladders, lift, room, roomFloor, roomTop, shipAt, solids, spots } from "./path";
import { bend, lampPlaces, plainY, wallHeights, wallX } from "./shape";

type Live = React.RefObject<CanyonState>;

/** Fine beside the path, and coarser further away. */
function placesAlong() {
  const places: number[] = [];
  for (let z = -2600; z < 2400; ) {
    places.push(z);
    const far = Math.max(0, -230 - z, z - 50);
    z += 1.3 + far * 0.035;
  }
  return places;
}

function grid(columns: Vec[][]) {
  const across = columns[0].length;
  const positions = new Float32Array(columns.flat(2));
  const index: number[] = [];
  for (let i = 0; i < columns.length - 1; i += 1)
    for (let j = 0; j < across - 1; j += 1) {
      const at = i * across + j;
      index.push(at, at + 1, at + across, at + 1, at + across + 1, at + across);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(index);
  return geometry;
}

const plainSteps = [1.5, 6, 14, 26, 45, 75, 130, 220, 380, 650, 1100, 1900, 3200];

/** Both walls with the plain above them, and the floor. */
function buildCanyon() {
  const along = placesAlong();
  const sides = ([1, -1] as const).map((side) =>
    grid(
      along.map((z) => [
        ...wallHeights.map((y): Vec => [wallX(side, y, z), y, z]),
        ...plainSteps.map((step): Vec => {
          const x = wallX(side, 0, z) + side * step;
          const flat = side === 1 && x < 40 && z > -20 && z < 40;
          return [x, flat ? -0.02 : plainY(x, z), z];
        })
      ])
    )
  );
  const floor = grid(
    along.map((z) => {
      const [west, east] = [wallX(-1, floorY, z), wallX(1, floorY, z)];
      return Array.from({ length: 13 }, (_, index): Vec => {
        const share = index / 12;
        const bank = Math.max(0, Math.abs(share - 0.5) * 2 - 0.72) * 9;
        return [west + (east - west) * share, floorY + (z > -128 || z < -216 ? Math.sin(z * 0.4 + share * 9) * 0.6 : 0) + bank, z];
      });
    })
  );
  return [...sides, floor];
}

/** Everything of ice that is stood on, and the frozen fall. */
function buildLedges() {
  const boxes = solids
    .filter(({ look }) => look !== "unseen")
    .map(({ min, max }) => {
      const geometry = new THREE.BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
      return geometry.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    });
  const joined = mergeGeometries(boxes)!;
  joined.deleteAttribute("uv");
  joined.deleteAttribute("normal");
  // The fall is a half pipe with thick ragged lips.
  const pieces = 110;
  const chute = grid(
    Array.from({ length: pieces + 1 }, (_, index) => {
      const share = index / pieces;
      const [x, y, z] = chuteAt(share);
      const next = chuteAt(Math.min(1, share + 0.01));
      const before = chuteAt(Math.max(0, share - 0.01));
      const [dx, dz] = [next[0] - before[0], next[2] - before[2]];
      const flat = Math.hypot(dx, dz) || 1;
      const flatten = Math.max(0, (share - 0.86) / 0.14);
      return [-1.5, -1.25, -1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1, 1.25, 1.5].map((turn): Vec => {
        const lip = Math.max(0, Math.abs(turn) - 1);
        const wide = Math.sin(Math.min(1, Math.abs(turn)) * 1.45) * 2.5 + lip * 3.4;
        const high = ((1 - Math.cos(Math.min(1, Math.abs(turn)) * 1.45)) * 2.5 - lip * 7 + Math.sin(index * 1.7 + turn * 3) * 0.22 * Math.abs(turn)) * (1 - flatten);
        return [x + (-dz / flat) * wide * Math.sign(turn), y - 0.12 + high, z + (dx / flat) * wide * Math.sign(turn)];
      });
    })
  );
  return [joined, chute];
}

function Ice() {
  const material = useMemo(makeIceMaterial, []);
  const pieces = useMemo(() => [...buildCanyon(), ...buildLedges()], []);
  useEffect(
    () => () => {
      material.dispose();
      pieces.forEach((piece) => piece.dispose());
    },
    [material, pieces]
  );
  return (
    <>
      {pieces.map((geometry, index) => (
        <mesh key={index} geometry={geometry} material={material} frustumCulled={false} />
      ))}
    </>
  );
}

function Sky() {
  const mesh = useRef<THREE.Mesh>(null);
  const picture = useLoader(THREE.TextureLoader, gargantuaUrl);
  const material = useMemo(() => makeSkyMaterial(picture), [picture]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ camera }) => {
    mesh.current?.position.copy(camera.position);
  });
  return (
    <mesh ref={mesh} material={material} frustumCulled={false} renderOrder={2}>
      <sphereGeometry args={[1, 48, 32]} />
    </mesh>
  );
}

function Lamps() {
  const height = useThree(({ size, viewport }) => size.height * viewport.dpr);
  const material = useMemo(makeLampMaterial, []);
  const geometry = useMemo(() => {
    const made = new THREE.BufferGeometry();
    made.setAttribute("position", new THREE.Float32BufferAttribute(lampPlaces().flatMap(({ x, y, z }) => [x, y, z]), 3));
    return made;
  }, []);
  material.uniforms.height.value = height;
  useEffect(
    () => () => {
      material.dispose();
      geometry.dispose();
    },
    [material, geometry]
  );
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={4} />;
}

function buildMetal() {
  const pile = new Pile();
  // Ropes along the open side of each flight
  const rope = (points: Vec[]) => {
    points.forEach(([x, y, z]) => pile.bar("steel", [x, y - 0.3, z], [x, y + 1.1, z], 0.035, 6));
    points.slice(1).forEach((to, index) => {
      const from = points[index];
      [1.05, 0.6].forEach((up) => {
        const middle: Vec = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + up - 0.12, (from[2] + to[2]) / 2];
        pile.bar("cloth", [from[0], from[1] + up, from[2]], middle, 0.022, 5);
        pile.bar("cloth", middle, [to[0], to[1] + up, to[2]], 0.022, 5);
      });
    });
  };
  flights.forEach(({ outer, inner, from, to }) => {
    const x = outer + Math.sign(inner - outer) * 0.12;
    rope(Array.from({ length: 15 }, (_, index) => [x, from.y + ((to.y - from.y) * index) / 14, from.z + ((to.z - from.z) * index) / 14] as Vec));
  });
  const line = (x0: number, x1: number, y: number, z: number) => {
    const spans = Math.max(1, Math.round(Math.abs(x1 - x0) / 3.5));
    rope(Array.from({ length: spans + 1 }, (_, index): Vec => [x0 + ((x1 - x0) * index) / spans, y, z]));
  };
  line(bridge.from, bridge.gapFrom + 0.3, bridge.y, bridge.z0 + 0.1);
  line(bridge.from, bridge.gapFrom + 0.3, bridge.y, bridge.z1 - 0.1);
  line(bridge.gapTo - 0.3, bridge.to, bridge.y, bridge.z0 + 0.1);
  line(-38, bridge.to, bridge.y, bridge.z1 - 0.1);
  rope([[-3.9, 0, 9.9], [-3.9, 0, 7], [-3.9, 0, 4]]);
  rope([[-3.9, -22, -61.9], [-3.9, -22, -58.2]]);
  rope([[-3.9, -22, -56.2], [-3.9, -22, -52]]);
  rope([[-7.9, -32, -61.9], [-7.9, -32, -57.5], [-7.9, -32, -53]]);
  rope([[-7.9, -46, 2], [-7.9, -46, 5]]);
  rope([[-7.9, -46, 8], [-7.9, -46, 11]]);
  rope([[-58.1, -46, 1], [-58.1, -46, 5]]);
  rope([[-58.1, -46, 8], [-58.1, -46, 12]]);
  rope([[-58.1, -66, -46], [-58.1, -66, -51]]);

  ladders.forEach(({ min, max, facing }) => {
    const x = facing === 1 ? max[0] - 0.1 : min[0] + 0.1;
    const top = max[1] + 0.5;
    [min[2] + 0.35, max[2] - 0.35].forEach((z) => pile.bar("rail", [x, min[1], z], [x, top, z], 0.045));
    for (let y = min[1] + 0.3; y < top - 0.2; y += 0.36) pile.bar("rail", [x, y, min[2] + 0.35], [x, y, max[2] - 0.35], 0.028, 6);
  });

  // The relay's mast, sunk in the ice up to its shoulders, and the frame round the hatch
  const [mx, mz] = [-35, -186];
  for (let level = 0; level < 9; level += 1) {
    const [low, high] = [floorY + level * 3.2, floorY + (level + 1) * 3.2];
    const wide = (y: number) => 0.62 - ((y - floorY) / 29) * 0.34;
    const corner = (side: number, y: number): Vec => [mx + (side & 1 ? 1 : -1) * wide(y), y, mz + (side & 2 ? 1 : -1) * wide(y)];
    [0, 1, 3, 2].forEach((side, index, order) => {
      const after = order[(index + 1) % 4];
      pile.bar("steel", corner(side, low), corner(side, high), 0.06, 6);
      pile.bar("steel", corner(side, high), corner(after, high), 0.035, 5);
      pile.bar("steel", corner(side, low), corner(after, high), 0.03, 5);
    });
  }
  pile.box("stripe", [mx - 1.4, -84, mz - 0.1], [mx + 1.4, -83.2, mz + 0.1]);
  const rim = 0.16;
  pile.box("stripe", [hatch.x0 - rim, floorY - 0.1, hatch.z0 - rim], [hatch.x1 + rim, floorY + 0.12, hatch.z0]);
  pile.box("stripe", [hatch.x0 - rim, floorY - 0.1, hatch.z1], [hatch.x1 + rim, floorY + 0.12, hatch.z1 + rim]);
  pile.box("stripe", [hatch.x0 - rim, floorY - 0.1, hatch.z0], [hatch.x0, floorY + 0.12, hatch.z1]);
  pile.box("stripe", [hatch.x1, floorY - 0.1, hatch.z0], [hatch.x1 + rim, floorY + 0.12, hatch.z1]);
  // Shaft
  pile.box("hull", [hatch.x0 - 0.1, roomTop, hatch.z0], [hatch.x0, floorY, hatch.z1]);
  pile.box("hull", [hatch.x1, roomFloor, hatch.z0], [hatch.x1 + 0.1, floorY, hatch.z1]);
  pile.box("hull", [hatch.x0, roomTop, hatch.z0 - 0.1], [hatch.x1, floorY, hatch.z0]);
  pile.box("hull", [hatch.x0, roomTop, hatch.z1], [hatch.x1, floorY, hatch.z1 + 0.1]);

  // The room
  const { x0, x1, z0, z1 } = room;
  pile.box("deck", [x0, roomFloor - 0.2, z0], [x1, roomFloor, z1]);
  pile.box("room", [x0 - 0.2, roomFloor, z0], [x0, roomTop, z1]);
  pile.box("room", [x1, roomFloor, z0], [x1 + 0.1, roomTop, hatch.z0]);
  pile.box("room", [x1, roomFloor, hatch.z1], [x1 + 0.1, roomTop, z1]);
  pile.box("room", [x0, roomFloor, z0 - 0.2], [x1, roomTop, z0]);
  pile.box("room", [x0, roomFloor, z1], [x1, roomTop, z1 + 0.2]);
  pile.box("room", [x0, roomTop, z0], [hatch.x0, roomTop + 0.1, z1]);
  pile.box("room", [hatch.x0, roomTop, z0], [x1, roomTop + 0.1, hatch.z0]);
  pile.box("room", [hatch.x0, roomTop, hatch.z1], [x1, roomTop + 0.1, z1]);
  pile.box("machine", [x0, roomFloor, -186.2], [x0 + 0.9, roomFloor + 2.2, -181.8]);
  pile.box("dark", [x0 + 0.9, roomFloor + 0.95, -184.75], [x0 + 0.93, roomFloor + 1.65, -183.25]);
  pile.box("machine", [-46, roomFloor + 0.75, z0], [-43.4, roomFloor + 0.85, z0 + 0.9]);
  [-45.9, -43.5].forEach((x) => pile.box("steel", [x - 0.04, roomFloor, z0 + 0.1], [x + 0.04, roomFloor + 0.75, z0 + 0.8]));
  pile.box("paper", [-44.95, roomFloor + 0.86, z0 + 0.35], [-44.45, roomFloor + 0.9, z0 + 0.7]);
  pile.box("fitting", [-46.4, roomFloor, z1 - 1], [-44.2, roomFloor + 0.45, z1]);
  pile.box("blanket", [-46.35, roomFloor + 0.45, z1 - 0.98], [-44.25, roomFloor + 0.7, z1]);

  // Heaters: a squat stove with a grille
  heaterIds.forEach((id) => {
    const [x, y, z] = spots[id].position;
    const ground = y - 0.9;
    pile.box("door", [x - 0.45, ground + 0.12, z - 0.35], [x + 0.45, ground + 1.05, z + 0.35]);
    pile.box("steel", [x - 0.5, ground, z - 0.4], [x + 0.5, ground + 0.12, z + 0.4]);
    pile.bar("steel", [x, ground + 1.05, z], [x, ground + 2.5, z], 0.08);
  });

  // The cable across the rim that carries the lift
  pile.bar("steel", [wallX(-1, 0, lift.z) - 3, 9, lift.z], [wallX(1, 0, lift.z) + 3, 9, lift.z], 0.09);
  [-1, 1].forEach((side) => {
    const x = wallX(side as 1 | -1, 0, lift.z) + side * 3;
    pile.bar("steel", [x, -2, lift.z - 2.2], [x, 9.4, lift.z], 0.16);
    pile.bar("steel", [x, -2, lift.z + 2.2], [x, 9.4, lift.z], 0.16);
  });
  return pile.join();
}

function buildCage() {
  const pile = new Pile();
  const h = lift.half;
  pile.box("deck", [-h, -0.25, -h], [h, 0, h]);
  [-h, h].forEach((x) => [-h, h].forEach((z) => pile.bar("rail", [x, 0, z], [x * 0.25, 3.1, z * 0.25], 0.05)));
  [0.55, 1.05].forEach((y) => {
    const at = h * (1 - (y / 3.1) * 0.75);
    [-1, 1].forEach((side) => {
      pile.bar("rail", [-at, y, side * at], [at, y, side * at], 0.03, 6);
      pile.bar("rail", [-at, y, -at], [-at, y, at], 0.03, 6);
    });
  });
  return pile.join();
}

function Metal({ state }: { state: Live }) {
  const materials = useMemo(
    () =>
      ({
        hull: wornMetal({ paint: "#55686b", rust: 0.2, plates: [2.4, 1.6], dry: true }),
        room: wornMetal({ paint: "#9fa39a", rust: 0.16, plates: [2, 1.1], dry: true }),
        deck: wornMetal({ paint: "#4a5459", rust: 0.25, plates: [1.6, 1.6], grip: true, dry: true, metalness: 0.4 }),
        machine: wornMetal({ paint: "#6d7f6a", rust: 0.2, dry: true }),
        door: wornMetal({ paint: "#c2571d", rust: 0.25, dry: true }),
        rail: wornMetal({ paint: "#d89a2f", rust: 0.2, dry: true }),
        steel: wornMetal({ paint: "#656d70", rust: 0.3, dry: true, metalness: 0.4 }),
        stripe: wornMetal({ paint: "#d69a24", rust: 0.2, dry: true }),
        fitting: wornMetal({ paint: "#8f9a88", rust: 0.12, dry: true }),
        dark: new THREE.MeshStandardMaterial({ color: "#15181a", roughness: 0.75 }),
        cloth: new THREE.MeshStandardMaterial({ color: "#c8743a", roughness: 0.95 }),
        blanket: new THREE.MeshStandardMaterial({ color: "#6d3a2c", roughness: 1 }),
        paper: new THREE.MeshStandardMaterial({ color: "#e4dcc6", roughness: 0.85, emissive: "#6a5d44", emissiveIntensity: 0.5 })
      }) as Partial<Record<Part, THREE.Material>>,
    []
  );
  const still = useMemo(buildMetal, []);
  const cage = useMemo(buildCage, []);
  const moving = useRef<THREE.Group>(null);
  const cable = useRef<THREE.Mesh>(null);
  const cageLight = useRef<THREE.PointLight>(null);
  useEffect(
    () => () => {
      Object.values(materials).forEach((material) => material.dispose());
      [...still, ...cage].forEach(({ geometry }) => geometry.dispose());
    },
    [materials, still, cage]
  );
  useFrame(() => {
    const y = liftHeight(state.current);
    moving.current?.position.set(lift.x, y, lift.z);
    if (cageLight.current) cageLight.current.intensity = state.current.wake > 20 ? 7 : 0;
    if (!cable.current) return;
    const [low, high] = [y + 3.1, 9];
    cable.current.position.set(lift.x, (low + high) / 2, lift.z);
    cable.current.scale.y = Math.max(0.1, high - low);
  });
  return (
    <>
      {still.map(({ part, geometry }) => (
        <mesh key={part} geometry={geometry} material={materials[part]} frustumCulled={false} />
      ))}
      <group ref={moving}>
        {cage.map(({ part, geometry }) => (
          <mesh key={part} geometry={geometry} material={materials[part]} />
        ))}
        <pointLight ref={cageLight} position={[0, 2.5, 0]} color="#ffb873" distance={7} intensity={0} />
      </group>
      <mesh ref={cable} material={materials.steel}>
        <cylinderGeometry args={[0.035, 0.035, 1, 6]} />
      </mesh>
    </>
  );
}

const glowing = (colour: string) => new THREE.MeshBasicMaterial({ color: colour, toneMapped: false });

/** The parts that light up: heaters, the relay's panel, the lamp on the mast. */
function Lights({ state }: { state: Live }) {
  const dead = useMemo(() => new THREE.Color("#16181a"), []);
  const warm = useMemo(() => new THREE.Color("#ff8a35"), []);
  const grilles = useMemo(() => heaterIds.map(() => glowing("#16181a")), []);
  const heat = useRef<(THREE.PointLight | null)[]>([]);
  const cells = useMemo(() => Array.from({ length: relayCells }, () => glowing("#16181a")), []);
  const mast = useMemo(() => glowing("#16181a"), []);
  const tube = useMemo(() => glowing("#16181a"), []);
  const rime = useRef<THREE.MeshStandardMaterial>(null);
  const roomLight = useRef<THREE.PointLight>(null);
  const deskLight = useRef<THREE.PointLight>(null);
  const awake = useRef(0);

  useEffect(() => () => [...grilles, ...cells, mast, tube].forEach((material) => material.dispose()), [grilles, cells, mast, tube]);
  useFrame((_, rawDt) => {
    const now = state.current;
    const dt = Math.min(rawDt, 0.1);
    heaterIds.forEach((id, index) => {
      const burning = iceUniforms.heaters.value[index];
      burning.w += ((now.heaters[id] ? 1 : 0) - burning.w) * (1 - Math.exp(-dt * 1.6));
      const flicker = burning.w * (0.94 + 0.06 * Math.sin(now.elapsed * 9 + index));
      grilles[index].color.copy(dead).lerp(warm, flicker);
      const light = heat.current[index];
      if (light) light.intensity = 26 * flicker;
    });
    cells.forEach((material, index) => material.color.copy(dead).lerp(warm, now.power * relayCells > index + 0.98 ? 1 : 0));
    awake.current += ((now.power >= 1 ? 1 : 0) - awake.current) * (1 - Math.exp(-dt * 1.3));
    // The room's tube stutters before it holds.
    const stutter = awake.current < 0.9 ? awake.current * (Math.sin(now.elapsed * 47) > 0 ? 1 : 0.25) : awake.current;
    tube.color.copy(dead).lerp(new THREE.Color("#ffe9c4"), stutter);
    mast.color.copy(dead).lerp(warm, awake.current);
    if (roomLight.current) roomLight.current.intensity = 42 * stutter;
    if (deskLight.current) deskLight.current.intensity = 9 * stutter;
    if (rime.current) {
      rime.current.opacity = 0.93 * (1 - now.thaw);
      rime.current.visible = now.thaw < 1;
    }
  });
  return (
    <>
      {heaterIds.map((id, index) => {
        const [x, y, z] = spots[id].position;
        // The grille faces whoever comes along the path.
        const out = id === "heater1" ? [0, 0, 0.36, 0] : id === "heater2" ? [0, 0, -0.36, Math.PI] : [0.46, 0, 0, Math.PI / 2];
        return (
          <group key={id} position={[x, y - 0.3, z]}>
            <mesh material={grilles[index]} position={[out[0], out[1], out[2]]} rotation-y={out[3]}>
              <planeGeometry args={[0.6, 0.46]} />
            </mesh>
            <pointLight ref={(light) => void (heat.current[index] = light)} color="#ff8a3c" distance={16} position={[out[0] * 2.2, 0.5, out[2] * 2.2]} />
          </group>
        );
      })}
      {cells.map((material, index) => (
        <mesh key={index} material={material} position={[room.x0 + 0.95, roomFloor + 1.3, -184.45 + index * 0.45]} rotation-y={Math.PI / 2}>
          <planeGeometry args={[0.3, 0.46]} />
        </mesh>
      ))}
      <mesh position={[room.x0 + 1, roomFloor + 1.25, -184]}>
        <boxGeometry args={[0.16, 1.5, 2.6]} />
        <meshStandardMaterial ref={rime} color="#cfe4ee" roughness={0.35} transparent emissive="#27414f" emissiveIntensity={0.35} />
      </mesh>
      <mesh material={tube} position={[-44.7, roomTop - 0.12, -186.5]}>
        <boxGeometry args={[2.4, 0.08, 0.16]} />
      </mesh>
      <pointLight ref={roomLight} position={[-44.7, roomTop - 0.5, -185.5]} color="#ffe2b8" distance={18} />
      <pointLight ref={deskLight} position={[-44.7, roomFloor + 1.9, room.z0 + 0.9]} color="#ffc680" distance={6} />
      <mesh material={mast} position={[-35, floorY + 29.3, -186]}>
        <sphereGeometry args={[0.45, 16, 12]} />
      </mesh>
    </>
  );
}

/** The battery in the player's hand. Its cells are the only meter in the game. */
function Battery({ state }: { state: Live }) {
  const group = useRef<THREE.Group>(null);
  const cells = useMemo(() => Array.from({ length: startingCells }, () => glowing("#ff9a3c")), []);
  const raised = useRef(0);
  const [full, empty] = useMemo(() => [new THREE.Color("#ffa347"), new THREE.Color("#1b1d1f")], []);
  useEffect(() => () => cells.forEach((material) => material.dispose()), [cells]);
  useFrame(({ camera }, rawDt) => {
    const now = state.current;
    const held = now.phase === "descend" || now.phase === "slide" || now.phase === "floor" || now.phase === "thaw" || now.phase === "power" || (now.power >= 1 && now.cells > 0 && now.phase !== "above" && now.phase !== "complete");
    raised.current += ((held ? 1 : 0) - raised.current) * (1 - Math.exp(-Math.min(rawDt, 0.1) * 4));
    cells.forEach((material, index) => material.color.lerp(index < now.cells ? full : empty, 0.12));
    if (!group.current) return;
    group.current.visible = raised.current > 0.02 && now.phase !== "above" && now.phase !== "complete";
    const pace = Math.hypot(now.character.vx, now.character.vz);
    const sway = Math.sin(now.elapsed * 6.4) * 0.006 * Math.min(1, pace / 3);
    group.current.position.set(0.62, -0.27 - (1 - raised.current) * 0.4 + sway, -1.05).applyQuaternion(camera.quaternion).add(camera.position);
    group.current.quaternion.copy(camera.quaternion);
    group.current.rotateY(-0.32);
    group.current.rotateX(-0.42);
  });
  return (
    <group ref={group} renderOrder={6}>
      <mesh>
        <boxGeometry args={[0.36, 0.17, 0.12]} />
        <meshStandardMaterial color="#5c6468" roughness={0.6} emissive="#30383c" />
      </mesh>
      <mesh position={[0, 0.12, 0]}>
        <boxGeometry args={[0.24, 0.025, 0.035]} />
        <meshStandardMaterial color="#c2571d" roughness={0.6} emissive="#3a1606" />
      </mesh>
      {cells.map((material, index) => (
        <mesh key={index} material={material} position={[-0.135 + index * 0.054, 0, 0.062]}>
          <boxGeometry args={[0.036, 0.11, 0.008]} />
        </mesh>
      ))}
    </group>
  );
}

const flakes = 700;
const reachOf = 26;

/** Fine snow in the wind, always around the camera. */
function Snow({ state }: { state: Live }) {
  const points = useRef<THREE.Points>(null);
  const geometry = useMemo(() => {
    const made = new THREE.BufferGeometry();
    made.setAttribute("position", new THREE.BufferAttribute(new Float32Array(flakes * 3), 3));
    return made;
  }, []);
  const seeds = useMemo(() => Array.from({ length: flakes * 3 }, () => Math.random() * reachOf), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(({ camera }) => {
    const now = state.current;
    if (!points.current) return;
    points.current.visible = camera.position.y > floorY;
    const { array } = geometry.attributes.position;
    const drift = [now.elapsed * 0.7, -now.elapsed * 0.9, now.elapsed * (camera.position.y > -70 ? 3.4 : 0.4)];
    const eye = [camera.position.x, camera.position.y, camera.position.z];
    for (let index = 0; index < flakes * 3; index += 1) {
      const axis = index % 3;
      const from = seeds[index] + drift[axis] - eye[axis];
      array[index] = eye[axis] + ((from % reachOf) + reachOf) % reachOf - reachOf / 2;
    }
    geometry.attributes.position.needsUpdate = true;
  });
  return (
    <points ref={points} geometry={geometry} frustumCulled={false} renderOrder={5}>
      <pointsMaterial color="#dcebf5" size={0.045} transparent opacity={0.5} depthWrite={false} />
    </points>
  );
}

/** The lamp on the ship's side, over the battery. */
function ShipLamp({ state }: { state: Live }) {
  const group = useRef<THREE.Group>(null);
  const material = useMemo(() => glowing("#ff9a3c"), []);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(() => {
    if (group.current) group.current.visible = state.current.phase !== "arrive";
  });
  return (
    <group ref={group} position={[shipAt.x - 2.25, 1.95, shipAt.z]}>
      <mesh material={material}>
        <boxGeometry args={[0.1, 0.14, 0.5]} />
      </mesh>
      <pointLight color="#ff9a3c" intensity={9} distance={9} position={[-0.6, 0, 0]} />
    </group>
  );
}

export function Canyon({ state }: { state: Live }) {
  return (
    <>
      <Ice />
      <Metal state={state} />
      <Lights state={state} />
      <Lamps />
      <Sky />
      <Snow state={state} />
      <ShipLamp state={state} />
      <Battery state={state} />
    </>
  );
}

export const canyonMiddle = (z: number) => -33 + bend(z);
