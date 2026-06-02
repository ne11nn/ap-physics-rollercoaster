# Coaster Lab

A 3D roller-coaster builder where the simulation runs real AP Physics C: Mechanics, not a scripted animation. Every level is an AP-style free-response question. You read the physics off the track, derive the answer on paper, build the coaster to match, and the simulation checks whether your numbers were right. If the math is wrong, you don't win.

**Live demo: https://site-jade-sigma.vercel.app/**

I built this for AP Physics C. The physics model, the curriculum, and the level design are mine, and the full development history is preserved in this repo's commits. I used AI assistance to help write the TypeScript and work through the implementation, which I've kept visible rather than hidden. How that collaboration actually worked, and which calls were mine, is written up in [docs/development-log.md](docs/development-log.md).

## What makes it real physics

- Velocity Verlet integration on an arc-length track model, with no physics-engine library doing the work for me
- Signed normal force with loop-detach detection, so a cart that is too slow at the top of a loop actually leaves the track
- A set of physics primitives, each mapped to a specific AP-C topic: spring launcher, friction zone, variable-force booster and brake (each with a closed-form work integral), banked curve, precise loop, projectile phase, and speed gates
- A full mechanical-energy budget tracked across every ride, with friction accounted for as heat
- Each primitive is unit-tested against a closed-form textbook formula, and every level is proven solvable by its own hint by running the real simulation headlessly

The full engine writeup is in [docs/physics-design.md](docs/physics-design.md). The reasoning behind the levels and the AP free-response questions is in [docs/curriculum.md](docs/curriculum.md).

## Running it locally

Needs Node 18 or newer.

```
npm install
npm run dev
```

Then open the local address it prints, http://localhost:2000.

Other scripts:

```
npm run build     # type-check, then production build
npm test          # run the physics and level-solvability test suite
npm run preview   # serve the production build locally
```

## Tech

TypeScript for everything, Three.js for the 3D scene, Vite for the dev server and build, Vitest for the tests, and KaTeX to render the equations as real math notation.

## Tests

The suite checks each physics primitive against its closed-form formula, covers the core energy-conservation and loop-detach conditions, and runs a solvability test per level that plays the full simulation headlessly and confirms the level can actually be beaten by following its own hint. Run everything with `npm test`.
