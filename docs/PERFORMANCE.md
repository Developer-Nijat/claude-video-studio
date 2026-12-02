# Performance

Measured on the reference machine (Windows 11, i7-12700H, RTX 3060 Laptop 6 GB, 16 GB RAM). Synthetic test media unless noted.

## Rendering
| Job | Result |
|---|---|
| 150 hard cuts from one 6 min 1080p source (silence cut, 5 min output) | 62 s, 0.57 GB RAM peak, 8998 frames constant 30 fps, QC PASS |
| Same job before Phase 7 (one decoder per cut) | 90 s, **10.1 GB RAM** peak |
| 4K HEVC 20 s -> 1080p YouTube (studio `convert`, end to end incl. QC) | 5.7 s |
| 4K HEVC -> 1080p filter+encode, CPU vs NVDEC decoding | 4.2 s vs 2.7 s (-36 %) |
| 4K HEVC -> 4K, CPU vs NVDEC decoding | 14.1 s vs 14.0 s (no gain: not decode-bound) |
| wa-shorts: 54 s 1080x1920 Shorts from a 576x1296 phone clip (NVENC) | 12.7 s final, 5.8 s preview |
| Remotion 7.9 s 1080x1920 intro | 10 s; transparent 3.5 s ProRes 4444 lower third: 8 s |
| libx264 medium vs h264_nvenc p6, 1080p | CPU ~140 fps; NVENC several times faster, CPU gives smaller files at equal quality |

Design choices that follow from these numbers:
- Runs of >= 4 hard cuts from the same source use one decoder (`select` on frame-grid ranges + `asplit/atrim` audio).
- NVDEC is used only for sources >= 1440p high (`HW_DECODE_MIN_HEIGHT`), with automatic CPU-decode fallback.
- NVENC is the default encoder (auto-detected); `--encoder cpu` for maximum compression efficiency.

## Analysis and transcription
| Job | Result |
|---|---|
| `studio analyze` 6 min 1080p (metadata, scenes, black, silence, loudness, contact sheet) | 16.6 s |
| Transcription, large-v3-turbo float16, 156 s speech, sequential | 8.5-10 s (15-18x realtime), all 190 words |
| Same, batched (`--batched`) on a clean WAV | 1.6 s decode (~99x), all 190 words |
| Same, batched on the same speech after AAC encoding | dropped 40 % of words -> coverage guard (52 % < 85 %) re-ran sequentially, all 190 words |
| 13 s Azerbaijani song (music + vocals) | 3.3 s; language detected az p=1.00; lyrics uncertain (mean word p ~0.7) |

Conclusion: sequential decoding stays the default (reliable); `--batched` is a verified speed-up for long, clean recordings.

## Correctness measured alongside speed
- A/V sync through 40 off-grid cuts (flash + beep fixture): 0 frames offset, < 3 % frame mismatch (edges), both render paths. Before Phase 7 the picture was up to 1 frame early at every cut.
- Loudness on peaky audio: -14.1 / -14.2 LUFS for a -14 target with true peak <= -1.9 dBTP.
