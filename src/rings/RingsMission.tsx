import { useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { StormAudio } from "../audio/StormAudio";
import { Ship } from "../components/Ship";
import type { Hint } from "../guide/Coach";
import { GoalCard } from "../guide/GoalCard";
import { placeUseMarker, WayMarker } from "../guide/markers";
import type { InputManager } from "../input/InputManager";
import type { Goal } from "../mission/mission";
import type { HudView } from "../mission/MissionHud";
import { RingsGuide } from "./guide";
import { musicFor } from "./music";
import { relay } from "./path";
import { createRings, goal, snapshot, speed, stepRings, waypoint, type RingsSnapshot, type RingsState } from "./rings";
import { Grains, Ice, ListeningCircle, Relay } from "./Scene";
import { homeShare, makeSkyMaterial, sunWay, updateSky } from "./sky";

export interface RingsView extends HudView {
  /** What to do now, for the pause screen. */
  objective: Goal | null;
}

export interface RingsResult {
  elapsed: number;
  answered: boolean;
  bumps: number;
}

interface RingsMissionProps {
  input: InputManager;
  audio: StormAudio;
  start: RingsSnapshot;
  useMarker: React.RefObject<HTMLDivElement | null>;
  wayMarker: React.RefObject<HTMLDivElement | null>;
  onFrame: (seconds: number) => void;
  onView: (view: RingsView) => void;
  onCheckpoint: (snapshot: RingsSnapshot) => void;
  onComplete: (result: RingsResult) => void;
}

const restartAfter = 2.2;
/** The mission moves before everything that is drawn from it, so nothing is a frame behind the ship. */
const first = -1;
const fieldOfView = 68;

function describe(state: RingsState, hint: Hint | null, card: Goal | null): RingsView {
  // The switch is drawn beside the relay, with a ring that fills up while it is held.
  const lending = state.phase === "berth" && hint?.control === "interact";
  return {
    phase: state.phase,
    objective: goal(state),
    goal: card,
    outside: true,
    use: lending ? hint.verb : null,
    progress: lending ? state.lent : 0,
    hint: lending ? null : hint,
    line: state.radio[0]?.line ?? null,
    elapsed: Math.floor(state.elapsed),
    announceTime: false,
    seaUrgency: 0,
    failReason: state.failReason
  };
}

export const RingsMission = memo(function RingsMission({ input, audio, start, useMarker, wayMarker, onFrame, onView, onCheckpoint, onComplete }: RingsMissionProps) {
  const { camera, gl } = useThree();
  const state = useRef<RingsState>(null!);
  if (!state.current) state.current = createRings(start);
  const guide = useRef<RingsGuide>(null!);
  if (!guide.current) guide.current = new RingsGuide();
  const card = useRef(new GoalCard());
  const way = useRef(new WayMarker());
  const saved = useRef(start);
  const reported = useRef(false);
  const ship = useRef<THREE.Group>(null);
  const sunLight = useRef<THREE.DirectionalLight>(null);
  const skyLight = useRef<THREE.HemisphereLight>(null);
  const lampLight = useRef<THREE.PointLight>(null);
  const chase = useRef<{ yaw: number; pitch: number; roll: number; back: number; aside: number } | null>(null);
  const lampsOn = useRef(1);
  const tones = useRef(0);
  const jolt = useRef(0);
  const viewClock = useRef(0);
  const sent = useRef("");
  const [engines, setEngines] = useState({ speed: 0, boost: false });
  const sky = useMemo(makeSkyMaterial, []);
  const colours = useMemo(
    () => ({ home: new THREE.Color("#8d8370"), homeLow: new THREE.Color("#5e564a"), far: new THREE.Color("#4d6f86"), farLow: new THREE.Color("#5e3a34"), sun: new THREE.Color("#fff3e2"), farSun: new THREE.Color("#ffc9a0") }),
    []
  );
  const farSun = useMemo(() => new THREE.Vector3(0.6, 0.38, -0.7).normalize(), []);

  useEffect(() => () => sky.dispose(), [sky]);

  useFrame((_, rawDt) => {
    onFrame(rawDt);
    const dt = Math.min(rawDt, 0.1);
    const now = state.current;
    const guided = input.settings.guide === "guided";
    const controls = input.poll("flight");
    const phaseBefore = now.phase;
    const cues = stepRings(now, controls, { assist: input.settings.flightAssist }, dt);
    const hint = guide.current.step(now, controls, guided, dt);
    const goalShown = card.current.step(goal(now), controls.goal, guided, dt);

    cues.forEach((cue) => {
      audio.play(cue);
      if (cue === "land" || cue === "fail") {
        jolt.current = 1;
        input.rumble(0.7, 320);
      } else if (cue === "breaker") input.rumble(0.3, 220);
    });
    if (now.tones !== tones.current) {
      tones.current = now.tones;
      if (now.phase === "drift") audio.tone(now.clarity);
    }
    if (now.checkpoint !== saved.current.checkpoint) {
      saved.current = snapshot(now);
      onCheckpoint(saved.current);
    }
    if (now.phase === "failed" && now.phaseTime > restartAfter) {
      state.current = createRings(saved.current);
      guide.current.reset();
      card.current.reset();
      chase.current = null;
      sent.current = "";
      onView(describe(state.current, null, null));
      return;
    }
    if (now.phase === "complete" && !reported.current) {
      reported.current = true;
      onComplete({ elapsed: now.elapsed, answered: now.answered === true, bumps: now.bumps });
    }

    const motion = input.settings.cameraMotion;
    const { ship: craft, phase, phaseTime } = now;
    const time = now.elapsed;
    const thrust = now.burning ? 1 : 0;
    jolt.current = Math.max(0, jolt.current - dt * 1.3);
    if (ship.current) ship.current.rotation.set(craft.pitch, craft.yaw, craft.roll, "YXZ");

    const beside = phase === "berth" || phase === "choice";
    const leaving = phase === "called" || phase === "complete";
    const held = (chase.current ??= { yaw: craft.yaw, pitch: craft.pitch, roll: 0, back: 27, aside: 0 });
    const follow = 1 - Math.exp(-dt * 3.6);
    held.yaw += Math.atan2(Math.sin(craft.yaw - held.yaw), Math.cos(craft.yaw - held.yaw)) * follow;
    held.pitch += (craft.pitch - held.pitch) * follow;
    held.roll += (craft.roll * 0.4 * motion - held.roll) * follow;
    held.back += ((leaving ? 78 : beside ? 40 : 27) + thrust * 4 - held.back) * (1 - Math.exp(-dt * (leaving || beside ? 0.7 : 1.6)));
    // Beside the relay the camera steps to the right, so the ship and the relay are both in the picture.
    held.aside += ((beside ? -0.5 : 0) - held.aside) * (1 - Math.exp(-dt * 0.9));

    const lens = camera as THREE.PerspectiveCamera;
    // At the very end the picture closes in on home.
    const wanted = fieldOfView - 41 * (leaving ? THREE.MathUtils.smootherstep(phaseTime, 2, 20) : 0);
    if (Math.abs(lens.fov - wanted) > 0.001) {
      lens.fov = wanted;
      lens.updateProjectionMatrix();
    }
    const side = held.yaw + held.aside;
    const level = Math.cos(held.pitch);
    camera.up.set(Math.sin(side) * Math.sin(held.pitch), level, Math.cos(side) * Math.sin(held.pitch));
    camera.position
      .set(Math.sin(side) * level * held.back, -Math.sin(held.pitch) * held.back, Math.cos(side) * level * held.back)
      .addScaledVector(camera.up, 7.5);
    const inThroat = phase === "cross" ? 1 - THREE.MathUtils.smoothstep(Math.abs(now.through), 200, 900) : 0;
    const shake = (jolt.current * 0.4 + thrust * 0.03 + inThroat * 0.05) * motion;
    // Beside the relay it looks past the ship, at the lamps.
    const beyond = 15 + (Math.abs(held.aside) / 0.5) * 32;
    camera.lookAt(
      -Math.sin(held.yaw) * level * beyond + Math.sin(time * 71) * shake,
      Math.sin(held.pitch) * beyond + Math.sin(time * 83 + 2) * shake,
      -Math.cos(held.yaw) * level * beyond
    );
    camera.rotateZ(held.roll);

    updateSky(now, camera.position);
    const home = homeShare(now);
    // The lamps go out while the relay has the power, and stay out if it was spent on an answer.
    const lamps = phase === "berth" ? 1 - Math.min(1, now.lent * 2.2) : now.answered && phase !== "called" && phase !== "complete" ? 0 : 1;
    lampsOn.current += (lamps - lampsOn.current) * (1 - Math.exp(-dt * 2.5));
    if (sunLight.current) {
      const toSun = home > 0.5 ? sunWay : farSun;
      sunLight.current.position.copy(toSun).multiplyScalar(90);
      sunLight.current.color.copy(home > 0.5 ? colours.sun : colours.farSun);
      sunLight.current.intensity = home > 0.5 ? 3.3 * (home * 2 - 1) : 1.1 * (1 - home * 2);
    }
    if (skyLight.current) {
      skyLight.current.color.copy(colours.far).lerp(colours.home, home);
      skyLight.current.groundColor.copy(colours.farLow).lerp(colours.homeLow, home);
      skyLight.current.intensity = 0.85 + 0.4 * home;
    }
    if (lampLight.current) lampLight.current.intensity = lampsOn.current * 420;

    if (wayMarker.current) {
      const next = guided ? waypoint(now) : null;
      // Distances are told as if one unit were a metre close by, and further than that up to the wormhole.
      const label = next && (next.range ? `${next.name}, ${Math.max(0.1, Math.hypot(next.x, next.y, next.z) / 1000).toFixed(1)} km` : next.name);
      way.current.place(wayMarker.current, next && { ...next, label: label! }, false, lens, gl.domElement, dt);
    }

    if (useMarker.current && phase === "berth") placeUseMarker(useMarker.current, { x: relay.x - craft.x + 34, y: relay.y - craft.y + 27, z: relay.z - craft.z }, camera);

    const hiss = phase === "drift" ? 0.1 + 0.32 * (1 - now.clarity) : phase === "cross" ? 0.12 + 0.3 * inThroat : 0.05;
    audio.update(input.settings.volume, 0.25, false, thrust * 0.95 + (phase === "berth" ? now.lent * 0.25 : 0), hiss);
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
      const power = thrust * 256;
      setEngines((old) => (old.speed === power ? old : { speed: power, boost: thrust > 0 && speed(now) > 0 }));
    }
  }, first);

  return (
    <>
      {/* Drawn after everything solid, so only the sky that can be seen is worked out. */}
      <mesh material={sky} frustumCulled={false} renderOrder={1}>
        <sphereGeometry args={[1, 32, 20]} />
      </mesh>
      <hemisphereLight ref={skyLight} />
      <directionalLight ref={sunLight} />
      <pointLight ref={lampLight} position={[0, 7, 9]} color="#ffd9a8" distance={40} />
      <Ice state={state} />
      <Grains state={state} />
      <Relay state={state} />
      <ListeningCircle state={state} />
      <Ship ref={ship} speed={engines.speed} boost={engines.boost} />
    </>
  );
});
