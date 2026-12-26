import { useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { StormAudio } from "../audio/StormAudio";
import { Ship } from "../components/Ship";
import type { Hint } from "../guide/Coach";
import { GoalCard } from "../guide/GoalCard";
import { placeUseMarker, WayMarker } from "../guide/markers";
import type { InputManager } from "../input/InputManager";
import { body } from "../mission/character";
import { shortAngle, type Goal } from "../mission/mission";
import type { HudView } from "../mission/MissionHud";
import {
  canBurn,
  createCollection,
  goal,
  isOnFoot,
  pullProgress,
  quietSeconds,
  snapshot,
  stepCollection,
  usable,
  waypoint,
  type CollectionSnapshot,
  type CollectionState
} from "./collection";
import { CollectionGuide } from "./guide";
import { musicFor } from "./music";
import { Orbit } from "./Orbit";
import { spots, waterHeight } from "./quay";
import { Quay } from "./Quay";
import { makeGlobeTexture, makeSkyMaterial, setSkyHeight, skyUniforms, sunnySide } from "./sky";
import { swingingAway } from "./tumble";
import { Vapour } from "./Vapour";

export interface CollectionView extends HudView {
  /** What to do now, for the pause screen. */
  objective: Goal | null;
}

interface CollectionMissionProps {
  input: InputManager;
  audio: StormAudio;
  start: CollectionSnapshot;
  useMarker: React.RefObject<HTMLDivElement | null>;
  wayMarker: React.RefObject<HTMLDivElement | null>;
  onFrame: (seconds: number) => void;
  onView: (view: CollectionView) => void;
  onCheckpoint: (snapshot: CollectionSnapshot) => void;
  onComplete: (result: { elapsed: number; sackSaved: boolean; lamps: number }) => void;
}

const restartAfter = 2.2;
/** The mission moves before everything that is drawn from it, so nothing is a frame behind the ship. */
const first = -1;
const cloudFog = new THREE.Color("#8a7672");

function useLabel(state: CollectionState) {
  const spot = usable(state);
  if (spot === "line") return state.phase === "throw" ? "Throw the line" : swingingAway(state.tumble) ? "Hold tight" : "Let go";
  return spot ? spots[spot].label : null;
}

function describe(state: CollectionState, hint: Hint | null, card: Goal | null): CollectionView {
  return {
    phase: state.phase,
    objective: goal(state),
    goal: card,
    outside: !isOnFoot(state.phase),
    use: useLabel(state),
    progress: Math.round(pullProgress(state) * 50) / 50,
    hint,
    line: state.radio[0]?.line ?? null,
    elapsed: Math.floor(state.elapsed),
    announceTime: false,
    seaUrgency: 0,
    failReason: state.failReason
  };
}

const smooth = (value: number) => THREE.MathUtils.smootherstep(value, 0, 1);

export const CollectionMission = memo(function CollectionMission({
  input,
  audio,
  start,
  useMarker,
  wayMarker,
  onFrame,
  onView,
  onCheckpoint,
  onComplete
}: CollectionMissionProps) {
  const { camera, scene, gl } = useThree();
  const state = useRef<CollectionState>(null!);
  if (!state.current) state.current = createCollection(start);
  const guide = useRef<CollectionGuide>(null!);
  if (!guide.current) guide.current = new CollectionGuide();
  const card = useRef(new GoalCard());
  const way = useRef(new WayMarker());
  const saved = useRef(start);
  const reported = useRef(false);
  const ship = useRef<THREE.Group>(null);
  const sunLight = useRef<THREE.DirectionalLight>(null);
  const skyLight = useRef<THREE.HemisphereLight>(null);
  const chase = useRef<{ yaw: number; pitch: number; roll: number; back: number } | null>(null);
  /** Where the camera was when the current shot began, so one shot slides into the next. */
  const shot = useRef({ place: new THREE.Vector3(), look: new THREE.Vector3(), since: Infinity, name: "" });
  const look = useRef(new THREE.Vector3());
  const parked = useRef<THREE.Vector3 | null>(null);
  const steps = useRef({ along: 0, size: 0, eye: 0 });
  const jolt = useRef(0);
  const frames = useRef(0);
  const viewClock = useRef(0);
  const sent = useRef("");
  const [engines, setEngines] = useState({ speed: 0, boost: false });

  const glow = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const context = canvas.getContext("2d")!;
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(0.2, "rgba(255,255,255,0.7)");
    gradient.addColorStop(0.5, "rgba(255,255,255,0.16)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(canvas);
  }, []);
  const sky = useMemo(() => {
    skyUniforms.globe.value ??= makeGlobeTexture();
    return makeSkyMaterial();
  }, []);
  const target = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    scene.fog = new THREE.FogExp2("#4a4350", 0.0003);
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => {
      scene.fog = null;
      gl.shadowMap.autoUpdate = true;
      camera.up.set(0, 1, 0);
    };
  }, [camera, gl, scene]);

  useFrame((_, rawDt) => {
    onFrame(rawDt);
    frames.current += 1;
    // The shadows only change slowly, so they are drawn on every third frame.
    if (frames.current % 3 === 0) gl.shadowMap.needsUpdate = true;
    const dt = Math.min(rawDt, 0.1);
    const now = state.current;
    const guided = input.settings.guide === "guided";
    const controls = input.poll(isOnFoot(now.phase) ? "foot" : "flight");
    const phaseBefore = now.phase;
    const cues = stepCollection(now, controls, { assist: input.settings.flightAssist }, dt);
    const hint = guide.current.step(now, controls, guided, dt);
    const goalShown = card.current.step(goal(now), controls.goal, guided, dt);

    cues.forEach((cue) => {
      audio.play(cue);
      if (cue === "land" || cue === "fail") {
        jolt.current = cue === "land" ? 0.5 : 1;
        input.rumble(0.9, 450);
      } else if (cue === "thump" || cue === "pump") input.rumble(0.35, 160);
    });
    if (now.checkpoint !== saved.current.checkpoint) {
      saved.current = snapshot(now);
      onCheckpoint(saved.current);
    }
    if (now.phase === "failed" && now.phaseTime > restartAfter) {
      state.current = createCollection(saved.current);
      guide.current.reset();
      card.current.reset();
      chase.current = null;
      parked.current = null;
      shot.current.name = "";
      sent.current = "";
      onView(describe(state.current, null, null));
      return;
    }
    if (now.phase === "complete" && !reported.current) {
      reported.current = true;
      onComplete({ elapsed: now.elapsed, sackSaved: now.sackSaved, lamps: now.lamps });
    }

    const motion = input.settings.cameraMotion;
    const { ship: craft, phase, character } = now;
    const time = now.elapsed;
    const roar = (phase === "climb" || phase === "channel") && controls.boost ? 1 : 0;
    jolt.current = Math.max(0, jolt.current - dt * 1.6);
    const shake = (jolt.current * 0.14 + roar * (phase === "climb" ? 0.09 : 0.03)) * motion;

    if (ship.current) {
      ship.current.position.set(craft.x, craft.y, craft.z);
      ship.current.rotation.set(craft.pitch, craft.yaw, craft.roll, "YXZ");
    }

    if (isOnFoot(phase)) {
      const pace = character.grounded ? Math.hypot(character.vx, character.vz) : 0;
      const step = steps.current;
      if (Math.abs(step.eye - character.y) > 1.5) step.eye = character.y;
      step.eye += (character.y - step.eye) * (1 - Math.exp(-dt * (character.grounded ? 14 : 40)));
      step.size += (Math.min(1.2, pace / 3.6) - step.size) * (1 - Math.exp(-dt * 7));
      const strides = Math.floor((step.along * 2) / (2 * Math.PI) + 0.25);
      step.along += pace * dt * 2.1;
      if (Math.floor((step.along * 2) / (2 * Math.PI) + 0.25) > strides) audio.footstep(Math.min(1, pace / 4));
      camera.position.set(character.x, step.eye + body.eye + Math.sin(step.along * 2) * 0.022 * step.size * motion, character.z);
      camera.rotation.set(character.pitch, character.yaw, 0, "YXZ");
      camera.getWorldDirection(look.current).multiplyScalar(10).add(camera.position);
    } else if (phase !== "failed" && phase !== "complete") {
      const catching = phase === "hold" || phase === "throw" || phase === "pull" || phase === "stow";
      const name = phase === "liftoff" ? (now.phaseTime < 3.4 ? "quay" : "chase") : catching ? "catch" : "chase";
      const place = new THREE.Vector3();
      const aim = new THREE.Vector3();
      let sharpRoll = 0;
      if (name === "quay") {
        place.set(19 - now.phaseTime * 0.6, 3.2, 21);
        aim.set(craft.x, craft.y + 1.5, craft.z - 4);
      } else if (name === "catch") {
        // From the side, on the sunny side, so the ship, the line and the whole turn of the container can be read.
        const { holdAt, container } = now;
        const side = new THREE.Vector3(Math.cos(holdAt.yaw), 0, -Math.sin(holdAt.yaw)).multiplyScalar(sunnySide(holdAt.yaw));
        const middle = new THREE.Vector3((holdAt.x + container.x) / 2, container.y + 1.5, (holdAt.z + container.z) / 2);
        const closer = phase === "stow" ? smooth(now.phaseTime / 8) : 0;
        const inward = new THREE.Vector3(container.x - holdAt.x, 0, container.z - holdAt.z).normalize();
        middle.addScaledVector(inward, 1.5 - closer * 12);
        place
          .copy(middle)
          .addScaledVector(side, 25 - closer * 2)
          .addScaledVector(inward, -5);
        place.y += 7 - closer * 6;
        aim.copy(middle);
      } else {
        const held = (chase.current ??= { yaw: craft.yaw, pitch: craft.pitch, roll: 0, back: 26 });
        const follow = 1 - Math.exp(-dt * 3.6);
        held.yaw += shortAngle(craft.yaw - held.yaw) * follow;
        held.pitch += (craft.pitch - held.pitch) * follow;
        held.roll += (craft.roll * 0.35 * motion - held.roll) * follow;
        held.back += (26 + Math.min(9, Math.max(0, craft.speed - 48) * 0.07) + roar * 3 - held.back) * (1 - Math.exp(-dt * 1.6));
        // In the quiet the camera drifts round the ship and back, to show where it has got to.
        const drift = phase === "quiet" ? Math.sin(Math.PI * smooth(now.phaseTime / quietSeconds)) : 0;
        const angle = held.yaw + drift * 1.15;
        const pitch = held.pitch - drift * 0.1;
        const back = held.back + drift * 10;
        const level = Math.cos(pitch);
        // Above the ship as the ship sees it, so it keeps its place in the picture when it points at the sky.
        const above = new THREE.Vector3(Math.sin(angle) * Math.sin(pitch), level, Math.cos(angle) * Math.sin(pitch));
        place
          .set(craft.x + Math.sin(angle) * level * back, craft.y - Math.sin(pitch) * back, craft.z + Math.cos(angle) * level * back)
          .addScaledVector(above, 7.5);
        if (phase !== "quiet") place.y = Math.max(place.y, waterHeight + 3.5);
        const reach = 15 * (1 - drift);
        aim.set(craft.x - Math.sin(angle) * level * reach, craft.y + Math.sin(pitch) * reach, craft.z - Math.cos(angle) * level * reach);
        sharpRoll = held.roll;
        if (phase === "burn" && now.phaseTime > 6.5) {
          // The camera stays behind and watches the ship go.
          parked.current ??= camera.position.clone();
          place.copy(parked.current);
          aim.set(craft.x, craft.y, craft.z);
        }
      }
      const cut = shot.current;
      if (cut.name !== name) {
        // Boarding is a cut. Everything after it is one continuous move.
        cut.since = cut.name === "" || name === "quay" ? Infinity : 0;
        cut.place.copy(camera.position);
        cut.look.copy(look.current);
        cut.name = name;
        if (name === "chase") chase.current = null;
      }
      cut.since += dt;
      const slide = smooth(Math.min(1, cut.since / 3.4));
      if (slide < 1) {
        place.lerpVectors(cut.place, place, slide);
        aim.lerpVectors(cut.look, aim, slide);
      }
      camera.position.copy(place);
      look.current.copy(aim);
      camera.up.set(0, 1, 0);
      camera.lookAt(aim.x + Math.sin(time * 71) * shake, aim.y + Math.sin(time * 83 + 2) * shake, aim.z);
      if (name === "chase") camera.rotateZ(sharpRoll);
    }

    skyUniforms.time.value = time;
    setSkyHeight(camera.position.y);
    const space = skyUniforms.space.value;
    if (scene.fog instanceof THREE.FogExp2) scene.fog.color.set("#4a4350").lerp(cloudFog, skyUniforms.cloud.value);
    if (scene.fog instanceof THREE.FogExp2) scene.fog.density = 0.0003 * (1 - space) + skyUniforms.cloud.value * 0.012;
    if (skyLight.current) {
      skyLight.current.color.set("#5f7ea6").lerp(new THREE.Color("#3a4a63"), space);
      skyLight.current.groundColor.set("#4a3428").lerp(new THREE.Color("#5f86b8"), space);
      skyLight.current.intensity = 1.05 + space * 0.55;
    }
    if (sunLight.current) {
      const onQuay = isOnFoot(phase) || phase === "liftoff";
      if (onQuay) target.position.set(4, 0, 18);
      else target.position.set(craft.x, craft.y, craft.z);
      sunLight.current.position.copy(target.position).addScaledVector(skyUniforms.sun.value, 90);
      sunLight.current.color.set("#ff9a56").lerp(new THREE.Color("#fff3e2"), space);
      sunLight.current.intensity = (3.1 + space * 0.3) * (1 - skyUniforms.cloud.value * 0.8);
    }

    const spot = usable(now);
    if (useMarker.current && spot) {
      if (spot === "line") placeUseMarker(useMarker.current, { x: now.container.x, y: now.container.y + 7.5, z: now.container.z }, camera);
      else {
        const [x, y, z] = spots[spot].position;
        placeUseMarker(useMarker.current, { x, y: y + 0.3, z }, camera);
      }
    }
    if (wayMarker.current) {
      way.current.place(wayMarker.current, guided ? waypoint(now) : null, spot !== null || canBurn(now), camera as THREE.PerspectiveCamera, gl.domElement, dt);
    }

    const working =
      phase === "liftoff"
        ? Math.min(1, now.phaseTime / 1.4) * 0.55
        : phase === "channel" || phase === "climb"
          ? controls.boost
            ? 1
            : 0.45 + craft.speed / 400
          : 0;
    const inSpace = phase === "find" || phase === "choose" ? (controls.moveY !== 0 ? 0.5 : 0) : phase === "burn" ? 0.9 : 0;
    const air = isOnFoot(phase) ? 0.35 : phase === "liftoff" || phase === "channel" || phase === "climb" ? 1 : 0;
    audio.update(input.settings.volume, air < 1 ? 0 : roar, false, Math.max(working, inSpace), air);

    audio.score?.update(musicFor(now), input.settings.music);

    viewClock.current += dt;
    if (viewClock.current > 0.05 || phase !== phaseBefore) {
      viewClock.current = 0;
      const view = describe(now, hint, goalShown);
      const summary = JSON.stringify(view);
      if (summary !== sent.current) {
        sent.current = summary;
        onView(view);
      }
      const speed = Math.round(Math.max(working * 260, inSpace * 260) / 8) * 8;
      const boost = controls.boost && speed > 0;
      setEngines((old) => (old.speed === speed && old.boost === boost ? old : { speed, boost }));
    }
  }, first);

  return (
    <>
      <mesh material={sky} frustumCulled={false} renderOrder={-1}>
        <sphereGeometry args={[1, 32, 20]} />
      </mesh>
      <hemisphereLight ref={skyLight} args={["#a9bdd2", "#6b5140", 1.1]} />
      <primitive object={target} />
      <directionalLight
        ref={sunLight}
        target={target}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-36}
        shadow-camera-right={36}
        shadow-camera-top={36}
        shadow-camera-bottom={-36}
        shadow-camera-far={180}
        shadow-bias={-0.0009}
        shadow-normalBias={0.09}
      />
      <Quay state={state} glow={glow} />
      <Vapour state={state} />
      <Orbit state={state} ship={ship} glow={glow} />
      <Ship ref={ship} speed={engines.speed} boost={engines.boost} />
    </>
  );
});
