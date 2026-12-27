# Chrome Hour: design

A browser car showcase. You pick a car, pick a place, and cruise slowly while the city slides over the paint. It is not a race and there is nothing to win. **The graphics are the product.**

Owner's brief (2026-12-27), in short: choose a car (categories, one for now) → choose a map (one for now) → drive slowly and flex. Night-time modern city like New York or Chicago, full of street lamps, adverts and windows. People walk slowly, notice the car, take pictures; 3 or 4 different characters. The car: first "a long 1970s Cadillac", then changed by the owner the same day to the one in their screenshots, a **1959 Cadillac two-door hardtop** (Series 62 Coupe / Coupe de Ville body), a lowered custom with sombrero wheel covers, wide whitewalls, rear skirts and a burgundy interior. Metallic red first, black as in the pictures second. Glossy, not cartoonish. Browser, three.js.

## Goals
1. Any frame, paused at random, works as a picture: a light source, something reflecting it, depth behind it.
2. The car is the hero in every view: metallic flake under a clear coat, chrome, live reflections of the street it is really in.
3. The street feels inhabited: people with weight, traffic that obeys lights, steam, screens that move.
4. 60 frames a second on an Apple M-series laptop at High.

## Not goals (for now)
Racing, scores, damage, multiplayer, phones, more than one car or map. The structure must make a second car or map a new file, not a rewrite.

## What would make it a failure
Toy-like cars or people; flat boxes; a car that floats; stutter; hitting a pedestrian; menus that look like a template.

## Approaches considered
| | Trade-off |
|---|---|
| **WebGPU three.js, everything made in code (picked)** | Clustered lighting (hundreds of real lamps), baked light probes that really bounce, temporal anti-aliasing, motion blur are all in three.js 0.188. Measured 2026-12-27 on an M4 Pro: full chain with 400 lamps about 7 ms at 1600x900. Needs a current browser. |
| WebGL three.js, like Nightline | Runs everywhere, but only a handful of real lamps and no bounce without writing our own again |
| Blender models plus downloaded textures | Blender is not installed, and downloaded assets bring licences and megabytes. The same modelling ideas (subdivision surfaces, bevels, baked occlusion) are done in code instead |

## The experience
1. **Garage.** Dark studio, the car on a slow turntable under strip lights that run along the body. Category tabs (American Classics), car card, five metallic paints, red first and the black of the owner's pictures second.
2. **Map.** One card, Midnight Manhattan style city ("Midnight City"), with a live look at it. Then a short, elegant load while light is baked and shaders are prepared.
3. **Cruise.** Rolling start already in motion. Slow, heavy, floating suspension, top speed 60 km/h. Cameras: chase (mouse orbits), low rear quarter, bonnet, and **Cinema**, which drives by itself and cuts between film angles. Photo mode freezes the world and hides the interface.

### Controls
W A S D or arrows drive · Space handbrake · C camera · K cinema (drives itself) · P photo · L lights · H horn · Esc menu

## The map
A slice of a night city: 4 avenues (north to south) by 5 streets, about 400 x 520 m. Never leaves the map: north, south and west end in buildings, east ends at the river.
| Place | Where | Character |
|---|---|---|
| The Square | block between Second and Grand, z 0 to 120 | plaza ringed with giant screens, brightest place |
| The L | over West Avenue | elevated steel railway, a lit train passes, striped light |
| Theatre Row | street z -120 | marquees with chasing bulbs |
| Towers | north of z -120 | glass and steel, lit lobbies |
| Brownstones | street z 240 | stoops, trees, warm small lamps |
| River Drive | River Avenue | promenade, black water, skyline and a suspension bridge opposite |

## People
Four characters, each its own silhouette and clothes, several of each in different colours. They walk slowly, keep to pavements and crossings, avoid each other. When the car is near and slow: look, turn, some stop, raise a phone, flash, lower it, walk on. They step back from a car that comes close, and the car cannot run into them: it brakes by itself.

## Architecture
Yaw 0 faces -z (north). Units are metres and seconds. Contracts are in `src/core/types.ts`, the map as pure data in `src/city/plan.ts`. Rules without graphics are pure functions with tests.
