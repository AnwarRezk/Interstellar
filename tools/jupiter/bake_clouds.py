"""
Paints the cloud map of Jupiter: src/assets/jupiter.jpg.

Nothing here comes from a photograph. Coloured bands are stirred by winds that blow east and west in turn,
the way Jupiter's do, with eddies along the edges of the bands and long-lived ovals in the south.
Stirring is what draws the threads and curls.

    pip install numpy scipy pillow
    python tools/jupiter/bake_clouds.py [width] [output]
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

width = int(sys.argv[1]) if len(sys.argv) > 1 else 2560
output = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parents[2] / "src/assets/jupiter.jpg"
height = width // 2
random = np.random.default_rng(11)
scale = width / 2048

latitude = np.linspace(90, -90, height, dtype=np.float32)[:, None]
rows, columns = np.meshgrid(np.arange(height, dtype=np.float32), np.arange(width, dtype=np.float32), indexing="ij")
longitude = columns / width * 360


def noise(size, stretch=1.0):
    """Smooth noise that joins up from one side of the map to the other. `size` is in pixels of a map 2048 wide."""
    # Made small and enlarged, because wide blurs are slow and hold no detail.
    step = max(1, int(size * scale / 5))
    small = random.standard_normal((height // step + 2, width // step)).astype(np.float32)
    small = gaussian_filter(small, (size * scale / step, size * scale * stretch / step), mode=("reflect", "wrap"))
    grown = map_coordinates(small, [rows / step, columns / step], order=3, mode="grid-wrap")
    return (grown - grown.mean()) / grown.std()


def bump(centre, size):
    return np.exp(-(((latitude - centre) / size) ** 2))


# Winds: fast to the east along the equator, then west and east in turn.
wind = 1.5 * bump(0, 9) - 0.9 * bump(17, 4) + 1.2 * bump(23.5, 3) - 0.5 * bump(31, 4) + 0.6 * bump(37, 4) - 0.4 * bump(45, 4) + 0.4 * bump(53, 5)
wind = wind - 1.0 * bump(-19, 3.5) + 0.8 * bump(-27, 3.5) - 0.5 * bump(-33, 3) + 0.7 * bump(-38, 3.5) - 0.4 * bump(-47, 4) + 0.4 * bump(-55, 5)

# How rough the air is: quiet on the equator, wild behind the great storm and along the edges of the belts.
rough = 0.28 + 0.75 * bump(12, 6) + 0.9 * bump(-14, 6) + 0.5 * bump(29, 7) + 0.55 * bump(-30, 8) + 0.6 * (np.abs(latitude) > 42)
rough = gaussian_filter(rough.astype(np.float32), (8 * scale, 0))
stream = (noise(26, 2.2) * 11 + noise(12, 1.8) * 6 + noise(6, 1.4) * 2.6) * rough * scale
across, along = np.gradient(stream)
flow_x = np.repeat(wind.astype(np.float32), width, axis=1) * 1.7 * scale + across * 1.25
flow_y = -along * 1.25

ovals = [(-22.5, 118, 9.5, 5.6, 3.6)] + [(-33.5 + random.uniform(-1, 1), place, 2.4, 1.9, 1.7) for place in (20, 62, 95, 171, 214, 262, 318)]
ovals += [(41 + random.uniform(-3, 3), place, 2.0, 1.4, -1.4) for place in (40, 150, 235, 301)]


def around(lat, lon, wide, tall):
    east = (longitude - lon + 180) % 360 - 180
    north = latitude - lat
    return east / wide, north / tall


for lat, lon, wide, tall, spin in ovals:
    east, north = around(lat, lon, wide, tall)
    far = np.hypot(east, north)
    keep = 1 - np.exp(-((far / 1.25) ** 4))
    turn = spin * scale * far * np.exp(-((far / 1.05) ** 3)) * 1.5
    away = np.maximum(far, 1e-3)
    flow_x = flow_x * keep + turn * north / away * wide / tall * 0.75
    flow_y = flow_y * keep + turn * east / away * 0.75


def stir(steps):
    """Where the air at each place was, this many steps ago."""
    y, x = rows.copy(), columns.copy()
    for _ in range(steps):
        speed_x = map_coordinates(flow_x, [y, x], order=1, mode="grid-wrap")
        speed_y = map_coordinates(flow_y, [y, x], order=1, mode="grid-wrap")
        x -= speed_x
        y = np.clip(y - speed_y, 0, height - 1)
    return y, x


def carried(picture, places):
    return map_coordinates(picture, places, order=1, mode="grid-wrap")


long_ago, lately, just_now = stir(75), stir(34), stir(13)

# Belts are dark and brown, zones pale. Each stop is a latitude, how dark it is, and how red.
stops = np.array(
    [
        (-90, 0.62, 0.15), (-68, 0.58, 0.2), (-56, 0.5, 0.3), (-49, 0.62, 0.35), (-43, 0.36, 0.3), (-38, 0.52, 0.4),
        (-34, 0.24, 0.25), (-29.5, 0.44, 0.45), (-25.5, 0.1, 0.2), (-22, 0.16, 0.25), (-19.5, 0.8, 0.85), (-15, 0.6, 0.7),
        (-12.5, 0.72, 0.8), (-8, 0.86, 0.85), (-6, 0.2, 0.35), (-2.5, 0.16, 0.45), (-0.6, 0.32, 0.5), (1.2, 0.14, 0.4),
        (5, 0.18, 0.35), (7, 0.62, 0.55), (9, 0.92, 0.95), (13, 0.8, 0.9), (17, 0.86, 0.85), (19.5, 0.22, 0.3), (23, 0.12, 0.2),
        (26, 0.62, 0.6), (29, 0.3, 0.35), (33, 0.5, 0.45), (37, 0.3, 0.3), (41, 0.54, 0.4), (46, 0.38, 0.3), (52, 0.56, 0.3), (66, 0.55, 0.2), (90, 0.64, 0.12),
    ],
    dtype=np.float32,
)
wavy = latitude + noise(34, 2.5) * 0.7 * rough + noise(10, 2) * 0.3
dark = np.interp(wavy, stops[:, 0], stops[:, 1]).astype(np.float32)
red = np.interp(wavy, stops[:, 0], stops[:, 2]).astype(np.float32)

dark_now = 0.62 * carried(dark, long_ago) + 0.38 * carried(dark, lately)
red_now = carried(red, long_ago)
threads = 0.5 * carried(noise(5, 5), long_ago) + 0.5 * carried(noise(3, 3), lately) + 0.42 * carried(noise(1.7, 2), just_now)
curls = carried(noise(11, 1.6), lately)
strength = 0.05 + 0.08 * gaussian_filter(rough, (6 * scale, 0))
dark_now = np.clip(dark_now + threads * strength + curls * strength * 0.55, 0, 1)
# Bright plumes in the belts, and blue-grey gaps along the north edge of the equator's zone.
plumes = np.clip(carried(noise(9, 2.6), lately) - 1.25, 0, 1.2) * (bump(13, 5) + bump(-14, 5))
dark_now = np.clip(dark_now - plumes * 0.5, 0, 1)
gaps = np.clip(carried(noise(15, 2.2), just_now) - 0.55, 0, 1.3) * bump(6.6, 2.1)


def paint(share, *colours):
    """Mixes evenly spaced colours by a share from 0 to 1."""
    places = np.linspace(0, 1, len(colours))
    return np.stack([np.interp(share, places, [colour[channel] for colour in colours]) for channel in range(3)], axis=-1)


pale_side = paint(dark_now, (0.95, 0.925, 0.87), (0.87, 0.81, 0.72), (0.71, 0.62, 0.52), (0.53, 0.45, 0.39), (0.4, 0.345, 0.32))
red_side = paint(dark_now, (0.95, 0.9, 0.81), (0.89, 0.77, 0.62), (0.77, 0.55, 0.38), (0.6, 0.36, 0.22), (0.41, 0.23, 0.15))
picture = pale_side + (red_side - pale_side) * np.clip(red_now + curls * 0.06, 0, 1)[..., None]
picture += (np.array([0.42, 0.45, 0.5]) - picture) * np.clip(gaps * 0.75, 0, 0.8)[..., None]

for index, (lat, lon, wide, tall, _) in enumerate(ovals):
    east, north = around(lat, lon, wide, tall)
    far = np.hypot(east, north) + threads * 0.025
    inside = np.clip((1.02 - far) / 0.16, 0, 1)
    if index == 0:
        # The great storm: salmon red, darker towards the middle, in a pale hollow.
        hollow = np.exp(-(((far - 1.22) / 0.2) ** 2)) * 0.75
        picture += (np.array([0.94, 0.89, 0.8]) - picture) * hollow[..., None]
        rings = 0.5 + 0.5 * np.sin(far * 17 + np.arctan2(north, east) + threads * 0.7)
        colour = paint(np.clip(0.75 - far * 0.55 + rings * 0.2, 0, 1), (0.87, 0.63, 0.47), (0.79, 0.45, 0.3), (0.66, 0.31, 0.2))
    else:
        rim = np.exp(-(((far - 1.12) / 0.16) ** 2)) * 0.45
        picture += (np.array([0.45, 0.34, 0.28]) - picture) * rim[..., None]
        colour = paint(np.clip(0.3 + threads * 0.12 + far * 0.25, 0, 1), (0.97, 0.95, 0.91), (0.86, 0.8, 0.72))
    picture += (colour - picture) * inside[..., None]

# The poles are grey and dim.
polar = np.clip((np.abs(latitude) - 48) / 32, 0, 1)[..., None]
grey = picture.mean(axis=-1, keepdims=True) * np.array([0.82, 0.86, 0.93])
picture = (picture * (1 - polar * 0.75) + grey * polar * 0.75) * (1 - polar * 0.25)
Image.fromarray((np.clip(picture, 0, 1) * 255).astype(np.uint8)).save(output, quality=88)
print(output, output.stat().st_size)
