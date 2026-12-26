/**
 * The way past Jupiter. The ship always flies "forward" over a ball: `turn` is how far round it has come, in radians,
 * and is 0 at the lowest point. Heights and sideways places are in units, with Jupiter `radius` units across its middle.
 * Everything that is drawn sits relative to the ship: x is right, y is away from Jupiter, and -z is forward.
 */
export const radius = 200000;
export const kmPerUnit = 71492 / radius;
/**
 * How far over the clouds one radian of `turn` is worth, low down. The clouds pass slower than the curve of Jupiter asks for,
 * because at the true speed nobody could steer round anything.
 */
export const track = 40000;
/** Height of the skim above the cloud tops. */
export const lowHeight = 1000;
export const fallStart = -1.7;
export const skimEnd = 1.3;
export const darkEnd = 2.8;
/** Where the sun stands, on the same circle as `turn`. */
export const sunAt = -0.8;
/** Where Saturn stands: up in front when the ship leaves the storms, and to the right of the ring so the two can't be confused. */
export const saturnAt = darkEnd + Math.PI / 2 - 0.3;
export const saturnSide = 0.24;
export const ringRadius = 1.76;

/** A little more than an escape orbit, so the ship only passes once. */
const eccentricity = 1.02;

export const fallHeight = (turn: number) => ((radius + lowHeight) * (1 + eccentricity)) / (1 + eccentricity * Math.cos(turn)) - radius;
/**
 * How steeply the nose points down at Jupiter, in radians: at the lowest point of the fall, which is where the ship is going,
 * and a little inside the edge of Jupiter while that is far away.
 */
export const fallSlope = (turn: number) => {
  if (turn > -1e-4) return 0;
  const lowest = radius + lowHeight;
  const inside = 0.14 * Math.min(1, turn * turn * 3);
  return -Math.atan2(radius + fallHeight(turn) - lowest * Math.cos(turn), -lowest * Math.sin(turn)) - inside;
};

/** Where the falling ship is over the clouds. It passes them at full speed far up, and settles to the speed of the skim. */
export const fallAlong = (turn: number) => track * turn + ((radius - track) * turn ** 3) / (turn * turn + 0.6);

export interface Place {
  x: number;
  y: number;
  z: number;
}

/** A direction in the sky that stays put while the ship goes round. `side` is how far it lies off the ship's circle. */
export function skyWay(at: number, turn: number, side = 0): Place {
  const level = Math.sqrt(1 - side * side);
  return { x: side, y: Math.cos(at - turn) * level, z: -Math.sin(at - turn) * level };
}

/** Storm clouds that stand up above the deck. Each row leaves one way through. */
export interface Row {
  at: number;
  gap: number;
  /** Which side of the gap has a tower. */
  sides: "left" | "right" | "both";
  size: number;
}

export const gapHalfWidth = 520;

export const rows: Row[] = [
  { at: 14000, gap: 750, sides: "left", size: 640 },
  { at: 23000, gap: -650, sides: "right", size: 700 },
  { at: 32000, gap: 500, sides: "both", size: 660 },
  { at: 41000, gap: -700, sides: "right", size: 760 },
  { at: 66000, gap: 600, sides: "left", size: 700 },
  { at: 76000, gap: -600, sides: "both", size: 660 },
  { at: 86000, gap: 650, sides: "left", size: 760 },
  { at: 96000, gap: -450, sides: "both", size: 700 },
  { at: 105500, gap: 550, sides: "left", size: 720 }
];

export interface Tower {
  at: number;
  x: number;
  size: number;
  height: number;
  row: number;
}

export const towers: Tower[] = rows.flatMap((row, index) =>
  [-1, 1]
    .filter((side) => row.sides === "both" || (row.sides === "left") === (side === -1))
    .map((side) => ({ at: row.at, x: row.gap + side * (gapHalfWidth + row.size), size: row.size, height: 2750 + row.size * 0.4, row: index }))
);

/** More clouds outside the lane, only to look at. */
export const scenery: Omit<Tower, "row">[] = Array.from({ length: 60 }, (_, index) => {
  const pick = (salt: number) => Math.abs(Math.sin(index * 127.1 + salt * 311.7) * 43758.5453) % 1;
  const size = 600 + pick(3) * 1000;
  return { at: 5000 + index * 2100 + pick(1) * 1500, x: (index % 2 ? 1 : -1) * (4300 + size * 0.5 + pick(2) ** 1.5 * 9500), size, height: 900 + pick(4) * 2700 };
});
