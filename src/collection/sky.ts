import * as THREE from "three";
import { orbitHeight } from "./collection";

/** The sun has just come up over the sea, ahead and to the left of the quay. */
export const sunWay = new THREE.Vector3(-0.5, 0.17, -0.85).normalize();
/** Higher up, more of the world has turned into the light. */
const highSun = new THREE.Vector3(sunWay.x, 0.42, sunWay.z).normalize();
/** Which side to watch the catch from, so the sun lights what the player sees: 1 is the ship's right. */
export const sunnySide = (yaw: number) => (Math.cos(yaw) * sunWay.x - Math.sin(yaw) * sunWay.z > 0 ? 1 : -1);
/** Small enough that the horizon curves in low orbit the way it does in photographs. */
const earthRadius = 60000;
export const cloudBase = 420;
export const cloudTop = 760;

export const skyUniforms = {
  time: { value: 0 },
  sun: { value: sunWay.clone() },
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
  skyUniforms.sun.value.lerpVectors(sunWay, highSun, skyUniforms.space.value).normalize();
}

/** The air low down, shared by the sky, the flats and the fog: ember along the horizon, still night overhead. */
export const dawnShader = /* glsl */ `
  float towardSun(vec3 look, vec3 sun) {
    return max(dot(normalize(vec3(look.x, 0.0, look.z)), normalize(vec3(sun.x, 0.0, sun.z))), 0.0);
  }
  vec3 dawnColour(vec3 look, vec3 sun) {
    float up = max(look.y, 0.0);
    float toward = towardSun(look, sun);
    vec3 low = mix(vec3(0.115, 0.15, 0.21), vec3(0.98, 0.42, 0.15), pow(toward, 3.0));
    vec3 middle = mix(vec3(0.075, 0.12, 0.19), vec3(0.4, 0.25, 0.22), pow(toward, 1.6));
    vec3 high = vec3(0.016, 0.036, 0.075);
    vec3 colour = mix(low, middle, smoothstep(0.0, 0.17, up));
    return mix(colour, high, smoothstep(0.1, 0.8, up));
  }
  /** Long banks of cloud, lit from underneath by the sun. */
  vec3 dawnClouds(vec3 colour, vec3 look, vec3 sun, float time) {
    float up = max(look.y, 0.0);
    vec2 sheet = look.xz / (up + 0.1);
    vec2 drift = vec2(time * 0.0005, time * 0.0002);
    float bank = texture2D(globe, sheet * vec2(0.031, 0.075) + drift).g;
    float shred = texture2D(globe, sheet * vec2(0.13, 0.23) - drift * 2.0).b;
    float thick = bank * 0.72 + shred * 0.36;
    float cover = smoothstep(0.47, 0.72, thick) * smoothstep(0.0, 0.09, up);
    float toward = towardSun(look, sun);
    // Thin edges glow. Thick middles stay dark.
    float edge = 1.0 - smoothstep(0.5, 0.74, thick);
    vec3 lit = mix(vec3(0.12, 0.13, 0.18), vec3(1.05, 0.42, 0.2), pow(toward, 1.4) * smoothstep(0.75, 0.05, up));
    vec3 dark = mix(vec3(0.03, 0.045, 0.075), vec3(0.17, 0.1, 0.11), toward);
    return mix(colour, mix(dark, lit, 0.16 + 0.84 * edge * edge), cover * 0.92);
  }
  /** Inside the cloud: grey-blue away from the sun, ember towards it, with folds that sink past. */
  vec3 insideCloud(vec3 look, vec3 sun, float height) {
    vec2 round = vec2(atan(look.x, -look.z) * 0.31831, look.y * 0.4 + height * 0.0035);
    float fold = texture2D(globe, round).g * 0.6 + texture2D(globe, round * 3.0 + 0.3).b * 0.4;
    float through = max(dot(look, sun), 0.0);
    vec3 mist = mix(vec3(0.15, 0.17, 0.22), vec3(0.72, 0.4, 0.26), pow(through, 2.0));
    return mist * (0.62 + 0.8 * fold) * mix(0.8, 1.15, smoothstep(-0.5, 0.8, look.y));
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

      /** The colour of the air along the edge of the Earth, by how high the sun stands there. */
      vec3 limb(float light) {
        vec3 tint = mix(vec3(0.62, 0.22, 0.09), vec3(0.24, 0.5, 0.98), smoothstep(-0.02, 0.24, light));
        return tint * (0.012 + 1.05 * smoothstep(-0.12, 0.3, light));
      }

      void main() {
        vec3 look = normalize(way);
        float toSun = dot(look, sun);

        // Low down: a dawn sky with banks of cloud, and dunes along the land behind the quay.
        vec3 low = dawnColour(look, sun) + stars(look) * 0.35 * smoothstep(0.25, 0.8, look.y);
        low = mix(low, dawnClouds(low, look, sun, time), 1.0 - smoothstep(${cloudBase.toFixed(1)}, ${cloudTop.toFixed(1)}, height));
        float round = atan(look.x, look.z);
        float dune = (texture2D(globe, vec2(round * 0.35, 0.37)).g - 0.33) * 0.075 * smoothstep(1.9, 1.2, abs(round));
        low = mix(low, dawnColour(look, sun) * vec3(0.4, 0.42, 0.46), smoothstep(-0.0012, 0.0012, dune - look.y) * smoothstep(-0.0002, 0.0012, look.y) * smoothstep(300.0, 60.0, height));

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
            // Bend the pattern by itself, so coasts and cloud banks swirl.
            vec2 bend = (texture2D(globe, place / 34000.0 + 0.4).gb - 0.5) * 5200.0;
            vec3 map = texture2D(globe, (place + bend) / 47000.0 + 0.13).rgb;
            vec3 near = texture2D(globe, (place + bend * 0.5) / 9000.0).rgb;
            vec3 fine = texture2D(globe, place / 2300.0).rgb;
            float light = dot(normal, sun);
            float day = smoothstep(-0.04, 0.42, light);
            float relief = map.r + (near.r - 0.5) * 0.17 + (fine.r - 0.5) * 0.045;
            float coast = 0.525;
            float land = smoothstep(coast, coast + 0.007, relief);
            float shelf = smoothstep(coast - 0.055, coast, relief);
            vec3 sea = mix(vec3(0.004, 0.022, 0.062), vec3(0.016, 0.105, 0.13), shelf * shelf);
            float high = smoothstep(coast, coast + 0.17, relief);
            vec3 soil = mix(vec3(0.045, 0.075, 0.032), vec3(0.2, 0.145, 0.078), smoothstep(0.35, 0.65, near.g * 0.6 + high * 0.55));
            soil = mix(soil, vec3(0.3, 0.27, 0.23), smoothstep(0.62, 0.95, high + (fine.b - 0.5) * 0.4));
            // Slopes that face the sun are lighter.
            vec2 across = normalize(sun.xz) * 260.0;
            float slope = texture2D(globe, (place + across) / 2300.0).r - fine.r;
            soil *= 1.0 - slope * 3.2;
            vec2 drift = vec2(time * 0.6, time * 0.25);
            vec2 aloft = place + bend * 1.5 + drift;
            float veil = texture2D(globe, aloft / 41000.0).g * 0.5 + texture2D(globe, aloft / 10500.0).g * 0.34 + texture2D(globe, (place + drift) / 2900.0).b * 0.19;
            float white = smoothstep(0.505, 0.665, veil);
            // The clouds throw their shadows away from the sun.
            vec2 beneath = aloft - normalize(sun.xz) * 520.0;
            float shade = smoothstep(0.52, 0.66, texture2D(globe, beneath / 41000.0).g * 0.5 + texture2D(globe, beneath / 10500.0).g * 0.34 + fine.b * 0.19);
            vec3 warm = mix(vec3(1.0, 0.4, 0.16), vec3(1.0, 0.95, 0.88), smoothstep(0.02, 0.36, light));
            vec3 half1 = normalize(sun - look);
            float sheen = max(dot(normal, half1), 0.0);
            float glint = (pow(sheen, 900.0) * 1.6 + pow(sheen, 90.0) * 0.17) * (1.0 - land) * (0.7 + near.b * 0.6);
            ground = (mix(sea, soil, land) * 2.1 * (1.0 - 0.62 * shade) + glint * vec3(1.0, 0.74, 0.46)) * warm * day;
            float thick = smoothstep(0.52, 0.8, veil);
            float puff = texture2D(globe, (place + drift + across) / 2900.0).b - texture2D(globe, (place + drift) / 2900.0).b;
            vec3 top = warm * day * (0.5 + thick * 0.62 - puff * 1.5);
            ground = mix(ground, top + vec3(0.004, 0.008, 0.018), white * 0.96);
            // Towns on the night side.
            float towns = smoothstep(0.5, 0.7, near.b) * smoothstep(0.6, 0.74, texture2D(globe, place / 1300.0).b);
            ground += vec3(1.0, 0.56, 0.2) * land * (1.0 - white) * (1.0 - smoothstep(0.0, 0.3, day)) * towns * 1.1;
            float slant = pow(1.0 - max(dot(normal, -look), 0.0), 3.5);
            ground = mix(ground, limb(light), slant * (0.84 + 0.16 * smoothstep(0.6, 1.0, slant)));
            colour = ground;
          } else {
            // The thin line of air along the edge.
            float along = max(-b, 0.0);
            vec3 closest = vec3(0.0, h, 0.0) + look * along;
            float over = (length(closest) - R) / 520.0;
            colour += limb(dot(normalize(closest), sun)) * mix(vec3(1.0), vec3(0.55, 0.85, 1.25), smoothstep(0.0, 0.7, over)) * exp(-max(over, 0.0) * 2.6) * (b < 0.0 ? 1.0 : exp(-look.y * 9.0) * exp(-max(over, 0.0)));
          }
        }
        colour = mix(colour, insideCloud(look, sun, height), cloud);
        gl_FragColor = vec4(colour, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
