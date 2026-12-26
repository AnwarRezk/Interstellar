import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Part } from "../mission/pile";
import { wornMetal } from "../mission/wornMetal";
import type { CollectionState } from "./collection";
import { buildContainer, buildPicket, markPanel, picketArm, picketHooks, ringPlace } from "./orbitParts";
import { makeSackGeometry, makeSackMaterial } from "./sack";
import { containerMarks, hookNumber } from "./signs";
import { skyUniforms, sunnySide } from "./sky";
import { facing, swingingAway } from "./tumble";

const cradle = new THREE.Vector3(0, -3.75, 0.4);
const winch = new THREE.Vector3(1.6, -1.7, -4.4);
const lineSegments = 24;

const orange = new THREE.Color("#ff8a35");
const white = new THREE.Color("#f4fff4");

interface OrbitProps {
  state: React.RefObject<CollectionState>;
  ship: React.RefObject<THREE.Group | null>;
  glow: THREE.Texture;
}
type Materials = Partial<Record<Part, THREE.Material>>;

/** Metal that has spent years in sunlight without air: faded, streaked and dry. */
const makeMaterials = (): Materials => ({
  hull: wornMetal({ paint: "#5f8576", rust: 0.2, plates: [1.6, 1.6], wet: 0.1, dry: true }),
  fitting: wornMetal({ paint: "#c9bd9f", rust: 0.2, wet: 0.1, dry: true }),
  door: wornMetal({ paint: "#d06427", rust: 0.22, wet: 0.1, dry: true }),
  room: wornMetal({ paint: "#c2b799", rust: 0.22, wet: 0.1, dry: true }),
  machine: wornMetal({ paint: "#5a7468", rust: 0.25, plates: [2.6, 2.5], wet: 0.1, dry: true }),
  rail: wornMetal({ paint: "#c98f2a", rust: 0.25, wet: 0.1, dry: true }),
  steel: wornMetal({ paint: "#6c7472", rust: 0.3, wet: 0.2, dry: true, metalness: 0.45 }),
  dark: new THREE.MeshStandardMaterial({ color: "#0b0c0c", roughness: 0.9 }),
  cloth: new THREE.MeshStandardMaterial({ color: "#a8854f", roughness: 0.95 }),
  screen: new THREE.MeshStandardMaterial({ color: "#0c1830", roughness: 0.22, metalness: 0.6 }),
  glass: new THREE.MeshBasicMaterial({ color: "#ffdca6", toneMapped: false })
});

function Built({ pieces, materials }: { pieces: ReturnType<typeof buildContainer>; materials: Materials }) {
  return pieces.map(({ part, geometry }) => <mesh key={part} geometry={geometry} material={materials[part]} castShadow receiveShadow />);
}

const letterCount = 60;

/** Letters that got out through the tear, turning in the sunlight. */
function makeLetters() {
  const geometry = new THREE.InstancedBufferGeometry();
  const sheet = new THREE.PlaneGeometry(0.34, 0.22);
  geometry.index = sheet.index;
  geometry.setAttribute("position", sheet.attributes.position);
  geometry.instanceCount = letterCount;
  geometry.setAttribute("seed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: letterCount * 4 }, () => Math.random()), 4));
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { time: skyUniforms.time, sun: skyUniforms.sun },
    vertexShader: /* glsl */ `
      uniform float time;
      attribute vec4 seed;
      varying vec3 out_;
      varying vec2 on;
      varying float tone;
      mat3 turn(vec3 axis, float angle) {
        float s = sin(angle), c = cos(angle), k = 1.0 - c;
        return mat3(c + axis.x * axis.x * k, axis.y * axis.x * k + axis.z * s, axis.z * axis.x * k - axis.y * s,
          axis.x * axis.y * k - axis.z * s, c + axis.y * axis.y * k, axis.z * axis.y * k + axis.x * s,
          axis.x * axis.z * k + axis.y * s, axis.y * axis.z * k - axis.x * s, c + axis.z * axis.z * k);
      }
      void main() {
        mat3 way = turn(normalize(seed.xyz - 0.5), time * (0.25 + seed.w * 0.7) + seed.x * 20.0);
        float angle = seed.x * 6.2831853 + time * 0.012 * (0.4 + seed.w);
        float far = 3.4 + pow(seed.y, 1.6) * 17.0;
        vec3 home = vec3(cos(angle) * far, (seed.z - 0.5) * 11.0 + sin(time * 0.11 + seed.w * 9.0) * 0.5, sin(angle) * far);
        out_ = way * vec3(0.0, 0.0, 1.0);
        tone = seed.w;
        on = position.xy / vec2(0.34, 0.22);
        vec3 place = (modelMatrix * vec4(home + way * position * (0.6 + 0.5 * seed.z), 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 sun;
      varying vec3 out_;
      varying vec2 on;
      varying float tone;
      void main() {
        vec3 paper = mix(vec3(0.72, 0.62, 0.46), vec3(0.46, 0.56, 0.64), step(0.72, tone));
        if (gl_FrontFacing) {
          // A stamp, and three lines of an address.
          float stamp = step(0.28, on.x) * step(on.x, 0.43) * step(0.14, on.y) * step(on.y, 0.4);
          paper = mix(paper, tone > 0.4 ? vec3(0.6, 0.2, 0.08) : vec3(0.1, 0.26, 0.21), stamp);
          float row = fract(on.y * 7.0);
          paper *= 1.0 - 0.55 * step(0.38, row) * step(row, 0.55) * step(-0.36, on.y) * step(on.y, 0.06) * step(-0.24, on.x) * step(on.x, 0.2 - 0.1 * floor(-on.y * 7.0));
        } else {
          // The flap.
          paper *= 1.0 - 0.35 * smoothstep(0.03, 0.0, abs(on.y - (abs(on.x) * 1.1 - 0.06)));
        }
        gl_FragColor = vec4(paper * (abs(dot(out_, sun)) * 1.35 + 0.08), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  return { geometry, material };
}

function Container({ state, ship, glow, materials }: OrbitProps & { materials: Materials }) {
  const drum = useRef<THREE.Group>(null);
  const arm = useRef<THREE.Group>(null);
  const lamp = useRef<THREE.Sprite>(null);
  const beacon = useRef<THREE.Sprite>(null);
  const letters = useRef<THREE.Mesh>(null);
  const built = useMemo(() => ({ pieces: buildContainer(), marks: containerMarks(), panels: [markPanel(1), markPanel(-1)], letters: makeLetters() }), []);
  const line = useMemo(() => {
    const geometry = new THREE.CylinderGeometry(0.045, 0.045, 1, 6, 1, true);
    const made = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color: "#c9b48c", emissive: "#ff9a3c", emissiveIntensity: 0, roughness: 0.8 }), lineSegments);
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
      last: new THREE.Vector3(),
      step: new THREE.Vector3(),
      lean: new THREE.Quaternion(),
      size: new THREE.Vector3(),
      matrix: new THREE.Matrix4(),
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
    if (letters.current) {
      letters.current.visible = inOrbit && phase !== "failed" && phase !== "burn";
      letters.current.position.set(container.x, container.y, container.z);
    }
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
    for (let index = 0; index <= lineSegments; index += 1) {
      const share = index / lineSegments;
      const slack = (1 - work.tight) * Math.sin(share * Math.PI);
      // A tight line trembles.
      const hum = work.tight * Math.sin(share * Math.PI * 3) * Math.sin(now.elapsed * 47) * 0.03;
      work.at.lerpVectors(work.from, work.to, share);
      work.at.x += Math.sin(share * 9 + now.elapsed * 1.7) * slack * 0.5;
      work.at.y += hum - slack * 2.2;
      if (index > 0) {
        work.step.copy(work.at).sub(work.last);
        const long = Math.max(0.001, work.step.length());
        work.lean.setFromUnitVectors(work.up, work.step.divideScalar(long));
        work.matrix.compose(work.last.lerp(work.at, 0.5), work.lean, work.size.set(1, long * 1.03, 1));
        line.setMatrixAt(index - 1, work.matrix);
      }
      work.last.copy(work.at);
    }
    line.instanceMatrix.needsUpdate = true;
    line.material.emissiveIntensity = work.tight * 0.55;
  });

  return (
    <>
      <group ref={drum} visible={false}>
        <Built pieces={built.pieces} materials={materials} />
        {built.panels.map((geometry, index) => (
          <mesh key={index} geometry={geometry} receiveShadow>
            <meshStandardMaterial map={built.marks} transparent roughness={0.85} polygonOffset polygonOffsetFactor={-2} />
          </mesh>
        ))}
        <group ref={arm}>
          <mesh position={ringPlace} rotation-y={Math.PI / 2}>
            <torusGeometry args={[0.36, 0.085, 10, 28]} />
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
      <mesh ref={letters} geometry={built.letters.geometry} material={built.letters.material} frustumCulled={false} visible={false} />
      <primitive object={line} />
    </>
  );
}

/** A mast in orbit where containers wait to be collected. All its hooks are empty now. */
function Picket({ state, glow, materials }: Pick<OrbitProps, "state" | "glow"> & { materials: Materials }) {
  const mast = useRef<THREE.Group>(null);
  const built = useMemo(() => ({ pieces: buildPicket(), numbers: Array.from({ length: picketHooks }, (_, index) => hookNumber(picketHooks - index)) }), []);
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
        <Built pieces={built.pieces} materials={materials} />
        {built.numbers.flatMap((map, index) => {
          const { y, side } = picketArm(index);
          return [1, -1].map((face) => (
            <mesh key={`${index},${face}`} position={[side * 4.6, y + 0.35, face * 0.44]} rotation-y={face > 0 ? 0 : Math.PI}>
              <planeGeometry args={[1.7, 1.7]} />
              <meshStandardMaterial map={map} color="#27332e" transparent roughness={0.9} />
            </mesh>
          ));
        })}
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
  const [geometry, material] = useMemo(() => [makeSackGeometry(), makeSackMaterial()], []);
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
      <mesh geometry={geometry} material={material} position-y={-1.2} scale={2.6} castShadow receiveShadow />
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

export function Orbit(props: OrbitProps) {
  const materials = useMemo(makeMaterials, []);
  useEffect(() => () => Object.values(materials).forEach((material) => material.dispose()), [materials]);
  return (
    <>
      <Container {...props} materials={materials} />
      <Picket state={props.state} glow={props.glow} materials={materials} />
      <Sack state={props.state} glow={props.glow} />
      <DepartingLight state={props.state} glow={props.glow} />
    </>
  );
}
