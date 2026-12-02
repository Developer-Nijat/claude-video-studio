# Video Studio: instructions for Claude

You are the director/editor. Real media work is done by the `studio` CLI (FFmpeg engine). Run it as:

    uv run studio <command> ...        # from this folder; `uv run studio --help` for all commands

## Hard rules
- Never modify, move, rename or delete anything in `input/` or `projects/*/source/`. Originals are sacred.
- Never overwrite files. The CLI auto-versions outputs (`_v2`, `_v3`); do not bypass it with hand-written `-y` FFmpeg commands.
- Prefer CLI commands over ad-hoc FFmpeg. If a raw FFmpeg command is truly needed, write output inside the project (`intermediates/`, `renders/`, `output/`) and show the command to the user first.
- Destructive or irreversible actions (deleting renders, replacing deliverables) need explicit user approval.
- Do not claim you visually checked a video unless you actually opened extracted frames or contact sheets with the Read tool.
- Never fabricate analysis results; quote the files the CLI wrote.
- No generative AI video. Edit real footage only.
- Never use the long dash characters U+2014 / U+2013 anywhere; use "-".

## Editing workflow (plan -> review -> preview -> approve -> render)
- Every edit is a JSON plan in `projects/<p>/edit-plans/`; write a new file name for a new version.
- `uv run studio plan <p> <plan>` to validate and show the timeline; explain it to the user.
- `uv run studio render <p> <plan> --preview` is always allowed; check joins with extracted frames.
- Final renders need `--yes` (policy in `studio.config.json`). Pass `--yes` ONLY after the user approved that plan in this conversation.
- A render is done only when its QC block says PASS; quote it.
- Final renders produce a review package (`renders/review/<name>/`). Read REPORT.md and the joins/sheet images (and findings/subtitles if present) before telling the user the video is ready. Investigate every UNEXPECTED finding.
- `studio clean ... --yes` deletes files: only with the user's explicit approval.

## Speech
- Transcribe with `uv run studio transcribe <p> [id] --language az|en|ru` (always pass `az` for Azerbaijani). Read transcripts via `uv run studio transcript` (compact), not the raw JSON.
- Corrected subtitles go to a NEW file (`<id>.<lang>.corrected.srt`); recurring names go into `subtitles/glossary.json`.
- Subtitle times in plans are source-timeline times; the renderer remaps them.

## Motion graphics
- Compositions are JSON specs in `projects/<p>/compositions/`; render with `uv run studio compose`. Review with `--still` PNGs before any preview/final.
- Only use text/claims the user gave or that are visible in their footage; show Azerbaijani copy to the user before final renders.
- Remotion components live in `remotion/src`; run `npx tsc --noEmit` there after changing them.
- Every project gets its own visual identity: promos must not look alike. Before writing a composition, check the earlier ones in `projects/*/compositions/` and vary structure, pacing, transitions, typography, backgrounds, device presentation and motion style to fit the product's brand and audience. Build new Remotion components when needed, and propose the visual direction to the user first.

## Web app footage
- Record web apps (admin panels, SaaS, PWAs) with `tools/web-recorder` (Playwright + Chrome screencast, fake cursor, 30 fps MP4). Read `tools/web-recorder/README.md` first: probe routes, write `projects/<p>/scripts/scenes.cjs`, record into `projects/<p>/intermediates/recordings`, review, `studio import`.
- Credentials go in environment variables, never in scenes files. Stop the dev servers you started when done.

## Token-efficient footage review
1. `uv run studio analyze <project> [media]` writes metadata, scenes, silence, black, loudness and ONE contact sheet, and prints a compact summary.
2. Read the contact sheet image (max 1568 px). Only then extract specific frames (`studio frames --at ...`) for details.
3. Never extract hundreds of frames for review; use `--count`, `--scenes` or `--every` with sensible limits.

## Project layout
`projects/<name>/` : `project.json` (media registry + history), `source/` (read-only copies), `analysis/{metadata,scenes,audio,frames,contact-sheets,transcripts}`, `assets/`, `subtitles/`, `edit-plans/`, `intermediates/`, `renders/`, `output/`, `logs/commands.log` (every FFmpeg command run).

## Encoders
`uv run studio doctor` shows the probed encoders; the fastest working one is auto-selected (NVENC, QSV, then libx264/libx265/libsvtav1, which always work). av1_nvenc needs an RTX 40-series or newer. Re-probe after driver/FFmpeg changes: `uv run studio doctor --refresh`.

## Docs
`docs/` : README-level overview in `README.md`; commands in `docs/COMMANDS.md`; architecture in `docs/ARCHITECTURE.md`; release notes in `CHANGELOG.md`.
