import { useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { StormAudio } from "../audio/StormAudio";
import { Ship } from "../components/Ship";
import type { Line } from "../guide/cast";
import type { Hint } from "../guide/Coach";
import { MissionGuide } from "../guide/missionGuide";
import type { InputManager } from "../input/InputManager";
import { body } from "./character";
import { padCentre, spots } from "./level";
import {
  canLand,
  createMission,
  isIndoors,
  goal,
  shipRestHeight,
  snapshot,
  spotInReach,
  stepMission,
  type FailReason,
  type Goal,
  type MissionSnapshot,
  type MissionState,
  type Phase
} from "./mission";
import { Station } from "./Station";
import { gargantuaWay, stormColour } from "./atmosphere";
import { GoalCard } from "../guide/GoalCard";
import { Downwash } from "./Downwash";
import { waypoint } from "./route";
import { Weather, type WeatherFrame } from "./Weather";

export interface MissionView {
  phase: Phase;
  /** What to do now, for the pause screen. */
  objective: Goal | null;
  /** The same, while it should be on screen. */
  goal: Goal | null;
  /** The camera is outside the player, looking at the ship. */
  outside: boolean;
  /** The thing in reach, drawn beside the thing itself. */
  use: string | null;
  /** 0 to 1 while a hold action is under way. */
  progress: number;
  hint: Hint | null;
  line: Line | null;
  elapsed: number;
  /** Time on Earth is announced at the turning points instead of ticking in a corner. */
  announceTime: boolean;
  seaUrgency: number;
  failReason: FailReason | null;
}

interface MillerMissionProps {
  input: InputManager;
  audio: StormAudio;
  start: MissionSnapshot;
  /** The element drawn beside whatever is in reach. It is moved directly, every frame. */
  useMarker: React.RefObject<HTMLDivElement | null>;
  /** Points to the next place to go. Also moved directly. */
  wayMarker: React.RefObject<HTMLDivElement | null>;
  onFrame: (seconds: number) => void;
  onView: (view: MissionView) => void;
  onCheckpoint: (snapshot: MissionSnapshot) => void;
  onComplete: (result: { elapsed: number; lettersSent: boolean }) => void;
}

const restartAfter = 2.2;
const beacon = new THREE.Vector3(-26.6, 5, -2.2);

const announceSeconds = 6;

const isFlying = (phase: Phase) => phase === "approach" || phase === "landing" || phase === "liftoff" || phase === "complete";

function describe(state: MissionState, hint: Hint | null, card: Goal | null, turningPoint: number): MissionView {
  const spot = spotInReach(state);
  const holding = spot === "dish" ? state.dish : spot === "letters" ? state.letters : 0;
  return {
    phase: state.phase,
    objective: goal(state),
    goal: card,
    outside: isFlying(state.phase),
    use: spot ? spots[spot].label : null,
    progress: holding,
    hint: canLand(state) ? { control: "interact", verb: "Land now" } : hint,
    line: state.radio[0]?.line ?? null,
    // Whole seconds are enough for the screens, and keep them from being drawn again every frame.
    elapsed: Math.floor(state.elapsed),
    announceTime: state.elapsed - turningPoint < announceSeconds,
    seaUrgency: state.phase === "escape" ? Math.round(Math.min(1, Math.max(0, (state.seaLevel + 2) / 2.15)) * 40) / 40 : 0,
    failReason: state.failReason
  };
}

const between = (from: number, to: number, share: number) => from + (to - from) * share;
const ease = (value: number) => {
  const held = Math.min(1, Math.max(0, value));
  return held * held * held * (held * (held * 6 - 15) + 10);
};
const turnBetween = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Watches the pad from the south-east, with the pad, the ship above it and the lamp all in the picture. */
const padCamera = new THREE.Vector3(padCentre.x + 15, 8, padCentre.z + 21);
const chaseBack = 26;
const chaseUp = 7.5;

export const MillerMission = memo(function MillerMission({ input, audio, start, useMarker, wayMarker, onFrame, onView, onCheckpoint, onComplete }: MillerMissionProps) {
  const { camera, scene, gl } = useThree();
  const state = useRef<MissionState>(null!);
  if (!state.current) state.current = createMission(start);
  const card = useRef(new GoalCard());
  const cardShown = useRef<Goal | null>(null);
  const sent = useRef("");
  const chase = useRef<{ yaw: number; pitch: number; roll: number } | null>(null);
  const cameraFrom = useRef({ place: new THREE.Vector3(), look: new THREE.Vector3() });
  const look = useRef(new THREE.Vector3());
  const stride = useRef(0);
  const strideSize = useRef(0);
  const dip = useRef({ depth: 0, speed: 0 });
  const way = useRef<{ x: number; y: number; z: number } | null>(null);
  const guide = useRef<MissionGuide>(null!);
  if (!guide.current) guide.current = new MissionGuide();
  const hint = useRef<Hint | null>(null);
  const turningPoint = useRef(-Infinity);
  const saved = useRef<MissionSnapshot>(start);
  const ship = useRef<THREE.Group>(null);
  const beaconGlow = useRef<THREE.Sprite>(null);
  const holeLight = useRef<THREE.DirectionalLight>(null);
  const skyLight = useRef<THREE.HemisphereLight>(null);
  const [engines, setEngines] = useState({ speed: 0, boost: false });
  const viewClock = useRef(0);
  const eyeHeight = useRef(0);
  const jolt = useRef(0);
  const shelter = useRef(0);
  const reported = useRef(false);
  const weather = useRef<WeatherFrame>({
    time: 0,
    seaLevel: -2,
    fogDensity: 0.004,
    clearing: 0,
    flash: 0,
    gust: 0,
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

  // The shadows only change slowly, so they are drawn on every third frame.
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl]);
  const frames = useRef(0);

  useFrame((_, rawDt) => {
    onFrame(rawDt);
    frames.current += 1;
    if (frames.current % 3 === 0) gl.shadowMap.needsUpdate = true;
    const dt = Math.min(rawDt, 0.1);
    const now = state.current;
    const flying = now.phase === "approach" || now.phase === "landing" || now.phase === "liftoff";
    const controls = input.poll(flying ? "flight" : "foot");
    const phaseBefore = now.phase;
    const cues = stepMission(now, controls, { assist: input.settings.flightAssist }, dt);

    hint.current = guide.current.step(now, controls, input.settings.guide === "guided", dt, input.settings.flightAssist);
    cardShown.current = card.current.step(goal(now), controls.goal, input.settings.guide === "guided", dt);

    cues.forEach((cue) => {
      audio.play(cue);
      if (cue === "land" || cue === "bridge" || cue === "fail") {
        jolt.current = 1;
        input.rumble(0.9, 450);
        if (cue === "land") jolt.current = 0.35;
      } else if (cue === "thump" || cue === "breaker" || cue === "pump") {
        jolt.current = Math.max(jolt.current, 0.35);
        input.rumble(0.4, 160);
      }
    });
    if (cues.includes("thump")) dip.current.speed -= 1.1;
    if (now.checkpoint !== saved.current.checkpoint) {
      saved.current = snapshot(now);
      onCheckpoint(saved.current);
      turningPoint.current = now.elapsed;
    }
    if (now.phase === "failed" && now.phaseTime > restartAfter) {
      state.current = createMission(saved.current);
      eyeHeight.current = 0;
      guide.current.reset();
      card.current.reset();
      chase.current = null;
      turningPoint.current = -Infinity;
      sent.current = "";
      onView(describe(state.current, null, null, turningPoint.current));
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
    sky.clearing = clearing;
    // Lightning, deep in the cloud: two quick beats now and then, gone once the sky opens.
    const beat = (time * 0.137) % 1;
    const strike = Math.max(0, 1 - beat * 60) + Math.max(0, 1 - Math.abs(beat - 0.028) * 90) * 0.7;
    sky.flash = strike * (1 - clearing) * (0.35 + 0.65 * motion);
    sky.gust = now.gust.strength;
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
      if (now.phase !== phaseBefore) {
        cameraFrom.current.place.copy(camera.position);
        cameraFrom.current.look.copy(look.current);
      }
      if (now.phase === "approach") {
        // The camera hangs behind the ship by angle, not by distance, so it stays steady at any frame rate.
        const held = (chase.current ??= { yaw: craft.yaw, pitch: craft.pitch, roll: 0 });
        const follow = 1 - Math.exp(-dt * 3.6);
        held.yaw += turnBetween(held.yaw, craft.yaw) * follow;
        held.pitch += (craft.pitch - held.pitch) * follow;
        held.roll += (craft.roll * 0.35 * motion - held.roll) * follow;
        const level = Math.cos(held.pitch);
        const back = chaseBack + (now.ship.speed - 48) * 0.06;
        camera.position.set(
          craft.x + Math.sin(held.yaw) * level * back,
          Math.max(craft.y - Math.sin(held.pitch) * back + chaseUp, now.seaLevel + 3.5),
          craft.z + Math.cos(held.yaw) * level * back
        );
        look.current.set(craft.x - Math.sin(held.yaw) * level * 24, craft.y + Math.sin(held.pitch) * 24 + 1.5, craft.z - Math.cos(held.yaw) * level * 24);
      } else if (now.phase === "landing" && now.landing) {
        // Swing round to the pad while the ship glides over it, then move in as it settles.
        const swing = ease(now.phaseTime / (now.landing.over * 1.05));
        const closer = ease((now.phaseTime - now.landing.over * 0.7) / 5.5) * 0.24;
        const place = padCamera.clone().lerp(new THREE.Vector3(padCentre.x, 2, padCentre.z), closer);
        camera.position.lerpVectors(cameraFrom.current.place, place, swing);
        const aim = new THREE.Vector3(between(padCentre.x, craft.x, 0.35), between(0.8, craft.y, 0.42), between(padCentre.z, craft.z, 0.35));
        look.current.lerpVectors(cameraFrom.current.look, aim, swing);
      } else if (now.phase === "liftoff") {
        const follow = 0.35 + 0.57 * ease(now.phaseTime / 9);
        camera.position.set(
          padCamera.x + (craft.x - padCentre.x) * follow,
          padCamera.y - 3 + (craft.y - shipRestHeight) * follow,
          padCamera.z + (craft.z - padCentre.z) * follow
        );
        look.current.set(craft.x, craft.y + 1, craft.z);
      }
      if (flying) {
        camera.up.set(0, 1, 0);
        camera.lookAt(look.current.x + shakeX, look.current.y + shakeY, look.current.z);
        if (now.phase === "approach" && chase.current) camera.rotateZ(chase.current.roll);
      }
    }

    if (onFoot) {
      const { character } = now;
      if (!eyeHeight.current) eyeHeight.current = character.y;
      // Smooth out stairs, but follow falls and climbs closely.
      eyeHeight.current += (character.y - eyeHeight.current) * (1 - Math.exp(-dt * (character.grounded ? 14 : 40)));
      // Footsteps lift the view a little, and a jump ends with bent knees.
      const pace = character.grounded ? Math.hypot(character.vx, character.vz) : 0;
      strideSize.current += (Math.min(1.3, pace / 3.6) - strideSize.current) * (1 - Math.exp(-dt * 7));
      stride.current += pace * dt * 2.1;
      const knees = dip.current;
      knees.speed += (-knees.depth * 130 - knees.speed * 17) * dt;
      knees.depth += knees.speed * dt;
      const step = Math.sin(stride.current * 2) * 0.022 * strideSize.current * motion;
      const sway = Math.sin(stride.current) * 0.014 * strideSize.current * motion;
      camera.position.set(
        character.x + shakeX + Math.cos(character.yaw) * sway,
        eyeHeight.current + body.eye + shakeY + step + knees.depth * motion,
        character.z - Math.sin(character.yaw) * sway
      );
      camera.rotation.set(character.pitch + pitch * motion, character.yaw, roll * motion, "YXZ");
    }

    if (useMarker.current) {
      const spot = spotInReach(now);
      if (spot) {
        const [x, y, z] = spots[spot].position;
        camera.updateMatrixWorld();
        const place = new THREE.Vector3(x, y + 0.3, z).project(camera);
        // Keep it clear of the edges and of the dialogue when standing very close.
        const across = Math.min(0.8, Math.max(0.2, place.x / 2 + 0.5));
        const down = Math.min(0.62, Math.max(0.2, 0.5 - place.y / 2));
        useMarker.current.style.left = `${across * 100}%`;
        useMarker.current.style.top = `${down * 100}%`;
      }
    }
    if (wayMarker.current) {
      const next = input.settings.guide === "guided" ? waypoint(now) : null;
      const element = wayMarker.current;
      element.hidden = !next || spotInReach(now) !== null || canLand(now);
      if (!next) way.current = null;
      if (next && !element.hidden) {
        // Slide from one place to the next, so the eye can follow it.
        const shown = (way.current ??= { x: next.x, y: next.y, z: next.z });
        const slide = 1 - Math.exp(-dt * 7);
        shown.x += (next.x - shown.x) * slide;
        shown.y += (next.y - shown.y) * slide;
        shown.z += (next.z - shown.z) * slide;
        camera.updateMatrixWorld();
        const seen = new THREE.Vector3(shown.x, shown.y, shown.z).applyMatrix4(camera.matrixWorldInverse);
        const behind = seen.z > -0.1;
        const place = seen.clone().applyMatrix4(camera.projectionMatrix);
        const aspect = (camera as THREE.PerspectiveCamera).aspect;
        let across = behind ? seen.x : place.x;
        let up = behind ? seen.y * 0.3 - Math.abs(seen.z) * 0.08 : place.y;
        const outside = behind || Math.abs(across) > 0.86 || up > 0.8 || up < -0.42;
        if (outside) {
          // Pushed to the edge of an ellipse that stays clear of the dialogue.
          const size = Math.hypot(across / 0.82, up / (up > 0 ? 0.74 : 0.36)) || 1;
          if (behind || size > 1) {
            across /= size;
            up /= size;
          }
        }
        element.classList.toggle("outside", outside);
        const { clientWidth, clientHeight } = gl.domElement;
        element.style.transform = `translate(${((across + 1) / 2) * clientWidth}px, ${((1 - up) / 2) * clientHeight}px)`;
        const [icon, label] = [element.children[0] as SVGElement, element.children[1]];
        icon.style.transform = outside ? `rotate(${Math.atan2(across * aspect, up)}rad)` : "";
        const metres = Math.round(Math.hypot(next.x - camera.position.x, next.y - camera.position.y, next.z - camera.position.z));
        const text = `${next.name}, ${metres} m`;
        if (label.textContent !== text) label.textContent = text;
      }
    }
    if (beaconGlow.current) {
      beaconGlow.current.visible = flying && now.phase !== "liftoff";
      const pulse = 0.6 + 0.4 * Math.max(0, Math.sin(time * 2.4));
      beaconGlow.current.scale.setScalar(0.09 * pulse);
    }
    if (holeLight.current) holeLight.current.intensity = clearing * 2.6;
    if (skyLight.current) {
      shelter.current += ((indoors ? 1 : 0) - shelter.current) * (1 - Math.exp(-dt * 3));
      skyLight.current.intensity = 0.9 - shelter.current * 0.55 + sky.flash * 3 * (1 - shelter.current * 0.8);
    }

    const thrust = flying ? Math.min(1, now.ship.speed / 90) : 0;
    const height = Math.min(1, Math.max(0, (now.character.y - 3) / 11));
    audio.update(input.settings.volume, flying ? 0.5 : Math.min(1, now.gust.strength * 0.8 + height * 0.4), indoors, thrust);

    viewClock.current += dt;
    if (viewClock.current > 0.08 || now.phase !== phaseBefore) {
      viewClock.current = 0;
      const view = describe(now, hint.current, cardShown.current, turningPoint.current);
      const summary = JSON.stringify(view);
      if (summary !== sent.current) {
        sent.current = summary;
        onView(view);
      }
      const speed = flying ? Math.round(now.ship.speed / 4) * 4 : 0;
      const boost = flying && controls.boost;
      setEngines((old) => (old.speed === speed && old.boost === boost ? old : { speed, boost }));
    }
  });

  return (
    <>
      <color attach="background" args={[stormColour]} />
      <hemisphereLight ref={skyLight} args={["#8fa9b8", "#10181b", 0.9]} />
      <directionalLight ref={holeLight} position={gargantuaWay.clone().multiplyScalar(90)} intensity={0} color="#ffb27a" />
      <directionalLight
        position={[-44, 60, 26]}
        intensity={0.7}
        color="#bcd0dc"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-34}
        shadow-camera-right={34}
        shadow-camera-top={26}
        shadow-camera-bottom={-26}
        shadow-camera-far={140}
        shadow-bias={-0.0006}
        shadow-normalBias={0.04}
      />
      <Weather frame={weather} />
      <Station state={state} />
      <Downwash state={state} />
      <Ship ref={ship} speed={engines.speed} boost={engines.boost} />

      <sprite ref={beaconGlow} position={beacon}>
        <spriteMaterial map={glow} sizeAttenuation={false} fog={false} depthTest={false} transparent toneMapped={false} />
      </sprite>
    </>
  );
});
