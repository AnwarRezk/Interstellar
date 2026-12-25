import { controlRoom, hall } from "./level";

const n = (value: number) => value.toFixed(2);

/** True under a roof. Rain and spray use it, so they stay outside but can still be seen through the door and down the stairs. */
export const shelterShader = /* glsl */ `
  bool sheltered(vec3 p) {
    bool room = p.x > ${n(controlRoom.x0 - 0.3)} && p.x < ${n(controlRoom.x1 + 0.3)} && p.z > ${n(controlRoom.z0 - 0.3)} && p.z < ${n(controlRoom.z1 + 0.3)} && p.y < ${n(controlRoom.roof)};
    bool below = p.x > ${n(hall.x0)} && p.x < ${n(hall.x1)} && p.z > ${n(hall.z0)} && p.z < ${n(hall.z1)} && p.y < 0.0;
    bool stairwell = p.x > -7.6 && p.x < -5.6 && p.z > -8.7 && p.z < -1.8;
    return room || (below && !stairwell);
  }
`;

/** Warm light from the outdoor lamps on anything small in the air. */
export const outdoorLamps = [
  [-26.6, 3, -2.2],
  [-8.4, 3, 1.9],
  [-6.6, 1.8, -9.2],
  [-1, 16.4, 1.7]
] as const;

export const lampGlowShader = /* glsl */ `
  vec3 lampGlow(vec3 p) {
    float sum = 0.0;
    ${outdoorLamps.map((place) => `{ vec3 d = p - vec3(${place.map(n).join(", ")}); sum += 1.0 / (0.5 + dot(d, d)); }`).join("\n    ")}
    return vec3(1.0, 0.55, 0.22) * sum;
  }
`;
