import * as THREE from "three";
import { noiseShader } from "./atmosphere";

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
}

/**
 * Painted steel that has stood in salt water: plates, seams, rust that runs down from the seams, and puddles.
 * It is worked out from the position on the station, so it needs no picture files and never repeats.
 */
export function wornMetal({ paint, rust, plates, grip = false, wet = 0.5, metalness = 0.15 }: WornMetal) {
  const material = new THREE.MeshStandardMaterial({ color: paint, roughness: 0.62, metalness });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 spot;\nvarying vec3 facing;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nspot = position;\nfacing = normal;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        #define OCTAVES 4
        varying vec3 spot;
        varying vec3 facing;
        ${noiseShader}
        float wornHeight = 0.0;
        float puddle = 0.0;
        float rusted = 0.0;
        `
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        {
          vec3 side = abs(facing);
          bool flat_ = side.y > max(side.x, side.z);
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
          float runs = flat_ ? 0.0 : fbm(vec2(face.x * 7.0, face.y * 0.55)) * (0.55 + 0.45 * below);
          float wear = grime * 0.62 + fine * 0.3 + runs * 0.42 + seam * 0.16;
          rusted = smoothstep(${(0.98 - rust * 0.55).toFixed(3)}, ${(1.1 - rust * 0.55).toFixed(3)}, wear + 0.18);
          vec3 rustColour = mix(vec3(0.075, 0.026, 0.012), vec3(0.2, 0.088, 0.04), fine);
          diffuseColor.rgb = mix(diffuseColor.rgb * (0.62 + 0.62 * grime), rustColour, rusted);
          diffuseColor.rgb *= 1.0 - 0.55 * seam;
          diffuseColor.rgb *= 1.0 - 0.32 * smoothstep(0.5, 0.8, runs);
          wornHeight += fine * 0.006 * (1.0 + rusted * 2.0);
          ${
            grip
              ? /* glsl */ `
          if (flat_) {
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
          puddle = (flat_ && facing.y > 0.0) ? smoothstep(${(0.72 - wet * 0.4).toFixed(3)}, ${(0.86 - wet * 0.4).toFixed(3)}, fbm(face * 0.55 + 11.0)) : 0.0;
          diffuseColor.rgb *= 1.0 - 0.45 * puddle;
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
          normal = normalize(mix(bumped, normal, puddle * 0.9));
        }`
      );
  };
  // Materials with different settings need different programs.
  material.customProgramCacheKey = () => JSON.stringify([rust, plates, grip, wet]);
  return material;
}
