# Adding a car

A car is one folder in `src/car/` that exports one `Design`, and one line in `src/car/index.ts`. Garage, menus, driving, traffic, people, film cameras, headlamps and sound follow by themselves.

Two examples: `starter/` is the plainest complete car, one file of 85 lines. `cadillac-59/` is what a finished one looks like: a file for each area (front, rear, trim, cabin ...).

## Steps

1. **Collect the real figures**: length, width, height, wheelbase, track, wheel radius, front overhang, and photographs from the front, side, rear and three quarters. If the user gave pictures, those decide.
2. **Copy** `src/car/starter/` to `src/car/<id>/`, rename the export, change `id`, `name`, `year`, `line` (two short lines), `facts` (four) and `SIZE`.
3. **Add it** to `DESIGNS` in `src/car/index.ts`. For a new tab add a line to `CATEGORIES` as well.
4. **Shape it**, in this order: outline from the side, sections, glass house, openings and gaps, front, rear, wheels, trim, cabin. Look after every step:
   `node tools/shot.mjs '/?lab=car&car=<id>' shots/car steps.mjs`, with steps like `['three', "look([-3.4,1.25,-4.6],[0,0.55,0],34)", { wait: 900 }]`.
5. **`npx vitest run tests/cars.test.ts`** checks every car in `DESIGNS`: sound geometry, faces turned outwards, real size, symmetry, budget, lamps, places for driver and camera. No test needs to be written.
6. **See it in the game**: garage (all five views), then drive it past the Square and through a side street, with all three cameras, cinema (K) and photo (P). `/?lab=city&car=<id>` is quicker for single pictures.

## The design (`Design` in `assemble.ts`)

| Field | |
|---|---|
| `size` | Metres. The footprint for kerbs, traffic and people is made from it, so it must be true. |
| `parts()` | One geometry for each material, see below. Called once. |
| `anchors` | Points in car space. `headlamps` and `taillamps` (both sides) are where light comes from, `exhausts` where the pipes end, `eye` is the driver's, `bonnet` is where the bonnet camera is bolted on: about 0.17 above the metal. |
| `paints` | `RECIPES` from `materials.ts`, or a list of your own. The first is shown first. |
| `hide` | Colour of the seats, linear. |
| `art()` | A square canvas for plates, dials and crest. Unused areas stay black. |
| `nature` | Optional, only what differs from the Cadillac: `pull`, `brake`, `loud` as factors, `soft` (1 a sofa, 0.3 a sports car), `idle` and `full` in turns a minute. |
| `views` | Optional: another name for the garage view "Fins" (`labels.fins`), and other camera figures for single views (`shots`, see `motion/garage.ts`). |

## Car space and parts

x right, y up, z back. The ground is y 0; z 0 lies midway between the axles, so the front axle is at `-wheelbase / 2` and the nose at `-wheelbase / 2 - frontOverhang`.

| Part | Holds | `tag` (x, y, z, w) of its vertices |
|---|---|---|
| `paint` | body panels, roof, pillars | signed metres to the nearest panel gap (`outline`; 1 = none), shade 0..1 (1 = open) |
| `chrome` | bright metal | added roughness |
| `dark` | floor, wells, dashboard, grille holes, rubber | colour r, g, b (linear), roughness |
| `hide` | seats, door cards | brightness, depth of pleats, shade |
| `glass` | all panes | tint, 0 in the middle to 1 at the rim |
| `lamps` | every lens | `LAMP` kind; for `park` 1 = also the indicator, 0.5 = not. uv runs -1..1 across the lens |
| `decal` | plates, dials | how much it glows with the lights on. uv into `art()` |
| `tyre` | one tyre, about the x axis, good side to +x | white wall, tread, 0 rubber / 1 picture / 2 red rim / 3 iron |
| `cover` | its hub cap or rim | as chrome |

All nine must hold something. `assemble` places the wheels, steers and turns them, and leans the body.

`lamps` needs at least `head`, `park`, `bullet` (red, also brake and indicator) and `reverse`; `ring` is a red ring round a bullet.

## The modelling kit (`geo.ts`)

- `net(points, { mirror: true })`: a smooth skin over rows of points. **Use it for every large painted surface**: lamps run over it in clean lines. First index along the car from front to back, second from the middle outwards and down; then the good side is outside.
- `keyed([[z, a, b], ...])`: values along the car from a few keys, never overshooting. `through` and `even` for curves through points.
- `shape.surface(f, us, vs, { keep, tag, flip })`: turns a surface into triangles. Where `keep(p)` is negative it is cut off along an exact edge (wheel arches, cabin); it returns those edges to hang mouldings on.
- `outline(points)`: distance to a closed line. Feed it to `keep` for openings and to `tag` for panel gaps. Gaps are drawn, not modelled: no geometry is needed for doors. Keep the sign: the line is drawn where it changes, and with `Math.abs` it disappears.
- `shape.tube`, `sweep`, `lathe`, `box`, `fan`, `skin` for the rest; `aim(at, dir)` and `place(x, y, z, ...)` say where.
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
- **Paint colour looks like plastic**: raise `metal` in its recipe and darken `edge`.
