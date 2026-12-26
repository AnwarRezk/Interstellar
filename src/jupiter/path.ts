/**
 * The way past Jupiter. The ship always flies "forward" over a ball: `turn` is how far round it has come, in radians,
 * and is 0 at the lowest point. Heights and sideways places are in units, with Jupiter `radius` units across its middle.
 * Everything that is drawn sits relative to the ship: x is right, y is away from Jupiter, and -z is forward.
 */
export const radius = 40000;
export const kmPerUnit = 71492 / radius;
/** Height of the skim above the cloud tops. */
export const lowHeight = 1000;
export const fallStart = -2.1;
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
/** How steeply the fall points down at Jupiter, in radians. */
export const fallSlope = (turn: number) => Math.atan2(eccentricity * Math.sin(turn), 1 + eccentricity * Math.cos(turn));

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

/** Where something above the clouds is, seen from the ship, with the curve of Jupiter taken into account. */
export function overClouds(ship: { x: number; y: number }, ahead: number, x: number, height: number): Place {
  const angle = ahead / radius;
  return {
    x: x - ship.x,
    y: (radius + height) * Math.cos(angle) - radius - ship.y,
    z: -(radius + height) * Math.sin(angle)
  };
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
