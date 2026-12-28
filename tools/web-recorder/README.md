# web-recorder

Scripted screen recordings of web apps (admin panels, SaaS dashboards, PWAs) for Video Studio promos.
It drives a headless Chromium with Playwright and captures frames with the Chrome DevTools screencast at
the device pixel ratio, so the text is sharp. It draws a smooth fake cursor with click ripples, hides dev
overlays (Next.js, Vite) and scrollbars, and encodes a constant 30 fps H.264 MP4 ready for `studio import`.

`example.scenes.cjs` in this folder is a complete starting point.

## Setup (once)

```bash
cd tools/web-recorder && npm install      # playwright 1.62.1, reuses the cached Chromium in %LOCALAPPDATA%\ms-playwright
```

If Playwright ever asks for a browser: `npx playwright install chromium` (inside this folder).

## Workflow

1. **Run the app locally** with its demo data (the app's README). Prefer starting only the servers you
   need. Dev servers compile pages on first visit, so warm them up with step 2.
2. **Probe**: sign in, screenshot routes, list their links (to find detail-page ids):
   ```bash
   node tools/web-recorder/probe.cjs projects/<p>/scripts/scenes.cjs projects/<p>/analysis/probe events bookings map
   ```
   Then Read `contact-sheet.jpg`. In Git Bash, write routes without the leading slash (or set
   `MSYS_NO_PATHCONV=1`), because Git Bash rewrites `/events` into a Windows path.
3. **Write the scenes file**: copy `example.scenes.cjs` to `projects/<p>/scripts/scenes.cjs`. Put
   credentials in environment variables, not in the file.
4. **Record** (all scenes, or the named ones):
   ```bash
   APP_EMAIL=... APP_PASSWORD=... node tools/web-recorder/run.cjs projects/<p>/scripts/scenes.cjs projects/<p>/intermediates/recordings [s01 s02]
   ```
   The recorder never overwrites: an existing `<name>.mp4` gets `_v2`, `_v3`...
5. **Review** each clip with a 1 fps contact sheet before importing, e.g.
   `ffmpeg -i clip.mp4 -vf "fps=1,scale=640:-1,tile=3x4" -frames:v 1 sheet.jpg`, and Read it.
   Note the loading skeletons, blurry map tiles mid-zoom and half-built layouts so you can cut them.
6. **Import** with `uv run studio import <p> <clips...>`, then build a composition with `device` scenes:
   `"frame": "browser"` for desktop clips (aspect `2160/1216`), and the phone frame for `mobile` clips
   (aspect `1170/2532`). See the motion-graphics skill.

## Scenes file

```js
module.exports = {
  baseUrl: 'http://localhost:3000',
  preset: 'desktop',            // 'desktop' 1440x810 @1.5x -> 2160x1216, 'mobile' 390x844 @3x -> 1170x2532
  colorScheme: 'light', locale: 'az-AZ',
  async login(page, baseUrl) {...},   // optional, runs before each scene, not recorded
  scenes: {
    s01_name: {start: '/path', pre: 1500, scenario: async page => {...}},
    s02_mobile: {preset: 'mobile', baseUrl: 'http://localhost:3002', login: false, start: '/b/<token>', pre: 5000, scenario: ...},
  },
};
```

Per-scene keys override the top-level ones: `baseUrl`, `preset`, `login` (`false` turns it off),
`colorScheme`, `locale`, `context` (extra Playwright context options), `start`, `pre` (ms to settle
before recording), `timeout`.

### Helpers (from `recorder.cjs`)

| Helper | Use |
|---|---|
| `move(page, x, y, ms)` | eased cursor move to CSS px |
| `to(page, selectorOrLocator, ms, dx, dy)` | move onto an element (dx/dy = point inside, 0..1) |
| `click(page, selectorOrLocator, ms)` | move, then click with a ripple |
| `wheel(page, dy, ms)` | smooth mouse-wheel scroll of what is under the cursor |
| `smoothScroll(page, y, ms)` + `yOfText(page, 'Heading')` | eased window scroll (mobile pages) |
| `settle(page, ms)` | wait for network idle, without hanging on pages that poll |
| `wait(page, ms)` | pause (gives the viewer reading time) |
| `mark(page, selectorOrLocator, ms, 'label')` | ask the auto camera to frame an element for `ms` (no click) |

Every recording also writes `<name>.events.json` next to the MP4: clicks, wheel scrolls and marks with times on
the video timeline and positions as fractions of the frame. Plans use it with segment `"autozoom": true`,
compositions with scene `"autoCam": true` (device / pane scenes), and `studio autozoom <p> <events>` prints the
camera keys. `studio record-app` writes the same file for Android recordings.

## Lessons (keep scenes clean)

- **Click through the UI** (sidebar links, tabs) instead of `page.goto` mid-scene. Client-side routing
  avoids white flashes. Navigation still shows loading skeletons for about 1 s: cut them with `parts` in the
  composition, splitting the clip before the click and resuming once the data is shown.
- Playwright waits forever for a missing element unless a timeout is set. The recorder sets 25 s, and a
  failing scene prints `FAIL <scene>` and the run continues. Check selectors with the probe output
  (exact UI text: "gəlirlilik" is not "gəlirlik").
- Never wait for `networkidle` without a timeout: dashboards that poll never go idle. Use `settle()`.
- Mobile pages animate in after load: use `pre: 5000`, and start the composition part after the first
  2 to 3 s of the clip.
- Leaflet or other tile maps show blurry, upscaled tiles while zooming: skip those 0.5 to 1 s with `parts`.
- Odd pixel heights break yuv420p: the recorder rounds the output to even sizes (1215 -> 1216).
- Use the app's own copy (UI text, docs, an existing presentation) for captions. Add a
  "Ekranlardakı məlumat nümunədir" note when the footage shows demo data.

## Smooth 60 fps and 4K recordings

Set `smooth: true` (and optionally `fps: 50` or `60`, default 60) on a scene or for the whole file. The page's clock is stopped and
moved one step per video frame, so the clip is perfectly even on any computer. Existing scenarios work unchanged; recording takes
longer than the clip. Time spent waiting for the network is left out. `preset: 'desktop4k'` records 1920x1080 at 2x (3840x2160).
Use the normal mode for pages that play video or sound, or that live on a real-time connection.

Check: `node --test tools/web-recorder/test/smooth.test.cjs`.

## Page layers for the 3D scene

```bash
node tools/web-recorder/layers.cjs projects/<p>/scripts/scenes.cjs projects/<p>/assets/ui <scene> [--select ".card"] [--max 8]
```

Writes `<scene>.png` and `<scene>.layers.json`; give the JSON to a `cnLayers` scene as `"layers": "assets/ui/<scene>.layers.json"`.

## Canvas games: frame-exact 60 fps

The screencast is real time and 30 fps. For a browser game use `framecap.cjs` instead: a small page imports the game's own
modules, steps its simulation once per video frame and returns the canvas, so clips are smooth on any computer and native in
16:9 and 9:16. The page defines `capReady`, `capStart(opts)`, `capFrame(i)` and optionally `capAudio()` (WAV rendered with an
`OfflineAudioContext`); `virtualClock: true` replaces `performance.now` / `requestAnimationFrame` with a clock moved by
`__tick(ms)`. With a seeded simulation, first run it in Node without a picture to find the best seconds.

## Icon for endcards

```bash
node tools/web-recorder/icon.cjs projects/<p>/assets/app-icon.png --from "#235BC8" --to "#7C3AED" --svg '<circle cx="12" cy="12" r="10"/>'
```

`--svg` takes the inner elements of a 24x24 stroke icon (lucide.dev). The default icon is a compass.
