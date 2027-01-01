# Recorded sounds

Everything one hears is made in code, except for the engines of the two cars. The owner asked for those to come from ElevenLabs (1 January 2027, model `eleven_text_to_sound_v3`, 10 s, looped, prompt influence 0.6). Twelve takes were made for the Cadillac and twenty for the Cobra; these were steady enough to loop.

| File in `public/sound` | Flow `sF4kzUwlzVqiwxdgpmo8`, generation | Cut with `tools/loop.mjs` | Loop |
|---|---|---|---|
| `cadillac-idle.mp3` | `MAogW3fjqnyLxmxFsj7P` | `0 9.9` | 9.1750 s |
| `cadillac-cruise.mp3` | `QDjo2No30NvcGg28jLnL` | `0 9.9 flat` | 9.2287 s |
| `cadillac-load.mp3` | `OAfVdcMZ2G9PkyRn3Woe` | `0 9.9 flat` | 9.3909 s |
| `cobra-idle.mp3` | `6UNDfkVrKYCm54xkQci0` | `0.6 9.9` | 8.1915 s |
| `cobra-cruise.mp3` | `WtY5DkgSHb9CPOwk2RS1` | `0 9.9 flat` | 9.1612 s |
| `cobra-load.mp3` | `G4d7Hs1SbTJkJkOc64Fq` | `0 9 flat` | 8.4311 s |

The Cadillac is mellow: 91 Hz at rest. The Cobra is meant to be felt: 72 Hz at rest, an uneven idle, more grit, and it opens up and swells when the pedal goes down.

## Another recorded engine

1. Three takes of one car: at rest, rolling evenly, pulling hard. Ask for a steady pitch, dry, close to the tailpipe, no tyres, no gear changes. "Race car" or "full throttle" gives an engine that revs up and down; "on a test bench held at one constant RPM, never revving up or down" holds still.
2. `node tools/loop.mjs take.mp3 public/sound/<name>-idle.mp3 0 9.9`, then `-cruise` and `-load` with `flat`. "Fits" should be near 0.8; a lumpy idle may have less. Note the length it prints.
3. A line in `TAPES` (`src/drive/sound.ts`) with the lengths. `pitch`: the note the engine should have at rest (91 Hz in the Cadillac, 72 in the Cobra) divided by the strongest note of the loop, so that all three share one. `pipe` is its exhaust: how deep, rough, bright and loud.
4. `nature: { tape: '<name>' }` in the car's `Design`.
5. `/?lab=drive`, then `await D.sound(0.7, true, '<car id>')`: idle near -24 dBFS, pulling near -17, peak under -4 up to the train. After that the story is written by hand (flat out, slide, locked, burnout, scraping, blows) and may peak at -2. `D.sound(0.7, false, '<car id>')` gives the written engine to compare. In the picture the strongest line must rise and fall without a step.
