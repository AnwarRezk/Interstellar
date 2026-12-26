import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { CollectionState } from "./collection";
import { gap, gateHalfWidth, gates, jettyX, solids, spots, waterHeight } from "./quay";
import { cloudTop, dawnShader, skyUniforms } from "./sky";

/** Wet sand and shallow water, with the deep channel running out to sea between the lamps. */
function Flats() {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          ...skyUniforms,
          bends: { value: [new THREE.Vector2(0, 40), ...gates.map(({ x, z }) => new THREE.Vector2(x, z)), new THREE.Vector2(-20, -9000)] }
        },
        vertexShader: /* glsl */ `
          varying vec3 place;
          void main() {
            place = (modelMatrix * vec4(position, 1.0)).xyz;
            gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float time, cloud;
          uniform vec3 sun;
          uniform sampler2D globe;
          uniform vec2 bends[${gates.length + 2}];
          varying vec3 place;
          ${dawnShader}
          void main() {
            vec2 p = place.xz;
            float middle = bends[0].x;
            for (int i = 0; i < ${gates.length + 1}; i++) {
              float share = clamp((bends[i].y - p.y) / (bends[i].y - bends[i + 1].y), 0.0, 1.0);
              middle += (bends[i + 1].x - bends[i].x) * share * share * (3.0 - 2.0 * share);
            }
            float broad = texture2D(globe, p / 1900.0).r;
            float small = texture2D(globe, p * vec2(1.0, 0.6) / 260.0).g;
            float open = smoothstep(-1700.0, -2700.0, p.y);
            float deep = 1.0 - smoothstep(26.0, 60.0, abs(p.x - middle) + (small - 0.5) * 70.0);
            float sand = smoothstep(0.45, 0.51, broad * 0.55 + small * 0.45) * (1.0 - deep) * (1.0 - open);

            float distant = length(cameraPosition - place);
            vec2 wave = vec2(texture2D(globe, p / 24.0 + time * vec2(0.004, 0.009)).b, texture2D(globe, p / 17.0 - time * vec2(0.008, 0.003)).b) - 0.5;
            wave += (vec2(texture2D(globe, p / 5.0 + time * 0.02).b, texture2D(globe, p / 6.0 - time * 0.017).g) - 0.5) * 0.7;
            vec3 look = normalize(place - cameraPosition);
            float rough = mix(0.16, 0.05, sand) / (1.0 + distant * 0.0006);
            vec3 normal = normalize(vec3(wave.x * rough * 2.0, 1.0, wave.y * rough * 2.0));
            vec3 mirror = reflect(look, normal);
            mirror.y = abs(mirror.y);
            float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(-look, normal), 0.0), 4.0);
            vec3 sky = dawnColour(mirror, sun);
            vec3 body = mix(vec3(0.03, 0.07, 0.085), vec3(0.27, 0.19, 0.135) * (0.65 + small * 0.6), sand);
            vec3 colour = mix(body, sky, fresnel * mix(0.95, 0.24, sand));
            colour += vec3(1.0, 0.68, 0.4) * pow(max(dot(mirror, sun), 0.0), mix(260.0, 60.0, sand)) * mix(3.0, 0.5, sand);
            vec3 air = dawnColour(vec3(look.x, 0.0, look.z), sun);
            colour = mix(colour, air, 1.0 - exp(-pow(distant / 3600.0, 1.6)));
            colour = mix(colour, vec3(0.74, 0.72, 0.74), cloud);
            gl_FragColor = vec4(colour, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `
      }),
    []
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ camera }) => {
    // The flats go wherever the camera goes, because their pattern belongs to the world and not to the mesh.
    mesh.current?.position.set(camera.position.x, waterHeight, camera.position.z);
  });
  return (
    <mesh ref={mesh} rotation-x={-Math.PI / 2} material={material} frustumCulled={false}>
      <planeGeometry args={[24000, 24000]} />
    </mesh>
  );
}

const birdCount = 70;

/** Godwits feeding on the sand, until the engines start. */
function Birds({ state }: { state: React.RefObject<CollectionState> }) {
  const left = useRef(0);
  const { geometry, material } = useMemo(() => {
    const wing = new THREE.BufferGeometry();
    wing.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -0.45, 0, 0, 0.35, 1, 0, 0.1, 0, 0, -0.45, -1, 0, 0.1, 0, 0, 0.35], 3));
    const birds = new THREE.InstancedBufferGeometry().copy(wing as THREE.InstancedBufferGeometry);
    birds.instanceCount = birdCount;
    let seed = 41;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const home = new Float32Array(birdCount * 3);
    const nature = new Float32Array(birdCount * 3);
    for (let index = 0; index < birdCount; index += 1) {
      home.set([-14 - random() * 55, waterHeight + 0.3, -20 - random() * 60], index * 3);
      nature.set([random(), random(), random()], index * 3);
    }
    birds.setAttribute("home", new THREE.InstancedBufferAttribute(home, 3));
    birds.setAttribute("nature", new THREE.InstancedBufferAttribute(nature, 3));
    return {
      geometry: birds,
      material: new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: { up: { value: 0 }, time: skyUniforms.time },
        vertexShader: /* glsl */ `
          uniform float up, time;
          attribute vec3 home, nature;
          varying float shade;
          void main() {
            float flown = max(up - nature.x * 1.6, 0.0);
            float beat = sin(time * (13.0 + nature.y * 4.0) + nature.z * 6.3);
            vec3 p = position * (0.5 + nature.y * 0.15);
            float open = smoothstep(0.0, 0.4, flown);
            p.y += abs(position.x) * mix(-0.25, beat * 0.42, open);
            p.x *= mix(0.22, 1.0, open);
            float turn = 0.5 + nature.z * 0.9 + sin(flown * 0.5 + nature.x * 5.0) * 0.4;
            p.xz = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * p.xz;
            float run = flown * flown / (flown + 1.2);
            vec3 way = vec3(-sin(turn), 0.0, -cos(turn)) * run * (12.0 + nature.y * 4.0);
            way.y = (1.0 - exp(-flown * 0.45)) * (13.0 + nature.x * 16.0) + sin(flown * 1.7 + nature.z * 6.0) * 0.6 * open;
            shade = 0.5 + 0.5 * nature.y;
            gl_Position = projectionMatrix * viewMatrix * vec4(home + way + p, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          varying float shade;
          void main() {
            gl_FragColor = vec4(mix(vec3(0.05, 0.035, 0.03), vec3(0.2, 0.12, 0.08), shade), 1.0);
            #include <colorspace_fragment>
          }
        `
      })
    };
  }, []);
  useFrame((_, dt) => {
    const { phase, phaseTime } = state.current;
    const startled = !(phase === "bag" || phase === "walk" || (phase === "liftoff" && phaseTime < 0.7));
    left.current = startled ? left.current + Math.min(dt, 0.1) : 0;
    material.uniforms.up.value = left.current;
  });
  return <mesh geometry={geometry} material={material} frustumCulled={false} />;
}

const colours = { hull: "#5f7a72", deck: "#6d6358", rail: "#a8824a", machine: "#7b6a55", door: "#c2571d", step: "#6d6358", unseen: "#000" };

function Poles({ places, radius, colour }: { places: [number, number, number, number][]; radius: number; colour: string }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const matrix = new THREE.Matrix4();
    places.forEach(([x, z, from, to], index) => {
      matrix.makeScale(radius, to - from, radius).setPosition(x, (from + to) / 2, z);
      mesh.current?.setMatrixAt(index, matrix);
    });
    if (mesh.current) mesh.current.instanceMatrix.needsUpdate = true;
  }, [places, radius]);
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, places.length]} castShadow receiveShadow frustumCulled={false}>
      <cylinderGeometry args={[1, 1, 1, 8]} />
      <meshStandardMaterial color={colour} roughness={0.9} />
    </instancedMesh>
  );
}

function Glow({ position, map, size, colour = "#ffb060" }: { position: [number, number, number]; map: THREE.Texture; size: number; colour?: string }) {
  return (
    <sprite position={position} scale={size}>
      <spriteMaterial map={map} color={colour} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </sprite>
  );
}

function Mailbag({ state }: { state: React.RefObject<CollectionState> }) {
  const bag = useRef<THREE.Group>(null);
  useFrame(() => {
    if (bag.current) bag.current.visible = state.current.phase === "bag";
  });
  const [x, , z] = spots.bag.position;
  return (
    <group ref={bag} position={[x, 0.9, z]}>
      <mesh position={[0, 0.27, 0]} scale={[0.9, 0.85, 1.3]} castShadow>
        <sphereGeometry args={[0.34, 14, 10]} />
        <meshStandardMaterial color="#b98d56" roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.58, 0]} castShadow>
        <cylinderGeometry args={[0.17, 0.1, 0.16, 10]} />
        <meshStandardMaterial color="#8f6a3d" roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.5, 0]} rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.11, 0.025, 6, 14]} />
        <meshStandardMaterial color="#d8662a" roughness={0.7} />
      </mesh>
    </group>
  );
}

/** The quay, the flats and the channel. Hidden once the ship is above the cloud. */
export function Quay({ state, glow }: { state: React.RefObject<CollectionState>; glow: THREE.Texture }) {
  const group = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    if (group.current) group.current.visible = camera.position.y < cloudTop;
  });
  const { boards, piles, lampPosts, channel } = useMemo(() => {
    const boards: { x: number; z: number; width: number; tone: number }[] = [];
    for (let z = 12.3; z < 40; z += 0.6) if (z < gap.z0 - 0.1 || z > gap.z1 + 0.1) boards.push({ x: jettyX, z, width: 3.1, tone: (Math.sin(z * 41) + 1) / 2 });
    const piles: [number, number, number, number][] = [];
    [12, 17, gap.z0 - 0.3, gap.z1 + 0.3, 29, 34.5, 39.5].forEach((z) => [8.1, 10.9].forEach((x) => piles.push([x, z, -5, 0.55])));
    for (let z = -11; z <= 11; z += 5.5) [-10.8, 11.8].forEach((x) => piles.push([x, z, -5, 0.5]));
    [5.4, 13.6].forEach((x) => [40.6, 47.4].forEach((z) => piles.push([x, z, -5, 0])));
    const lampPosts: [number, number, number, number][] = [
      [11.1, 13, 0, 3.4],
      [7.9, 21.2, 0, 3.4],
      [11.1, 31, 0, 3.4],
      [-10.6, -11.5, 0, 3.4],
      [11.6, -11.5, 0, 3.4]
    ];
    const channel: [number, number, number, number][] = gates.flatMap(({ x, z }) =>
      [-1, 1].map((side) => [x + side * gateHalfWidth, z, -6, 11] as [number, number, number, number])
    );
    return { boards, piles, lampPosts, channel };
  }, []);
  const planks = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const matrix = new THREE.Matrix4();
    const colour = new THREE.Color();
    boards.forEach(({ x, z, width, tone }, index) => {
      matrix.makeScale(width, 0.07, 0.54).setPosition(x, 0.0, z);
      planks.current?.setMatrixAt(index, matrix);
      planks.current?.setColorAt(index, colour.set("#6a5f53").multiplyScalar(0.75 + tone * 0.5));
    });
    if (planks.current?.instanceColor) planks.current.instanceColor.needsUpdate = true;
    if (planks.current) planks.current.instanceMatrix.needsUpdate = true;
  }, [boards]);

  return (
    <group ref={group}>
      <Flats />
      <Birds state={state} />
      {solids
        .filter(({ look }) => look !== "unseen")
        .map(({ id, look, min, max }) => (
          <mesh
            key={id}
            position={[(min[0] + max[0]) / 2, (min[1] + max[1]) / 2 - (id.startsWith("jetty") ? 0.04 : 0), (min[2] + max[2]) / 2]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[max[0] - min[0], max[1] - min[1], max[2] - min[2]]} />
            <meshStandardMaterial color={colours[look]} roughness={0.9} />
          </mesh>
        ))}
      <instancedMesh ref={planks} args={[undefined, undefined, boards.length]} receiveShadow frustumCulled={false}>
        <boxGeometry />
        <meshStandardMaterial roughness={0.95} />
      </instancedMesh>
      {[gap.z0 - 0.12, gap.z1 + 0.12].map((z) => (
        <mesh key={z} position={[jettyX, 0.045, z]}>
          <boxGeometry args={[3.1, 0.03, 0.2]} />
          <meshStandardMaterial color="#e0762c" roughness={0.8} />
        </mesh>
      ))}
      <mesh position={[0, 0.02, 0]} rotation-x={-Math.PI / 2} receiveShadow>
        <ringGeometry args={[8.4, 8.8, 48]} />
        <meshStandardMaterial color="#d9cfb8" roughness={0.9} />
      </mesh>
      <Poles places={piles} radius={0.16} colour="#4a4038" />
      <Poles places={lampPosts} radius={0.06} colour="#39423f" />
      <Poles places={channel} radius={0.28} colour="#3a332d" />
      {lampPosts.map(([x, z]) => (
        <Glow key={`${x},${z}`} position={[x, 3.45, z]} map={glow} size={1.5} />
      ))}
      {channel.map(([x, z]) => (
        <group key={`${x},${z}`} position={[x, 11.4, z]}>
          <mesh>
            <sphereGeometry args={[0.75, 12, 8]} />
            <meshBasicMaterial color="#ffc37a" toneMapped={false} />
          </mesh>
          <Glow position={[0, 0, 0]} map={glow} size={13} />
        </group>
      ))}
      <pointLight position={[9.5, 2.9, 43.5]} color="#ffb870" intensity={26} distance={11} />
      <Glow position={[9.5, 3.2, 43.5]} map={glow} size={0.9} />
      <Mailbag state={state} />
    </group>
  );
}
