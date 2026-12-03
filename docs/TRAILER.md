# Making the trailer and the store's loops on Windows

Steam's trailer (STEAM.md §9.2) is filmed live from the game in a browser window and cut to its
music by `tools/storeart/src/trailer.ts`. It was first made on the development machine (Linux),
whose integrated graphics left it a little laggy; this is how to make it on a gaming PC with an
NVIDIA card (the user's, 2026-11-05). Everything about the cut — its clips, timings and captions —
is in that script; nothing here changes it. The store page's loops are filmed by the same recorder
(§6).

**Rendered frame by frame since the second trailer** (2026-12-03, the user's): the first trailer,
filmed live from the screen, kept small stutters even with its heavy moments slowed — the browser
drawing to a 60 Hz display and ffmpeg grabbing at its own 60 Hz, two clocks never in step, besides
the game's own hitches. Now the page's clock is the recorder's: it moves exactly a 60th of a
second a frame — the game, its timers and its CSS animations alike — and each frame is taken from
the page once drawn, however long that took. Nothing can stutter, nothing is taken from the
screen (no calibration, no scaling, the window may be covered), and the frames are 2560 × 1440,
the page laid out as at 1080p and drawn at 4/3 (`TRAILER_SCALE`). The clips go into
`trailer-build\frames\…`, beside the first trailer's; `TRAILER_FILM=live` films the screen as
before, and §2 and calibrate are for that alone. Every clip is filmed at **High graphics**, the
bloom on, and without the system's reduced motion: a fresh browser had carried the game over to
Medium, as the first trailer was filmed.

**The version for Steam is the one at half the screen's shake** (`TRAILER_SHAKE=0.5`: half as far,
over the same time), the user's choice of 2026-11-05 after both it and one without the shake were
made in full: every command below is given with it, and its files go into `trailer-build\half\`.
`$env:TRAILER_SHAKE = "0"` makes the version without the shake, into `trailer-build\still\`;
unset, the full shake, into `trailer-build\`.

## 1. Once: the tools

In PowerShell:

```powershell
winget install OpenJS.NodeJS.LTS --version 24.22.1   # Node 24, as .nvmrc; unpinned it is 26
winget install Git.Git
winget install Gyan.FFmpeg          # ffmpeg 6 or later, for ddagrab and NVENC
```

Open a new terminal so the three are on the path — one opened before an install does not see it,
nor a terminal inside an editor until the editor is restarted — and check: `node -v`, `git --version`,
`ffmpeg -hide_banner -filters | findstr ddagrab`, `ffmpeg -hide_banner -encoders | findstr nvenc`.
Keep the NVIDIA driver current; NVENC needs it.

```powershell
git clone https://github.com/Thomarius/Bollfort.git
cd Bollfort
npm install
npx playwright install chromium
```

`.gitattributes` keeps every file's line endings LF, as `npm run check` wants, whatever Git for
Windows' `core.autocrlf` says. Git needs a name and an email before the first commit
(`git config user.name`, `user.email`), and a push opens the Git Credential Manager's sign-in
once.

A machine streamed to by Sunshine with no monitor of its own (the user's, 2026-11-05) films its
virtual display like any other: calibrate finds the page on it, and the stream may stay connected
— it is not drawn on the host's screen — as long as the mouse is not touched.

## 2. Before each session: the screen (filmed live only)

Rendered frame by frame, none of this matters: the window may be anywhere, covered or not.

- **Display scaling 100%** (Settings → System → Display → Scale) on the monitor used. The
  recorder finds the page by the screen's pixels, and any other scaling moves it.
- **The primary monitor**, at **2560 × 1440 or larger**: the browser window (a 1920 × 1080 page and
  its frame) opens at its top-left. A monitor of exactly 1920 × 1080 cannot hold the window: set
  `$env:TRAILER_FULLSCREEN = "1"` and the page is the whole screen instead.
- **Nothing over the window**: close Discord, the NVIDIA app's overlay, Steam's overlay; turn on
  Do not disturb so no notification appears; no screensaver. The mouse is not filmed, but leave it
  still and off the window while recording.
- G-Sync and frame-rate caps make no difference; the game runs at the monitor's rate.

## 3. Making it

Two terminals, both in the repository.

**Terminal 1**, the game, left running:

```powershell
npm run dev -w @bollfort/client
```

**Terminal 2**:

```powershell
$env:TRAILER_SHAKE = "0.5"
npm run trailer -w @bollfort/storeart -- record
```

A browser window opens and renders every clip, each reporting its moment and its frames: some ten
frames a second at 2560 × 1440 on this PC, so a clip waiting long for its moment takes minutes. A
clip can be rendered again alone: `npm run trailer -w @bollfort/storeart -- record eight-pullout`.
(Filmed live, `$env:TRAILER_FILM = "live"`: run `calibrate` first and open `calibrate.png` — the
menu must fill it edge to edge — and each clip then reports its repeated frames.) Then:

```powershell
npm run trailer -w @bollfort/storeart -- captions
npm run trailer -w @bollfort/storeart -- assemble
```

The trailer is `trailer-build\frames\half\BollfortTrailer.mp4`, for Steam: 55 seconds, 1920 × 1080
at 60 frames, brought down from the 2560 × 1440 frames, H.264 and AAC — Valve's format, its music at the game's loudness (−14 LUFS). Watch it with sound
before anything else.

Its last line is _Free on Steam_. The version for before the release ends on _Coming soon · Free on
Steam_ (2026-11-12, the user's): the same clips with other captions, so nothing is filmed again —

```powershell
$env:TRAILER_END = "soon"
npm run trailer -w @bollfort/storeart -- captions
npm run trailer -w @bollfort/storeart -- assemble
```

— into `captions-soon\` and `BollfortTrailer-soon.mp4`, beside the other (`ENDINGS` in the script).

**For YouTube**, upload `BollfortTrailer-1440p.mp4`, made beside it from the same frames at their
own size: YouTube streams uploads of 1440p and more at a higher bitrate and in VP9 or AV1, which
shows at 1080p too. Steam takes the 1080p file as it is. A trailer filmed live is 1080p only, and
was scaled up for YouTube:

```powershell
ffmpeg -i BollfortTrailer-soon.mp4 -vf scale=2560:1440:flags=lanczos -c:v libx264 -preset slow `
  -crf 14 -profile:v high -pix_fmt yuv420p -r 60 -c:a copy -movflags +faststart `
  BollfortTrailer-soon-1440p.mp4
```

## 4. If something goes wrong

- **The page is not found** (calibrate fails): the window is covered, on another monitor, or the
  scaling is not 100%. With a 1920 × 1080 monitor, use `TRAILER_FULLSCREEN`.
- **ddagrab fails** (an old ffmpeg, a remote desktop session): `$env:TRAILER_CAPTURE = "gdigrab"`,
  Windows' older capture, slower but everywhere.
- **NVENC fails**: `$env:TRAILER_ENCODER = "cpu"` encodes with x264.
- **A clip filmed live stutters**: film it slower — its `slow` in the script's `CLIPS` (0.5 is half
  speed, 0.25 a quarter); the cut speeds it up again. The changes of look, the seal scenes, the
  eight-player pull-out, the tournament's end and the end card are slowed already.
- **A moment never comes** (`never came`): the clip is kept as filmed; film it again — the bots
  play a little differently each time, as the person's moves land on slightly different ticks.
  Rendered frame by frame, a clip waits at most 90 seconds of the game's time for it.
- **A page error while rendering**: the recorder's clock stands in for the page's timers, frames
  and animations (`CLOCK` in the script); something new in the client that waits for real time to
  pass, a loop until the clock reaches a time, would never end there.

## 5. What the script does, for orientation

Each clip is a match started from the address (`?autostart=1&autopilot=1…`): a bot plays the
person's seat and the game shows it as a person plays it (the piece in hand), the aiming cursor and
the towers' emblems hidden (`&reticle=0`), the screen's shake at half (`&shake=0.5`), the corner's
buttons gone (`&clean=1`), the camera held or moved by `&cameraZoom` and its kin. The recorder waits
for each clip's moment — a change of look's banner crossing the middle, a tower's effect, a castle
sealed, a ship sunk, grunts ashore, a frost ship's ice (`data-effect-…` on the page, counted by
kind) — and notes when it came; the cut takes its shots relative to those moments. Rendered, the
page's clock is the recorder's (`CLOCK`) and the bots think on the page's thread (`&bots=thread`):
in their worker they would answer between frames, in real time. Filmed live, a slowed clip
runs on a slowed page clock (an init script slowing `performance.now`, `Date.now` and the frame
times together — never the DevTools protocol's animation rate as well, which froze the game).

## 6. The store page's loops

The GIFs in the store's description (STORE_PAGE.md §4.2, ARCHIVE 15zo) are scenes of their own,
filmed by the same recorder as a second set, with no words on the screen but a phase banner's
(`&labels=0`), into `trailer-build\loops\<lang>\clips\` — the scenes with a banner once more in
German:

```powershell
$env:TRAILER_SET = "loops"
npm run trailer -w @bollfort/storeart -- record
$env:TRAILER_LANG = "de"
npm run trailer -w @bollfort/storeart -- record      # only the scenes with a banner
```

A scene alone is filmed by its name, as a trailer's clip is (the list is `LOOP_CLIPS` in the
script). Then, in the repository's root, with Git's `sh`:

```powershell
& "C:\Program Files\Git\bin\sh.exe" tools/storeart/loops.sh
```

cuts the chosen loops into `assets\store\description\`, byte for byte as they were made from the
same clips. Filmed again, the bots play a little differently, so each new loop wants looking at
before it replaces the old.
