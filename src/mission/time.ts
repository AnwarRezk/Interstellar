import { daysPerSecond } from "./mission";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Time that has passed on Earth for this many seconds on Miller's planet. */
export function earthTime(seconds: number) {
  const days = Math.floor(seconds * daysPerSecond);
  if (days < 30) return plural(days, "day");
  const months = Math.floor(days / 30.44);
  if (months < 12) return plural(Math.max(1, months), "month");
  const rest = months % 12;
  return plural(Math.floor(months / 12), "year") + (rest ? ` ${plural(rest, "month")}` : "");
}

export function watchTime(seconds: number) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
