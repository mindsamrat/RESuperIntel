# Mumbai Ride

Open-world motorcycle game in the browser. It uses the real street map of Mumbai's island city, from Colaba to Bandra, BKC and Sion, and starts at Dadar TT.

```
npm install
npm run dev      # local server
npm run build    # type-check and build into dist/
npm run pack     # same, plus a base64 map for hosts that refuse .gz files
```

`dist/` is a static site. Any static host works.

## Controls

| | Keyboard | Gamepad |
|---|---|---|
| Throttle / brake | W / S or arrows | RT / LT |
| Steer | A / D or arrows | Left stick |
| Rear brake (slide) | Space | A |
| Horn, camera | H, C (V jumps to first person) | X, Y |
| Map, weather | M, T | |
| Back on the road | R | B |
| Sound, pause | N, Esc | |

Phones get on-screen controls. Drag the view to look around.

## Modes

- **Free ride**: go anywhere, or pick a destination on the map.
- **Dabba run**: timed tiffin deliveries between real shops. Faster drops earn bigger tips.
- **Mumbai darshan**: find 18 landmarks. Progress is saved in the browser.

## What is real and what is not

Real, from map data: street layout, names, one-ways, bridges, building footprints, railway lines, parks, coastline, mapped trees, signals, bus stops and shop names.

Measured from orbit: heights for 98,437 of 112,896 buildings (Google Open Buildings 2.5D Temporal 2023, which tops out near 100 m), 64,569 tree positions and heights (Meta / WRI canopy model), and ground and roof colour (Copernicus Sentinel-2, 10 m).

Estimated or invented: the remaining building heights, all facades, road widths where unmapped, vehicles, people, street furniture and hoardings. Terrain is flat and tunnels are left out.

## Map data

`public/city.bin.gz` is compiled from [Overture Maps](https://overturemaps.org) and [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL). To rebuild it, in Python with `pyarrow`, `shapely` and `numpy`:

```
python tools/fetch_overture.py <release> <theme> <type>   # writes osm/<type>.parquet
python tools/fetch_satellite.py osm                      # writes osm/sat.npz: heights, trees, ground colour
python tools/build_city.py osm public/city.bin.gz        # then set MAP_GZ in src/main.ts to the new file size
```

## Code

| File | Job |
|---|---|
| `src/city.ts` | Map format, surfaces, collision, routing |
| `src/worker.ts`, `src/meshb.ts` | Builds 256 m tiles off the main thread |
| `src/world.ts` | Tile streaming, props, signals |
| `src/materials.ts`, `src/textures.ts`, `src/sky.ts`, `src/post.ts` | Look: surfaces, weather, reflections, bloom |
| `src/player.ts`, `src/traffic.ts` | Bike physics, camera, vehicles, people, trains |
| `src/main.ts`, `src/ui.ts` | Game loop, jobs, input, HUD, map |

Open the game with `#dev` in the URL to expose its state as `window.__g` for tests.
