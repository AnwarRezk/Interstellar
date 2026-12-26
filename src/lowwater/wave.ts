/** The shape of the wave, shared by the rules and the picture. Its front leans up like a wall; its back is long. */
export const waveHeight = 650;
/** √(g · h) for a wave this high under Miller's gravity: about 90 metres a second. */
export const waveSpeed = 91;
export const front = 620;
export const back = 1500;
const frontCurve = 1.9;
const riseCurve = 1.75;

/** Height of the water `ahead` metres in front of the crest. Negative is behind it. */
export function waterAt(ahead: number) {
  if (ahead >= front || ahead <= -back) return 0;
  if (ahead >= 0) return waveHeight * (1 - (ahead / front) ** (1 / frontCurve)) ** riseCurve;
  return waveHeight * Math.cos((-ahead / back) * (Math.PI / 2)) ** 1.4;
}

export const waveShape = /* glsl */ `
  const float waveHeight = ${waveHeight.toFixed(1)};
  // Up the front from 0 to 0.72, then down the back. Gives metres ahead of the crest, and height.
  vec2 waveProfile(float up) {
    float rise = min(up / 0.72, 1.0);
    float past = max((up - 0.72) / 0.28, 0.0);
    if (past <= 0.0) return vec2(${front.toFixed(1)} * pow(1.0 - rise, ${frontCurve}), waveHeight * pow(rise, ${riseCurve}));
    return vec2(-past * ${back.toFixed(1)}, waveHeight * pow(max(cos(past * 1.5707963), 0.0), 1.4));
  }
`;
