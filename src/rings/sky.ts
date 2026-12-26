import * as THREE from "three";
import { makeGlobeTexture } from "../collection/sky";
import { gapRadius, hole, relay, throat, type Place } from "./path";
import type { RingsState } from "./rings";

/** How much of Saturn's radius one unit is worth in the sky. */
const scale = 1 / 32000;
/** The ship's part of the rings: where Saturn stands from there, and how far away it is. */
const saturnWay = new THREE.Vector3(-Math.sin(0.72), 0, -Math.cos(0.72));
const ringPlace = 2.12;
export const sunWay = new THREE.Vector3(0.84, 0.34, -0.08).normalize();

export const skyUniforms = {
  time: { value: 0 },
  /** Where the picture is taken from, in Saturn's radii from its middle. */
  from: { value: new THREE.Vector3() },
  holeFrom: { value: new THREE.Vector3() },
  /** From the wormhole to the camera, and how far along the way through, in widths of the throat. */
  axis: { value: new THREE.Vector3(0, 0, 1) },
  through: { value: 30 },
  sun: { value: sunWay },
  /** The middle of the clear space round the relay. */
  gap: { value: new THREE.Vector2(relay.x - saturnWay.x * (ringPlace / scale), relay.z - saturnWay.z * (ringPlace / scale)) },
  /** Someone is waiting on the far side. */
  light: { value: 0 },
  globe: { value: null as THREE.Texture | null },
  ringMap: { value: null as THREE.Texture | null }
};

const toSaturn = (at: Place | THREE.Vector3, into: THREE.Vector3) => into.set(at.x, at.y, at.z).multiplyScalar(scale).addScaledVector(saturnWay, -ringPlace);

/** 1 on Saturn's side of the wormhole, 0 beyond it. */
export const homeShare = (state: RingsState) =>
  state.phase === "beyond" || state.phase === "called" || state.phase === "complete" ? 0 : state.phase === "cross" ? THREE.MathUtils.smoothstep(state.through, -350, 350) : 1;

const work = { at: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3() };

/** `camera` is the camera's place compared with the ship. */
export function updateSky(state: RingsState, camera: THREE.Vector3) {
  const { phase, ship, elapsed } = state;
  const { axis, through, from, holeFrom, light, time } = skyUniforms;
  time.value = elapsed;
  toSaturn(hole, holeFrom.value);
  const inside = phase === "cross" || phase === "beyond" || phase === "called" || phase === "complete";
  if (inside) {
    axis.value.set(state.axis.x, state.axis.y, state.axis.z);
    const along = state.through + camera.dot(axis.value);
    // Being off the middle tips the view of the wormhole, on whichever side the ship is.
    const flat = Math.hypot(state.axis.x, state.axis.z) || 1;
    work.right.set(state.axis.z / flat, 0, -state.axis.x / flat);
    work.up.crossVectors(axis.value, work.right);
    const tip = along / Math.hypot(along, 300);
    const wide = Math.hypot(along, throat);
    axis.value
      .multiplyScalar(wide)
      .addScaledVector(work.right, state.sideX * tip)
      .addScaledVector(work.up, state.sideY * tip)
      .normalize();
    through.value = along / throat;
    from.value.copy(holeFrom.value);
  } else {
    work.at.set(ship.x, ship.y, ship.z).add(camera);
    toSaturn(work.at, from.value);
    axis.value.copy(work.at).sub(work.right.set(hole.x, hole.y, hole.z));
    const far = axis.value.length();
    axis.value.divideScalar(far);
    through.value = Math.sqrt(Math.max(far * far - throat * throat, 1)) / throat;
  }
  light.value = state.answered ? 1 : 0;
}

/** The rings from the inside out, as one strip: colour, and how much light they stop. Distances are in Saturn's radii. */
export const ringInner = 1.2;
export const ringOuter = 2.32;
function makeRingMap() {
  const width = 2048;
  const data = new Uint8Array(width * 4);
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const grids = [24, 70, 190, 520].map((count) => Float32Array.from({ length: count + 2 }, random));
  const grain = (at: number, level: number) => {
    const grid = grids[level];
    const place = at * (grid.length - 2);
    const low = Math.floor(place);
    const share = place - low;
    return grid[low] + (grid[low + 1] - grid[low]) * share * share * (3 - 2 * share);
  };
  const { smoothstep } = THREE.MathUtils;
  for (let index = 0; index < width; index += 1) {
    const share = index / (width - 1);
    const at = ringInner + share * (ringOuter - ringInner);
    const fine = grain(share, 1) * 0.35 + grain(share, 2) * 0.35 + grain(share, 3) * 0.3;
    const broad = grain(share, 0);
    // The dim inner ring, the bright middle one, a dark lane, and the outer one with a thin gap in it.
    const inner = smoothstep(at, 1.23, 1.28) * smoothstep(1.53, 1.5, at) * (0.1 + 0.28 * fine);
    const middle = smoothstep(at, 1.51, 1.55) * smoothstep(1.96, 1.94, at) * (0.55 + 0.45 * fine + 0.25 * (broad - 0.5));
    const lane = smoothstep(at, 1.95, 1.96) * smoothstep(2.04, 2.03, at) * (0.05 + 0.16 * fine);
    const outer = smoothstep(at, 2.03, 2.04) * smoothstep(2.275, 2.268, at) * (0.42 + 0.3 * fine) * (1 - 0.94 * smoothstep(0.006, 0.004, Math.abs(at - 2.214)));
    const stops = Math.min(1, inner + middle + lane + outer);
    const bright = 0.62 + 0.38 * fine;
    const warm = middle > 0.1 ? 1 : 0.55;
    data.set([255 * bright, 255 * bright * (0.93 - 0.05 * warm), 255 * bright * (0.86 - 0.16 * warm), 255 * stops], index * 4);
  }
  const texture = new THREE.DataTexture(data, width, 1);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function makeSkyMaterial() {
  skyUniforms.globe.value ??= makeGlobeTexture();
  skyUniforms.ringMap.value ??= makeRingMap();
  return new THREE.ShaderMaterial({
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
      uniform float time, through, light;
      uniform vec3 from, holeFrom, axis, sun;
      uniform vec2 gap;
      uniform sampler2D globe, ringMap;
      varying vec3 way;
      const float flat_ = 1.0 / 0.902;

      float hash(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      vec3 stars(vec3 look, float fine, float share, vec3 cool, vec3 warm) {
        vec3 cell = floor(look * fine);
        float glow = smoothstep(0.45, 0.0, length(fract(look * fine) - 0.5));
        float bright = pow(hash(cell + 7.0), 5.0) * 2.2 + 0.16;
        return mix(cool, warm, hash(cell + 3.0)) * step(1.0 - share, hash(cell)) * glow * bright;
      }

      /** Colour and cover of the rings at a distance from Saturn's middle. */
      vec4 ringAt(float far) {
        float place = (far - ${ringInner.toFixed(2)}) / ${(ringOuter - ringInner).toFixed(2)};
        return place > 0.0 && place < 1.0 ? texture2D(ringMap, vec2(place, 0.5)) : vec4(0.0);
      }

      /** Pieces of ice seen from above: how much they cover, and how brightly the sun lights them. */
      vec2 pieces(vec2 place, float size) {
        vec2 cell = floor(place / size);
        vec2 on = fract(place / size) - 0.5;
        float one = hash(vec3(cell, size)), two = hash(vec3(cell, size + 3.0)), three = hash(vec3(cell, size + 7.0));
        float wide = 0.09 + 0.3 * three * three;
        vec2 off = (on - (vec2(one, two) - 0.5) * (0.9 - 2.0 * wide)) / wide;
        off.x *= 0.8 + 0.5 * one;
        float blur = 0.12 + (fwidth(place.x) + fwidth(place.y)) / size / wide * 0.6;
        return vec2(smoothstep(1.0 + blur, 1.0 - blur, length(off)), 0.42 + 0.75 * smoothstep(-0.7, 0.9, dot(off, normalize(sun.xz)) + one * 0.4 - 0.2));
      }

      /** Saturn's side: the planet, its rings, the sun and our own stars. */
      vec3 homeSky(vec3 look, vec3 at) {
        vec3 colour = stars(look, 170.0, 0.0055, vec3(0.72, 0.84, 1.0), vec3(1.0, 0.9, 0.8));
        float off = acos(clamp(dot(look, sun), -1.0, 1.0));
        colour += vec3(1.0, 0.95, 0.88) * (smoothstep(0.0085, 0.006, off) * 14.0 + 0.5 / (1.0 + pow(off * 60.0, 2.1)) + 0.05 * exp(-off * 5.0));

        // Saturn is wider than it is tall, so it is met as a ball in a squeezed space.
        vec3 o = at * vec3(1.0, flat_, 1.0);
        vec3 d = look * vec3(1.0, flat_, 1.0);
        float a = dot(d, d), b = dot(o, d), c = dot(o, o) - 1.0;
        float inside = b * b - a * c;
        float ground = 1e6;
        if (inside > 0.0 && b < 0.0) {
          ground = (-b - sqrt(inside)) / a;
          vec3 spot = at + look * ground;
          vec3 normal = normalize(spot * vec3(1.0, flat_ * flat_, 1.0));
          float lat = asin(clamp(spot.y * flat_, -1.0, 1.0));
          float round_ = atan(spot.z, spot.x) + time * 0.0006;
          float wave = texture2D(globe, vec2(round_ * 0.95, lat * 1.4)).g - 0.5;
          float fine = texture2D(globe, vec2(round_ * 0.32, lat * 5.2 + wave * 0.05)).b - 0.5;
          float bands = 0.5 + 0.28 * sin(lat * 15.0 + 0.6 + wave * 0.35) + 0.2 * sin(lat * 37.0 + 2.0 + wave * 0.5) + fine * 0.55;
          vec3 cloud = mix(vec3(0.53, 0.37, 0.2), vec3(0.93, 0.8, 0.56), clamp(bands, 0.0, 1.0));
          cloud = mix(cloud, vec3(0.4, 0.45, 0.45), smoothstep(0.85, 1.35, abs(lat)) * 0.7);
          float lit = dot(normal, sun);
          float day = smoothstep(-0.06, 0.55, lit) * 1.05;
          // The rings throw thin curved shadows on the clouds.
          float up = -spot.y / sun.y;
          if (up > 0.0) day *= 1.0 - 0.85 * ringAt(length((spot + sun * up).xz)).a;
          float edge = pow(max(dot(normal, -look), 0.12), 0.35);
          // Light from the rings reaches the night side.
          colour = cloud * (day * mix(vec3(1.0, 0.62, 0.36), vec3(1.0), smoothstep(0.0, 0.4, lit)) + vec3(0.016, 0.018, 0.024)) * edge;
        } else {
          // A breath of haze along the edge.
          float near = length(o - d * (b / a)) - 1.0;
          if (b < 0.0) {
            vec3 closest = normalize(o - d * (b / a));
            colour += vec3(0.9, 0.72, 0.46) * exp(-near * 260.0) * smoothstep(-0.1, 0.5, dot(closest, sun)) * 0.5;
          }
        }

        float hit = -at.y / look.y;
        if (hit > 0.0 && hit < ground) {
          vec3 spot = at + look * hit;
          vec4 ring = ringAt(length(spot.xz));
          if (ring.a > 0.002) {
            float metres = hit * ${(1 / scale).toFixed(1)};
            vec2 place = spot.xz * ${(1 / scale).toFixed(1)};
            // Close by, the sheet comes apart into clumps, and then into the pieces that are drawn one by one.
            float clump = texture2D(globe, place / 5200.0).g * 0.5 + texture2D(globe, place / 1300.0).b * 0.5;
            float specks = texture2D(globe, place / 260.0).b * 0.6 + texture2D(globe, place / 71.0).b * 0.4;
            float near = smoothstep(16000.0, 2500.0, metres);
            float slant = abs(look.y);
            float cover = 1.0 - pow(1.0 - min(ring.a, 0.985) * 0.9, 1.0 + 0.12 / max(slant, 0.02));
            vec2 big = pieces(place, 190.0), small = pieces(place + 37.0, 74.0), tiny = pieces(place + 11.0, 31.0);
            float loose = max(big.x, max(small.x * 0.95, tiny.x * 0.8));
            float lit = mix(mix(tiny.y, small.y, small.x), big.y, big.x);
            float apart = smoothstep(9500.0, 2600.0, metres);
            float sheet = mix(1.0, smoothstep(0.3, 0.66, clump * 0.5 + specks * 0.5), near * 0.85);
            cover *= mix(sheet, max(loose, sheet * 0.3), apart);
            cover *= smoothstep(260.0, 1900.0, metres);
            // The small moon has swept a gap, drawn out along the way the ice goes round.
            vec2 round_ = normalize(vec2(-spot.z, spot.x));
            vec2 off = place - gap;
            cover *= smoothstep(0.75, 1.15, length(vec2(dot(off, round_) / 2.6, dot(off, vec2(round_.y, -round_.x)))) / ${gapRadius.toFixed(1)});
            float shade = 1.0;
            float back = dot(spot, sun);
            if (back < 0.0) shade = smoothstep(0.985, 1.015, length((spot - sun * back) * vec3(1.0, flat_, 1.0)));
            float grain = mix(1.0, lit, apart * loose) + (specks - 0.5) * 1.5 * near + (clump - 0.5) * 0.8 * near;
            vec3 ice = ring.rgb * vec3(0.98, 0.9, 0.8) * grain * (0.05 + 0.85 * shade);
            colour = mix(colour, ice, clamp(cover, 0.0, 1.0));
          }
        }
        // From inside, the ice further off runs together into one bright line.
        float within = exp(-abs(at.y) * ${(1 / scale / 260).toFixed(1)});
        colour += vec3(0.62, 0.56, 0.48) * within * exp(-abs(look.y) * 34.0) * (ground > 1e5 ? 0.6 : 0.25);
        return colour;
      }

      /** Noise all round the sky, from three sides at once, so it is nowhere stretched. */
      vec2 gasAt(vec3 p, vec3 look) {
        vec3 w = pow(abs(look), vec3(4.0));
        w /= w.x + w.y + w.z;
        return texture2D(globe, p.zy).gb * w.x + texture2D(globe, p.xz + 0.31).gb * w.y + texture2D(globe, p.xy + 0.67).gb * w.z;
      }

      /** The far side. None of these stars are ours. */
      vec3 farSky(vec3 look) {
        vec3 pole = normalize(vec3(0.62, 0.55, 0.56));
        float height = dot(look, pole);
        // Clouds of gas in a crooked river: rose and gold on one bank, green-blue on the other.
        float broad = gasAt(look * 0.17 + 0.2, look).x;
        float torn = gasAt(look * 0.46 + broad * 0.22, look).x;
        float fine = gasAt(look * 1.15 + torn * 0.16, look).y;
        float bend = height + (broad - 0.5) * 0.9;
        float river = exp(-bend * bend * 9.0);
        float gas = smoothstep(0.3, 0.8, torn * 0.62 + fine * 0.38) * river;
        float dust = smoothstep(0.5, 0.66, gasAt(look * 0.62 + 0.37 + torn * 0.1, look).y * 0.6 + torn * 0.4) * exp(-bend * bend * 30.0);
        vec3 bank = mix(vec3(0.05, 0.3, 0.34), vec3(0.62, 0.24, 0.2), smoothstep(-0.28, 0.28, bend + (torn - 0.5) * 0.5));
        vec3 colour = bank * gas * 0.75 + vec3(0.9, 0.62, 0.36) * gas * gas * exp(-bend * bend * 40.0) * 0.8;
        colour *= 1.0 - dust * 0.75;
        colour += stars(look, 150.0, 0.012 + 0.03 * river, vec3(0.62, 0.86, 1.0), vec3(1.0, 0.7, 0.5)) * 1.25;
        colour += stars(look, 88.0, 0.006, vec3(0.6, 0.9, 1.0), vec3(1.0, 0.76, 0.5)) * 1.6;

        // Something very heavy, far off: a round patch without stars, brighter on the side that turns towards us.
        vec3 heavy = normalize(vec3(0.6, 0.38, -0.7));
        vec3 side = normalize(cross(heavy, vec3(0.3, 1.0, 0.1)));
        vec2 on = vec2(dot(look, side), dot(look, cross(side, heavy))) * 26.0;
        if (dot(look, heavy) > 0.0) {
          float far = length(on);
          float turned = 0.5 + 0.5 * on.x / max(far, 0.01);
          colour *= smoothstep(0.86, 1.0, far);
          colour += mix(vec3(0.42, 0.13, 0.05), vec3(0.75, 0.9, 1.0), turned * turned) * exp(-pow((far - 1.1) * 7.0, 2.0)) * (0.15 + 2.4 * turned * turned * turned);
          colour += vec3(0.5, 0.42, 0.4) * exp(-far * 0.8) * 0.12;
        }

        // Someone stayed up.
        vec3 lamp = normalize(vec3(0.07, 0.62, -0.78));
        float off = acos(clamp(dot(look, lamp), -1.0, 1.0));
        float beat = fract(time / 3.2);
        float blink = 0.45 + smoothstep(0.0, 0.05, beat) * smoothstep(0.3, 0.12, beat) + smoothstep(0.36, 0.41, beat) * smoothstep(0.66, 0.48, beat);
        colour += vec3(1.0, 0.68, 0.32) * light * blink * (smoothstep(0.006, 0.003, off) * 7.0 + 1.1 * exp(-off * 110.0) + 0.16 * exp(-off * 22.0));
        return colour;
      }

      // Light in a wormhole keeps to a flat sheet through its middle, so only one angle has to be worked out:
      // how far round the middle a ray ends up. These two add that up from very far away to where the light is now.
      float passing(float b, float k, float end) {
        float sum = 0.0;
        for (int step_ = 0; step_ < 14; step_ += 1) {
          float s = (float(step_) + 0.5) / 14.0;
          float u = end * s * s;
          float si = sin(u), co = cos(u);
          sum += s / sqrt(k * k * co * co + si * si);
        }
        return sum * 2.0 * end * b / 14.0;
      }
      float turning(float b, float lowest, float end) {
        float sum = 0.0;
        for (int step_ = 0; step_ < 14; step_ += 1) {
          float s = (float(step_) + 0.5) / 14.0;
          float si = sin(end * s * s);
          sum += s / sqrt(lowest * lowest + si * si);
        }
        return sum * 2.0 * end * b / 14.0;
      }

      void main() {
        vec3 look = normalize(way);
        float outward = dot(look, axis);
        vec3 across = look - axis * outward;
        float sine = length(across);
        across /= max(sine, 1e-5);
        float b = sine * sqrt(through * through + 1.0);
        float far = abs(through);
        const float quarter = 1.5707963;
        float turned;
        bool home;
        bool round_ = (through > 0.0) == (outward < 0.0);
        if (b < 1.0) {
          // Through the middle, or straight away from it.
          float k = sqrt(max(1.0 - b * b, 1e-7));
          float part = passing(b, k, atan(k, far));
          turned = round_ ? 2.0 * passing(b, k, quarter) - part : part;
          home = outward > 0.0;
        } else {
          float lowest = sqrt(max(b * b - 1.0, 1e-7));
          float part = turning(b, lowest, asin(min(lowest / max(far, 1e-4), 1.0)));
          turned = round_ ? 2.0 * turning(b, lowest, quarter) - part : part;
          home = through > 0.0;
        }
        vec3 ends = axis * cos(turned) + across * sin(turned);
        vec3 colour = home ? homeSky(ends, through > 0.0 ? from : holeFrom) : farSky(ends - 2.0 * axis * dot(ends, axis));
        // The last sliver at the edge holds the whole sky again and again, too small to see.
        float sliver = smoothstep(0.0, 0.03, abs(b - 1.0) );
        colour = mix(vec3(0.16, 0.15, 0.16), colour, round_ && far > 0.2 ? sliver : 1.0);
        gl_FragColor = vec4(colour, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
}
