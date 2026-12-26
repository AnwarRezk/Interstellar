import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { noiseShader } from "../mission/atmosphere";
import type { Vec } from "../mission/pile";
import { waterHeight } from "./quay";

/** A paint colour and how much of it is left, from 0 to 1. */
export type Coat = readonly [colour: string, left: number];
export const bare: Coat = ["#000000", 0];

/** Collects boards and posts. All the wood on the quay draws in one call, and still no two boards look the same. */
export class Timber {
  private list: THREE.BufferGeometry[] = [];

  /** A sawn board between two corners. The grain runs along its longest side. */
  board(min: Vec, max: Vec, coat = bare) {
    const size = [0, 1, 2].map((axis) => max[axis] - min[axis]);
    const middle = [0, 1, 2].map((axis) => (max[axis] + min[axis]) / 2);
    const along = size.indexOf(Math.max(...size));
    const geometry = new THREE.BoxGeometry(size[0], size[1], size[2]);
    this.keep(geometry, along, size[along], coat, new THREE.Matrix4().makeTranslation(middle[0], middle[1], middle[2]));
  }

  /** A beam or a round post between two points. */
  post(from: Vec, to: Vec, radius: number, coat = bare, sides = 9, thin = 0.92) {
    const start = new THREE.Vector3(...from);
    const way = new THREE.Vector3(...to).sub(start);
    const length = way.length();
    const geometry = new THREE.CylinderGeometry(radius * thin, radius, length, sides);
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize());
    const place = start.addScaledVector(way, 0.5);
    this.keep(geometry, 1, length, coat, new THREE.Matrix4().compose(place, turn, new THREE.Vector3(1, 1, 1)));
  }

  /** One short length of a boat's side: an upright board from one point to another. */
  strake(from: THREE.Vector3, to: THREE.Vector3, tall: number, coat = bare) {
    const way = to.clone().sub(from);
    const long = way.length() * 1.03;
    const geometry = new THREE.BoxGeometry(0.03, tall, long);
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), way.normalize());
    this.keep(geometry, 2, long, coat, new THREE.Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), turn, new THREE.Vector3(1, 1, 1)));
  }

  private keep(geometry: THREE.BufferGeometry, along: number, length: number, [colour, left]: Coat, move: THREE.Matrix4) {
    const { position, normal } = geometry.attributes;
    const paint = new THREE.Color(colour);
    const seed = Math.random();
    const grain = new Float32Array(position.count * 4);
    const coat = new Float32Array(position.count * 4);
    const round = geometry instanceof THREE.CylinderGeometry;
    const radius = round ? geometry.parameters.radiusBottom : 0;
    for (let index = 0; index < position.count; index += 1) {
      const place = [position.getX(index), position.getY(index), position.getZ(index)];
      const out = [normal.getX(index), normal.getY(index), normal.getZ(index)].map(Math.abs);
      const face = out.indexOf(Math.max(...out));
      const across = round ? geometry.attributes.uv.getX(index) * Math.PI * 2 * radius : place[3 - along - (face === along ? (along + 1) % 3 : face)];
      grain.set([place[along] + length / 2, across, seed, length], index * 4);
      coat.set([paint.r, paint.g, paint.b, left], index * 4);
    }
    geometry.setAttribute("grain", new THREE.BufferAttribute(grain, 4));
    geometry.setAttribute("coat", new THREE.BufferAttribute(coat, 4));
    geometry.deleteAttribute("uv");
    this.list.push((geometry.index ? geometry.toNonIndexed() : geometry).applyMatrix4(move));
  }

  join() {
    return mergeGeometries(this.list)!;
  }
}

/** Old sea timber: silver on top, dark in the grain, flaking paint, nails, and weed up to the tide line. */
export function makeTimberMaterial() {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 grain, coat;\nvarying vec4 vGrain, vCoat;\nvarying vec3 where, facing;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGrain = grain;\nvCoat = coat;\nfacing = normal;\nwhere = (modelMatrix * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        #define OCTAVES 3
        varying vec4 vGrain, vCoat;
        varying vec3 where, facing;
        ${noiseShader}
        float slope = 0.0;
        float damp = 0.0;
        float rings(float along, float across, float seed) {
          float wander = noise(vec2(along * 0.7 + seed, across * 3.0)) * 0.05;
          return fbm(vec2(along * 0.55 + seed, (across + wander) * 21.0));
        }`
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        {
          float along = vGrain.x, across = vGrain.y, seed = vGrain.z * 91.0;
          float blur = fwidth(across) + fwidth(along) * 0.1;
          float ring = rings(along, across, seed);
          float fine = noise(vec2(along * 5.0 + seed, across * 190.0));
          fine = mix(fine, 0.5, smoothstep(0.004, 0.02, blur));
          float top = smoothstep(0.5, 0.9, facing.y);
          float tone = fract(vGrain.z * 17.3);
          vec3 wood = mix(vec3(0.1, 0.078, 0.06), vec3(0.29, 0.245, 0.195), smoothstep(0.2, 0.75, ring) * 0.8 + fine * 0.2);
          wood = mix(wood, vec3(dot(wood, vec3(0.4))) * vec3(1.12, 1.08, 1.0), 0.5 + 0.4 * tone * top);
          wood *= 0.6 + 0.75 * tone;
          float crack = smoothstep(0.74, 0.8, noise(vec2(along * 0.45 + seed * 3.0, across * 37.0))) * (1.0 - smoothstep(0.01, 0.05, blur));
          wood *= 1.0 - 0.75 * crack;
          slope = (rings(along, across + 0.006, seed) - ring) * (1.0 - smoothstep(0.008, 0.03, blur));

          float worn = fbm(vec2(along * 1.6 + seed, across * 7.0)) * 0.75 + ring * 0.35;
          float painted = vCoat.a > 0.0 ? 1.0 - smoothstep(vCoat.a - 0.05, vCoat.a + 0.05, worn) : 0.0;
          vec3 paint = vCoat.rgb * (0.7 + 0.45 * fbm(where.xy * 1.3 + where.z + seed * 0.1)) * (0.88 + 0.24 * tone);

          // Lines painted on the landing stage: a ring, and a bar on each side of it.
          bool stage = facing.y > 0.5 && abs(where.y) < 0.05 && where.z < 12.0 && where.z > -12.0;
          if (stage) {
            float far = length(where.xz);
            float line = smoothstep(0.02, 0.0, abs(far - 8.6) - 0.17);
            line = max(line, smoothstep(0.02, 0.0, abs(where.x) - 0.12) * step(9.3, far) * step(far, 11.0));
            line = max(line, smoothstep(0.02, 0.0, abs(where.z) - 0.12) * step(9.3, far) * step(far, 10.6));
            float left = 1.0 - smoothstep(0.42, 0.6, worn);
            painted = max(painted, line * left);
            paint = mix(paint, vec3(0.56, 0.47, 0.33), line);
          }
          diffuseColor.rgb = mix(wood, paint, painted);
          slope *= 1.0 - 0.5 * painted;

          // Two nails at each end of a board.
          if (vGrain.w > 1.0) {
            float end = min(along, vGrain.w - along);
            float nail = length(vec2(end - 0.11, abs(across) - 0.075));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.028, 0.018), (1.0 - smoothstep(0.008, 0.016 + blur, nail)) * (1.0 - smoothstep(0.02, 0.05, blur)));
            diffuseColor.rgb *= 1.0 - 0.4 * smoothstep(0.2, 0.0, end) * top;
          }
          if (stage) {
            // Years of engines.
            float burnt = smoothstep(7.5, 1.0, length((where.xz - vec2(0.0, 8.0)) * vec2(1.0, 0.75)) + (ring - 0.5) * 4.0);
            diffuseColor.rgb *= 1.0 - 0.72 * burnt;
          }
          // Weed and barnacles up to the high tide.
          float tide = where.y - ${waterHeight.toFixed(1)} + (ring - 0.5) * 0.5;
          float weed = 1.0 - smoothstep(0.5, 0.95, tide);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.012, 0.018, 0.01), vec3(0.045, 0.055, 0.02), ring), weed);
          float shells = smoothstep(0.76, 0.84, noise(vec2(along * 19.0, across * 21.0 + seed))) * smoothstep(1.0, 0.8, tide) * smoothstep(0.3, 0.6, tide);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.29, 0.25), shells * 0.8);

          // Dew lies on everything that faces up under the open sky.
          bool under = where.z > 39.9 && where.z < 48.1;
          damp = under ? 0.0 : top * smoothstep(0.36, 0.62, fbm(where.xz * 0.42 + 3.0)) * (1.0 - 0.3 * tone);
          damp = max(damp, weed);
          diffuseColor.rgb *= 1.0 - 0.38 * damp;
        }`
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(0.82, 0.24, damp);")
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
        {
          // The grain only leans the surface sideways, so its direction comes from the board and not from the pixels.
          vec3 across = dFdx(vViewPosition), down = dFdy(vViewPosition);
          vec3 one = cross(down, normal), two = cross(normal, across);
          vec3 sideways = dFdx(vGrain.y) * one + dFdy(vGrain.y) * two;
          normal = normalize(normal + normalize(sideways + 1e-9) * sign(dot(across, one)) * slope * (0.9 - 0.4 * damp));
        }`
      );
  };
  return material;
}
