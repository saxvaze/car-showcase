# Recorded sounds

Everything one hears is made in code, except for the engine of the Cadillac. The owner asked for that one to come from ElevenLabs (1 January 2027, model `eleven_text_to_sound_v3`, 10 s, looped, prompt influence 0.6). Twelve takes were made; these three were steady enough to loop.

| File in `public/sound` | Flow `sF4kzUwlzVqiwxdgpmo8`, generation | Cut with `tools/loop.mjs` | Loop |
|---|---|---|---|
| `cadillac-idle.mp3` | `MAogW3fjqnyLxmxFsj7P` | `0 9.9` | 9.1750 s |
| `cadillac-cruise.mp3` | `QDjo2No30NvcGg28jLnL` | `0 9.9 flat` | 9.2287 s |
| `cadillac-load.mp3` | `OAfVdcMZ2G9PkyRn3Woe` | `0 9.9 flat` | 9.3909 s |

## Another recorded engine

1. Three takes of one car: at rest, rolling evenly, pulling hard. Ask for a steady pitch, dry, close to the tailpipe, no tyres, no gear changes.
2. `node tools/loop.mjs take.mp3 public/sound/<name>-idle.mp3 0 9.9`, then `-cruise` and `-load` with `flat`. "Fits" should be 0.8 or more. Note the length it prints.
3. A line in `TAPES` (`src/drive/sound.ts`) with the lengths. `pitch`: 91 divided by the strongest note of the loop in Hz, so that all three share one note.
4. `nature: { tape: '<name>' }` in the car's `Design`.
5. `/?lab=drive`, then `await D.sound()`: idle near -24 dBFS, pulling near -17, peak under -4. `D.sound(0.7, false)` gives the written engine to compare. In the picture the strongest line must rise and fall without a step.
