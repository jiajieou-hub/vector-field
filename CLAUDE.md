# CLAUDE.md

Notes for Claude Code sessions in this repository. The owner writes in Chinese; reply in Chinese.

## What this is

**Vector Field Sketchpad / 向量场画板**: an interactive 2D/3D vector-field plotter. The whole app is one self-contained file, `index.html` (~7600 lines: CSS at lines 58–1023, then HTML, then one script from `/*PARSER-START*/` on, wrapped in an IIFE). Live at https://jiajieou-hub.github.io/vector-field/ (GitHub Pages serves the repo root). MIT licensed.

- `README.md` (English) and `README.zh-CN.md` (Chinese): user docs; example links use `#<preset-id>` hashes.
- `docs/screenshots/`, `docs/social-preview.jpg`: README images and the repo's social preview (uploaded by hand in Settings → General).
- `docs/ui-styles.md`: catalogue of every button, toggle, segmented control, slider, input and card, grouped by shared look, with CSS line numbers. A reference list only: when restyling one group, check each listed element; do not merge rules.
- `promo/`: Remotion project for the YouTube promo video (see below).
- `tools/regress/`: pixel regression checks for `index.html` (see below; usage in its README, in Chinese).

## Working rules the owner has set

- **Do not change `index.html` unless explicitly asked.** The UI defaults to English. Code comments in `index.html` and `promo/` are in Chinese; keep new ones in Chinese.
- Push finished work straight to `main` (the owner chose this in December 2026, so they no longer merge PRs): commit on `claude/festive-gauss-75vpm7`, then `git push origin HEAD:main` and push the same commit to `claude/festive-gauss-75vpm7` too, so both point at it. No pull requests unless asked. GitHub Pages goes live about a minute after the push and nobody reviews it first, so run `node tools/regress/check.cjs` before pushing any `index.html` change. If `main` has commits you lack, merge them in (`git pull --no-rebase origin main`); never force-push `main`.
- Screenshots for docs/previews: same-size panels, content centred, whole 3D cube visible, no formula box or |F| legend in shot.
- Prefer shorter, brisker pacing in videos.

## App internals worth knowing

- 3D camera: `cam={yaw,pitch,zoom}`; projection in `setPJ()`/`proj()`. Pitch is unlimited (full tumbling, added in PR #4): left-right drag direction flips when upside down (`yawSign()`), preset-view animation wraps pitch the short way, box lift is `0.2*cos(pitch)`.
- Real full screen uses the Fullscreen API with a fallback class `max` (fill window). In full screen the left drawer `#drL` holds the same Display/Analysis/Demo sections (moved, not copied).
- Green, Gauss and Stokes demos have a play bar: each demo's timeline `tl` runs 0→1 and is advanced in `LV.tick`; `keyT` is the gold mark just before the arrows cancel; rate, loop and hold live in the shared `DPB`. Space plays or pauses these demos. The canvas pause button is gone (`S.paused` stays false; the checks on it are left in place). In the 3D demos, arrows far from the cube faces or the surface fade (`arrowFocus`, `FOC`).
- Adaptive quality lowers particle counts when frames exceed ~20 ms, but not when the frame rate is locked at a steady 30 fps.
- Formula inputs apply after a 350 ms debounce; presets load from the URL hash; KaTeX 0.16.11 comes from jsDelivr (SRI pinned). If jsDelivr errors or has not loaded after 3 s, `kxBackup` loads the same file from npmmirror with the same integrity hash; without KaTeX, formulas show as plain text.
- Nothing external may block first paint (Google and jsDelivr are often unreachable in mainland China; a blocking stylesheet left the page blank). The Google Fonts stylesheet loads asynchronously (`rel=preload` + `onload`). Code that measures text or draws it on the canvas registers with `onFonts(fn, el)`, which runs `fn` once fonts are ready and again after each later batch of web fonts. Canvas label sprites are invalidated with `lblGen++`. `SM.ready` (layout animations) turns on 700 ms after `load`, or after 5 s at the latest.
- `<head>` has the description, Open Graph and Twitter card tags (image `docs/social-preview.jpg`), `theme-color` and an inline SVG favicon (gold curved arrow on dark navy).
- Visits are counted with GoatCounter only on `*.github.io`; `#stats-off` / `#stats-on` opt out and back in.

## Regression checks (`tools/regress/`)

- For any change to `index.html` that should not change what the page draws (clean-up, simplification, optimisation), run `node tools/regress/check.cjs [ref] [runs] [filter]`. It shoots `<ref>:index.html` (default `HEAD`, 3 runs) and the working-tree `index.html` in 53 scenarios (~190 screenshots), then compares pixel by pixel; about 8 minutes in the cloud container. Exit code 0 means identical and no page errors. Output goes to `tools/regress/out/` (git-ignored); `diff/` holds side-by-side crops of anything that differs.
- Determinism: the promo virtual clock (`promo/record/clock.js`), a seeded `Math.random`, `Event.timeStamp` from the virtual clock, CSS transitions and the button glow off, tooltips hidden (except in `ui-tooltip`), fonts loaded first, two real frames before every clock step (so `ResizeObserver` callbacks settle), SwiftShader WebGL. Pixels that differ between baseline runs (a few pixels on panel corners, at most ~25/255) count as noise; canvas content must match exactly.
- `COV=1` makes `shoot.cjs` write per-function call counts (`cov.json`), to confirm the changed code ran. `profile.cjs` samples CPU time per function in six typical scenes.
- Needs the `promo` dependencies (KaTeX, `clock.js`), the preinstalled Playwright, and Python with Pillow and numpy. When adding UI features, add a scenario to `shoot.cjs`.

## Promo video (`promo/`)

- `node record/record.cjs [clip…]` records footage of `../index.html` into `public/clips/*.webm` (git-ignored). `record/clock.js` replaces `performance.now`, `requestAnimationFrame`, `setTimeout` and `setInterval` with a virtual clock stepped 1/30 s per screenshot, so footage is smooth however slow the machine is. Patches are applied only to the served copy (exposing `window.__vf` = camera, coordinates, probe; hiding the gizmo; centring 3D when the UI is hidden). The Fullscreen API is disabled there so the page uses its fill-window mode. The browser starts with `--force-device-scale-factor=4/3` at 1440×810 for fast 1920×1080 captures. A drawn cursor shows scripted clicks.
- Clips: `bg`, `type` (also writes `styles`), `probe`, `hopf`, `loop`, `green`, `gauss`, `lorenz`, plus 1.3 s full-screen flash shots `f-*` and the 3D gallery `g-*`. Interactive clips are timed to the music: `clickAt`/`typeAt`/`dragAt` act at times computed from `src/beats.json`. `STILL=<dir> node record/record.cjs <clips>` saves one preview picture per clip instead of recording. In shots without the interface the probe dot and the demo card's reserved space are patched away (`__noGizmo`, `__noCard`).
- The video is cut to "Lunar Landing" (YouTube Audio Library, owner's 67 s edit with an added final drum hit; not in git, lives at `public/music/lunar-landing.wav`). `src/beats.json` = beat map (130 BPM, bar n at 3.744 + (n-1)*1.84519 s; the F#–E–C#–G# motif every 4 bars from bar 9, six times; drum accents at 18.262 and 33.03; an answering F#–E–D#–E–C# phrase at 52.45–54.07; seven quick fill hits 62.003–62.679 after a strong one at 61.89; final hit 62.79). `src/timeline.ts` builds the cut list from it: intro, 01 type, 02 styles, then six motifs (three flash cuts on F#/E/C#, chapter + caption on the long G#; five attractor cuts on the answering phrase inside the 3D chapter), a 3D gallery on every beat of the build-up, one cut per fill hit, end card on the hit. Cuts are hard except Type → Styles (a short zoom-through, `tail`/`enter` in the cut list). Recorded drags use `stroke()` (smooth curve, ease in/out, slower on bends) so they look hand-made; the owner wants motion to keep going until about half a second before the next cut, not stop early. Remotion 4.0.540; `src/Promo.tsx` plays the cut list with hard cuts; `src/Root.tsx` also registers a `Thumbnail` still. Fonts are local in `public/fonts`. Render with `npx remotion render Promo out/promo.mp4` (CRF 18 in `remotion.config.ts`; about 3 minutes). `YOUTUBE.md` holds the upload title, description and tags. The final video and thumbnail are committed in `promo/video/` (`out/` is git-ignored); replace them there when a new final cut is made.
- In the cloud container: jsDelivr is blocked (serve a local `katex` copy, as the recorder does), and Remotion's browser cannot verify the proxy CA, so fonts must stay local. Never disable TLS checks. Pass `--browser-executable=/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell` to Remotion. Playwright is preinstalled; do not install another version.

## Open ideas (not started)

- Background music for the video (YouTube Audio Library), and a Chinese version of the video.
- Promotion plan already suggested: course staff (e.g. Math 53), 知乎, B站, 小红书, V2EX, Show HN, Reddit (r/InternetIsBeautiful, r/learnmath…), Mastodon; track channels with GoatCounter referrers.
