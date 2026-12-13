# Bollfort — the client's gotchas, and drawing a style cheaply

Moved out of `CLAUDE.md` on 2026-12-09 (ARCHIVE 17i), unchanged. **Read this before working on a
style, the renderer, the HUD, audio or the client's bots driver.** The styles themselves are
described in [`CLIENT.md`](./CLIENT.md).

## Hard-won gotchas of the client

- **Every font stack names `var(--script-font)` before its generic family** (PLAN §11 item 19,
  L6): Chinese, Japanese and Korean have no letters in a look's typeface, and a system may have
  no font for them at all (SteamOS), so a stack without it draws boxes. `scriptFont.test.ts`
  fails on a stylesheet's stack without it; a Pixi text names its fonts in code, through
  `withScriptFont`. Look at a screen with `&pseudo=cjk`, and `&pseudo=long` for room.

- **Headless Chrome cannot verify anything time-dependent in the client** by virtual time: a
  watched match is still on round 0 after 120s of it at 10x speed. Pull the logic into a pure
  function and test that, as `banners.ts`, `lobby.ts` and `scores.ts` do. It can still be
  _looked at_: in real time, Playwright's screenshot command renders fine, and
  `tools/screenshots.sh` uses `&snapshot=PHASE&round=N` plus a wait to reach a state —
  an announcement, the final round, game over. And it can be _watched_: launched with
  `--enable-gpu --use-angle=gl --ignore-gpu-blocklist`, a watched match at `&speed=4` plays out
  in real time, and temporary `console.log`s read through Playwright's `console` event are how
  the Random looks' lost styles were found (ARCHIVE 13e) — removed before committing.
- **Anything visual scaled by flight time breaks when the reload is tuned.** The shot arc
  went off-screen when flight tripled; it follows range now (`shotLift` in `theme.ts`).
- **The static handler answers an unknown path with `index.html` and a 200.** A missing
  asset is not a 404 — audio decides a sound is absent by its failure to decode, a track by its
  first bytes (`isAudioData`).
- **Music is never decoded whole** (ARCHIVE 14b): every audio file is fetched once behind the
  loading screen, the sounds decoded, each track kept compressed and played by an `<audio>`
  element through the music bus. Decoded, the thirteen minutes of shared music took 277 MB of the
  page's memory; with the styles' tracks there are 57. The server's `ETag` and 304s let the browser keep every file between visits.
- **The HUD's banner layer holds more than the announcement**: island banners, team tags,
  the big timer, the cursor count. Replacing its children for each announcement detached
  the rest, which went on updating nodes no longer on the page. Screenshots taken with
  `&snapshot=` skip the announcements and could not catch it; watch a phase change.
- **`destroy({ children: true })` keeps every `Graphics`' own drawing**: Pixi hands the
  options down, and a `Graphics` destroyed with any keeps its context, registered with the
  renderer for good. Use `release` (`render/release.ts`); a look thrown away also empties
  Pixi's `BigPool`, whose free batches hold old buffers (`Scene.drop`, ARCHIVE 12q).
- **A bloomed layer blurs everything in it**, and each `BlurFilter` costs a screen-sized
  texture and its passes whatever it holds. Sharp cores go in an added layer never bloomed
  (Cyberpunk's `effectCore`), and blurs run at half resolution (ARCHIVE 12r).
- **A `StampBook` retires its shapes when the tile size changes**, and a stamp not placed again
  in that frame — a layer of a look readied out of sight, not yet drawn at the new size — would
  show a destroyed context, which Pixi throws on (ARCHIVE 15a). `retire` empties and hides such
  stamps first; a book's shape is only ever shown through `Stamps.place`, which is what lets it.
- **A style is in the registry** (`client/src/styles/registry.ts`, ARCHIVE 16g): a new one is a
  folder of its own beside `wildwest/`, its data (`StyleData`: colours, track and credit, texts)
  apart from its drawing, and one line in `STYLES`. Its stylesheet comes as text (`?inline`), which
  the registry appends after `style.css`: imported as plain CSS it went into whichever chunk the
  registry fell into, linked before `style.css` in production only, and ties with the shared rules
  turned. Its tunables have a strict schema of their own in its folder, not in `config/`.
- **Each style is a module fetched when first asked for** (`STYLE_MODULES` in `scene.ts`,
  ARCHIVE 15zf), so `createTheme` is async. Pixi registers the pipes of `Text`, `BitmapText`,
  `HTMLText`, `TilingSprite` and `NineSliceSprite` as the class is first imported, and a renderer
  made before has none: a style bringing one of them must have its `pixi.js/…` registration
  imported up front, as `pixi.js/text` is, or its first drawing throws in `updateRenderable`.
- **A battle royale draws one look at two tile sizes around a swap**: the next board's terrain
  ahead at its size, the islands meanwhile at the size still shown. A style that makes its fill
  patterns again at a change of size and destroys the old leaves the other size's drawing filled
  with destroyed textures, and Pixi throws reading `alphaMode` — Chess did, intermittently
  (2026-12-07). Keep patterns by size (`SizedPatterns`, `render/sizedPatterns.ts`).
- **`motionReduced()` is called per particle and per point**: it once read storage and built
  a media query at every call, 48 ms a frame in Opera. It is cached in `motion.ts`; anything
  else read that often must be too.
- **A new look's first render is warmed a piece at a time** (`Scene.warmChains`): a container's
  drawings one by one, its sprites together. One chain a sprite made Pixel's and Night's six
  thousand tiles six thousand chains, a minute and a half of warming, and their random looks never
  arrived in time (ARCHIVE 13e).
- **A mask in Pixi v8 is a stencil**: it stops pixels being coloured, not the drawing of what it
  covers, so a look masked off half the screen still costs it whole on the GPU. Wipes are cut by
  the GL scissor instead (`Scene.render`), which Pixi never touches. And measure the GPU at a load
  where it is the limit, several runs alternating: the same 2560×1440 run gave 16.8 dropped frames
  a second one hour and 0.4 the next (ARCHIVE 13o).
- **Pixi rebuilds a render group's whole draw list when any `Graphics` in it changes shape**:
  500 stamps each changing shape on their own beat cost Chocolate 3 ms a frame until they were
  put in render groups of their own (ARCHIVE 13f).
- **`cannonsToPlace` keeps its count when no cannon fits**: the sim ends the cannon phase early
  for that player but zeroes the count only as combat begins (it is hashed). The client shows
  `placeableCannons`, never the raw count.
- **One frame's events can span a phase change**: the overtime's last piece ends the round in
  the same step, so a check of `state.phase` after the frame reads the intermission — and a
  local match's bots in their worker step it between frames, so the frame may begin there too.
  The seal's fanfare asks the phase as of the events it has handled (`matchAudio.sealed`,
  ARCHIVE 14f).
- **A local match's bots think in a Web Worker, in lockstep** (ARCHIVE 13k): one bot
  planning its walls takes 15 to 50 ms. The page holds the match and sends each tick's turn
  with the person's moves on it; the worker's `BotTable` (`client/src/bots/`) plays them on a
  mirror, runs the bots and answers with their actions, and only then does the page step — so
  bots play action for action as on the page's thread. A move made while a turn is out lands on
  the next tick. `&bots=thread`, a dev fast-forward and every fallback put them on the page's
  thread (`ThreadDriver`, a tick's turns spread over frames at 8 ms); a worker that fails or goes
  quiet is replaced with a warning, mid-match by new bots, the recording still exact.
  **Except in an intermission** (ARCHIVE 17n), when no bot acts (`botsSilent`) but they plan
  their build phases, up to 50 ms a tick: the page steps by its own clock and only checks the
  worker's answers as they come, so the Rebuild banner never waits on them. A bot made to act in
  an intermission would break this; and the clock owes at most 250 ms, so a slow stretch is never
  played through in a rush.
- **Never `app.destroy(true)` while another Pixi renderer runs**: `true` releases what every
  renderer on the page shares, including pooled batches the other is using, and its next
  frame fails in the batcher. The style pictures destroy theirs without it (ARCHIVE 12b).
- **Playwright clicks on the canvas need a move, a pause, then down and up**, and clicks
  inside one tick claim one gun between them.

## Drawing a style cheaply

Pixi cuts every changed `Graphics` into triangles on the CPU inside `render`; a good graphics
card does not help with that (ARCHIVE 12n). So a style **never redraws what has not changed**:

- **Walls and sealed ground by island**: `IslandParts` (`render/islandParts.ts`) gives the
  style's drawing one island's board and redraws only the island that changed. Walls dear to
  draw go in parts of their own, `'walls'`, the keeps and guns in `'pieces'`, so a hit does not
  draw the island's keeps again (Sakura, ARCHIVE 14zo).
- **The terrain in strips of rows**: `TerrainStrips` (`render/terrainStrips.ts`), a pass for
  each fill or stroke, each drawn over eight strips of rows, every strip of a pass before the
  next pass, so the order is as when whole; a hidden look draws and first renders it a strip
  at a time (ARCHIVE 13n). A new style's terrain is a plan (what is worked out across the
  board) and its passes.
- **Many small shapes each frame** (smoke, chunks, embers): `Particles` (`render/particles.ts`),
  sprites of a white disc or square, four vertices each; stamped, Pixi still copies every
  vertex of every stamp into its batch each frame (ARCHIVE 16e).
- **Sprites in a layer emptied every frame**: from a `SpritePool` (`render/stamps.ts`), not
  `new Sprite`; Medieval made two hundred a frame and left them to the collector (ARCHIVE 12w).
- **Many alike, moving**: `Stamps` and `StampBook` (`render/stamps.ts`) — a shape drawn once
  for the tile size, then only placed, turned, scaled, tinted and faded. A shape whose
  look changes with its motion is stamped per step (Chocolate's swirls by turn, Sakura's
  crests by rise), never stretched where a line would thin.
- **Still most of the time**: `Memos` — a `Graphics` per thing redrawn when its key changes;
  the guns' barrels, which move only when firing. The key must name everything drawn.
- **Changing at a hit or a round**: its own `Graphics` behind a key (blots, stains, the Maß).
- **The crowns**: `MainCastles` (`theme.ts`), keyed, in its own `Graphics` at the place they are
  drawn, what came after them in a `Graphics` above (ARCHIVE 13k).
- **Cleared every frame**: `clearDrawn`, never `clear()` — an empty `Graphics` cleared still marks
  its render group's draw list to be rebuilt.
- **Thousands of sprites** beside something redrawn each frame: a render group of their own
  (Medieval's `tileLayer`), or Pixi gathers and packs every one of them again each frame.

- **Hatching, textures, anything repeating**: a `FillPattern` drawn once on a small canvas and
  laid into shapes as a fill, in screen space (Noir's hatching and cobbles, ARCHIVE 12zn) — a
  few vertices a shape, where strokes would be thousands.

A hidden look is rendered once offscreen at the start (`Scene.warmUp`) and primed in the pause
before the banner that brings it (`Scene.prime`): its stale layers drawn and rendered unseen a
frame's share at a time, so the wipe's first frame has nothing left to do (ARCHIVE 12zm). A new
random look is made the same way, `IslandParts` drawing under a budget (`withDrawBudget`). Each
style's terrain is drawn in strips of rows (`TerrainStrips`, ARCHIVE 13n), a few a frame.

Check with `&perf=1` at eight players: the readout names the `Graphics` rebuilt most, every
frame and at worst. Keep the draw order where it shows; what came after a stamped thing goes
in a second `Graphics` above it. Before building, measure what a routine costs by switching it
off and timing the render's real triangulation: a routine triangulated alone overstates small
shapes several times over, and the sea life it put at 0.1 ms a frame gave 0.08 at most (ARCHIVE
14zo).
