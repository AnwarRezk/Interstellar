# Interstellar Journey

A browser-native 3D space exploration prototype inspired by the journey structure of *Interstellar*. The game uses React, TypeScript, Vite, React Three Fiber, and Three.js.

## Features

- Free-flight third-person spaceship controls.
- Solar-system route with Earth, Moon, Mars, asteroid belt, Jupiter, Saturn, a distant unreachable Sun, and a Saturn-side wormhole.
- Wormhole-gated Gargantua system: Miller, Mann, and Edmund only appear after crossing the wormhole.
- Planet landing vignettes for landable worlds.
- Gargantua gravity warning and ship destruction on black-hole collision.
- Procedural planets, ship, starfield, wormhole, and black-hole effects.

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

- `W` / `S`: thrust and brake.
- `A` / `D` or arrow keys: steer.
- `Shift`: boost.
- `E`: land or interact near landable worlds.
- `Space`: cross the wormhole when close enough.
- `R`: take off from a surface or restart after destruction.

## Notes

This is an original local prototype with procedural visuals. It is inspired by cinematic space-travel concepts rather than an exact recreation of film assets.

