import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import gargantuaUrl from "../assets/gargantua.jpg";
import { Pile, type Part, type Vec } from "../mission/pile";
import { wornMetal } from "../mission/wornMetal";
import { inRoom, keeperPlace, lidSeconds, liftHeight, relayAwake, relayCells, startingCells, type CanyonState } from "./canyon";
import { iceUniforms, makeIceMaterial, makeLampMaterial, makeSkyMaterial } from "./ice";
import { bridge, chuteAt, flights, floorY, hatch, heaterIds, huts, ladders, lift, passage, pods, room, roomFloor, roomTop, shipAt, sleepRoom, solids, spots } from "./path";
import { bend, cloudReach, clouds, lampPlaces, plainY, wallHeights, wallX } from "./shape";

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

/** Close together near the rim, and close enough far away for a ridge to stay sharp. */
const plainSteps = [1.5, 6, 14, 26, 45, ...Array.from({ length: 34 }, (_, index) => 62 * 1.125 ** index)];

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

function buildClouds() {
  const pieces = clouds.map(({ at, size }, index) => {
    const geometry = new THREE.IcosahedronGeometry(1, 26);
    const { position } = geometry.attributes;
    for (let i = 0; i < position.count; i += 1) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      const { reach, drop } = cloudReach(x, y, z, index * 5.3);
      position.setXYZ(i, at[0] + x * reach * size[0], at[1] + (y * reach * (y < 0 ? 0.4 : 1) - drop) * size[1], at[2] + z * reach * size[2]);
    }
    geometry.deleteAttribute("uv");
    geometry.deleteAttribute("normal");
    return geometry;
  });
  return mergeGeometries(pieces)!;
}

function Ice() {
  const material = useMemo(makeIceMaterial, []);
  const pieces = useMemo(() => [...buildCanyon(), ...buildLedges(), buildClouds()], []);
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
  pile.box("room", [x0, roomFloor, z1], [passage.x0, roomTop, z1 + 0.2]);
  pile.box("room", [passage.x1, roomFloor, z1], [x1, roomTop, z1 + 0.2]);
  pile.box("door", [passage.x0 - 0.12, roomFloor, z1 - 0.06], [passage.x0, roomFloor + 2.4, z1 + 0.26]);
  pile.box("door", [passage.x1, roomFloor, z1 - 0.06], [passage.x1 + 0.12, roomFloor + 2.4, z1 + 0.26]);
  pile.box("room", [passage.x0, roomFloor + 2.4, z1], [passage.x1, roomTop, sleepRoom.z0]);
  pile.box("room", [x0, roomTop, z0], [hatch.x0, roomTop + 0.1, z1]);
  pile.box("room", [hatch.x0, roomTop, z0], [x1, roomTop + 0.1, hatch.z0]);
  pile.box("room", [hatch.x0, roomTop, hatch.z1], [x1, roomTop + 0.1, z1]);
  pile.box("machine", [x0, roomFloor, -186.2], [x0 + 0.9, roomFloor + 2.2, -181.8]);
  pile.box("dark", [x0 + 0.9, roomFloor + 0.95, -184.75], [x0 + 0.93, roomFloor + 1.65, -183.25]);
  pile.box("machine", [-46, roomFloor + 0.75, z0], [-43.4, roomFloor + 0.85, z0 + 0.9]);
  [-45.9, -43.5].forEach((x) => pile.box("steel", [x - 0.04, roomFloor, z0 + 0.1], [x + 0.04, roomFloor + 0.75, z0 + 0.8]));
  pile.box("paper", [-44.95, roomFloor + 0.86, z0 + 0.35], [-44.45, roomFloor + 0.9, z0 + 0.7]);
  buildSleepRoom(pile);
  buildBase(pile);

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

/** The passage and the room where the keeper sleeps, with the things of somebody who lived here alone. */
function buildSleepRoom(pile: Pile) {
  const { x0, x1, z0, z1 } = sleepRoom;
  const start = room.z1;
  pile.box("deck", [passage.x0, roomFloor - 0.2, start], [passage.x1, roomFloor, z0]);
  pile.box("room", [passage.x0 - 0.1, roomFloor, start], [passage.x0, roomTop, z0]);
  pile.box("room", [passage.x1, roomFloor, start], [passage.x1 + 0.1, roomTop, z0]);
  pile.box("deck", [x0, roomFloor - 0.2, z0], [x1, roomFloor, z1]);
  pile.box("room", [x0 - 0.2, roomFloor, z0], [x0, roomTop, z1]);
  pile.box("room", [x1, roomFloor, z0], [x1 + 0.2, roomTop, z1]);
  pile.box("room", [x0, roomFloor, z1], [x1, roomTop, z1 + 0.2]);
  pile.box("room", [x0, roomTop, z0], [x1, roomTop + 0.1, z1]);
  pile.box("room", [x0, roomFloor, z0 - 0.2], [passage.x0, roomTop, z0]);
  pile.box("room", [passage.x1, roomFloor, z0 - 0.2], [x1, roomTop, z0]);
  [-48, -45.7, -43.3, -41].forEach((x) => pile.bar("steel", [x, roomTop - 0.12, z0], [x, roomTop - 0.12, z1], 0.05));

  // Bunk, table, and a chair pushed back
  pile.box("fitting", [x0, roomFloor, -173.6], [x0 + 1, roomFloor + 0.45, -171.4]);
  pile.box("blanket", [x0, roomFloor + 0.45, -173.55], [x0 + 0.98, roomFloor + 0.68, -171.9]);
  pile.box("paper", [x0 + 0.1, roomFloor + 0.45, -171.85], [x0 + 0.9, roomFloor + 0.62, -171.45]);
  pile.box("machine", [-41, roomFloor + 0.72, -172.4], [x1, roomFloor + 0.8, -170.6]);
  [-172.3, -170.7].forEach((z) => pile.bar("steel", [-40.9, roomFloor, z], [-40.9, roomFloor + 0.72, z], 0.03));
  pile.bar("cloth", [-40.5, roomFloor + 0.8, -171.9], [-40.5, roomFloor + 0.93, -171.9], 0.05, 12);
  pile.box("paper", [-40.7, roomFloor + 0.8, -171.3], [-40.4, roomFloor + 0.84, -170.9]);
  // Small drawings pinned up over the bunk
  for (let index = 0; index < 11; index += 1) {
    const [row, column] = [Math.floor(index / 4), index % 4];
    const [z, y] = [-173.3 + column * 0.52 + (row % 2) * 0.12, roomFloor + 1.25 + row * 0.42];
    pile.box("paper", [x0, y, z], [x0 + 0.015, y + 0.3, z + 0.36]);
  }

  // Pods: a leaning shell each, open at the front
  pods.xs.forEach((x) => {
    pile.box("fitting", [x - 0.72, roomFloor, -167], [x + 0.72, roomFloor + 0.18, -166]);
    pile.box("fitting", [x - 0.72, roomFloor + 2.32, -167], [x + 0.72, roomFloor + 2.55, -166]);
    pile.box("hull", [x - 0.72, roomFloor, -166.98], [x - 0.58, roomFloor + 2.4, -166]);
    pile.box("hull", [x + 0.58, roomFloor, -166.98], [x + 0.72, roomFloor + 2.4, -166]);
    pile.box("dark", [x - 0.58, roomFloor + 0.18, -166.2], [x + 0.58, roomFloor + 2.32, -166.1]);
    pile.box("fitting", [x - 0.42, roomFloor + 0.3, -166.24], [x + 0.42, roomFloor + 2.1, -166.18]);
    pile.path("steel", [[x + 0.4, roomFloor + 2.5, -166.5], [x + 0.4, roomTop - 0.1, -166.5]], 0.06);
    pile.path("steel", [[x - 0.4, roomFloor + 2.5, -166.5], [x - 0.4, roomTop - 0.1, -166.5]], 0.06);
  });
}

/** What shows of the base above the ice: huts sunk to their windows, tanks, a dish, and drifts against it all. */
function buildBase(pile: Pile) {
  huts.forEach(({ x, z0, z1, radius }) => {
    const y = floorY - 0.5;
    const long = z1 - z0;
    const shell = new THREE.CapsuleGeometry(radius, long - radius * 1.2, 8, 28).rotateX(Math.PI / 2).translate(x, y, (z0 + z1) / 2);
    pile.add("hull", shell);
    for (let z = z0 + 1.6; z < z1 - 1.2; z += 2.1) pile.add("steel", new THREE.TorusGeometry(radius + 0.02, 0.07, 6, 30, Math.PI).translate(x, y, z));
    pile.box("steel", [x - 0.25, y + radius - 0.05, z0 + 1], [x + 0.25, y + radius + 0.12, z1 - 1]);
    pile.bar("steel", [x, y + radius, z0 + 2.4], [x, y + radius + 0.9, z0 + 2.4], 0.16);
    pile.add("steel", new THREE.ConeGeometry(0.3, 0.22, 12).translate(x, y + radius + 1, z0 + 2.4));
  });
  // A covered way between the two near huts
  pile.add("room", new THREE.CylinderGeometry(1.5, 1.5, 6, 20).rotateX(Math.PI / 2).translate(-45.9, floorY - 0.5, -177.3));
  // Fuel tanks on a rack, by the east wall
  [-154.6, -152.6, -150.6].forEach((z, index) => {
    pile.add(index === 1 ? "door" : "hull", new THREE.CapsuleGeometry(0.8, 1.9, 6, 18).rotateZ(Math.PI / 2).translate(-32.4, floorY + 1.1, z));
    [-33.4, -31.4].forEach((x) => pile.box("steel", [x - 0.08, floorY - 0.2, z - 0.75], [x + 0.08, floorY + 0.55, z + 0.75]));
  });
  // The dish on the east hut
  const dish = new THREE.SphereGeometry(1.7, 24, 10, 0, Math.PI * 2, 0, 0.95).rotateX(Math.PI).translate(0, 1.7, 0).rotateZ(-0.35).rotateX(-0.5).translate(-32.6, floorY + 4, -162.5);
  pile.add("fitting", dish);
  pile.bar("steel", [-32.6, floorY + 2.4, -162.5], [-32.6, floorY + 4.1, -162.5], 0.12);
  // Crates that were never unpacked
  [[-43.4, -157.4, 1.1], [-44.7, -156.8, 0.9], [-43.6, -157.2, 0.6]].forEach(([x, z, size], index) => {
    const low = floorY + (index === 2 ? 1.1 : 0);
    pile.box(index === 1 ? "door" : "fitting", [x - size / 2, low, z - size / 2], [x + size / 2, low + size, z + size / 2]);
  });
  // Poles with a line along the way in, so nobody is lost in the snow
  const poles = [-146, -153, -160, -167, -174, -181].map((z): Vec => [-37.6, floorY, z]);
  poles.forEach(([x, y, z]) => pile.bar("door", [x, y - 0.3, z], [x, y + 1.3, z], 0.035, 6));
  pile.path("cloth", poles.map(([x, y, z]): Vec => [x, y + 1.2, z]), 0.018, 5);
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
        hull: wornMetal({ paint: "#c4c8ca", rust: 0.06, plates: [2.4, 1.6], dry: true }),
        room: wornMetal({ paint: "#b4b8b9", rust: 0.08, plates: [2, 1.1], dry: true }),
        deck: wornMetal({ paint: "#4a5459", rust: 0.25, plates: [1.6, 1.6], grip: true, dry: true, metalness: 0.4 }),
        machine: wornMetal({ paint: "#7e8688", rust: 0.12, dry: true }),
        door: wornMetal({ paint: "#c2571d", rust: 0.25, dry: true }),
        rail: wornMetal({ paint: "#d89a2f", rust: 0.2, dry: true }),
        steel: wornMetal({ paint: "#656d70", rust: 0.3, dry: true, metalness: 0.4 }),
        stripe: wornMetal({ paint: "#d69a24", rust: 0.2, dry: true }),
        fitting: wornMetal({ paint: "#dadddd", rust: 0.05, dry: true }),
        dark: new THREE.MeshStandardMaterial({ color: "#15181a", roughness: 0.75 }),
        cloth: new THREE.MeshStandardMaterial({ color: "#c8743a", roughness: 0.95 }),
        blanket: new THREE.MeshStandardMaterial({ color: "#8a4a30", roughness: 1 }),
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
        <meshStandardMaterial ref={rime} color="#e2e7ea" roughness={0.35} transparent emissive="#3c4246" emissiveIntensity={0.35} />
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

/** The door to the sleep room, the pods, the windows of the base, and the keeper. */
function Sleeper({ state }: { state: Live }) {
  const door = useRef<THREE.Mesh>(null);
  const lid = useRef<THREE.Group>(null);
  const frost = useRef<THREE.MeshStandardMaterial>(null);
  const podLight = useRef<THREE.PointLight>(null);
  const roomLight = useRef<THREE.PointLight>(null);
  const yard = useRef<(THREE.PointLight | null)[]>([]);
  const mist = useRef<THREE.Points>(null);
  const [strip, tube, windows] = useMemo(() => [glowing("#ffd9a0"), glowing("#16181a"), glowing("#16181a")], []);
  const [dead, warm, white] = useMemo(() => [new THREE.Color("#16181a"), new THREE.Color("#ffc47a"), new THREE.Color("#f3efe6")], []);
  const shown = useRef({ door: 0, awake: 0 });
  const middle = pods.xs[pods.sleeper];
  const panes = useMemo(
    () =>
      huts.flatMap(({ x, z0, z1, radius }) =>
        [1, -1].flatMap((side) =>
          Array.from({ length: Math.floor((z1 - z0 - 3) / 2.1) }, (_, index) => ({ key: `${x} ${side} ${index}`, position: [x + side * radius * 0.86, floorY + radius * 0.5 - 0.46, z0 + 2.65 + index * 2.1] as const, turn: side * (Math.PI / 2), lean: 0.52 }))
        )
      ),
    []
  );
  const puffs = useMemo(() => {
    const made = new THREE.BufferGeometry();
    made.setAttribute("position", new THREE.Float32BufferAttribute(Array.from({ length: 90 }, () => [(Math.random() - 0.5) * 1.6, Math.random() * 0.5, -Math.random() * 1.6]).flat(), 3));
    return made;
  }, []);
  useEffect(
    () => () => {
      [strip, tube, windows].forEach((material) => material.dispose());
      puffs.dispose();
    },
    [strip, tube, windows, puffs]
  );
  useFrame((_, rawDt) => {
    const now = state.current;
    const dt = Math.min(rawDt, 0.1);
    const seen = shown.current;
    seen.door += ((now.logRead ? 1 : 0) - seen.door) * (1 - Math.exp(-dt * 2.2));
    seen.awake += ((relayAwake(now) ? 1 : 0) - seen.awake) * (1 - Math.exp(-dt * 0.9));
    door.current?.position.setY(roomFloor + 1.2 + seen.door * 2.38);
    if (lid.current) lid.current.rotation.y = -2 * (1 - (1 - Math.min(1, now.risen / lidSeconds)) ** 3);
    if (frost.current) frost.current.opacity = 0.96 - 0.84 * now.glass;
    tube.color.copy(dead).lerp(white, seen.door);
    windows.color.copy(dead).lerp(warm, seen.awake);
    if (roomLight.current) roomLight.current.intensity = 26 * seen.door;
    if (podLight.current) podLight.current.intensity = 1.7 + 1.5 * Math.min(1, now.risen);
    yard.current.forEach((light) => light && (light.intensity = inRoom(now) ? 0 : 60 * seen.awake));
    if (mist.current) {
      const share = now.risen / 5;
      mist.current.visible = share > 0 && share < 1;
      mist.current.position.set(middle, roomFloor + 0.1 + (1 - share) * 0.5, -167 - share * 1.4);
      mist.current.scale.set(1 + share * 1.5, 1 - share * 0.6, 1 + share);
      (mist.current.material as THREE.PointsMaterial).opacity = 0.16 * (1 - share);
    }
  });
  return (
    <>
      <mesh ref={door} position={[(passage.x0 + passage.x1) / 2, roomFloor + 1.2, room.z1 + 0.1]}>
        <boxGeometry args={[passage.x1 - passage.x0, 2.4, 0.1]} />
        <meshStandardMaterial color="#c2571d" roughness={0.7} />
      </mesh>
      {pods.xs.map((x, index) => {
        const asleep = index === pods.sleeper;
        const glass = (
          <>
            <mesh position={[0.58, 0, 0]}>
              <boxGeometry args={[1.16, 2.1, 0.035]} />
              <meshStandardMaterial ref={asleep ? frost : undefined} color="#dfe5e8" roughness={0.3} transparent opacity={asleep ? 0.96 : 0.22} depthWrite={false} />
            </mesh>
            {[0.02, 1.14].map((at) => (
              <mesh key={at} position={[at, 0, 0]}>
                <boxGeometry args={[0.06, 2.14, 0.07]} />
                <meshStandardMaterial color="#7c8386" roughness={0.6} />
              </mesh>
            ))}
          </>
        );
        return (
          <group key={x}>
            <group ref={asleep ? lid : undefined} position={[x - 0.58, roomFloor + 1.25, -167]} rotation-y={asleep ? 0 : -2.1}>
              {glass}
            </group>
            {asleep ? (
              <mesh material={strip} position={[x, roomFloor + 2.44, -167.02]}>
                <boxGeometry args={[0.9, 0.07, 0.03]} />
              </mesh>
            ) : null}
          </group>
        );
      })}
      <pointLight ref={podLight} position={[middle, roomFloor + 2.1, -166.95]} color="#ffdcae" distance={5} />
      <mesh material={tube} position={[-44.5, roomTop - 0.2, -170.4]}>
        <boxGeometry args={[2.6, 0.08, 0.16]} />
      </mesh>
      <pointLight ref={roomLight} position={[-44.5, roomTop - 0.6, -170.6]} color="#f6efe2" distance={14} />
      <points ref={mist} geometry={puffs} frustumCulled={false} visible={false}>
        <pointsMaterial onBeforeCompile={round} color="#ffffff" size={0.5} transparent depthWrite={false} />
      </points>
      {panes.map(({ key, position, turn, lean }) => (
        <mesh key={key} material={windows} position={[...position]} rotation={[-lean, turn, 0, "YXZ"]}>
          <planeGeometry args={[0.95, 0.6]} />
        </mesh>
      ))}
      {[[-41.8, -170], [-38, -182]].map(([x, z], index) => (
        <pointLight key={z} ref={(light) => void (yard.current[index] = light)} position={[x, floorY + 2.6, z]} color="#ffc98a" distance={26} />
      ))}
      <Keeper state={state} />
    </>
  );
}

/** Abara, in simple shapes: a pale suit, an orange collar, and a helmet for outside. */
function Keeper({ state }: { state: Live }) {
  const group = useRef<THREE.Group>(null);
  const limbs = useRef<(THREE.Group | null)[]>([]);
  const helmet = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const eyes = useRef<THREE.Group>(null);
  const turned = useRef(0);
  const [suit, trim, skin, hair, boot] = useMemo(
    () =>
      [["#d5d8d8", 0.85], ["#c2571d", 0.8], ["#7a4a33", 0.7], ["#2a2320", 1], ["#4b5154", 0.8]].map(
        ([color, roughness]) => new THREE.MeshStandardMaterial({ color: color as string, roughness: roughness as number })
      ),
    []
  );
  useEffect(() => () => [suit, trim, skin, hair, boot].forEach((material) => material.dispose()), [suit, trim, skin, hair, boot]);
  useFrame((_, rawDt) => {
    const now = state.current;
    if (!group.current) return;
    const place = keeperPlace(now);
    const rise = Math.min(1, now.walked * 1.2);
    group.current.position.set(place.x, place.y + 0.2 * (1 - rise), place.z);
    const off = place.yaw - Math.PI - turned.current;
    turned.current += Math.atan2(Math.sin(off), Math.cos(off)) * (now.risen > 0 ? 1 - Math.exp(-Math.min(rawDt, 0.1) * 5) : 1);
    group.current.rotation.set(0, turned.current, 0);
    const swing = place.moving ? Math.sin(place.stride * (place.climbing ? 5 : 4.2)) * (place.climbing ? 0.5 : 0.55) : 0;
    limbs.current.forEach((limb, index) => {
      if (!limb) return;
      const way = index % 2 === 0 ? 1 : -1;
      const arm = index >= 2;
      const wanted = arm && place.climbing ? -2.1 + swing * way * 0.5 : swing * way * (arm ? -0.8 : 1);
      limb.rotation.x += (wanted - limb.rotation.x) * 0.3;
    });
    if (helmet.current) helmet.current.visible = place.outside;
    if (eyes.current) eyes.current.scale.y = now.risen > 1.2 && Math.sin(now.elapsed * 1.3) < 0.985 ? 1 : 0.18;
    if (head.current) head.current.rotation.x = 0.22 * (1 - rise);
  });
  const limb = (index: number, x: number, y: number, long: number, wide: number, end: THREE.Material) => (
    <group ref={(node) => void (limbs.current[index] = node)} position={[x, y, 0]}>
      <mesh material={suit} position={[0, -long / 2, 0]}>
        <capsuleGeometry args={[wide, long - wide * 2, 6, 12]} />
      </mesh>
      <mesh material={end} position={[0, -long, index < 2 ? 0.05 : 0]}>
        {index < 2 ? <boxGeometry args={[0.15, 0.14, 0.3]} /> : <sphereGeometry args={[0.07, 10, 8]} />}
      </mesh>
    </group>
  );
  return (
    <group ref={group}>
      {limb(0, -0.12, 0.88, 0.8, 0.105, boot)}
      {limb(1, 0.12, 0.88, 0.8, 0.105, boot)}
      {limb(2, -0.29, 1.4, 0.6, 0.075, boot)}
      {limb(3, 0.29, 1.4, 0.6, 0.075, boot)}
      <mesh material={suit} position={[0, 1.14, 0]} scale={[1, 1, 0.72]}>
        <capsuleGeometry args={[0.23, 0.32, 8, 18]} />
      </mesh>
      <mesh material={boot} position={[0, 0.94, 0]} scale={[1, 1, 0.74]}>
        <cylinderGeometry args={[0.235, 0.235, 0.07, 18]} />
      </mesh>
      <mesh material={trim} position={[0, 1.47, 0]} rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.125, 0.045, 8, 20]} />
      </mesh>
      <group ref={head} position={[0, 1.65, 0]}>
        <mesh material={skin} scale={[0.86, 1.1, 0.95]}>
          <sphereGeometry args={[0.125, 20, 16]} />
        </mesh>
        <mesh material={hair} position={[0, 0.035, -0.025]} scale={[0.95, 1.08, 1]}>
          <sphereGeometry args={[0.13, 20, 12, 0, Math.PI * 2, 0, 1.45]} />
        </mesh>
        <mesh material={skin} position={[0, -0.01, 0.122]}>
          <sphereGeometry args={[0.02, 8, 6]} />
        </mesh>
        <group ref={eyes} position={[0, 0.018, 0.106]}>
          {[-0.042, 0.042].map((x) => (
            <mesh key={x} material={hair} position={[x, 0, 0]} scale={[1.25, 1, 0.6]}>
              <sphereGeometry args={[0.013, 10, 8]} />
            </mesh>
          ))}
        </group>
        {[-0.042, 0.042].map((x) => (
          <mesh key={x} material={hair} position={[x, 0.05, 0.106]} rotation-z={x * -3}>
            <boxGeometry args={[0.042, 0.008, 0.012]} />
          </mesh>
        ))}
        <mesh material={trim} position={[0, -0.058, 0.108]} scale={[1, 0.3, 0.4]}>
          <sphereGeometry args={[0.024, 10, 8]} />
        </mesh>
      </group>
      <group ref={helmet} position={[0, 1.66, 0]} visible={false}>
        <mesh>
          <sphereGeometry args={[0.215, 24, 18]} />
          <meshStandardMaterial color="#e9eef0" roughness={0.1} transparent opacity={0.2} depthWrite={false} />
        </mesh>
        <mesh material={suit} position={[0, 0, -0.03]}>
          <sphereGeometry args={[0.222, 24, 16, Math.PI, Math.PI, 0, Math.PI]} />
        </mesh>
        <mesh material={trim} position={[0, 0.2, 0]}>
          <boxGeometry args={[0.05, 0.05, 0.16]} />
        </mesh>
        <pointLight color="#fff0d8" intensity={1.2} distance={2} position={[0, 0.05, 0.35]} />
      </group>
    </group>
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

/** Points are squares unless their corners are cut off. */
const round = (shader: { fragmentShader: string }) => {
  shader.fragmentShader = shader.fragmentShader.replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n  if (length(gl_PointCoord - 0.5) > 0.5) discard;\n  diffuseColor.a *= smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));");
};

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
      <pointsMaterial color="#eef1f3" onBeforeCompile={round} size={0.06} transparent opacity={0.5} depthWrite={false} />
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
      <Sleeper state={state} />
      <Lamps />
      <Sky />
      <Snow state={state} />
      <ShipLamp state={state} />
      <Battery state={state} />
    </>
  );
}

export const canyonMiddle = (z: number) => -33 + bend(z);
