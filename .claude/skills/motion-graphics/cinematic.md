# Cinematic, story, data, code and footage scenes

Read this when a film needs 3D devices, depth, motion blur, characters, data from Excel, code, a photo film or text behind people. All scenes go into the same composition spec as the others.

## Look of the whole film (top-level keys)

- `"motionBlur": true` or `{"samples": 8, "shutter": 180, "scope": "transitions"}`: real blur on transitions and on scenes that carry `"motionBlur": true` themselves. `"scope": "all"` covers everything and takes about `samples` times longer. 3D scenes always blur by themselves.
- `"finish": true` or `{"bloom": 0.25, "grain": 0.2, "vignette": 0.15}`: glow, film grain, darker corners. Both are not available with `transparent`.
- `"theme": {"backdrop": {"name": "aurora|silk|mesh|beams", "speed": 1, "power": 1}}`: a living backdrop in the theme colours.
- Previews are drawn with few samples (grainy blur). Judge the quality with `studio compose <p> <name> --hq` (full quality into `renders/compositions/`, no approval needed) or `--still`.

Transitions: `expand` / `shrink` (`rect` [x, y, w, h] 0..1 of the card that becomes the scene, `radius`), `whip` (`direction`), `zoomblur`, `turn`. Use them with `motionBlur`.

## 3D (cn*)

Common: `title`, `subtitle`, `eyebrow`, `emphasis[]`, `side` left / right / center (where the subject stands), `dof` 0..1 (0.35), `samples` (40).

| Scene | Fields |
|---|---|
| cnDevice | `file` (recording or picture), `start` / `rate` / `parts`, `device` laptop / phone / tablet / monitor, `finish` graphite / silver / gold / white, `move` reveal / orbit / push / hero / top / drift, `cam` [{t, az, el, dist, x, y}], `enter: "pullout"` (starts inside the recording), `exit: "dive"` (ends full-screen inside it: follow with a `video` scene at the matching `start`, no transition), `enterDuration`, `exitDuration`, `second` {file, device, start, rate}, `floor: false`, `textAt` |
| cnLayers | `file` (whole page), `layers` [{rect, file, z}] or the `.layers.json` written by `tools/web-recorder/layers.cjs`, `stagger`, `settle: false` (stays apart): the page's cards lift off in space |
| cnLogo | `file` (SVG with filled shapes; a gradient becomes its middle colour), `name`, `tagline`, `url`, `color`, `material` gloss / metal, `depth` |
| cnTitle | `title`, `subtitle`, `leave` |

## Explainer (exScene)

`actors` (1-5): `pose` or `poses` [{at, pose}] with stand / talk / phone / think / worry / cheer / point / wave / type, `x` 0..1, `at`, `enter` left / right, `face`, `desk`, `headset`, `glasses`, `outfit` casual / suit, `color`, `trousers`, `skin` light / medium / tan / dark, `hair` short / side / long / bun / bald, `hairColor`, `say` [{at, text, for}].
Scene: `title`, `subtitle`, `side` left / right / top, `tone` good / bad / info, `scale`, `icons` [{icon, x, y, at, size, label, tone}] (phone, missed, clock, alert, check, chart, growth, mail, doc, chat, shield, gear, user, money, star, heart).

## Data (dt*)

Common: `title`, `subtitle`, `source`, `unit`, `decimals`. Numbers come from the spec or from `"data": "assets/x.xlsx"` / `{"file", "sheet", "series": "rows|columns"}` (.xlsx, .csv, .tsv; heading row, first column = names or periods). An empty or non-numeric cell stops the render with its place, and so does text like `1,234` that can be read in two ways. CSV files must be UTF-8.

| Scene | Fields |
|---|---|
| dtRace | `periods`, `series` [{name, values, color}], `show` (bars visible): ranking race |
| dtLines | `periods`, `series` (max 6), `callouts` [{at: period index, text, series}] |
| dtMap | `geo` (`"azerbaijan"` is built in, or a GeoJSON in the project with `nameKey`), `values` [{name, value, label}] (Excel: name, value, label), `labels` (how many areas are named) |

Always give `source`, and never invent numbers.

## Code (cd*)

| Scene | Fields |
|---|---|
| cdEditor | `code`, `lang`, `file`, `title`, `subtitle`, `typed: false`, `typeSeconds`, `focus` [{lines: [from, to], note}], `added` [line numbers] |
| cdShell | `lines` [{cmd} / {out, tone ok/warn/bad/dim, wait} / {progress, seconds}], `title`, `subtitle`, `file`, `prompt`, `size` |

## Real pictures and footage

| Scene | Prepare | Fields |
|---|---|---|
| phDepth | nothing: the depth map is made by itself (cached in `analysis/depth/`) | `file`, `move` push / pull / left / right / rise / orbit, `strength` 0..1 (0.5), `amount` (1), `focus` [x, y] of the subject, `dof`, `title`, `subtitle`, own `depth` map |
| ftBehind | `studio matte <p> <media> --start a --end b` | `file`, `cutout`, `start`, `cutoutStart` (the `--start` given to matte; default = `start`), `title` (stands behind the person), `subtitle`, `y`, `at`, `size`, `color`, `dim`, `background` ("theme", "#RRGGBB", picture or clip replaces the original), `zoom`, `muted` |
| ftTrack | `studio track <p> <media> --at t --box x,y,w,h` | `file`, `start`, `rate`, `labels` [{track, text, sub, style pin / flat, dx, dy, at, for, size, color}] |

- Look at the edges of a cutout (hair, hands) in stills before the film; `--fine` for hard cases, `--only x,y,w,h` when other people are in the picture.
- Large camera `amount` in phDepth shows light slivers at tree and rock edges: stay at 1 or below for busy outlines.
- `studio enhance`: `--slow 2|4|8`, `--fps 50|60`, `--upscale 2|3|4`. Faces look painted above `--strength 0.6`; use 1 only for screens and graphics.
- These tools move or enlarge real footage. Do not use them to put a person at a real place or event where they were not.

## Music that follows the film

`studio music <p> <composition> --style cinematic|tech|uplift|playful|tension [--plan-only]` writes `assets/music/<name>.m4a`: tempo fitted to the scene changes, tension into the peak, impacts on the cuts, resolve on the last scene. Set `"energy": 0..1` on a scene to steer it. Claude cannot hear it: ask the user to listen.
