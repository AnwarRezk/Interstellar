import { useFrame, useThree } from "@react-three/fiber";
import { Dispatch, SetStateAction, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import {
  journeyNodes,
  journeySegments,
  type GamePhase,
  type PlanetVisualKind,
  type ScenicBody
} from "../data/journey";
import { useKeyboard } from "../game/useKeyboard";
import { clampVectorLength, damp } from "../game/math";
import type { HudState } from "./HUD";
import { Planet } from "./Planet";
import { Ship } from "./Ship";
import { Starfield, WormholeTunnel } from "./SpaceEnvironment";

interface InterstellarGameProps {
  onHudUpdate: Dispatch<SetStateAction<HudState>>;
}

interface SpaceBody {
  id: string;
  label: string;
  visualKind: PlanetVisualKind;
  position: [number, number, number];
  radius: number;
  landable: boolean;
  description: string;
}

interface FlightState {
  phase: GamePhase | "landed" | "destroyed";
  speed: number;
  transitionTimer: number;
  hudClock: number;
  yaw: number;
  pitch: number;
}

const up = new THREE.Vector3(0, 1, 0);
const startPosition = new THREE.Vector3(0, 9, 34);
const gargantuaPosition = new THREE.Vector3(1180, -112, -12450);
const gargantuaRadius = 185;
const blackHoleKillRadius = gargantuaRadius * 1.08;
const blackHoleGravityRadius = gargantuaRadius * 3.25;
const solarExclusionDistance = 900;
const wormholeExit = new THREE.Vector3(-150, 12, -10000);
const landingRange = 220;
const wormholeEntryRange = 380;
const landableKinds = new Set<PlanetVisualKind>([
  "earth",
  "moon",
  "mars",
  "millerWater",
  "mannIce",
  "edmundHabitable"
]);

function vectorFromTuple(tuple: [number, number, number]) {
  return new THREE.Vector3(tuple[0], tuple[1], tuple[2]);
}

function scenicDescription(body: ScenicBody) {
  switch (body.visualKind) {
    case "mars":
      return "Mars: dusty red terrain, thin atmosphere, polar ice haze.";
    case "moon":
      return "Moon: small grey companion world, cratered and airless near Earth.";
    case "sun":
      return "Sun: distant solar anchor, bright and unreachable from this flight corridor.";
    case "jupiter":
      return "Jupiter: immense banded gas giant with a red storm system.";
    case "saturn":
      return "Saturn: ring plane ahead, pale gold atmosphere, dense icy ring field.";
    case "asteroidBelt":
      return "Asteroid belt: tumbling rock fragments across the transfer route.";
    case "gargantua":
      return "Gargantua: event horizon, photon ring, and violent accretion disk.";
    default:
      return body.label;
  }
}

function allBodies() {
  const nodeBodies: SpaceBody[] = journeyNodes.map((node) => ({
    id: node.id,
    label: node.label,
    visualKind: node.visualKind,
    position: node.position,
    radius: node.radius,
    landable: landableKinds.has(node.visualKind),
    description: node.scanText
  }));

  const scenicBodies: SpaceBody[] = [];
  journeySegments.forEach((segment) => {
    segment.scenicBodies.forEach((body) => {
      scenicBodies.push({
        id: body.id,
        label: body.label,
        visualKind: body.visualKind,
        position: body.positionOffset,
        radius: body.radius,
        landable: landableKinds.has(body.visualKind),
        description: scenicDescription(body)
      });
    });
  });

  return [...nodeBodies, ...scenicBodies];
}

function nearestBody(position: THREE.Vector3, bodies: SpaceBody[]) {
  let closest = bodies[0];
  let closestDistance = Infinity;
  bodies.forEach((body) => {
    const surfaceDistance = Math.max(0, vectorFromTuple(body.position).distanceTo(position) - body.radius);
    if (surfaceDistance < closestDistance) {
      closest = body;
      closestDistance = surfaceDistance;
    }
  });
  return { body: closest, distance: closestDistance };
}

function nearestLandable(position: THREE.Vector3, bodies: SpaceBody[]) {
  return bodies
    .filter((body) => body.landable)
    .map((body) => ({
      body,
      distance: Math.max(0, vectorFromTuple(body.position).distanceTo(position) - body.radius)
    }))
    .sort((a, b) => a.distance - b.distance)[0];
}

function promptFor(body: SpaceBody, distance: number, phase: FlightState["phase"]) {
  if (phase === "destroyed") return "The ship was torn apart by Gargantua. Press R to restart near Earth.";
  if (phase === "landed") return "R to take off. Look around the surface vignette.";
  if (phase === "transition") return "Wormhole transit. Hold steady.";
  if (body.visualKind === "wormhole" && distance < wormholeEntryRange) return "Press Space to cross the wormhole.";
  if (body.landable && distance < landingRange) return `Press E to land on ${body.label}.`;
  if (body.visualKind === "sun") return "The Sun is a distant visual landmark, not a reachable target.";
  return "Free flight: steer anywhere. Approach a landable world and press E.";
}

function isSolarSideBody(body: SpaceBody) {
  return (
    body.id === "earth" ||
    body.id === "wormhole" ||
    body.visualKind === "sun" ||
    body.visualKind === "moon" ||
    body.visualKind === "mars" ||
    body.visualKind === "asteroidBelt" ||
    body.visualKind === "jupiter" ||
    body.visualKind === "saturn"
  );
}

function isGargantuaSystemBody(body: SpaceBody) {
  return (
    body.id === "docking" ||
    body.id === "miller" ||
    body.id === "mann" ||
    body.id === "edmund" ||
    body.visualKind === "gargantua"
  );
}

export function InterstellarGame({ onHudUpdate }: InterstellarGameProps) {
  const keys = useKeyboard();
  const ship = useRef<THREE.Group>(null);
  const velocity = useRef(new THREE.Vector3(0, 0, -46));
  const mouseSteer = useRef({ x: 0, y: 0 });
  const previousInteract = useRef(false);
  const previousSpace = useRef(false);
  const previousTakeoff = useRef(false);
  const state = useRef<FlightState>({
    phase: "launch",
    speed: 58,
    transitionTimer: 0,
    hudClock: 0,
    yaw: 0,
    pitch: -0.03
  });
  const bodies = useMemo(() => allBodies(), []);
  const [landedBody, setLandedBody] = useState<SpaceBody | null>(null);
  const [destroyedAt, setDestroyedAt] = useState<THREE.Vector3 | null>(null);
  const [hasCrossedWormhole, setHasCrossedWormhole] = useState(false);
  const visibleBodies = useMemo(
    () => bodies.filter((body) => (hasCrossedWormhole ? isGargantuaSystemBody(body) : isSolarSideBody(body))),
    [bodies, hasCrossedWormhole]
  );
  const { camera, scene } = useThree();

  useEffect(() => {
    scene.fog = new THREE.FogExp2("#02040b", 0.00014);
    return () => {
      scene.fog = null;
    };
  }, [scene]);

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      mouseSteer.current.x = (event.clientX / window.innerWidth - 0.5) * 2;
      mouseSteer.current.y = (event.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", onPointerMove);
    return () => window.removeEventListener("pointermove", onPointerMove);
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const shipGroup = ship.current;
    if (!shipGroup) return;

    const flight = state.current;
    const interactPressed = keys.current.scanPressed || (keys.current.scan && !previousInteract.current);
    const spacePressed = keys.current.transitionPressed || (keys.current.transition && !previousSpace.current);
    const takeoffPressed = keys.current.takeoffPressed || (keys.current.takeoff && !previousTakeoff.current);
    keys.current.scanPressed = false;
    keys.current.transitionPressed = false;
    keys.current.takeoffPressed = false;

    if (destroyedAt) {
      flight.phase = "destroyed";
      shipGroup.visible = false;
      flight.speed = 0;
      velocity.current.set(0, 0, 0);
      camera.position.lerp(destroyedAt.clone().add(new THREE.Vector3(18, 12, 26)), 1 - Math.exp(-dt * 4));
      camera.lookAt(gargantuaPosition);

      if (takeoffPressed) {
        shipGroup.position.copy(startPosition);
        shipGroup.visible = true;
        velocity.current.set(0, 0, -46);
        flight.phase = "launch";
        flight.speed = 58;
        flight.yaw = 0;
        flight.pitch = -0.03;
        setHasCrossedWormhole(false);
        setDestroyedAt(null);
      }
    } else if (landedBody) {
      flight.phase = "landed";
      shipGroup.visible = false;
      const landingOrigin = shipGroup.position;
      camera.position.lerp(landingOrigin.clone().add(new THREE.Vector3(0, 7.5, 18)), 1 - Math.exp(-dt * 5.4));
      camera.lookAt(landingOrigin.clone().add(new THREE.Vector3(0, 2.6, -16)));

      if (takeoffPressed) {
        const bodyPosition = vectorFromTuple(landedBody.position);
        const launchDirection = landingOrigin.clone().sub(bodyPosition).normalize();
        shipGroup.position.copy(bodyPosition.addScaledVector(launchDirection, landedBody.radius + 95));
        shipGroup.visible = true;
        flight.phase = "launch";
        flight.speed = 72;
        velocity.current.copy(launchDirection).multiplyScalar(72);
        setLandedBody(null);
      }
    } else if (flight.phase === "transition") {
      shipGroup.visible = true;
      flight.transitionTimer += dt;
      flight.speed = damp(flight.speed, 360, 3, dt);
      shipGroup.position.add(new THREE.Vector3(0, 0, -1).multiplyScalar(flight.speed * dt));
      shipGroup.rotation.z += dt * 1.2;

      if (flight.transitionTimer > 2.35) {
        shipGroup.position.copy(wormholeExit);
        velocity.current.set(16, 2, -92);
        flight.transitionTimer = 0;
        flight.phase = "arrival";
        flight.speed = 92;
        setHasCrossedWormhole(true);
      }
    } else {
      shipGroup.visible = true;
      const yawInput =
        (Number(keys.current.left) - Number(keys.current.right)) * 1.35 - mouseSteer.current.x * 0.65;
      const pitchInput =
        (Number(keys.current.up) - Number(keys.current.down)) * 1.05 - mouseSteer.current.y * 0.45;

      flight.yaw += yawInput * dt;
      flight.pitch = THREE.MathUtils.clamp(flight.pitch + pitchInput * dt, -1.25, 1.25);

      const quaternion = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(flight.pitch, flight.yaw, 0, "YXZ")
      );
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion).normalize();
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(quaternion).normalize();
      const lift = new THREE.Vector3(0, 1, 0).applyQuaternion(quaternion).normalize();

      const targetSpeed = keys.current.back
        ? Math.max(8, flight.speed - 140 * dt)
        : keys.current.forward
          ? keys.current.boost
            ? 390
            : 215
          : Math.max(32, flight.speed * 0.996);

      flight.speed = damp(flight.speed, targetSpeed, keys.current.forward || keys.current.back ? 2.4 : 0.45, dt);
      const desiredVelocity = forward.clone().multiplyScalar(flight.speed);
      desiredVelocity.addScaledVector(right, (Number(keys.current.right) - Number(keys.current.left)) * 7);
      desiredVelocity.addScaledVector(lift, (Number(keys.current.up) - Number(keys.current.down)) * 5);
      velocity.current.lerp(desiredVelocity, 1 - Math.exp(-dt * 1.8));
      clampVectorLength(velocity.current, keys.current.boost ? 420 : 260);
      shipGroup.position.addScaledVector(velocity.current, dt);
      shipGroup.quaternion.slerp(quaternion, 1 - Math.exp(-dt * 8));

      if (hasCrossedWormhole) {
        const toGargantua = gargantuaPosition.clone().sub(shipGroup.position);
        const gargantuaCenterDistance = toGargantua.length();
        if (gargantuaCenterDistance < blackHoleKillRadius) {
          setDestroyedAt(shipGroup.position.clone());
          flight.phase = "destroyed";
          shipGroup.visible = false;
        } else if (gargantuaCenterDistance < blackHoleGravityRadius) {
          const pull = 1 - THREE.MathUtils.smoothstep(
            gargantuaCenterDistance,
            blackHoleKillRadius,
            blackHoleGravityRadius
          );
          velocity.current.addScaledVector(toGargantua.normalize(), pull * 90 * dt);
          flight.speed = Math.max(flight.speed, velocity.current.length());
        }
      }

      const sun = visibleBodies.find((body) => body.visualKind === "sun");
      if (sun) {
        const sunPosition = vectorFromTuple(sun.position);
        const fromSun = shipGroup.position.clone().sub(sunPosition);
        const minimumSolarDistance = sun.radius + solarExclusionDistance;
        if (fromSun.length() < minimumSolarDistance) {
          const away = fromSun.lengthSq() > 0.001 ? fromSun.normalize() : new THREE.Vector3(0, 0, 1);
          shipGroup.position.copy(sunPosition.addScaledVector(away, minimumSolarDistance));
          velocity.current.addScaledVector(away, 80 * dt);
          flight.speed = Math.min(flight.speed, 118);
        }
      }

      const wormhole = visibleBodies.find((body) => body.visualKind === "wormhole");
      if (wormhole) {
        const wormholeDistance = Math.max(
          0,
          vectorFromTuple(wormhole.position).distanceTo(shipGroup.position) - wormhole.radius
        );
        if (spacePressed && wormholeDistance < wormholeEntryRange) {
          flight.phase = "transition";
          flight.transitionTimer = 0;
        }
      }

      const landing = nearestLandable(shipGroup.position, visibleBodies);
      if (interactPressed && landing && landing.distance < landingRange) {
        const bodyPosition = vectorFromTuple(landing.body.position);
        const surfaceDirection = shipGroup.position.clone().sub(bodyPosition).normalize();
        shipGroup.position.copy(bodyPosition.addScaledVector(surfaceDirection, landing.body.radius + 18));
        flight.speed = 0;
        velocity.current.set(0, 0, 0);
        setLandedBody(landing.body);
      }

      if (flight.phase !== "transition") {
        flight.phase = shipGroup.position.z > -120 ? "launch" : "cruise";
      }
      const cameraDirection = velocity.current.lengthSq() > 4 ? velocity.current.clone().normalize() : forward;
      const cameraRight = new THREE.Vector3().crossVectors(cameraDirection, up).normalize();
      const cameraTarget = shipGroup.position
        .clone()
        .addScaledVector(cameraDirection, -28)
        .addScaledVector(up, 10)
        .addScaledVector(cameraRight, 3);
      camera.position.lerp(cameraTarget, 1 - Math.exp(-dt * 3.4));
      camera.lookAt(shipGroup.position.clone().addScaledVector(cameraDirection, 22));
    }

    previousInteract.current = keys.current.scan;
    previousSpace.current = keys.current.transition;
    previousTakeoff.current = keys.current.takeoff;

    flight.hudClock += dt;
    if (flight.hudClock > 0.1) {
      flight.hudClock = 0;
      const currentPosition = shipGroup.position;
      const nearest = landedBody
        ? { body: landedBody, distance: 0 }
        : nearestBody(currentPosition, visibleBodies);
      const gargantuaDistance = hasCrossedWormhole
        ? Math.max(0, gargantuaPosition.distanceTo(currentPosition) - 185)
        : Infinity;
      const sun = !hasCrossedWormhole ? visibleBodies.find((body) => body.visualKind === "sun") : undefined;
      const sunDistance = sun
        ? Math.max(0, vectorFromTuple(sun.position).distanceTo(currentPosition) - sun.radius)
        : Infinity;
      const warning =
        flight.phase === "destroyed"
          ? "Destroyed"
          : flight.phase === "transition"
          ? "Wormhole"
          : sunDistance < solarExclusionDistance + 80
            ? "Solar exclusion"
          : gargantuaDistance < 340
            ? "Gravity shear"
            : landedBody
              ? "Surface"
              : "";

      onHudUpdate({
        title:
          flight.phase === "destroyed"
            ? "Ship Destroyed"
            : landedBody
              ? `${landedBody.label} Surface`
              : nearest.body.label,
        body:
          flight.phase === "destroyed"
            ? "Gargantua's event horizon swallowed the Endurance. The ship broke apart before any escape burn could matter."
            : landedBody
              ? landingDescription(landedBody.visualKind)
              : nearest.body.description,
        phase: flight.phase === "landed" || flight.phase === "destroyed" ? "arrival" : flight.phase,
        speed: flight.speed,
        distance: nearest.distance,
        scanProgress: 0,
        prompt:
          flight.phase === "destroyed"
            ? promptFor(nearest.body, nearest.distance, "destroyed")
            : landedBody
              ? promptFor(landedBody, 0, "landed")
              : promptFor(nearest.body, nearest.distance, flight.phase),
        warning
      });
    }
  });

  return (
    <>
      <color attach="background" args={["#02040b"]} />
      <ambientLight intensity={0.22} />
      <directionalLight position={[60, 90, 80]} intensity={2.8} color="#dff2ff" castShadow />
      <directionalLight position={[-280, 80, -2700]} intensity={1.9} color="#f6d38b" />
      <Starfield />
      <WormholeTunnel active={state.current.phase === "transition"} />

      {!landedBody ? (
        <>
          {visibleBodies.map((body) => (
            <Planet
              key={body.id}
              kind={body.visualKind}
              position={body.position}
              radius={body.radius}
              label={body.label}
            />
          ))}

          <DestinationBeacons bodies={visibleBodies} />
        </>
      ) : null}
      <Ship ref={ship} />
      {destroyedAt ? <DestroyedShipEffect position={destroyedAt} /> : null}
      <StartupPosition ship={ship} />
      {landedBody ? <LandingScenery body={landedBody} anchor={ship.current?.position ?? startPosition} /> : null}
    </>
  );
}

function StartupPosition({ ship }: { ship: React.RefObject<THREE.Group> }) {
  useEffect(() => {
    if (ship.current) {
      ship.current.position.copy(startPosition);
      ship.current.lookAt(new THREE.Vector3(0, 9, -120));
    }
  }, [ship]);
  return null;
}

function DestinationBeacons({ bodies }: { bodies: SpaceBody[] }) {
  return (
    <group>
      {bodies
        .filter(
          (body) =>
            body.visualKind !== "asteroidBelt" &&
            body.visualKind !== "gargantua" &&
            body.visualKind !== "moon" &&
            body.visualKind !== "sun"
        )
        .map((body) => (
          <mesh key={`beacon-${body.id}`} position={body.position} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[body.radius + (body.landable ? 18 : 10), 0.16, 8, 96]} />
            <meshBasicMaterial
              color={body.landable ? "#a8f0ff" : "#d6b9ff"}
              transparent
              opacity={body.landable ? 0.28 : 0.18}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        ))}
    </group>
  );
}

function DestroyedShipEffect({ position }: { position: THREE.Vector3 }) {
  const group = useRef<THREE.Group>(null);
  const debris = useMemo(
    () =>
      Array.from({ length: 22 }, (_, index) => ({
        position: new THREE.Vector3(
          (Math.sin(index * 4.17) * 0.5 + Math.cos(index * 1.7)) * 4.8,
          Math.sin(index * 2.13) * 3.2,
          Math.cos(index * 3.31) * 5.2
        ),
        rotation: new THREE.Euler(index * 0.7, index * 1.1, index * 0.37),
        scale: 0.35 + (index % 5) * 0.18
      })),
    []
  );

  useFrame((_, dt) => {
    if (!group.current) return;
    group.current.rotation.y += dt * 0.35;
    group.current.children.forEach((child, index) => {
      child.rotation.x += dt * (0.8 + index * 0.02);
      child.rotation.z -= dt * (0.4 + index * 0.015);
    });
  });

  return (
    <group ref={group} position={position}>
      <pointLight color="#ff8a45" intensity={90} distance={120} />
      <mesh>
        <sphereGeometry args={[5.5, 24, 24]} />
        <meshBasicMaterial color="#ff7a2e" transparent opacity={0.28} blending={THREE.AdditiveBlending} />
      </mesh>
      {debris.map((piece, index) => (
        <mesh key={index} position={piece.position} rotation={piece.rotation} scale={piece.scale}>
          <boxGeometry args={[2.2, 0.42, 1.1]} />
          <meshStandardMaterial color={index % 3 ? "#9aa5aa" : "#313a40"} metalness={0.75} roughness={0.34} />
        </mesh>
      ))}
    </group>
  );
}

function landingDescription(kind: PlanetVisualKind) {
  switch (kind) {
    case "earth":
      return "Low orbit return view: blue atmosphere, cloud light, and the ocean curvature below.";
    case "mars":
      return "Dust-red ground, thin amber sky, scattered basalt rocks, and a distant cold horizon.";
    case "moon":
      return "Airless grey regolith, sharp craters, and Earth hanging huge over the horizon.";
    case "millerWater":
      return "A shallow reflective ocean stretches to the horizon. Slow tidal walls move under Gargantua's light.";
    case "mannIce":
      return "White-grey ice flats, jagged frozen ridges, and drifting snow haze across a hostile world.";
    case "edmundHabitable":
      return "Rock, moss-green vegetation, thin clouds, and warm light: a world that might hold a future.";
    default:
      return "Surface contact established.";
  }
}

function LandingScenery({ body, anchor }: { body: SpaceBody; anchor: THREE.Vector3 }) {
  const group = useRef<THREE.Group>(null);

  useFrame((_, dt) => {
    if (!group.current) return;
    if (body.visualKind === "millerWater") {
      group.current.children.forEach((child, index) => {
        if (child.type === "Mesh") child.position.y = Math.sin(Date.now() * 0.001 + index) * 0.05;
      });
    }
  });

  const groundColor =
    body.visualKind === "millerWater"
      ? "#0a4f80"
      : body.visualKind === "mannIce"
        ? "#dbe4ea"
        : body.visualKind === "mars"
          ? "#a8552e"
          : body.visualKind === "edmundHabitable"
            ? "#38583b"
            : "#245f8f";
  const fogColor =
    body.visualKind === "mannIce"
      ? "#e9f4ff"
      : body.visualKind === "millerWater"
        ? "#6fdfff"
        : body.visualKind === "mars"
          ? "#d68a57"
          : "#bfe7ff";

  return (
    <group ref={group} position={anchor}>
      <fog attach="fog" args={[fogColor, 18, 95]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.6, -12]} receiveShadow>
        <planeGeometry args={[180, 180, 80, 80]} />
        <meshStandardMaterial
          color={groundColor}
          roughness={body.visualKind === "millerWater" ? 0.08 : 0.86}
          metalness={body.visualKind === "millerWater" ? 0.08 : 0}
          emissive={body.visualKind === "millerWater" ? "#053c63" : "#000000"}
          emissiveIntensity={body.visualKind === "millerWater" ? 0.18 : 0}
        />
      </mesh>

      {body.visualKind === "millerWater" ? <MillerSurface /> : null}
      {body.visualKind === "mannIce" ? <MannSurface /> : null}
      {body.visualKind === "edmundHabitable" ? <EdmundSurface /> : null}
      {body.visualKind === "mars" ? <MarsSurface /> : null}
      {body.visualKind === "earth" ? <EarthSurface /> : null}

      <mesh position={[0, 0.8, 6]} rotation={[0.2, 0, 0]}>
        <boxGeometry args={[3.4, 0.6, 5]} />
        <meshStandardMaterial color="#aeb9bf" metalness={0.62} roughness={0.32} />
      </mesh>
      <pointLight position={[0, 4, 8]} intensity={20} color="#aee8ff" />
    </group>
  );
}

function MillerSurface() {
  return (
    <>
      {[-26, -12, 3, 18, 34].map((x, index) => (
        <mesh key={x} position={[x, 1.2 + index * 0.35, -40 - index * 8]} rotation={[0, 0, 0]}>
          <boxGeometry args={[8, 2 + index, 0.55]} />
          <meshBasicMaterial color="#bff7ff" transparent opacity={0.26} blending={THREE.AdditiveBlending} />
        </mesh>
      ))}
      <mesh position={[0, 0.03, -28]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[12, 52, 140]} />
        <meshBasicMaterial color="#d8ffff" transparent opacity={0.18} blending={THREE.AdditiveBlending} />
      </mesh>
    </>
  );
}

function MannSurface() {
  return (
    <>
      {Array.from({ length: 18 }, (_, index) => (
        <mesh key={index} position={[(index % 6) * 12 - 34, 1.4, -18 - Math.floor(index / 6) * 18]} rotation={[0.3, index, -0.4]}>
          <coneGeometry args={[2.4 + (index % 3), 6 + (index % 5), 5]} />
          <meshStandardMaterial color={index % 2 ? "#f4fbff" : "#9facb6"} roughness={0.88} />
        </mesh>
      ))}
    </>
  );
}

function EdmundSurface() {
  return (
    <>
      {Array.from({ length: 22 }, (_, index) => (
        <mesh key={index} position={[(index % 7) * 10 - 34, 0.4, -16 - Math.floor(index / 7) * 15]} rotation={[0, index * 0.7, 0]}>
          <dodecahedronGeometry args={[1.6 + (index % 4) * 0.6, 0]} />
          <meshStandardMaterial color={index % 3 ? "#6d6a54" : "#386040"} roughness={0.82} />
        </mesh>
      ))}
      {[-20, -5, 13, 28].map((x) => (
        <mesh key={x} position={[x, 1.8, -42]}>
          <cylinderGeometry args={[0.25, 0.45, 4, 8]} />
          <meshStandardMaterial color="#365c3a" roughness={0.9} />
        </mesh>
      ))}
    </>
  );
}

function MarsSurface() {
  return (
    <>
      {Array.from({ length: 28 }, (_, index) => (
        <mesh key={index} position={[(index % 8) * 10 - 38, 0.4, -13 - Math.floor(index / 8) * 14]} rotation={[index, index * 0.4, 0]}>
          <dodecahedronGeometry args={[1.2 + (index % 3) * 0.8, 0]} />
          <meshStandardMaterial color={index % 2 ? "#75341f" : "#c26b3d"} roughness={0.96} />
        </mesh>
      ))}
    </>
  );
}

function EarthSurface() {
  return (
    <>
      <mesh position={[0, 9, -58]} rotation={[Math.PI / 2, 0, 0]}>
        <ringGeometry args={[18, 66, 120]} />
        <meshBasicMaterial color="#8fdcff" transparent opacity={0.14} blending={THREE.AdditiveBlending} />
      </mesh>
      {[-34, -12, 15, 37].map((x, index) => (
        <mesh key={x} position={[x, 1.2 + index * 0.2, -30 - index * 5]}>
          <boxGeometry args={[12, 0.55, 5]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.18} blending={THREE.AdditiveBlending} />
        </mesh>
      ))}
    </>
  );
}
