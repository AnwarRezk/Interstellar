import { ultron, type Line } from "../guide/cast";

const okafor = (text: string, seconds: number): Line => ({ speaker: "Okafor", text, seconds });
const you = (text: string, seconds: number): Line => ({ speaker: "You", text, seconds });
const station = (text: string, seconds: number): Line => ({ speaker: "Relay Three", text, seconds });

/** The quiet mission: a relay that can only be heard by a ship that says nothing. */
export const lines = {
  arriving: okafor("If Jupiter was kind, you can see the rings by now. Relay Three is somewhere inside them. It hasn't stopped calling. It has only got very quiet.", 10),
  down: ultron("Take us down to the marker. The rings look solid from here. They aren't."),
  inside: ultron("We're inside. All of this is ice. Now let go of the burn, because I can't hear anything over us."),
  silent: ultron("Listen. One small tone, every two seconds. Turn towards the bright side of the circle until all of it lights up."),
  fix: ultron("That's it, that's the relay. I've put a marker on it. Hold the burn for a moment to get us moving, then let go."),
  loud: ultron("All I can hear is us. Let go, and listen."),
  ice: ultron("Ice. We're fine. It's older than we are, so let's go round it."),
  iceAgain: ultron("Round it, please."),
  lost: ultron("We're drifting away from it. Turn until the tone is clear, and push."),
  near: ultron("There. See the lamp? There's no ice here, because that little moon sweeps it up. Steer for the lamp, and I'll dock us."),
  berth: ultron("I've got us. It's nearly out of power. Hold the switch to lend it ours. We'll go dark while you do."),
  slipped: ultron("It let go. Hold on until it can stand by itself."),
  awake: station("Relay Three. Charge accepted. One message held.", 4.5),
  message: { speaker: "Someone", text: "Hello, mail ship, if there is one. We still walk up to the mast every evening. Is anyone still coming?", seconds: 8 },
  choice: ultron("That came through the wormhole. We can answer, but it'll take the charge I need for our lamps. We'd cross in the dark. Or we keep the charge and say nothing. Your choice."),
  answered: you("This is the Godwit. We're coming. Leave a light on.", 4.5),
  dark: ultron("Sent. And there go the lamps. An Ultron who gives power away. That has to be a first."),
  kept: ultron("Then we keep our lamps. We'll be there soon enough to say it ourselves."),
  climb: ultron("Look up. The relay is waking its lamps, one after the other. They lead to the wormhole. Follow them, and hold the burn."),
  first: ultron("That ball at the end is the wormhole. The stars inside it aren't ours."),
  cross: ultron("Hold the middle. It doesn't pull, and it doesn't push much. It only looks impossible."),
  side: ultron("We're sliding to one side. Bring the nose back to the middle."),
  middle: you("Saturn's behind us. All of it. In a ball.", 4.5),
  throughLight: ultron("We're through. And there's a light out there, blinking. Somebody waited up."),
  throughAlone: ultron("We're through. No lights. Only stars I have no names for."),
  turnRound: ultron("Turn us round and point us at the way we came. Okafor will want to know."),
  call: you("Okafor, it's the Godwit. We're on the other side. The mail is through.", 5.5),
  replyWithLight: okafor("I wrote this one early, so I'd be there when you arrived. Somebody will have to tell me about the sky. I hope they left a light on.", 10),
  replyAlone: okafor("I wrote this one early, so I'd be there when you arrived. If nobody's waiting, keep going. They stopped expecting us, that's all.", 10),
  next: ultron("Relay Four is on the water world, close to something very heavy. Clocks run slow down there. We'll be quick.")
} satisfies Record<string, Line>;
