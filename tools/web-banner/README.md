# web-banner

Looping video banners for websites (wide strips such as 1110x138, or any other size), drawn as an HTML page and
rendered frame by frame. Text, logos and gradients stay vector until the last step, so a banner that is unreadable as a
small video can be rebuilt sharp at 2x, in several languages, from one file.

It uses the Playwright install of `tools/web-recorder`: run `npm install` there once (and `npx playwright install chromium`
if Playwright asks for a browser).

| File | What it does |
|---|---|
| `render.cjs` | HTML page -> silent MP4 (H.264, faststart) + poster JPG, or still PNGs |
| `kit.js` | Browser helpers: slides on a loop, light beam wipe, circle picture reveal, rising text lines, wave lines |
| `example.html` | Starting point with two slides and two languages |
| `compare.cjs` | Before / after sheet (PNG) to send with the new version |

## Page contract

```js
window.DURATION = 10;          // seconds
window.seek = t => { ... };    // draw the moment t; no timers, no CSS animations, no Math.random()
window.ready = Promise;        // optional: fonts and images are loaded
```

## Workflow

```bash
cp tools/web-banner/example.html projects/<p>/scripts/banner.html    # fix the kit.js path inside
node tools/web-banner/render.cjs projects/<p>/scripts/banner.html projects/<p>/analysis/stills --still 0,4.4,6
node tools/web-banner/render.cjs projects/<p>/scripts/banner.html projects/<p>/renders/banner-en.mp4 --query lang=en
uv run studio qc <p> renders/banner-en.mp4 --width 2220 --height 276 --fps 30
node tools/web-banner/compare.cjs projects/<p>/scripts/sheet.json projects/<p>/renders/compare.png
```

Options: `--width 1110 --height 138` (CSS px), `--scale 2`, `--fps 30`, `--crf 20`, `--workers 4`, `--query a=b`,
`--still t1,t2`. Outputs are never overwritten (`_v2`, `_v3`). The renderer compares the last and the first frame and
warns when the loop would jump: the seam is judged against the motion of the neighbouring frames.

## On the site

```html
<video autoplay muted loop playsinline preload="metadata" poster="/images/banner-en.jpg" style="display:block;width:100%;height:auto">
  <source src="/videos/banner-en.mp4" type="video/mp4">
</video>
```

## Lessons

- **Rebuild, do not upscale.** In a 138 px strip the letters have fewer than 20 rows of pixels; no upscaler brings them back.
- **Look at the real slot first**: container width, page background, neighbours, language versions. A white plate at the
  edge disappears on a white page; keep the banner's own background around it.
- **On a phone** a 1110x138 strip is about 43 px high. Small text cannot be read there: offer a taller mobile version.
- **Contrast**: at least 4.5:1 for small text and 3:1 for large text, measured where the letters are. Darken the
  background behind the text and keep the bright brand colour at the edges.
- **Split long text into slides** instead of shrinking it, and give every slide about 1 s per 15 characters.
- **Fonts**: check capital Ə, dotted İ, ş, ğ and Cyrillic in the chosen font before the layout. Many fonts fall back silently.
- **The first frame is the poster**: slide 0 must be complete at `t = 0`, and the last transition must end before the loop.
- **Copy, logos, translations**: take them from the owner's site or files. Mark own translations of quotes as drafts until confirmed.
- Fetch public pages slowly, one file at a time: small sites answer bursts with 503.
- Embed images used by WebGL as data URIs: textures from `file://` are blocked.
