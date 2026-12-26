"""The ambient score for First collection, written as notes and played by small synthesised instruments.

    pip install numpy        (ffmpeg has to be on the path)
    python tools/score/compose.py

Writes the files in src/assets/score. Each looping piece has a fixed length in seconds plus a tail that rings on.
The game starts the next round at exactly that length, so rounds overlap and layers stay together (src/audio/Score.ts).

There is no beat anywhere. Slow chords breathe in and out in D mixolydian, and single piano notes fall into long echoes.
The notes come from one short tune, which starts with the leap of a seventh, after the call of a wading bird. It never
comes home by itself: only the last piece does that, and only if no letter was left behind.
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


def pad(freq, seconds, attack=4.0, release=5.0, open_=0.5, voices=5):
    """A wide, slow chord note. Several detuned voices drift apart across the room, and the tone opens and closes.

    Returns two channels."""
    count = int((seconds + release) * RATE)
    t = np.arange(count) / RATE
    made = np.zeros((count, 2))
    # How bright the tone is changes with the breath.
    breath = 0.5 - 0.5 * np.cos(2 * np.pi * np.minimum(1, t / (seconds + release)))
    for voice in range(voices):
        drift = 1 + (voice - (voices - 1) / 2) * 0.0017 + 0.0008 * np.sin(2 * np.pi * random.uniform(0.05, 0.13) * t + random.uniform(0, 6))
        phase = 2 * np.pi * np.cumsum(freq * drift) / RATE + random.uniform(0, 6)
        tone = np.zeros(count)
        for harmonic in range(1, 10):
            if freq * harmonic > 5200:
                break
            weight = harmonic ** (-1.5) * np.exp(-((freq * harmonic) / (800 + 2200 * open_)) * (1.5 - breath))
            tone += np.sin(phase * harmonic + random.uniform(0, 6)) * weight
        side = (voice / max(1, voices - 1) * 2 - 1) * 0.8
        made += tone[:, None] * [np.cos((side + 1) * np.pi / 4), np.sin((side + 1) * np.pi / 4)]
    rise = np.clip(t / attack, 0, 1)
    fall = np.clip((seconds + release - t) / release, 0, 1)
    swell = np.sin(rise * np.pi / 2) ** 2 * np.sin(fall * np.pi / 2) ** 2
    return made / voices * 1.8 * swell[:, None]


def deep(freq, seconds, attack=4.0, release=5.0):
    """A low note that is felt more than heard."""
    t = np.arange(int((seconds + release) * RATE)) / RATE
    swell = np.sin(np.clip(t / attack, 0, 1) * np.pi / 2) ** 2 * np.sin(np.clip((seconds + release - t) / release, 0, 1) * np.pi / 2) ** 2
    phase = 2 * np.pi * freq * t
    return (np.sin(phase) + 0.22 * np.sin(2 * phase + 1) + 0.07 * np.sin(3 * phase)) * swell


def piano(freq, seconds=6.0, touch=0.4):
    """A soft piano with felt between the hammers and the strings."""
    t = np.arange(int(seconds * RATE)) / RATE
    made = np.zeros(t.size)
    for harmonic in range(1, 11):
        real = freq * harmonic * np.sqrt(1 + 0.0004 * harmonic**2)
        if real > 6000:
            break
        level = harmonic ** (-1.1) * np.exp(-real / (900 + 2600 * touch))
        life = 2.6 * (220 / freq) ** 0.35 / (1 + 0.45 * (harmonic - 1))
        # Two strings that are not quite the same.
        for detune in (-0.0004, 0.0005):
            made += level * np.sin(2 * np.pi * real * (1 + detune) * t + random.uniform(0, 6)) * (0.75 * np.exp(-t / life) + 0.25 * np.exp(-t / (life * 2.4)))
    felt = soft_noise(t.size, 120, 900) * np.exp(-t / 0.03) * 0.05
    return (made * 0.6 + felt) * (1 - np.exp(-t / 0.007)) * np.clip((seconds - t) / 0.8, 0, 1)


def glass(freq, seconds=7.0):
    """A bowed glass: no strike, only the ring."""
    t = np.arange(int(seconds * RATE)) / RATE
    tone = np.sin(2 * np.pi * freq * t) + 0.5 * np.sin(2 * np.pi * freq * 1.0025 * t + 1) + 0.08 * np.sin(2 * np.pi * freq * 2.71 * t)
    return 1.8 * tone * np.clip(t / 0.9, 0, 1) ** 2 * np.exp(-t / 2.6) * np.clip((seconds - t) / 1.0, 0, 1)


def wind(seconds, low, high):
    """Air that comes and goes."""
    count = int(seconds * RATE)
    t = np.arange(count) / RATE
    return soft_noise(count, low, high) * np.sin(np.pi * t / seconds) ** 2


# ---------------------------------------------------------------- the mixing desk


class Piece:
    def __init__(self, length, tail):
        self.length = length
        self.dry = np.zeros((int((length + tail) * RATE), 2))
        self.wet = np.zeros_like(self.dry)

    def put(self, sound, at, level=1.0, pan=0.0, room=0.5):
        """`at` in seconds. `pan` from -1 (left) to 1 (right). `room` is how far away it stands."""
        begin = max(0, int(at * RATE))
        sound = sound[: self.dry.shape[0] - begin]
        if sound.ndim == 1:
            sound = sound[:, None] * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)])
        self.dry[begin : begin + len(sound)] += sound * level * (1 - room * 0.7)
        self.wet[begin : begin + len(sound)] += sound * level * room

    def echoed(self, sound, at, level, pan=0.0, gap=1.37, times=4, keep=0.52, room=0.6):
        """The sound, then its echoes, each one softer, further away and on the other side."""
        for turn in range(times):
            self.put(sound, at + turn * gap, level * keep**turn, pan * (-1) ** turn, min(0.95, room + turn * 0.12))

    def finish(self, seconds=8.0, dark=2600, peak=0.7):
        """Adds a very large room, and evens out the level."""
        count = int(seconds * 1.4 * RATE)
        t = np.arange(count) / RATE
        size = 1 << int(np.ceil(np.log2(self.dry.shape[0] + count)))
        mix = self.dry.copy()
        for side in (0, 1):
            # High notes die away first, the way they do in a real hall.
            echo = soft_noise(count, 140, dark * 0.45) * np.exp(-6.9 * t / seconds) + 0.55 * soft_noise(count, dark * 0.45, dark * 1.6) * np.exp(-6.9 * t / (seconds * 0.45))
            echo *= np.minimum(1, t / 0.09)
            echo /= np.sqrt((echo**2).sum())
            sent = np.fft.rfft(self.wet[:, side] * 0.75 + self.wet[:, 1 - side] * 0.25, size) * np.fft.rfft(echo, size)
            mix[:, side] += np.fft.irfft(sent, size)[: mix.shape[0]] * 1.7
        fade = int(3 * RATE)
        mix[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 2
        mix /= np.abs(mix).max()
        return np.tanh(mix * 1.2) / np.tanh(1.2) * peak


# ---------------------------------------------------------------- the notes

# Open chords, from the bottom up. Neighbours share notes, so one melts into the next.
DAWN = ["D3", "A3", "E4", "F#4"]
CLOUD = ["C3", "G3", "D4", "E4"]
WATER = ["E3", "B3", "D4", "G4"]
FIELD = ["G2", "D3", "A3", "B3"]
FAR = ["A2", "E3", "B3", "D4"]

# The tune, in groups that are played a long way apart.
CALL = ["D4", "C5", "A4"]
ANSWER = ["B4", "G4", "E4"]
RISE = ["F#4", "A4", "E5"]
OPEN = ["D5", "B4", "C5", "A4"]
HOME = ["B4", "C5", "E5", "D5"]


def up(name, octaves):
    return name[:-1] + str(int(name[-1]) + octaves)


def chord(piece, notes, at, seconds, level, attack=4.5, release=6.0, open_=0.45, room=0.55, low=True):
    for index, name in enumerate(notes):
        piece.put(pad(pitch(name), seconds, attack, release, open_), at + index * 0.35, level * (1 if index < 2 else 0.8), 0, room)
    if low:
        piece.put(deep(pitch(notes[0]) / 2 if pitch(notes[0]) > 90 else pitch(notes[0]), seconds, attack, release), at, level * 0.75, 0, 0.12)


def scattered(piece, names, at, gap, level, touch=0.35, pan=0.35, octave=0):
    """A few piano notes, never quite in time."""
    for index, name in enumerate(names):
        when = at + index * gap + random.normal(0, gap * 0.05)
        piece.echoed(piano(pitch(up(name, octave)), 7, touch), when, 1.45 * level * random.uniform(0.85, 1.05), pan * (-1) ** index, gap * 0.76)


# ---------------------------------------------------------------- the pieces


def quay():
    """Before sunrise. Slow chords like the tide, and a piano somewhere behind the shed."""
    piece = Piece(64, 14)
    for index, notes in enumerate([DAWN, CLOUD, WATER, FIELD]):
        chord(piece, notes, index * 16, 14, 0.16, 5, 6.5)
    scattered(piece, CALL, 3, 2.1, 0.3)
    scattered(piece, ANSWER, 19, 2.3, 0.27)
    scattered(piece, RISE, 34.5, 2.1, 0.27)
    scattered(piece, OPEN, 50, 2.4, 0.25)
    for at, name in [(11, "A5"), (27.5, "D6"), (44, "B5"), (60, "E5")]:
        piece.put(glass(pitch(name)), at, 0.07, random.uniform(-0.7, 0.7), 0.9)
    return piece, piece.finish(7.5, 2600, 0.6)


def air(layer):
    """Low over the water: the same chords, wider and warmer. The second layer opens up when the ship climbs."""
    piece = Piece(48, 14)
    chords = [DAWN, FIELD, CLOUD, FAR]
    for index, notes in enumerate(chords):
        at = index * 12
        if layer == "low":
            chord(piece, notes, at, 10.5, 0.17, 3 if index == 0 else 4, 5.5, 0.6)
            piece.put(wind(14, 300, 1500), at, 0.05, 0.5 - index * 0.33, 0.8)
        else:
            # Higher voices enter one above the other, so every chord keeps climbing.
            for step, name in enumerate([notes[1], notes[2], up(notes[1], 1), up(notes[3], 1), up(notes[2], 1)]):
                piece.put(pad(pitch(name), 8.5 - step, 2.6, 5, 0.95), at + step * 1.5, 0.15 - step * 0.012, 0, 0.6)
            piece.put(deep(pitch(notes[0]) / 2 if pitch(notes[0]) > 90 else pitch(notes[0]), 10.5, 2, 4), at, 0.26, 0, 0.1)
            piece.put(glass(pitch(up(notes[3], 1)), 9), at + 5, 0.1, 0.4 - (index % 2) * 0.8, 0.9)
    if layer == "low":
        scattered(piece, CALL, 5, 1.6, 0.3, 0.5)
        scattered(piece, ANSWER, 17, 1.6, 0.28, 0.5)
        scattered(piece, RISE, 29, 1.6, 0.28, 0.5)
        scattered(piece, OPEN, 40, 1.8, 0.27, 0.5)
    else:
        scattered(piece, RISE, 13, 1.9, 0.2, 0.6, 0.5, 1)
        scattered(piece, HOME[:3], 37, 1.9, 0.2, 0.6, 0.5, 1)
    return piece, piece.finish(7, 3200, 0.6)


def quiet():
    """The engines have stopped. Three notes, a long way apart, and then a chord that takes its time."""
    piece = Piece(12, 10)
    for at, name in [(2.8, "D4"), (4.9, "C5"), (7.4, "A4")]:
        piece.echoed(piano(pitch(name), 8, 0.25), at, 0.42, random.uniform(-0.3, 0.3), 1.9, 3, 0.42, 0.75)
    chord(piece, ["D3", "A3", "E4"], 6, 5, 0.13, 5, 7, 0.3, 0.7)
    return piece, piece.finish(9, 3000, 0.4)


def orbit(layer):
    """Weightless. The chords drift, and the second layer leans in while the container is on the line."""
    piece = Piece(72, 16)
    chords = [DAWN, WATER, CLOUD, FAR]
    for index, notes in enumerate(chords):
        at = index * 18
        if layer == "wide":
            chord(piece, notes, at, 15.5, 0.15, 6.5, 8, 0.3, 0.75)
            for step, name in enumerate([up(notes[2], 1), up(notes[3], 1), up(notes[1], 2)]):
                piece.put(glass(pitch(name), 9), at + 3.5 + step * 5.1 + random.uniform(-0.5, 0.5), 0.1, random.uniform(-0.8, 0.8), 0.95)
        else:
            # Two notes that rock against each other, like something heavy that turns.
            for turn in range(4):
                when = at + turn * 4.5
                piece.put(deep(pitch(notes[0]), 1.6, 1.5, 2.6), when, 0.24, -0.15, 0.35)
                piece.put(pad(pitch(notes[1]), 1.4, 1.5, 2.8, 0.55), when + 2.1, 0.17, 0, 0.55)
            piece.echoed(piano(pitch(notes[3]), 7, 0.45), at + 1.2, 0.25, 0.4, 1.5, 5, 0.6)
            piece.echoed(piano(pitch(up(notes[1], 1)), 7, 0.4), at + 10.3, 0.22, -0.4, 1.5, 5, 0.6)
    if layer == "wide":
        scattered(piece, CALL, 22, 3.1, 0.2, 0.2)
        scattered(piece, ANSWER, 58, 3.3, 0.19, 0.2)
    return piece, piece.finish(10 if layer == "wide" else 7, 2800, 0.5 if layer == "wide" else 0.4)


def away(comes_home):
    """Leaving. The chords open wide. The tune comes home only if every letter is aboard."""
    piece = Piece(18, 16)
    for index, notes in enumerate([DAWN, CLOUD, FIELD]):
        at = index * 4.8
        chord(piece, notes, at, 4.2, 0.17 + index * 0.02, 1.4 if index == 0 else 2.4, 4, 0.75, 0.55)
        for step, name in enumerate([up(notes[1], 1), up(notes[3], 1)]):
            piece.put(pad(pitch(name), 3.6, 2, 4, 0.9), at + 0.8 + step, 0.1, 0, 0.7)
    scattered(piece, CALL, 1, 1.3, 0.32, 0.55)
    scattered(piece, RISE, 6, 1.3, 0.32, 0.55)
    if comes_home:
        for index, name in enumerate(HOME):
            piece.echoed(piano(pitch(name), 8, 0.6), 11 + index * 1.45, 0.36, 0.2 * (-1) ** index, 1.1)
        chord(piece, ["D3", "A3", "D4", "F#4"], 14.4, 7, 0.24, 2.2, 8, 0.75, 0.6)
        piece.put(pad(pitch("A4"), 6, 2.5, 8, 0.8), 15.4, 0.12, 0, 0.7)
        piece.put(glass(pitch("D6"), 10), 16, 0.1, -0.3, 0.9)
    else:
        # The answer starts, and stops one note early, over a chord that has nowhere to go.
        for index, name in enumerate(HOME[:3]):
            piece.echoed(piano(pitch(name), 8, 0.4), 11 + index * 2.1, 0.32, 0.2 * (-1) ** index, 1.6)
        chord(piece, ["C3", "G3", "D4"], 14.6, 5, 0.13, 3, 8, 0.25, 0.75)
    return piece, piece.finish(8.5, 3200, 0.62)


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
