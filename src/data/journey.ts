import type { Vector3Tuple } from "three";

export type PlanetVisualKind =
  | "earth"
  | "sun"
  | "moon"
  | "mars"
  | "asteroidBelt"
  | "jupiter"
  | "saturn"
  | "millerWater"
  | "mannIce"
  | "edmundHabitable"
  | "gargantua"
  | "wormhole"
  | "docking";

export type GamePhase =
  | "launch"
  | "cruise"
  | "flyby"
  | "scan"
  | "transition"
  | "arrival"
  | "completed";

export interface ScenicBody {
  id: string;
  visualKind: PlanetVisualKind;
  positionOffset: Vector3Tuple;
  radius: number;
  flybyIntensity: number;
  label: string;
}

export interface JourneyNode {
  id: string;
  label: string;
  position: Vector3Tuple;
  radius: number;
  visualKind: PlanetVisualKind;
  scanDuration?: number;
  scanText: string;
  nextNodeId?: string;
}

export interface JourneySegment {
  from: string;
  to: string;
  corridorWidth: number;
  maxSpeed: number;
  ambientColor: string;
  transitionKind: "none" | "wormhole" | "arrival";
  scenicBodies: ScenicBody[];
}

export interface ShipState {
  position: Vector3Tuple;
  velocity: Vector3Tuple;
  orientation: Vector3Tuple;
  throttle: number;
  boost: boolean;
  scanTargetId?: string;
}

export const journeyNodes: JourneyNode[] = [
  {
    id: "earth",
    label: "Earth Launch",
    position: [-126, -8, -96],
    radius: 70,
    visualKind: "earth",
    scanText: "Launch corridor aligned. Leaving the last blue horizon behind.",
    nextNodeId: "wormhole"
  },
  {
    id: "wormhole",
    label: "Saturn Wormhole",
    position: [220, 28, -9000],
    radius: 38,
    visualKind: "wormhole",
    scanDuration: 3.4,
    scanText: "Spacetime curvature stable. The Saturn anomaly is open.",
    nextNodeId: "docking"
  },
  {
    id: "docking",
    label: "Endurance Docking",
    position: [-130, 12, -10100],
    radius: 20,
    visualKind: "docking",
    scanText: "Docking rotation matched. The new galaxy is clear ahead.",
    nextNodeId: "miller"
  },
  {
    id: "miller",
    label: "Miller's Planet",
    position: [-620, -58, -12100],
    radius: 44,
    visualKind: "millerWater",
    scanDuration: 3.1,
    scanText: "Water world confirmed. Close enough to feel Gargantua, far enough to stand apart.",
    nextNodeId: "mann"
  },
  {
    id: "mann",
    label: "Mann's Planet",
    position: [-1220, -132, -14800],
    radius: 38,
    visualKind: "mannIce",
    scanDuration: 3.0,
    scanText: "Frozen atmosphere, fractured ice crust, weak landing beacon.",
    nextNodeId: "edmund"
  },
  {
    id: "edmund",
    label: "Edmund's Planet",
    position: [780, 120, -17800],
    radius: 42,
    visualKind: "edmundHabitable",
    scanDuration: 3.5,
    scanText: "Habitable signatures detected. Journey endpoint acquired."
  }
];

export const journeySegments: JourneySegment[] = [
  {
    from: "earth",
    to: "wormhole",
    corridorWidth: 105,
    maxSpeed: 150,
    ambientColor: "#88c5ff",
    transitionKind: "wormhole",
    scenicBodies: [
      {
        id: "sun",
        visualKind: "sun",
        positionOffset: [4200, 620, -6200],
        radius: 115,
        flybyIntensity: 0,
        label: "Sun"
      },
      {
        id: "moon-flyby",
        visualKind: "moon",
        positionOffset: [-110, 58, -300],
        radius: 19,
        flybyIntensity: 0.55,
        label: "Moon"
      },
      {
        id: "mars-flyby",
        visualKind: "mars",
        positionOffset: [-560, 62, -1350],
        radius: 22,
        flybyIntensity: 0.7,
        label: "Mars Flyby"
      },
      {
        id: "asteroid-belt",
        visualKind: "asteroidBelt",
        positionOffset: [220, -24, -3150],
        radius: 190,
        flybyIntensity: 0.95,
        label: "Asteroid Belt"
      },
      {
        id: "jupiter-flyby",
        visualKind: "jupiter",
        positionOffset: [980, -110, -5600],
        radius: 126,
        flybyIntensity: 0.9,
        label: "Jupiter Flyby"
      },
      {
        id: "saturn-flyby",
        visualKind: "saturn",
        positionOffset: [-820, -72, -8200],
        radius: 106,
        flybyIntensity: 1,
        label: "Saturn"
      }
    ]
  },
  {
    from: "wormhole",
    to: "docking",
    corridorWidth: 72,
    maxSpeed: 112,
    ambientColor: "#c6b4ff",
    transitionKind: "none",
    scenicBodies: []
  },
  {
    from: "docking",
    to: "miller",
    corridorWidth: 88,
    maxSpeed: 104,
    ambientColor: "#ffd992",
    transitionKind: "none",
    scenicBodies: [
      {
        id: "gargantua",
        visualKind: "gargantua",
        positionOffset: [1180, -112, -12450],
        radius: 185,
        flybyIntensity: 1,
        label: "Gargantua"
      }
    ]
  },
  {
    from: "miller",
    to: "mann",
    corridorWidth: 95,
    maxSpeed: 112,
    ambientColor: "#b7d5ff",
    transitionKind: "none",
    scenicBodies: []
  },
  {
    from: "mann",
    to: "edmund",
    corridorWidth: 110,
    maxSpeed: 118,
    ambientColor: "#ffe0a8",
    transitionKind: "arrival",
    scenicBodies: []
  }
];

export const nodeById = new Map(journeyNodes.map((node) => [node.id, node]));
