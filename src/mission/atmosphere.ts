import * as THREE from "three";

/** Air near the horizon. The fog on solid things uses the same colour, so distance looks the same everywhere. */
export const stormColour = new THREE.Color("#33424b");

const degrees = Math.PI / 180;
/** Where Gargantua stands: out to the west, half risen, its lower arc behind the sea. */
export const gargantuaWay = new THREE.Vector3().setFromSphericalCoords(1, (90 - 17) * degrees, (270 - 16) * degrees);

/** Values shared by the sky and the sea, so the water reflects the sky that is really there. */
export const airUniforms = {
  time: { value: 0 },
  /** 0 in full storm, 1 when the clouds have parted. */
  clearing: { value: 0 },
  flash: { value: 0 },
  /** How many pixels something one metre tall covers at a distance of one metre. */
  pixels: { value: 700 },
  air: { value: stormColour },
  holeWay: { value: gargantuaWay }
};

export const noiseShader = /* glsl */ `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float sum = 0.0, size = 0.5;
    for (int i = 0; i < OCTAVES; i++) {
      sum += size * noise(p);
      p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7;
      size *= 0.5;
    }
    return sum;
  }
`;

/** Broad colour of the air in a direction, without cloud detail. */
export const airShader = /* glsl */ `
  uniform float time;
  uniform float clearing;
  uniform float flash;
  uniform vec3 air;
  uniform vec3 holeWay;
  const vec3 ember = vec3(1.0, 0.56, 0.28);
  vec3 airColour(vec3 way) {
    float up = max(way.y, 0.0);
    vec3 colour = mix(air, vec3(0.012, 0.018, 0.024), smoothstep(0.0, 0.75, up) * 0.85);
    float toward = max(dot(normalize(way * vec3(1.0, 0.45, 1.0)), normalize(holeWay * vec3(1.0, 0.45, 1.0))), 0.0);
    colour += ember * clearing * (0.16 * pow(toward, 7.0) + 0.2 * pow(toward, 40.0));
    return colour + vec3(0.3, 0.36, 0.42) * flash;
  }
`;
