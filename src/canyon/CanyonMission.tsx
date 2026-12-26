import { useFrame, useThree } from "@react-three/fiber";
import { memo, Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { StormAudio } from "../audio/StormAudio";
import { Ship } from "../components/Ship";
import type { Hint } from "../guide/Coach";
import { GoalCard } from "../guide/GoalCard";
import { placeUseMarker, WayMarker } from "../guide/markers";
import type { InputManager } from "../input/InputManager";
import { body } from "../mission/character";
import type { Goal } from "../mission/mission";
import type { HudView } from "../mission/MissionHud";
import { aboveSeconds, arriveSeconds, createCanyon, goal, inRoom, isOnFoot, isOptional, onLadder, progress, relayAwake, shipPlace, smooth, snapshot, spotInReach, stepCanyon, waypoint, type CanyonSnapshot, type CanyonState } from "./canyon";
import { CanyonGuide } from "./guide";
import { iceUniforms } from "./ice";
import { musicFor } from "./music";
import { chuteLength, spots } from "./path";
import { Canyon, canyonMiddle } from "./Scene";

export interface CanyonView extends HudView {
  /** What to do now, for the pause screen. */
  objective: Goal | null;
}

export interface CanyonResult {
  elapsed: number;
  logSent: boolean;
  cellsSaved: number;
}

interface CanyonMissionProps {
  input: InputManager;
  audio: StormAudio;
  start: CanyonSnapshot;
  useMarker: React.RefObject<HTMLDivElement | null>;
  wayMarker: React.RefObject<HTMLDivElement | null>;
  onFrame: (seconds: number) => void;
  onView: (view: CanyonView) => void;
  onCheckpoint: (snapshot: CanyonSnapshot) => void;
  onComplete: (result: CanyonResult) => void;
}

const restartAfter = 2.2;
const outsideView = ({ phase }: CanyonState) => phase === "arrive" || phase === "above" || phase === "complete";

function describe(state: CanyonState, hint: Hint | null, card: Goal | null): CanyonView {
  const spot = spotInReach(state);
  return {
    phase: state.phase,
    objective: goal(state),
    goal: card,
    outside: outsideView(state),
    use: spot ? spots[spot].label : null,
    progress: progress(state, spot),
    hint,
    line: state.radio[0]?.line ?? null,
    elapsed: Math.floor(state.elapsed),
    announceTime: false,
    seaUrgency: 0,
    // In whole steps, so the screen isn't drawn again for every breath.
    frost: outsideView(state) ? 0 : Math.round(Math.min(1, Math.max(0, (0.72 - state.warmth) / 0.68)) * 50) / 50,
    failReason: state.failReason
  };
}

/** How far the evening has gone, by how far down the player is. */
function nightFor(state: CanyonState) {
  if (state.phase === "arrive" || state.phase === "battery") return 0;
  if (state.phase === "descend") return Math.min(0.62, Math.max(0, -state.character.y / 66) * 0.62);
  return state.phase === "slide" ? 0.62 + (0.3 * state.slid) / chuteLength : relayAwake(state) ? 1 : 0.92;
}

export const CanyonMission = memo(function CanyonMission({ input, audio, start, useMarker, wayMarker, onFrame, onView, onCheckpoint, onComplete }: CanyonMissionProps) {
  const { camera, gl } = useThree();
  const state = useRef<CanyonState>(null!);
  if (!state.current) state.current = createCanyon(start);
  const guide = useRef<CanyonGuide>(null!);
  if (!guide.current) guide.current = new CanyonGuide();
  const card = useRef(new GoalCard());
  const way = useRef(new WayMarker());
  const saved = useRef(start);
  const reported = useRef(false);
  const ship = useRef<THREE.Group>(null);
  const sunLight = useRef<THREE.DirectionalLight>(null);
  const skyLight = useRef<THREE.HemisphereLight>(null);
  const torch = useRef<THREE.SpotLight>(null);
  const torchAim = useMemo(() => new THREE.Object3D(), []);
  const steps = useRef({ eye: Infinity, along: 0, size: 0 });
  const jolt = useRef(0);
  const viewClock = useRef(0);
  const sent = useRef("");
  const settled = useRef(false);
  const [engines, setEngines] = useState(0);
  const colours = useMemo(() => ({ day: new THREE.Color("#c3c8cd"), dark: new THREE.Color("#6f767d"), ground: new THREE.Color("#8d9398"), deep: new THREE.Color("#454b50") }), []);

  useEffect(() => {
    iceUniforms.wake.value = 0;
    iceUniforms.night.value = nightFor(state.current);
    return () => {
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
    const cues = stepCanyon(now, controls, { assist: input.settings.flightAssist }, dt);
    const hint = guide.current.step(now, controls, guided, dt);
    const goalShown = card.current.step(goal(now), controls.goal, guided, dt);

    cues.forEach((cue) => {
      audio.play(cue);
      if (cue === "thump" || cue === "pump" || cue === "breaker") {
        jolt.current = Math.max(jolt.current, 0.4);
        input.rumble(0.4, 160);
      }
    });
    const place = shipPlace(now);
    if (place.landed && !settled.current) {
      settled.current = true;
      if (phaseBefore === "arrive") {
        audio.play("land");
        jolt.current = 0.5;
      }
    }
    if (now.checkpoint !== saved.current.checkpoint) {
      saved.current = snapshot(now);
      onCheckpoint(saved.current);
    }
    if (now.phase === "failed" && now.phaseTime > restartAfter) {
      state.current = createCanyon(saved.current);
      guide.current.reset();
      card.current.reset();
      steps.current.eye = Infinity;
      sent.current = "";
      onView(describe(state.current, null, null));
      return;
    }
    if (now.phase === "complete" && !reported.current) {
      reported.current = true;
      onComplete({ elapsed: now.elapsed, logSent: now.sent, cellsSaved: now.cells });
    }

    const motion = input.settings.cameraMotion;
    const { character, phase, phaseTime } = now;
    const time = now.elapsed;
    jolt.current = Math.max(0, jolt.current - dt * 1.6);
    if (ship.current) {
      ship.current.position.set(place.x, place.y, place.z);
      ship.current.rotation.set(place.pitch, place.yaw, 0, "YXZ");
    }

    camera.up.set(0, 1, 0);
    if (phase === "arrive") {
      // High over the canyon, sinking to the rim as the ship comes in along it.
      const share = smooth(phaseTime / arriveSeconds);
      camera.position.set(-24 + 27 * share, 44 - 37 * share, 78 - 44 * share);
      camera.lookAt(place.x * (0.55 + 0.4 * share) - 14 * (1 - share), place.y * (0.45 + 0.4 * share) - 20 * (1 - share), place.z - 26 * (1 - share));
    } else if (phase === "above" || phase === "complete") {
      // Up and back, until the canyon is a line of light that runs to the horizon.
      const share = smooth((phaseTime + 1) / (aboveSeconds + 4));
      const z = 40 + 120 * share;
      camera.position.set(canyonMiddle(0) + 12 + 26 * share, 16 + 86 * share, z);
      camera.lookAt(canyonMiddle(-260) * 0.5 - 16, -46 + 40 * share, -260);
    } else {
      const step = steps.current;
      const pace = isOnFoot(phase) && !character.climbing ? Math.hypot(character.vx, character.vz) : 0;
      if (Math.abs(step.eye - character.y) > 2.5) step.eye = character.y;
      // Cut steps are walked down smoothly, and only real falls are followed closely.
      const falling = !character.grounded && !character.climbing && character.fallFrom - character.y > 0.6;
      step.eye += (character.y - step.eye) * (1 - Math.exp(-dt * (falling || phase === "ride" || phase === "slide" ? 40 : 14)));
      step.size += (Math.min(1.2, pace / 3.6) - step.size) * (1 - Math.exp(-dt * 7));
      const strides = Math.floor((step.along * 2) / (2 * Math.PI) + 0.25);
      step.along += pace * dt * 2.1;
      if (Math.floor((step.along * 2) / (2 * Math.PI) + 0.25) > strides) audio.footstep(Math.min(1, pace / 4) * 0.7);
      const slide = phase === "slide" ? now.slideSpeed / 19 : 0;
      const shiver = Math.max(0, 0.3 - now.warmth) * 0.02;
      const shake = (jolt.current * 0.06 + slide * 0.03 + shiver) * motion;
      const eye = phase === "slide" ? 0.95 : body.eye;
      camera.position.set(character.x + Math.sin(time * 71) * shake, step.eye + eye + (Math.sin(step.along * 2) * 0.022 * step.size + Math.sin(time * 83 + 2) * shake) * motion, character.z);
      camera.rotation.set(character.pitch, character.yaw, -now.lean * 0.12 * slide * motion, "YXZ");
    }

    const lens = camera as THREE.PerspectiveCamera;
    const wide = 68 + (phase === "slide" ? (now.slideSpeed / 19) * 12 * motion : 0);
    if (Math.abs(lens.fov - wide) > 0.01) {
      lens.fov += (wide - lens.fov) * (1 - Math.exp(-dt * 4));
      lens.updateProjectionMatrix();
    }

    const u = iceUniforms;
    u.time.value = time;
    u.wake.value = now.wake;
    u.night.value += (nightFor(now) - u.night.value) * (1 - Math.exp(-dt * 0.5));
    const night = u.night.value;
    const inside = inRoom(now);
    camera.updateMatrixWorld();
    u.torch.value.copy(camera.position);
    camera.getWorldDirection(u.torchWay.value);
    const torchOn = isOnFoot(phase) || phase === "slide" ? 0.25 + 0.75 * night : 0;
    u.torchOn.value += (torchOn - u.torchOn.value) * (1 - Math.exp(-dt * 2));
    if (torch.current) {
      torch.current.position.copy(camera.position);
      torchAim.position.copy(camera.position).addScaledVector(u.torchWay.value, 10);
      torchAim.updateMatrixWorld();
      torch.current.intensity = u.torchOn.value * (onLadder(now) ? 2 : inside ? (relayAwake(now) ? 8 : 20) : 60);
    }
    const down = inside ? 1 : Math.min(1, Math.max(0, -camera.position.y / 80));
    const lamps = Math.min(1, now.wake / 260);
    if (sunLight.current) sunLight.current.intensity = 3.4 * Math.max(0, 1 - night / 0.7) * (camera.position.y > -2 ? 1 : Math.max(0, 1 - down * 5));
    if (skyLight.current) {
      skyLight.current.color.copy(colours.day).lerp(colours.dark, Math.max(night, down));
      skyLight.current.groundColor.copy(colours.ground).lerp(colours.deep, Math.max(night, down));
      skyLight.current.intensity = inside ? 0.7 : 1.6 - down * 0.5 + lamps * 1.1;
    }

    const spot = spotInReach(now);
    if (useMarker.current && spot) {
      const [x, y, z] = spots[spot].position;
      placeUseMarker(useMarker.current, { x, y: y + 0.15, z }, camera);
    }
    if (wayMarker.current) way.current.place(wayMarker.current, guided ? waypoint(now) : null, spot !== null && !isOptional(spot), lens, gl.domElement, dt);

    const wind = inside ? 0 : phase === "slide" ? 0.9 : Math.max(0.08, 0.55 - down * 0.5) + now.gust * 0.35 * (1 - down);
    const roar = phase === "arrive" ? 1 - smooth((phaseTime - 9.5) / 2) : phase === "ride" ? 0.14 : 0;
    audio.update(input.settings.volume, wind, inside, roar);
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
      setEngines(phase === "arrive" ? Math.round(roar * 12) * 12 : 0);
    }
  }, -1);

  return (
    <>
      <hemisphereLight ref={skyLight} />
      <directionalLight ref={sunLight} color="#fff0dc" position={iceUniforms.sunWay.value.clone().multiplyScalar(90)} />
      <spotLight ref={torch} color="#fff2dc" angle={0.62} penumbra={0.75} distance={60} decay={1.7} target={torchAim} />
      <primitive object={torchAim} />
      <Suspense fallback={null}>
        <Canyon state={state} />
      </Suspense>
      <Ship ref={ship} speed={engines} />
    </>
  );
});
