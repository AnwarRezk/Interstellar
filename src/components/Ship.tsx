import { forwardRef, useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

interface ShipProps {
  speed?: number;
  boost?: boolean;
}

interface ShipModel {
  scene: THREE.Group;
  dish: THREE.Object3D | undefined;
  glow: THREE.MeshStandardMaterial | undefined;
  flames: THREE.Object3D[];
}

// The Godwit is modelled and baked by tools/ship/build_godwit.py.
const modelUrl = new URL("../assets/godwit.glb", import.meta.url).href;
const flameLength = 2.6;

function addFlame(mount: THREE.Object3D) {
  const geometry = new THREE.ConeGeometry(0.52, flameLength, 24, 1, true);
  // Point the cone aft (+Z) with its base on the nozzle, so scaling Z stretches the plume.
  geometry.rotateX(Math.PI / 2).translate(0, 0, flameLength / 2 - 0.9);
  const material = new THREE.MeshBasicMaterial({
    color: "#61b8ff",
    transparent: true,
    opacity: 0.4,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  mount.add(new THREE.Mesh(geometry, material));
}

function prepareModel(scene: THREE.Group, environment: THREE.Texture): ShipModel {
  const flames: THREE.Object3D[] = [];
  let glow: THREE.MeshStandardMaterial | undefined;

  scene.traverse((node) => {
    if (node.name.startsWith("flame_")) flames.push(node);
    if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.MeshStandardMaterial)) return;
    // Bare metal needs something to reflect; space alone would leave it black.
    node.material.envMap = environment;
    node.material.envMapIntensity = 0.4;
    if (node.material.name === "engine_glow") glow = node.material;
  });
  flames.forEach(addFlame);

  return { scene, dish: scene.getObjectByName("dish"), glow, flames };
}

function disposeModel({ scene }: ShipModel) {
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    node.geometry.dispose();
    const material = node.material as THREE.MeshStandardMaterial;
    [material.map, material.normalMap, material.roughnessMap, material.aoMap].forEach((texture) => texture?.dispose());
    material.dispose();
  });
}

export const Ship = forwardRef<THREE.Group, ShipProps>(function Ship({ speed = 0, boost = false }, ref) {
  const gl = useThree((three) => three.gl);
  const [model, setModel] = useState<ShipModel | null>(null);
  const smoothSpeed = useRef(speed);
  const engineLight = useRef<THREE.PointLight>(null);

  // Loaded in an effect, not with Suspense, so the flight loop never waits for the model.
  useEffect(() => {
    let cancelled = false;
    let loaded: ShipModel | undefined;
    const pmrem = new THREE.PMREMGenerator(gl);
    const environment = pmrem.fromScene(new RoomEnvironment(), 0.04);
    pmrem.dispose();

    new GLTFLoader().load(
      modelUrl,
      (gltf) => {
        loaded = prepareModel(gltf.scene, environment.texture);
        if (cancelled) disposeModel(loaded);
        else setModel(loaded);
      },
      undefined,
      (error) => console.error("Could not load the ship model", error)
    );

    return () => {
      cancelled = true;
      if (loaded) disposeModel(loaded);
      environment.dispose();
      setModel(null);
    };
  }, [gl]);

  useFrame((_, dt) => {
    smoothSpeed.current = THREE.MathUtils.damp(smoothSpeed.current, speed, 6, dt);
    const thrust = THREE.MathUtils.clamp(smoothSpeed.current / 380, 0.18, 1.2);
    const flicker = 0.92 + Math.sin(performance.now() * 0.018) * 0.08;
    // Engines idle in flight but shut down completely when the ship is parked.
    const running = THREE.MathUtils.smoothstep(smoothSpeed.current, 0.05, 8);
    const power = running * thrust * flicker * (boost ? 1.4 : 1);

    if (engineLight.current) engineLight.current.intensity = 60 * power;
    if (!model) return;
    if (model.dish) model.dish.rotation.y += dt * 0.25;
    if (model.glow) model.glow.emissiveIntensity = running * 2 + power * 7;
    model.flames.forEach((flame) => {
      flame.visible = running > 0;
      flame.scale.set(1, 1, running * 0.35 + power * 1.3);
    });
  });

  return (
    <group ref={ref}>
      {model ? <primitive object={model.scene} /> : null}
      <pointLight ref={engineLight} position={[0, 0, 8.6]} color="#7cc4ff" distance={24} />
    </group>
  );
});
