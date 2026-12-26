import { useFrame, useLoader } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import gargantuaUrl from "../assets/gargantua.jpg";
import { airShader, airUniforms, noiseShader } from "./atmosphere";

const vertex = /* glsl */ `
  varying vec3 way;
  void main() {
    way = position;
    vec4 seen = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    // Sit exactly at the far plane, behind everything.
    gl_Position = seen.xyww;
  }
`;

const fragment = /* glsl */ `
  #define OCTAVES 5
  uniform sampler2D space;
  varying vec3 way;
  ${noiseShader}
  ${airShader}
  void main() {
    vec3 look = normalize(way);
    float up = look.y;

    // Two sheets of cloud, sliding at different speeds.
    vec2 sheet = look.xz / (max(up, 0.0) + 0.16);
    float broad = fbm(sheet * 0.7 + time * vec2(0.012, 0.02));
    float torn = fbm(sheet * 1.9 + broad * 1.7 + time * vec2(0.03, 0.045));
    float cloud = broad * 0.62 + torn * 0.38;

    vec3 colour = airColour(look);
    float relief = smoothstep(0.28, 0.72, cloud);
    colour *= mix(0.5, 1.55, relief);

    // The gap in the clouds, with ragged edges, and what is behind it.
    vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), holeWay));
    vec3 above = cross(holeWay, side);
    float ahead = dot(look, holeWay);
    vec2 place = vec2(dot(look, side), dot(look, above)) / max(ahead, 0.05);
    float span = length(place * vec2(0.62, 1.0)) + (cloud - 0.5) * 1.5;
    float gap = smoothstep(0.12, -0.12, span - clearing * 0.7) * step(0.05, ahead) * smoothstep(0.0, 0.1, clearing);
    vec2 pixel = place * vec2(-0.45, 0.8) * 0.78 + 0.5;
    vec3 stored = texture2D(space, clamp(pixel, 0.002, 0.998)).rgb;
    vec3 light = stored * stored * 2.0;
    light = light / max(1.0 - light * 0.25, 0.5) * 0.8;
    float haze = smoothstep(0.24, -0.02, up);
    vec3 beyond = mix(light + vec3(0.004, 0.006, 0.01), airColour(look), haze * 0.55);
    float rim = smoothstep(0.42, 0.0, abs(span - clearing * 0.7)) * clearing * step(0.05, ahead);
    colour += ember * rim * relief * 0.34;
    colour = mix(colour, beyond, gap);

    // Close to the sea everything dissolves into spray and rain.
    colour = mix(colour, airColour(vec3(look.x, 0.0, look.z)), smoothstep(0.13, 0.0, up) * mix(1.0, 0.55, gap));
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function Sky() {
  const mesh = useRef<THREE.Mesh>(null);
  const picture = useLoader(THREE.TextureLoader, gargantuaUrl);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: { ...airUniforms, space: { value: picture } }
      }),
    [picture]
  );
  useFrame(({ camera }) => mesh.current?.position.copy(camera.position));
  // Drawn after everything solid, so clouds hidden behind the station cost nothing.
  return (
    <mesh ref={mesh} material={material} frustumCulled={false} renderOrder={9}>
      <sphereGeometry args={[1, 32, 20]} />
    </mesh>
  );
}
