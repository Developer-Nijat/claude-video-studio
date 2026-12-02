---
name: motion-graphics
description: Create animated titles, intros, outros, kinetic typography, lower thirds, logo animations, feature lists, animated bar/line charts, image slideshows with Ken Burns, and product/app promo sequences with Remotion in the Video Studio, and combine them with real footage (as segments or transparent overlays). Use for "intro", "outro", "title card", "lower third", "animate my logo", "slideshow", "animated chart", "promo video", "motion graphics", "end screen".
argument-hint: "<project> <what to create>"
---

# Motion graphics (Remotion)

Write a spec JSON in `projects/<p>/compositions/<name>.json`, review stills, preview, then render final after approval.

## Spec
```json
{
  "name": "intro", "format": "9:16", "fps": 30, "transparent": false,
  "theme": {"background": "#0B2623", "background2": "#14453F", "accent": "#E8B53A", "text": "#FFFFFF",
            "muted": "#B9CBC7", "font": "Segoe UI", "headingFont": "Segoe UI Semibold"},
  "music": {"file": "assets/music.mp3", "volume": 0.5, "fadeIn": 0.5, "fadeOut": 1.5},
  "scenes": [
    {"type": "title", "title": "Azərbaycan Bələdçisi", "subtitle": "...", "style": "fade-up", "duration": 2.6},
    {"type": "kinetic", "text": "Sentence one. Sentence two.", "emphasis": ["two."], "duration": 2.8,
     "transition": {"type": "fade", "duration": 0.4}}
  ]
}
```
Formats: `16:9` (1920x1080), `9:16` (1080x1920), `1:1`, `4:5`, `4k`, or explicit `width`/`height`. Sizes scale with the frame (vertical gets 25% larger text for phones).
Transitions into a scene: `fade`, `slide` (`direction`: from-left/right/top/bottom), `wipe`, `bubble` (`x`, `y` 0..1: the next scene grows out of a circle), `none`; must be shorter than both neighbouring scenes.

| Scene type | Fields |
|---|---|
| title | `title`, `subtitle`, `style` fade-up / scale / typewriter, `align` center / left |
| kinetic | `text` (one row per sentence; `\n` forces a row), `emphasis` words (accent colour, larger) |
| text | `text` (`\n` allowed), `size` |
| bullets | `title`, `items[]` (feature lists, agendas, software demo steps) |
| lowerThird | `name`, `role`, `position` left / right (use with `transparent: true`) |
| logo | `file`, `tagline`, `style` scale / reveal |
| slideshow | `images[]`, `captions[]`, `kenBurns` (default true), `fit` cover / contain |
| image | `file`, `caption`, `kenBurns`, `fit` |
| chart | `kind` bar / line, `title`, `unit`, `data` [{label, value}] |
| outro | `title`, `cta`, `logo`, `handles[]` |
| video | `file` (inside the project), `start`, `muted`, `volume`, `fit`, `caption` |
| snow | `count` (150), `size`, `speed`, `opacity`: seamless falling-snow loop; render with `transparent: true`, 6 s, and use as a looping `video` overlay |
| device | `file` (screen recording), `start`, `rate`, or `parts` [{start, duration, rate}] spliced back to back; `cam` [{t, zoom, x, y}] keyframes (x/y = focus on the screen 0..1); `caption`, `emphasis`, `eyebrow`, `note`, `side` left/right (16:9), `enter`, `aspect` (screen w/h), `frame` phone / browser, `url` (browser address bar): app promos with the footage in a phone frame, or (`frame: "browser"`) web apps in a desktop window with the caption above and the camera zooming inside the window |
| statement | `title`, `subtitle`, `emphasis` (brand gradient words), `chips[]`, `icon` lock |
| endcard | `name`, `icon` (file), `tagline`, `cta` |
| pgHook | `bubbles` [{text, side in/out, at}] (mini chat with typing dots), `title`, `titleAt`, `emphasis`, `eyebrow`, `subtitle` |
| pgClip | `file`, `start`/`rate`/`parts`, `cropTop` (0.045 hides the status bar), `aspect`, `label` (sticker), `title`, `subtitle` (16:9), `index` badge, `emoji`, `side`: one feature on a tilted floating screen without a phone bezel |
| pgWall | `items` [{file, start, rate, label}] (2-4 screens playing at once; 3 in portrait fan out like cards), `title`, `eyebrow` |
| pgScore | `score`, `max`, `title`, `eyebrow`, `verdict` sticker, `bars` [{label, value 0..100}], `chipsTitle`, `chips[]`: animated counter ring |
| pgEnd | `name`, `icon`, `tagline`, `cta` (store pill), `note` (`
` allowed) |
The `pg*` (playground) scenes draw their own warm backdrop with floating chat bubbles; `seed` varies it per scene. Theme `accent2` sets the second gradient colour (accent -> accent2). Android `screenrecord` clips are VFR (frames only on change): Remotion may show the frame BEFORE the one `studio frames` shows at a time, so start a `parts` splice where frames are dense, never right after a loading screen, and check splices with `--still`.
Any scene may set `background` (CSS colour/gradient). All files must be inside the project folder (use `assets/`).

Web apps: record scripted sessions with `tools/web-recorder` (README there: probe, scenes file, run), import the clips, then use `device` scenes with `"frame": "browser", "aspect": 2160/1216` (mobile clips: phone frame, `aspect` 1170/2532).

## Commands
1. `uv run studio compose <p> <name> --plan-only` (validate, timeline).
2. `uv run studio compose <p> <name> --still 1.2,4,7.5` and READ the PNGs (cheap visual review; check text fits, spelling, Azerbaijani letters, contrast). Fix and repeat.
3. `uv run studio compose <p> <name> --preview` (half size, `renders/compositions/`).
4. After approval: `uv run studio compose <p> <name> --yes [--import --id intro]` -> `output/compositions/<name>.mp4` (or `.mov` ProRes 4444 with alpha when `transparent`). `--import` registers it as media for edit plans.

## Combining with footage (edit plans)
- As a segment (intro/outro): import with `--import --id intro`, then `{"media": "intro"}` as a plan segment, `transition` fade into the footage.
- As an overlay (lower third, sting, animated logo): render with `"transparent": true` at the OUTPUT size, then in the plan: `"overlays": [{"type": "video", "file": "output/compositions/label.mov", "start": 18.6}]` (output timeline). Optional `width` + `position` to place a smaller graphic.
- Timeline math: a segment's timeline start = sum of previous output durations minus transition overlaps; check with `uv run studio plan`.

## Content rules
Use only facts the user gave or that are visible in their footage (app UI text, names). Never invent claims, prices, statistics or download links; ask. Write Azerbaijani copy carefully (ə, ğ, ı, ö, ş, ç, ü) and show it to the user for approval before final renders.
