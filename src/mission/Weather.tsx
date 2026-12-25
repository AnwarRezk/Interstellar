import { useFrame } from "@react-three/fiber";
import { Suspense, useMemo, useRef } from "react";
import * as THREE from "three";
import { airShader, airUniforms, noiseShader } from "./atmosphere";
import { Sky } from "./Sky";
import { hall } from "./level";

/** Lamps near enough to the water to leave light on it. */
const seaLamps = [new THREE.Vector3(-26.6, 3.4, -2.2), new THREE.Vector3(-8.4, 3.2, 1.9), new THREE.Vector3(-1, 16.4, 1.7)];

// Each wave is pushed up into a peak, the way wind does it: long flat troughs and short sharp crests.
const waves = /* glsl */ `
  uniform float time;
  void addWave(vec2 p, vec2 way, float length_, float height, float speed, inout float rise, inout vec2 slope) {
    float k = 6.2831853 / length_;
    float angle = dot(p, way) * k + time * speed * k;
    float peak = exp(sin(angle) - 1.0);
    rise += height * (peak - 0.45);
    slope += height * peak * cos(angle) * k * way;
  }
  void swell(vec2 p, out float rise, out vec2 slope) {
    rise = 0.0;
    slope = vec2(0.0);
    addWave(p, vec2(0.89, 0.45), 118.0, 3.1, 9.0, rise, slope);
    addWave(p, vec2(0.55, 0.83), 71.0, 1.9, 7.4, rise, slope);
    addWave(p, vec2(0.98, -0.18), 43.0, 1.0, 6.1, rise, slope);
    addWave(p, vec2(0.28, 0.96), 27.0, 0.55, 4.9, rise, slope);
  }
  void chop(vec2 p, inout float rise, inout vec2 slope) {
    addWave(p, vec2(0.76, 0.65), 13.0, 0.3, 3.7, rise, slope);
    addWave(p, vec2(0.99, 0.12), 8.3, 0.2, 3.1, rise, slope);
    addWave(p, vec2(0.31, 0.95), 5.7, 0.13, 2.6, rise, slope);
    addWave(p, vec2(0.6, -0.8), 3.9, 0.08, 2.2, rise, slope);
  }
  // Calm the water around the station so it never cuts through the deck.
  float openSea(vec2 p) { return mix(0.15, 1.0, smoothstep(30.0, 100.0, length(p - vec2(-14.0, 0.0)))); }
`;

const seaVertex = /* glsl */ `
  ${waves}
  varying vec3 place;
  void main() {
    vec4 flat_ = modelMatrix * vec4(position, 1.0);
    float rise;
    vec2 slope;
    swell(flat_.xz, rise, slope);
    flat_.y += rise * openSea(flat_.xz);
    place = flat_.xyz;
    gl_Position = projectionMatrix * viewMatrix * flat_;
  }
`;

const seaFragment = /* glsl */ `
  #define OCTAVES 4
  uniform float fogDensity;
  uniform vec4 dry;
  uniform vec3 lamps[3];
  varying vec3 place;
  ${noiseShader}
  ${waves}
  ${airShader.replace("uniform float time;", "")}
  void main() {
    if (place.x > dry.x && place.x < dry.y && place.z > dry.z && place.z < dry.w) discard;
    vec2 p = place.xz;
    vec3 toEye = cameraPosition - place;
    float away = length(toEye);
    toEye /= away;
    float open_ = openSea(p);
    float rise, small = 0.0;
    vec2 slope, ripple = vec2(0.0);
    swell(p, rise, slope);
    slope *= open_;
    chop(p, small, ripple);
    // Wind-roughened skin, faded out before it turns to shimmer in the distance.
    float near = 1.0 - smoothstep(30.0, 260.0, away);
    float skin = fbm(p * 1.3 + time * vec2(0.5, 0.7));
    ripple += (vec2(fbm(p * 2.1 + time * 0.8), fbm(p * 2.1 + 9.0 - time * 0.7)) - 0.47) * 1.1 * near;
    slope += ripple * mix(0.45, 0.8, open_) * mix(0.35, 1.0, near);
    vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));

    float facing = max(dot(normal, toEye), 0.02);
    float mirror = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
    vec3 bounce = reflect(-toEye, normal);
    bounce.y = abs(bounce.y);
    vec3 colour = mix(vec3(0.004, 0.014, 0.018), airColour(normalize(bounce)), mirror * 0.9);

    // Light coming through the thin tops of the waves.
    float crest = smoothstep(0.6, 2.6, rise * open_);
    colour += vec3(0.02, 0.085, 0.08) * crest * (0.4 + facing);

    // The path of light from Gargantua, and from the station's lamps.
    float path = pow(max(dot(bounce, normalize(holeWay + vec3(0.0, 0.05, 0.0))), 0.0), 26.0);
    colour += vec3(1.0, 0.68, 0.42) * clearing * path * 1.1;
    for (int i = 0; i < 3; i++) {
      vec3 toLamp = lamps[i] - place;
      float reach = length(toLamp);
      float glint = pow(max(dot(bounce, toLamp / reach), 0.0), 34.0);
      colour += vec3(1.0, 0.48, 0.14) * (glint * 26.0 + max(dot(normal, toLamp / reach), 0.0) * 0.25) / (reach * reach * 0.12 + 14.0);
    }

    // Foam: torn streaks down the wind, white caps on the crests, and a churned ring around the hull.
    vec2 drift = p + vec2(fbm(p * 0.5), fbm(p * 0.5 + 5.0)) * 1.6 - time * vec2(0.18, 0.11);
    float web = smoothstep(0.8, 0.97, 1.0 - abs(2.0 * fbm(drift * 0.85) - 0.94)) * mix(0.6, 1.0, skin);
    float lace = fbm(vec2(dot(p, vec2(0.85, 0.53)) * 0.22, dot(p, vec2(-0.53, 0.85)) * 0.75) + time * 0.12);
    float caps = smoothstep(1.5, 2.9, rise + small * 1.6 + (lace - 0.5) * 3.4) * open_;
    float streaks = smoothstep(0.5, 0.75, lace) * mix(0.16, 0.6 * web, near);
    vec2 pad = abs(p - vec2(-34.0, 0.0)) - vec2(7.6, 7.6);
    vec2 deck = abs(p - vec2(3.0, 0.0)) - vec2(11.4, 9.4);
    float hull = min(length(max(pad, 0.0)), length(max(deck, 0.0)));
    float wash = smoothstep(3.4, 0.0, hull + (skin - 0.5) * 4.0 + sin(time * 1.1) * 0.5) * (0.25 + 0.75 * web);
    float foam = clamp(caps + streaks + wash, 0.0, 1.0) * mix(0.85, 0.45 + 0.75 * web, near);
    vec3 foamLight = air * 2.1 + ember * clearing * 0.12 + vec3(0.3) * flash;
    for (int i = 0; i < 2; i++) {
      float reach = length(lamps[i] - place);
      foamLight += vec3(1.0, 0.5, 0.18) * 3.0 / (reach * reach + 10.0);
    }
    colour = mix(colour, foamLight, foam * 0.8);

    float fog = 1.0 - exp(-fogDensity * fogDensity * away * away);
    colour = mix(colour, airColour(vec3(-toEye.x, 0.0, -toEye.z)), fog);
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const rainVertex = /* glsl */ `
  uniform float time;
  uniform vec3 eye;
  uniform vec2 wind;
  attribute float tail;
  varying float shade;
  const vec3 size = vec3(44.0, 28.0, 44.0);
  void main() {
    vec3 fall = vec3(wind.x, -26.0, wind.y);
    vec3 drop = position * size + fall * time;
    drop = mod(drop - eye + size * 0.5, size) - size * 0.5 + eye;
    drop -= fall * tail * 0.028;
    shade = 1.0 - tail;
    gl_Position = projectionMatrix * viewMatrix * vec4(drop, 1.0);
  }
`;

const rainFragment = /* glsl */ `
  varying float shade;
  void main() {
    gl_FragColor = vec4(0.62, 0.72, 0.78, 0.05 + shade * 0.22);
  }
`;

/** A disc of water with small cells close by and large ones far away, reaching the horizon. */
function makeSea() {
  const rings = 150;
  const spokes = 144;
  const positions = new Float32Array((rings + 1) * spokes * 3);
  const faces: number[] = [];
  for (let ring = 0; ring <= rings; ring += 1) {
    const share = ring / rings;
    const radius = 1 + 90 * share + 2400 * share ** 4;
    for (let spoke = 0; spoke < spokes; spoke += 1) {
      const angle = (spoke / spokes) * Math.PI * 2;
      positions.set([Math.cos(angle) * radius, 0, Math.sin(angle) * radius], (ring * spokes + spoke) * 3);
      if (ring === rings) continue;
      const next = (spoke + 1) % spokes;
      const a = ring * spokes + spoke;
      const b = ring * spokes + next;
      faces.push(a, b, a + spokes, b, b + spokes, a + spokes);
    }
  }
  for (let spoke = 1; spoke < spokes - 1; spoke += 1) faces.push(0, spoke + 1, spoke);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(faces);
  return geometry;
}

export interface WeatherFrame {
  time: number;
  seaLevel: number;
  fogDensity: number;
  /** 0 in full storm, 1 when the clouds have parted. */
  clearing: number;
  flash: number;
  raining: boolean;
  windX: number;
  windZ: number;
  tiltX: number;
  tiltZ: number;
}

export function Weather({ frame }: { frame: React.RefObject<WeatherFrame> }) {
  const sea = useRef<THREE.Mesh>(null);
  const rain = useRef<THREE.LineSegments>(null);
  const seaMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: seaVertex,
        fragmentShader: seaFragment,
        uniforms: {
          ...airUniforms,
          lamps: { value: seaLamps },
          fogDensity: { value: 0.004 },
          dry: { value: new THREE.Vector4(hall.x0 - 0.2, hall.x1 + 0.2, hall.z0 - 0.2, hall.z1 + 0.2) }
        }
      }),
    []
  );
  const seaGeometry = useMemo(() => makeSea(), []);
  const rainGeometry = useMemo(() => {
    const count = 1100;
    const positions = new Float32Array(count * 6);
    const tails = new Float32Array(count * 2);
    for (let index = 0; index < count; index += 1) {
      const drop = [Math.random(), Math.random(), Math.random()];
      positions.set([...drop, ...drop], index * 6);
      tails[index * 2 + 1] = 1;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("tail", new THREE.BufferAttribute(tails, 1));
    return geometry;
  }, []);
  const rainMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: rainVertex,
        fragmentShader: rainFragment,
        transparent: true,
        depthWrite: false,
        uniforms: { time: { value: 0 }, eye: { value: new THREE.Vector3() }, wind: { value: new THREE.Vector2() } }
      }),
    []
  );

  useFrame(({ camera }) => {
    const now = frame.current;
    airUniforms.time.value = now.time;
    airUniforms.clearing.value = now.clearing;
    airUniforms.flash.value = now.flash;
    if (sea.current) {
      // Follow the camera in whole steps so the waves do not swim.
      sea.current.position.set(Math.round(camera.position.x / 2) * 2, now.seaLevel, Math.round(camera.position.z / 2) * 2);
      sea.current.rotation.set(now.tiltX, 0, now.tiltZ);
      seaMaterial.uniforms.fogDensity.value = now.fogDensity;
    }
    if (rain.current) {
      rain.current.visible = now.raining;
      rainMaterial.uniforms.time.value = now.time;
      rainMaterial.uniforms.eye.value.copy(camera.position);
      rainMaterial.uniforms.wind.value.set(5 + now.windX * 6, 7 + now.windZ * 6);
    }
  });

  return (
    <>
      <Suspense fallback={null}>
        <Sky />
      </Suspense>
      <mesh ref={sea} geometry={seaGeometry} material={seaMaterial} frustumCulled={false} />
      <lineSegments ref={rain} geometry={rainGeometry} material={rainMaterial} frustumCulled={false} />
    </>
  );
}
