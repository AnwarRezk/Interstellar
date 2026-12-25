type Sound = "move" | "select" | "back" | "adjust";

const shapes: Record<Sound, { from: number; to: number; seconds: number; level: number }> = {
  move: { from: 1500, to: 1100, seconds: 0.025, level: 0.05 },
  adjust: { from: 1900, to: 1700, seconds: 0.02, level: 0.05 },
  select: { from: 240, to: 90, seconds: 0.13, level: 0.32 },
  back: { from: 170, to: 80, seconds: 0.11, level: 0.24 }
};

let context: AudioContext | null = null;

/** Short generated clicks for the menus: a switch being thrown, not a chime. */
export function playUi(sound: Sound, volume: number) {
  // Browsers keep sound off until the first click or key press.
  if (volume <= 0 || navigator.userActivation?.hasBeenActive === false) return;
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume();
    const { from, to, seconds, level } = shapes[sound];
    const now = context.currentTime;
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.type = "triangle";
    tone.frequency.setValueAtTime(from, now);
    tone.frequency.exponentialRampToValueAtTime(to, now + seconds);
    gain.gain.setValueAtTime(level * volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    tone.connect(gain).connect(context.destination);
    tone.start(now);
    tone.stop(now + seconds);
  } catch {
    // A menu without sound still works.
  }
}
