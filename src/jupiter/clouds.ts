import * as THREE from "three";
import type { Quality } from "../settings/settings";
import type { DropState } from "./drop";
import { radius, scenery, towers } from "./path";
import { mapGlsl, skyUniforms } from "./sky";

/** The part of the clouds that has towers in it: this far to each side of the way, and this far along it. */
const halfWide = 16000;
const long = 136000;
/** Above this the clouds close by are too small to see, and Jupiter's map takes over. */
const fadeFrom = 7000;
const fadeTo = 17000;

/** A tower flashes this many times a second, and its own number shifts it by up to this many flashes. */
export const flashRate = 0.36;
export const flashSpread = 7;

/** How much smaller than the picture the clouds are drawn, and how many steps each ray may take. They are soft, so it hardly shows. */
const detail: Record<Quality, { scale: number; steps: number }> = {
  low: { scale: 0.4, steps: 44 },
  medium: { scale: 0.5, steps: 64 },
  high: { scale: 0.6, steps: 80 }
};

/** Round billows of two sizes in a block that joins up with itself on every side. */
function makeBillows(size = 64) {
  let seed = 5;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  /** Bright in the middle of each cell and dark where cells meet. */
  const layer = (cells: number) => {
    const points = Float32Array.from({ length: cells ** 3 * 3 }, random);
    const values = new Float32Array(size ** 3);
    const cellOf = (x: number, y: number, z: number) => ((((z + cells) % cells) * cells + ((y + cells) % cells)) * cells + ((x + cells) % cells)) * 3;
    for (let index = 0; index < values.length; index += 1) {
      const x = ((index % size) / size) * cells;
      const y = ((Math.floor(index / size) % size) / size) * cells;
      const z = (Math.floor(index / size / size) / size) * cells;
      const [cx, cy, cz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
      let nearest = 1;
      for (let dz = -1; dz <= 1; dz += 1)
        for (let dy = -1; dy <= 1; dy += 1)
          for (let dx = -1; dx <= 1; dx += 1) {
            const at = cellOf(cx + dx, cy + dy, cz + dz);
            const [ox, oy, oz] = [cx + dx + points[at] - x, cy + dy + points[at + 1] - y, cz + dz + points[at + 2] - z];
            nearest = Math.min(nearest, ox * ox + oy * oy + oz * oz);
          }
      values[index] = 1 - Math.sqrt(nearest);
    }
    return values;
  };
  const [large, middle, small] = [layer(4), layer(8), layer(16)];
  const data = new Uint8Array(size ** 3 * 2);
  large.forEach((value, index) => {
    data[index * 2] = 255 * (value * 0.6 + middle[index] * 0.28 + small[index] * 0.12);
    data[index * 2 + 1] = 255 * (middle[index] * 0.6 + small[index] * 0.4);
  });
  const texture = new THREE.Data3DTexture(data, size, size, size);
  texture.format = THREE.RGFormat;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** Every tower has a number of its own, which sets when it flashes. It is kept as one byte in the map, so it is rounded the same way here. */
export const standing = [...towers, ...scenery].map((tower, index) => ({ ...tower, own: Math.floor(((index * 0.618) % 1) * 255) / 255 }));

/** For every place: how far the nearest tower is (3 of its own sizes at most), how high it stands, its size, and a number of its own. */
function makeTowerMap(cell = 125) {
  const columns = (halfWide * 2) / cell;
  const rows = long / cell;
  const data = new Uint8Array(columns * rows * 4).fill(255);
  standing.forEach((tower) => {
    const reach = tower.size * 3;
    const [x0, x1] = [tower.x - reach, tower.x + reach].map((x) => Math.floor((x + halfWide) / cell));
    const [y0, y1] = [tower.at - reach, tower.at + reach].map((at) => Math.floor(at / cell));
    for (let y = Math.max(0, y0); y <= Math.min(rows - 1, y1); y += 1)
      for (let x = Math.max(0, x0); x <= Math.min(columns - 1, x1); x += 1) {
        const far = Math.hypot((x + 0.5) * cell - halfWide - tower.x, (y + 0.5) * cell - tower.at) / reach;
        const spot = (y * columns + x) * 4;
        if (far * 255 < data[spot]) data.set([far * 255, (tower.height / 6000) * 255, (tower.size / 2000) * 255, Math.round(tower.own * 255)], spot);
      }
  });
  const texture = new THREE.DataTexture(data, columns, rows);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/**
 * The clouds close by, as real volumes: each point of the picture sends a ray through them that gathers light and is dimmed.
 * They are drawn into a smaller picture of their own, which the sky then lays over Jupiter.
 */
export class CloudLayer {
  private target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  private scene = new THREE.Scene();
  private view = new THREE.Camera();
  private uniforms = {
    billows: { value: makeBillows() },
    standing: { value: makeTowerMap() },
    map: skyUniforms.map,
    sun: skyUniforms.sun,
    time: skyUniforms.time,
    over: skyUniforms.over,
    aside: skyUniforms.aside,
    /** The camera: to the side, above the clouds, and along the way. */
    eye: { value: new THREE.Vector3() },
    turned: { value: new THREE.Matrix3() },
    lens: { value: new THREE.Vector2() },
    shown: { value: 1 }
  };
  private material = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    defines: { STEPS: detail.medium.steps },
    uniforms: this.uniforms,
    vertexShader: /* glsl */ `
      uniform mat3 turned;
      uniform vec2 lens;
      varying vec3 way;
      void main() {
        way = turned * vec3(position.xy * lens, -1.0);
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp sampler3D;
      uniform sampler3D billows;
      uniform sampler2D standing, map;
      uniform vec3 sun, eye;
      uniform float time, over, aside, shown;
      varying vec3 way;
      ${mapGlsl}
      const float reach = 26000.0;
      const float top = 4300.0;
      const float bottom = -1300.0;

      vec4 towerAt(vec3 p) {
        return texture2D(standing, vec2((p.x + ${halfWide.toFixed(1)}) / ${(halfWide * 2).toFixed(1)}, p.z / ${long.toFixed(1)}));
      }

      /** Roughly how far inside the clouds a place is, before the billows are carved out. Less than 0 is outside. */
      float body(vec3 p, vec4 tower) {
        // The deck rolls, in long waves that run with the wind.
        float roll = texture(billows, vec3(p.x / 11000.0, 0.3, p.z / 19000.0)).r;
        float deck = (roll - 0.55) * 1500.0 - 180.0 - p.y;
        // A tower is wide at the foot, narrows on the way up, and spreads a little where it stops rising.
        float size = tower.b * 2000.0;
        float high = tower.g * 6000.0;
        float share = p.y / high;
        float wide = 1.75 - 0.95 * sqrt(clamp(share * 1.9, 0.0, 1.0)) + 0.22 * smoothstep(0.55, 0.85, share);
        float column = (wide - tower.r * 3.0) * size;
        // The top is a dome.
        column -= max(0.0, column + p.y - high + size * 0.55) * 0.75;
        float blend = clamp(0.5 + (column - deck) / 500.0, 0.0, 1.0);
        return mix(deck, column, blend) + 125.0 * blend * (1.0 - blend);
      }

      /** How much cloud there is, from 0 to 1, and in y how deep in a crease between billows. */
      vec2 thick(vec3 p, float inside, float far) {
        vec3 drift = vec3(0.0, time * 5.0, 0.0);
        float large = texture(billows, (p - drift) / 3300.0).r - 0.52;
        float small = texture(billows, (p - drift * 1.6) / 1150.0).g - 0.5;
        float wisp = texture(billows, (p + drift) / 330.0).g - 0.5;
        float shape = inside + large * 1150.0 + small * 330.0 * smoothstep(26000.0, 6000.0, far) + wisp * 45.0 * smoothstep(6000.0, 1500.0, far);
        // Far edges are softer than one dot of the picture, so they never look like steps.
        return vec2(clamp(shape / (150.0 + far * 0.022), 0.0, 1.0), clamp(0.5 - large * 2.0 - small * 1.2 - wisp * 0.5, 0.0, 1.0));
      }

      void main() {
        vec3 look = normalize(way);
        // The way through the clouds: z runs forward here, and the ground curves away below.
        vec3 along = vec3(look.x, look.y, -look.z);
        float bend = (1.0 - look.y * look.y) / ${(radius * 2).toFixed(1)};
        float from = 25.0;
        if (eye.y > top) {
          float d = along.y * along.y - 4.0 * bend * (eye.y - top);
          if (along.y >= 0.0 || d <= 0.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
          from = 2.0 * (eye.y - top) / (-along.y + sqrt(d));
        }
        float limit = reach + eye.y * 2.0;
        // The same small shift for the same place in the picture, so that steps don't show as rings.
        float t = from + fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * (40.0 + from * 0.015);

        float light = sun.y;
        vec3 warm = mix(vec3(1.0, 0.33, 0.1), vec3(1.0, 0.95, 0.88), smoothstep(0.0, 0.34, light));
        float day = smoothstep(-0.1, 0.38, light);
        vec3 toSun = normalize(vec3(sun.x, max(sun.y, 0.06), -sun.z));
        float facing = dot(look, sun);
        // Clouds throw most light onwards, so they shine at the edges when the sun is behind them.
        float onward = 0.8 + 1.6 * pow(max(facing, 0.0), 8.0);
        vec3 hazeDay = mix(vec3(1.0, 0.36, 0.12), vec3(0.86, 0.8, 0.72), smoothstep(0.02, 0.4, light));
        vec3 haze = mix(vec3(0.012, 0.024, 0.045), hazeDay, smoothstep(-0.12, 0.3, light)) * 0.8;

        vec3 gathered = vec3(0.0);
        float clear = 1.0;
        vec3 tint = vec3(0.0);
        float before = t;
        for (int step_ = 0; step_ < STEPS; step_ += 1) {
          vec3 p = eye + along * t;
          p.y += bend * t * t;
          if (t > limit || clear < 0.02 || p.y < bottom || (p.y > top && along.y + 2.0 * bend * t > 0.0)) break;
          vec4 tower = towerAt(p);
          float inside = body(p, tower);
          float least = 45.0 + t * 0.024;
          if (inside < -480.0) {
            before = t;
            t += max(least, (-inside - 380.0) * 0.8);
            continue;
          }
          vec2 cloud = thick(p, inside, t);
          float dense = cloud.x;
          if (dense > 0.01) {
            if (tint.r == 0.0) {
              // The first touch: go back to where the cloud really begins, or its surface would look grainy.
              for (int tries = 0; tries < 4; tries += 1) {
                float middle = (before + t) * 0.5;
                vec3 q = eye + along * middle;
                q.y += bend * middle * middle;
                vec4 there = towerAt(q);
                float within = body(q, there);
                vec2 found = thick(q, within, middle);
                if (found.x > 0.01) {
                  t = middle;
                  p = q;
                  tower = there;
                  inside = within;
                  cloud = found;
                } else before = middle;
              }
              dense = max(cloud.x, 0.02);
              vec3 spot = normalize(vec3(p.x - eye.x, ${radius.toFixed(1)}, -(p.z - eye.z)));
              tint = cloudTops(map, spot, over, aside);
            }
            // How much cloud lies between here and the sun.
            float shade = 0.0;
            float hop = 110.0;
            vec3 q = p;
            for (int tap = 0; tap < 4; tap += 1) {
              q += toSun * hop;
              shade += thick(q, body(q, towerAt(q)), 9000.0).x * hop;
              hop *= 1.9;
            }
            float lit = exp(-shade * 0.0065) * 0.8 + exp(-shade * 0.0013) * 0.3;
            float open = clamp(1.0 - (inside + 250.0) / 1000.0, 0.2, 1.0) * (1.0 - 0.75 * cloud.y);
            // Pale ice on top, brown and red further down.
            float low = max(smoothstep(500.0, -420.0, p.y), 0.6 * smoothstep(3000.0, 300.0, p.y));
            vec3 colour = mix(mix(tint, vec3(0.93, 0.86, 0.76), 0.5), tint * vec3(0.74, 0.47, 0.29), clamp(low * 0.75 + cloud.y * 0.4, 0.0, 0.95));
            vec3 shone = colour * (warm * lit * onward * (1.25 - 1.05 * cloud.y) + mix(vec3(0.34, 0.3, 0.3), vec3(0.4, 0.27, 0.18), low) * open * 0.75) * day;
            shone += colour * vec3(0.022, 0.036, 0.065) * (0.4 + open);
            // Lightning: slow flashes from inside the towers, once it is dark enough to see them.
            float beat = time * ${flashRate} + tower.a * ${flashSpread.toFixed(1)};
            float part = fract(beat);
            float flash = smoothstep(0.0, 0.03, part) * exp(-part * 7.0) + 0.5 * smoothstep(0.2, 0.23, part) * exp(-max(part - 0.2, 0.0) * 9.0);
            float deep = tower.r * 3.0;
            shone += vec3(0.5, 0.6, 1.0) * (0.02 + flash * 0.9) * exp(-deep * deep * 1.8) * (0.35 + cloud.y) * smoothstep(-300.0, 900.0, p.y) * pow(1.0 - day, 2.0);

            float stay = exp(-dense * least * 0.013);
            float misty = 1.0 - exp(-t * t / 2.6e8);
            float edge = smoothstep(limit, limit * 0.6, t) * smoothstep(${halfWide.toFixed(1)} * 1.6, ${halfWide.toFixed(1)}, abs(p.x) * 0.8);
            stay = mix(1.0, stay, edge);
            gathered += clear * (1.0 - stay) * mix(shone, haze, misty);
            clear *= stay;
          }
          before = t;
          // Small steps beside a tower keep its outline clean. Over the open deck they would run out before the horizon.
          bool beside = tower.r < 0.75 && p.y > 300.0;
          t += dense > 0.01 ? least : max(beside ? 30.0 + t * 0.012 : least, -inside * 0.45);
        }
        gl_FragColor = vec4(gathered * shown, mix(1.0, clear, shown));
      }
    `
  });

  constructor() {
    const cover = new THREE.BufferGeometry();
    cover.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const mesh = new THREE.Mesh(cover, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  draw(gl: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, { ship, along }: DropState, quality: Quality) {
    const height = ship.y + camera.position.y;
    const shown = 1 - THREE.MathUtils.smoothstep(height, fadeFrom, fadeTo);
    skyUniforms.nearShown.value = shown;
    gl.getDrawingBufferSize(skyUniforms.screen.value);
    if (shown <= 0) return;

    const { scale, steps } = detail[quality];
    const { x: wide, y: tall } = skyUniforms.screen.value;
    this.target.setSize(Math.ceil(wide * scale), Math.ceil(tall * scale));
    if (this.material.defines.STEPS !== steps) {
      this.material.defines.STEPS = steps;
      this.material.needsUpdate = true;
    }
    const { eye, turned, lens, shown: share } = this.uniforms;
    camera.updateMatrixWorld();
    eye.value.set(ship.x + camera.position.x, height, along - camera.position.z);
    turned.value.setFromMatrix4(camera.matrixWorld);
    lens.value.set(camera.projectionMatrixInverse.elements[0], camera.projectionMatrixInverse.elements[5]);
    share.value = shown;
    skyUniforms.near.value = this.target.texture;
    const before = gl.getRenderTarget();
    gl.setRenderTarget(this.target);
    gl.render(this.scene, this.view);
    gl.setRenderTarget(before);
  }

  dispose() {
    skyUniforms.near.value = null;
    skyUniforms.nearShown.value = 0;
    this.target.dispose();
    this.material.dispose();
    this.uniforms.billows.value.dispose();
    this.uniforms.standing.value.dispose();
  }
}
