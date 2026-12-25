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
- Procedural planets, ship, starfield, wormhole, and black-hole effects.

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

Nothing stays on the screen while you play. Pell, the Godwit's flight system, and Okafor, who runs the mail route, guide you by talking. A control appears only at the moment it is needed, and goes away for good once you have used it. The lines and lessons are in `src/guide/` and `src/mission/script.ts`.

## Relay Four

The first campaign mission, in plain shapes for now: land on a failing relay station on Miller's planet, get it running, and leave before it sinks. The rules in `src/mission/` run without any graphics, so `npm test` plays the whole mission from start to finish.

## Creative Notes

This is an original local prototype with procedural visuals. It is inspired by cinematic space-travel concepts rather than an exact recreation of film assets.

The project is meant to be both a game and a development journal: a way to remember the feeling of *Interstellar*, while also exploring what modern AI-assisted coding can do for 3D interactive storytelling.
