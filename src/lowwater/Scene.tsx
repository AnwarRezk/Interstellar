import { useFrame, useLoader } from "@react-three/fiber";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { airUniforms } from "../mission/atmosphere";
import { Sky } from "../mission/Sky";
import { groundAt, lane, spots, type SpotId } from "./path";
import { nearness, type ShallowsState } from "./shallows";
import { makeMistGeometry, makeMistMaterial, makeSandGeometry, makeSandMaterial, makeSeaGeometry, makeSeaMaterial, makeWaveGeometry, makeWaveMaterial, shallowsUniforms } from "./water";

// Modelled by tools/miller/build_wreck.py.
const wreckUrl = new URL("../assets/wreck.glb", import.meta.url).href;

type Stage = { state: React.RefObject<ShallowsState> };

/** On the sand, along the slant the wreck lies on. */
const onLane = (x: number, z: number, lower = 0) => onSand(x + lane(z), z, lower);
const onSand = (x: number, z: number, lower = 0) => new THREE.Vector3(x, groundAt(x, z) - lower, z);

function Wreck({ state }: Stage) {
  const { scene } = useLoader(GLTFLoader, wreckUrl);
  const parts = useMemo(() => {
    const copy = (name: string) => {
      const found = scene.getObjectByName(name)!.clone();
      found.traverse((node) => {
        if (node instanceof THREE.Mesh) node.castShadow = true;
      });
      return found;
    };
    const place = (name: string, at: THREE.Vector3, turn: [number, number, number] = [0, 0, 0], size = 1) => {
      const part = copy(name);
      part.position.copy(at);
      part.rotation.set(...turn);
      part.scale.setScalar(size);
      return part;
    };
    const at = (id: SpotId, lower = 0) => onSand(spots[id].position[0], spots[id].position[2], lower);
    // Big things first, so there is always something to walk towards. The other two lie beyond the first.
    const scenery = [
      place("mast", onLane(-10.6, 40.6), [0, 0.5, 0], 2.1),
      place("dish", onLane(12.4, 81), [0, -0.7, 0], 1.7),
      place("mast", onLane(-15.4, 129.6, 0.2), [0, 2.6, 0], 1.25),
      place("dish", onLane(24, 104, 0.4), [0.2, 1.4, 0], 1.1)
    ];
    const pieces: Partial<Record<SpotId, THREE.Object3D>> = {
      mast: place("antenna", at("mast"), [0.12, 0.4, 0.16], 1.15),
      cell: place("cell", at("cell"), [0.1, 0.7, -0.14], 1.3),
      memory: place("memory", at("memory", 0.02), [0.2, 0.5, 0.12], 1.3),
      drum: place("drum", at("drum", 0.06), [0, 0.6, 0], 1.25)
    };
    return { scenery, pieces };
  }, [scene]);
  const beacon = useMemo(() => {
    let found: THREE.MeshStandardMaterial | undefined;
    scene.traverse((node) => {
      if (node instanceof THREE.Mesh && node.material.name === "beacon") found = node.material;
    });
    return found;
  }, [scene]);
  const lamp = useRef<THREE.PointLight>(null);

  useFrame(() => {
    const { found, drum, pull, lifting, phase, elapsed } = state.current;
    const { pieces } = parts;
    pieces.mast!.visible = found < 1;
    pieces.cell!.visible = found < 2;
    pieces.memory!.visible = found < 3;
    pieces.drum!.visible = !drum;
    pieces.memory!.position.y = groundAt(spots.memory.position[0], spots.memory.position[2]) - 0.02 + pull * 0.35;
    pieces.drum!.position.y = groundAt(spots.drum.position[0], spots.drum.position[2]) - 0.06 + lifting * 0.4;
    // Two quick blinks, then dark.
    const beat = elapsed % 1.7;
    const lit = beat < 0.14 || (beat > 0.3 && beat < 0.44) ? 1 : 0.06;
    if (beacon) beacon.emissiveIntensity = lit * 9;
    const next = phase === "search" ? spots[(["mast", "cell", "memory"] as const)[found]] : null;
    if (lamp.current) {
      lamp.current.intensity = next ? lit * 26 : 0;
      if (next) lamp.current.position.set(next.position[0], next.position[1] + 0.8, next.position[2]);
    }
  });

  return (
    <>
      {[...parts.scenery, ...Object.values(parts.pieces)].map((part) => (
        <primitive object={part!} key={part!.uuid} />
      ))}
      <pointLight ref={lamp} color="#ff8a3c" distance={16} />
    </>
  );
}

/** The sky, the shallows, the wreck and the wave. */
export function Shallows({ state }: Stage) {
  const sea = useRef<THREE.Mesh>(null);
  const waves = useRef<THREE.Mesh[]>([]);
  const mist = useRef<THREE.Points>(null);
  const made = useMemo(
    () => ({
      sea: { geometry: makeSeaGeometry(), material: makeSeaMaterial() },
      sand: { geometry: makeSandGeometry(), material: makeSandMaterial() },
      wave: makeWaveGeometry(),
      // The one that is coming, and the ones that follow it.
      waves: [makeWaveMaterial(), makeWaveMaterial({ value: 0 }, 5200), makeWaveMaterial({ value: 0 }, 9700)],
      mist: { geometry: makeMistGeometry(), material: makeMistMaterial() }
    }),
    []
  );

  useFrame(({ camera, gl }) => {
    const now = state.current;
    const u = shallowsUniforms;
    if (camera instanceof THREE.PerspectiveCamera) airUniforms.pixels.value = gl.domElement.height * 0.5 * camera.projectionMatrix.elements[5];
    u.sea.value = now.sea;
    u.near.value = nearness(now);
    u.risen.value = now.risen;
    u.crestX.value = now.wave === Infinity ? -9000 : -now.wave;
    if (now.phase === "run" || now.phase === "reveal") u.current.value += 1 / 60;
    if (sea.current) sea.current.position.set(Math.round(camera.position.x), now.sea, Math.round(camera.position.z));
    const last = now.phase === "over" || now.phase === "complete";
    made.waves.forEach((material, index) => {
      const mesh = waves.current[index];
      if (mesh) mesh.visible = index === 0 ? now.risen > 0 : last || (now.phase === "climb" && now.ship.y > 200);
      const { uniforms } = material;
      uniforms.middle.value = camera.position.z;
      if (index > 0) uniforms.crestX.value = -now.wave - 3600 * index;
    });
    made.mist.material.uniforms.middle.value = Math.round(camera.position.z / 400) * 400;
    if (mist.current) mist.current.visible = now.risen > 0.4;
  });

  return (
    <>
      <Suspense fallback={null}>
        <Sky />
        <Wreck state={state} />
      </Suspense>
      <mesh geometry={made.sand.geometry} material={made.sand.material} frustumCulled={false} />
      <mesh ref={sea} geometry={made.sea.geometry} material={made.sea.material} frustumCulled={false} renderOrder={8} />
      {made.waves.map((material, index) => (
        <mesh key={index} ref={(mesh) => void (mesh && (waves.current[index] = mesh))} geometry={made.wave} material={material} frustumCulled={false} renderOrder={7} />
      ))}
      <points ref={mist} geometry={made.mist.geometry} material={made.mist.material} frustumCulled={false} renderOrder={10} />
    </>
  );
}
