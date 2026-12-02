---
name: studio-project
description: Manage Video Studio projects and environment - create projects, import media safely (read-only copy or reference), list projects, show project info/history, and check tools and GPU encoders. Use for "new project", "add this video", "what projects do I have", "is my GPU working", or setup questions.
argument-hint: "new <name> | import <project> <files> | list | info <project> | doctor"
---

# Projects and environment

| Task | Command |
|---|---|
| Create project | `uv run studio new <name> -d "description"` |
| Import (copy, read-only) | `uv run studio import <project> "<file>" ["<file2>" ...]` |
| Import without copying | `uv run studio import <project> "<file>" --reference` |
| Custom media id | `uv run studio import <project> "<file>" --id intro-take2` |
| List projects | `uv run studio list` |
| Project details + history | `uv run studio info <project>` |
| Metadata only | `uv run studio probe <project> [id] [--json]` |
| Tools + encoder probe | `uv run studio doctor` (`--refresh` after driver/FFmpeg changes) |
| Download + import from a URL | `uv run studio fetch <project> "<url>" [--id x] [--max-height 1080] [--audio-only]` (only content the user has rights to; tell them if unsure) |
| Overview of everything | `uv run studio status [project]` (outputs with QC/review verdicts, unrendered plans, disk use) |

Notes
- Names: letters, digits, `.`, `_`, `-`. Media ids are slugs of file names.
- Footage dropped by the user in `input/videos`, `input/audio`, `input/images` can be imported from there. Never modify `input/`.
- Every FFmpeg command run for a project is logged in `projects/<p>/logs/commands.log`; actions are recorded in `project.json` history.
- Copy mode makes the project portable; reference mode saves disk for huge files but breaks if the original moves.
