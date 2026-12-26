import * as THREE from "three";
import jupiter from "../assets/jupiter.jpg";
import { makeGlobeTexture } from "../collection/sky";
import { nosePitch, onStar, type DropState } from "./drop";
import { radius, ringRadius, saturnAt, saturnSide, skyWay, sunAt } from "./path";

export const skyUniforms = {
  time: { value: 0 },
  /** How far round Jupiter the ship is, and where it is over the clouds, in parts of Jupiter's radius. */
  turn: { value: 0 },
  /** How far the clouds below have gone by, in radians. */
  over: { value: 0 },
  height: { value: 1 },
  aside: { value: 0 },
  sun: { value: new THREE.Vector3(0, 1, 0) },
  saturn: { value: new THREE.Vector3(0, 0, -1) },
  /** How much Saturn stands out: it brightens when it is the thing to look for. */
  saturnGlow: { value: 0 },
  /** 1 with the sun on the ship, 0 in Jupiter's shadow. */
  day: { value: 1 },
  globe: { value: null as THREE.Texture | null },
  /** Jupiter's cloud tops from pole to pole, painted by tools/jupiter/bake_clouds.py. */
  map: { value: null as THREE.Texture | null },
  /** The clouds close by, drawn first and smaller. See clouds.ts. */
  near: { value: null as THREE.Texture | null },
  nearShown: { value: 0 },
  screen: { value: new THREE.Vector2(1, 1) }
};

/** Shared by everything that shows the cloud tops: `way` is x to the right, y up and z back, from the middle of Jupiter. */
export const mapGlsl = /* glsl */ `
  vec3 cloudTops(sampler2D map, vec3 way, float over, float aside) {
    float lat = asin(clamp(way.x, -1.0, 1.0)) + aside;
    float lon = atan(-way.z, way.y) + over;
    // Turned so that the great storm comes into view as the fall begins.
    return texture2D(map, vec2((lon + 3.62) / 6.2831853, lat / 3.1415927 + 0.5)).rgb;
  }
`;

const sunTilt = 0.08;

export function updateSky(state: DropState, cameraHeight: number, dt: number) {
  const { turn, along, ship, phase, elapsed } = state;
  skyUniforms.time.value = elapsed;
  skyUniforms.turn.value = turn;
  skyUniforms.over.value = along / radius;
  skyUniforms.height.value = Math.max(60, ship.y + cameraHeight) / radius;
  skyUniforms.aside.value = ship.x / radius;
  const sun = skyWay(sunAt, turn, sunTilt);
  skyUniforms.sun.value.set(sun.x, sun.y, sun.z);
  const saturn = skyWay(saturnAt, turn, saturnSide);
  skyUniforms.saturn.value.set(saturn.x, saturn.y, saturn.z);
  const wanted = phase === "out" ? (onStar(state) ? 1.5 : 1) : phase === "burn" ? 0.8 : 0.15;
  skyUniforms.saturnGlow.value += (wanted - skyUniforms.saturnGlow.value) * (1 - Math.exp(-dt * 1.4));
  // The edge of Jupiter sinks below level as the ship climbs.
  const edge = -Math.acos(1 / (1 + skyUniforms.height.value));
  skyUniforms.day.value = THREE.MathUtils.smoothstep(Math.asin(sun.y), edge - 0.02, edge + 0.12);
}

export const nose = (state: DropState, into: THREE.Vector3) => {
  const pitch = nosePitch(state);
  return into.set(-Math.sin(state.ship.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(state.ship.yaw) * Math.cos(pitch));
};

export function makeSkyMaterial() {
  skyUniforms.globe.value ??= makeGlobeTexture();
  if (!skyUniforms.map.value) {
    const map = new THREE.TextureLoader().load(jupiter);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.anisotropy = 8;
    skyUniforms.map.value = map;
  }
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
    // Lengths are in parts of Jupiter's radius. x runs along Jupiter's axis, so x = 0 is the ring's plane.
    fragmentShader: /* glsl */ `
      uniform float time, turn, over, height, aside, saturnGlow, nearShown;
      uniform vec3 sun, saturn;
      uniform sampler2D globe, map, near;
      uniform vec2 screen;
      varying vec3 way;
      ${mapGlsl}
      float hash(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      vec3 stars(vec3 look) {
        // Turned back by as much as the ship has gone round, so the stars stand still.
        float s = sin(turn), c = cos(turn);
        vec3 fixed_ = vec3(look.x, look.y * c + look.z * s, -look.z * c + look.y * s);
        vec3 cell = floor(fixed_ * 170.0);
        float glow = smoothstep(0.42, 0.0, length(fract(fixed_ * 170.0) - 0.5));
        float bright = pow(hash(cell + 7.0), 5.0) * 1.8 + 0.14;
        return mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.9, 0.8), hash(cell + 3.0)) * step(0.9945, hash(cell)) * glow * bright;
      }

      vec3 clouds(vec3 normal, float far) {
        vec3 colour = cloudTops(map, normal, over, aside);
        // The map is too coarse for close by, so finer curls fade in on the way down.
        float lat = asin(clamp(normal.x, -1.0, 1.0)) + aside;
        float lon = atan(-normal.z, normal.y) + over;
        float broad = texture2D(globe, vec2(lon * 3.0, lat * 9.0)).g - 0.5;
        float fine = texture2D(globe, vec2(lon * 9.0 + broad * 0.4, lat * 25.0 + broad * 0.9)).g - 0.5;
        float finest = texture2D(globe, vec2(lon * 40.0 + fine * 0.5, lat * 90.0 + fine)).g - 0.5;
        float close = smoothstep(1.0, 0.1, far);
        return colour * (1.0 + (broad * 0.6 + fine * 1.0) * close + finest * 0.6 * smoothstep(0.35, 0.05, far));
      }

      /** Lightning deep in the clouds: a few cells at a time glow and fade. */
      float lightning(vec3 normal) {
        vec2 place = vec2(atan(-normal.z, normal.y) + over, asin(clamp(normal.x, -1.0, 1.0)) + aside) * 34.0;
        vec2 cell = floor(place);
        float beat = time * 0.55 + hash(vec3(cell, 1.0)) * 9.0;
        float lit = step(0.93, hash(vec3(cell, floor(beat)))) * pow(1.0 - fract(beat), 5.0);
        vec2 from = fract(place) - 0.5;
        return lit * exp(-dot(from, from) * 17.0) * smoothstep(0.5, 0.3, max(abs(from.x), abs(from.y)));
      }

      void main() {
        vec3 look = normalize(way);
        float up = 1.0 + height;
        float b = look.y * up;
        float c = height * (2.0 + height);
        float d = b * b - c;
        float ground = 1e6;
        vec3 colour;

        if (d > 0.0 && b < 0.0) {
          ground = -b - sqrt(d);
          vec3 normal = normalize(vec3(0.0, up, 0.0) + look * ground);
          float light = dot(normal, sun);
          float day = smoothstep(-0.05, 0.5, light);
          vec3 warm = mix(vec3(1.0, 0.36, 0.13), vec3(1.0, 0.96, 0.9), smoothstep(0.0, 0.34, light));
          vec3 cloud = clouds(normal, ground);
          colour = cloud * warm * day * 1.02;
          colour += cloud * vec3(0.02, 0.034, 0.06) + vec3(0.5, 0.62, 1.0) * lightning(normal) * (1.0 - day) * 0.55 * (0.1 + 1.4 * cloud.g * cloud.g);
          // Haze gathers towards the edge.
          float slant = pow(1.0 - max(dot(normal, -look), 0.0), 5.0);
          vec3 haze = mix(vec3(0.012, 0.024, 0.045), mix(vec3(1.0, 0.36, 0.12), vec3(0.86, 0.8, 0.72), smoothstep(0.02, 0.4, light)), smoothstep(-0.12, 0.3, light));
          colour = mix(colour, haze, slant * 0.75);
        } else {
          colour = stars(look);
          float toSun = dot(look, sun);
          // The sun: a small hard disc, a tight glow, and a wide faint one. It reddens as it touches the edge of Jupiter.
          float off = acos(clamp(toSun, -1.0, 1.0));
          float edge = sun.y + sqrt(max(1.0 - 1.0 / (up * up), 0.0));
          vec3 low = mix(vec3(1.0, 0.4, 0.14), vec3(1.0, 0.86, 0.68), smoothstep(-0.02, 0.22, edge));
          float risen = smoothstep(-0.035, 0.01, edge);
          colour += vec3(1.0, 0.95, 0.88) * smoothstep(0.0125, 0.0095, off) * 14.0 * risen;
          colour += low * (0.05 / (1.0 + pow(off * 34.0, 2.2)) * 14.0 + 0.1 * exp(-off * 5.0)) * risen;
          // The thin line of air along the edge. It burns orange where the sun is just behind it.
          vec3 closest = vec3(0.0, up, 0.0) + look * max(-b, 0.0);
          float over = (length(closest) - 1.0) / 0.0022;
          float light = dot(normalize(closest), sun);
          vec3 tint = mix(vec3(1.0, 0.3, 0.08), vec3(0.75, 0.82, 1.0), smoothstep(0.0, 0.35, light));
          float behind = pow(max(dot(look, sun), 0.0), 6.0);
          colour += (tint * smoothstep(-0.16, 0.2, light) * (0.8 + 2.6 * behind) + vec3(0.02, 0.05, 0.09)) * exp(-max(over, 0.0) * 1.3) * (b < 0.0 ? 1.0 : exp(-look.y * 60.0));
        }

        // The clouds close by stand in front of all that.
        float open = 1.0;
        if (nearShown > 0.0) {
          vec4 cover = texture2D(near, gl_FragCoord.xy / screen);
          colour = colour * cover.a + cover.rgb;
          open = cover.a;
        }

        // The ring, seen from beside or inside. It is a wire this thin, with a faint glow of dust around it.
        float flatWay = max(dot(look.yz, look.yz), 1e-5);
        float rb = look.y * up / flatWay;
        float rc = (up * up - ${(ringRadius * ringRadius).toFixed(4)}) / flatWay;
        float rd = rb * rb - rc;
        if (rd > 0.0) {
          for (int side = 0; side < 2; side += 1) {
            float far = -rb + (side == 0 ? -1.0 : 1.0) * sqrt(rd);
            if (far <= 0.02 || far > ground) continue;
            vec3 at = vec3(0.0, up, 0.0) + look * far;
            float off = at.x + aside;
            float wide = 0.0035 + far * 0.0013;
            float line = exp(-off * off / (wide * wide)) + 0.13 * exp(-abs(off) / 0.018);
            float along = dot(at, sun);
            float inShade = smoothstep(1.06, 0.94, length(at - sun * along)) * step(along, 0.0);
            // Dust shines most when the sun is behind it. Its light in the shadow is ours, so the line never breaks.
            float shine = (0.32 + 1.5 * pow(max(dot(look, sun), 0.0), 3.0)) * (1.0 - inShade) + 0.3 * inShade;
            float night = smoothstep(0.35, -0.3, sun.y);
            colour += vec3(1.0, 0.84, 0.62) * line * shine * mix(0.35, 1.7, night) * smoothstep(0.02, 0.16, far) * open;
          }
        }

        // Saturn: a steady yellow star with a hint of its rings.
        if (ground > 1e5) {
          vec3 across = normalize(cross(saturn, vec3(0.35, 1.0, 0.0)));
          vec3 above = cross(across, saturn);
          vec2 off = vec2(dot(look, across), dot(look, above)) * 230.0;
          if (dot(look, saturn) > 0.0) {
            float ball = smoothstep(1.25, 0.75, length(off));
            float rings = smoothstep(0.5, 0.15, abs(length(off * vec2(1.0, 3.6)) - 2.3));
            float glow = exp(-length(off) * 0.34) * 0.5 + exp(-length(off) * 0.07) * 0.12;
            colour += vec3(1.0, 0.8, 0.42) * (ball * 1.6 + rings * 0.8 + glow) * saturnGlow * open;
          }
        }

        gl_FragColor = vec4(colour, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
}
