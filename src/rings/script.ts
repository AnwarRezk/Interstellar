import { pell, type Line } from "../guide/cast";

const okafor = (text: string, seconds: number): Line => ({ speaker: "Okafor", text, seconds });
const you = (text: string, seconds: number): Line => ({ speaker: "You", text, seconds });
const station = (text: string, seconds: number): Line => ({ speaker: "Relay Three", text, seconds });

/** The quiet mission: a relay that can only be heard by a ship that says nothing. */
export const lines = {
  arriving: okafor("If Jupiter was kind, you can see the rings by now. Relay Three is somewhere inside them. It hasn't stopped calling. It has only got very quiet.", 10),
  down: pell("Take us down to the marker. The rings look solid from here. They aren't."),
  inside: pell("We're inside. All of this is ice. Now let go of the burn, because I can't hear anything over us."),
  silent: pell("Listen. One small tone, every two seconds. Turn until it's clear."),
  fix: pell("That's it. Push that way, then let go and listen again. We'll keep drifting."),
  loud: pell("All I can hear is us. Let go, and listen."),
  ice: pell("Ice. We're fine. It's older than we are, so let's go round it."),
  iceAgain: pell("Round it, please."),
  lost: pell("It's getting fainter. We're drifting away from it. Turn until the tone is clear."),
  near: pell("There. See the lamp? There's no ice here, because that little moon sweeps it up. Slow down and drift in."),
  berth: pell("I've got us. It's nearly out of power. We can lend it ours, but we'll go dark while we do."),
  slipped: pell("It let go. Hold on until it can stand by itself."),
  awake: station("Relay Three. Charge accepted. One message held.", 4.5),
  message: { speaker: "Someone", text: "Hello, mail ship, if there is one. We still walk up to the mast every evening. Is anyone still coming?", seconds: 8 },
  choice: pell("That came through the wormhole. We can answer, but it'll take the charge I need for our lamps. We'd cross in the dark. Your choice."),
  answered: you("This is the Godwit. We're coming. Leave a light on.", 4.5),
  dark: pell("Sent. And there go the lamps. I don't mind the dark. I've met it."),
  kept: pell("Then we keep our lamps. We'll be there soon enough to say it ourselves."),
  climb: pell("Look up. The relay is waking its lamps, one after the other. Follow them."),
  first: pell("That ball at the end is the wormhole. The stars inside it aren't ours."),
  cross: pell("Hold the middle. It doesn't pull, and it doesn't push much. It only looks impossible."),
  side: pell("We're sliding to one side. Bring the nose back to the middle."),
  middle: you("Saturn's behind us. All of it. In a ball.", 4.5),
  throughLight: pell("We're through. And there's a light out there, blinking. Somebody waited up."),
  throughAlone: pell("We're through. No lights. Only stars I have no names for."),
  turnRound: pell("Turn us round and point us at the way we came. Okafor will want to know."),
  call: you("Okafor, it's the Godwit. We're on the other side. The mail is through.", 5.5),
  replyWithLight: okafor("I wrote this one early, so I'd be there when you arrived. Somebody will have to tell me about the sky. I hope they left a light on.", 10),
  replyAlone: okafor("I wrote this one early, so I'd be there when you arrived. If nobody's waiting, keep going. They stopped expecting us, that's all.", 10),
  next: pell("Relay Four is on the water world, close to something very heavy. Clocks run slow down there. We'll be quick.")
} satisfies Record<string, Line>;
