# CAMPUS BEYOND BELL

A Persian-first 3D browser school-life adventure built with Babylon.js and TypeScript. This repository contains the first playable prototype and the foundations for future story chapters, world regions, weather, minigames and simulation systems.

## Build status

A CI build is configured through GitHub Actions.

## Run locally

- Install Node.js 20 or newer.
- Run `npm install`.
- Run `npm run dev` and open the local Vite URL.
- Run `npm run build` to create the static site in `dist/`.

## Continuous integration

On pushes to `main` and pull requests, GitHub Actions type-checks and builds the game, then stores the `dist/` browser bundle as the `campus-beyond-bell-dist` artifact for 14 days.

This repository is currently private and GitHub Pages has not been enabled. The build artifact is ready, but a public playable web URL is not configured yet.

## Controls

WASD / arrow keys to move, Shift to sprint, Space to jump, E to interact. Touch controls are included for phones.

## Asset note

The included School Chair 01 and School Desk 01 glTF assets are by Ethan Place via Poly Haven and are CC0. See `THIRD_PARTY_ASSETS.md`.
