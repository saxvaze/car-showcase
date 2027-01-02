# Chrome Hour

A drive through a city that is still awake, or along a country road in the sun. Pick a car in the garage, pick a road, and cruise, or let the tail out. There is nothing to win: it is here to look good in a browser, and to be fun to drive.

Everything you see and hear is made in code: no models or textures are loaded, and only some sounds: the engines of the two cars, tyres, crashes and gear changes, made with ElevenLabs ([docs/sounds.md](docs/sounds.md)). The only picture files, `public/midnight.jpg` and `public/country.jpg`, were taken in the game itself.

```bash
npm install
npm run dev      # http://localhost:5200
```

You need a browser with WebGPU. Built and tested in Chrome on a Mac; other browsers have not been tried. The tools below find Chrome on Mac and Windows; `CHROME=<path>` names another one.

| Key | |
|---|---|
| W A S D or arrows | drive |
| Space | handbrake: locks the back wheels, and in a bend the tail comes round |
| Space and W | spins the wheels on the spot; with A or D it draws circles |
| C | next camera: chase, low, bonnet, cabin (from the driver's eyes, with live dials and a real inside mirror) |
| K | cinema: the car drives itself and is filmed |
| P | photo: stops time, drag to look around, scroll to come closer |
| L, H | lights, horn |
| R | back on the road, should you get stuck |
| Esc | menu: quality, volume, back to the garage |

A gamepad works too: A is the handbrake, B puts the car back on the road.

## Adding a car or a map

A car is one folder in `src/car/` and one line in `src/car/index.ts`. Start from a copy of `src/car/cobra-427/`; [docs/adding-a-car.md](docs/adding-a-car.md) goes through it step by step. How the graphics, the driving and the sound are made is in [CLAUDE.md](CLAUDE.md).

A map is an entry in `MAPS` and `BUILD` in `src/app.ts`, a picture `public/<id>.jpg`, a drawing in `src/ui/plan.ts`, and a function that returns a `Place` (`src/core/place.ts`). There are two: `src/city` and `src/country`. Start from the one that is closer to what you want.

## Working on it

| | |
|---|---|
| `npm test` | rules: driving, traffic, people, plan, interface |
| `npm run typecheck`, `npm run build` | |
| `/?lab=city`, `country`, `car`, `people`, `street`, `fleet` ... | one part on its own (development only), see `src/lab/` |
| `node tools/shot.mjs '/?lab=city' shots/x steps.mjs` | real Chrome, real key presses, pictures |
| `CAR=cobra-427 node tools/shot.mjs '/' shots/x tools/car.mjs` | every picture a car has to be good in: garage, street, film, photo |
| `node tools/ab.mjs` | what a thing really costs the graphics chip, with it and without it by turns |
| `node tools/loop.mjs in.mp3 out.mp3 0 9.9 flat` | cuts a seamless engine loop out of a recording |
| `npm run e2e` or `node tools/e2e.mjs start drive` | plays the whole game in real Chrome and says what is broken; one journey is about a minute |
| `node tools/shot.mjs '/?lab=city' shots/x tools/passes.mjs` | what each drawing pass costs on the GPU |

The design is in `docs/superpowers/specs/2026-12-27-chrome-hour-design.md`; the livelier driving in `2027-01-01-livelier-driving-design.md` beside it.
