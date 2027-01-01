# Recorded sounds

Everything one hears is made in code, except for the engines of the two cars and the lively part of driving: tyres that let go, blows, changes of gear. The owner asked for those to come from ElevenLabs. The engines (1 January 2027, model `eleven_text_to_sound_v3`, 10 s, looped, prompt influence 0.6): twelve takes were made for the Cadillac and twenty for the Cobra; these were steady enough to loop.

| File in `public/sound` | Flow `sF4kzUwlzVqiwxdgpmo8`, generation | Cut with `tools/loop.mjs` | Loop |
|---|---|---|---|
| `cadillac-idle.mp3` | `MAogW3fjqnyLxmxFsj7P` | `0 9.9` | 9.1750 s |
| `cadillac-cruise.mp3` | `QDjo2No30NvcGg28jLnL` | `0 9.9 flat` | 9.2287 s |
| `cadillac-load.mp3` | `OAfVdcMZ2G9PkyRn3Woe` | `0 9.9 flat` | 9.3909 s |
| `cobra-idle.mp3` | `6UNDfkVrKYCm54xkQci0` | `0.6 9.9` | 8.1915 s |
| `cobra-cruise.mp3` | `WtY5DkgSHb9CPOwk2RS1` | `0 9.9 flat` | 9.1612 s |
| `cobra-load.mp3` | `G4d7Hs1SbTJkJkOc64Fq` | `0 9 flat` | 8.4311 s |

The Cadillac is mellow: 91 Hz at rest. The Cobra is meant to be felt: 72 Hz at rest, an uneven idle, more grit, and it opens up and swells when the pedal goes down.

## Tyres, blows and gears

Asked for by the owner as well (1 January 2027): flow `AYTmx9lOEkuO3AkkSbnE`, 64 takes, about 1,060 credits. Played by `src/drive/takes.ts`. Until they are loaded, or if they cannot be, the sounds written in `sound.ts` go on.

| Loop | Heard when | Take | Cut with `tools/loop.mjs` | Length |
|---|---|---|---|---|
| `tyre-wet.mp3` | Sliding sideways on the wet city street | `wet4` | `0 7.9 flat` | 7.4391 s |
| `tyre-dry.mp3` | Sliding sideways on the dry country road: a screech | `dry1` | `highpass=f=350` twice, then `0 7.9 flat` | 7.5106 s |
| `tyre-locked.mp3` | Space pulled, the back wheels stand still | `lock1` | `0 7.9 flat` | 7.0375 s |
| `tyre-spin.mp3` | Burnout: Space and throttle, or a Cobra that starts hard | `spin1` | `0 7.9 flat` | 6.8757 s |
| `meadow.mp3` | Rolling and sliding over grass and earth | `field2` | `0 7.9 flat` | 6.7618 s |
| `scrape.mp3` | Bodywork along a wall, a rail or another car | `scrape1` | `0.5 5.5 flat` | 4.4834 s |

| Short sound, two of each | Heard when | Takes, cut with `tools/hit.mjs` |
|---|---|---|
| `bump-1.mp3`, `bump-2.mp3` | A nudge, up to about 2 m/s | `bump1 .012 .27`; `bump2 .072 .33` |
| `crunch-1.mp3`, `crunch-2.mp3` | Metal bends, about 4 m/s; softly under a post | `crunch2 .275 .95`; `crunch3 .41 1.1` |
| `smash-1.mp3`, `smash-2.mp3` | A heavy crash, from about 8 m/s | `smash1 .02 1.6`; `smash2 .02 1.9` |
| `post-1.mp3`, `post-2.mp3` | Meters, lamp posts, marker posts | `post1 .03 1.1`; `post2 .255 1.1` |
| `kerb-1.mp3`, `kerb-2.mp3` | Wheels over a kerb | `kerb2 .1 .8`; `kerb1 .155 .8` |
| `wood-1.mp3`, `wood-2.mp3` | Trees, fences, wooden houses | `wood1 .025 1.6`; `wood2 .012 1.6` |
| `bush-1.mp3`, `bush-2.mp3` | Shrubs and banks of earth | `bush2 .43 1.2 + bush3 .2 1.3 .6`; `bush3 .2 1.3 + bush2 .43 1.0 .4` |
| `gear-hard-1.mp3`, `gear-hard-2.mp3` | The Cobra's lever going home | `shiftc3 .085 .5`; `shiftc1 .1 .5` |
| `gear-soft-1.mp3`, `gear-soft-2.mp3` | The Cadillac's automatic | `shifta2 .09 .5`; `shifta1 .1 .55` |
| `pops-1.mp3`, `pops-2.mp3` | The Cobra's side pipes: changing up flat out, lifting off | `pops2 .015 .8`; `pops3 .03 .8` |

Generations: `bump1` `BOs9oKFfvkX29acTjt7E`, `bump2` `hp3yndtJq1FQezoKQkmD`, `bush2` `mjKBQ3XggA236l0b9Ixm`, `bush3` `zkL3s35AZFLfKYGom6uL`, `crunch2` `0fcB2m7WpTyGslolw9S8`, `crunch3` `AzztbSqDHBZ6E67RjUSS`, `dry1` `wlBMycKpNdTepdXIoqfZ`, `field2` `etFH6ebhW52Wgtngj5JE`, `kerb1` `0mBwJQxxf7Quxt8FMOGh`, `kerb2` `bjOuTshIy4a3uf7epUuI`, `lock1` `DlRCNy463NyESLwclCl8`, `pops2` `A4uDAftKEnfzppVjzMQs`, `pops3` `7ddfTm8W9T9HrtHgbESn`, `post1` `hNRb8iKmQZmYQZ7MpPBc`, `post2` `qopfupr1YDyt2t6G7LNx`, `scrape1` `BFr6CegrJO3slY6SIN3C`, `shifta1` `49T6XK72Z8NNLNmPmBq1`, `shifta2` `kMKY9njYIPuM1RvdBJO4`, `shiftc1` `l7JgOjPJoCbeUMemG3um`, `shiftc3` `hsFzwWsYp1PDQzbeko19`, `smash1` `pQw7ujurA4HGS5olwwEs`, `smash2` `fPmNO6QPULQoyXT78BpP`, `spin1` `dyReVjOodjAf7ulebIm7`, `wet4` `K8UMIXyt8tJTnJI0vdm2`, `wood1` `oeVp6RlosZBxwjob8Zs4`, `wood2` `oc4gGSR1iWXVcAbsH5Nx`.

What was learnt: ask for a **loop** as if it were made on a machine: "tyre test rig, one constant speed, the same the whole time, never starting or stopping". Asked for "a car sliding", the model plays a scene that swells and fades by 20 to 30 dB. Ask for a **blow** as one single hit, dry, and cut it where it begins: `tools/hit.mjs` makes all of them equally loud, and `strike` decides how loud they are in the game. Filter low rumble out of tyres, or it muddies the engine.

## Another recorded engine

1. Three takes of one car: at rest, rolling evenly, pulling hard. Ask for a steady pitch, dry, close to the tailpipe, no tyres, no gear changes. "Race car" or "full throttle" gives an engine that revs up and down; "on a test bench held at one constant RPM, never revving up or down" holds still.
2. `node tools/loop.mjs take.mp3 public/sound/<name>-idle.mp3 0 9.9`, then `-cruise` and `-load` with `flat`. "Fits" should be near 0.8; a lumpy idle may have less. Note the length it prints.
3. A line in `TAPES` (`src/drive/sound.ts`) with the lengths. `pitch`: the note the engine should have at rest (91 Hz in the Cadillac, 72 in the Cobra) divided by the strongest note of the loop, so that all three share one. `pipe` is its exhaust: how deep, rough, bright and loud.
4. `nature: { tape: '<name>' }` in the car's `Design`.
5. `/?lab=drive`, then `await D.sound(0.7, true, '<car id>')`: idle near -24 dBFS, pulling near -17, peak under -4 up to the train. After that the story is written by hand (flat out, slide, locked, burnout, scraping, blows, then the same in the country) and may peak at -2; at its end the car goes through all its gears. A third `false` gives the written tyres and blows to compare. `D.sound(0.7, false, '<car id>')` gives the written engine to compare. In the picture the strongest line must rise and fall without a step.
