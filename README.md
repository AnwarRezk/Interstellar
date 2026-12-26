# Interstellar Journey

A browser-native 3D space exploration prototype inspired by the emotional journey of *Interstellar*. This project documents that movie experience through an interactive game: leaving Earth, crossing the solar system, entering the Saturn-side wormhole, and discovering the Gargantua system with Miller, Mann, and Edmund's planets.

## Why This Exists

After watching, or really rewatching, *Interstellar*, I wanted to capture the feeling of that journey in a playable form. The goal was not to recreate the movie exactly, but to translate its sense of distance, isolation, wonder, danger, and discovery into a small 3D browser game.

![Interstellar inspiration](docs/screenshots/interstellar.jpg)

This project also became an experiment in AI-assisted game creation. I wanted to test how far GPT-5.5 could help take an idea from inspiration to an animated 3D prototype: planning the flow, shaping the journey, creating procedural planets, tuning the spaceship feel, and building cinematic moments directly in code.

Another early inspiration was Facebook Research's [AI4AnimationPy](https://github.com/facebookresearch/ai4animationpy). That repository explores animation-oriented ideas, and it sparked the broader question behind this prototype: how can AI tools help create interactive animated experiences faster, while still keeping the human creative direction at the center?

## Screenshots

![Earth launch scene](docs/screenshots/cinematic-start.png)

![Landing vignette](docs/screenshots/cinematic-landing.png)

## Experience

- Free-flight third-person spaceship controls.
- Earth launch, Moon, Mars, asteroid belt, Jupiter, Saturn, and a distant unreachable Sun.
- Saturn-side wormhole that gates the second galaxy.
- Gargantua system revealed only after crossing the wormhole.
- Miller as a blue water world, Mann as a white-grey frozen world, and Edmund as a rocky habitable world.
- Landable planets with local scenery vignettes.
- Cinematic travel effects such as atmospheric launch sweep, Mars dust, asteroid near-misses, Saturn ring particles, wormhole ripples, and Gargantua stress fields.
- Gargantua gravity warning and ship destruction on black-hole collision.
- Procedural planets, starfield, wormhole, and black-hole effects.
- The Godwit, an original player ship modelled in Blender.

## Tech Stack

- React
- TypeScript
- Vite
- React Three Fiber
- Three.js

## Requirements

- Node.js 20 or newer.
- npm.

## Setup

```bash
npm install
```

## Development

```bash
npm run dev
```

Open the local URL printed by Vite. In this workspace it is usually:

```text
http://localhost:5173/
```

## Build

```bash
npm run build
```

## Type Check

```bash
npm run lint
```

## Controls

Every key can be changed in Settings. A gamepad works too.

| | Flying | On foot |
| --- | --- | --- |
| Mouse or arrow keys | Steer | Look |
| `W` / `S` | Throttle up / slow down | Walk |
| `A` / `D` | Roll | Step sideways |
| `Shift` | Boost | Hurry |
| `Space` | Cross the wormhole | Jump |
| `E` | Land | Use (hold for the dish and the letters) |
| `R` | Take off or restart | |
| `Esc` or `P` | Pause | Pause |

## Guidance

Nothing stays on the screen while you play. Ultron, the Godwit's flight system, and Okafor, who runs the mail route, guide you by talking. A control appears only at the moment it is needed, and goes away for good once you have used it. The lines and lessons are in `src/guide/` and `src/mission/script.ts`.

## First collection

The opening of the campaign: carry the last mailbag to the ship, follow the lit channel out to sea, climb to orbit, and stop a tumbling container with a line and a winch. It teaches the controls one at a time. The quay, the sky, the Earth and the container are all built in code. The rules in `src/collection/` run without any graphics, and `npm test` plays the mission by following only what the screen shows.

The music is original too. `tools/score/compose.py` holds the notes and the instruments and writes the files in `src/assets/score/`:

```bash
pip install numpy   # ffmpeg has to be installed as well
python tools/score/compose.py
```

## Jupiter drop

The second mission: fall towards Jupiter, skim its clouds for speed, and fly the night side by eye while the radiation knocks out the radio, the range, the marker and Ultron's cameras. Everything is drawn relative to the ship, and Jupiter, its ring, the sun and Saturn are worked out in the sky shader. The clouds close by are drawn as volumes at a lower resolution (`src/jupiter/clouds.ts`) and laid over it. Jupiter's map is our own, painted by `python tools/jupiter/bake_clouds.py`. The path and where the storm clouds stand are in `src/jupiter/path.ts`, the rules in `src/jupiter/drop.ts`. The music follows the flight: Jupiter's own part grows as the planet does, a second layer opens while the burn is held, and the ending hums along only if the recorded voices were saved.

## Through the rings

The third mission, and the quiet one: find a relay in Saturn's rings that can only be heard while the engines are off, lend it the ship's power, choose whether to answer the message it kept, and follow its lamps through the wormhole. The nearer the nose is to the relay, the clearer its tone, and a circle on the screen shows the same thing for anyone playing without sound. The rules are in `src/rings/rings.ts` and the places in `src/rings/path.ts`. Saturn, its rings and the wormhole are worked out for every pixel in `src/rings/sky.ts`, which follows each ray of light through the wormhole, so the far side is really seen through it. The music stops while the player listens. When the relay wakes, its tone turns out to be the top note of the next chord, and beyond the wormhole the tune is played upside down.

## Relay Four

Land on a failing relay station on Miller's planet, get it running, and leave before it sinks. The rules in `src/mission/` run without any graphics, so `npm test` plays the whole mission from start to finish.

## Low water

On foot on Miller's planet, in the shallows: find what is left of a relay that fell from orbit, bring its memory back, and get off the sand before a wave taller than any building arrives. The water slows the player down, more so when it is deep, and the current pulls towards the wave. There is a heavy mail drum on the way back that can be saved or left. The rules are in `src/lowwater/shallows.ts`, the path in `src/lowwater/path.ts`, and the wave in `src/lowwater/wave.ts`, which gives the same height to the rules and to the picture. With the flight assist on, the wave never catches the player. Shapes are simple and the music is borrowed from the earlier missions for now.

The wreck is made in Blender, and so is the concept picture and film of the wave. With Blender 5.3's Python module (`pip install bpy numpy`):

```bash
python tools/miller/build_wreck.py              # writes src/assets/wreck.glb
python tools/miller/build_wave.py build/wave --still wave.png
python tools/miller/build_wave.py build/wave --film --seconds 6
```

## All well

The fifth mission, on Mann's planet: climb down an ice canyon with one battery of six cells, wake Relay Five, the base buried at the bottom, and bring up Abara, its keeper, who has slept there for eleven years. The relay needs three cells. The others can go into the heaters along the way, but the sleep pod needs a cell as well, or it takes the suit's heat. At the end the player can send the keeper's true log, or leave it. The rules are in `src/canyon/canyon.ts`, the path and everything solid in `src/canyon/path.ts`, and the walls, the mountains, the frozen clouds and the lamps in `src/canyon/shape.ts`. The ice is one shader (`src/canyon/ice.ts`) that works out the evening sun, the torch, the heaters and the keeper's lamps from the position alone. Shapes are simple and the music is borrowed from the earlier missions for now.

## Ship Model

`src/assets/godwit.glb` is generated by a Blender script. After editing the script, rebuild it with:

```bash
blender --background --python tools/ship/build_godwit.py -- build/ship
cp build/ship/godwit.glb src/assets/
```

This also writes `build/ship/godwit.blend`, with every part and material editable. It was last built with Blender 5.3.

## Creative Notes

This is an original local prototype with procedural visuals. It is inspired by cinematic space-travel concepts rather than an exact recreation of film assets.

The project is meant to be both a game and a development journal: a way to remember the feeling of *Interstellar*, while also exploring what modern AI-assisted coding can do for 3D interactive storytelling.
