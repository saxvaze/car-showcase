# Chrome Hour

Browser car showcase: choose a car in the garage, choose a map, drive: a wet city night, or a country road in the sun. three.js 0.188 `WebGPURenderer` + TSL, Vite, strict TypeScript, Vitest. No framework, no other runtime package. The picture comes first; there is nothing to win. Keys, labs and tools: README.md.

**Asked for a new car?** Follow [docs/adding-a-car.md](docs/adding-a-car.md): one folder, one line, one test run. For other things see "Adding things" below.

## Rules
- Metres, seconds, radians. Yaw 0 faces -z, x is east, y up, traffic keeps right.
- Everything is made in code: no downloaded models, textures or sounds, and no brand marks of others on signs. One exception, asked for by the owner: the engines of the Cadillac and the Cobra, and tyres, blows and changes of gear, are recorded with ElevenLabs (docs/sounds.md).
- The taste: realistic and glossy, metallic paint, heavy movement. The city: wet streets, warm shop light against blue night. The country: clear sky, dry asphalt that mirrors nothing, and paint that keeps its colour in the sun. Driving is lively (the owner asked for it: quick, slides, crashes), but it has weight. Nothing arcade.
- Budget at High, 1600x900 on an M4 Pro: 60 fps, GPU under 14 ms of real work, about 420 draws (100 of them tiny, for shadows), about 4 M triangles. A cool, quiet computer matters as much as the frame rate.
- Look at pictures before calling a visual change done, in at least a bright street (the Square) and a dark one (a side street); in the country in the valley, at the lake and in the forest.
- Nothing may allocate in a frame loop. Randomness comes from `rng(seed)` in `core/math.ts`, so every load is the same city.
- Code style: short modules, plain words for names, a doc comment that says why. Shader code is untyped on purpose (`TSL as any`).
- Only real cars belong in the garage. The owner had the made-up starter car removed.

## Map of the code
| | |
|---|---|
| `src/app.ts` | the flow: title, garage, maps, loading, drive, photo, menu, problem; owns the frame loop |
| `src/core` | renderer, passes, light, reflections, sky, quality; `types.ts` holds every contract between parts |
| `src/car` | the cars one can drive: `assemble.ts` (`Design`), `materials.ts`, `geo.ts` (modelling kit), `dash.ts` (steering wheel, live dials, inside mirror as numbers), a folder per car |
| `src/driver` | the man at the wheel: how he looks (`man.ts`, `hand.ts`), how he sits and moves (`sit.ts`), when a hand lets go (`grip.ts`); made from the kit of `src/people` |
| `src/garage`, `src/motion` | showroom; garage camera (`garage.ts`) and film cameras (`cinema.ts`) |
| `src/city` | `plan.ts` (the map as numbers, everybody reads it), `street/`, `buildings/`, `signs/`, `light.ts`, `headlamps.ts` |
| `src/country` | the second map: `course.ts` (the road as numbers, everybody reads it), `heights.ts`, `terrain.ts`, `road.ts`, `grass.ts`, `wild.ts`, `settle.ts` (buildings), `stand.ts` (what is solid), `sow.ts` (what grows where), `day.ts`, `sun.ts`, `drive.ts` |
| `src/core/place.ts` | what every map hands to the app (`Place`), and what a road that is not flat adds (`Roads`) |
| `src/drive` | car physics, input, driving cameras, the film driver, all sound |
| `src/traffic`, `src/people` | rules (`sim.ts`, `rules.ts`: plain numbers, tested) apart from looks (`models/`, `cast.ts`) |
| `src/ui` | every screen, plain DOM + CSS over the canvas; `plan.ts` draws the map, `script.ts` the lettering |
| `src/lab` | one part on its own: `/?lab=car` ... (development only) |

A piece of the world is a `Part { object, bounce?, update?(frame) }`, made by `createX(kit)` and given to `world.add`. `Kit` is all it may use: `lamps.add`, `mirror.at`, `probe.env`. `Frame` is all it knows each frame: time, eye, the player's car, everybody on the road and on foot.

## Graphics
**Light (`core`).** About 1000 lamps, clustered, none with a shadow; the nearest few street lamps swap in a real shadow (`lamps.ts`). Shadows are drawn from stand-ins (`core/cast.ts`): welded, coarse, cut into 24 m tiles, on `LAYER.CAST`, which only lamps see. Something with many triangles should cast through one too. Lamps have a size (`SIZE` in `bounce.ts`), so nothing burns out next to them; the shader in `engine.ts` and `irradiance` must agree. Power is in candela.
**Bounced light.** Baked at load from boxes (`Part.bounce`) into probe grids (`bounce.ts`, `city/light.ts`). Whatever is big or shines should hand in boxes.
**Reflections.** Wet ground mirrors the street through one planar picture (`mirror.ts`; `kit.mirror.at` once per material). Paint, chrome and nearby traffic mirror a live cube picture around the car (`probe.ts`), looked up as if the street were a canyon. Everything else uses one still picture taken after building (`World.capture`).
**Inside mirror (`rear.ts`).** In the cabin view, and only there, the scene is drawn once more, every other frame, from the eye's mirror image through the glass as a window (768 x 212, no small dressing, wet road included). `App.sit` switches it on, together with a nearer `camera.near` and the driver's head left out. What leaves out things behind the camera has to ask `Frame.rear` too, as `Crowd` and the traffic do; it sees `LAYER.ALL` and `LAYER.REAR`, and wet ground has to be on the latter. The glass is on `LAYER.FINE`, or it would be drawn into its own picture.
**Passes (`View` in `engine.ts`).** Scene with normals and motion → ambient occlusion → temporal upscaling (High draws 2 of up to 5 million pixels; `upscale.ts`, on top of three's `TAAUNode`) → motion blur → depth of field (photo, film, garage) → bloom → lens fringe, grading, ACES, grain. `QUALITY` sets the levels; `Pace` lowers the resolution when frames come late, and only then: the chip's own time includes waiting for the processor, and a chip that saves power is always nearly late. `Beat` draws about 60 pictures a second on every screen: on 120 or 180 Hz only every second or third beat. On big screens mirror and corner shade stop growing (`mirrorScale`). Motion blur is a hint while somebody drives (`motionBlur` of the maps) and strong only in the film (`SHUTTER` in `cinema.ts`). A photo nobody turns, and the street behind the menu, are not drawn again after 1.5 s (`App.finished`): anything new that moves there has to reset `still.since`.
**Sky (`sky.ts`).** Marched volumetric clouds, lit by city and moon, drawn one strip a frame. Haze is part of the same look (`SkyLook`).
**Surfaces.** Physically based node materials. Detail comes from procedural textures and normal maps baked once on the GPU (`bake.ts`) or from maths in the shader, faded out before it gets smaller than a pixel.
**Many of one thing.** Merged geometry or instancing with near and far versions; one material for many looks through vertex attributes. Cars behind houses are left out (`behind` in `traffic/models`). `LAYER.FINE`: only the camera sees it. `LAYER.PROBE`: also seen in the car's reflections, so keep it cheap.
**Car paint.** Metallic base that darkens at flat angles, glinting flakes, clear coat, gaps between panels drawn by the shader from a distance stored in the vertices. Its shine is held back below pure white (`core/shine.ts`, also on traffic): lamps are points to the shader, and a street lamp would burn a white patch into the bonnet.

## The country (`src/country`)
One round road of 8 km through five scenes (`SCENES`), 3 numbers a place: metres along it, metres off its middle, scene. Everything that stands, grows or is painted asks `course.ts`.
**Land.** Heights are made on the GPU with an erosion filter, read back once and used by physics, plants and shaders alike. Terrain is a quadtree with skirts. What the sun and sky reach is one baked map (`lightMaps`); near the car three shadow rings (`sun.ts`) take over, and only the first is drawn in every frame.
**Off the road.** The player may drive anywhere. `stand.ts` and `sow.ts` hold what is solid as numbers, and the looks are built from the same numbers: rails, fences, houses, trunks, stones. Marker posts fall and shrubs are pressed flat (`Stand.watch`). Water is a shore that stops the car. A meadow (`loose`) holds 40 % less and rolls heavily; `MEADOW` in `car.ts`. Traces by day: `createTrail(kit, DAY)`.
**Road.** One material in road space (`road` attribute: along, across): stones, wheel tracks, a drawn sheet of cracks, paint, chippings. It is dry: `envNode` is zero. `envMapIntensity = 0` does not do that, three ignores it for the scene's own surroundings.
**Grass.** Tiles that are set down again in front of the camera; the shader reads height and kind of meadow from maps. Tufts leave in the order they were made, so a far tile draws fewer (`fewer`) without a visible edge.
**Trees, shrubs, stones.** `Crowd`: one list for each level of detail, filled by the processor every frame, levels dissolve into each other; far ones are pictures from eight sides with directions, so the sun still models them. A long lens counts as being nearer (`lens`).
**Buildings.** `Build` nails them board by board; each board has its own number, and the one material works out grain, peeling paint, rust and dirt from it.
**Sky.** `core/daysky.ts`: clouds marched once while loading. Haze is the `fogNode`.
**Paint by day.** `probe.gain` and `probe.filter` (`day.ts`) hold back the sky on the car, or it washes the colour out.

## Physics (`src/drive/car.ts`)
Own model, no engine: fixed steps of 1/120 s, blended for display. Each axle has a sideways speed of its own (`front`, `rear`); because the moment of inertia is m(L/2)², a push on one does not move the other, so each needs one limit: its `grip`. While the tyres hold, the car runs exactly on its rear-axle steering geometry. Steering angle limited by speed (`lockAt`), more of it in a slide; a lazy torque curve (`pull`), four gears with a slipping converter, `drag`, body on springs (pitch, roll, heave), long road waves (`bumps`).
**Changes of gear are meant to be felt** (the owner asked for it): the pull is gone for a moment (`CarState.cut`), the nose sinks, the next gear bites; engine note, camera and dashboard follow. `Nature.gears` is how fast each gear goes, `Nature.shift` how a car changes: the Cadillac softly in oil, the Cobra with clutch and lever, hard. `tests/gears.test.ts` sees to it that it never hunts.
**Space** locks the back wheels, and in a bend the tail comes round; with the throttle it spins them (burnout, circles). Let go and the front wheels catch the slide by themselves (`CASTER`). Tune it with `tests/slide.test.ts`, which drives on a yard without end.
**The player's car does what it is told.** It never brakes by itself. It leaves the road over a kerb (a jolt, `climb`), and a blow is a real impulse with friction (`meet`): houses, lamps, trees and the Square are solid (`solid.ts`), cars of the traffic get a `knock`, thin things (`THIN` in `city/street/layout.ts`) fall over (`topple.ts`). It is never inside anything. Whoever shows or sounds a blow watches `CarState.bang.n`. Nobody on foot is ever hit: they jump aside (`people/flee.ts`). R puts the car back on the road.
**What is under the wheels is a `Bed`** (`bed.ts`), one for each map: how high the ground lies, where the road ends, what is solid (`deepest`) and what gives way (`thin`), how loose the ground is. `STREET` is the city. In open country (`open`) the wheels follow the hills at once (`lay`, `roam`), a slope pulls forwards, backwards and sideways, and the gearbox holds the car at rest.
**The film car** sets `Controls.careful`: then the old rules hold. It brakes by itself for people, cars and kerbs, stays between the kerbs and never slides.
Top speed 110 km/h for the Cadillac, 140 for the Cobra. `NATURE` is the Cadillac; a car's `nature` names what it does differently (pull, brake, top, grip, soft, idle, full, loud). `CarState` carries `size` and `nature`, so traffic, people, film driver and sound follow the car in use.

## Sound (`src/drive/sound.ts`)
Web Audio only, everything synthesised but the engines and what `takes.ts` plays: each car has three recorded loops (`TAPES`; rest, rolling, pulling) tuned to one note, faded into each other and played through an exhaust of its own (`Pipe`); the Cadillac is mellow, the Cobra deep and rough. Until they are loaded, or for a car without a `tape`, there are two written loops (easy and working) written bang by bang from a V8's firing order, tyres and wet hiss, wind, city hum, passing cars, the elevated train, horn, indicator relay, camera shutters, a street echo. Loops are written once; frames only move gains, pitches and filters. Silent until the first click (`unlock`). For another written engine change `BANK`, `EACH`, `LATE`; for a recorded one see docs/sounds.md. `/?lab=drive` measures loudness: idle -24, cruise -17 (the Cobra -23 and -15), horn -18 dBFS; the peak stays under -4, and under -2 when everything happens at once. Tyres scrub when locked, howl in a slide and hiss in a burnout (`rub`); a blow is made of layers by what was hit and how hard, scraping is `rasp`. All of that is recorded: `ground` chooses the loop (wet, dry, locked, spinning, meadow), `strike` the blow, `change` the gear; the written versions (`blow`, `BANK`) only stand in until the files are here. Wind and tyres grow more slowly past 60 km/h (`rush`), or they would drown the engine.

## Life in the street
**Traffic.** Lanes, lights and right of way in `traffic/sim.ts`; 14 moving cars plus parked ones, far ones as cheap instances. A car that was hit slides and turns (`knock.ts`), stands for a moment with its indicators on, steers back to its lane and drives on; the others go round it. A parked car that was shoved goes back to its kerb as soon as nobody can see it, and all of them do when the film starts (`tidy`).
**People.** `people/rules.ts` decides (walk, talk, wait, get out of the way, leap aside, look, point, photograph, film, wave), `person.ts`/`gait.ts` move a skeleton, `cast.ts` holds four characters in three outfits each.
**The driver.** Both maps ask for him (`car.board()`); in the showroom the car stands empty. His hands hold a spot of the rim and go round with it; where an arm would cross he takes hold anew, one hand at a time. `tests/driver.test.ts` measures eyes, hands and feet. His meshes are `LAYER.FINE`, his shadow is a still one. From his own eyes (`PlayerCamera`, mode `cabin`) the camera sits at `anchors.eye`.
**Traces.** `drive/trail.ts`: smoke, spray, dark tracks on the wet road and sparks, in rings of fixed size. The computer writes down a birth, the shader works out the rest. `/?lab=trail`.
**Film (K).** `Pilot` drives a round tour politely, `cinema.ts` picks shots by what lies ahead and what can be seen. Shots are written in the car's own space; a `Stage` says what the road ahead is like, `STREETS_STAGE` or the one in `country/drive.ts`, where `RoadPilot` drives.

## Adding things
- **A car to drive:** [docs/adding-a-car.md](docs/adding-a-car.md).
- **A car in traffic:** a `Form` (outline curves) plus a build function in `src/traffic/models/`, copied from `sedan.ts`, and a line in `kinds.ts`. Look at it with `/?lab=fleet`.
- **A character:** a `Kind` in `src/people/cast.ts`, added to `CAST`. `/?lab=people`.
- **A sign or a film on a screen:** `ADS` in `city/signs/ads.ts`, its place in `city/signs/plan.ts`. `/?lab=signs`.
- **A lamp:** `kit.lamps.add({ at, color, power, reach })` before the light is baked, and a glowing surface where it hangs.
- **A camera shot:** `SHOTS` in `motion/cinema.ts`; `/?lab=cinema`.
- **A map:** an entry in `MAPS` and `BUILD` (`app.ts`), `public/<id>.jpg`, a drawing in `ui/plan.ts`, and a function that returns a `Place`.
- **A building in the country:** a function in `houses.ts` or `works.ts`, its place in `sites.ts`, its ground plan in `PLANS` (`stand.ts`), or cars drive through it. `/?lab=country`, then `site(3)`; `road(1200)` stands at that metre of the road.

## Checking
`npm test` (rules and geometry, about 10 s), `npm run typecheck`, `npm run build`. `node tools/e2e.mjs <journey>` plays the real game in Chrome (`start drive country modes settings sizes pace retina quiet fallback swap lost`): run those your change touches, two at a time, but `pace` and `retina` alone. Pictures with real key presses: `node tools/shot.mjs '/?lab=city&at=6,-60,0' shots/x steps.mjs` (`steps.mjs` format at the top of the tool). GPU cost: the same tool with `tools/passes.mjs`; passes overlap on Apple GPUs, so only its merged "busy" number means anything, and `cost().gpu` also counts waiting for the CPU. `node tools/ab.mjs` is the one to trust: with and without a thing by turns, at full clock. Watts do not follow milliseconds: above a certain load the chip changes to a higher clock and uses twice as much. Labs offer `look([eye],[target],fov)`, `cost()`, and in `car` and `city` also `car` and `state`; the app is `window.app`.

## Traps
- The live reflections are drawn a few sides at a time, and that number changes under load. Place and `origin` belong to side 0, whenever in a frame it comes: if they stay behind, the whole car turns white (`tests/probe.test.ts`).
- A step of the picture in `View.build` owns memory that three never frees by itself: wrap it in `own(...)`. Photo and film rebuild the steps each time, and `modes` in `tools/e2e.mjs` counts what stays behind.
- The upscaler counts points to find depth and motion, so its picture must be exactly as big as the scene pass (`View.fit`, `tests/view.test.ts`). `convertToTexture` makes one of full size by itself: everything then looks soft and doubled while driving, without any error.
- Shader and limit errors show up as a black or missing surface plus a console error, never as a crash: read the console.
- Never use `probe.env()` on something drawn on `LAYER.PROBE`: it would sample the picture it is being drawn into. Traffic close by uses `probe.env(true)`.
- See-through materials must not write normals or motion. `World.clear` sees to that in `capture` and `prepare`; call it after adding something later, as `City.setCar` does.
- A material may sample more than 16 textures only because `Engine.create` asks for a higher limit.
- `smoothstep` with its ends swapped is undefined on some chips; three's direction helpers normalise, and a zero vector becomes NaN.
- The scene does not work out positions by itself (`matrixWorldAutoUpdate` is off; nine pictures a frame would each do it). `World.render` calls `settle`; whoever draws the scene another way calls it first.
- `car.pose` moves wheels and body only. The app sets `root.position` and the rotation (order YXZ; in the country also climb and lean).
- Both maps stay in memory once opened, so that changing back is instant: about 1.9 GB on the graphics chip at High.
- Vite hot reload is off: reload the page. Lab pages are imported by address, not by glob.
