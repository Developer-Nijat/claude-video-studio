# Claude Code skills

Project-level skills live in `.claude/skills/<name>/SKILL.md`. Each is auto-selected by Claude from its description and can be invoked directly as a slash command.

| Skill | Slash command | Use for |
|---|---|---|
| video-analyze | `/video-analyze <file or project>` | First look at footage: import, analyze, review contact sheet, summarize editing opportunities |
| video-frames | `/video-frames <project> ...` | Stills, thumbnails candidates, contact sheets by timestamp / interval / scene |
| studio-project | `/studio-project ...` | Create/list/inspect projects, import media, encoder/tool check |
| video-edit | `/video-edit <project> <request>` | Trim, cut, keep, merge with transitions, speed, fades via plan -> review -> preview -> approve -> render |
| video-export | `/video-export <project> <target>` | Profiles, reframing (fit/crop/blur), conversion, compression, QC |
| video-audio | `/video-audio <project> <task>` | Extract, normalize, replace, mix music, mute, fades |
| video-subtitles | `/video-subtitles <project> [media] [lang]` | Whisper transcription (az/en/ru...), correction workflow, glossary, styling, burn-in, soft tracks |
| silence-cut | `/silence-cut <project> [media]` | Pause removal by audio level or by speech, subtitles kept in sync |
| video-select | `/video-select <project> <goal>` | AI-assisted selection: highlights, Shorts from long videos, story edits from transcript + scenes + frames |
| video-overlay | `/video-overlay <project> <what>` | Logos, watermarks, on-screen text, blur/pixelate regions; text behind people and tracked labels via `matte` / `track` |
| video-look | `/video-look <project> [media] <look>` | Color correction, LUTs, denoise, sharpen, stabilization |
| video-batch | `/video-batch <project> <template>` | Reusable templates, batch apply, bulk import |
| motion-graphics | `/motion-graphics <project> <what>` | Remotion titles, kinetic text, lower thirds, logo animations, bullets, charts, slideshows, outros, 3D devices, explainers with characters, data films from Excel, code and photo films; combined with footage as segments or alpha overlays |
| web-banner | `/web-banner <project> <banner>` | Looping website banners from HTML, language versions, before / after sheets |
| video-qc | `/video-qc <project> <file>` | Technical QC, content scans with classified findings, review packages, recovery, cleanup |


`video-audio` also covers music ducking and sound effects.

All skills share the rules in `CLAUDE.md` (no writes to sources, no overwrites, no unverified visual claims).
