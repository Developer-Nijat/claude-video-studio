# Workflows (recipes)

Each recipe works by asking Claude in plain language inside this folder (the skill in brackets is picked automatically), or by running the commands yourself. Final renders always wait for your approval.

## 1. Phone clip -> captioned Shorts/Reels/TikTok
"Make a Short with Azerbaijani captions from input/videos/clip.mp4" (/video-analyze, /video-subtitles, /video-export)
```powershell
uv run studio new trip; uv run studio import trip "input/videos/clip.mp4" --id clip
uv run studio analyze trip                                   # look first
uv run studio transcribe trip clip --language az --max-line 28 --max-chars 56
# Claude reviews/corrects -> subtitles/clip.az.corrected.srt
uv run studio subtitle trip clip --subs subtitles/clip.az.corrected.srt --profile shorts --preview
uv run studio render trip clip_subtitled --yes               # after approval; review package is built
```

## 2. Talking head / tutorial -> tight edit with subtitles
"Remove the pauses and add subtitles" (/silence-cut)
```powershell
uv run studio transcribe proj talk --language az
uv run studio silence-cut proj talk --speech --min 0.45 --pad 0.12 --subs subtitles/talk.az.srt --box --plan-only
uv run studio render proj talk_tight --preview      # check joins, then --yes
```
Hundreds of cuts are fine (single decoder, frame-exact sync).

## 3. App / screen recording -> promo with intro and labels
"Make a promo of my app recording with an intro and a label when the Atlas opens" (/video-select, /motion-graphics, /video-overlay)
1. `uv run studio analyze proj` then `uv run studio detect proj --only scenes --threshold 5` (screen recordings).
2. Claude writes `edit-plans/promo.json` (cut dead screens, speed up typing) and `compositions/intro.json` + a transparent `compositions/label.json`.
3. `uv run studio compose proj intro --still 1,4` -> review copy -> `--yes --import --id intro`; `compose proj label --yes`.
4. Plan: intro segment + footage with `fade`, overlay `{"type": "video", "file": "output/compositions/label.mov", "start": 18.6}`.
5. `uv run studio render proj promo --preview`, then `--yes`; read the review package.

## 4. Same treatment for many clips
"Make Shorts with my logo from all clips" (/video-batch)
```powershell
uv run studio import proj "input/videos/*.mp4"
uv run studio apply proj shorts-branded --all --var logo=assets/logo.png --preview
uv run studio apply proj shorts-branded --all --var logo=assets/logo.png --yes --skip-existing
```

## 5. Fix the look of footage
"It's too dark and shaky" (/video-look): plan `"color": {"brightness": 0.05, "gamma": 1.15, "denoise": 0.3}` and segment `"stabilize": true`, preview, compare frames, final.

## 6. Check / deliver
- `uv run studio status` (all projects, outputs with QC/review verdicts, plans not rendered yet, disk use).
- `uv run studio review proj output/x.mp4` for any file (/video-qc).
- `uv run studio clean proj --all` (dry run) to see what can be freed.
