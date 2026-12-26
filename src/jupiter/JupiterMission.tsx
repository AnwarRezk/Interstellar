import { useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { StormAudio } from "../audio/StormAudio";
import { Ship } from "../components/Ship";
import type { Hint } from "../guide/Coach";
import { GoalCard } from "../guide/GoalCard";
import { WayMarker } from "../guide/markers";
import type { InputManager } from "../input/InputManager";
import type { Goal } from "../mission/mission";
import type { HudView } from "../mission/MissionHud";
import { burnSeconds, createDrop, goal, nosePitch, snapshot, stepDrop, waypoint, type DropSnapshot, type DropState } from "./drop";
import { CloudLayer } from "./clouds";
import { DropGuide } from "./guide";
import { musicFor } from "./music";
import { radius } from "./path";
import { Amalthea, Bolts, HotAir, Specks, Threads } from "./Scene";
import { instruments } from "./script";
import { makeSkyMaterial, skyUniforms, updateSky } from "./sky";

export interface DropView extends HudView {
  /** What to do now, for the pause screen. */
  objective: Goal | null;
}

export interface DropResult {
  elapsed: number;
  voicesSaved: boolean;
  gain: number;
  bumps: number;
}

interface JupiterMissionProps {
  input: InputManager;
  audio: StormAudio;
  start: DropSnapshot;
  wayMarker: React.RefObject<HTMLDivElement | null>;
  onFrame: (seconds: number) => void;
  onView: (view: DropView) => void;
  onCheckpoint: (snapshot: DropSnapshot) => void;
  onComplete: (result: DropResult) => void;
}

const restartAfter = 2.2;
/** The mission moves before everything that is drawn from it, so nothing is a frame behind the ship. */
const first = -1;
const smooth = (value: number) => THREE.MathUtils.smootherstep(value, 0, 1);

function describe(state: DropState, hint: Hint | null, card: Goal | null): DropView {
  const { notice } = state;
  return {
    phase: state.phase,
    objective: goal(state),
    goal: card,
    outside: true,
    use: null,
    progress: 0,
    hint,
    line: state.radio[0]?.line ?? null,
    elapsed: Math.floor(state.elapsed),
    announceTime: false,
    seaUrgency: 0,
    heat: Math.round(state.heat * 20) / 20,
    notice: notice ? { text: instruments[notice.instrument], working: notice.working } : null,
    failReason: state.failReason
  };
}

export const JupiterMission = memo(function JupiterMission({ input, audio, start, wayMarker, onFrame, onView, onCheckpoint, onComplete }: JupiterMissionProps) {
  const { camera, gl } = useThree();
  const state = useRef<DropState>(null!);
  if (!state.current) state.current = createDrop(start);
  const guide = useRef<DropGuide>(null!);
  if (!guide.current) guide.current = new DropGuide();
  const card = useRef(new GoalCard());
  const way = useRef(new WayMarker());
  const saved = useRef(start);
  const reported = useRef(false);
  const ship = useRef<THREE.Group>(null);
  const sunLight = useRef<THREE.DirectionalLight>(null);
  const skyLight = useRef<THREE.HemisphereLight>(null);
  const glow = useRef<THREE.PointLight>(null);
  const chase = useRef<{ yaw: number; pitch: number; roll: number; back: number } | null>(null);
  const jolt = useRef(0);
  const viewClock = useRef(0);
  const sent = useRef("");
  const [engines, setEngines] = useState({ speed: 0, boost: false });
  const sky = useMemo(makeSkyMaterial, []);
  const clouds = useMemo(() => new CloudLayer(), []);
  const colours = useMemo(
    () => ({ sun: new THREE.Color("#fff1de"), low: new THREE.Color("#ff8a45"), night: new THREE.Color("#33507c"), bounce: new THREE.Color("#c79a6c"), dark: new THREE.Color("#18243c") }),
    []
  );

  useEffect(
    () => () => {
      camera.up.set(0, 1, 0);
      sky.dispose();
      clouds.dispose();
    },
    [camera, clouds, sky]
  );

  useFrame((_, rawDt) => {
    onFrame(rawDt);
    const dt = Math.min(rawDt, 0.1);
    const now = state.current;
    const guided = input.settings.guide === "guided";
    const controls = input.poll("flight");
    const phaseBefore = now.phase;
    const cues = stepDrop(now, controls, { assist: input.settings.flightAssist }, dt);
    const hint = guide.current.step(now, controls, guided, dt);
    const goalShown = card.current.step(goal(now), controls.goal, guided, dt);

    cues.forEach((cue) => {
      audio.play(cue);
      if (cue === "land" || cue === "fail") {
        jolt.current = 1;
        input.rumble(0.9, 450);
      } else if (cue === "fault") input.rumble(0.3, 160);
    });
    if (now.checkpoint !== saved.current.checkpoint) {
      saved.current = snapshot(now);
      onCheckpoint(saved.current);
    }
    if (now.phase === "failed" && now.phaseTime > restartAfter) {
      state.current = createDrop(saved.current);
      guide.current.reset();
      card.current.reset();
      chase.current = null;
      sent.current = "";
      onView(describe(state.current, null, null));
      return;
    }
    if (now.phase === "complete" && !reported.current) {
      reported.current = true;
      onComplete({ elapsed: now.elapsed, voicesSaved: now.voices === true, gain: now.gain, bumps: now.bumps });
    }

    const motion = input.settings.cameraMotion;
    const { ship: craft, phase, heat } = now;
    const time = now.elapsed;
    const pitch = nosePitch(now);
    const thrust = phase === "burn" ? 1 : now.burning ? 1 : 0;
    jolt.current = Math.max(0, jolt.current - dt * 1.3);

    // The ship is the middle of everything, so only the way it points is set here.
    if (ship.current) ship.current.rotation.set(pitch, craft.yaw, craft.roll, "YXZ");

    const held = (chase.current ??= { yaw: craft.yaw, pitch, roll: 0, back: 27 });
    const follow = 1 - Math.exp(-dt * 3.6);
    held.yaw += (craft.yaw - held.yaw) * follow;
    held.pitch += (pitch - held.pitch) * follow;
    held.roll += (craft.roll * 0.4 * motion - held.roll) * follow;
    held.back += (27 + thrust * 4 - held.back) * (1 - Math.exp(-dt * 1.6));

    // On the way out the camera rises over the ship and looks down past it, at the edge of Jupiter and the sun.
    const away = phase === "burn" || phase === "complete" ? smooth(Math.min(1, Math.max(0, now.phaseTime - 3) / 9)) : 0;
    const gone = phase === "burn" || phase === "complete" ? smooth(Math.min(1, Math.max(0, now.phaseTime - 18) / (burnSeconds - 16))) : 0;
    const edge = Math.acos(1 / (1 + craft.y / radius));
    const angle = held.pitch - away * (held.pitch + edge - 0.1);
    const level = Math.cos(angle);
    const back = held.back + away * 14 + gone * 190;
    const side = held.yaw + away * 0.22;
    // The ship falls nearly straight down at first, so the top of the picture follows the nose and not the sky.
    camera.up.set(Math.sin(side) * Math.sin(angle), level, Math.cos(side) * Math.sin(angle));
    camera.position
      .set(Math.sin(side) * level * back, -Math.sin(angle) * back, Math.cos(side) * level * back)
      .addScaledVector(camera.up, 7.5 + away * 1.5);
    const reach = 15 + away * 10;
    const shake = (jolt.current * 0.4 + heat * 0.12 + (now.burning ? 0.04 : 0)) * motion;
    camera.lookAt(
      -Math.sin(side) * level * reach + Math.sin(time * 71) * shake,
      Math.sin(angle) * reach + Math.sin(time * 83 + 2) * shake,
      -Math.cos(side) * level * reach
    );
    camera.rotateZ(held.roll * (1 - away));

    updateSky(now, camera.position.y, dt);
    clouds.draw(gl, camera as THREE.PerspectiveCamera, now, input.settings.quality);
    const day = skyUniforms.day.value;
    const sun = skyUniforms.sun.value;
    if (sunLight.current) {
      sunLight.current.position.copy(sun).multiplyScalar(90);
      sunLight.current.color.copy(colours.low).lerp(colours.sun, THREE.MathUtils.smoothstep(sun.y, 0, 0.35) + away);
      sunLight.current.intensity = 3.2 * day;
    }
    if (skyLight.current) {
      const bounce = day * (phase === "fall" ? 0.4 : 1);
      skyLight.current.color.copy(colours.night);
      skyLight.current.groundColor.copy(colours.dark).lerp(colours.bounce, bounce);
      skyLight.current.intensity = 2.6 - bounce * 0.4;
    }
    if (glow.current) glow.current.intensity = heat * 2200;

    if (wayMarker.current) {
      const next = guided ? waypoint(now) : null;
      const place = next && { ...next, label: next.range ? `${next.name}, ${next.range}` : next.name };
      way.current.place(wayMarker.current, place, false, camera as THREE.PerspectiveCamera, gl.domElement, dt);
    }

    const air = phase === "fall" ? 0.12 : phase === "burn" || phase === "complete" ? 0.1 : 0.6 - 0.2 * THREE.MathUtils.smoothstep(craft.y, 900, 2400);
    audio.update(input.settings.volume, heat, false, thrust * 0.9, air + heat * 0.35);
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
      const speed = thrust * 256;
      setEngines((old) => (old.speed === speed ? old : { speed, boost: thrust > 0 }));
    }
  }, first);

  return (
    <>
      <mesh material={sky} frustumCulled={false} renderOrder={-1}>
        <sphereGeometry args={[1, 32, 20]} />
      </mesh>
      <hemisphereLight ref={skyLight} />
      <directionalLight ref={sunLight} />
      <pointLight ref={glow} position={[0, -9, -16]} color="#ff7a2e" distance={60} />
      <Threads state={state} />
      <Bolts state={state} />
      <HotAir state={state} />
      <Amalthea state={state} />
      <Specks state={state} />
      <Ship ref={ship} speed={engines.speed} boost={engines.boost} />
    </>
  );
});
