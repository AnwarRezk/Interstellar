import * as THREE from "three";
import { airUniforms, noiseShader } from "./atmosphere";
import { controlRoom, hall, hallFloor } from "./level";

const glsl = (...values: number[]) => `vec3(${values.map((value) => value.toFixed(2)).join(", ")})`;
const roomBox = [glsl(controlRoom.x0, 0, controlRoom.z0), glsl(controlRoom.x1, 4, controlRoom.z1)];
const hallBox = [glsl(hall.x0, hallFloor, hall.z0), glsl(hall.x1, -0.3, hall.z1)];

interface WornMetal {
  paint: string;
  /** 0 is fresh, 1 is mostly rust. */
  rust: number;
  /** Width and height of a plate in metres, or null for a single piece of metal. */
  plates?: [number, number];
  /** Raised grip pattern, for things that are walked on. */
  grip?: boolean;
  /** How much rain lies on top of it. */
  wet?: number;
  metalness?: number;
  /** Away from Relay Four: no rain falls on it, and it isn't in the station's rooms. */
  dry?: boolean;
}

/**
 * Painted steel that has stood in salt water: plates, seams, rust that runs down from the seams, and puddles.
 * It is worked out from the position on the station, so it needs no picture files and never repeats.
 */
export function wornMetal({ paint, rust, plates, grip = false, wet = 0.5, metalness = 0.15, dry = false }: WornMetal) {
  const material = new THREE.MeshStandardMaterial({ color: paint, roughness: 0.62, metalness });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.time = airUniforms.time;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 spot;\nvarying vec3 facing;\nvarying vec3 where;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nspot = position;\nfacing = normal;\nwhere = (modelMatrix * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        #define OCTAVES 3
        varying vec3 spot;
        varying vec3 facing;
        varying vec3 where;
        uniform float time;
        ${noiseShader}
        float wornHeight = 0.0;
        float puddle = 0.0;
        float rusted = 0.0;
        bool within(vec3 p, vec3 low, vec3 high) { return all(greaterThan(p, low - 0.02)) && all(lessThan(p, high + 0.02)); }
        // Corners of a room get less light than its middle.
        float corners(vec3 p, vec3 low, vec3 high, vec3 side) {
          vec3 near = max(min(p - low, high - p), 0.0);
          vec3 dark = 0.42 * exp(-near * 3.2) * (1.0 - step(0.7, side));
          return (1.0 - dark.x) * (1.0 - dark.y) * (1.0 - dark.z);
        }
        `
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        {
          vec3 side = abs(facing);
          bool flat_ = side.y > max(side.x, side.z);
          bool inRoom = ${!dry} && within(where, ${roomBox.join(", ")});
          bool inHall = ${!dry} && within(where, ${hallBox.join(", ")});
          vec2 face = flat_ ? spot.xz : side.x > side.z ? spot.zy : spot.xy;
          face += 0.013;
          float grime = fbm(face * 0.9 + 4.0);
          float fine = fbm(face * 5.5);
          float seam = 0.0;
          float below = 0.0;
          ${
            plates
              ? /* glsl */ `
          vec2 cell = face / vec2(${plates[0].toFixed(2)}, ${plates[1].toFixed(2)});
          vec2 plate = floor(cell);
          vec2 inside = fract(cell);
          vec2 edge = min(inside, 1.0 - inside) * vec2(${plates[0].toFixed(2)}, ${plates[1].toFixed(2)});
          float blur = fwidth(face.x) + fwidth(face.y);
          seam = 1.0 - smoothstep(0.012, 0.026 + blur, min(edge.x, edge.y));
          diffuseColor.rgb *= 0.86 + 0.26 * hash(plate + 3.0);
          // Bolts along the seams.
          vec2 bolt = vec2(abs(edge.x - 0.09), fract(face.y / 0.32) * 0.32 - 0.16);
          float head = (1.0 - smoothstep(0.014, 0.024, length(bolt))) * (1.0 - smoothstep(0.02, 0.08, blur));
          wornHeight += head * 0.012 - seam * 0.014;
          below = flat_ ? 0.0 : inside.y;
          `
              : ""
          }
          // Rust starts at seams and low down, then runs with the rain.
          float runs = 0.0;
          if (!flat_) runs = fbm(vec2(face.x * 7.0, face.y * 0.55)) * (0.55 + 0.45 * below);
          float wear = grime * 0.62 + fine * 0.3 + runs * 0.42 + seam * 0.16;
          rusted = smoothstep(${(0.98 - rust * 0.55).toFixed(3)}, ${(1.1 - rust * 0.55).toFixed(3)}, wear + 0.18);
          vec3 rustColour = mix(vec3(0.06, 0.028, 0.016), vec3(0.17, 0.092, 0.05), fine);
          diffuseColor.rgb = mix(diffuseColor.rgb * (0.62 + 0.62 * grime), rustColour, rusted);
          diffuseColor.rgb *= 1.0 - 0.55 * seam;
          diffuseColor.rgb *= 1.0 - 0.32 * smoothstep(0.5, 0.8, runs);
          wornHeight += fine * 0.006 * (1.0 + rusted * 2.0);
          ${
            grip
              ? /* glsl */ `
          if (flat_ && facing.y > 0.0) {
            vec2 tread = fract(face * 7.0) - 0.5;
            bool turned = mod(floor(face.x * 7.0) + floor(face.y * 7.0), 2.0) > 0.5;
            tread = turned ? vec2(tread.x + tread.y, tread.x - tread.y) : vec2(tread.x - tread.y, tread.x + tread.y);
            float bar = (1.0 - smoothstep(0.08, 0.16, abs(tread.x))) * (1.0 - smoothstep(0.36, 0.46, abs(tread.y)));
            bar *= 1.0 - smoothstep(0.03, 0.09, fwidth(face.x) + fwidth(face.y));
            wornHeight += bar * 0.0028;
            diffuseColor.rgb *= 1.0 + bar * 0.3;
          }`
              : ""
          }
          if (flat_ && facing.y > 0.0 && !inRoom) puddle = smoothstep(${(0.72 - wet * 0.4).toFixed(3)}, ${(0.86 - wet * 0.4).toFixed(3)}, fbm(face * 0.55 + 11.0));
          diffuseColor.rgb *= 1.0 - 0.45 * puddle;
          // Rain rings on the puddles.
          float close = 1.0 - smoothstep(0.012, 0.03, fwidth(face.x) + fwidth(face.y));
          if (${!dry} && puddle > 0.0 && close > 0.0 && !inHall) {
            vec2 tile = face / 0.42;
            float beat = time * 1.7 + hash(floor(tile)) * 7.0;
            vec2 centre = 0.3 + 0.4 * vec2(hash(floor(tile) + floor(beat)), hash(floor(tile) - floor(beat)));
            float reach = length(fract(tile) - centre) - fract(beat) * 0.3;
            wornHeight += sin(reach * 70.0) * exp(-reach * reach * 260.0) * (1.0 - fract(beat)) * 0.0022 * puddle * close;
          }
          if (inHall) {
            // Slime and salt up to the old waterline.
            float tide = 1.0 - smoothstep(-0.25, 0.1, where.y + 4.35 - grime * 0.5);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.3, 0.36, 0.3), tide);
            diffuseColor.rgb += vec3(0.05, 0.052, 0.045) * smoothstep(0.09, 0.0, abs(where.y + 4.3 - grime * 0.5)) * fine;
            diffuseColor.rgb *= corners(where, ${hallBox.join(", ")}, side);
          } else if (inRoom) {
            diffuseColor.rgb *= corners(where, ${roomBox.join(", ")}, side);
          }
        }`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor = mix(mix(roughnessFactor - ${(wet * 0.22).toFixed(3)}, 0.92, rusted), 0.07, puddle);`
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
        {
          vec3 across = dFdx(vViewPosition), down = dFdy(vViewPosition);
          vec3 one = cross(down, normal), two = cross(normal, across);
          float size = dot(across, one);
          vec3 lean = sign(size) * (dFdx(wornHeight) * one + dFdy(wornHeight) * two);
          vec3 bumped = normalize(abs(size) * normal + lean * 1.4);
          normal = normalize(mix(bumped, normal, puddle * 0.45));
        }`
      );
  };
  // Materials with different settings need different programs.
  material.customProgramCacheKey = () => JSON.stringify([rust, plates, grip, wet, dry]);
  return material;
}
