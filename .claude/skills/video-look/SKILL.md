---
name: video-look
description: Color correction, grading and image cleanup in the Video Studio - brightness, contrast, saturation, gamma, white balance (color temperature), 3D LUTs (.cube) with strength, denoise, sharpen, and video stabilization of shaky handheld footage (vid.stab two-pass). Use for "too dark", "washed out", "make it warmer/cooler", "apply this LUT", "cinematic look", "grainy/noisy", "shaky", "stabilize".
argument-hint: "<project> [media] <look or fix>"
---

# Color, look and stabilization

## Color block
Plan-level `"color"` applies to every segment; segment-level `"color"` adds/overrides for that clip (use it to match clips shot under different light).

```json
"color": {"brightness": 0.04, "contrast": 1.08, "saturation": 1.15, "gamma": 1.0,
          "temperature": 5600, "lut": "assets/teal-orange.cube", "lut_strength": 0.6,
          "denoise": 0.4, "sharpen": 0.3}
```
| Key | Range | Notes |
|---|---|---|
| brightness | -1..1 | small steps: 0.02-0.08 |
| contrast, saturation | 0..3 | 1 = unchanged; saturation 0 = black and white |
| gamma | 0.1..5 | >1 lifts shadows/mids |
| temperature | 1000..40000 K | ~6500 neutral; lower = warmer (orange), higher = cooler (blue) |
| lut | .cube/.3dl | file in `assets/` or `input/`; `lut_strength` 0..1 blends it |
| denoise | 0..1 | hqdn3d; 0.3-0.5 for phone footage in low light |
| sharpen | 0..1 | unsharp; 0.2-0.4 typical, after denoise |

Order applied: denoise -> exposure/contrast/saturation/gamma -> temperature -> LUT -> sharpen, before reframing (bars/blur background are not affected).

## Stabilization
Per segment: `"stabilize": true` or `{"shakiness": 5, "smoothing": 15, "zoom": "auto"}`.
- First render runs an analysis pass (cached in `analysis/stabilize/`), then transforms with adaptive zoom that hides black borders. `smoothing` = frames of camera-path smoothing (higher = steadier but floatier); fixed `zoom` (percent) instead of `"auto"` for a constant crop.
- Verified: removes ~94% of hand-shake jitter on textured footage. Works poorly on featureless or repetitive images (sky, walls, test patterns) and cannot fix motion blur.

## Workflow
1. Look first: `uv run studio sheet <p> [id] --count 9` and read it; describe the problem (underexposed, blue cast...).
2. Try the correction on a short range with `--preview`; extract the same timestamp from source and preview (`studio frames`, then for the preview import it with `--reference`) and compare side by side.
3. Apply to the full plan; final with `--yes` after approval.
