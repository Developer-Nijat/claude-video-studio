---
name: video-overlay
description: Add logos, watermarks, text/titles/captions-on-screen, and blur or pixelate regions (faces, licence plates, private info, timestamps) to videos in the Video Studio via the edit plan "overlays" block. Use for "add my logo", "watermark", "put text on the video", "title at the start", "hide/blur this", "censor", "pixelate".
argument-hint: "<project> <what to overlay>"
---

# Overlays (plan `overlays` list)

Times (`start`, `end`) are on the OUTPUT timeline (after cuts/speed). Sizes and positions are fractions of the output frame, so the same plan works for 16:9, 9:16 and 1:1.
Positions: `top-left, top, top-right, left, center, right, bottom-left, bottom, bottom-right`.

```json
"overlays": [
  {"type": "image", "file": "assets/logo.png", "position": "top-right", "width": 0.14, "opacity": 0.9,
   "margin": 0.03, "start": 0, "end": null, "fade": 0.4, "optional": false},
  {"type": "text", "text": "Azərbaycan Bələdçisi", "position": "top", "size": 0.05, "bold": true,
   "font": "Segoe UI Semibold", "color": "#FFFFFF", "box": true, "box_color": "#000000", "box_alpha": 0.5,
   "margin": 0.05, "start": 0.5, "end": 4, "fade": 0.3},
  {"type": "blur", "x": 0.62, "y": 0.04, "w": 0.3, "h": 0.12, "mode": "blur", "strength": 20, "start": 3, "end": 9}
]
```

- **Logo / watermark**: PNG with transparency, put it in `projects/<p>/assets/`. Watermark = low opacity (0.3-0.5), corner, small width (0.08-0.12). `optional: true` skips it silently if the file is missing (useful in templates).
- **Text**: rendered by libass (full Unicode: Azerbaijani, Cyrillic). `size` = fraction of frame height (0.04-0.07 titles, 0.035 captions). `\n` in text forces a line break; long lines wrap automatically. Box style for readability over busy footage.
- **Blur / pixelate**: `mode: "pixelate"` for a censoring look; `strength` 10-40. The region is static: for moving subjects, split into several overlays with consecutive time ranges. Find coordinates by extracting a frame of the OUTPUT (preview) and estimating fractions (x, y = top-left corner).
- Order of drawing: image/blur overlays, then subtitles and text, then the global video fades (fades cover overlays too).

## Removing burned-in logos / text (plan `cleanup` list)
```json
"cleanup": [{"media": "clip", "x": 42, "y": 549, "w": 168, "h": 72, "start": 0, "end": 5.1, "soften": 10}]
```
- SOURCE pixels and SOURCE seconds (measure on a full-resolution frame from `studio frames ... --format png`).
- Fills the region from surrounding pixels (`delogo`); `soften` (blur radius) adds a feathered blurred patch slightly larger than the region, hiding fill streaks. Use soften on large or busy regions.
- Keep the region's border INSIDE the real picture (not on black padding or the frame edge), otherwise the fill streaks; crop a few pixels tighter if needed. Verify by zooming into preview frames.
- Removal only hides marks; mention rights/attribution once if the footage is someone else's, then follow the user's decision.

## Animated / looping overlays
`{"type": "video", "file": "output/compositions/snow-loop.mov", "loop": true, "start": 0}`: a transparent composition (ProRes 4444) placed on the output timeline; `loop` repeats a seamless clip (e.g. the Remotion `snow` scene) to the end.

## Final look (plan `look`)
`"look": {"fade": 0.5, "vignette": 0.6, "grain": 0.35}` (each 0..1): lifted blacks, darkened corners, temporal film grain on the finished frame, under subtitles and text. Good for nostalgic / archive edits together with a warm `color` (temperature 5000-5500).

Workflow: add the block to a plan -> `uv run studio plan <p> <plan>` -> `--preview` -> extract a frame where each overlay is visible and READ it to verify placement and legibility -> `--yes` after approval.
