# Viko

Viko is a browser video editor built with SvelteKit. It edits multi-track video on a frame-accurate timeline and exports MP4 in the browser, and it keeps projects, media and version snapshots in your own browser.

## What it does not do yet

- No accounts and no cloud. Projects live in one browser only.
- No collaboration and no comments.
- No mobile-first layout. The editor targets a desktop screen.
- No MKV, AVI and other container support unless Chromium can decode the file.
- No AAC audio when the browser has no AAC encoder and you are offline. See the browser note.
- No AI features without a one-time model download.

## Stack

- SvelteKit with TypeScript on Vite.
- ffmpeg.wasm and WebCodecs for decode and encode.
- IndexedDB for projects, media and snapshots.
- A service worker for offline use and install.

## Run

```
bun install
bun run dev        # http://localhost:8080
bun run build
bun run check
bun run check:locales
```

`bun run dev` serves on port 8080. `bun run check` runs the type check and `bun run check:locales` compares the English and Turkish message keys.

## Folder map

```
src/routes/editor     the editor route
src/routes/guide      the user guide page
src/lib/editor        timeline, keymap, state, stickers, text
src/lib/export        the MP4 export, audio mix and AAC step
src/lib/audio         audio engine and mixer
src/lib/grading       colour grading, LUT and chroma key
src/lib/db            IndexedDB project, media and snapshot stores
src/lib/i18n          English and Turkish messages
src/lib/transcription offline transcription models
scripts               check-locales.mjs
```

## Browser note

Export audio needs an AAC encoder. Chromium-based browsers provide one through WebCodecs. When the browser has none, the audio mix goes through the ffmpeg CDN step instead. That step needs the network, so offline it is skipped and the export is video only. The page shows the message "Offline: exporting without audio" when this happens.

## Offline and install

- A service worker precaches the app shell, so the editor opens and edits offline after the first visit.
- Media never goes to a server. Files stay on the device in IndexedDB.
- Chrome, Edge and Firefox on desktop offer Install. On iOS the app shows a hint to use Add to Home Screen.

## Contributing

Read CONTRIBUTING.md. Keep changes small and focused. Run `bun run check`, `bun run build` and `bun run check:locales` before you open a pull request. Add every new UI string to both `src/lib/i18n/en.ts` and `src/lib/i18n/tr.ts`.

## License

Apache-2.0. See LICENSE.
