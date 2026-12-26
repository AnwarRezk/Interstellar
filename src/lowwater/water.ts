import * as THREE from "three";
import { airShader, airUniforms, noiseShader } from "../mission/atmosphere";
import { bounds, groundAt } from "./path";
import { waveShape } from "./wave";

/** The sand's height as a picture, so the water knows how deep it is everywhere. */
const mapped = { x0: bounds.x0 - 34, z0: -90, width: 200, depth: 320 };
function groundMap() {
  const [across, along] = [400, 640];
  const heights = new Uint16Array(across * along);
  for (let row = 0; row < along; row += 1)
    for (let column = 0; column < across; column += 1)
      heights[row * across + column] = THREE.DataUtils.toHalfFloat(groundAt(mapped.x0 + ((column + 0.5) / across) * mapped.width, mapped.z0 + ((row + 0.5) / along) * mapped.depth));
  const texture = new THREE.DataTexture(heights, across, along, THREE.RedFormat, THREE.HalfFloatType);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Shared by the water, the sand, the wave and its spray. */
export const shallowsUniforms = {
  ...airUniforms,
  sea: { value: 0 },
  /** World x of the crest, its share of full height, and how close it is, from 0 to 1. */
  crestX: { value: -9000 },
  risen: { value: 0 },
  near: { value: 0 },
  haze: { value: 1 / 5200 },
  current: { value: 0 },
  ground: { value: null as THREE.Texture | null }
};

export function prepareGround() {
  shallowsUniforms.ground.value ??= groundMap();
}

const common = /* glsl */ `
  uniform float sea;
  uniform float crestX;
  uniform float risen;
  uniform float near;
  uniform float haze;
  uniform float current;
  uniform sampler2D ground;
  float groundHeight(vec2 p) {
    return texture2D(ground, (p - vec2(${mapped.x0.toFixed(1)}, ${mapped.z0.toFixed(1)})) / vec2(${mapped.width.toFixed(1)}, ${mapped.depth.toFixed(1)})).r;
  }
  // The wave takes the light away as it comes.
  float daylight() { return 1.0 - 0.45 * near; }
  vec3 waveTint(float share) {
    vec3 deep = mix(vec3(0.010, 0.024, 0.030), vec3(0.020, 0.072, 0.080), smoothstep(0.1, 0.85, share));
    return deep + vec3(0.03, 0.125, 0.122) * smoothstep(0.55, 1.05, share) * (1.0 - 0.3 * near);
  }
`;

const flatVertex = /* glsl */ `
  varying vec3 place;
  uniform float lift;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    world.y += lift;
    place = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const seaFragment = /* glsl */ `
  #define OCTAVES 4
  varying vec3 place;
  ${noiseShader}
  ${airShader}
  ${common}
  ${waveShape}
  void main() {
    vec2 p = place.xz;
    float depth = sea - groundHeight(p);
    // Little waves run up and down the edge of the sand.
    depth += (noise(p * 0.9 + time * 0.5) - 0.5) * 0.05;
    if (depth < 0.0) discard;
    vec3 toEye = cameraPosition - place;
    float away = length(toEye);
    toEye /= away;
    float close_ = 1.0 - smoothstep(12.0, 130.0, away);
    vec2 pulled = p + vec2(current * 1.0, 0.0);
    vec2 slope = vec2(0.0);
    if (close_ > 0.0) {
      vec2 q = pulled * vec2(1.7, 0.9) + time * vec2(0.25, 0.4);
      float e = 0.12;
      float here = fbm(q);
      slope = vec2(fbm(q + vec2(e, 0.0)) - here, fbm(q + vec2(0.0, e)) - here) / e * 0.22 * close_;
    }
    vec2 broad = pulled * 0.11 + time * 0.05;
    slope += (vec2(noise(broad * vec2(1.0, 2.2)), noise(broad * vec2(1.0, 2.2) + 7.0)) - 0.5) * 0.09 * (1.0 - smoothstep(120.0, 800.0, away));
    slope *= smoothstep(0.0, 0.2, depth) * 0.75 + 0.25;
    vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
    float mirror = 0.02 + 0.98 * pow(1.0 - max(dot(normal, toEye), 0.0), 5.0);
    vec3 bounce = reflect(-toEye, normal);
    bounce.y = abs(bounce.y);

    // What the water shows: the sky, or the wave where it stands in front of the sky.
    vec3 seen = airColour(bounce);
    float path = pow(max(dot(bounce, normalize(holeWay + vec3(0.0, 0.03, 0.0))), 0.0), 60.0);
    seen += vec3(1.0, 0.64, 0.36) * path * clearing * 1.5;
    if (risen > 0.0 && bounce.x < -0.01) {
      float reach = (p.x - crestX) / -bounce.x;
      float share = reach * bounce.y / (waveHeight * risen);
      float covered = smoothstep(1.06, 0.96, share) * step(0.0, reach);
      vec3 wall = mix(airColour(normalize(vec3(bounce.x, 0.0, bounce.z))), waveTint(share), exp(-reach * haze));
      seen = mix(seen, wall * daylight(), covered);
    }

    // Wet sand under the water, greener as it gets deeper.
    float grain = 0.85 + 0.3 * noise(p * 1.7);
    vec3 bed = vec3(0.155, 0.145, 0.112) * grain;
    vec3 under = mix(bed, vec3(0.018, 0.045, 0.046), 1.0 - exp(-depth * (2.8 + 2.0 / max(toEye.y, 0.12) * 0.4)));
    vec3 colour = mix(under * daylight(), seen, mirror);

    // Foam lines stretched along the current, and a white edge on the sand.
    float lace = fbm(pulled * vec2(0.16, 1.15) + fbm(pulled * 0.35) * 1.1);
    float line = smoothstep(0.045, 0.0, abs(lace - 0.47)) * smoothstep(0.42, 0.62, noise(pulled * vec2(0.05, 0.12) + 3.0));
    float shore = smoothstep(0.075, 0.0, depth) * (0.35 + 0.65 * noise(p * 4.0 + time));
    float foam = clamp(line * mix(0.18, 0.8, smoothstep(0.0, 0.5, abs(current) * 0.05)) * (0.3 + 0.7 * close_) + shore * 0.7, 0.0, 1.0);
    colour = mix(colour, (air * 2.6 + vec3(0.10)) * daylight(), foam * 0.8);

    float fog = 1.0 - exp(-away * haze * 1.5);
    colour = mix(colour, airColour(vec3(-toEye.x, 0.0, -toEye.z)) * daylight(), fog);
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const sandVertex = /* glsl */ `
  varying vec3 place;
  varying vec3 up;
  void main() {
    place = position;
    up = normal;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`;

const sandFragment = /* glsl */ `
  #define OCTAVES 4
  varying vec3 place;
  varying vec3 up;
  ${noiseShader}
  ${airShader}
  ${common}
  void main() {
    vec2 p = place.xz;
    vec3 toEye = cameraPosition - place;
    float away = length(toEye);
    // Ripples the tide leaves in sand.
    float bend = fbm(p * 0.3) * 5.0;
    float ripple = sin(p.x * 7.0 + bend * 2.0 + sin(p.y * 0.8) * 0.8);
    vec3 normal = normalize(up + vec3(cos(p.x * 7.0 + bend * 2.0), 0.0, 0.25) * 0.14 * (1.0 - smoothstep(10.0, 45.0, away)));
    float dry = smoothstep(0.02, 0.2, place.y - sea);
    vec3 colour = mix(vec3(0.20, 0.185, 0.14), vec3(0.50, 0.455, 0.35), dry) * (0.82 + 0.25 * fbm(p * 1.4) + 0.05 * ripple);
    float warm = max(dot(normal, normalize(holeWay + vec3(0.0, 0.35, 0.0))), 0.0);
    colour *= air * 3.4 + vec3(1.0, 0.66, 0.42) * warm * clearing * 0.75 * (1.0 - near);
    // Wet sand shines.
    vec3 bounce = reflect(-toEye / away, normalize(normal + vec3(0.0, 1.5, 0.0)));
    colour += airColour(abs(bounce)) * pow(1.0 - max(toEye.y / away, 0.0), 4.0) * 0.5 * (1.0 - dry * 0.6);
    colour = mix(colour * daylight(), airColour(vec3(-toEye.x, 0.0, -toEye.z)) * daylight(), 1.0 - exp(-away * haze * 1.5));
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** `position` holds how far along the crest, and how far up the front and down the back. */
const waveVertex = /* glsl */ `
  #define OCTAVES 4
  varying vec3 place;
  varying vec2 skin;
  varying float share;
  varying float top;
  uniform float middle;
  uniform float other;
  ${noiseShader}
  ${waveShape}
  uniform float time;
  uniform float crestX;
  uniform float risen;
  float hills(vec2 p) { return fbm(p) - 0.47; }
  void main() {
    float along = position.x + middle;
    float up = position.y;
    vec2 profile = waveProfile(up);
    float unlike = along + other;
    float front = 1.0 - smoothstep(0.70, 0.80, up);
    // Nobody can pass in front of the ship, so the crest is level there and wild further out.
    float far = smoothstep(150.0, 900.0, abs(along));
    float crest = 1.0 + hills(vec2(unlike / 700.0, 3.5)) * 0.42 * far + hills(vec2(unlike / 90.0, 1.5)) * 0.05;
    float height = profile.y * crest * risen;
    share = profile.y / waveHeight;
    float body = sin(min(share, 1.0) * 2.7) * front;
    float push = body * (46.0 * hills(vec2(unlike / 260.0, up * 2.6 - time * 0.01)) * far + 26.0 * hills(vec2(unlike / 62.0, up * 7.0 - time * 0.03)) + 9.0 * hills(vec2(unlike / 17.0, up * 24.0 - time * 0.06)));
    float bend = hills(vec2(unlike / 1100.0, 8.5)) * 420.0 * far;
    place = vec3(crestX + profile.x + push + bend, height - 1.2, along);
    skin = vec2(unlike, up / 0.72 * 760.0);
    top = up;
    gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
  }
`;

const waveFragment = /* glsl */ `
  #define OCTAVES 5
  varying vec3 place;
  varying vec2 skin;
  varying float share;
  varying float top;
  ${noiseShader}
  ${airShader}
  ${common}
  float relief(vec2 q, float fine) { return fbm(q * vec2(0.020, 0.016)) * 26.0 + (fine > 0.0 ? fbm(q * vec2(0.11, 0.075)) * 5.0 * fine : 0.0); }
  void main() {
    vec3 toEye = cameraPosition - place;
    float away = length(toEye);
    toEye /= away;
    // Water is dragged up the face, so everything on it climbs.
    vec2 q = skin - vec2(0.0, time * 16.0);
    vec3 flat_ = normalize(cross(dFdx(place), dFdy(place)));
    if (dot(flat_, toEye) < 0.0) flat_ = -flat_;
    // Detail smaller than a pixel only shimmers, so it goes with distance.
    float fine = 1.0 - smoothstep(400.0, 2200.0, away);
    float e = mix(14.0, 2.5, fine);
    float here = relief(q, fine);
    vec2 slope = vec2(relief(q + vec2(e, 0.0), fine) - here, relief(q + vec2(0.0, e), fine) - here) / e;
    vec3 upFace = normalize(cross(flat_, vec3(0.0, 0.0, 1.0)));
    if (upFace.y < 0.0) upFace = -upFace;
    vec3 normal = normalize(flat_ - vec3(0.0, 0.0, 1.0) * slope.x * mix(0.45, 0.9, fine) - upFace * slope.y * mix(0.45, 0.9, fine));

    float mirror = 0.02 + 0.98 * pow(1.0 - max(dot(normal, toEye), 0.0), 5.0);
    vec3 bounce = reflect(-toEye, normal);
    vec3 seen = bounce.y > 0.0 ? airColour(bounce) : vec3(0.02, 0.04, 0.045);
    vec3 colour = waveTint(share) * (0.75 + 0.5 * smoothstep(-0.6, 0.6, dot(slope, vec2(0.3, 1.0))));
    colour = mix(colour, seen, mirror * 0.75);
    float rim = pow(max(dot(normal, normalize(holeWay)), 0.0), 2.0);
    colour += vec3(1.0, 0.6, 0.34) * rim * clearing * 0.22;

    // Foam: long torn threads up the face, a white crest, and a boiling foot.
    float patch_ = smoothstep(0.42, 0.68, fbm(q * vec2(0.0065, 0.009) + 4.0));
    // Threads far away would be thinner than a pixel, so broad drifts of foam take over there.
    float veins = mix(fbm(q * vec2(0.0035, 0.013) + 2.0), fine > 0.0 ? fbm(q * vec2(0.085, 0.022) + fbm(q * 0.03) * 1.3) : 0.0, fine);
    float threads = smoothstep(mix(0.13, 0.075, fine), 0.0, abs(veins - 0.47)) * mix(0.45, 1.0, fine);
    // Close by, foam is froth with holes in it.
    float froth = away < 320.0 ? mix(1.0, smoothstep(0.28, 0.62, fbm(q * vec2(0.9, 0.35))), smoothstep(320.0, 90.0, away)) : 1.0;
    float hairs = smoothstep(0.08, 0.0, abs(fbm(q * vec2(0.42, 0.12)) - 0.47)) * fine;
    float ragged = share + (veins - 0.47) * mix(0.22, 0.55, fine);
    float crest = smoothstep(0.90, 1.04, ragged + 0.10 * patch_);
    float foot = smoothstep(0.075, 0.0, share + (veins - 0.47) * 0.2);
    float behind = smoothstep(0.72, 0.80, top);
    float foam = clamp(max(crest, foot * 0.9) + (threads * 0.5 + hairs * 0.35) * (0.12 + 0.88 * patch_), 0.0, 1.0) * froth * (1.0 - 0.55 * behind);
    vec3 white = (air * 2.8 + vec3(0.10)) * (0.75 + 0.4 * smoothstep(-0.4, 0.5, slope.y)) + vec3(1.0, 0.6, 0.34) * clearing * 0.10 * share;
    colour = mix(colour, white, foam * 0.85) * daylight();
    vec3 distant = airColour(vec3(-toEye.x, 0.0, -toEye.z)) * daylight();
    colour = mix(colour, distant, 1.0 - exp(-away * haze));
    // It comes up out of the haze, not out of nothing.
    colour = mix(distant, colour, smoothstep(0.0, 0.7, risen));
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const mistVertex = /* glsl */ `
  uniform float time;
  uniform float pixels;
  uniform float crestX;
  uniform float risen;
  uniform float middle;
  attribute vec4 seed;
  varying float strength;
  varying float shade;
  ${waveShape}
  void main() {
    float life = 5.0 + seed.y * 5.0;
    float age = fract(time / life + seed.z);
    float along = position.x + middle;
    float foot = step(seed.w, 0.42);
    // Blown back off the crest, or thrown up ahead of the foot.
    vec3 crest = vec3(crestX - 10.0 - age * 170.0, waveHeight * risen * (1.0 + (seed.x - 0.5) * 0.05) - 12.0 + age * (30.0 + seed.y * 95.0), along);
    vec3 boil = vec3(crestX + 470.0 + seed.x * 170.0 + age * 50.0, 4.0 + age * (24.0 + seed.y * 74.0) * risen, along);
    vec3 place = mix(crest, boil, foot);
    vec4 seen = viewMatrix * vec4(place, 1.0);
    float away = -seen.z;
    float size = (34.0 + seed.y * 60.0) * (1.0 + smoothstep(1200.0, 4500.0, away) * 1.3) * (0.5 + age * 1.5);
    gl_PointSize = min(pixels * size / max(away, 1.0), pixels * 0.55);
    strength = (0.55 + 0.45 * smoothstep(3500.0, 900.0, away)) * smoothstep(0.0, 0.15, age) * (1.0 - age) * smoothstep(0.5, 1.0, risen) * smoothstep(20.0, 130.0, away) * exp(-away / 5200.0);
    shade = foot;
    gl_Position = projectionMatrix * seen;
    if (strength < 0.004) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  }
`;

const mistFragment = /* glsl */ `
  uniform vec3 air;
  uniform float clearing;
  uniform float near;
  varying float strength;
  varying float shade;
  void main() {
    vec2 at = gl_PointCoord * 2.0 - 1.0;
    float body = max(1.0 - dot(at, at), 0.0);
    vec3 colour = air * mix(3.0, 2.0, shade) + vec3(1.0, 0.6, 0.34) * clearing * 0.13 * (1.0 - shade);
    gl_FragColor = vec4(colour * (1.0 - 0.35 * near), body * body * strength * 0.42);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const lift = (value: number) => ({ value });

export function makeSeaMaterial() {
  prepareGround();
  return new THREE.ShaderMaterial({ vertexShader: flatVertex, fragmentShader: seaFragment, uniforms: { ...shallowsUniforms, lift: lift(0) } });
}

export function makeSandMaterial() {
  prepareGround();
  return new THREE.ShaderMaterial({ vertexShader: sandVertex, fragmentShader: sandFragment, uniforms: { ...shallowsUniforms } });
}

/** The waves that follow the first have a place of their own. */
export const makeWaveMaterial = (crestX: { value: number } = shallowsUniforms.crestX, other = 0) => new THREE.ShaderMaterial({ vertexShader: waveVertex, fragmentShader: waveFragment, side: THREE.DoubleSide, uniforms: { ...shallowsUniforms, crestX, middle: lift(0), other: lift(other) } });
export const makeMistMaterial = () => new THREE.ShaderMaterial({ vertexShader: mistVertex, fragmentShader: mistFragment, transparent: true, depthWrite: false, uniforms: { ...shallowsUniforms, middle: lift(0) } });

/** Water to the horizon: small cells close by, large ones far away. */
export function makeSeaGeometry() {
  const geometry = new THREE.RingGeometry(0.01, 1, 96, 40);
  const { position } = geometry.attributes;
  for (let index = 0; index < position.count; index += 1) {
    const [x, y] = [position.getX(index), position.getY(index)];
    const reach = Math.hypot(x, y) || 1;
    const radius = 60 * reach + 11000 * reach ** 5;
    position.setXYZ(index, (x / reach) * radius, 0, (-y / reach) * radius);
  }
  return geometry;
}

export function makeSandGeometry() {
  const [width, depth] = [190, 240];
  const geometry = new THREE.PlaneGeometry(width, depth, 190, 240).rotateX(-Math.PI / 2).translate(18, 0, 60);
  const { position } = geometry.attributes;
  for (let index = 0; index < position.count; index += 1) position.setY(index, groundAt(position.getX(index), position.getZ(index)));
  geometry.computeVertexNormals();
  return geometry;
}

export function makeWaveGeometry() {
  const [columns, rows] = [420, 110];
  const geometry = new THREE.PlaneGeometry(1, 1, columns, rows);
  const { position } = geometry.attributes;
  for (let index = 0; index < position.count; index += 1) {
    const side = position.getX(index) * 2;
    position.setXYZ(index, (Math.sinh(side * 3.4) / Math.sinh(3.4)) * 17000, position.getY(index) + 0.5, 0);
  }
  return geometry;
}

export function makeMistGeometry(count = 2600) {
  const places = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);
  for (let index = 0; index < count; index += 1) {
    places[index * 3] = (Math.sinh((Math.random() * 2 - 1) * 2.4) / Math.sinh(2.4)) * 4200;
    for (let part = 0; part < 4; part += 1) seeds[index * 4 + part] = Math.random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(places, 3));
  geometry.setAttribute("seed", new THREE.BufferAttribute(seeds, 4));
  return geometry;
}
