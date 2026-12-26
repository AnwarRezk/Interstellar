import { floorY } from "./path";

const between = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const smoothstep = (value: number, from: number, to: number) => {
  const share = between((value - from) / (to - from), 0, 1);
  return share * share * (3 - 2 * share);
};
const mix = (from: number, to: number, share: number) => from + (to - from) * share;

const hash = (x: number, y: number) => {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
};
function noise(x: number, y: number) {
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - ix, y - iy];
  const [sx, sy] = [fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)];
  return mix(mix(hash(ix, iy), hash(ix + 1, iy), sx), mix(hash(ix, iy + 1), hash(ix + 1, iy + 1), sx), sy);
}

/** The canyon bends away in both directions, far from the part that is walked on. */
export function bend(z: number) {
  const north = Math.max(0, -250 - z);
  const south = Math.max(0, z - 80);
  return 95 * (1 - Math.cos(north / 210)) * smoothstep(north, 0, 200) - 80 * (1 - Math.cos(south / 190)) * smoothstep(south, 0, 200);
}

/** 1 beside the path, where the wall has to be where the rules say it is, and 0 where it can do what it likes. */
function besidePath(side: 1 | -1, y: number, z: number) {
  const close = (from: { z: number; y: number }, to: { z: number; y: number }) => {
    const share = between((z - from.z) / (to.z - from.z), 0, 1);
    const height = mix(from.y, to.y, share);
    const aside = Math.max(0, Math.min(from.z, to.z) - 9 - z, z - Math.max(from.z, to.z) - 9);
    return (1 - smoothstep(aside, 0, 14)) * smoothstep(y, height - 12, height - 4) * (1 - smoothstep(y, height + 6, height + 15));
  };
  return side === 1
    ? Math.max(close({ z: 6, y: 0 }, { z: -52, y: -22 }), close({ z: 4, y: -46 }, { z: -53, y: -32 }))
    : close({ z: 4, y: -46 }, { z: -47, y: -66 });
}

/** Where the ice wall stands at a height and a place along the canyon. `side` is 1 for east and -1 for west. */
export function wallX(side: 1 | -1, y: number, z: number) {
  const straight =
    side === 1
      ? y > -30
        ? -4 * smoothstep(-y, 24.5, 29)
        : mix(-4, -29.5, smoothstep(-y, 49, 112) ** 1.2)
      : y > -70
        ? -62 - 7 * smoothstep(y, -44, -8)
        : mix(-62, -50.5, smoothstep(-y, 70, 112));
  // Columns, ribs and hollows. They only ever cut back into the wall.
  const ribs = Math.abs(noise(z * 0.075 + y * 0.012, y * 0.018 + side * 9) - 0.5) * 2;
  const blocks = noise(z * 0.22, y * 0.12 + side * 31);
  const depth = (ribs * 9 + blocks * 3.2) * (1 - smoothstep(-y, 85, 110) * 0.6);
  const wild = 1 - besidePath(side, y, z);
  return straight + side * (depth * wild + blocks * 0.35 * (1 - wild)) + bend(z);
}

/** The ground above, on both sides of the canyon, with hills far away. */
export function plainY(x: number, z: number) {
  const far = Math.max(0, Math.hypot(x + 31 - bend(z), Math.max(0, Math.abs(z + 20) - 60) * 0.4) - 90);
  const hills = noise(x / 420 + 7, z / 420) ** 2 * 190 + noise(x / 90, z / 90) * 14;
  return hills * smoothstep(far, 0, 900) + (noise(x / 23, z / 23) - 0.5) * 2.2 * smoothstep(far, -30, 60) * (Math.abs(x) > 45 ? 1 : 0);
}

/** How brightly the canyon as a whole is lit, once its lamps are on as far as `wake` metres from the relay. */
export const canyonLight = (wake: number) => smoothstep(wake, 0, 420);

/** The keeper's lamps hang on both walls in rows. The ice around them is lit by the same numbers. */
export const lampSpacing = 15;
export const lampRows = [-12, -36, -60, -86];

export function lampPlaces() {
  const places: { x: number; y: number; z: number }[] = [];
  for (let z = -1395; z < 1200; z += lampSpacing)
    for (const y of lampRows) for (const side of [1, -1] as const) places.push({ x: wallX(side, y, z) - side * 0.7, y, z });
  return places;
}

/** Heights at which the walls are cut into strips. */
export const wallHeights = Array.from({ length: 46 }, (_, index) => floorY * (1 - index / 45));
