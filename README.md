# blood-tris

A falling-block game where the pieces are gelatin, cleared rows turn to liquid, and four at once burst.

**Play it: https://andynu.com/bloodtris/**

The rules and the physics are written in [Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly. A thin layer of TypeScript handles keys, touch and sound, and WebGL2 prints everything as ink dots.

## Playing

| Key | Does |
|---|---|
| ← → | Move |
| ↑ or x, z | Turn, turn back |
| ↓, space | Fall faster, drop |
| c | Hold |
| p, r, m | Pause, restart, sound |

Touch screens get on-screen buttons, and phones a layout of their own: the board fills the screen, and a tap on the hold box holds a piece. The calm button turns off the wobble, splashes and flashes. Until you press it, calm follows your system's reduced motion setting.

Clearing rows multiplies your points for a few seconds, and clearing more before the time runs out adds to the multiplier, up to ×20.

A few pieces carry something. Clear the row it is in to set it off:

| Power | Does |
|---|---|
| Transfusion | The next five pieces are straight lines |
| Clot | Slows everything for ten seconds |
| Hemorrhage | Bursts the bottom three rows |
| Melt | The next piece is liquid and fills the lowest holes |
| Leech | Eats the tallest column for a while |
| Heartbeat | Drops on the beat raise the multiplier |

Two are bad:

| Trouble | Does |
|---|---|
| Metastasis | Infects its neighbors, and rows with a sick block earn nothing. Clear its source to stop it, or clear four rows with the source among them to cure everything. |
| Anemia | Clear it before ten more pieces land, or it ruptures and leaves holes |

## Building

You need Node 24, Blood 0.0.22, and a Rust toolchain for its `wasm-ld`. There are no npm dependencies.

```sh
npm run build
npm run serve     # http://127.0.0.1:4173
npm test          # the Blood tests, and that both languages agree on shared numbers
npm run check     # type checks (needs deno), Blood check and lint
```

`dist/` is then a folder of static files that any web server can host.

Add `?debug` to the address for keys that set up each power and clear, `?seed=5` to repeat a game, or `?clear=slosh` or `?clear=burst` to pick how rows leave. `web/source/debug.ts` has the full list.

## Where things are

| Where | What |
|---|---|
| `game/rules.blood`, `powers.blood` | The rules. They know nothing about drawing. |
| `game/goo.blood`, `slosh.blood`, `spray.blood` | Gelatin and merging, draining rows, droplets |
| `game/scene.blood`, `exports.blood` | What the renderer reads, and the functions JavaScript calls |
| `web/source/shaders.ts` | The drawing |
| `web/source/layout.ts` | Where the board goes on desktops, tablets and phones |
| `web/source/pictures.ts` | The powers' pictures, typed out dot by dot |
| `web/source/` | Keys, touch, sound, words, layout |

The effects can read the game but never change it, so no wobble can move a cell. Tuning constants are named and at the top of each file.

## Credits

The look follows [blood-lang.org](https://blood-lang.org). The fluid solver, both lighting models, the stamps and the paper grain are adapted from [anomalyco/blood](https://github.com/anomalyco/blood) (MIT, © 2026 Anomaly); see `THIRD-PARTY-LICENSE-blood.txt`. The fonts are OpenMono, under the SIL Open Font License in `web/fonts/OpenMono-OFL.txt`. This is a fan project, not affiliated with either.

## License

MIT, see `LICENSE`. The parts adapted from Blood and the fonts keep their own licenses, listed under Credits.
