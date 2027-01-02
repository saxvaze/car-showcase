# Adding a car

A car is one folder in `src/car/` that exports one `Design`, and one line in `src/car/index.ts`. Garage, menus, driving, traffic, people, film cameras, headlamps and sound follow by themselves.

Two examples, both with a file for each area. `cobra-427/` is the shorter one: a small open car, its whole skin one surface (`shape.ts`), stripes, no roof. `cadillac-59/` is the big one, with a roof, window frames and much trim. Only real cars go into the garage.

## Steps

1. **Collect the real figures**: length, width, height, wheelbase, track, wheel radius, front overhang, and photographs from the front, side, rear and three quarters. If the user gave pictures, those decide.
2. **Copy** the example closer to your car to `src/car/<id>/`, rename the export, change `id`, `name`, `year`, `line` (two short lines), `facts` (four) and `SIZE`.
3. **Add it** to `DESIGNS` in `src/car/index.ts`. For a new tab add a line to `CATEGORIES` as well.
4. **Shape it**, in this order: outline from the side, sections, glass house, openings and gaps, front, rear, wheels, trim, cabin. Look after every step:
   `node tools/shot.mjs '/?lab=car&car=<id>' shots/car steps.mjs`, with steps like `['three', "look([-3.4,1.25,-4.6],[0,0.55,0],34)", { wait: 900 }]`. Take the same pictures with `&back=1`: nothing on the outside may be pink.
5. **`npx vitest run tests/cars.test.ts`** checks every car in `DESIGNS`: sound geometry, no panel that faces inwards when seen from front, rear, side or top, real size, symmetry, budget, lamps, places for driver and camera. `npx vitest run tests/driver.test.ts` puts the driver into each of them: his eyes have to come out at `anchors.eye`, his hands at the rim and his feet above the floor. No test needs to be written. It cannot tell whether the car is beautiful, nor see a door card poking through or a gap one can look into.
6. **See it in the game**: `CAR=<id> node tools/shot.mjs '/' shots/<id> tools/car.mjs` plays the real thing and takes all pictures: five garage views, four cameras, film, photo. Then one bright and one dark street:
   `node tools/shot.mjs '/?lab=city&car=<id>&at=6,-60,0' shots/<id> steps.mjs` (`at` is x, z, yaw; places are in `city/plan.ts`).

## The design (`Design` in `assemble.ts`)

| Field | |
|---|---|
| `size` | Metres. The footprint for kerbs, traffic and people is made from it, so it must be true. `width` is measured over paint, chrome and lamps: door mirrors have to stay inside it. |
| `parts()` | One geometry for each material, see below. Called once. |
| `anchors` | Points in car space. `headlamps` and `taillamps` (both sides) are where light comes from, `exhausts` where the pipes end, `eye` is the driver's, `bonnet` is where the bonnet camera is bolted on: about 0.17 above the metal. |
| `paints` | `RECIPES` from `materials.ts`, or a list of your own. The first is shown first. For two-tone paint give the recipe a `second` colour, a plain enamel. |
| `hide` | Colour of the seats, linear. |
| `helm` | The steering wheel: middle and axis (towards the driver), radius and thickness of the rim, and how many times as far as the front wheels it turns (5 to 6; more and his hands cannot follow). Its geometry is the part `helm`, built where it stands in the car. |
| `gauges` | Dials with live hands: pivot, which way the dial faces, radius, `of` (`mph` or `rpm`), what it says at both ends and where the hand stands there (`sweep`, radians from the top; on a ribbon, `strip`, metres). Leave the hand out of the picture in `art()`, and let the numbers of picture and `sweep` agree. |
| `mirror` | The inside mirror: middle, width and height of its glass. It turns itself so that the driver sees the road behind. Give it a frame with `housing` from `dash.ts`. |
| `seat` | Where the driver's hip is, how far he leans back, where his feet rest and press, and how steep his soles are. |
| `art()` | A square canvas for plates, dials and crest. Unused areas stay black. |
| `rear` | Optional: how much wider the back wheels are than the front ones, as a factor. |
| `nature` | Optional, only what differs from the Cadillac: `pull`, `brake`, `loud` as factors, `top` speed in m/s, `grip` of the tyres in m/s² (less slides sooner; `pull` x 5.9 above 0.78 x `grip` chirps when it starts), `soft` (1 a sofa, 0.3 a sports car), `idle` and `full` in turns a minute, `gears` (how fast each one goes at full turns, m/s; the last not below `top`) and `shift` (`time` in s, `cut` how much of the pull goes, `hard` 0 an automatic, 1 a lever; above 0.5 the dashboard shows the gate), `tape` if it has a recorded engine ([sounds.md](sounds.md)). |
| `views` | Optional: another name for the garage view "Fins" (`labels.fins`), and other camera figures for single views (`shots`, see `motion/garage.ts`). The usual ones are aimed at a low car: for anything over about 1.5 m set `shots.cabin` and `shots.fins`. |

## Car space and parts

x right, y up, z back. The ground is y 0; z 0 lies midway between the axles, so the front axle is at `-wheelbase / 2` and the nose at `-wheelbase / 2 - frontOverhang`.

| Part | Holds | `tag` (x, y, z, w) of its vertices |
|---|---|---|
| `paint` | body panels, roof, pillars | signed metres to the nearest panel gap (`outline`; 1 = none), shade 0..1 (1 = open), metres inside the second colour (0 or less = the first) |
| `chrome` | bright metal | added roughness |
| `dark` | floor, wells, dashboard, grille holes, rubber | colour r, g, b (linear), roughness plus a `KIND`: carpet, vinyl and cloth get their grain and pile from the shader |
| `helm` | the steering wheel | colour r, g, b (linear), roughness plus `KIND.wood` for a wooden rim; below 0 = bright metal of that roughness |
| `hide` | seats, door cards | brightness, depth of pleats, shade |
| `glass` | all panes | tint, 0 in the middle to 1 at the rim |
| `lamps` | every lens | `LAMP` kind; for `park` 1 = also the indicator, 0.5 = not. uv runs -1..1 across the lens |
| `decal` | plates, dials | how much it glows with the lights on. uv into `art()` |
| `tyre` | one tyre, about the x axis, good side to +x | white wall, tread, 0 rubber / 1 picture / 2 red rim / 3 iron. For a painted rim use 1 and point its uv at a patch of colour in `art()` |
| `cover` | its hub cap or rim | as chrome |

`paint`, `chrome` and `lamps` show from one side only, `dark` and `hide` from both. Whatever one can look into (cab, load bed, grille opening) needs an inner skin of its own.

All ten must hold something. `assemble` places the wheels, steers and turns them, turns the steering wheel, moves the hands of the dials, and leans the body.

The cabin is looked at from half a metre away (`&cabin=1` in the lab): round every edge, and give what the driver sees its seams, knobs and screws.

`lamps` needs at least `head`, `park`, `bullet` (red, also brake and indicator) and `reverse`; `ring` is a red ring round a bullet.

## The modelling kit (`geo.ts`)

- `net(points, { mirror: true })`: a smooth skin over rows of points. **Use it for every large painted surface**: lamps run over it in clean lines. First index along the car from front to back, second from the middle outwards and down; then the good side is outside.
- `keyed([[z, a, b], ...])`: values along the car from a few keys, never overshooting. `through` and `even` for curves through points; `through` bulges between points that are unevenly spaced, so put some along the straights.
- `shape.surface(f, us, vs, { keep, tag, flip })`: turns a surface into triangles. Where `keep(p)` is negative it is cut off along an exact edge (wheel arches, cabin); it returns those edges to hang mouldings on.
- `outline(points)`: distance to a closed line. Feed it to `keep` for openings and to `tag` for panel gaps. Gaps are drawn, not modelled: no geometry is needed for doors. Keep the sign: the line is drawn where it changes, and with `Math.abs` it disappears. With several outlines take the smallest.
- `coons` fills a frame of four curves: right for a flat front with an opening for the grille.
- `shape.tube`, `sweep`, `lathe`, `box`, `fan`, `skin` for the rest; `aim(at, dir)` and `place(x, y, z, ...)` say where. A `tube` with `closed: true` wants its first point again at the end. With `aim(at, [1, 0, 0])` the `arc` of a lathe begins at the bottom, a quarter turn points back and a half turn up: wells are `[π/2, 3π/2]`. `fan` shows the side from which its ring runs counter-clockwise; otherwise set `flip`.
- `cushion(shape, outline, x0, x1, r, tag)`: a seat cushion or bolster from its outline seen from the side.
- `shape.both(() => ...)` builds one side and mirrors it. `twice([a, b], ...)` does so for several shapes at once.

## What makes it look real

- Real proportions first. A wheel 2 cm too small is noticed before any missing detail.
- No flat panels: every surface has a slight crown, or it mirrors like a window.
- Edges have a radius: a tube or a rounded box, never a bare corner.
- Close everything: floor, wheel wells, behind the grille. Light shining through gives a model away.
- Thin bright lines (drip rail, window frames, sill) and dark gaps do more than extra polygons. The limit is 450,000 triangles; the Cadillac stays under it.
- Check ripples with `/?lab=car&car=<id>&zebra=1`: the stripes must flow. `&back=1` shows faces turned the wrong way in pink, `&studio=1` gives studio light, `&lights=head,brake,left,reverse` the lamps, `&drive=1` rolls it past lamps.

## If something is off

- **A surface is missing**: it faces inwards. Set `flip`, or swap the two directions.
- **Black patches or sparks on paint**: broken normals where points coincide; keep neighbouring rows apart.
- **Dark lines all over the paint**: `tag.x` is 0; use 1 where there is no gap.
- **The beam starts inside the body or the lens is burnt out**: move `anchors.headlamps`.
- **Red light floods a pale tail**: the city hangs the red lamps 0.35 m behind `anchors.taillamps`; move those points forward, as the Cobra does.
- **Paint colour looks like plastic**: raise `metal` in its recipe and darken `edge`.
