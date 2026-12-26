import { useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { StormAudio } from "../audio/StormAudio";
import { Ship } from "../components/Ship";
import type { Hint } from "../guide/Coach";
import { GoalCard } from "../guide/GoalCard";
import { placeUseMarker, WayMarker } from "../guide/markers";
import type { InputManager } from "../input/InputManager";
import { airUniforms } from "../mission/atmosphere";
import { body } from "../mission/character";
import type { Goal } from "../mission/mission";
import type { HudView } from "../mission/MissionHud";
import { ShallowsGuide } from "./guide";
import { musicFor } from "./music";
import { shipRest, spots } from "./path";
import { Shallows } from "./Scene";
import { arriveSeconds, createShallows, depthAt, goal, isOnFoot, isOptional, isOutside, nearness, progress, smooth, snapshot, spotInReach, stepShallows, waypoint, type ShallowsSnapshot, type ShallowsState } from "./shallows";
import { shallowsUniforms } from "./water";

export interface ShallowsView extends HudView {
  /** What to do now, for the pause screen. */
  objective: Goal | null;
}

export interface ShallowsResult {
  elapsed: number;
  drumSaved: boolean;
}

interface LowWaterMissionProps {
  input: InputManager;
  audio: StormAudio;
  start: ShallowsSnapshot;
  useMarker: React.RefObject<HTMLDivElement | null>;
  wayMarker: React.RefObject<HTMLDivElement | null>;
  onFrame: (seconds: number) => void;
  onView: (view: ShallowsView) => void;
  onCheckpoint: (snapshot: ShallowsSnapshot) => void;
  onComplete: (result: ShallowsResult) => void;
}

const restartAfter = 2.4;
const clearSky = 0.85;
/** A grey day, lighter than the storm at Relay Four. */
const dayAir = new THREE.Color("#6d818a");

function describe(state: ShallowsState, hint: Hint | null, card: Goal | null): ShallowsView {
  const spot = spotInReach(state);
  return {
    phase: state.phase,
    objective: goal(state),
    goal: card,
    outside: isOutside(state.phase),
    use: spot ? spots[spot].label : null,
    progress: progress(state, spot),
    hint,
    line: state.radio[0]?.line ?? null,
    elapsed: Math.floor(state.elapsed),
    announceTime: false,
    // In whole steps, so the screen isn't drawn again on every frame.
    seaUrgency: state.phase === "failed" ? 1 : 0,
    failReason: state.failReason
  };
}

/** The ship on its way down, standing in the water, and on its way up the wave. */
function shipPlace(state: ShallowsState) {
  const { phase, phaseTime, ship, elapsed } = state;
  if (phase === "arrive") {
    const left = 1 - smooth(phaseTime / (arriveSeconds - 3.5));
    return { x: 150 * left ** 1.5, y: shipRest + 95 * left ** 1.3, z: -210 * left ** 1.4, yaw: Math.PI - 0.15 * left, pitch: 0.1 * Math.sin(Math.min(1, left * 1.5) * Math.PI), roll: 0.12 * left };
  }
  if (phase === "climb" || phase === "over" || phase === "complete") {
    // Turns away from the wave as it climbs.
    const turned = phase === "climb" ? smooth(phaseTime / 5) : 1;
    const up = Math.min(1, Math.max(0, ship.vy / 40));
    return { x: ship.x, y: ship.y, z: 0, yaw: Math.PI + (Math.PI / 2 - 0.2) * turned, pitch: 0.42 * up, roll: Math.sin(elapsed * 2.3) * 0.05 };
  }
  return { x: ship.x, y: shipRest + (phase === "engines" ? Math.sin(elapsed * 31) * 0.02 * ship.burn : 0), z: 0, yaw: Math.PI, pitch: 0, roll: 0 };
}

export const LowWaterMission = memo(function LowWaterMission({ input, audio, start, useMarker, wayMarker, onFrame, onView, onCheckpoint, onComplete }: LowWaterMissionProps) {
  const { camera, gl } = useThree();
  const state = useRef<ShallowsState>(null!);
  if (!state.current) state.current = createShallows(start);
  const guide = useRef<ShallowsGuide>(null!);
  if (!guide.current) guide.current = new ShallowsGuide();
  const card = useRef(new GoalCard());
  const way = useRef(new WayMarker());
  const saved = useRef(start);
  const reported = useRef(false);
  const ship = useRef<THREE.Group>(null);
  const ringLight = useRef<THREE.DirectionalLight>(null);
  const skyLight = useRef<THREE.HemisphereLight>(null);
  const steps = useRef({ along: 0, size: 0, sway: 0 });
  const jolt = useRef(0);
  const aim = useRef({ at: new THREE.Vector3(), look: new THREE.Vector3(), ship: new THREE.Vector3(), phase: "" });
  const viewClock = useRef(0);
  const sent = useRef("");
  const settled = useRef(false);
  const [engines, setEngines] = useState(0);

  useEffect(() => {
    const { clearing, flash, air } = airUniforms;
    const before = { clearing: clearing.value, air: air.value };
    clearing.value = clearSky;
    flash.value = 0;
    air.value = dayAir;
    return () => {
      clearing.value = before.clearing;
      air.value = before.air;
      camera.up.set(0, 1, 0);
    };
  }, [camera]);

  useFrame((_, rawDt) => {
    onFrame(rawDt);
    const dt = Math.min(rawDt, 0.1);
    const now = state.current;
    const guided = input.settings.guide === "guided";
    const controls = input.poll("foot");
    const phaseBefore = now.phase;
    const cues = stepShallows(now, controls, { assist: input.settings.flightAssist }, dt);
    const hint = guide.current.step(now, controls, guided, dt);
    const goalShown = card.current.step(goal(now), controls.goal, guided, dt);
    cues.forEach((cue) => {
      audio.play(cue);
      if (cue === "thump" || cue === "pump" || cue === "breaker" || cue === "bridge") {
        jolt.current = Math.max(jolt.current, 0.4);
        input.rumble(0.4, 160);
      }
    });
    if (now.checkpoint !== saved.current.checkpoint) {
      saved.current = snapshot(now);
      onCheckpoint(saved.current);
    }
    if (now.phase === "failed" && now.phaseTime > restartAfter) {
      state.current = createShallows(saved.current);
      guide.current.reset();
      card.current.reset();
      aim.current.phase = "";
      sent.current = "";
      onView(describe(state.current, null, null));
      return;
    }
    if (now.phase === "complete" && !reported.current) {
      reported.current = true;
      onComplete({ elapsed: now.elapsed, drumSaved: now.drum });
    }

    const motion = input.settings.cameraMotion;
    const { character, phase, phaseTime, elapsed: time } = now;
    airUniforms.time.value = time;
    const close = nearness(now);
    jolt.current = Math.max(0, jolt.current - dt * 1.4);
    const place = shipPlace(now);
    if (phase === "arrive" && phaseTime > arriveSeconds - 3.6 && !settled.current) {
      settled.current = true;
      audio.play("land");
      jolt.current = 0.5;
    }
    if (ship.current) {
      ship.current.position.set(place.x, place.y, place.z);
      ship.current.rotation.set(place.pitch, place.yaw, place.roll, "YXZ");
    }

    // The ground shakes more the nearer it is.
    const shake = (jolt.current * 0.07 + close ** 2 * 0.022) * motion;
    const [shakeX, shakeY] = [Math.sin(time * 67) * shake, Math.sin(time * 83 + 2) * shake];
    if (phase === "arrive") {
      // Low over the water, letting the ship come to us.
      const share = smooth(phaseTime / arriveSeconds);
      camera.position.set(-17 + 9 * share + shakeX, 1.6 + 9 * (1 - share) + shakeY, 38 - 15 * share);
      camera.lookAt(place.x * 0.85, place.y * 0.85 + 1.4, place.z * 0.85);
    } else if (isOutside(phase)) {
      // Ahead of the ship and looking back, so the wave stands behind it.
      const over = phase === "over" || phase === "complete";
      const lift = over ? smooth(phaseTime / 9) : 0;
      const rising = phase === "climb" ? smooth(phaseTime / 5) : phase === "engines" ? 0 : 1;
      const at = new THREE.Vector3(place.x + 17 + 13 * rising + 6 * lift, place.y + 0.6 - 3.2 * rising + 17 * lift, 15 + 5 * rising - 4 * lift);
      const look = new THREE.Vector3(place.x - 6 - 30 * lift, place.y + 5 * (1 - rising) + 3 * rising - 5 * lift, -2 * rising);
      const { current } = aim;
      if (current.phase !== "outside") {
        current.at.copy(at);
        current.look.copy(look);
        current.ship.set(place.x, place.y, 0);
        current.phase = "outside";
      }
      // The ship moves fast, so follow its movement fully and only smooth the rest.
      const [movedX, movedY] = [place.x - current.ship.x, place.y - current.ship.y];
      current.ship.set(place.x, place.y, 0);
      current.at.set(current.at.x + movedX, current.at.y + movedY, current.at.z);
      current.look.set(current.look.x + movedX, current.look.y + movedY, current.look.z);
      const ease = 1 - Math.exp(-dt * 3);
      current.at.lerp(at, ease);
      current.look.lerp(look, ease);
      camera.position.set(current.at.x + shakeX * 2, Math.max(1, current.at.y + shakeY * 2), current.at.z);
      camera.lookAt(current.look);
    } else if (phase !== "failed" || phaseBefore === "failed") {
      const step = steps.current;
      const depth = depthAt(now);
      const pace = isOnFoot(phase) && character.grounded ? Math.hypot(character.vx, character.vz) : 0;
      step.size += (Math.min(1.3, pace / 3) - step.size) * (1 - Math.exp(-dt * 6));
      const count = () => Math.floor((step.along * 2) / (2 * Math.PI) + 0.25);
      const strides = count();
      step.along += pace * dt * (1.75 + depth * 0.5);
      if (count() > strides) audio.splash(Math.min(1, pace / 4), depth);
      // Wading rolls the shoulders. The heavier the water, the more.
      step.sway += (Math.sin(step.along) * (0.008 + depth * 0.02 + (now.drum ? 0.008 : 0)) * step.size - step.sway) * (1 - Math.exp(-dt * 9));
      const swallowed = phase === "failed" ? Math.min(1, phaseTime) * 0.5 : 0;
      camera.position.set(character.x + shakeX, character.y + body.eye - (now.drum ? 0.08 : 0) - swallowed + (Math.sin(step.along * 2) * (0.02 + depth * 0.035) * step.size + shakeY / motionOr(motion)) * motion, character.z);
      camera.rotation.set(character.pitch, character.yaw, step.sway * motion, "YXZ");
      aim.current.phase = "";
    }

    const lens = camera as THREE.PerspectiveCamera;
    const wide = phase === "arrive" ? 50 : isOutside(phase) ? 62 : phase === "run" ? 68 + 6 * motion : 68;
    if (Math.abs(lens.fov - wide) > 0.01) {
      lens.fov = phaseBefore !== phase && isOutside(phase) !== isOutside(phaseBefore) ? wide : lens.fov + (wide - lens.fov) * (1 - Math.exp(-dt * 2.5));
      lens.updateProjectionMatrix();
    }

    // The wave climbs up in front of Gargantua and takes its light away.
    const covered = now.wave === Infinity ? 0 : Math.min(1, Math.max(0, close * 1.7));
    if (ringLight.current) ringLight.current.intensity = 2.6 * (1 - 0.85 * covered * (phase === "over" ? 0 : 1));
    if (skyLight.current) skyLight.current.intensity = 1.9 * (1 - 0.4 * close);
    shallowsUniforms.near.value = close;

    camera.updateMatrixWorld();
    const spot = spotInReach(now);
    if (useMarker.current && spot) {
      const [x, y, z] = spots[spot].position;
      placeUseMarker(useMarker.current, { x, y: y + 0.2, z }, camera);
    }
    if (wayMarker.current) way.current.place(wayMarker.current, guided ? waypoint(now) : null, spot !== null && !isOptional(spot), lens, gl.domElement, dt);

    const wading = isOnFoot(phase) ? 0.05 : 0.15;
    const roar = phase === "arrive" ? 1 - smooth((phaseTime - (arriveSeconds - 3.8)) / 2) : isOutside(phase) ? (phase === "over" ? 0.5 : phase === "engines" ? now.engines * 0.5 : now.ship.burn) : 0;
    // Before the wave everything goes quiet. Then there is nothing but the wave.
    audio.update(input.settings.volume, phase === "over" ? 0.3 : wading + close * 1.9, false, roar, now.found === 2 && phase === "search" ? 0.25 : 0.55 + close);
    audio.score?.update(musicFor(now), input.settings.music);

    viewClock.current += dt;
    if (viewClock.current > 0.06 || phase !== phaseBefore) {
      viewClock.current = 0;
      const view = describe(now, hint, goalShown);
      const summary = JSON.stringify(view);
      if (summary !== sent.current) {
        sent.current = summary;
        onView(view);
      }
      setEngines(Math.round(roar * 14) * 22);
    }
  }, -1);

  return (
    <>
      <hemisphereLight ref={skyLight} color="#a9bcc7" groundColor="#4a5a5e" />
      <directionalLight ref={ringLight} color="#ffb27a" position={airUniforms.holeWay.value.clone().multiplyScalar(90)} />
      <directionalLight color="#a8c4d6" intensity={0.8} position={[40, 60, 50]} />
      <Shallows state={state} />
      <Ship ref={ship} speed={engines} />
    </>
  );
});

/** Shaking is already scaled by the camera motion setting, so don't scale it twice. */
const motionOr = (motion: number) => motion || 1;
