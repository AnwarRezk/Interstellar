import * as THREE from "three";
import { orbitHeight } from "./collection";

/** The sun has just come up over the sea, ahead and to the left of the quay. */
export const sunWay = new THREE.Vector3(-0.5, 0.17, -0.85).normalize();
/** Which side to watch the catch from, so the sun lights what the player sees: 1 is the ship's right. */
export const sunnySide = (yaw: number) => (Math.cos(yaw) * sunWay.x - Math.sin(yaw) * sunWay.z > 0 ? 1 : -1);
/** Small enough that the horizon curves in low orbit the way it does in photographs. */
const earthRadius = 60000;
export const cloudBase = 420;
export const cloudTop = 760;

export const skyUniforms = {
  time: { value: 0 },
  sun: { value: sunWay },
  /** Height of the camera above the sea. */
  height: { value: 0 },
  /** 1 inside the cloud. */
  cloud: { value: 0 },
  /** 0 on the ground, 1 above the air. */
  space: { value: 0 },
  globe: { value: null as THREE.Texture | null }
};

export function setSkyHeight(height: number) {
  const middle = (cloudBase + cloudTop) / 2;
  const half = (cloudTop - cloudBase) / 2;
  skyUniforms.height.value = Math.max(0, height);
  skyUniforms.cloud.value = 1 - THREE.MathUtils.smoothstep(Math.abs(height - middle), half * 0.45, half * 1.5);
  skyUniforms.space.value = THREE.MathUtils.smoothstep(height, cloudTop, orbitHeight * 0.72);
}

/** The colour of the air low down, shared by the sky, the flats and the fog. */
export const dawnShader = /* glsl */ `
  vec3 dawnColour(vec3 look, vec3 sun) {
    float up = max(look.y, 0.0);
    float toward = max(dot(normalize(vec3(look.x, 0.0, look.z)), normalize(vec3(sun.x, 0.0, sun.z))), 0.0);
    vec3 low = mix(vec3(0.38, 0.4, 0.47), vec3(1.0, 0.56, 0.3), pow(toward, 2.5));
    vec3 middle = mix(vec3(0.27, 0.36, 0.47), vec3(0.7, 0.56, 0.48), toward * 0.6);
    vec3 high = vec3(0.09, 0.17, 0.3);
    vec3 colour = mix(low, middle, smoothstep(0.0, 0.16, up));
    return mix(colour, high, smoothstep(0.08, 0.75, up));
  }
`;

/** Tileable noise, worked out once: land in red, cloud in green, fine cloud in blue. */
export function makeGlobeTexture(size = 512) {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const layer = (cells: number, octaves: number) => {
    const sum = new Float32Array(size * size);
    let weight = 1;
    let total = 0;
    for (let octave = 0; octave < octaves; octave += 1) {
      const count = cells << octave;
      const grid = Float32Array.from({ length: count * count }, random);
      for (let y = 0; y < size; y += 1) {
        const v = (y / size) * count;
        const y0 = Math.floor(v);
        const fy = (v - y0) ** 2 * (3 - 2 * (v - y0));
        for (let x = 0; x < size; x += 1) {
          const u = (x / size) * count;
          const x0 = Math.floor(u);
          const fx = (u - x0) ** 2 * (3 - 2 * (u - x0));
          const [a, b] = [y0 * count, ((y0 + 1) % count) * count];
          const x1 = (x0 + 1) % count;
          const top = grid[a + x0] + (grid[a + x1] - grid[a + x0]) * fx;
          const bottom = grid[b + x0] + (grid[b + x1] - grid[b + x0]) * fx;
          sum[y * size + x] += (top + (bottom - top) * fy) * weight;
        }
      }
      total += weight;
      weight *= 0.55;
    }
    return sum.map((value) => value / total);
  };
  const layers = [layer(3, 7), layer(4, 7), layer(12, 5)];
  const data = new Uint8Array(size * size * 4);
  for (let index = 0; index < size * size; index += 1) {
    layers.forEach((values, channel) => (data[index * 4 + channel] = values[index] * 255));
    data[index * 4 + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

export const makeSkyMaterial = () =>
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: /* glsl */ `
      varying vec3 way;
      void main() {
        way = position;
        vec4 seen = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = seen.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time, height, cloud, space;
      uniform vec3 sun;
      uniform sampler2D globe;
      varying vec3 way;
      ${dawnShader}
      const float R = ${earthRadius.toFixed(1)};

      float hash(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      vec3 stars(vec3 look) {
        vec3 cell = floor(look * 190.0);
        float pick = hash(cell);
        float glow = smoothstep(0.42, 0.0, length(fract(look * 190.0) - 0.5));
        float bright = pow(hash(cell + 7.0), 5.0) * 2.2 + 0.18;
        return mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.86, 0.7), hash(cell + 3.0)) * step(0.9935, pick) * glow * bright;
      }

      void main() {
        vec3 look = normalize(way);
        float toSun = dot(look, sun);

        // Low down: a dawn sky with thin streaks of cloud.
        vec3 low = dawnColour(look, sun);
        vec2 sheet = look.xz / (max(look.y, 0.0) + 0.12);
        float streak = texture2D(globe, sheet * vec2(0.05, 0.13) + time * 0.0004).g;
        low = mix(low, vec3(1.0, 0.68, 0.5) * (0.55 + 0.6 * max(toSun, 0.0)), smoothstep(0.5, 0.72, streak) * smoothstep(0.02, 0.2, look.y) * 0.65);

        // High up: black, with stars.
        vec3 high = stars(look);
        vec3 colour = mix(low, high, space);
        colour += vec3(1.0, 0.82, 0.6) * (smoothstep(0.9994, 0.9998, toSun) * 9.0 + pow(max(toSun, 0.0), 900.0) * 1.6 + pow(max(toSun, 0.0), 24.0) * mix(0.3, 0.05, space));

        // The Earth, as a ball under the camera.
        if (height > ${(cloudBase * 0.9).toFixed(1)}) {
          float h = R + height;
          float b = look.y * h;
          float c = h * h - R * R;
          float d = b * b - c;
          vec3 ground = vec3(0.0);
          if (d > 0.0 && b < 0.0) {
            float far = -b - sqrt(d);
            vec3 normal = normalize(vec3(0.0, h, 0.0) + look * far);
            vec2 place = normal.xz * R + cameraPosition.xz;
            vec3 map = texture2D(globe, place / 52000.0 + 0.13).rgb;
            vec3 near = texture2D(globe, place / 15000.0 + time * 0.00005).rgb;
            float light = dot(normal, sun);
            float day = smoothstep(-0.05, 0.32, light);
            float land = smoothstep(0.5, 0.53, map.r + (near.b - 0.5) * 0.08);
            vec3 sea = mix(vec3(0.008, 0.035, 0.09), vec3(0.02, 0.1, 0.17), smoothstep(0.4, 0.5, map.r));
            vec3 soil = mix(vec3(0.07, 0.085, 0.04), vec3(0.2, 0.15, 0.085), smoothstep(0.52, 0.7, map.r + near.g * 0.1));
            float white = smoothstep(0.47, 0.68, map.g * 0.55 + near.g * 0.33 + near.b * 0.14);
            vec3 warm = mix(vec3(1.0, 0.45, 0.2), vec3(1.0, 0.97, 0.92), smoothstep(0.02, 0.3, light));
            vec3 half1 = normalize(sun - look);
            float glint = pow(max(dot(normal, half1), 0.0), 420.0) * (1.0 - land) * 0.9;
            ground = (mix(sea, soil, land) * 1.5 + glint * vec3(1.0, 0.75, 0.5)) * warm * day;
            ground = mix(ground, warm * (0.72 + (near.b - 0.5) * 0.7) * day + vec3(0.006, 0.009, 0.016), white * 0.93);
            // Towns on the night side.
            float towns = smoothstep(0.55, 0.72, near.b) * smoothstep(0.6, 0.78, texture2D(globe, place / 1900.0).b);
            ground += vec3(1.0, 0.6, 0.25) * land * (1.0 - white) * (1.0 - day) * towns * 0.8;
            float slant = pow(1.0 - max(dot(normal, -look), 0.0), 3.5);
            ground = mix(ground, vec3(0.22, 0.45, 0.85) * (0.04 + day * 1.05), slant * 0.8);
            colour = ground;
          } else {
            // The thin line of air along the edge.
            float along = max(-b, 0.0);
            vec3 closest = vec3(0.0, h, 0.0) + look * along;
            float over = (length(closest) - R) / 520.0;
            float day = smoothstep(-0.12, 0.25, dot(normalize(closest), sun));
            vec3 air = mix(vec3(0.95, 0.45, 0.2), vec3(0.3, 0.58, 1.0), smoothstep(0.0, 0.9, over + day * 0.5));
            colour += air * exp(-max(over, 0.0) * 2.6) * (0.03 + day) * (b < 0.0 ? 1.0 : exp(-look.y * 9.0) * exp(-max(over, 0.0)));
          }
        }
        colour = mix(colour, vec3(0.74, 0.72, 0.74), cloud);
        gl_FragColor = vec4(colour, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
