import { pieces, type Music, type PieceName } from "./pieces";

interface Playing {
  name: PieceName;
  /** One gain for each file. */
  gains: GainNode[];
  sources: AudioBufferSourceNode[];
  /** When the next round starts, on the clock of the audio context. */
  next: number;
}

/** Plays the score: one piece at a time, with a layer on top that comes and goes. */
export class Score {
  private readonly output: GainNode;
  private readonly buffers = new Map<string, Promise<AudioBuffer | null>>();
  private readonly ready = new Map<string, AudioBuffer>();
  private playing: Playing | null = null;
  private wanted: { name: PieceName; since: number } | null = null;

  constructor(
    private readonly context: AudioContext,
    destination: AudioNode
  ) {
    this.output = context.createGain();
    this.output.gain.value = 0;
    this.output.connect(destination);
  }

  /** Call it on every frame. */
  update({ piece, layer, leave }: Music, volume: number) {
    const now = this.context.currentTime;
    this.output.gain.setTargetAtTime(volume, now, 0.1);
    if (this.playing && this.playing.name !== piece) this.leave(leave);
    if (!piece) {
      this.wanted = null;
      return;
    }
    if (this.wanted?.name !== piece) {
      this.wanted = { name: piece, since: now };
      this.keepOnly([piece, ...pieces[piece].next]);
    }
    const { files, round } = pieces[piece];
    if (!this.playing) {
      if (!files.every((url) => this.ready.has(url))) return;
      const gains = files.map((_, index) => {
        const gain = this.context.createGain();
        gain.gain.value = index === 0 ? 1 : layer;
        gain.connect(this.output);
        return gain;
      });
      this.playing = { name: piece, gains, sources: [], next: now };
      // A piece that plays once belongs to a moment, so if it was slow to load it joins where it should be by now.
      this.startRound(round === null ? now - this.wanted.since : 0);
    } else if (round !== null && now > this.playing.next - 1) {
      this.startRound(0);
    }
    this.playing.gains[1]?.gain.setTargetAtTime(layer, now, 0.7);
  }

  /** Stops at once, for leaving a mission. */
  hush() {
    this.leave(0.02);
    this.wanted = null;
  }

  private startRound(late: number) {
    const { playing, context } = this;
    if (!playing) return;
    const { files, round } = pieces[playing.name];
    const at = Math.max(playing.next, context.currentTime);
    files.forEach((url, index) => {
      const source = context.createBufferSource();
      source.buffer = this.ready.get(url)!;
      source.connect(playing.gains[index]);
      source.start(at, late);
      source.onended = () => {
        playing.sources = playing.sources.filter((other) => other !== source);
      };
      playing.sources.push(source);
    });
    playing.next = round === null ? Infinity : at + round;
  }

  private leave(seconds: number) {
    const { playing, context } = this;
    if (!playing) return;
    const now = context.currentTime;
    playing.gains.forEach(({ gain }) => {
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(0, now, seconds / 4);
    });
    playing.sources.forEach((source) => source.stop(now + seconds * 1.5));
    this.playing = null;
  }

  /** Music takes a lot of memory once it is unpacked, so only this piece and the ones that may follow are kept. */
  private keepOnly(names: PieceName[]) {
    const urls = new Set(names.flatMap((name) => pieces[name].files));
    [...this.buffers.keys()].forEach((url) => {
      if (urls.has(url)) return;
      this.buffers.delete(url);
      this.ready.delete(url);
    });
    urls.forEach((url) => {
      if (this.buffers.has(url)) return;
      const loading = fetch(url)
        .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status)))))
        .then((data) => this.context.decodeAudioData(data))
        .catch((error) => {
          // The game plays on without music.
          console.error("Could not load a piece of the score", error);
          return null;
        });
      this.buffers.set(url, loading);
      void loading.then((buffer) => {
        if (buffer && this.buffers.get(url) === loading) this.ready.set(url, buffer);
      });
    });
  }
}
