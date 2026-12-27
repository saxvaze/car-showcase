# Chrome Hour

Browser car showcase: three.js 0.188 `WebGPURenderer` + TSL, Vite, strict TypeScript, Vitest. Graphics come first; driving is slow on purpose. See README.md for keys, labs and tools.

## Rules
- Metres, seconds, radians. Yaw 0 faces -z, x is east, traffic keeps right.
- Everything is made in code. No downloaded models, textures or sounds.
- Budget at High, 1600x900 on an M4 Pro: 60 fps, GPU under 14 ms of real work, about 330 draws. Measure with `tools/passes.mjs`: passes overlap on Apple GPUs, so only its merged "busy" number means anything. `cost().gpu` also counts waiting for the CPU.
- Look at pictures before calling a visual change done, in at least a bright and a dark street.

## How the light works (`src/core`)
- About 1000 lamps, all clustered, none with a shadow. The nearest few street lamps swap in a real shadow (`lamps.ts`). Lamps have a size (`SIZE` in `bounce.ts`), so nothing burns out next to them; the shader in `engine.ts` and `irradiance` must agree.
- Bounced light is baked at load from boxes into two grids (`bounce.ts`, `city/light.ts`).
- Wet ground mirrors the street through one planar picture (`mirror.ts`); `kit.mirror.at` once per material.
- Car paint, chrome and nearby traffic mirror a live cube picture (`probe.ts`). Never use `probe.env()` on something drawn on `LAYER.PROBE`: it would sample the picture it is being drawn into.
- See-through materials must not write normals or motion: `World.clear` does that for everything present when the world is prepared.
- A material may sample more than 16 textures only because `Engine.create` asks for a higher limit.

## Traps
- `car.pose` moves wheels and body only. The app sets `root.position` and `rotation.y`.
- Shader and limit errors show up as a black or missing surface plus a console error, never as a crash: read the console.
- Vite hot reload is off. Lab pages are imported by address, not by glob.
