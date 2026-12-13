# Viko

Viko is a desktop-first video editor built with SvelteKit. Import media from your device, edit on a frame-precise multi-track timeline with keyframes, color grading, chroma key, captions and effects, then export MP4 completely offline. Projects, media and version snapshots are stored locally in IndexedDB — your footage never leaves your machine.

## Features

- **Multi-track timeline:** frame-precise editing, trimming, ripple mode, snapping, groups, markers, in/out points and clipboard operations.
- **Aspect ratio and framing:** project aspect ratios 16:9, 9:16, 4:3, 4:5, 1:1 and a custom ratio, plus per-clip fit/fill, zoom and pan framing. Preview timecode and export use the same frame.
- **Captions and subtitles:** edit cues on a subtitle track, generate cues from a transcript, restyle with presets, import SRT/VTT, export SRT/VTT and burn captions into the video.
- **Speed ramp and keyframes:** constant speed or a speed ramp with points on the clip, plus keyframed position, scale, rotation, opacity, volume and speed.
- **Transitions and effects:** six clip transitions (Cross Dissolve, Wipe, Push, Fade to Black, Dip to White, Zoom Blur) with a 0.2–3 second duration, and a searchable effect/filter library with categories, animated previews and per-effect intensity. Transitions and effects render into the exported file.
- **Color and audio:** color wheels, curves, LUTs, secondary correction, chroma key, per-track EQ/compressor/reverb, auto-ducking and offline audio mixing.
- **Offline export:** WebCodecs MP4 export with a MediaRecorder fallback, one-click output presets, 24/25/30/50/60 fps and 360p to 4K resolutions.

### Export presets

Select a preset from the export quality menu in the top bar. The preset applies the project aspect ratio and the export quality together, and the button shows the preset name and output resolution.

| Preset | Aspect ratio | Resolution |
| --- | --- | --- |
| YouTube 1080p | 16:9 | 1920×1080 |
| YouTube 720p | 16:9 | 1280×720 |
| TikTok / Reels / Shorts | 9:16 | 1080×1920 |
| Instagram Feed 4:5 | 4:5 | 1080×1350 |
| Square 1:1 | 1:1 | 1080×1080 |

The selected preset is saved in the project and restored after a reload.

## Keyboard shortcuts

`Ctrl` means `Cmd` on macOS.

| Action | Shortcut |
| --- | --- |
| New project | Ctrl+N |
| Open project | Ctrl+O |
| Save project | Ctrl+S |
| Save project as | Ctrl+Shift+S |
| Export video | Ctrl+E |
| Undo | Ctrl+Z |
| Redo | Ctrl+Shift+Z or Ctrl+Y |
| Select all clips | Ctrl+A |
| Cut / copy / paste clips | Ctrl+X / Ctrl+C / Ctrl+V |
| Duplicate clips | Ctrl+D |
| Delete clips | Delete |
| Ripple delete clips | Shift+Delete |
| Group / ungroup clips | Ctrl+G / Ctrl+Shift+G |
| Play / pause | Space |
| Step one frame back / forward | Left / Right |
| Nudge one frame / ten frames | Shift+Left / Ctrl+Left |
| Go to timeline start / end | Home / End |
| Set in point / out point | I / O |
| Clear in/out points | Ctrl+Shift+I |
| Split clips at playhead | Ctrl+Shift+B |
| Trim selected clip start / end | Q / W |
| Freeze frame at playhead | F |
| Reverse selected clip | Shift+R |
| Add marker | M |
| Add keyframe | K |
| Insert / overwrite clips at playhead | , / . |
| Selection / razor / hand / text tool | V / B / H / T |
| Slip / rolling / slide tool | Y / N / U |
| Toggle snapping | S |
| Toggle ripple mode | R |
| Toggle sidebar | Ctrl+B |
| Zoom timeline in / out | Ctrl++ / Ctrl+- |
| Fit timeline to screen | Ctrl+0 |
| Command palette | Ctrl+K |
| Keyboard shortcuts | Ctrl+/ |


## Download

```bash
git clone https://github.com/pimatis/viko.git
cd viko
```

## Install

```bash
bun install

# npm install
# pnpm install
# yarn install
```

## Development

```bash
bun run dev        # start the dev server on port 8080
bun run build      # production build
bun run preview    # preview the production build
bun run check      # type-check with svelte-check
bun run lint       # prettier check + eslint
bun run format     # auto-format the codebase
```

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) for setup instructions, code conventions and the pull request process.

## License

Viko is licensed under the [Apache License 2.0](LICENSE).
