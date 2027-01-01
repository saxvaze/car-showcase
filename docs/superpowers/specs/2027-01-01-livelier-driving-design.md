# Livelier driving: design

Owner's brief (2027-01-01), in short: looking at the cars is good, driving them should be fun as well. Not a sports game and not aggressive, but a little more of both. Raise the speed limit and the acceleration. Space is a handbrake that also makes the wheels spin. The car must not brake by itself any more: whoever wants to hit another car or a building may.

## What changes for the player
| | Before | Now |
|---|---|---|
| Top speed | 60 km/h, every car | Cadillac about 110, Cobra about 140 km/h |
| 0 to 50 km/h | 6 s | Cadillac about 3.3 s, Cobra about 2.2 s |
| Space | a weak brake | the back wheels lock and the tail comes round; with the pedal down they spin, smoke and draw circles |
| Braking by itself | for kerbs, cars and people | never |
| Kerb | an invisible wall | a bump: one can drive on the pavement, up to the house fronts |
| Meters, sign poles, bins, news boxes | out of reach behind the kerb | they fall over and stay down until the page is loaded again; lamps, trees, hydrants and postboxes stand |
| Stuck | impossible | R (B on a gamepad) puts the car back into the nearest lane; whoever pushes without getting anywhere is told so |
| Other cars | like rocks | they are pushed away, turn, stop with their indicators on, and drive on; parked ones go back to their kerb when nobody sees it |
| People | the car stops for them | they jump out of the way, always in time |

## What stays
- The film car (K) drives as politely as before. It asks for it with `Controls.careful`: then the car keeps its old guard and stays between the kerbs.
- Nobody on foot is ever hit. That used to be the car's job, now it is theirs.
- No damage, no score, no car on its roof. The picture comes first; weight, not arcade.
- The Square stays closed to cars: its bollards and its kerb are solid.

## Approaches
| | Trade-off |
|---|---|
| **Keep the own model, give each axle its own sideways speed (picked)** | With a moment of inertia of m(L/2)2 front and back axle are independent, so each needs one clamp. While the tyres hold it is exactly the old path: parking, film and tests stay as they are. |
| A physics engine | Real crashes for free, but a new package, and the feel would have to be found again |
| Only turn up the numbers and fake a skid by turning the picture | Little work, but it would not carry the car sideways, and that is the fun |

## Parts and who owns them
| Part | Files |
|---|---|
| Physics, solid things, interface, documents | `drive/car.ts`, `drive/shape.ts`, `drive/solid.ts`, `city/street/topple.ts`, `app.ts`, `ui/`, `tests/drive.test.ts`, `tests/slide.test.ts`, `tests/topple.test.ts` |
| Traffic that can be hit | `traffic/`, `tests/traffic.test.ts`, `tests/knock.test.ts` |
| People who jump aside | `people/rules.ts`, `people/index.ts`, `tests/people.test.ts` |
| Smoke, tyre marks, sparks, spinning wheels, camera | `drive/trail.ts`, `car/assemble.ts`, `drive/cameras.ts`, `city/index.ts`, `tests/trail.test.ts` |
| Tyres, blows, scraping, speed | `drive/sound.ts`, `tests/sound.test.ts` |

The contract between them is in `src/core/types.ts`: `Controls.careful`, `CarState.slide/slip/spinRear/scrape/bang/lie`, `Obstacle.knock`.
