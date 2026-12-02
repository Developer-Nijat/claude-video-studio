# Contributing

Thanks for helping improve Claude Video Studio.

## Setup

Follow [`docs/INSTALLATION.md`](docs/INSTALLATION.md), then run the tests:

```bash
uv run python -m unittest discover -s tests
cd remotion && npx tsc --noEmit    # after changing Remotion components
```

## Ground rules

- The engine must never modify, move or delete anything in `input/` or `projects/*/source/`, and never overwrite outputs (auto-versioning `_v2`, `_v3`). Keep `tests/test_hook.py` passing.
- New editing features go through the JSON plan (`tools/studio/plan.py`) so they stay reviewable, and get a test that measures the rendered output, not just that FFmpeg exited 0.
- Keep it cross-platform: no hard-coded drive letters or OS-specific paths.
- Use the plain hyphen "-" in code, docs and UI text (no en/em dashes).
- Never commit media, projects, credentials or `.claude/settings.local.json`.

## Pull requests

One topic per PR, describe what you changed and how you verified it (test names, a preview render, frames you checked).
