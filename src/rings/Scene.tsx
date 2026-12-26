import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Part } from "../mission/pile";
import { wornMetal } from "../mission/wornMetal";
import { chunksAround, lamps, moonlet, relay } from "./path";
import { buildRelay, crust, hoopLamp, hoopLamps, lastLamp } from "./relayParts";
import { relayAwake, toneEvery, toneOffset, toneWindow, type RingsState } from "./rings";
import { homeShare, skyUniforms, sunWay } from "./sky";

type StateRef = React.RefObject<RingsState>;

/** A lump of ice: a ball with dents and flat breaks. */
function makeLump(seed: number, detail: number, dents = 9) {
  const geometry = new THREE.IcosahedronGeometry(1, detail);
  geometry.deleteAttribute("normal");
  geometry.deleteAttribute("uv");
  const joined = mergeVertices(geometry, 1e-4);
  const points = joined.getAttribute("position");
  const pick = (salt: number) => Math.abs(Math.sin(seed * 91.7 + salt * 47.3) * 43758.5453) % 1;
  const breaks = Array.from({ length: dents }, (_, index) => ({
    way: new THREE.Vector3(pick(index) - 0.5, pick(index + 40) - 0.5, pick(index + 80) - 0.5).normalize(),
    at: 0.68 + pick(index + 120) * 0.24
  }));
  const at = new THREE.Vector3();
  const stretch = [0.85 + pick(200) * 0.4, 0.75 + pick(201) * 0.3, 0.9 + pick(202) * 0.3];
  for (let index = 0; index < points.count; index += 1) {
    at.fromBufferAttribute(points, index).normalize();
    let size = 1 + 0.07 * Math.sin(at.x * 5 + seed) * Math.sin(at.y * 4.3) + 0.045 * Math.sin(at.z * 9 + at.x * 7);
    breaks.forEach(({ way, at: cut }) => {
      const facing = at.dot(way);
      if (facing > 0.2) size = Math.min(size, (cut / facing) * 0.75 + size * 0.25);
    });
    points.setXYZ(index, at.x * size * stretch[0], at.y * size * stretch[1], at.z * size * stretch[2]);
  }
  joined.computeVertexNormals();
  return joined;
}

/** The small moon: worn round, cratered, and with a ridge of ring ice that has settled along its middle. */
function makeMoon() {
  const joined = mergeVertices(new THREE.IcosahedronGeometry(1, 48).deleteAttribute("normal").deleteAttribute("uv"), 1e-4);
  const points = joined.getAttribute("position");
  const pick = (salt: number) => Math.abs(Math.sin(salt * 47.3 + 5.1) * 43758.5453) % 1;
  const craters = Array.from({ length: 70 }, (_, index) => ({
    way: new THREE.Vector3(pick(index) - 0.5, (pick(index + 100) - 0.5) * 0.9, pick(index + 200) - 0.5).normalize(),
    wide: 0.04 + 0.3 * pick(index + 300) ** 4
  }));
  const at = new THREE.Vector3();
  const { smoothstep } = THREE.MathUtils;
  for (let index = 0; index < points.count; index += 1) {
    at.fromBufferAttribute(points, index).normalize();
    let size = 0.9 + 0.05 * Math.sin(at.x * 3.1 + 1) * Math.sin(at.z * 2.7) + 0.02 * Math.sin(at.x * 9 + at.y * 7) + 0.012 * Math.sin(at.z * 17 + at.y * 13);
    craters.forEach(({ way, wide }) => {
      const far = Math.acos(Math.min(1, at.dot(way))) / wide;
      if (far > 1.7) return;
      // A bowl, a raised rim, and a slope back down to the ground.
      size += wide * (far < 1 ? -0.3 + 0.38 * far * far : 0.08 * smoothstep(1.7 - far, 0, 0.7));
    });
    size += 0.11 * Math.exp(-((at.y / 0.15) ** 2)) * (0.85 + 0.15 * Math.sin(Math.atan2(at.z, at.x) * 7));
    points.setXYZ(index, at.x * size, at.y * size * 0.84, at.z * size);
  }
  joined.computeVertexNormals();
  return joined;
}

/** Dirty water ice: pale, frosted, with darker dust in the hollows. Light comes a little way through it. */
function makeIce(scale: number, large = false) {
  const material = new THREE.MeshStandardMaterial({ color: "#efece6", roughness: 0.72 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.globe = skyUniforms.globe;
    shader.uniforms.sunWay = { value: sunWay };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 spot;\nvarying vec3 side;\nvarying vec3 worldSide;\nvarying vec3 there;\nvarying mat3 normalMatrix_;")
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `#include <begin_vertex>
        spot = position;
        side = normal;
        mat4 whole = modelMatrix;
        #ifdef USE_INSTANCING
          whole = modelMatrix * instanceMatrix;
          spot += instanceMatrix[3].xyz * 0.013;
        #endif
        normalMatrix_ = mat3(viewMatrix) * mat3(whole) / length(whole[0].xyz);
        worldSide = normalize(mat3(whole) * normal);
        there = (whole * vec4(position, 1.0)).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 spot;\nvarying vec3 side;\nvarying vec3 worldSide;\nvarying vec3 there;\nvarying mat3 normalMatrix_;\nuniform sampler2D globe;\nuniform vec3 sunWay;\nfloat frost = 0.0;")
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        {
          vec3 weight = pow(abs(side), vec3(3.0));
          weight /= weight.x + weight.y + weight.z;
          vec3 p = spot * ${scale.toFixed(2)};
          float broad = texture2D(globe, p.zy * 0.21).g * weight.x + texture2D(globe, p.xz * 0.21).g * weight.y + texture2D(globe, p.xy * 0.21).g * weight.z;
          float fine = texture2D(globe, p.zy * 0.83).b * weight.x + texture2D(globe, p.xz * 0.83).b * weight.y + texture2D(globe, p.xy * 0.83).b * weight.z;
          frost = broad * 0.6 + fine * 0.4;
          diffuseColor.rgb *= mix(vec3(0.6, 0.55, 0.5), vec3(1.0, 1.02, 1.05), smoothstep(0.3, 0.56, frost));
          diffuseColor.rgb *= 0.8 + 0.5 * fine;${
            large
              ? `
          float grit = texture2D(globe, p.zy * 3.7).b * weight.x + texture2D(globe, p.xz * 3.7).b * weight.y + texture2D(globe, p.xy * 3.7).b * weight.z;
          diffuseColor.rgb = mix(vec3(0.72, 0.69, 0.65), diffuseColor.rgb, 0.45) * (0.62 + 0.76 * grit);`
              : ""
          }
        }`
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
        {
          // Small bumps from the same pattern, seen from three sides. The slope is read from the picture itself, so it stays smooth.
          vec3 p = spot * ${scale.toFixed(2)};
          vec3 slope = vec3(0.0);
          for (int layer = 0; layer < ${large ? 3 : 2}; layer += 1) {
            float size = layer == 0 ? 0.21 : layer == 1 ? 0.66 : 2.6;
            float step_ = layer == 0 ? 0.012 : 0.008;
            vec4 mid = vec4(texture2D(globe, p.zy * size).g, texture2D(globe, p.xz * size).g, texture2D(globe, p.xy * size).g, 0.0);
            vec3 w = abs(side);
            slope.z += (texture2D(globe, p.zy * size + vec2(step_, 0.0)).g - mid.x) * w.x;
            slope.y += (texture2D(globe, p.zy * size + vec2(0.0, step_)).g - mid.x) * w.x;
            slope.x += (texture2D(globe, p.xz * size + vec2(step_, 0.0)).g - mid.y) * w.y;
            slope.z += (texture2D(globe, p.xz * size + vec2(0.0, step_)).g - mid.y) * w.y;
            slope.x += (texture2D(globe, p.xy * size + vec2(step_, 0.0)).g - mid.z) * w.z;
            slope.y += (texture2D(globe, p.xy * size + vec2(0.0, step_)).g - mid.z) * w.z;
          }
          normal = normalize(normal - normalMatrix_ * slope * 5.0);
        }`
      )
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
        {
          // Thin edges between the eye and the sun glow.
          vec3 eye = normalize(there - cameraPosition);
          float rim = pow(1.0 - abs(dot(normalize(worldSide), eye)), 1.6);
          totalEmissiveRadiance += vec3(0.7, 0.8, 0.9) * diffuseColor.rgb * rim * smoothstep(-0.5, 0.35, dot(worldSide, sunWay)) * pow(max(dot(eye, sunWay), 0.0), 2.0) * 0.55;
        }`
      );
  };
  return material;
}

const reach = 1700;
const most = 700;
const kinds = 4;

/** Every piece of ice near the ship. */
export function Ice({ state }: { state: StateRef }) {
  const made = useMemo(() => {
    const material = makeIce(1);
    const meshes = Array.from({ length: kinds }, (_, index) => {
      const mesh = new THREE.InstancedMesh(makeLump(index + 1, index === 0 ? 9 : 3), material, most);
      mesh.frustumCulled = false;
      mesh.count = 0;
      return mesh;
    });
    const group = new THREE.Group();
    group.add(...meshes);
    return { group, meshes, material, last: { x: Infinity, z: Infinity }, matrix: new THREE.Matrix4(), turn: new THREE.Quaternion(), lean: new THREE.Euler(), at: new THREE.Vector3(), size: new THREE.Vector3() };
  }, []);
  useEffect(
    () => () => {
      made.meshes.forEach((mesh) => {
        mesh.geometry.dispose();
        mesh.dispose();
      });
      made.material.dispose();
    },
    [made]
  );
  useFrame(() => {
    const { ship } = state.current;
    const { group, meshes, last, matrix, turn, lean, at, size } = made;
    group.visible = homeShare(state.current) === 1 && ship.y < 3200;
    if (!group.visible) return;
    if (Math.hypot(ship.x - last.x, ship.z - last.z) > 45) {
      Object.assign(last, { x: ship.x, z: ship.z });
      meshes.forEach((mesh) => (mesh.count = 0));
      chunksAround(ship.x, ship.z, reach).forEach((chunk) => {
        const far = Math.hypot(chunk.x - ship.x, chunk.z - ship.z);
        const shown = 1 - THREE.MathUtils.smoothstep(far, reach * 0.82, reach);
        // The biggest pieces get the finest shape.
        const mesh = meshes[chunk.size > 17 ? 0 : 1 + (Math.floor(chunk.own * 97) % (kinds - 1))];
        if (shown <= 0 || mesh.count >= most) return;
        lean.set(chunk.own * 40, chunk.own * 91, chunk.own * 17);
        matrix.compose(at.set(chunk.x - ship.x, chunk.y, chunk.z - ship.z), turn.setFromEuler(lean), size.setScalar(chunk.size * shown));
        mesh.setMatrixAt(mesh.count, matrix);
        mesh.count += 1;
      });
      meshes.forEach((mesh) => (mesh.instanceMatrix.needsUpdate = true));
    }
    // The whole field slides past the ship, which stays in the middle of the picture.
    group.position.set(last.x - ship.x, -ship.y, last.z - ship.z);
  });
  return <primitive object={made.group} />;
}

const grains = 3400;
const room = 460;

/** Fine ice that glitters close by, so even a slow drift can be seen. */
export function Grains({ state }: { state: StateRef }) {
  const { points, uniforms } = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(Float32Array.from({ length: grains * 3 }, () => Math.random()), 3));
    const values = { ship: { value: new THREE.Vector3() }, height: { value: 0 }, time: skyUniforms.time, sun: skyUniforms.sun, tall: { value: 900 } };
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: values,
      vertexShader: /* glsl */ `
        uniform vec3 ship, sun;
        uniform float height, time, tall;
        varying float shade;
        void main() {
          vec3 near = mod(position * ${room.toFixed(1)} - ship, ${room.toFixed(1)}) - ${(room / 2).toFixed(1)};
          float far = length(near);
          float layer = 1.0 - smoothstep(60.0, 130.0, abs(near.y + height));
          float flash = pow(0.5 + 0.5 * sin(time * (0.6 + position.x * 2.0) + position.z * 90.0), 12.0);
          float towardSun = pow(max(dot(near / max(far, 0.1), sun), 0.0), 4.0);
          shade = layer * smoothstep(${(room / 2).toFixed(1)}, 90.0, far) * smoothstep(5.0, 22.0, far) * (0.28 + 1.1 * flash + 1.2 * towardSun);
          gl_Position = projectionMatrix * viewMatrix * vec4(near, 1.0);
          gl_PointSize = clamp(tall * 0.42 * (0.3 + position.y * 0.8) / gl_Position.w, 1.0, 9.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float shade;
        void main() {
          float round_ = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4(vec3(0.94, 0.9, 0.84), round_ * shade);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });
    const made = new THREE.Points(geometry, material);
    made.frustumCulled = false;
    made.renderOrder = 3;
    return { points: made, uniforms: values };
  }, []);
  useFrame(({ gl }) => {
    const { ship } = state.current;
    points.visible = homeShare(state.current) === 1 && Math.abs(ship.y) < 420;
    uniforms.ship.value.set(ship.x % room, ship.y % room, ship.z % room);
    uniforms.height.value = ship.y;
    uniforms.tall.value = gl.domElement.height;
  });
  return <primitive object={points} />;
}

/** A soft round glow for lamps. */
export function makeGlow() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1)
    for (let x = 0; x < size; x += 1) {
      const far = Math.min(1, Math.hypot(x - 31.5, y - 31.5) / 31.5);
      const value = 255 * Math.min(1, (1 - far) ** 3 * 0.75 + Math.max(0, 1 - far * 6) * 1.2);
      data.set([value, value, value, 255], (y * size + x) * 4);
    }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const makeMaterials = (): Partial<Record<Part, THREE.Material>> => ({
  fitting: wornMetal({ paint: "#d9cfb6", rust: 0.12, wet: 0.1, dry: true }),
  door: wornMetal({ paint: "#c4552b", rust: 0.16, wet: 0.1, dry: true }),
  room: wornMetal({ paint: "#7c93a0", rust: 0.16, plates: [2.2, 2.6], wet: 0.1, dry: true }),
  machine: wornMetal({ paint: "#4d5f69", rust: 0.2, wet: 0.1, dry: true }),
  rail: wornMetal({ paint: "#c4552b", rust: 0.18, wet: 0.1, dry: true }),
  steel: wornMetal({ paint: "#79807f", rust: 0.2, wet: 0.2, dry: true, metalness: 0.45 }),
  dark: new THREE.MeshStandardMaterial({ color: "#101214", roughness: 0.9 })
});

/** Relay Three beside its small moon, and the lamps that lead away from it. */
export function Relay({ state }: { state: StateRef }) {
  const made = useMemo(() => {
    const group = new THREE.Group();
    const materials = makeMaterials();
    const station = new THREE.Group();
    buildRelay().forEach(({ part, geometry }) => station.add(new THREE.Mesh(geometry, materials[part])));
    station.scale.setScalar(1.15);
    const iceMaterial = makeIce(1.4);
    const shape = makeLump(5, 2);
    const pieces = crust.map(({ place, size }) => {
      const mesh = new THREE.Mesh(shape, iceMaterial);
      mesh.position.set(...place);
      mesh.scale.setScalar(size);
      station.add(mesh);
      return mesh;
    });
    const glow = makeGlow();
    const lamp = (colour: string, size: number, into: THREE.Object3D) => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: colour, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      sprite.scale.setScalar(size);
      into.add(sprite);
      return sprite;
    };
    const wheel = Array.from({ length: hoopLamps }, (_, index) => {
      const sprite = lamp("#ffc27a", 9, station);
      sprite.position.set(...hoopLamp(index));
      return sprite;
    });
    const top = lamp("#ff9a4d", 16, station);
    top.position.set(...lastLamp);
    const shine = new THREE.PointLight("#ffd3a0", 0, 170);
    shine.position.set(0, 6, 14);
    station.add(shine);
    station.position.set(relay.x, relay.y, relay.z);
    group.add(station);

    const moon = new THREE.Mesh(makeMoon(), makeIce(9, true));
    moon.scale.setScalar(moonlet.size);
    moon.position.set(moonlet.x, moonlet.y, moonlet.z);
    group.add(moon);

    const path = lamps.map(({ x, y, z }) => {
      const sprite = lamp("#ffb066", 60, group);
      sprite.position.set(x, y, z);
      return sprite;
    });
    return { group, station, pieces, wheel, top, shine, path, warm: 0, at: new THREE.Vector3() };
  }, []);
  useEffect(
    () => () => {
      made.group.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.geometry.dispose();
          (node.material as THREE.Material).dispose();
        } else if (node instanceof THREE.Sprite) node.material.dispose();
      });
    },
    [made]
  );
  useFrame((_, rawDt) => {
    const now = state.current;
    const dt = Math.min(rawDt, 0.1);
    const { group, station, pieces, wheel, top, shine, path, at } = made;
    group.visible = homeShare(now) === 1;
    if (!group.visible) return;
    const { ship, elapsed, lent, lit, phase } = now;
    group.position.set(-ship.x, -ship.y, -ship.z);
    const awake = relayAwake(now);
    made.warm = awake ? made.warm + dt : 0;
    station.rotation.y = 0.35 + Math.sin(elapsed * 0.05) * 0.06;
    pieces.forEach((mesh, index) => {
      const { place, way, own } = crust[index];
      const loose = Math.max(0, made.warm - own * 3);
      mesh.position.set(place[0] + way[0] * loose * 3, place[1] + way[1] * loose * 3, place[2] + way[2] * loose * 3);
      mesh.rotation.set(own * 9 + loose * way[0], own * 5 + loose * 0.7, own * 7);
      mesh.visible = loose < 14;
    });
    // Its one lamp beats with the tone. The wheel fills up as the power comes in.
    const beat = Math.exp(-(elapsed % toneEvery) * 2.4);
    top.material.opacity = awake ? 1 : 0.18 + 0.82 * beat;
    top.scale.setScalar(awake ? 24 : 12 + 9 * beat);
    wheel.forEach((sprite, index) => {
      const on = awake ? 1 : THREE.MathUtils.clamp(lent * hoopLamps - index, 0, 1);
      sprite.material.opacity = on * (0.92 + 0.08 * Math.sin(elapsed * 9 + index * 2));
      sprite.visible = on > 0.01;
    });
    shine.intensity = (awake ? 1 : lent * 0.8) * 3000 + beat * 260;
    path.forEach((sprite, index) => {
      const on = index < lit;
      sprite.visible = on && phase === "climb";
      if (!on) return;
      // Far lamps are drawn larger than they are, or they would be lost among the stars. A slow wave runs up the line.
      at.copy(sprite.position).add(group.position);
      const wave = 0.65 + 0.35 * Math.sin(elapsed * 3.2 - index * 0.75);
      sprite.scale.setScalar(34 + at.length() * 0.028);
      sprite.material.opacity = wave;
    });
  });
  return <primitive object={made.group} />;
}

/** The thin circle round the ship: ragged while the ship is loud, and brightest on the side the tone comes from. */
export function ListeningCircle({ state }: { state: StateRef }) {
  const { mesh, uniforms } = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const values = { shown: { value: 0 }, noise: { value: 0 }, since: { value: 0 }, time: skyUniforms.time, side: { value: 0 }, clear: { value: 0 }, picture: { value: new THREE.Vector2(1, 1) } };
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      uniforms: values,
      vertexShader: `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float shown, noise, since, time, side, clear;
        uniform vec2 picture;
        float hash(float x) { return fract(sin(x * 127.1) * 43758.5453); }
        float rough(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)) - 0.5; }
        void main() {
          vec2 at = (gl_FragCoord.xy - picture * vec2(0.5, 0.53)) / picture.y;
          float far = length(at);
          if (abs(far - 0.27) > 0.075) discard;
          float angle = atan(at.y, at.x);
          float off = abs(mod(angle - side + 3.14159, 6.28318) - 3.14159);
          float beat = exp(-since * 1.7);
          // Loud: the line shakes all the way round.
          float place = angle / 6.28318 + 0.5;
          float shake = (rough(place * 90.0 + floor(time * 24.0) * 13.0) + rough(place * 210.0 + floor(time * 24.0) * 7.0)) * 0.045 * noise;
          float towards_ = mix(exp(-off * off * 2.6), 1.0, clear);
          // Each tone lifts the line where it comes in.
          float lift = 0.012 * beat * towards_ * (1.0 - noise);
          float wide = 0.0016 + 0.0022 * towards_ * (1.0 - noise);
          float line = smoothstep(wide + 1.5 / picture.y, wide, abs(far - 0.27 - shake - lift));
          float glow = exp(-abs(far - 0.27 - lift) * 70.0) * towards_ * beat * (1.0 - noise);
          float bright = mix(0.16 + (0.3 + 0.7 * beat) * towards_, 0.42, noise);
          vec3 colour = mix(mix(vec3(0.72, 0.84, 0.84), vec3(1.0, 0.76, 0.42), towards_), vec3(1.0, 0.46, 0.26), noise);
          gl_FragColor = vec4(colour, shown * max(line * bright, glow * 0.34));
          #include <colorspace_fragment>
        }
      `
    });
    const made = new THREE.Mesh(geometry, material);
    made.frustumCulled = false;
    made.renderOrder = 10;
    return { mesh: made, uniforms: values };
  }, []);
  useFrame(({ gl }, rawDt) => {
    const now = state.current;
    const listening = now.phase === "drift" && now.phaseTime > 2;
    uniforms.shown.value += ((listening ? 1 : 0) - uniforms.shown.value) * (1 - Math.exp(-Math.min(rawDt, 0.1) * 2.5));
    mesh.visible = uniforms.shown.value > 0.01;
    if (!mesh.visible) return;
    uniforms.noise.value = now.noise;
    uniforms.since.value = now.elapsed % toneEvery;
    if (now.phase === "drift") {
      const off = toneOffset(now);
      const wide = Math.hypot(off.yaw, off.pitch);
      uniforms.side.value = Math.atan2(off.pitch, -off.yaw);
      uniforms.clear.value = 1 - THREE.MathUtils.smoothstep(wide, toneWindow * 0.75, 0.5);
    }
    gl.getDrawingBufferSize(uniforms.picture.value);
  });
  return <primitive object={mesh} />;
}

