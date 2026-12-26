import * as THREE from "three";
import { hatch, spots } from "./path";
import { lampRows, lampSpacing } from "./shape";

/** Values shared by everything made of ice, the sky and the lamps. */
export const iceUniforms = {
  time: { value: 0 },
  /** 0 at the first evening light, 1 at night. */
  night: { value: 0 },
  /** How far from the relay the keeper's lamps are on. */
  wake: { value: 0 },
  torch: { value: new THREE.Vector3() },
  torchWay: { value: new THREE.Vector3(0, 0, -1) },
  torchOn: { value: 1 },
  /** Heaters: where they are, and how brightly they burn. */
  heaters: { value: [spots.heater1, spots.heater2, spots.heater3].map(({ position }) => new THREE.Vector4(...position, 0)) },
  sunWay: { value: new THREE.Vector3(-0.93, 0.27, -0.26).normalize() },
  holeWay: { value: new THREE.Vector3(0.02, 0.31, -0.95).normalize() }
};

const noiseShader = /* glsl */ `
  float hash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
`;

/** The colour of the air in a direction. Distance fades to the same colour, so far hills sit in the sky. */
export const airShader = /* glsl */ `
  uniform float night;
  uniform vec3 sunWay;
  vec3 airColour(vec3 way) {
    float up = max(way.y, 0.0);
    float toSun = max(dot(normalize(vec3(way.x, way.y * 0.6, way.z)), normalize(vec3(sunWay.x, sunWay.y * 0.6, sunWay.z))), 0.0);
    vec3 evening = mix(vec3(0.5, 0.52, 0.545), vec3(0.17, 0.185, 0.205), pow(min(up * 1.5, 1.0), 0.6));
    evening += vec3(1.0, 0.9, 0.78) * (0.3 * pow(toSun, 5.0) + 0.5 * pow(toSun, 40.0)) * (1.0 - 0.6 * up);
    vec3 dark = mix(vec3(0.052, 0.056, 0.062), vec3(0.007, 0.008, 0.01), pow(min(up * 1.6, 1.0), 0.5));
    dark += vec3(0.1, 0.09, 0.08) * pow(toSun, 6.0) * (1.0 - up);
    return mix(evening, dark, night);
  }
`;

const lattice = `
  float lampGlow(vec3 p, float reach) {
    float along = mod(p.z + ${(1395).toFixed(1)}, ${lampSpacing.toFixed(1)});
    along = min(along, ${lampSpacing.toFixed(1)} - along);
    float glow = 0.0;
    ${lampRows.map((y) => `glow += 1.0 / (1.0 + (along * along + (p.y - ${y.toFixed(1)}) * (p.y - ${y.toFixed(1)})) / reach);`).join("\n    ")}
    return glow;
  }
`;

export function makeIceMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: iceUniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 place;
      void main() {
        place = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time, wake, torchOn;
      uniform vec3 torch, torchWay;
      uniform vec4 heaters[3];
      varying vec3 place;
      ${noiseShader}
      ${airShader}
      ${lattice}
      void main() {
        // The way down into the relay.
        if (place.y < -109.0 && place.x > ${hatch.x0.toFixed(2)} && place.x < ${hatch.x1.toFixed(2)} && place.z > ${hatch.z0.toFixed(2)} && place.z < ${hatch.z1.toFixed(2)}) discard;
        vec3 toEye = cameraPosition - place;
        float distant = length(toEye);
        toEye /= distant;
        vec3 flatWay = normalize(cross(dFdx(place), dFdy(place)));
        if (dot(flatWay, toEye) < 0.0) flatWay = -flatWay;

        float fine = 1.0 - smoothstep(20.0, 110.0, distant);
        float broad = noise(place * vec3(0.09, 0.05, 0.09));
        // Far away, the small patterns give way to great ones, or they would only flicker.
        float remote = smoothstep(90.0, 320.0, distant);
        float middle = mix(noise(place * vec3(0.6, 0.3, 0.6) + broad * 3.0), noise(place * vec3(0.045, 0.03, 0.045)), remote);
        float grain = fine > 0.0 ? noise(place * 5.5) : 0.5;
        vec3 bumps = vec3(noise(place * 0.85 + 11.0), noise(place * 0.85 + 37.0), noise(place * 0.85 + 71.0)) - 0.5;
        vec3 small = fine > 0.0 ? vec3(noise(place * 4.0), noise(place * 4.0 + 19.0), noise(place * 4.0 + 43.0)) - 0.5 : vec3(0.0);
        vec3 normal = normalize(flatWay + bumps * 0.5 + small * 0.4 * fine);

        // Old snow lies on whatever faces up. The rest is bare ice, in bands that were once summers.
        float snow = smoothstep(0.68, 0.92, flatWay.y + (middle - 0.5) * 0.25);
        float bands = smoothstep(0.35, 0.75, mix(noise(vec3(place.x * 0.02, place.y * 0.55 + broad * 5.0, place.z * 0.02)), noise(vec3(place.x * 0.004, place.y * 0.06, place.z * 0.004)), remote));
        float cracks = 1.0 - smoothstep(0.0, 0.05, abs(noise(place * vec3(0.35, 0.16, 0.35) + 5.0) - 0.5));
        float down = clamp(-place.y / 110.0, 0.0, 1.0);
        vec3 pale = mix(vec3(0.76, 0.785, 0.805), vec3(0.5, 0.525, 0.55), down);
        vec3 deep = mix(vec3(0.38, 0.405, 0.43), vec3(0.13, 0.142, 0.158), down);
        vec3 ice = mix(deep, pale, clamp(bands * 0.6 + middle * 0.35 + cracks * 0.3 * fine, 0.0, 1.0));
        vec3 white = vec3(0.82, 0.835, 0.85) * (0.88 + 0.2 * grain * fine);
        vec3 body = mix(ice, white, snow);

        // The sky gets in from above, and less of it the deeper down.
        float open = place.y > -0.5 ? 1.0 : 0.05 + 0.95 * exp(place.y / 34.0);
        vec3 skyLight = airColour(vec3(0.0, 0.7, 0.0)) * 2.3 + airColour(vec3(0.6, 0.12, 0.5)) * 0.8;
        vec3 colour = body * skyLight * open * (0.55 + 0.45 * normal.y);
        colour += body * vec3(0.05, 0.053, 0.058) * night * smoothstep(-6.0, 0.0, place.y);
        // What little light there is deep down has come through the ice.
        colour += ice * vec3(0.17, 0.182, 0.2) * (0.3 + 0.55 * middle * bands) * smoothstep(0.1, 0.8, down) * (1.0 - snow * 0.6);

        // Low sun: it only reaches the top of the east wall, over the west rim.
        float over = place.y + max(0.0, place.x + 66.0) * 0.27 + (broad - 0.5) * 7.0;
        float lit = place.y > -0.3 ? 1.0 : smoothstep(-1.5, 2.0, over);
        float sunny = max(dot(normal, sunWay), 0.0) * lit * (1.0 - smoothstep(0.0, 0.7, night));
        colour += body * vec3(1.5, 1.38, 1.22) * sunny;

        // The keeper's lamps, waking outwards from the relay.
        float reached = 1.0 - smoothstep(wake - 30.0, wake, length(place - vec3(-40.0, -110.0, -184.0)));
        if (reached > 0.0 && place.y < -0.2) {
          float near = lampGlow(place, 3.5);
          float far = lampGlow(place, 130.0);
          float inside = smoothstep(-0.2, -2.5, place.y);
          colour += reached * inside * (body * vec3(1.5, 0.95, 0.5) * near * 1.5 + ice * vec3(0.92, 0.86, 0.78) * far * (0.1 + 0.32 * bands * middle + 0.2 * middle * middle));
        }

        for (int i = 0; i < 3; i++) {
          vec3 to = heaters[i].xyz - place;
          float away = dot(to, to);
          colour += body * vec3(1.0, 0.42, 0.13) * heaters[i].w * (0.35 + 0.65 * max(dot(normal, to) / sqrt(away + 0.01), 0.0)) * 13.0 / (3.0 + away);
        }

        vec3 toTorch = torch - place;
        float reach = length(toTorch);
        toTorch /= reach;
        float cone = smoothstep(0.78, 0.97, dot(-toTorch, torchWay));
        colour += body * vec3(1.0, 0.95, 0.86) * torchOn * (cone + 0.07) * (0.25 + 0.75 * max(dot(normal, toTorch), 0.0)) * 20.0 / (9.0 + reach * reach * 0.34);
        // Bare ice throws the torch straight back, in glints.
        float shine = pow(max(dot(normal, normalize(toEye + toTorch)), 0.0), 60.0) * (1.0 - snow);
        colour += vec3(0.8, 0.9, 1.0) * shine * torchOn * cone * 5.0 / (4.0 + reach * 0.5 + reach * reach * 0.12);
        float edge = pow(1.0 - max(dot(normal, toEye), 0.0), 4.0) * (1.0 - snow);
        colour += airColour(reflect(-toEye, normal)) * edge * open * 0.6;
        colour += vec3(0.7, 0.85, 1.0) * step(0.985, hash(floor(place * 26.0))) * snow * fine * (sunny + torchOn * cone * 3.0 / (3.0 + reach)) * 0.7;

        // Down in the canyon the far end fades into blue, and up on the ice into the sky.
        vec3 air = mix(airColour(vec3(-toEye.x, max(-toEye.y, 0.0), -toEye.z)), vec3(0.055, 0.06, 0.066) + vec3(0.3, 0.26, 0.21) * reached * 0.3, smoothstep(0.0, -55.0, place.y) * 0.85);
        colour = mix(colour, air, 1.0 - exp(-distant * mix(0.00055, 0.0021, smoothstep(0.0, -60.0, place.y))));
        gl_FragColor = vec4(colour, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
}

export function makeSkyMaterial(picture: THREE.Texture) {
  return new THREE.ShaderMaterial({
    uniforms: { ...iceUniforms, space: { value: picture } },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 way;
      void main() {
        way = position;
        // Exactly at the far plane, behind everything.
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D space;
      uniform vec3 holeWay;
      varying vec3 way;
      ${noiseShader}
      ${airShader}
      void main() {
        vec3 look = normalize(way);
        vec3 colour = airColour(look);
        float up = max(look.y, 0.0);
        // Thin high ice clouds, lit from below by the sun.
        vec2 sheet = look.xz / (up + 0.12);
        float veil = noise(vec3(sheet * vec2(0.5, 2.1), 1.0)) * 0.6 + noise(vec3(sheet * vec2(1.4, 6.0), 4.0)) * 0.4;
        float toSun = max(dot(look, sunWay), 0.0);
        colour += mix(vec3(0.2, 0.205, 0.215), vec3(0.8, 0.74, 0.66), pow(toSun, 3.0)) * smoothstep(0.42, 0.8, veil) * smoothstep(0.02, 0.2, up) * 0.42 * (1.0 - night);
        colour += vec3(1.0, 0.95, 0.86) * smoothstep(0.99955, 0.9998, dot(look, sunWay)) * 6.0 * (1.0 - night);

        vec3 cell = floor(look * 210.0);
        float star = step(0.9965, hash(cell)) * smoothstep(0.5, 0.0, length(fract(look * 210.0) - 0.5));
        colour += vec3(0.8, 0.88, 1.0) * star * night * smoothstep(0.02, 0.25, up) * (0.3 + 1.4 * hash(cell + 9.0));

        vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), holeWay));
        vec3 above = cross(holeWay, side);
        float ahead = dot(look, holeWay);
        vec2 spot = vec2(dot(look, side), dot(look, above)) / max(ahead, 0.05);
        if (ahead > 0.5 && abs(spot.x) < 0.4 && abs(spot.y) < 0.24) {
          vec2 pixel = spot * vec2(-1.15, 2.044) + 0.5;
          vec3 stored = texture2D(space, pixel).rgb;
          float frame = smoothstep(0.4, 0.3, abs(spot.x)) * smoothstep(0.24, 0.16, abs(spot.y));
          vec3 light = stored * stored * 2.2;
          float hole = smoothstep(0.079, 0.075, length(spot * vec2(1.0, 1.0)));
          colour = mix(colour, colour * 0.25, hole * frame * night);
          colour += light * frame * mix(0.3, 1.0, night);
        }
        gl_FragColor = vec4(colour, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
}

/** The keeper's lamps as points of light that never get smaller than a dot. */
export function makeLampMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...iceUniforms, height: { value: 800 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float wake, height;
      varying float on, far;
      void main() {
        vec4 seen = viewMatrix * vec4(position, 1.0);
        far = length(seen.xyz);
        on = smoothstep(0.0, 14.0, wake - length(position - vec3(-40.0, -110.0, -184.0)));
        // They catch with a flash, and settle.
        on *= 1.0 + 1.6 * smoothstep(45.0, 14.0, wake - length(position - vec3(-40.0, -110.0, -184.0)));
        gl_Position = projectionMatrix * seen;
        gl_PointSize = on > 0.0 ? clamp(height * 2.4 / far, 3.0, 220.0) : 0.0;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float on, far;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        if (r > 1.0 || on <= 0.0) discard;
        float glow = pow(1.0 - r, 3.0) * 0.55 + smoothstep(0.24, 0.08, r) * 1.1;
        gl_FragColor = vec4(vec3(1.0, 0.68, 0.36) * glow * on * exp(-far * 0.0011), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
}
