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
Transitions into a scene: `fade`, `slide` (`direction`: from-left/right/top/bottom), `wipe`, `sweep` (slanted edge with an accent line), `bubble` (`x`, `y` 0..1: the next scene grows out of a circle), `none`; must be shorter than both neighbouring scenes.

**Cinematic, story, data, code and footage scenes** (3D devices and layers, motion blur, living backdrops, characters, Excel data films, maps, code, photos with depth, text behind people, film music): see [cinematic.md](cinematic.md) in this folder.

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
| spOpen | `lines`, `linesPortrait`, `circle` (phrase the thread loops around), `italic`, `eyebrow`, `subtitle`, `index`, `tone` ink/paper |
| spTimeline | `title`, `items` [{year, text}], `eyebrow`: the thread draws through the years |
| spStats | `items` [{value, prefix, suffix, decimals} or {text}, label], `title`, `eyebrow`, `note`: serif counters underlined by the thread |
| spSite | `file`, `start`/`rate`/`parts`, `cam`, `url`, `title`, `body`, `chips`, `side`, `size`, `portraitAspect`: website recording in a quiet browser window |
| spVoice | `title`, `body`, `dialog` [{who, text, at, side user/ai}], `note`: voice waveform with a typed dialogue |
| spEvent | `name`, `badge`, `eyebrow`, `kicker`, `numeral` (outlined, draws itself), `facts` [{label, value}], `theme` |
| spTalk | `time` (circled), `stage`, `kicker`, `title`, `speaker`, `role` |
| spEnd | `logo`, `tagline`, `cta`, `url`, `seal` (text around a turning ring) |
| ocHook | `title`, `emphasis`, `eyebrow`, `channels[]` (phone, whatsapp, instagram, facebook, telegram, tiktok, email): channel icons converge into one inbox window, the headline rises below |
| ocScreen | `file`, `start`/`rate`/`parts`, `cam` or `autoCam`, `aspect`, `title`, `emphasis`, `eyebrow`, `channel` (icon in the pill), `side`, `tone` light/dark, `pulse` [{t, x, y}] (ringing rings on the recording), `note`: web app recording in a tilted window beside a bold headline |
| ocWord | `text`, `emphasis`: one short line, full frame, a beat between screens |
| ocEnd | `logo`, `name`, `emphasis` (words of the name in the gradient), `tagline`, `partnerLogo`, `event`, `facts` [{label, value}], `note`: the last 0.7 s fade to the bare backdrop so a looping video has no seam (give the first scene the same `tone`) |
| ocFlow | `title`, `emphasis`, `eyebrow`, `channels[]` (+ `web`), `logo` (hub icon), `hubLabel`, `ai` {label, sub}, `operator` {label, sub}, `operatorEvery`: messages flow from the channel icons into a hub, then on to the AI or the operator card |
| oc360 | `title`, `name`, `sub`, `nodes` [{label, icon, value}]: a customer card in the centre, data sources on a ring feed it and fill its ring |
| ocLifecycle | `title`, `steps[]`, `ticket`, `sla` {label, done}, `rating`: a ticket chip rides the status steps while an SLA ring closes, stars at the last step |
| ocHandoff | `title`, `message`, `customer`, `aiLabel`, `rules` [{label, detail, icon, hit}], `operator` {label, sub, status}: a message reaches the AI, the `hit` rule fires, the chat moves to the operator |
| emOpen | `lines[]` (last line in the accent colour), `subtitle`, `brand`, `brandSub`: headline rises while the route draws itself |
| emScreen | `file`, `start`/`rate`/`parts`, `aspect`, `title`, `index` (mono line above the title), `side` left/right, `notes[]` (ledger lines ticked one by one), `note`: web app recording shown flat and whole, no tilt and no zoom |
| emSplit | `title`, `index`, `from`, `parts[]`, `tray`, `to`, `note`: the `from` block gives up its parts into the tray, `to` remains (gross -> deductions -> net) |
| emSteps | `title`, `index`, `source`, `items[]`, `steps[]` (2+), `token`, `resultsTitle`, `results[]`: a token rides the status steps, results get ticked |
| emWord | `words[]`: a short list set as numbered ledger lines |
| emEnd | `name`, `tagline`, `logo` (maker logo), `url`: the last 0.7 s fade to bare paper (loop seam) |
| crHook | `title`, `emphasis`, `eyebrow` (call pill), `subtitle`, `brand`: a voice waveform starts under a call timer, the headline rises below |
| crScreen | `file`, `start`/`rate`/`parts`, `aspect`, `title`, `emphasis`, `eyebrow`, `points[]` (ticked lines), `label` (monitor bar), `side` left/right (screen side, default right), `note`: recording flat and whole in a monitor frame, slow 1.0 -> 1.03 push |
| crAiCall | `title`, `customer`, `sub`, `seconds` (timer), `facts` [{label, value, tone}] (1-6), `summary` (typed), `stage` (chip at the end): AI call card talks, then the result card fills |
| crOutcomes | `title`, `source`, `sourceSub`, `items` [{label, sub, value, tone}] (2-6): curved branches from one AI node to the result stages, dots travel along |
| crFlow | `title`, `stages` [{label, sub, value, ai}] (2-4), `links` [{label, sub}] (one per arrow), `token` (chip travelling along): pipelines with rule labels |
| crStats | `title`, `items` [{value, decimals, prefix, suffix, label, accent}] (1-6), `note`: counters on cards (Azerbaijani grouping and decimal comma) |
| crTypes | `title`, `items` [{label, sub, icon}] (icons: ai, phone, progressive, auto, sms, users, upload, chart, route, check, clock, mic) |
| crFunnel | `title`, `items` [{label, value, display, tone}] (2-5, widest first), `aside` {value, label}, `note` |
| crEnd | `logo` (light logo for the dark backdrop), `name`, `tagline`, `partnerLogo` (on a small white plate), `note`: last 0.7 s fade to the bare backdrop |
| ctHook | `lines` [2], `emphasis`, `switchAt`, `file`/`start`/`parts` (optional recording): a voice waveform opens into an app window that stays blurred until the last second; line 1 is readable from frame 0 |
| ctName | `name`, `tagline`, `strip` |
| ctScreen | `file`, `start`/`rate`/`parts`, `aspect` (0.5-2.4), `title`, `emphasis`, `points[]`, `layout` side/wide, `side`, `label` (window bar), `badge` [{at, text, hold}] (on-screen status badge by scene second), `note`, `strip` |
| ctSources | `title`, `sources` [{label, kind screen/mic/system}] (2-5), `result` {label, sub}, `note`, `strip`: inputs flow into one recording card |
| ctHold | `title`, `tracks`, `switches` [screen, audio labels], `holdLabel`, `modes` [{label, keep all/screen/audio/none, badge, sub}] (1-4): the same held call replayed per setting; needs ~3.5 s a mode (2.5 s in 9:16) |
| ctBadge | `file`, `title`, `left`, `right` (captions), `badge`, `strip`: operator's screen with the badge next to the recording without it |
| ctOutage | `title`, `title2` (after the return), `pc`, `server`, `labels` {online, offline, recording, queue, sent}, `offAt`, `backAt`, `strip` |
| ctWords | `items[]` (1-5), `title`, `strip`: phrases as clips on tracks |
| ctEnd | `logo` (light), `name`, `tagline`, `partnerLogo` (on a white plate), `note` |
| ryClip | `file`, `start`, `rate`, `volume`, `caption` {title, sub, icon, tone blue/red, size}, or `logo` + `logoAt` + `tagline`: full-frame game footage with a slapped-on sticker |
| ryDesk | `file` (screen), `note`, `more`, `noteAt`, `moreAt`, `keyAt`, `pressAt`: sticky note and an Esc key cap that is pressed |
| ryCard | `file`, `aspect`, `caption`: framed clip on the toy-box backdrop |
| ryTables | `title`, `items` [{file, label, start}]: hard cuts at equal lengths |
| ryTv | `file`, `phones[]`, `caption`: television with phone controllers |
| ryEnd | `name`, `spin` (folder of 72 PNGs 00-71), `backdrop`, `chips` (3), `cta`, `url` (large, above the cta), `note`: blister pack with a turning toy |
The `ct*` (call track) scenes give colours a meaning: `accent` = recording, `accent2` = on hold, a fixed teal = on the server; `background` / `background2` dark, `text` light. They work in 16:9 and 9:16. `strip`: `{"tracks": [...], "from": 0, "to": 10, "hold": {"from", "to", "keep"}, "offline": {"from", "to"}, "end", "span"}` in call-clock seconds; chain the scenes with next `from` = previous `to` - fade duration (use `fade` transitions) and give every scene the same `hold`.
The `ry*` (Rally) scenes take `stripes: true` for a red / yellow / blue swipe at the start and are cut hard on the beat. The `cr*` (control room: call-centre and operations promos) scenes draw a dark backdrop from `background` / `background2` (keep both dark), `text` light, `accent` for emphasis, waveforms and lit borders; labels are monospace ('JetBrains Mono' when loaded via `fontFiles`). Keep label copy in its own case: monospace fonts may draw a capital Ə like a small ə. The `em*` (route) scenes draw ruled paper from `background`, ink from `text`, `accent` for the marker and ticks, `accent2` for the margin line; labels are monospace (Cascadia Mono). Each may carry `rail`: `{"stops": [...], "at": 2, "from": 1}` (`at` -1 = no marker yet); give every scene the same stops and use `fade` transitions so only the content and the marker move. The `pg*` (playground) scenes draw their own warm backdrop with floating chat bubbles; `seed` varies it per scene. Theme `accent2` sets the second gradient colour (accent -> accent2). The `oc*` (omnichannel contact centre) scenes draw their own static backdrop (`tone` light uses `background`, dark is fixed), headlines in `headingFont` with `emphasis` words in the accent -> accent2 gradient; labels keep the copy's own case (no CSS uppercase: it breaks Ə and İ in some fonts). The `sp*` (Sprint Pulse) scenes use `background` as ink, `text` as paper, `muted` / `background2` as muted text on ink / paper, `accent` / `accent2` as the thread on ink / paper, `headingFont` serif + `font` sans; `theme.fontFiles` [{family, file, weight, style}] loads web fonts from the project. Soft music without licences: `uv run python tools/music/ambient.py calm|glass|drift out.wav --duration 47 --hit 42.5`. Android `screenrecord` clips are VFR (frames only on change): Remotion may show the frame BEFORE the one `studio frames` shows at a time, so start a `parts` splice where frames are dense, never right after a loading screen, and check splices with `--still`.
Any scene may set `background` (CSS colour/gradient). All files must be inside the project folder (use `assets/`).

Web apps: record scripted sessions with `tools/web-recorder` (README there: probe, scenes file, run), import the clips, then use `device` scenes with `"frame": "browser", "aspect": 2160/1216` (mobile clips: phone frame, `aspect` 1170/2532).

## Commands
1. `uv run studio compose <p> <name> --plan-only` (validate, timeline).
2. `uv run studio compose <p> <name> --still 1.2,4,7.5` and READ the PNGs (cheap visual review; check text fits, spelling, Azerbaijani letters, contrast). Fix and repeat.
3. `uv run studio compose <p> <name> --preview` (half size, `renders/compositions/`); `--hq` for a full-quality check render there (needed to judge motion blur and 3D).
4. After approval: `uv run studio compose <p> <name> --yes [--import --id intro]` -> `output/compositions/<name>.mp4` (or `.mov` ProRes 4444 with alpha when `transparent`). `--import` registers it as media for edit plans.

Before step 2, `uv run studio lint <p> <name>` (reading speed, contrast). For vertical promos run `uv run studio safezone <p> <render>` and READ the sheet.

Low on memory: `STUDIO_RENDER_CONCURRENCY=4 uv run studio compose ...` (fewer browser tabs, slower).

### Extras
- Brand: `uv run studio brand <p> --init` writes `brand.json`; its colours / fonts become the default theme. `studio brand <p> --compare` warns when the look is close to another project (every project needs its own identity).
- Music sync: `"beatSync": {"grid": "downbeat", "maxShift": 0.25, "pulse": 0.4}` snaps scene changes to the music (`studio beats <p> assets/x.mp3` first).
- Narration: `uv run studio voiceover <p> <vo-media> --script vo.txt --language az --fit <name>` writes `<name>_vo.json` with scene durations following the voice.
- Sound effects: `"sfx": {"transitions": "whoosh", "cuts": "tick", "volume": 0.4}` (listen to them: they are synthesized).
- App footage: device / pane scenes take `"autoCam": true` to zoom onto the clicks in the recording's `events.json`.
- Languages: `uv run studio i18n <p> <name> --extract az`, add other languages to the strings file, `studio compose <p> <name> --lang all`.
- Cover: `uv run studio thumbnail <p> <media> --title "..." --format 9:16` (candidates first without `--title`).

## Combining with footage (edit plans)
- As a segment (intro/outro): import with `--import --id intro`, then `{"media": "intro"}` as a plan segment, `transition` fade into the footage.
- As an overlay (lower third, sting, animated logo): render with `"transparent": true` at the OUTPUT size, then in the plan: `"overlays": [{"type": "video", "file": "output/compositions/label.mov", "start": 18.6}]` (output timeline). Optional `width` + `position` to place a smaller graphic.
- Timeline math: a segment's timeline start = sum of previous output durations minus transition overlaps; check with `uv run studio plan`.

## Content rules
Use only facts the user gave or that are visible in their footage (app UI text, names). Never invent claims, prices, statistics or download links; ask. Write Azerbaijani copy carefully (ə, ğ, ı, ö, ş, ç, ü) and show it to the user for approval before final renders.
