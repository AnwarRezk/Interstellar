import type { Cue } from "../mission/mission";
import { Score } from "./Score";

type Tone = { from: number; to: number; seconds: number; type: OscillatorType; level: number };

const tones: Partial<Record<Cue, Tone[]>> = {
  use: [{ from: 520, to: 700, seconds: 0.12, type: "sine", level: 0.2 }],
  radio: [{ from: 1250, to: 1250, seconds: 0.05, type: "square", level: 0.04 }],
  breaker: [{ from: 160, to: 45, seconds: 0.5, type: "sawtooth", level: 0.25 }],
  pump: [{ from: 38, to: 82, seconds: 1.4, type: "sawtooth", level: 0.2 }],
  fault: [{ from: 210, to: 150, seconds: 0.5, type: "square", level: 0.12 }],
  door: [{ from: 90, to: 60, seconds: 0.9, type: "triangle", level: 0.35 }],
  bridge: [{ from: 95, to: 24, seconds: 1.8, type: "sawtooth", level: 0.45 }],
  land: [{ from: 70, to: 28, seconds: 0.7, type: "triangle", level: 0.5 }],
  thump: [{ from: 80, to: 40, seconds: 0.16, type: "triangle", level: 0.35 }],
  fail: [{ from: 180, to: 40, seconds: 1.1, type: "sine", level: 0.3 }],
  done: [
    { from: 440, to: 440, seconds: 0.5, type: "sine", level: 0.14 },
    { from: 660, to: 660, seconds: 0.9, type: "sine", level: 0.14 }
  ]
};

/** Stand-in sound, generated in the browser until recorded effects replace it. */
export class StormAudio {
  /** The music, once sound has started. */
  score: Score | null = null;
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private filter: BiquadFilterNode | null = null;
  private wind: GainNode | null = null;
  private engine: GainNode | null = null;
  private engineTone: OscillatorNode | null = null;

  start() {
    if (this.context) return;
    try {
      const context = new AudioContext();
      const master = context.createGain();
      master.gain.value = 0;
      master.connect(context.destination);

      const noise = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
      const samples = noise.getChannelData(0);
      let last = 0;
      for (let index = 0; index < samples.length; index += 1) {
        last = last * 0.97 + (Math.random() * 2 - 1) * 0.03;
        samples[index] = last * 6;
      }
      const source = context.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      const wind = context.createGain();
      source.connect(filter).connect(wind).connect(master);
      source.start();

      const engineTone = context.createOscillator();
      engineTone.type = "sawtooth";
      engineTone.frequency.value = 42;
      const engineFilter = context.createBiquadFilter();
      engineFilter.frequency.value = 160;
      const engine = context.createGain();
      engine.gain.value = 0;
      engineTone.connect(engineFilter).connect(engine).connect(master);
      engineTone.start();

      Object.assign(this, { context, master, noise, filter, wind, engine, engineTone, score: new Score(context, master) });
    } catch {
      this.context = null;
    }
  }

  /** `air` is 1 where sound carries and 0 in space, where only the hull hums. */
  update(volume: number, storm: number, sheltered: boolean, thrust: number, air = 1) {
    if (!this.context || !this.master || !this.filter || !this.wind || !this.engine || !this.engineTone) return;
    const now = this.context.currentTime;
    this.master.gain.setTargetAtTime(volume, now, 0.1);
    this.filter.frequency.setTargetAtTime(sheltered ? 170 : 520 + storm * 900, now, 0.25);
    this.wind.gain.setTargetAtTime((sheltered ? 0.35 : 0.5 + storm * 0.5) * air, now, 0.25);
    this.engine.gain.setTargetAtTime(thrust * (0.12 + 0.28 * air), now, 0.2);
    this.engineTone.frequency.setTargetAtTime(38 + thrust * 40, now, 0.2);
  }

  play(cue: Cue) {
    const { context, master } = this;
    if (!context || !master) return;
    tones[cue]?.forEach((tone, index) => {
      const begin = context.currentTime + index * 0.12;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = tone.type;
      oscillator.frequency.setValueAtTime(tone.from, begin);
      oscillator.frequency.exponentialRampToValueAtTime(tone.to, begin + tone.seconds);
      gain.gain.setValueAtTime(tone.level, begin);
      gain.gain.exponentialRampToValueAtTime(0.001, begin + tone.seconds);
      oscillator.connect(gain).connect(master);
      oscillator.start(begin);
      oscillator.stop(begin + tone.seconds + 0.05);
    });
  }

  /** The relay's call, as the ship hears it: higher and cleaner the closer the nose is to it. */
  tone(clarity: number) {
    const { context, master } = this;
    if (!context || !master || clarity < 0.02) return;
    const pitch = 430 + 230 * clarity;
    // The tone, and two echoes off the ice.
    [0, 0.34, 0.68].forEach((late, echo) => {
      const begin = context.currentTime + late;
      const level = (0.015 + 0.17 * clarity ** 1.6) * 0.34 ** echo;
      [1, 1.503].forEach((step, voice) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = pitch * step;
        gain.gain.setValueAtTime(0.0001, begin);
        gain.gain.exponentialRampToValueAtTime(level * (voice ? 0.3 * clarity + 0.02 : 1), begin + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, begin + 0.9);
        oscillator.connect(gain).connect(master);
        oscillator.start(begin);
        oscillator.stop(begin + 0.95);
      });
    });
  }

  /** A boot on wood. */
  footstep(strength: number) {
    const { context, master } = this;
    if (!context || !master) return;
    const now = context.currentTime;
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.type = "triangle";
    const pitch = 82 + Math.random() * 26;
    tone.frequency.setValueAtTime(pitch * 1.7, now);
    tone.frequency.exponentialRampToValueAtTime(pitch, now + 0.03);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.17 * strength + 0.001, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    tone.connect(gain).connect(master);
    tone.start(now);
    tone.stop(now + 0.13);
  }

  /** A leg going into water: a soft burst of noise, longer and lower the deeper it is. */
  splash(strength: number, depth: number) {
    const { context, master, noise } = this;
    if (!context || !master || !noise) return;
    const now = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 0.7;
    const wet = Math.min(1, depth / 0.4);
    filter.frequency.setValueAtTime(1500 - 700 * wet + Math.random() * 300, now);
    filter.frequency.exponentialRampToValueAtTime(500, now + 0.2 + wet * 0.25);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime((0.12 + 0.3 * wet) * strength + 0.001, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.16 + wet * 0.4);
    source.connect(filter).connect(gain).connect(master);
    source.start(now, Math.random() * 3, 0.7);
  }

  setPaused(paused: boolean) {
    void (paused ? this.context?.suspend() : this.context?.resume())?.catch(() => undefined);
  }

  stop() {
    void this.context?.close().catch(() => undefined);
    this.context = null;
    this.score = null;
  }
}
