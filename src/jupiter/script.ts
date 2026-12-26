import { pell, type Line } from "../guide/cast";

const okafor = (text: string, seconds: number): Line => ({ speaker: "Okafor", text, seconds });
const you = (text: string, seconds: number): Line => ({ speaker: "You", text, seconds });

/** Jupiter throws the ship to Saturn, and takes the instruments as payment. */
export const lines = {
  falling: okafor("This left Earth forty minutes ago, so you're already falling. Go in low, burn hard, and let Jupiter throw you to Saturn. It's been done before. Not often, but", 11.5),
  radioLost: pell("That's the radio gone. Jupiter's radiation does that. It'll take more before we're out, so keep an ear on me."),
  lineUp: pell("First, put the marker in the middle of the picture."),
  lined: pell("That's the line. We'll pass just above the clouds."),
  shutter: pell("I have one shutter against the radiation. It's covering our marker. It could cover the recorded letters instead: three hundred voices, on tape. Your choice."),
  covered: pell("Done. The voices are safe. The marker won't last, but I'll talk you through."),
  kept: pell("Then the shutter stays on the marker. The tapes will have to take their chances."),
  rangeLost: pell("There goes the range. From here on, the bigger Jupiter looks, the closer we are."),
  ready: pell("Nearly at the bottom. That's where a burn counts most. Get ready to hold it."),
  skim: pell("Now. Hold the burn and stay low. Go round the tall clouds."),
  markerLostByDay: pell("The marker's gone. See the stripes in the clouds? They run the way we're going. Fly along them."),
  tooHigh: pell("We're high. Nose down a little. The burn is worth more near the clouds."),
  tooLow: pell("Too low. That glow is us. Nose up, gently."),
  good: pell("That's it. Right there. Jupiter is doing most of the work."),
  cloud: pell("That was a cloud. At this speed it's more of a wall. Go round the tall ones."),
  cloudAgain: pell("Round them. Not through."),
  sunset: pell("That's enough. Let go of the burn, and we'll glide round the night side."),
  markerLostByNight: pell("The marker's gone. Look for a thin bright line, straight ahead. That's Jupiter's ring. Follow it."),
  blind: pell("And those were my cameras. I can't see a thing. I can feel which way we lean, but you'll have to look for both of us."),
  blindReply: you("I see the line. I see lightning. I've got us.", 4.5),
  driftLeft: pell("I can feel us sliding left. Come right, until the line is ahead again."),
  driftRight: pell("I can feel us sliding right. Come left, until the line is ahead again."),
  star: pell("The storms are behind us. See the steady yellow star, up and to the right of the line? That's Saturn. Put the nose on it."),
  onStar: pell("If that's Saturn, burn. Hold it, and don't let go."),
  awake: pell("There's the range. There's the marker. And there's you. Hello. You flew that better than I would have."),
  voicesSafe: pell("All three hundred voices came through. One of them is humming."),
  voicesHurt: pell("About half the tapes are only hiss now. The paper letters are fine. Paper doesn't mind."),
  goesOn: okafor("But you're the one I'd ask. If you can hear this part, Jupiter let go of you. Saturn next.", 8)
} satisfies Record<string, Line>;

/** The parts of the ship that stop, in the words of the notice on the screen. */
export const instruments = {
  radio: "Long-range radio",
  range: "Range finder",
  marker: "Marker",
  cameras: "Pell's cameras"
} as const;

export type Instrument = keyof typeof instruments;
