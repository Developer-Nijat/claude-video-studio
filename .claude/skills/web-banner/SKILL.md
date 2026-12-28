---
name: web-banner
description: Build or rebuild looping video banners for websites (wide strips, hero strips, any size) from an HTML page - sharp text at 2x, several languages, seamless loop, poster image, and a before / after sheet for the client. Use for "banner video", "website banner", "the banner is unreadable / low quality, redo it", "make the banner in en and ru", "before and after comparison".
argument-hint: "<project> <banner file or request>"
---

# Web banners

Read `tools/web-banner/README.md` first (page contract, options, lessons).

## Steps
1. Existing banner: `uv run studio new <p>`, `studio import`, then extract full-size frames stacked vertically (contact-sheet tiles are too small for strips) and Read them. List what is wrong: contrast, letter height, crowding, wipes with overlapping text, loop jump.
2. Check the slot: size, page background, other banners on the page, language versions. Keep a set of banners on one page consistent (same height, type, text axis).
3. Collect clean sources: logos, photos and copy from the owner's files or public site. Ask for original vector files. Never invent copy; mark your own translations as drafts.
4. If the current design was approved by the client, keep its elements, texts and colour style. Say plainly what you changed.
5. Copy `tools/web-banner/example.html` to `projects/<p>/scripts/banner.html`, build it, render `--still` frames and Read them. Fix, repeat.
6. Render the video, Read transition frames, check the loop seam line, run `studio qc`. Show the user a before / after image.
7. After approval put the files in `output/`, one MP4 + JPG per language. `compare.cjs` makes the client sheet; keep its wording neutral.
