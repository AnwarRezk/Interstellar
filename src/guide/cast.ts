export type Speaker = "Ultron" | "Okafor" | "You" | "Station" | "Relay Three" | "Relay Five" | "The keeper" | "Abara" | "Someone";

export interface Line {
  speaker: Speaker;
  text: string;
  seconds: number;
}

/**
 * Ultron is the Godwit's flight system: calm, practical, and the one who teaches the controls.
 * The name is a nod to the comics villain, and only that: this one looks, talks and thinks like nobody but itself.
 * Ines Okafor runs the mail route from the far end of it, so their messages arrive late.
 */
export const roles: Record<Speaker, string> = {
  Ultron: "Godwit flight system",
  Okafor: "Dispatch, message from Earth",
  You: "",
  Station: "Relay Four",
  "Relay Three": "Saturn's rings",
  "Relay Five": "Mann's planet",
  "The keeper": "Log, eleven years old",
  Abara: "Keeper of Relay Five",
  Someone: "Message from beyond the wormhole"
};

/** How long a line stays up: enough to read it without hurrying. */
export const readingTime = (text: string) => Math.max(3.5, 1.6 + text.length * 0.062);

export const ultron = (text: string): Line => ({ speaker: "Ultron", text, seconds: readingTime(text) });
