import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import type { CollectionState } from "./collection";
import { sunnySide } from "./sky";
import { facing, swingingAway } from "./tumble";

/** Half the container's length, and where the ring sits: out on the side the camera is, so the line never hides behind the drum. */
const halfLength = 4;
const ringPlace = new THREE.Vector3(2.5, 0, halfLength);
const cradle = new THREE.Vector3(0, -3.75, 0.4);
const winch = new THREE.Vector3(1.6, -1.7, -4.4);
const lineSegments = 24;

const orange = new THREE.Color("#ff8a35");
const white = new THREE.Color("#f4fff4");

function numberNine() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#efe6d2";
  context.font = "800 118px 'Archivo Variable', sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText("9", 64, 70);
  return new THREE.CanvasTexture(canvas);
}

function Container({ state, ship, glow }: { state: React.RefObject<CollectionState>; ship: React.RefObject<THREE.Group | null>; glow: THREE.Texture }) {
  const drum = useRef<THREE.Group>(null);
  const arm = useRef<THREE.Group>(null);
  const lamp = useRef<THREE.Sprite>(null);
  const beacon = useRef<THREE.Sprite>(null);
  const number = useMemo(numberNine, []);
  const line = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array((lineSegments + 1) * 3), 3));
    const made = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: "#ffffff", toneMapped: false }));
    made.frustumCulled = false;
    return made;
  }, []);
  const work = useMemo(
    () => ({
      stowed: new THREE.Vector3(),
      away: new THREE.Quaternion(),
      turned: new THREE.Quaternion(),
      from: new THREE.Vector3(),
      to: new THREE.Vector3(),
      at: new THREE.Vector3(),
      tight: 0,
      side: new THREE.Vector3(1, 0, 0),
      up: new THREE.Vector3(0, 1, 0)
    }),
    []
  );

  useFrame((_, rawDt) => {
    const now = state.current;
    const { phase, tumble, winched, container } = now;
    const inOrbit = !["bag", "walk", "liftoff", "channel", "climb", "quiet"].includes(phase);
    if (!drum.current || !arm.current || !ship.current || !lamp.current || !beacon.current) return;
    drum.current.visible = inOrbit && phase !== "failed";
    line.visible = false;
    beacon.current.visible = phase === "find" && Math.sin(now.elapsed * 5) > -0.2;
    if (!drum.current.visible) return;

    // The ring end points at the ship when the angle is 0, then goes over the top and away.
    const towards = phase === "find" ? Math.atan2(now.ship.x - container.x, now.ship.z - container.z) : now.holdAt.yaw;
    const side = sunnySide(towards);
    arm.current.position.x = (side - 1) * ringPlace.x;
    work.away.setFromAxisAngle(work.up, towards);
    work.turned.setFromAxisAngle(work.side, -tumble.angle);
    drum.current.quaternion.copy(work.away).multiply(work.turned);
    drum.current.position.set(container.x, container.y, container.z);
    if (winched > 0) {
      ship.current.updateMatrixWorld();
      work.stowed.copy(cradle).applyMatrix4(ship.current.matrixWorld);
      // Down first, so it passes under the nose, and then in.
      const down = Math.min(1, winched * 1.6);
      drum.current.position.lerp(work.stowed, winched);
      drum.current.position.y = container.y + (work.stowed.y - container.y) * down - Math.sin(winched * Math.PI) * 1.2;
      if (winched >= 1) drum.current.position.copy(work.stowed);
      drum.current.quaternion.slerp(ship.current.quaternion, winched);
    }
    beacon.current.position.copy(drum.current.position);
    drum.current.updateMatrixWorld();

    const ready = phase === "throw" ? facing(tumble) && now.reeling <= 0 : phase === "pull" && swingingAway(tumble);
    lamp.current.visible = phase !== "choose" && phase !== "burn" && phase !== "complete";
    lamp.current.material.color.lerp(ready ? white : orange, 0.3);
    const size = lamp.current.scale.x + ((ready ? 5.6 : 2.6) - lamp.current.scale.x) * 0.25;
    lamp.current.scale.setScalar(size);

    const out = phase === "pull" || (phase === "stow" && winched < 0.6) || (phase === "throw" && now.reeling > 0);
    if (!out) return;
    line.visible = true;
    const dt = Math.min(rawDt, 0.1);
    work.tight += ((now.pulling || phase === "stow" ? 1 : 0) - work.tight) * (1 - Math.exp(-dt * 9));
    work.from.copy(winch);
    work.from.x *= side;
    work.from.applyMatrix4(ship.current.matrixWorld);
    work.to.copy(ringPlace);
    work.to.x *= side;
    work.to.applyMatrix4(drum.current.matrixWorld);
    if (phase === "throw") {
      // A miss: the line drifts short and comes back.
      const share = Math.sin((now.reeling / 1.8) * Math.PI) * 0.8;
      work.to.lerpVectors(work.from, work.at.set(container.x, container.y - 3, container.z), share);
      work.tight = 0;
    }
    const points = line.geometry.attributes.position;
    for (let index = 0; index <= lineSegments; index += 1) {
      const share = index / lineSegments;
      const slack = (1 - work.tight) * Math.sin(share * Math.PI);
      work.at.lerpVectors(work.from, work.to, share);
      points.setXYZ(index, work.at.x + Math.sin(share * 9 + now.elapsed * 1.7) * slack * 0.5, work.at.y - slack * 2.2, work.at.z);
    }
    points.needsUpdate = true;
    line.material.color.set(work.tight > 0.5 ? "#ffb35c" : "#aebbc0");
  });

  return (
    <>
      <group ref={drum} visible={false}>
        <mesh rotation-x={Math.PI / 2} castShadow receiveShadow>
          <cylinderGeometry args={[1.7, 1.7, halfLength * 2 - 0.8, 12]} />
          <meshStandardMaterial color="#7d9a8c" roughness={0.75} metalness={0.15} flatShading />
        </mesh>
        {[-1, 1].map((end) => (
          <mesh key={end} position={[0, 0, end * (halfLength - 0.2)]} rotation-x={Math.PI / 2} castShadow>
            <cylinderGeometry args={end > 0 ? [1.45, 1.78, 0.5, 12] : [1.78, 1.45, 0.5, 12]} />
            <meshStandardMaterial color={end > 0 ? "#d8662a" : "#d9cfb8"} roughness={0.7} flatShading />
          </mesh>
        ))}
        {[-2.2, -0.75, 0.75, 2.2].map((z) => (
          <mesh key={z} position={[0, 0, z]} castShadow>
            <torusGeometry args={[1.72, 0.09, 6, 12]} />
            <meshStandardMaterial color="#3f4b47" roughness={0.6} metalness={0.4} />
          </mesh>
        ))}
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * 1.69, 0, 0]} rotation={[0, (side * Math.PI) / 2, 0]}>
            <planeGeometry args={[1.25, 1.25]} />
            <meshStandardMaterial map={number} transparent roughness={0.8} polygonOffset polygonOffsetFactor={-2} />
          </mesh>
        ))}
        <mesh position={[0, 0, halfLength - 0.15]} rotation-z={Math.PI / 2} castShadow>
          <cylinderGeometry args={[0.1, 0.1, 5, 6]} />
          <meshStandardMaterial color="#d8662a" />
        </mesh>
        <group ref={arm}>
          <mesh position={ringPlace} rotation-y={Math.PI / 2}>
            <torusGeometry args={[0.36, 0.09, 8, 18]} />
            <meshStandardMaterial color="#f0e6d0" roughness={0.4} metalness={0.4} />
          </mesh>
          <sprite ref={lamp} position={ringPlace} scale={2.6}>
            <spriteMaterial map={glow} color="#ff8a35" transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
          </sprite>
        </group>
      </group>
      <sprite ref={beacon} scale={0.045} visible={false}>
        <spriteMaterial
          map={glow}
          color="#ffb870"
          sizeAttenuation={false}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </sprite>
      <primitive object={line} />
    </>
  );
}

/** A mast in orbit where containers wait to be collected. All its hooks are empty now. */
function Picket({ state, glow }: { state: React.RefObject<CollectionState>; glow: THREE.Texture }) {
  const mast = useRef<THREE.Group>(null);
  const lamp = useRef<THREE.Sprite>(null);
  useFrame(() => {
    const { picket, phase, elapsed } = state.current;
    if (!mast.current || !lamp.current) return;
    mast.current.visible = ["find", "hold", "throw", "pull", "stow", "choose", "burn", "complete"].includes(phase);
    mast.current.position.set(picket.x, picket.y, picket.z);
    lamp.current.scale.setScalar(phase === "choose" ? 0.075 + 0.02 * Math.sin(elapsed * 2) : 0.03);
  });
  return (
    <group ref={mast} visible={false} rotation={[0.12, 0.5, 0.2]}>
      <group position={[0, -49, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[1.1, 1.1, 92, 8]} />
          <meshStandardMaterial color="#8f9a92" roughness={0.7} metalness={0.2} flatShading />
        </mesh>
        {Array.from({ length: 9 }, (_, index) => (
          <group key={index} position={[0, -36 + index * 8.4, 0]} rotation-y={(index % 2) * Math.PI}>
            <mesh position={[7, 0, 0]} rotation-z={Math.PI / 2}>
              <cylinderGeometry args={[0.35, 0.5, 13, 6]} />
              <meshStandardMaterial color="#d9cfb8" roughness={0.8} />
            </mesh>
            <mesh position={[13.4, -1.5, 0]} rotation-z={Math.PI * 0.9}>
              <torusGeometry args={[1.5, 0.28, 6, 14, Math.PI * 1.35]} />
              <meshStandardMaterial color="#d8662a" roughness={0.6} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 49, 0]}>
          <sphereGeometry args={[3, 16, 12]} />
          <meshBasicMaterial color="#ffcf90" toneMapped={false} />
        </mesh>
        <sprite ref={lamp} position={[0, 49, 0]} scale={0.03}>
          <spriteMaterial
            map={glow}
            color="#ffb060"
            sizeAttenuation={false}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </sprite>
      </group>
    </group>
  );
}

function Sack({ state, glow }: { state: React.RefObject<CollectionState>; glow: THREE.Texture }) {
  const sack = useRef<THREE.Group>(null);
  const lamp = useRef<THREE.Sprite>(null);
  useFrame((_, dt) => {
    const now = state.current;
    if (!sack.current || !lamp.current) return;
    sack.current.visible = (now.phase === "choose" || now.phase === "burn") && !now.sackSaved;
    sack.current.position.set(now.sack.x, now.sack.y, now.sack.z);
    sack.current.rotation.x += dt * 0.5;
    sack.current.rotation.y += dt * 0.34;
    lamp.current.visible = Math.sin(now.elapsed * 6) > 0;
  });
  return (
    <group ref={sack} visible={false}>
      <mesh scale={[1, 0.9, 1.5]} castShadow>
        <sphereGeometry args={[1.3, 12, 9]} />
        <meshStandardMaterial color="#b98d56" roughness={0.95} flatShading />
      </mesh>
      <sprite ref={lamp} scale={0.05}>
        <spriteMaterial
          map={glow}
          color="#ff5a3c"
          sizeAttenuation={false}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </sprite>
    </group>
  );
}

/** From far away, a ship under power is only a light. */
function DepartingLight({ state, glow }: { state: React.RefObject<CollectionState>; glow: THREE.Texture }) {
  const light = useRef<THREE.Sprite>(null);
  useFrame(() => {
    const { phase, phaseTime, ship } = state.current;
    if (!light.current) return;
    light.current.visible = phase === "burn" && phaseTime > 6.5;
    light.current.position.set(ship.x, ship.y, ship.z);
    light.current.scale.setScalar(0.09 * Math.min(1, (phaseTime - 6.5) / 2));
  });
  return (
    <sprite ref={light} visible={false}>
      <spriteMaterial map={glow} color="#9fd0ff" sizeAttenuation={false} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </sprite>
  );
}

export function Orbit(props: { state: React.RefObject<CollectionState>; ship: React.RefObject<THREE.Group | null>; glow: THREE.Texture }) {
  return (
    <>
      <Container {...props} />
      <Picket state={props.state} glow={props.glow} />
      <Sack state={props.state} glow={props.glow} />
      <DepartingLight state={props.state} glow={props.glow} />
    </>
  );
}
