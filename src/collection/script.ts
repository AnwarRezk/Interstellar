import type { Line } from "../guide/cast";
import { pell } from "../guide/cast";

const okafor = (text: string, seconds: number): Line => ({ speaker: "Okafor", text, seconds });
const you = (text: string, seconds: number): Line => ({ speaker: "You", text, seconds });

/** The mail run is closing. One pilot, one bag and one container are left. */
export const lines = {
  morning: okafor("Morning. Tide's out, the channel's lit, and you're the last pilot I have. Take the bag on the bench. It goes with you.", 8),
  bag: you("Light, for the last bag off Earth.", 4),
  bagReply: okafor("People stop writing when nobody answers. Wake the relays up, and they'll start again.", 7),
  wet: pell("It's only mud. Take a run at the gap and jump."),
  wetAgain: pell("The mud is winning. Run first, then jump at the last board."),
  aboard: pell("Good morning. I'm Pell. I do the dull parts of flying, and you do the rest."),
  allLamps: pell("Every lamp. You've done this before."),
  early: pell("We could follow the lamps. Or we could go now. All right, now."),
  letGo: pell("High enough. Now let go."),
  tookOver: pell("I'll do it. There."),
  quiet: pell("There it is. I never talk during this part."),
  container: okafor("Container Nine slipped off its hook eleven days ago. Three years of mail, and it's been turning end over end ever since.", 9),
  holding: pell("I'll keep us still. See the lamp on the end of it? Throw the line when that end faces us."),
  missed: pell("Missed. Reeling in. Wait for the lamp to turn white, then throw."),
  caught: pell("Got it. Hold the line tight while that end swings away. Let go while it comes back."),
  wrongWay: pell("It's coming towards us, so the line is slack. Let go, and wait for it to swing away."),
  faster: pell("That made it spin faster. Only pull while it swings away from us."),
  goodPull: pell("Feel that? It's slowing. Again, when it swings away."),
  still: pell("It's stopped. Winching it in."),
  stowed: you("I felt that through the floor. Container Nine is aboard.", 4.5),
  last: okafor("Then that's all of it. There is no Container Ten. When you leave, the mail run closes.", 7),
  choice: pell("One sack tore loose. It's the blinking light, below us on the left. The way out is the big lamp, on the right. Your choice."),
  sack: pell("Got it. One sack, slightly frozen."),
  burnWithSack: okafor("You went back for one sack. Good. Out there, nobody will tell you which ones matter. Jupiter is next.", 9),
  burnWithout: okafor("One sack short. I'll write to the senders myself. Go on, you're on time. Jupiter is next.", 9),
  farewell: okafor("My answers will take longer from here. Longer every time. Keep talking to me anyway.", 8)
} satisfies Record<string, Line>;
