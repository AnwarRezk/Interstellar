import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { hall } from "./level";

export const stormColour = new THREE.Color("#27323a");

const seaVertex = /* glsl */ `
  uniform float time;
  varying vec3 place;
  varying float crest;
  varying float away;
  float swell(vec2 p) {
    return sin(p.x * 0.045 + time * 0.9) * 0.9 + sin(p.y * 0.06 - time * 0.7 + p.x * 0.02) * 0.7
      + sin((p.x + p.y) * 0.13 + time * 1.7) * 0.22;
  }
  void main() {
    vec4 flat_ = modelMatrix * vec4(position, 1.0);
    // Calm the water around the station so it never cuts through the deck.
    float calm = smoothstep(18.0, 140.0, length(flat_.xz - vec2(-14.0, 0.0)));
    crest = swell(flat_.xz);
    flat_.y += crest * mix(0.14, 3.2, calm);
    place = flat_.xyz;
    vec4 seen = viewMatrix * flat_;
    away = length(seen.xyz);
    gl_Position = projectionMatrix * seen;
  }
`;

const seaFragment = /* glsl */ `
  uniform vec3 fogColour;
  uniform float fogDensity;
  uniform vec4 dry;
  varying vec3 place;
  varying float crest;
  varying float away;
  void main() {
    if (place.x > dry.x && place.x < dry.y && place.z > dry.z && place.z < dry.w) discard;
    vec3 normal = normalize(cross(dFdx(place), dFdy(place)));
    float light = 0.5 + 0.5 * dot(normal, normalize(vec3(-0.5, 0.75, 0.3)));
    vec3 colour = mix(vec3(0.012, 0.03, 0.04), vec3(0.09, 0.15, 0.17), light * light);
    colour += vec3(0.12, 0.15, 0.15) * smoothstep(1.15, 1.7, crest);
    float fog = 1.0 - exp(-fogDensity * fogDensity * away * away);
    gl_FragColor = vec4(mix(colour, fogColour, fog), 1.0);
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

export interface WeatherFrame {
  time: number;
  seaLevel: number;
  fogDensity: number;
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
          time: { value: 0 },
          fogColour: { value: stormColour },
          fogDensity: { value: 0.004 },
          dry: { value: new THREE.Vector4(hall.x0 - 0.2, hall.x1 + 0.2, hall.z0 - 0.2, hall.z1 + 0.2) }
        }
      }),
    []
  );
  const seaGeometry = useMemo(() => new THREE.PlaneGeometry(1800, 1800, 180, 180).rotateX(-Math.PI / 2), []);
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
    if (sea.current) {
      // Follow the camera in whole cells so the waves do not swim.
      sea.current.position.set(Math.round(camera.position.x / 10) * 10, now.seaLevel, Math.round(camera.position.z / 10) * 10);
      sea.current.rotation.set(now.tiltX, 0, now.tiltZ);
      seaMaterial.uniforms.time.value = now.time;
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
      <mesh ref={sea} geometry={seaGeometry} material={seaMaterial} frustumCulled={false} />
      <lineSegments ref={rain} geometry={rainGeometry} material={rainMaterial} frustumCulled={false} />
    </>
  );
}
