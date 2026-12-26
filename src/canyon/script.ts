import { ultron, type Line } from "../guide/cast";

const okafor = (text: string, seconds: number): Line => ({ speaker: "Okafor", text, seconds });
const you = (text: string, seconds: number): Line => ({ speaker: "You", text, seconds });
const relay = (text: string, seconds: number): Line => ({ speaker: "Relay Five", text, seconds });
const abara = (text: string, seconds: number): Line => ({ speaker: "Abara", text, seconds });
const keeper = (text: string, seconds: number): Line => ({ speaker: "The keeper", text, seconds });

/** A relay that has said the same kind thing for eleven years, and the person it was said for. */
export const lines = {
  arriving: okafor("Relay Five says all well. It has said so every morning for eleven years, in exactly the same words. Nobody is that well.", 9),
  nod: ultron("An empty world and an army of none. Some Ultrons would call that a throne. I call it a delivery."),
  battery: ultron("Take the battery from my side, by the orange lamp. The relay is at the bottom of the canyon, under the ice."),
  taken: ultron("Six cells. The relay needs three to wake up. The other three are for keeping you warm."),
  wayDown: ultron("The keeper cut steps into the wall. Go to the edge and keep the rope on your left."),
  clouds: ultron("Look up. Those clouds froze solid. Some of them weigh more than a city, and they stay up. I've stopped asking."),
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
  landed: you("I'm down. It's white all the way up. Even the sky.", 4.5),
  floor: ultron("You're a hundred metres deep. The base is straight ahead, snowed in up to its windows. That's Relay Five. No lights."),
  hatch: ultron("The doors are under the ice. Use the hatch, at the foot of the mast."),
  frozen: ultron("The relay is on the far wall. It's frozen over. Hold your heat pack to it."),
  thawed: ultron("That's clear. Now give it three cells."),
  slipped: ultron("Don't let go yet."),
  awake: relay("Relay Five. Good morning. All well.", 4),
  doubt: ultron("It said that before it checked. There's a log on the desk, to your right. Somebody taught it to say that."),
  log: keeper("Day 212. I've taught it to say all well. If they knew how bad the ice was, someone would climb down here for me, and I won't have that. I'll sleep until the spring ship comes. It's only a few weeks.", 14.5),
  podSpare: ultron("Nobody sends a ship when all is well. That was eleven years ago, and one pod is still running. The sleep room is behind you. The pod will want a cell, and you saved one."),
  podCold: ultron("Nobody sends a ship when all is well. That was eleven years ago, and one pod is still running. The sleep room is behind you. The pod needs heat, and all we have left is your suit's."),
  pods: ultron("Three pods. Two are empty. Clear the glass on the middle one."),
  face: you("There's somebody in here.", 3.5),
  asleep: relay("Keeper Abara. Asleep. All well.", 4),
  unlock: ultron("For once, it checked. Unlock the pod. Gently."),
  spring: abara("Is it spring?", 4),
  years: you("It's been eleven years.", 3.5),
  tooGood: abara("Eleven. I asked it to say all well. I didn't think it would be so good at it.", 6.5),
  heatGone: ultron("That was your suit's heat. The ride up will be cold. I'd have done the same, if I had a suit."),
  lead: abara("There's a lift. I built it. I know the way.", 4.5),
  choice: ultron("Tomorrow the relay will say all well again. You can send the true log from the desk, or leave it and climb out."),
  sent: relay("Correction sent. All was not well.", 4),
  sentReply: abara("Good. Now they can be cross with me in person.", 5),
  unsent: ultron("Then it stays a kind lie. Up you go."),
  lights: ultron("Look up. Those are the keeper's lamps. All of them."),
  lift: ultron("The lift has power now. It's the cage under the cable, past the mast."),
  riding: you("There must be thousands. You put all of these up?", 4.5),
  ridingReply: abara("It was a long winter. I wanted it to look like somebody lived here.", 6),
  rideCold: abara("You're shaking. That was your heat, wasn't it? Stand on this side, out of the wind.", 7),
  rideWarm: ultron("Two aboard, the relay's awake, and nothing fell on us. I'll note it down as unusual."),
  endSent: okafor("Abara's log came through this morning. I read it twice. Tell them their chair is still here. And I'm going to ask every relay on the route how it really is.", 11),
  endUnsent: okafor("Relay Five says all well. You say there are two of you coming back. One of you is going to have to explain that to me.", 10)
} satisfies Record<string, Line>;
