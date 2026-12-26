"""The score for First collection, written as notes and played by small synthesised instruments.

    pip install numpy        (ffmpeg has to be on the path)
    python tools/score/compose.py

Writes the files in src/assets/score. Each looping piece has a fixed length in seconds plus a tail that rings on.
The game starts the next round at exactly that length, so rounds overlap and layers stay together (src/audio/Score.ts).

The tune is a mail pilot's whistle in D mixolydian, in six-eight time. It starts with the leap of a seventh, after the
call of a wading bird. It never comes home by itself: only the last piece does that, and only if no letter was left behind.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np

RATE = 44100
OUT = Path(__file__).resolve().parents[2] / "src/assets/score"
random = np.random.default_rng(9)

NAMES = {"C": 0, "C#": 1, "D": 2, "E": 4, "F": 5, "F#": 6, "G": 7, "A": 9, "B": 11}


def pitch(name):
    return 440 * 2 ** ((NAMES[name[:-1]] + 12 * (int(name[-1]) + 1) - 69) / 12)


# ---------------------------------------------------------------- instruments


def soft_noise(count, low, high):
    """Noise between two frequencies."""
    spectrum = np.fft.rfft(random.standard_normal(count))
    at = np.fft.rfftfreq(count, 1 / RATE)
    spectrum *= 1 / (1 + (low / np.maximum(at, 1)) ** 4) / (1 + (at / high) ** 4)
    made = np.fft.irfft(spectrum, count)
    return made / (np.abs(made).max() + 1e-9)


def pluck(freq, seconds, bright=0.5, damp=0.996):
    """A plucked gut string (Karplus-Strong), worked out one period at a time."""
    period = max(2, int(round(RATE / freq)))
    burst = random.uniform(-1, 1, period)
    for _ in range(int(6 - bright * 5)):
        burst = 0.5 * (burst + np.roll(burst, 1))
    # Plucked near one end.
    burst = burst - np.roll(burst, int(period * 0.17))
    burst -= burst.mean()
    rounds = int(seconds * RATE / period) + 2
    line = np.empty((rounds, period))
    line[0] = burst / (np.abs(burst).max() + 1e-9)
    keep = damp ** (220 / freq)
    for index in range(1, rounds):
        before = line[index - 1]
        line[index] = keep * (0.72 * before + 0.28 * np.roll(before, 1))
    raw = line.ravel()
    # The smoothing above also delays each round a little, so the string is stretched back into tune.
    real = RATE / (period + 0.28)
    count = int(seconds * RATE)
    made = np.interp(np.arange(count) * freq / real, np.arange(raw.size), raw, right=0)
    made *= np.minimum(1, np.arange(count) / 60)
    return made * np.minimum(1, (count - np.arange(count)) / (0.08 * RATE))


def bowed(freq, seconds, attack=0.7, release=0.9, warm=2.0, voices=4):
    """A small group of bowed strings."""
    count = int((seconds + release) * RATE)
    t = np.arange(count) / RATE
    made = np.zeros(count)
    for _ in range(voices):
        wobble = 0.0022 * np.sin(2 * np.pi * (random.uniform(4.4, 5.6) * t + random.uniform())) * np.minimum(1, t / 1.2)
        drift = random.normal(0, 0.0016)
        phase = 2 * np.pi * np.cumsum(freq * (1 + drift + wobble)) / RATE + random.uniform(0, 6)
        for harmonic in range(1, 13):
            if freq * harmonic > 9000:
                break
            body = 1 + 0.8 * np.exp(-(((freq * harmonic) - 480) / 260) ** 2) + 0.5 * np.exp(-(((freq * harmonic) - 1300) / 500) ** 2)
            made += np.sin(phase * harmonic + random.uniform(0, 6)) * body / harmonic**warm
    made += soft_noise(count, 1500, 5000) * 0.05
    swell = np.minimum(1, t / attack) ** 1.4 * np.minimum(1, np.maximum(0, (seconds + release - t) / release)) ** 1.4
    return made / voices * swell * (1 + 0.08 * np.sin(2 * np.pi * 0.21 * t + random.uniform(0, 6)))


def whistled(notes, unit):
    """A person whistling: one breath that slides from note to note. `notes` holds (name or None, length)."""
    total = sum(length for _, length in notes) * unit
    count = int((total + 0.5) * RATE)
    freq = np.zeros(count)
    loud = np.zeros(count)
    at = 0.0
    last = None
    for name, length in notes:
        begin, end = int(at * RATE), int((at + length * unit) * RATE)
        if name:
            goal = pitch(name)
            t = np.arange(end - begin) / RATE
            start = goal * 0.965 if last is None else last
            freq[begin:end] = goal + (start - goal) * np.exp(-t / 0.028)
            tremble = 0.006 * np.sin(2 * np.pi * 5.1 * t) * np.clip((t - 0.25) / 0.4, 0, 1)
            freq[begin:end] *= 1 + tremble
            shape = np.minimum(1, t / 0.05) * (1 - 0.35 * t / max(t[-1], 0.01))
            loud[begin:end] = shape * np.minimum(1, (t[-1] - t) / 0.07 + 0.12)
            last = goal
        else:
            freq[begin:end] = last or 440
            last = None
        at += length * unit
    freq[freq == 0] = freq[freq > 0][-1]
    smooth = np.hanning(700)
    loud = np.convolve(loud, smooth / smooth.sum(), "same")
    phase = 2 * np.pi * np.cumsum(freq) / RATE
    breath = soft_noise(count, 900, 3800)
    return loud * (np.sin(phase) + 0.05 * np.sin(2 * phase) + 0.07 * breath * (0.6 + 0.4 * np.sin(phase)))


def glass(freq, seconds=5.0, hard=0.4):
    """A struck glass bowl."""
    t = np.arange(int(seconds * RATE)) / RATE
    made = np.zeros(t.size)
    for ratio, level, decay in [(1, 1, 1.7), (1.003, 0.6, 1.9), (2.71, 0.34 * hard, 0.7), (5.15, 0.16 * hard, 0.3), (8.4, 0.06 * hard, 0.12)]:
        made += level * np.sin(2 * np.pi * freq * ratio * t + random.uniform(0, 6)) * np.exp(-t / decay)
    return made * np.minimum(1, t / 0.004) * np.minimum(1, (seconds - t) / 0.3)


def drum(size=1.0, hard=0.4):
    """A hand on a wide skin drum."""
    t = np.arange(int(0.9 * RATE)) / RATE
    tone = 62 / size
    phase = 2 * np.pi * np.cumsum(tone * (1 + 0.7 * np.exp(-t / 0.03))) / RATE
    skin = np.sin(phase) * np.exp(-t / (0.2 * size)) + 0.35 * np.sin(phase * 1.59) * np.exp(-t / 0.09)
    slap = soft_noise(t.size, 350, 2200) * np.exp(-t / 0.018) * hard
    return (skin + slap) * np.minimum(1, t / 0.002)


# ---------------------------------------------------------------- the mixing desk


class Piece:
    def __init__(self, bars, bar, tail):
        self.bar = bar
        self.length = bars * bar
        self.dry = np.zeros((int((self.length + tail) * RATE), 2))
        self.wet = np.zeros_like(self.dry)

    def put(self, sound, at, level=1.0, pan=0.0, room=0.3):
        """`at` in seconds. `pan` from -1 (left) to 1 (right). `room` is how far away it stands."""
        begin = max(0, int(at * RATE))
        sound = sound[: self.dry.shape[0] - begin]
        sides = np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)]) * level
        self.dry[begin : begin + sound.size] += sound[:, None] * sides * (1 - room * 0.6)
        self.wet[begin : begin + sound.size] += sound[:, None] * sides * room

    def finish(self, seconds=2.6, dark=3800, peak=0.7):
        """Adds the room, and evens out the level."""
        count = int(seconds * 1.6 * RATE)
        t = np.arange(count) / RATE
        size = 1 << int(np.ceil(np.log2(self.dry.shape[0] + count)))
        mix = self.dry.copy()
        for side in (0, 1):
            echo = soft_noise(count, 160, dark) * np.exp(-6.9 * t / seconds) * np.minimum(1, t / 0.02)
            echo = np.concatenate([np.zeros(int(0.024 * RATE)), echo])[:count]
            echo /= np.sqrt((echo**2).sum())
            sent = np.fft.rfft(self.wet[:, side] * 0.8 + self.wet[:, 1 - side] * 0.2, size) * np.fft.rfft(echo, size)
            mix[:, side] += np.fft.irfft(sent, size)[: mix.shape[0]] * 1.5
        fade = int(0.8 * RATE)
        mix[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 2
        mix /= np.abs(mix).max()
        return np.tanh(mix * 1.35) / np.tanh(1.35) * peak


# ---------------------------------------------------------------- the tune

# Pairs of (note, eighths). Two bars to a line.
CALL = [("D5", 2), ("C6", 1), ("A5", 3), ("B5", 2), ("G5", 1), ("E5", 3)]
RISE = [("F#5", 2), ("A5", 1), ("E6", 3), ("D6", 2), ("C6", 1), ("A5", 3)]
REACH = [("D5", 2), ("C6", 1), ("A5", 3), ("B5", 2), ("E6", 1), ("G6", 3)]
OPEN = [("F#6", 2), ("D6", 1), ("B5", 3), ("C6", 3), ("A5", 3)]
HOME = [("B5", 2), ("C6", 1), ("E6", 3), ("D6", 6)]
TUNE = CALL + RISE + REACH + OPEN

# One chord for each bar of the tune, from the bottom up.
CHORDS = [
    ["D3", "A3", "D4", "F#4"],
    ["E3", "B3", "E4", "G4"],
    ["F#3", "A3", "D4", "A4"],
    ["A2", "E3", "C4", "E4"],
    ["D3", "A3", "C4", "F#4"],
    ["E3", "B3", "D4", "G4"],
    ["G2", "D3", "B3", "D4"],
    ["C3", "G3", "C4", "E4"],
]
GOING_HOME = [["G2", "D3", "B3", "E4"], ["D3", "A3", "D4", "F#4"]]


def lower(notes, octaves):
    return [(name and name[:-1] + str(int(name[-1]) - octaves), length) for name, length in notes]


def late(amount=0.012):
    return random.normal(0, amount)


def picked(piece, chord, begin, level, pattern=(0, 2, 3, 1, 3, 2), skip=0.0, bright=0.5, pan=-0.25, seconds=2.6):
    """One bar of a chord, a string at a time, uneven the way fingers are."""
    unit = piece.bar / 6
    for step, string in enumerate(pattern):
        if string is None or (step and random.uniform() < skip):
            continue
        weight = 1 if step == 0 else 0.72 if step == 3 else 0.5
        piece.put(pluck(pitch(chord[string]), seconds, bright), begin + step * unit + abs(late()), level * weight * random.uniform(0.85, 1.1), pan + string * 0.08, 0.28)


def sung(piece, notes, begin, level, warm=1.9, pan=0.15, attack=0.35, room=0.5):
    """The tune on bowed strings."""
    unit = piece.bar / 6
    at = begin
    for name, length in notes:
        if name:
            piece.put(bowed(pitch(name), length * unit * 0.96, attack, 0.7, warm), at + late(0.01), level, pan, room)
        at += length * unit


def held(piece, chord, begin, bars, level, attack=1.6, room=0.6):
    for index, name in enumerate(chord):
        piece.put(bowed(pitch(name), bars * piece.bar, attack, 1.8, 2.3), begin, level * (1 if index == 0 else 0.62), -0.5 + index * 0.33, room)


# ---------------------------------------------------------------- the pieces


def quay():
    """Before sunrise. Somebody whistles, and an old string instrument answers."""
    piece = Piece(20, 2.4, 7)
    bar = piece.bar
    for index in range(20):
        chord = CHORDS[index % 8] if index < 16 else [CHORDS[0], CHORDS[7], CHORDS[6], CHORDS[0]][index - 16]
        thin = index < 4 or index >= 16
        picked(piece, chord, index * bar, 0.42, (0, None, 2, 3, None, 2) if thin else (0, 2, 3, 1, None, 2), 0.18, 0.35)
        if index % 2 == 0 and index >= 2:
            held(piece, [chord[0], chord[2]], index * bar, 2, 0.05)
    piece.put(whistled(CALL + RISE, bar / 6), 4 * bar, 0.1, 0.3, 0.55)
    piece.put(whistled(REACH + OPEN, bar / 6), 8 * bar, 0.1, 0.3, 0.55)
    for at, name in [(1, "A5"), (13.5, "D6"), (15, "C6"), (17, "A5"), (18.5, "E6")]:
        piece.put(glass(pitch(name)), at * bar, 0.05, -0.5, 0.7)
    return piece, piece.finish(2.4, 3400, 0.6)


def air(layer):
    """Low over the water. The second layer joins when the ship climbs."""
    piece = Piece(24, 1.72, 6)
    bar = piece.bar
    unit = bar / 6
    for index in range(24):
        chord = CHORDS[index % 8]
        begin = index * bar
        if layer == "low":
            picked(piece, chord, begin, 0.34, (0, 2, 3, 1, 3, 2), 0.0, 0.62, -0.3, 1.9)
            picked(piece, [name[:-1] + str(int(name[-1]) + 1) for name in chord], begin, 0.13, (None, 3, 1, None, 2, 3), 0.25, 0.7, 0.4, 1.5)
            piece.put(drum(1.1, 0.25), begin, 0.42, 0, 0.25)
            piece.put(drum(0.8, 0.45), begin + 3 * unit + late(0.006), 0.2, 0.1, 0.3)
            if index % 2:
                piece.put(drum(0.6, 0.6), begin + 5 * unit + late(0.006), 0.12, -0.2, 0.3)
            if index % 4 == 0:
                piece.put(bowed(pitch(chord[0]), 2 * bar, 0.5, 1.2, 1.9), begin, 0.1, 0, 0.4)
        else:
            held(piece, [name[:-1] + str(int(name[-1]) + 1) for name in chord[1:]], begin, 1, 0.1, 0.25, 0.55)
            piece.put(bowed(pitch(chord[0]) / 2, bar, 0.12, 0.5, 1.6), begin, 0.17, 0, 0.3)
            for step, weight in [(0, 1), (2, 0.4), (3, 0.75), (4, 0.35), (5, 0.55)]:
                piece.put(drum(1.35 if step == 0 else 0.9, 0.5), begin + step * unit + late(0.005), 0.44 * weight, -0.15 + step * 0.06, 0.35)
    if layer == "low":
        sung(piece, lower(TUNE, 1), 8 * bar, 0.15)
        piece.put(whistled(TUNE, unit), 16 * bar, 0.09, 0.35, 0.6)
    else:
        for start in (0, 8, 16):
            sung(piece, TUNE, start * bar, 0.105, 2.2, 0.25, 0.18)
            sung(piece, lower(TUNE, 1), start * bar, 0.12, 1.8, -0.25, 0.18)
    return piece, piece.finish(2.2, 4200, 0.62 if layer == "low" else 0.6)


def quiet():
    """The engines have stopped. Four notes of the tune, a long way apart."""
    piece = Piece(1, 12, 5)
    for at, name in [(3.2, "D5"), (4.3, "C6"), (5.6, "A5"), (8.6, "E6")]:
        piece.put(glass(pitch(name), 7, 0.25), at, 0.3, random.uniform(-0.3, 0.3), 0.85)
    for name in ("D3", "A3"):
        piece.put(bowed(pitch(name), 8, 4, 3, 2.5), 5, 0.12, 0, 0.7)
    return piece, piece.finish(5.5, 5200, 0.34)


def orbit(layer):
    """Nothing hurries up here. The second layer joins while the container is on the line."""
    piece = Piece(20, 3, 9)
    bar = piece.bar
    unit = bar / 6
    slow = [CHORDS[0], CHORDS[1], CHORDS[7], CHORDS[3], CHORDS[4], CHORDS[6], CHORDS[1], CHORDS[7], CHORDS[6], CHORDS[0]]
    for index, chord in enumerate(slow):
        begin = index * 2 * bar
        if layer == "wide":
            held(piece, chord, begin, 2, 0.085, 2.4, 0.75)
            for step, string in enumerate([3, 1, 2]):
                name = chord[string]
                piece.put(glass(pitch(name) * 2, 6, 0.3), begin + (0.5 + step * 3.5) * unit + abs(late(0.05)), 0.1, 0.6 - step * 0.6, 0.85)
        else:
            for beat in range(4):
                at = begin + beat * bar / 2
                piece.put(pluck(pitch(chord[0]), 1.1, 0.12, 0.988), at, 0.42 if beat % 2 == 0 else 0.26, -0.1, 0.3)
                piece.put(pluck(pitch(chord[2]), 0.9, 0.3, 0.988), at + 2 * unit + late(0.01), 0.17, 0.35, 0.35)
                piece.put(drum(1.5, 0.08), at, 0.22 if beat % 2 == 0 else 0.1, 0, 0.45)
            piece.put(bowed(pitch(chord[1]), 2 * bar, 2.6, 1.6, 1.8), begin, 0.09, 0.2, 0.55)
    if layer == "wide":
        sung(piece, lower(CALL, 1), 4 * bar, 0.12, 2.0, -0.2, 0.6, 0.75)
        sung(piece, lower(RISE, 1), 8 * bar, 0.12, 2.0, 0.2, 0.6, 0.75)
        piece.put(whistled(CALL, unit), 14 * bar, 0.07, 0.1, 0.85)
    return piece, piece.finish(4.6 if layer == "wide" else 2.8, 4600, 0.5 if layer == "wide" else 0.42)


def away(comes_home):
    """Leaving. The tune comes home only if every letter is aboard. If not, the last answer is missing."""
    piece = Piece(10, 1.82, 9)
    bar = piece.bar
    unit = bar / 6
    chords = CHORDS + (GOING_HOME if comes_home else [CHORDS[7], CHORDS[7]])
    for index, chord in enumerate(chords):
        begin = index * bar
        last = index >= 8
        if not last or comes_home:
            held(piece, chord, begin, 3 if index == 9 else 1, 0.1 + index * 0.006, 0.4, 0.55)
            piece.put(bowed(pitch(chord[0]) / 2, bar * (3 if index == 9 else 1), 0.25, 1.4, 1.7), begin, 0.13, 0, 0.35)
            picked(piece, chord, begin, 0.36, (0, 2, 3, 1, 3, 2) if index < 9 else (0, 1, 2, 3, None, None), 0, 0.55, -0.3, 2.4)
            piece.put(drum(1.35, 0.3), begin, 0.42, 0, 0.35)
            if index < 9:
                piece.put(drum(0.9, 0.4), begin + 3 * unit, 0.2, 0.1, 0.35)
    if comes_home:
        sung(piece, lower(TUNE + HOME, 1), 0, 0.17, 1.8, 0.2, 0.2)
        sung(piece, REACH + OPEN + HOME, 4 * bar, 0.09, 2.2, -0.2, 0.25)
        piece.put(whistled(OPEN + HOME, unit), 6 * bar, 0.08, 0.35, 0.6)
        piece.put(glass(pitch("D6"), 7, 0.3), 9 * bar, 0.12, -0.3, 0.8)
    else:
        sung(piece, lower(TUNE, 1), 0, 0.17, 1.8, 0.2, 0.2)
        sung(piece, REACH, 4 * bar, 0.08, 2.2, -0.2, 0.25)
        held(piece, ["C3", "G3"], 8 * bar, 2, 0.08, 0.8, 0.7)
        # Somebody starts the answer, alone, and stops.
        piece.put(whistled([("B5", 2), ("C6", 1), ("E6", 5)], unit), 8.5 * bar, 0.13, 0.3, 0.7)
    return piece, piece.finish(3.4, 4400, 0.62)


PIECES = {
    "quay": quay,
    "air": lambda: air("low"),
    "air-climb": lambda: air("high"),
    "quiet": quiet,
    "orbit": lambda: orbit("wide"),
    "orbit-line": lambda: orbit("near"),
    "away-home": lambda: away(True),
    "away-short": lambda: away(False),
}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or PIECES:
        piece, sound = PIECES[name]()
        raw = (np.clip(sound, -1, 1) * 32767).astype("<i2").tobytes()
        command = ["ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", str(RATE), "-ac", "2", "-i", "-", "-c:a", "libmp3lame", "-b:a", "96k", str(OUT / f"{name}.mp3")]
        subprocess.run(command, input=raw, check=True)
        print(f"{name}: next round after {piece.length:.2f} s, {sound.shape[0] / RATE:.1f} s with its tail")


if __name__ == "__main__":
    main()
