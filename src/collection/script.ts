import type { Line } from "../guide/cast";
import { ultron } from "../guide/cast";

const okafor = (text: string, seconds: number): Line => ({ speaker: "Okafor", text, seconds });
const you = (text: string, seconds: number): Line => ({ speaker: "You", text, seconds });

/** The mail run is closing. One pilot, one bag and one container are left. */
export const lines = {
  morning: okafor("Morning. Tide's out, the channel's lit, and you're the last pilot I have. Take the bag on the bench. It goes with you.", 8),
  bag: you("Light, for the last bag off Earth.", 4),
  bagReply: okafor("People stop writing when nobody answers. Wake the relays up, and they'll start again.", 7),
  wet: ultron("It's only mud. Take a run at the gap and jump."),
  wetAgain: ultron("The mud is winning. Run first, then jump at the last board."),
  aboard: ultron("Good morning. I'm Ultron. Yes, like the robot in the comics. That one had plans for the whole world. I only have plans for the mail."),
  allLamps: ultron("Every lamp. You've done this before."),
  early: ultron("We could follow the lamps. Or we could go now. All right, now."),
  letGo: ultron("High enough. Now let go."),
  tookOver: ultron("I'll do it. There."),
  quiet: ultron("There it is. I never talk during this part."),
  container: okafor("Container Nine slipped off its hook eleven days ago. Three years of mail, and it's been turning end over end ever since.", 9),
  holding: ultron("I'll keep us still. See the lamp on the end of it? Throw the line when that end faces us."),
  missed: ultron("Missed. Reeling in. Wait for the lamp to turn white, then throw."),
  caught: ultron("Got it. Hold the line tight while that end swings away. Let go while it comes back."),
  wrongWay: ultron("It's coming towards us, so the line is slack. Let go, and wait for it to swing away."),
  faster: ultron("That made it spin faster. Only pull while it swings away from us."),
  goodPull: ultron("Feel that? It's slowing. Again, when it swings away."),
  still: ultron("It's stopped. Winching it in."),
  stowed: you("I felt that through the floor. Container Nine is aboard.", 4.5),
  last: okafor("Then that's all of it. There is no Container Ten. When you leave, the mail run closes.", 7),
  choice: ultron("One sack tore loose. It's the blinking light, below us on the left. The way out is the big lamp, on the right. Your choice."),
  sack: ultron("Got it. One sack, slightly frozen."),
  burnWithSack: okafor("You went back for one sack. Good. Out there, nobody will tell you which ones matter. Jupiter is next.", 9),
  burnWithout: okafor("One sack short. I'll write to the senders myself. Go on, you're on time. Jupiter is next.", 9),
  farewell: okafor("My answers will take longer from here. Longer every time. Keep talking to me anyway.", 8)
} satisfies Record<string, Line>;
