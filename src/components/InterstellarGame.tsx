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
import type { Action } from "../input/bindings";
import type { InputManager } from "../input/InputManager";
import { makeSteering, steer } from "../flight/steering";
import { clampVectorLength, damp } from "../game/math";
import type { HudState } from "./HUD";
import { Planet } from "./Planet";
import { Ship } from "./Ship";
import { Starfield, WormholeTunnel } from "./SpaceEnvironment";

interface InterstellarGameProps {
  input: InputManager;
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
}

interface FlightSnapshot {
  position: THREE.Vector3;
  speed: number;
  boost: boolean;
}

const up = new THREE.Vector3(0, 1, 0);
const launchHeading = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.03, 0, 0, "YXZ"));
const maxTurnRate = 1.5;
const startPosition = new THREE.Vector3(0, 9, 34);
const gargantuaPosition = new THREE.Vector3(1180, -112, -12450);
const gargantuaRadius = 185;
const blackHoleKillRadius = gargantuaRadius * 1.08;
const blackHoleGravityRadius = gargantuaRadius * 3.25;
const solarExclusionDistance = 900;
const wormholeExit = new THREE.Vector3(-150, 12, -10000);
const landingRange = 220;
const wormholeEntryRange = 380;
const distantGlowMultiplier = 3.2;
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

function seededParticleNoise(seed: number) {
  let value = seed % 2147483647;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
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

function revealDistanceFor(body: SpaceBody) {
  switch (body.visualKind) {
    case "earth":
      return 1500;
    case "moon":
      return 1200;
    case "mars":
      return 1500;
    case "asteroidBelt":
      return 1900;
    case "jupiter":
    case "saturn":
      return 2200;
    case "wormhole":
      return 1500;
    case "sun":
      return Infinity;
    case "gargantua":
      return 4300;
    case "docking":
      return 1400;
    case "millerWater":
    case "mannIce":
    case "edmundHabitable":
      return 2100;
    default:
      return 1600;
  }
}

function surfaceDistanceTo(body: SpaceBody, position: THREE.Vector3) {
  return Math.max(0, vectorFromTuple(body.position).distanceTo(position) - body.radius);
}

function isRevealed(body: SpaceBody, position: THREE.Vector3) {
  if (body.id === "earth" || body.visualKind === "sun") return true;
  return surfaceDistanceTo(body, position) < revealDistanceFor(body);
}

function promptFor(body: SpaceBody, distance: number, phase: FlightState["phase"], keyLabel: (action: Action) => string) {
  if (phase === "destroyed") return `The ship was torn apart by Gargantua. Press ${keyLabel("takeoff")} to restart near Earth.`;
  if (phase === "landed") return `${keyLabel("takeoff")} to take off.`;
  if (phase === "transition") return "Wormhole transit. Hold steady.";
  if (body.visualKind === "wormhole" && distance < wormholeEntryRange) return `Press ${keyLabel("jump")} to cross the wormhole.`;
  if (body.landable && distance < landingRange) return `Press ${keyLabel("interact")} to land on ${body.label}.`;
  if (body.visualKind === "sun") return "The Sun is a distant visual landmark, not a reachable target.";
  return "Free flight: steer anywhere, and land where you like.";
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

export function InterstellarGame({ input, onHudUpdate }: InterstellarGameProps) {
  const ship = useRef<THREE.Group>(null);
  const velocity = useRef(new THREE.Vector3(0, 0, -46));
  const heading = useRef(launchHeading.clone());
  const steering = useRef(makeSteering());
  const state = useRef<FlightState>({
    phase: "launch",
    speed: 58,
    transitionTimer: 0,
    hudClock: 0
  });
  const bodies = useMemo(() => allBodies(), []);
  const [landedBody, setLandedBody] = useState<SpaceBody | null>(null);
  const [destroyedAt, setDestroyedAt] = useState<THREE.Vector3 | null>(null);
  const [hasCrossedWormhole, setHasCrossedWormhole] = useState(false);
  const [flightSnapshot, setFlightSnapshot] = useState<FlightSnapshot>({
    position: startPosition.clone(),
    speed: 58,
    boost: false
  });
  const visibleBodies = useMemo(
    () => bodies.filter((body) => (hasCrossedWormhole ? isGargantuaSystemBody(body) : isSolarSideBody(body))),
    [bodies, hasCrossedWormhole]
  );
  const revealedBodies = useMemo(
    () => visibleBodies.filter((body) => isRevealed(body, flightSnapshot.position)),
    [flightSnapshot.position, visibleBodies]
  );
  const hiddenBodies = useMemo(
    () =>
      visibleBodies.filter((body) => {
        if (isRevealed(body, flightSnapshot.position)) return false;
        return surfaceDistanceTo(body, flightSnapshot.position) < revealDistanceFor(body) * distantGlowMultiplier;
      }),
    [flightSnapshot.position, visibleBodies]
  );
  const { camera, scene } = useThree();
  const keyLabel = (action: Action) => input.label(action);

  useEffect(() => {
    scene.fog = new THREE.FogExp2("#02040b", 0.00014);
    return () => {
      scene.fog = null;
    };
  }, [scene]);

  useEffect(
    () => () => {
      camera.up.copy(up);
    },
    [camera]
  );

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const shipGroup = ship.current;
    if (!shipGroup) return;

    const flight = state.current;
    const controls = input.poll("flight");
    const interactPressed = controls.interact;
    const spacePressed = controls.jump;
    const takeoffPressed = controls.takeoff;
    const thrusting = controls.moveY > 0.05;
    const braking = controls.moveY < -0.05;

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
        heading.current.copy(launchHeading);
        steering.current = makeSteering();
        setHasCrossedWormhole(false);
        setDestroyedAt(null);
      }
    } else if (landedBody) {
      flight.phase = "landed";
      shipGroup.visible = false;
      const landingOrigin = shipGroup.position;
      camera.up.copy(up);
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
        heading.current.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), launchDirection, up));
        steering.current = makeSteering();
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
      const turn = steer(steering.current, controls, maxTurnRate, dt);
      const quaternion = heading.current;
      quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(turn.pitch, turn.yaw, turn.roll, "YXZ")));
      if (input.settings.flightAssist && Math.abs(controls.moveX) < 0.05) {
        // Ease the wings level, except when pointing almost straight up or down.
        const side = new THREE.Vector3(1, 0, 0).applyQuaternion(quaternion);
        const climb = Math.abs(new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion).y);
        const strength = 1 - THREE.MathUtils.smoothstep(climb, 0.75, 0.97);
        const above = new THREE.Vector3(0, 1, 0).applyQuaternion(quaternion);
        const level = -Math.atan2(side.y, above.y) * strength * (1 - Math.exp(-dt * 1.6));
        quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), level));
      }
      quaternion.normalize();
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion).normalize();
      const lift = new THREE.Vector3(0, 1, 0).applyQuaternion(quaternion).normalize();

      const targetSpeed = braking
        ? Math.max(8, flight.speed - 140 * dt)
        : thrusting
          ? controls.boost
            ? 390
            : 215
          : Math.max(32, flight.speed * 0.996);

      flight.speed = damp(flight.speed, targetSpeed, thrusting || braking ? 2.4 : 0.45, dt);
      const desiredVelocity = forward.clone().multiplyScalar(flight.speed);
      velocity.current.lerp(desiredVelocity, 1 - Math.exp(-dt * 1.8));
      clampVectorLength(velocity.current, controls.boost ? 420 : 260);
      shipGroup.position.addScaledVector(velocity.current, dt);
      const bank = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), steering.current.yawRate * 0.4);
      shipGroup.quaternion.slerp(quaternion.clone().multiply(bank), 1 - Math.exp(-dt * 8));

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
      const cameraRight = new THREE.Vector3().crossVectors(cameraDirection, lift).normalize();
      const cameraTarget = shipGroup.position
        .clone()
        .addScaledVector(cameraDirection, -28)
        .addScaledVector(lift, 10)
        .addScaledVector(cameraRight, 3);
      const gargantuaProximity = hasCrossedWormhole
        ? 1 - THREE.MathUtils.smoothstep(gargantuaPosition.distanceTo(shipGroup.position), 260, 1600)
        : 0;
      const launchTremor = shipGroup.position.z > -420 ? 1 - THREE.MathUtils.smoothstep(-shipGroup.position.z, 0, 420) : 0;
      const speedTremor = THREE.MathUtils.clamp(flight.speed / 420, 0, 1);
      const shakeStrength =
        ((controls.boost ? 0.7 : 0.16) * speedTremor + launchTremor * 0.22 + gargantuaProximity * 0.85) *
        input.settings.cameraMotion;
      const shake = new THREE.Vector3(
        Math.sin(performance.now() * 0.018) * shakeStrength,
        Math.cos(performance.now() * 0.015) * shakeStrength * 0.7,
        Math.sin(performance.now() * 0.011) * shakeStrength
      );
      camera.position.lerp(cameraTarget.add(shake), 1 - Math.exp(-dt * 3.4));
      camera.up.lerp(lift, 1 - Math.exp(-dt * 4)).normalize();
      camera.lookAt(shipGroup.position.clone().addScaledVector(cameraDirection, 22));
    }

    flight.hudClock += dt;
    if (flight.hudClock > 0.1) {
      flight.hudClock = 0;
      const currentPosition = shipGroup.position;
      setFlightSnapshot({
        position: currentPosition.clone(),
        speed: flight.speed,
        boost: controls.boost
      });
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
            ? promptFor(nearest.body, nearest.distance, "destroyed", keyLabel)
            : landedBody
              ? promptFor(landedBody, 0, "landed", keyLabel)
              : promptFor(nearest.body, nearest.distance, flight.phase, keyLabel),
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
      <CinematicSpaceEffects
        bodies={visibleBodies}
        shipPosition={flightSnapshot.position}
        speed={flightSnapshot.speed}
        hasCrossedWormhole={hasCrossedWormhole}
      />

      {!landedBody ? (
        <>
          <DistantBodyGlows bodies={hiddenBodies} shipPosition={flightSnapshot.position} />
          {revealedBodies.map((body) => (
            <Planet
              key={body.id}
              kind={body.visualKind}
              position={body.position}
              radius={body.radius}
              label={body.label}
            />
          ))}

          <DestinationBeacons bodies={revealedBodies} />
        </>
      ) : null}
      <Ship ref={ship} speed={flightSnapshot.speed} boost={flightSnapshot.boost} />
      {destroyedAt ? <DestroyedShipEffect position={destroyedAt} /> : null}
      <StartupPosition ship={ship} />
      {landedBody ? <LandingScenery body={landedBody} anchor={ship.current?.position ?? startPosition} /> : null}
    </>
  );
}

function StartupPosition({ ship }: { ship: React.RefObject<THREE.Group | null> }) {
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

function DistantBodyGlows({ bodies, shipPosition }: { bodies: SpaceBody[]; shipPosition: THREE.Vector3 }) {
  return (
    <group>
      {bodies.map((body) => {
        const distance = surfaceDistanceTo(body, shipPosition);
        const revealDistance = revealDistanceFor(body);
        const fade = 1 - THREE.MathUtils.smoothstep(distance, revealDistance, revealDistance * distantGlowMultiplier);
        const color =
          body.visualKind === "mars"
            ? "#e07a42"
            : body.visualKind === "jupiter" || body.visualKind === "saturn"
              ? "#ffd79a"
              : body.visualKind === "wormhole"
                ? "#b58cff"
                : body.visualKind === "gargantua"
                  ? "#ffb35f"
                  : body.visualKind === "mannIce"
                    ? "#d9f0ff"
                    : body.visualKind === "millerWater"
                      ? "#7fe9ff"
                      : "#dff7ff";

        return (
          <mesh key={`distant-${body.id}`} position={body.position}>
            <sphereGeometry args={[Math.max(5, body.radius * 0.18), 24, 24]} />
            <meshBasicMaterial
              color={color}
              transparent
              opacity={THREE.MathUtils.clamp(fade * 0.5, 0, 0.5)}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        );
      })}
    </group>
  );
}

function CinematicSpaceEffects({
  bodies,
  shipPosition,
  speed,
  hasCrossedWormhole
}: {
  bodies: SpaceBody[];
  shipPosition: THREE.Vector3;
  speed: number;
  hasCrossedWormhole: boolean;
}) {
  const bodyByKind = (kind: PlanetVisualKind) => bodies.find((body) => body.visualKind === kind);
  const mars = bodyByKind("mars");
  const asteroidBelt = bodyByKind("asteroidBelt");
  const saturn = bodyByKind("saturn");
  const wormhole = bodyByKind("wormhole");
  const gargantua = bodyByKind("gargantua");
  const earth = bodyByKind("earth");

  return (
    <group>
      {earth ? <EarthLaunchAtmosphere body={earth} shipPosition={shipPosition} /> : null}
      {mars ? (
        <ProximityParticleField
          body={mars}
          shipPosition={shipPosition}
          activeDistance={760}
          count={90}
          spread={[170, 86, 170]}
          color="#d88352"
          particleScale={2.2}
          rotationSpeed={0.08}
        />
      ) : null}
      {asteroidBelt ? <AsteroidNearMisses body={asteroidBelt} shipPosition={shipPosition} speed={speed} /> : null}
      {saturn ? (
        <ProximityParticleField
          body={saturn}
          shipPosition={shipPosition}
          activeDistance={1150}
          count={180}
          spread={[520, 24, 520]}
          color="#ffe0aa"
          particleScale={1.2}
          rotationSpeed={0.18}
          flatten
        />
      ) : null}
      {wormhole ? <WormholeApproachRipples body={wormhole} shipPosition={shipPosition} /> : null}
      {hasCrossedWormhole && gargantua ? <GargantuaStressField body={gargantua} shipPosition={shipPosition} /> : null}
    </group>
  );
}

function EarthLaunchAtmosphere({ body, shipPosition }: { body: SpaceBody; shipPosition: THREE.Vector3 }) {
  const group = useRef<THREE.Group>(null);
  const distance = surfaceDistanceTo(body, shipPosition);
  const strength = 1 - THREE.MathUtils.smoothstep(distance, 80, 700);

  useFrame((_, dt) => {
    if (!group.current) return;
    group.current.rotation.z += dt * 0.025;
    group.current.children.forEach((child) => {
      if (child instanceof THREE.Mesh && child.material instanceof THREE.Material) {
        child.material.opacity = strength * 0.045;
      }
    });
  });

  return (
    <group ref={group} position={body.position} rotation={[Math.PI / 2.2, 0, -0.28]}>
      {[1.35, 1.7, 2.18].map((scale) => (
        <mesh key={scale}>
          <torusGeometry args={[body.radius * scale, body.radius * 0.004, 8, 160]} />
          <meshBasicMaterial
            color="#9edfff"
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
}

function ProximityParticleField({
  body,
  shipPosition,
  activeDistance,
  count,
  spread,
  color,
  particleScale,
  rotationSpeed,
  flatten = false
}: {
  body: SpaceBody;
  shipPosition: THREE.Vector3;
  activeDistance: number;
  count: number;
  spread: [number, number, number];
  color: string;
  particleScale: number;
  rotationSpeed: number;
  flatten?: boolean;
}) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const matrix = useMemo(() => new THREE.Matrix4(), []);
  const particles = useMemo(() => {
    const random = seededParticleNoise(body.id.length * 2909 + count);
    return Array.from({ length: count }, () => ({
      position: new THREE.Vector3(
        (random() - 0.5) * spread[0],
        (random() - 0.5) * spread[1],
        (random() - 0.5) * spread[2]
      ),
      rotation: new THREE.Euler(random() * Math.PI, random() * Math.PI, random() * Math.PI),
      scale: particleScale * (0.45 + random() * 1.4)
    }));
  }, [body.id, count, particleScale, spread]);

  const center = vectorFromTuple(body.position);
  const distance = Math.max(0, center.distanceTo(shipPosition) - body.radius);
  const strength = 1 - THREE.MathUtils.smoothstep(distance, activeDistance * 0.32, activeDistance);

  useFrame((_, dt) => {
    if (!mesh.current) return;
    mesh.current.rotation.y += dt * rotationSpeed;
    particles.forEach((particle, index) => {
      particle.rotation.x += dt * 0.12;
      particle.rotation.z += dt * 0.08;
      const scale = new THREE.Vector3(particle.scale, flatten ? particle.scale * 0.18 : particle.scale, particle.scale);
      matrix.compose(particle.position, new THREE.Quaternion().setFromEuler(particle.rotation), scale);
      mesh.current!.setMatrixAt(index, matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.material instanceof THREE.Material) {
      mesh.current.material.opacity = THREE.MathUtils.clamp(strength * 0.46, 0, 0.46);
    }
  });

  return (
    <group position={body.position}>
      <instancedMesh ref={mesh} args={[undefined, undefined, particles.length]} frustumCulled={false}>
        <dodecahedronGeometry args={[1, 0]} />
        <meshBasicMaterial color={color} transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>
    </group>
  );
}

function AsteroidNearMisses({ body, shipPosition, speed }: { body: SpaceBody; shipPosition: THREE.Vector3; speed: number }) {
  const group = useRef<THREE.Group>(null);
  const distance = surfaceDistanceTo(body, shipPosition);
  const strength = 1 - THREE.MathUtils.smoothstep(distance, 180, 980);
  const rocks = useMemo(
    () =>
      Array.from({ length: 20 }, (_, index) => ({
        position: new THREE.Vector3((index % 5) * 26 - 52, (Math.floor(index / 5) - 2) * 13, -75 - index * 21),
        scale: 1.2 + (index % 4) * 0.7,
        spin: 0.35 + index * 0.03
      })),
    []
  );

  useFrame((_, dt) => {
    if (!group.current) return;
    group.current.position.copy(shipPosition);
    group.current.children.forEach((child, index) => {
      child.position.z += dt * (speed * 0.72 + 40 + index * 3);
      if (child.position.z > 52) child.position.z = -250 - index * 12;
      child.rotation.x += dt * rocks[index].spin;
      child.rotation.y -= dt * rocks[index].spin * 0.7;
      if (child instanceof THREE.Mesh && child.material instanceof THREE.Material) {
        child.material.opacity = THREE.MathUtils.clamp(strength * 0.78, 0, 0.78);
      }
    });
  });

  return (
    <group ref={group}>
      {rocks.map((rock, index) => (
        <mesh key={index} position={rock.position} scale={rock.scale}>
          <dodecahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color="#8a7863" roughness={0.94} transparent opacity={0} />
        </mesh>
      ))}
    </group>
  );
}

function WormholeApproachRipples({ body, shipPosition }: { body: SpaceBody; shipPosition: THREE.Vector3 }) {
  const group = useRef<THREE.Group>(null);
  const distance = surfaceDistanceTo(body, shipPosition);
  const strength = 1 - THREE.MathUtils.smoothstep(distance, 90, 950);

  useFrame((_, dt) => {
    if (!group.current) return;
    group.current.rotation.z += dt * (0.25 + strength * 0.8);
    group.current.children.forEach((child, index) => {
      child.scale.setScalar(1 + Math.sin(performance.now() * 0.002 + index) * 0.06 * strength);
      if (child instanceof THREE.Mesh && child.material instanceof THREE.Material) {
        child.material.opacity = strength * (0.12 + index * 0.035);
      }
    });
  });

  return (
    <group ref={group} position={body.position}>
      {[2.1, 3.4, 5.2].map((scale, index) => (
        <mesh key={scale} rotation={[Math.PI / 2 + index * 0.4, index * 0.6, 0]}>
          <torusGeometry args={[body.radius * scale, body.radius * 0.015, 12, 180]} />
          <meshBasicMaterial color={index % 2 ? "#f4d7ff" : "#8bdcff"} transparent opacity={0} blending={THREE.AdditiveBlending} />
        </mesh>
      ))}
    </group>
  );
}

function GargantuaStressField({ body, shipPosition }: { body: SpaceBody; shipPosition: THREE.Vector3 }) {
  const group = useRef<THREE.Group>(null);
  const distance = surfaceDistanceTo(body, shipPosition);
  const strength = 1 - THREE.MathUtils.smoothstep(distance, 200, 1600);

  useFrame((_, dt) => {
    if (!group.current) return;
    group.current.rotation.y += dt * 0.05;
    group.current.children.forEach((child, index) => {
      child.rotation.z += dt * (0.05 + index * 0.025);
      if (child instanceof THREE.Mesh && child.material instanceof THREE.Material) {
        child.material.opacity = strength * (0.12 + index * 0.04);
      }
    });
  });

  return (
    <group ref={group} position={body.position}>
      {[3.1, 4.2, 5.4, 6.9].map((scale, index) => (
        <mesh key={scale} rotation={[index * 0.45, Math.PI / 2 + index * 0.3, 0]}>
          <torusGeometry args={[body.radius * scale, body.radius * 0.006, 8, 220]} />
          <meshBasicMaterial color={index % 2 ? "#ffbd76" : "#86d9ff"} transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} />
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
    group.current.rotation.y += dt * (body.visualKind === "mannIce" ? 0.002 : 0.0008);
  });

  const groundColor =
    body.visualKind === "millerWater"
      ? "#0a4f80"
      : body.visualKind === "mannIce"
        ? "#dbe4ea"
        : body.visualKind === "mars"
          ? "#a8552e"
          : body.visualKind === "moon"
            ? "#7e8383"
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
        : body.visualKind === "moon"
          ? "#111820"
        : "#bfe7ff";

  return (
    <group ref={group} position={anchor}>
      <fog attach="fog" args={[fogColor, 18, 95]} />
      <WorldBackdrops kind={body.visualKind} />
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
      {body.visualKind === "moon" ? <MoonSurface /> : null}

      <mesh position={[0, 0.8, 6]} rotation={[0.2, 0, 0]}>
        <boxGeometry args={[3.4, 0.6, 5]} />
        <meshStandardMaterial color="#aeb9bf" metalness={0.62} roughness={0.32} />
      </mesh>
      <pointLight position={[0, 4, 8]} intensity={20} color="#aee8ff" />
    </group>
  );
}

function WorldBackdrops({ kind }: { kind: PlanetVisualKind }) {
  const gargantuaVisible = kind === "millerWater";
  const warmSun = kind === "edmundHabitable" || kind === "mars" || kind === "earth";

  return (
    <group>
      {gargantuaVisible ? (
        <group position={[36, 30, -72]}>
          <mesh>
            <sphereGeometry args={[12, 48, 48]} />
            <meshBasicMaterial color="#000000" />
          </mesh>
          <mesh rotation={[Math.PI / 2.16, 0.4, 0.2]}>
            <torusGeometry args={[19, 1.3, 18, 180]} />
            <meshBasicMaterial color="#ffb366" transparent opacity={0.72} blending={THREE.AdditiveBlending} />
          </mesh>
          <pointLight color="#ffd38a" intensity={42} distance={90} />
        </group>
      ) : null}
      {kind === "moon" ? (
        <group position={[30, 22, -68]}>
          <mesh>
            <sphereGeometry args={[10, 48, 48]} />
            <meshBasicMaterial color="#3fa2ff" transparent opacity={0.8} />
          </mesh>
          <mesh>
            <sphereGeometry args={[10.45, 48, 48]} />
            <meshBasicMaterial color="#90d8ff" transparent opacity={0.16} blending={THREE.AdditiveBlending} />
          </mesh>
        </group>
      ) : null}
      {warmSun ? (
        <mesh position={[42, 28, -80]}>
          <sphereGeometry args={[5.5, 36, 36]} />
          <meshBasicMaterial color={kind === "mars" ? "#ffb46f" : "#ffe28c"} transparent opacity={0.86} blending={THREE.AdditiveBlending} />
        </mesh>
      ) : null}
    </group>
  );
}

function MillerSurface() {
  const waves = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (!waves.current) return;
    waves.current.children.forEach((child, index) => {
      child.position.y = 1.2 + index * 0.35 + Math.sin(performance.now() * 0.0018 + index * 0.9) * 0.5;
      child.position.z += dt * (1.8 + index * 0.45);
      if (child.position.z > -18) child.position.z = -78 - index * 8;
    });
  });

  return (
    <>
      <group ref={waves}>
        {[-30, -15, 0, 18, 36, 52].map((x, index) => (
          <mesh key={x} position={[x, 1.2 + index * 0.35, -44 - index * 8]} rotation={[0.05, 0, 0]}>
            <boxGeometry args={[10 + index * 2.6, 2.2 + index * 1.2, 0.7]} />
            <meshBasicMaterial color="#d7fdff" transparent opacity={0.22 + index * 0.035} blending={THREE.AdditiveBlending} />
          </mesh>
        ))}
      </group>
      <mesh position={[0, 0.16, -22]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[170, 170, 48, 48]} />
        <meshStandardMaterial color="#0b6d9a" roughness={0.04} metalness={0.08} transparent opacity={0.55} />
      </mesh>
      <mesh position={[0, 0.03, -28]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[12, 52, 140]} />
        <meshBasicMaterial color="#d8ffff" transparent opacity={0.18} blending={THREE.AdditiveBlending} />
      </mesh>
    </>
  );
}

function MannSurface() {
  const snow = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (!snow.current) return;
    snow.current.children.forEach((child, index) => {
      child.position.x += dt * (1.5 + (index % 4));
      child.position.z += dt * (2 + (index % 5));
      if (child.position.x > 50) child.position.x = -50;
      if (child.position.z > 4) child.position.z = -80;
    });
  });

  return (
    <>
      <group ref={snow}>
        {Array.from({ length: 48 }, (_, index) => (
          <mesh key={`snow-${index}`} position={[(index % 12) * 8 - 48, 3 + (index % 6), -12 - Math.floor(index / 12) * 18]}>
            <sphereGeometry args={[0.18 + (index % 3) * 0.08, 8, 8]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.48} />
          </mesh>
        ))}
      </group>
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
      <mesh position={[0, 0.02, -36]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[10, 58, 120]} />
        <meshBasicMaterial color="#fff0a8" transparent opacity={0.12} blending={THREE.AdditiveBlending} />
      </mesh>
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
      <mesh position={[0, 1.6, -54]} rotation={[0.12, 0, 0]}>
        <boxGeometry args={[96, 2.8, 0.6]} />
        <meshBasicMaterial color="#f0a56d" transparent opacity={0.2} blending={THREE.AdditiveBlending} />
      </mesh>
      {Array.from({ length: 28 }, (_, index) => (
        <mesh key={index} position={[(index % 8) * 10 - 38, 0.4, -13 - Math.floor(index / 8) * 14]} rotation={[index, index * 0.4, 0]}>
          <dodecahedronGeometry args={[1.2 + (index % 3) * 0.8, 0]} />
          <meshStandardMaterial color={index % 2 ? "#75341f" : "#c26b3d"} roughness={0.96} />
        </mesh>
      ))}
    </>
  );
}

function MoonSurface() {
  return (
    <>
      {Array.from({ length: 26 }, (_, index) => (
        <mesh key={index} position={[(index % 8) * 10 - 38, 0.08, -12 - Math.floor(index / 8) * 15]} rotation={[-Math.PI / 2, 0, index * 0.7]}>
          <ringGeometry args={[1.4 + (index % 4) * 0.6, 2.2 + (index % 4) * 0.85, 28]} />
          <meshStandardMaterial color={index % 2 ? "#5d6262" : "#aeb0ac"} roughness={0.98} />
        </mesh>
      ))}
      {Array.from({ length: 16 }, (_, index) => (
        <mesh key={`rock-${index}`} position={[(index % 6) * 12 - 34, 0.5, -18 - Math.floor(index / 6) * 16]}>
          <dodecahedronGeometry args={[0.8 + (index % 4) * 0.35, 0]} />
          <meshStandardMaterial color="#8d908d" roughness={0.95} />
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
