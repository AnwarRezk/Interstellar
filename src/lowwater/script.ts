import { ultron, type Line } from "../guide/cast";

const okafor = (text: string, seconds: number): Line => ({ speaker: "Okafor", text, seconds });
const you = (text: string, seconds: number): Line => ({ speaker: "You", text, seconds });

/** A quiet search that turns into a race. One minute here is two months on Earth. */
export const lines = {
  arriving: okafor("Relay Four went down eight months ago. It was carrying everyone's messages. Its memory should still be out there, calling.", 7.5),
  shallow: ultron("Water in every direction. I've found one patch you can stand in."),
  down: ultron("We're down. The wreck is spread out ahead of us, in a line. I can hear three pieces. Start with the antenna, by the leaning mast."),
  slow: ultron("You weigh a third more here, and the water does the rest. Don't fight it. Lean, and keep walking."),
  mast: ultron("Antenna, good. The power cell is next, further out. Look for the blinking lamp."),
  drumSeen: ultron("That's a mail drum, still sealed. Leave it for now. We can pick it up on the way back."),
  cell: ultron("Cell's still warm. Eight months in the sea by Okafor's clock, and four minutes by its own. The memory is last, and furthest out."),
  odd: ultron("Strange. The water was at your knees when we landed. It's lower now."),
  memory: ultron("That's it, under the sand. Hold on and pull."),
  got: you("Got it. Ultron, where is the water going?", 4),
  see: ultron("West. All of it. Look at the horizon. That isn't the horizon."),
  run: ultron("Six hundred and fifty metres high, and coming straight for us. Back to me. Now."),
  sandbars: ultron("Stay on the pale sand where you can. You can run on it. The water only lets you wade."),
  drumChoice: ultron("The mail drum is right ahead. It's heavy. Take it and you'll be slower. Leave it, and it's gone for good. Your call."),
  drumTaken: ultron("You've got it. Then move like you mean to keep it."),
  half: ultron("Halfway. Don't look at it. All right, look once. Now run."),
  returning: ultron("The water's coming back. Push through it, I'm right here."),
  close: ultron("Hatch is open. Come on, come on."),
  behind: ultron("I'm heading for you, but I can't come out there. Keep moving. Keep moving."),
  aboard: ultron("You're in. The engines swallowed half the sea. Hold the burn and blow them clear."),
  clear: ultron("There they are! Keep burning. Up, and don't stop."),
  letGo: ultron("Don't let go of the burn!"),
  face: ultron("It's lifting us. Good. Let it. Climb with it."),
  over: you("We're over. We're over the top.", 4),
  more: ultron("Now look behind it. There's another one. And another. They've been going round this world since before there were ships."),
  endDrum: okafor("The memory came through whole. And you brought the drum. There's a queue at my door, and nobody in it is saying a word. They're all just reading.", 11),
  endNoDrum: okafor("The memory came through whole. The drum stayed there, then. You came back. I'll tell them that was the right way round.", 10)
} satisfies Record<string, Line>;
