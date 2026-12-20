# CAMPUS BEYOND BELL

A Persian-first 3D browser school-life adventure built with Babylon.js and TypeScript.

**Play online:** https://sadra915.github.io/Sad2/

The current public prototype includes the school campus, the large procedural city of ملا کلا, the riverside park and waterfront, dynamic weather, PBR water, a rigged Quaternius humanoid, Havok physics, story quests and school minigames.

## Current playable systems

- Third-person keyboard and mobile touch controls, jumping, sprinting, camera follow and local save/load.
- Seven travel destinations: school, old market, riverside park, Malakla city centre, residential district, industrial district and riverfront.
- Procedural city layout with avenues, cross streets, varied buildings, windows, balconies, parks, lamps, traffic vehicles, bridges and a long river.
- Dynamic clear, cloudy, rain, storm, fog and snow weather; adjustable precipitation intensity, wind and temperature; moving cloud layers, lightning, puddles, wet roads and snow accumulation/melt.
- Reflective WaterMaterial river with animated wind and wave response.
- Quaternius humanoid character with a 65-joint rig and procedural idle, walk, run and talk motion.
- Havok capsule player controller, static building colliders and dynamic rigid-body props.
- Story chapter one, teacher conversations, journal, local save/load, and math, robotics, writing, volleyball, football and basketball minigames.
- Cinematic Ultra, High, Balanced and Performance rendering presets.

## Build status

GitHub Actions type-checks and builds the game, uploads a browser build artifact and deploys the public site to GitHub Pages.

## Run locally

- Install Node.js 20 or newer.
- Run `npm install`.
- Run `npm run dev` and open the local Vite URL.
- Run `npm run build` to create the static site in `dist/`.

## Continuous integration

On pushes to `main`, GitHub Actions type-checks, bundles the game, stores the `dist/` artifact and deploys the public GitHub Pages site. Pull requests are also build-checked.

## Controls

WASD / arrow keys to move, Shift to sprint, Space to jump, E to interact. Touch controls are included for phones.

## Asset note

The included School Chair 01 and School Desk 01 glTF assets are by Ethan Place via Poly Haven and are CC0. See `THIRD_PARTY_ASSETS.md`.
