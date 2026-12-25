export type LineId =
  | "arrive"
  | "landed"
  | "secured"
  | "breaker"
  | "wrongPump"
  | "pumpsDone"
  | "log"
  | "gust"
  | "dishDone"
  | "bridge"
  | "lettersSent"
  | "aboard"
  | "replyWithLetters"
  | "replyWithout";

export interface Line {
  speaker: "Okafor" | "You" | "Station";
  text: string;
  seconds: number;
}

/**
 * One minute on Miller's planet is about two months on Earth, so everyone else's time runs away from you.
 * The lines have to agree with that: 26 minutes here is a little over four years there.
 * Ines Okafor is the dispatcher at the far end of the mail route.
 */
export const lines: Record<LineId, Line> = {
  arrive: { speaker: "Okafor", text: "Relay Four stopped answering. Look for one orange light, and put down beside it.", seconds: 7 },
  landed: { speaker: "You", text: "I'm down. The whole pad is moving. Tying her on before I go anywhere.", seconds: 5 },
  secured: { speaker: "Okafor", text: "Your landing report took a week to reach me. Power first: the breaker is in the pump hall, down the stairs.", seconds: 8 },
  breaker: { speaker: "Station", text: "Main bus live. Pumps on standby. Follow the start order on the wall.", seconds: 6 },
  wrongPump: { speaker: "Station", text: "Start order fault. Breaker open.", seconds: 4 },
  pumpsDone: { speaker: "You", text: "She's draining. Control room door just opened. Heading up.", seconds: 5 },
  log: { speaker: "You", text: "This clock says the last crew left twenty-six minutes ago. Their cup is still warm. Okafor, how long is it for you?", seconds: 8 },
  gust: { speaker: "Okafor", text: "Four years and four months. Turn the dish back to the wormhole, and hold on when it blows.", seconds: 7 },
  dishDone: {
    speaker: "Okafor",
    text: "There you are! I had a birthday waiting for that signal. The hull is going, so get out. The old letters are still in the control room, if you want to spend the time.",
    seconds: 11
  },
  bridge: { speaker: "You", text: "The bridge just lost its middle. I'll have to jump it.", seconds: 5 },
  lettersSent: { speaker: "Station", text: "Four hundred and twelve letters sent.", seconds: 5 },
  aboard: { speaker: "You", text: "Clamps off. Going up.", seconds: 4 },
  replyWithLetters: {
    speaker: "Okafor",
    text: "The letters are landing now. A man here just read one from his mother. He is older than she was when she wrote it.",
    seconds: 10
  },
  replyWithout: {
    speaker: "Okafor",
    text: "The relay is up. The old letters went down with the station. You made the right call. I think you did.",
    seconds: 10
  }
};
