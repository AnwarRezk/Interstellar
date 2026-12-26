export type Speaker = "Pell" | "Okafor" | "You" | "Station" | "Relay Three" | "Someone";

export interface Line {
  speaker: Speaker;
  text: string;
  seconds: number;
}

/**
 * Pell is the Godwit's flight system: calm, practical, and the one who teaches the controls.
 * Ines Okafor runs the mail route from the far end of it, so their messages arrive late.
 */
export const roles: Record<Speaker, string> = {
  Pell: "Godwit flight system",
  Okafor: "Dispatch, message from Earth",
  You: "",
  Station: "Relay Four",
  "Relay Three": "Saturn's rings",
  Someone: "Message from beyond the wormhole"
};

/** How long a line stays up: enough to read it without hurrying. */
export const readingTime = (text: string) => Math.max(3.5, 1.6 + text.length * 0.062);

export const pell = (text: string): Line => ({ speaker: "Pell", text, seconds: readingTime(text) });
