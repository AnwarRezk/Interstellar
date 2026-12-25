import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { StormAudio } from "../audio/StormAudio";
import { Ship } from "../components/Ship";
import type { InputManager } from "../input/InputManager";
import { body } from "./character";
import { spots } from "./level";
import {
  canLand,
  createMission,
  guideSpot,
  isIndoors,
  objective,
  padDistance,
  snapshot,
  spotInReach,
  stepMission,
  type FailReason,
  type MissionSnapshot,
  type MissionState,
  type Phase
} from "./mission";
import { Station } from "./Station";
import { stormColour, Weather, type WeatherFrame } from "./Weather";

export interface MissionView {
  phase: Phase;
  objective: string;
  prompt: string;
  /** 0 to 1 while a hold action is under way, otherwise null. */
  progress: number | null;
  elapsed: number;
  speaker: string;
  subtitle: string;
  speed: number;
  distance: number;
  seaUrgency: number;
  failReason: FailReason | null;
  lettersSent: boolean;
}

interface MillerMissionProps {
  input: InputManager;
  audio: StormAudio;
  start: MissionSnapshot;
  onView: (view: MissionView) => void;
  onCheckpoint: (snapshot: MissionSnapshot) => void;
  onComplete: (result: { elapsed: number; lettersSent: boolean }) => void;
}

const restartAfter = 2.2;
const beacon = new THREE.Vector3(-26.6, 5, -2.2);

function describe(state: MissionState, input: InputManager): MissionView {
  const spot = spotInReach(state);
  const use = input.label("interact");
  let prompt = "";
  if (state.phase === "approach" && canLand(state)) prompt = `${use}  Land`;
  else if (state.phase === "approach" && padDistance(state) < 90) prompt = "Slow down and come closer to land";
  else if (spot) prompt = `${use}  ${spots[spot].label}`;
  const progress =
    state.phase === "dish" && state.dish > 0 && state.dish < 1
      ? state.dish
      : state.phase === "escape" && state.letters > 0 && !state.lettersSent
        ? state.letters
        : null;
  const line = state.radio[0]?.line;
  return {
    phase: state.phase,
    objective: objective(state),
    prompt,
    progress,
    elapsed: state.elapsed,
    speaker: line?.speaker ?? "",
    subtitle: line?.text ?? "",
    speed: state.ship.speed,
    distance: padDistance(state),
    seaUrgency: state.phase === "escape" ? Math.min(1, Math.max(0, (state.seaLevel + 2) / 2.15)) : 0,
    failReason: state.failReason,
    lettersSent: state.lettersSent
  };
}

export function MillerMission({ input, audio, start, onView, onCheckpoint, onComplete }: MillerMissionProps) {
  const { camera, scene } = useThree();
  const state = useRef<MissionState>(null!);
  if (!state.current) state.current = createMission(start);
  const saved = useRef<MissionSnapshot>(start);
  const ship = useRef<THREE.Group>(null);
  const marker = useRef<THREE.Sprite>(null);
  const beaconGlow = useRef<THREE.Sprite>(null);
  const gargantua = useRef<THREE.Group>(null);
  const viewClock = useRef(0);
  const eyeHeight = useRef(0);
  const jolt = useRef(0);
  const reported = useRef(false);
  const weather = useRef<WeatherFrame>({
    time: 0,
    seaLevel: -2,
    fogDensity: 0.004,
    raining: true,
    windX: 0,
    windZ: 0,
    tiltX: 0,
    tiltZ: 0
  });

  const glow = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const context = canvas.getContext("2d")!;
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, "rgba(255,225,180,1)");
    gradient.addColorStop(0.25, "rgba(255,160,70,0.8)");
    gradient.addColorStop(1, "rgba(255,120,30,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(canvas);
  }, []);

  useEffect(() => {
    const fog = new THREE.FogExp2(stormColour, 0.004);
    scene.fog = fog;
    return () => {
      scene.fog = null;
      camera.up.set(0, 1, 0);
    };
  }, [camera, scene]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const now = state.current;
    const flying = now.phase === "approach" || now.phase === "landing" || now.phase === "liftoff";
    const controls = input.poll(flying ? "flight" : "foot");
    const phaseBefore = now.phase;
    const cues = stepMission(now, controls, { assist: input.settings.flightAssist }, dt);

    cues.forEach((cue) => {
      audio.play(cue);
      if (cue === "land" || cue === "bridge" || cue === "fail") {
        jolt.current = 1;
        input.rumble(0.9, 450);
      } else if (cue === "thump" || cue === "breaker" || cue === "pump") {
        jolt.current = Math.max(jolt.current, 0.35);
        input.rumble(0.4, 160);
      }
    });
    if (now.checkpoint !== saved.current.checkpoint) {
      saved.current = snapshot(now);
      onCheckpoint(saved.current);
    }
    if (now.phase === "failed" && now.phaseTime > restartAfter) {
      state.current = createMission(saved.current);
      eyeHeight.current = 0;
      onView(describe(state.current, input));
      return;
    }
    if (now.phase === "complete" && !reported.current) {
      reported.current = true;
      onComplete({ elapsed: now.elapsed, lettersSent: now.lettersSent });
    }

    const motion = input.settings.cameraMotion;
    const time = now.elapsed;
    const onFoot = !flying && now.phase !== "failed" && now.phase !== "complete";
    const indoors = onFoot && isIndoors(now);
    const roll = Math.sin(time * 0.62) * 0.022 + Math.sin(time * 1.1) * 0.008;
    const pitch = Math.sin(time * 0.48 + 1) * 0.016;
    const clearing = now.phase === "escape" || now.phase === "liftoff" ? 1 : now.dish;

    const sky = weather.current;
    sky.time = time;
    sky.seaLevel = now.seaLevel;
    sky.fogDensity = now.phase === "liftoff" ? 0.0035 : flying ? 0.0042 : 0.011 - clearing * 0.004;
    sky.raining = !indoors;
    sky.windX = now.gust.strength;
    sky.windZ = now.gust.strength;
    sky.tiltX = onFoot ? pitch : 0;
    sky.tiltZ = onFoot ? roll : 0;
    if (scene.fog instanceof THREE.FogExp2) scene.fog.density = sky.fogDensity;

    jolt.current = Math.max(0, jolt.current - dt * 1.6);
    const shake = (jolt.current * 0.12 + (onFoot && !indoors ? now.gust.strength * 0.012 : 0)) * motion;
    const shakeX = Math.sin(time * 71) * shake;
    const shakeY = Math.sin(time * 83 + 2) * shake;

    if (ship.current) {
      const { ship: craft } = now;
      ship.current.position.set(craft.x, craft.y, craft.z);
      ship.current.rotation.set(craft.pitch, craft.yaw, craft.roll, "YXZ");
      if (flying || phaseBefore === "approach") {
        const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(ship.current.quaternion);
        const target = ship.current.position.clone().addScaledVector(nose, -26).add(new THREE.Vector3(0, 7.5, 0));
        const settled = now.phase === "landing" || now.phase === "liftoff";
        if (settled) target.set(craft.x + 24, Math.max(craft.y + 5, 6), craft.z + 26);
        target.y = Math.max(target.y, now.seaLevel + 3.5);
        const snap = now.phaseTime < 0.05 && now.phase !== "landing";
        camera.position.lerp(target, snap ? 1 : 1 - Math.exp(-dt * (settled ? 1.6 : 5)));
        camera.up.set(0, 1, 0);
        const ahead = ship.current.position.clone().addScaledVector(nose, settled ? 0 : 24);
        camera.lookAt(ahead.x + shakeX, ahead.y + 1.5 + shakeY, ahead.z);
        if (!settled) camera.rotateZ(craft.roll * 0.35 * motion);
      }
    }

    if (onFoot) {
      const { character } = now;
      if (!eyeHeight.current) eyeHeight.current = character.y;
      // Smooth out stairs, but follow falls and climbs closely.
      eyeHeight.current += (character.y - eyeHeight.current) * (1 - Math.exp(-dt * (character.grounded ? 14 : 40)));
      camera.position.set(character.x + shakeX, eyeHeight.current + body.eye + shakeY, character.z);
      camera.rotation.set(character.pitch + pitch * motion, character.yaw, roll * motion, "YXZ");
    }

    if (marker.current) {
      const spot = input.settings.guide === "guided" ? guideSpot(now) : null;
      marker.current.visible = spot !== null;
      if (spot) {
        const [x, y, z] = spots[spot].position;
        marker.current.position.set(x, y + 0.75 + Math.sin(time * 3) * 0.06, z);
      }
    }
    if (beaconGlow.current) {
      beaconGlow.current.visible = flying && now.phase !== "liftoff";
      const pulse = 0.6 + 0.4 * Math.max(0, Math.sin(time * 2.4));
      beaconGlow.current.scale.setScalar(0.09 * pulse);
    }
    if (gargantua.current) {
      gargantua.current.visible = clearing > 0.02;
      gargantua.current.position.set(camera.position.x - 900, 430, camera.position.z - 260);
      gargantua.current.lookAt(camera.position);
      gargantua.current.children.forEach((child) => {
        if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshBasicMaterial) {
          child.material.opacity = clearing * (child.userData.strength as number);
        }
      });
    }

    const thrust = flying ? Math.min(1, now.ship.speed / 90) : 0;
    const height = Math.min(1, Math.max(0, (now.character.y - 3) / 11));
    audio.update(input.settings.volume, flying ? 0.5 : Math.min(1, now.gust.strength * 0.8 + height * 0.4), indoors, thrust);

    viewClock.current += dt;
    if (viewClock.current > 0.08 || now.phase !== phaseBefore) {
      viewClock.current = 0;
      onView(describe(now, input));
    }
  });

  return (
    <>
      <color attach="background" args={[stormColour]} />
      <hemisphereLight args={["#9fb4c2", "#1b2428", 1.15]} />
      <directionalLight position={[-60, 90, 30]} intensity={0.7} color="#bcd0dc" />
      <Weather frame={weather} />
      <Station state={state} />
      <Ship ref={ship} speed={0} boost={false} />

      <group ref={gargantua}>
        {[
          { inner: 0, outer: 92, colour: "#04060a", strength: 1 },
          { inner: 95, outer: 128, colour: "#ffd9a0", strength: 0.85 },
          { inner: 128, outer: 190, colour: "#d98a4a", strength: 0.35 }
        ].map((ring) => (
          <mesh key={ring.outer} userData={{ strength: ring.strength }}>
            <ringGeometry args={[ring.inner, ring.outer, 72]} />
            <meshBasicMaterial color={ring.colour} transparent opacity={0} fog={false} depthWrite={false} />
          </mesh>
        ))}
        <mesh position={[0, -10, 4]} userData={{ strength: 0.85 }}>
          <planeGeometry args={[640, 16]} />
          <meshBasicMaterial color="#ffe2b4" transparent opacity={0} fog={false} depthWrite={false} />
        </mesh>
      </group>

      <sprite ref={beaconGlow} position={beacon}>
        <spriteMaterial map={glow} sizeAttenuation={false} fog={false} depthTest={false} transparent toneMapped={false} />
      </sprite>
      <sprite ref={marker} scale={0.03} renderOrder={10}>
        <spriteMaterial map={glow} sizeAttenuation={false} fog={false} depthTest={false} transparent toneMapped={false} />
      </sprite>
    </>
  );
}
