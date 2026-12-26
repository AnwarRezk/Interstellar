import { ultron, type Line } from "../guide/cast";

const okafor = (text: string, seconds: number): Line => ({ speaker: "Okafor", text, seconds });
const you = (text: string, seconds: number): Line => ({ speaker: "You", text, seconds });
const relay = (text: string, seconds: number): Line => ({ speaker: "Relay Five", text, seconds });
const keeper = (text: string, seconds: number): Line => ({ speaker: "The keeper", text, seconds });

/** A relay that has said the same kind thing for eleven years, and what was true instead. */
export const lines = {
  arriving: okafor("Relay Five says all well. It has said so every morning for eleven years, in exactly the same words. Nobody is that well.", 9),
  nod: ultron("An empty world and an army of none. Some Ultrons would call that a throne. I call it a delivery."),
  battery: ultron("Take the battery from my side, by the orange lamp. The relay is at the bottom of the canyon, under the ice."),
  taken: ultron("Six cells. The relay needs three to wake up. The other three are for keeping you warm."),
  wayDown: ultron("The keeper cut steps into the wall. Go to the edge and keep the rope on your left."),
  firstHeater: ultron("That's one of the keeper's heaters. It costs a cell and warms you right through. Or walk past, and save the cell."),
  lit: ultron("There. Stand close until the frost is gone."),
  bridge: ultron("Straight across. The ice has held for ten thousand years. There's a gap in the middle, so take a run at it."),
  slab: ultron("There's a ledge down there, and you found it. The ladder on the left goes back up."),
  secondHeater: ultron("Another heater, on your left. Look at your visor. If you see frost, it's worth the cell."),
  cold: ultron("You're getting cold. The frost on your visor is your own breath. Find the next heater."),
  burned: ultron("You were freezing, so I burned a cell. You're welcome. Be quicker, or use the heaters."),
  noMore: ultron("The last three cells belong to the relay. Keep moving. Walking is warm, slowly."),
  keep: ultron("Not that one. The relay needs all three."),
  chute: ultron("The steps end here. The keeper went down the frozen fall. I've done the sums. Mostly."),
  landed: you("I'm down. Ultron, it's blue. All of it is blue.", 4.5),
  floor: ultron("Thick ice swallows the red light. You're a hundred metres deep. The mast with the dead lamp is Relay Five."),
  hatch: ultron("The hatch is at the foot of the mast. Climb down."),
  frozen: ultron("The relay is on the far wall. It's frozen over. Hold your heat pack to it."),
  thawed: ultron("That's clear. Now give it three cells."),
  slipped: ultron("Don't let go yet."),
  awake: relay("Relay Five. Good morning. All well.", 4),
  doubt: ultron("It said that before it checked. There's a log on the desk, to your right. Somebody taught it to say that."),
  log: keeper("Day 212. I've taught it to say all well. If they knew how bad the ice was, someone would climb down here for me, and I won't have that. I'll go home on the spring ship. Somebody should tell them, after.", 14.5),
  choiceSpare: ultron("They got home. The truth didn't. We can send this log to everyone on the route. You saved a cell, so it won't cost you your heat."),
  choiceCold: ultron("They got home. The truth didn't. We can send this log to everyone on the route, but it takes your suit's heat. It's a cold ride up. Your choice."),
  sent: relay("Correction sent. All was not well.", 4),
  sentSpare: ultron("Good. Eleven years late, and true. Up the ladder. It should be lighter out there."),
  sentCold: ultron("Sent. Your heat's gone with it. Up the ladder, and keep talking to me."),
  unsent: ultron("Then it stays a kind lie. Up you go."),
  lights: ultron("Look up. Those are the keeper's lamps. All of them."),
  lift: ultron("The lift has power now. It's the cage under the cable, past the mast."),
  riding: you("There must be thousands. One person put these up?", 4.5),
  ridingReply: ultron("One person, with a lot of winter to fill."),
  rideCold: ultron("Your hands are cold. Mine too, in a way. Look at the lamps. Nearly there."),
  rideWarm: ultron("You're warm, the relay's awake, and nothing fell on us. I'll note it down as unusual."),
  endSent: okafor("The log came through this morning. I read it twice. We've had relays saying all well for years. I'm going to ask every one of them again.", 10),
  endUnsent: okafor("Relay Five is loud and clear. All well, it says. I'd like to believe it. Did you see anything down there?", 9.5)
} satisfies Record<string, Line>;
