# Bollfort

A multiplayer-only castle siege game, in TypeScript, after a 1990 arcade game ("the
original" in these docs). Shoot down opponents' castle walls, then race to rebuild your own
before the next barrage. Fail to seal a castle and you spend a life; run out of lives and
you are out.

**The name is Bollfort, never Bollwerk nor the original's** (renamed Bollwerk 2026-10-02,
ARCHIVE 11zw; Bollfort 2026-11-03, ARCHIVE 15zh, since another game of that name is coming and
the word is a live mark in games' classes; the repository is `Thomarius/Bollfort`, the local
folder still `RampartRemake`). **The original's name is a trademark of another company and is
named in two places only** (a lawyer's advice, 2026-11-11, ARCHIVE 15zx): the in-game Credits'
disclaimer (`credits.disclaimer` in `config/locale/`) and the README's. Not in the menu, the
desktop window, the release notes, `CREDITS.md`, anything on Steam nor new docs — write "the
original". Nothing of the original is used — no code, graphics or sound.

**Every audio file must be credited** in `config/audio.manifest.json` (`credits`, by path, or a
folder's key ending in `/`); `npm run credits` writes `CREDITS.md` from it, and a test fails when
that file is stale or any file is uncredited. Sounds are from OpenGameArt.org, some music from
Pixabay (credited to their authors as they ask). **Every npm package a build ships has its
licence** in `THIRD_PARTY_LICENSES.md`, written by `npm run licences`; a test fails when it is
stale, so run it after adding or updating a dependency. **Who made it** is credited in
`config/src/credits.ts` (`GAME_AUTHOR`, `PLAY_TESTERS` by their chosen nicknames,
`COPYRIGHT_YEAR`); a new tester goes there and into the README's first line. The code is MIT,
© 2026 Thomas Arnold, in `LICENSE`.

## Where things are written

- **`docs/PLAN.md`** — the design and the open work (§11). Read it before changing rules,
  terrain or bots. A design of its own lives beside it until built, then is retired into the
  ARCHIVE — except **`docs/SPECIAL_TOWERS.md`**, kept as the towers' reference, which the code
  cites by section. The modes' designs: `CAMPAIGN.md`, `MUTATORS.md`, `BATTLE_ROYALE.md`,
  `TUTORIAL.md`, `CAMPAIGN_TUTORIAL.md`; Steam: `STEAM.md`, `STEAM_ACHIEVEMENTS.md`,
  `STORE_PAGE.md`, `TRAILER.md`.
- **`docs/ARCHIVE.md`** — how each decision was reached, with the measurements and the reverted
  attempts. Consult it (search it; it is long) before re-trying or reworking anything.
- **`docs/TOOLS.md`** — every command, the client's dev query parameters (`?autostart=1`,
  `&snapshot=`, `?campaign=`, `?royale=`, `&style=`, …), and how bots and recorded play are
  measured. Look there before writing a tool or a test page.
- **`docs/CLIENT.md`** — the client as built: every style, the HUD, menus, lobby, presentation.
- **`docs/RENDERING.md`** — **read before touching a style, the renderer, the HUD, audio or the
  client's bots driver**: the client's hard-won gotchas (Pixi's pitfalls, the style registry,
  warming, workers) and how to draw a style cheaply (60 fps at eight players on an integrated
  GPU is the bar; check with `&perf=1`).

## Commands

```bash
npm install
npm start                           # build, then serve the game at http://localhost:8080
npm run check                       # format, lint, typecheck, test — must pass before committing
npm run credits                     # CREDITS.md, from the audio manifest's credits
npm run licences                    # THIRD_PARTY_LICENSES.md, from what the builds bundle
npm run texts                       # every text in every language side by side, at :8090
npm run build                       # client + server bundles
npm run dev   -w @bollfort/client   # play offline at http://localhost:5173
npm start     -w @bollfort/headless -- --matches 8 --players 3 --level 5 --stats out.csv
npm start     -w @bollfort/headless -- --replay recordings/ --stats human.csv   # recorded human play
tools/screenshots.sh /tmp/shots [scene...]   # client in fixed states, against the dev server
npm start     -w @bollfort/desktop  # the desktop app, after npm run build
```

The rest — campaign and battle royale harnesses, soaks, shot and build statistics, store art,
the trailer, the Steam bench — is in `docs/TOOLS.md`. `npm run check` takes a few minutes,
mostly bot matches: run it in the background and wait rather than assuming it hung.

## Layout

| Package          | Contents                                                                   |
| ---------------- | -------------------------------------------------------------------------- |
| `config`         | Zod schemas, typed defaults, cross-file validation. Reads `config/*.json`. |
| `sim`            | The deterministic game core. No DOM, no Node, no I/O.                      |
| `protocol`       | Wire messages and validators.                                              |
| `ai`             | Bots: min-cut sealing, 0-1 BFS attack, skill levels and personalities.     |
| `analysis`       | Per-round match statistics, for bot soaks and recorded human play alike.   |
| `tournament`     | Tournament mode's core: schedule, brackets, quick rolls, saves. No DOM.    |
| `campaign`       | Campaign mode's core: a level's ruleset, the run, its saves. No DOM.       |
| `royale`         | Battle royale's coordinator: its boards, the moves, the cut. No DOM.       |
| `server`         | Authoritative match server, rooms, WebSocket, match recordings.            |
| `client`         | Pixi renderer, 24 visual styles, controls, HUD, netcode client.            |
| `desktop`        | Electron app for releases: the game, its server's panel on request (PG2).  |
| `tools/headless` | Bot-vs-bot soak runs and map dumps.                                        |

Internal packages export TypeScript source directly, so there is no build step between
them. The production image bundles the server with esbuild; development never does.

## Four things that are not negotiable

**The simulation is deterministic.** `(seed, ruleset, ordered input log)` must always
produce one identical match. The server sends _actions and the tick they landed on_, not
board state, and every client replays them — so any nondeterminism is a desync, not a
cosmetic bug. `Math.random`, `Date.now` and `performance` are banned in `sim` and `ai` by
lint rule. `Math.sin/cos/sqrt` are implementation-approximated per spec, so `trig.ts` and
`math.ts` provide exact replacements. Anything the sim must choose for a player comes
from `streamFor(seed, name)`. Every 30 ticks the server sends a state hash and clients
check it.

**Nothing derivable is transmitted.** Terrain and the piece queue are regenerated from
the seed. The ruleset travels in the snapshot, because a client on different rules would
desync rather than merely look wrong.

**No rule is hardcoded.** Every tunable lives in `config/*.json` behind a strict schema —
an unknown key is an error, not a silent default.

**The server owns identity.** It overwrites the `player` field of every incoming action
with the sender's seat, so a client cannot act for someone else.

## The rules, where they differ from expectation

Full detail in PLAN.md §1. The parts that surprise people:

- **One island, copied into a pattern.** An island is drawn in a box with rounded
  corners, trimmed to its land, then stamped by translation and mirroring — both exact, so
  every island is pixel-identical at every player count. 2–8 players; grids at every count
  but 3, which is a ring (a short last row is centred), and three teams of two, who play on
  a compact hex of six, wide rather than fair (`teamSize` patterns, ARCHIVE 12zs, 13c). **The map's size is measured from the island and the pattern, not
  configured.**
- **A wall must turn its corners.** The escape flood is 8-connected while the wall is
  not, so a diagonal join does not seal. The coastline is worth nothing.
- **Only walls are destructible**, and a shot removes exactly the tile it hits — and only
  an opponent's. Any island may be fired at, your own and a teammate's too (2026-12-02, for the
  Grunts mutator, MUTATORS §6.3), but a shot there harms nothing of your team's (`strikable`);
  an eliminated player's rubble is indestructible.
- **The main castle** — the one chosen, afresh after a continue — earns the first
  castle's reward only while it is sealed; every other castle earns one. It wears a crown.
- **You see where only your own shots will land**, and bots know no more: they avoid
  tiles their own shots are headed for, not anyone else's.
- **Cannons go inert outside sealed territory.** This is the game's main corrective and
  the source of most bot trouble.
- **A pocket counts.** Sealed ground with no castle is territory — guns, points — while
  its player holds a sealed castle anywhere, as in the original; it never saves a round
  on its own (`enclosure.castlelessRegionsCount`, PLAN §1.3).
- **Ground and guns score, not castles** (2026-10-14, ARCHIVE 13zd): a tile of sealed
  territory is a point however many castles hold it, and each gun firing after the
  resolution earns `gunPoints` — so a castle pays through its guns. The old rule, tiles ×
  castles, is still the schema's default (`castleMultiplier`, `gunPoints` 0) so old
  recordings replay; the default ruleset sets the new one. One formula, `heldPoints`.
- **Flight time _is_ the reload** — a cannon cannot fire again until its shot lands.
- **The starting ring is 8x8 around a 6x6 interior.** A castle sits centred in it, so the
  free band is two tiles wide and a 2x2 cannon spans it: opening cannons must touch the
  wall. Geometry, not a bot failing.
- **Continues**: failing to seal spends a life, wipes the island, and hands back a fresh
  castle and ring. It also rewinds that player's piece schedule to round 1, which is why
  `build.sharedPieceSequence` is false. The rewind is required, the user's decision
  (2026-10-05, ARCHIVE 12k): it is not to be measured or questioned again.
- **Orphaned wall is swept in one pass**: blocks with fewer than two orthogonal wall
  neighbours are marked against the board as it stands, then go together. A run of three
  keeps its middle. Stranded wall stays as an obstacle.
- **The piece set widens by round**, and one-cell pieces stop being dealt after the early
  rounds — so a one-tile gap with no free neighbour can never be filled.
- **Overtime**: when the build clock runs out, everyone may still place the piece they
  hold, within three seconds, and no more.
- **Special towers** (a table's switch, off by default): a tower is bought in the cannon phase
  for 2 or 3 of the cannons a round earns, never at the opening (a campaign's may, CAMPAIGN §10), once a round, three at most on
  the island, and nothing is saved towards one — so cost 3 needs a second castle held. A ready
  impact tower (Big Bertha) always fires first, whatever the click aims at. `docs/SPECIAL_TOWERS.md`.
- **Every match is a team match**; free-for-all is teams of one. Teams share a score (the
  sum of their members') and a pool of lives; a member failing with the pool empty goes out
  alone, and the rest play on and may still win (2026-12-03, PLAN §1.8). Teammates may build on each other's islands — people only by
  default. A placed block belongs to the island, not to whoever placed it.
- **Seats are shuffled onto islands at the start**, server and local alike — except three
  and four teams of two, dealt onto one of the pattern's fair `teamLayouts`, drawn by
  weight, so every team stands alike (`seatOrder`, ARCHIVE 12zs). Player p still
  owns island p + 1; the room tells each connection which player it has become, so never
  assume the first seat is player 0. **Teams belong to seats**, and the host chooses who
  sits where; the seed is fixed when the table is set, so the lobby shows the real map.

## Status

The latest release is **v0.11.2** (2026-11-20, protocol 37, recording format 4); the code since
is at **protocol 67** — a test session needs the server rebuilt and every page reloaded after
either changes. Releases before v0.10.3 were deleted with their tags, since they named the
original (ARCHIVE 15zx); the history before v0.10.0 was rewritten without AI attribution lines,
the old hashes in `recordings/commit-map.txt`. The open work is PLAN §11; in brief:

- **Built and closed** (the users' decision, 2026-12-09, ARCHIVE 17i): versus matches, bots of
  levels 1–10 with personalities, tournaments, the demo, the tutorial, the campaign (solo and
  co-op, approved as it is, co-op's colours included), the mutators, 24 styles, nine languages
  (English, German, French, Spanish, Simplified Chinese, Russian, Brazilian Portuguese, Ukrainian, Hessian — the user's joke; a new text goes into every locale file or
  `locale.test.ts` fails), the desktop app, achievements' detector. The menu is approved as it is.
- **Special towers**: twelve, **off by default for good** — a wacky addition, not the base game.
  A new tower is balanced at Level 5 only, against its variants, no tower, and the strongest, a
  middle and the weakest other tower at its cost (the user's). The newest two, kept 2026-12-11
  after their trial: the **Ring of Fire** (`firering`, SPECIAL_TOWERS §2.12) and the **Haunted
  Tower** (`haunted`, §2.13, ghosts that strike again next battle), in the campaign too with rules
  of their own (CAMPAIGN §10), each with its achievement. The tower menu: three rows of four.
- **Balance** (ARCHIVE 12h): the weekend soak found the points game on target. **Change no rule
  without a very good reason**; `npm run soak` reruns it. Thomas plays at about bot Level 6,
  Mausica at 2–3 — the yardstick bots are tuned against.
- **Battle royale** (`docs/BATTLE_ROYALE.md`): built, solo tested; **kept out of the next
  release** until properly tested, Duos above all (`royale.menuButton` off as the release is
  cut). Nothing of it, nor of the campaign or the mutators, may change versus rules or hashes.
- **Steam** (`docs/STEAM.md`): a free release, the whole game, no DLC. **Waiting on Valve's
  answer to the Steamworks registration** (2026-11-11) for S4 and AC5; until then App ID 480
  (`BOLLFORT_STEAM=1` builds the Steam app; the Steam bench plays against the VM
  `bollfort-guest`). Under Steam on Linux the app must start without Chromium's sandbox.
- **Many languages** (PLAN §11 item 19, 2026-12-10): French, Spanish (of Spain), Simplified Chinese, Russian, Brazilian Portuguese and Ukrainian (for solidarity, out of turn) done
  and released, then the rest in Steam's order of popularity (PLAN L7), Chinese, Japanese and Korean too but never Arabic or Hebrew;
  translated by AI, the community's corrections taken in. A language is its file in
  `config/locale/`, its row in `LANGUAGE_TABLE` (`config/src/languages.ts`) and its line in
  `localeFiles.ts` — never an `=== 'en'` test elsewhere. How to translate, add a language and
  take in corrections: `docs/TRANSLATING.md`. **Changing an English text outdates its
  translations**: `npm run texts -- --status` shows them, and they are updated, or marked still
  right, before a release.
- **The supporter styles** (STEAM.md §6.1): kept out of public builds in the private repository
  `Thomarius/bollfort-supporter`, checked out as `supporter/` (git-ignored, not a workspace),
  shown only with `?supporter=1`; its designs live in `supporter/docs/`, never in this
  repository.

**Closed for good**: the bot learning work (ARCHIVE 13zg). **Declined for budget** (PLAN
§12): macOS builds and a hosted public server — a fan project with no budget: propose nothing
that costs money to run. Signing the Windows app was explained and is not pursued.

**Working with the user**: every match they play is recorded in `recordings/` (their tuning
data — never delete from it what is theirs); they send compiled feedback, triaged with them
before anything is built, and design questions are asked before coding. **Commits and pushes
are theirs to approve, each time.** **Mouse, or a controller through the same actions** (amended
2026-11-02 for the Steam Deck): everything is played with the two mouse buttons and the wheel,
every other action has something on screen to click, and a controller only ever does what the
mouse can. No keyboard shortcuts; Esc for pause is the one agreed exception, beside its button.

## Making a release

The desktop app is built for major versions only. `.github/workflows/release.yml` builds the
Windows portable `.exe` and the Linux `.AppImage`: run it by hand from the Actions tab to get
them as artifacts; push a tag `v1.2.3` to publish a GitHub release. Locally, `npm run build`
then `npm run package -w @bollfort/desktop`. Both are unsigned. Electron's binary is fetched by
`node node_modules/electron/install.js` when `npm install` has not. **A packaged app never
records**: test sessions are recorded on `npm start`. A recording replays exactly only against
the code that made it; the server stamps its header with the commit.

## What has already been tried, so it is not tried again

- **Scaling fire rate with cannon count** made matches _longer_ and flattened the skill
  ordering. Reverted.
- **Ambition is a liability for survival**: a marshal walling three castles lost to a
  gunner walling two, so it is bounded at two. Points scoring did _not_ invert this:
  lifting marshal to three changed nothing, because bots rarely hold two.
- **A wider room band** (`ROOM_RADIUS` 3 -> 4) is badly worse under points too: one win in
  twelve, rounds forfeited 26% -> 43%.
- **Making gunner purely defensive** produced six draws in eighteen — a turtle is very
  hard to kill.
- **Three castles per island rather than four, closer together.** Measured and reverted:
  gunner went from one unfinished match in eight to five in six. Fewer castles means
  fewer candidate walls and the survivors are tighter.
- **Widening the starting ring to 10x10** fixed opening cannon clearance and was reverted
  for fidelity to the original; continues absorb the early knockouts it guarded against.
- **Dropping wall thickening from a bot's priorities** changed nothing on its own (13
  wins of 20 against two gunners, then 12), and dropping it while expanding eagerly did
  worse (9). Eager expansion with thickening kept looked best at 14 of 20, but at forty
  matches it tied marshal (28 against 29): the `baron` tier is that, kept for variety.
- **Bot tactics measured and dropped** (ARCHIVE 11y): a penalty for leaving an unfillable
  one-tile hole (no effect — those holes come from shots) and thickening the side facing
  opponents first (raised forfeits). And "close gaps from the outside" applied to every
  plan thinned walls 14%: it is applied only while repairing.
- **A defensive bot opening from the castle farthest from opponents** had half the guns
  and won 2 of 24: that castle is on the outer edge, hemmed in by sea (ARCHIVE 11zb).
- **Rounder islands** read better but meet their neighbours at points with open sea
  between, and flight time is the reload: corner radius 6 is the roundest that kept the
  channels (ARCHIVE 11zc).
- **Wider rings round the castles as planned strategies** (room 3 to 10, every castle with
  room 2 to 6; ARCHIVE 13zi): even played out exactly, they raised Level 6's ground only 96 → 100. The gap was caution in widening, not the walls on offer.
- **Raising flight time further** to force exactly three salvos drops the rate below the
  original's three and makes close shots slower. The spread of ranges makes "exactly
  three for everyone" unreachable without flattening distance-scaling entirely.

## Hard-won gotchas

The client's own (Pixi, styles, audio, the HUD, its bots' worker) are in `docs/RENDERING.md`.

- **A minimum cut is the _tightest_ wall that works** — exactly the wall with nowhere to
  put a gun, and the most fragile one. Nearly every bot problem traces back to this.
- **`cannonsToPlace` is zero for the whole build phase**; it is set at the resolution that
  ends it. Judge cannon room against the reward about to be earned.
- **`enclosedCastles` is refreshed by placements, resolutions and a build phase opening,
  not by shots landing.** It is legitimately 0 mid-repair, and through combat and the
  intermission after it still says "sealed" for a breached wall. Do not assert on it except
  at a resolution; a bot deciding on it must count afresh with `computeEnclosure`, which is
  what cost the bots a quarter of their rounds. The refresh as the build phase opens is
  needed for a build phase rolled out in advance to come true (ARCHIVE 13zf).
- **A bot plans its build phase in the intermission** (`ai.planning`, ARCHIVE 13zf):
  it plays strategies out on a snapshot, a simulated look at the board at a time within
  the table's `stepsPerTick`, and lays the best rollout's pieces on their ticks. Anything that
  makes one step dear (a loop inside `RolloutRun.advance`) shows as a hitch at every phase.
  A whole-match test of the ladder must pass `plansAhead: false`, or it plans every strategy
  with no budget and runs for minutes.
- **A bot values a wall by `wallValue`, not by points alone.** Under ground-and-guns scoring a
  castle adds only its tiles at its resolution; valued so, the widening walled a strip of land
  rather than the castle beside it. Its guns, at the planning's `weights.gun`, are what make
  it worth sealing — and only as many as the wall leaves room for (the user's rule).
- **A bot's rollout copies the match** (`copyOf` in `ai/src/rollout.ts`): any state the sim
  changes as it steps must be copied there, not shared by the spread. A campaign's fleet and grunts
  once were, and a dev fast-forward driving the person's seat landed every grunt it played ahead in
  the match itself, three times the allowance (`copyCampaign`, CAMPAIGN CA5).
- **A bot's build may read only its own island.** Anything it reads from elsewhere, such as
  another island's wall in a search across the map, makes its phase depend on its
  neighbours, and a rollout can no longer predict it. `rollout.test.ts` catches it.
- **A test asserting "failing to seal ends your match" needs `withoutContinues`**, and so
  does anything measuring the piece-size ramp: a continue rewinds the schedule, so the
  build rate climbs back instead of falling.
- **Tune shot flight against round one, not the match average.** The average hid long guns
  firing twice while close ones fired six times.
- **A one-tile gap between a cannon and water cannot be filled** once one-cell pieces stop
  being dealt. That is why `placeCannon` weighs clearance from wall and shore ahead of
  range.
- **`Int32Array.fill(Number.MAX_SAFE_INTEGER)` truncates to -1**, which silently disabled
  target selection for an entire tuning session.
- **Measure both seats.** Position carries a real advantage; a 19-1 record looked like a
  coin toss when only seat 0 was tested.
- **"Fits" and "varies" are different questions.** An island that nearly fills its box
  generates fine and produces the _same map for every seed_.
- **Prettier reflows code, so string-replace patches silently miss.** Assert on every
  replacement.
- **Check nothing stale is answering.** A git worktree sharing the main checkout's
  `node_modules` resolves `@bollfort/*` back into the working tree and measures the new
  code twice; a server left running on 8080 answers instead of the one you just built.
  Identical state hashes either side of a change mean the code did not load.
- Removing a rectangle's **corner** does not breach it under 4-connectivity; use a
  mid-edge tile in tests.
- **`weakestWall` only aims at sealed castles** (`castle.enclosed`), so an ASCII test board
  needs `applyEnclosure` first — which also sets guns outside sealed ground inert.
- **Before-and-after soaks**: `git stash`, run, `git stash pop`, then run again — and edit
  nothing while a background soak runs, since the stash swaps the files under it. Attribute
  a change of several parts with a temporary switch per part, removed before committing,
  and check the final code reproduces the measured variant's hashes.
- **The Bash tool's heredocs mangle patch scripts**: a backslash is lost (a `\s` became
  `s`, and a parser split words on the letter "s") and template literals with backticks
  break the quoting. Write patch scripts with the file tool, or edit directly.
- **Stopping a background `npm start` leaves its node child serving the port.** Find it by
  port and check its command line before killing it; remove any recording a test match
  left in `recordings/` — that folder is the user's tuning data.
- **Bots share a few plans a tick** (`PlanningSlots`, `ai.plansPerTick`): every player is dealt
  the same pieces, so bots of one level fall due to plan on the same ticks. Every driver —
  room, `LocalMatch`, harness — gives a table's bots one `PlanningSlots` and calls them in
  `turnOrder` (`takeBotTurns`; locally `botTurns`, in the worker's `BotTable` or the page's
  `ThreadDriver`, which spreads one tick's over frames in the same order); a bot made without
  one is never held back (ARCHIVE 12p).
- **`computeEnclosure`, `islandEnclosure`, `weakestWall` and `MaxFlow` keep their working
  arrays between calls** (ARCHIVE 12w, 17n): nothing they return is one of them, and they are
  not re-entrant. A cache of a bot's plan lasts one turn (`Look`, `SealPlanner`), never a tick:
  bots act in turn, and each one's action changes the board the next one plans on.
- **A placement re-solves only the island it lands on** (`applyIslandEnclosure`, ARCHIVE 17n):
  the rest of the board must be as fresh as the last placement, resolution or phase opening left
  it. Anything new that changes walls in a build phase must re-solve itself, or the hashes move.
  Islands are solved alone over the open sea; `enclosureByFlood` is the reference.
- **Line endings are LF everywhere, by `.gitattributes`**: a git that converts to CRLF —
  this machine's, a Windows runner's — fails every file against prettier's `endOfLine: lf`
  and `CREDITS.md` against its staleness test, which is what stopped the first v0.5.0
  Windows build.

## Conventions

Comments explain _why_, not _what_, and record measurements where a number was chosen by
experiment. Commit messages are prose explaining the reasoning and what was measured. **They
carry no Co-Authored-By or other AI attribution line** (the user's, 2026-11-11): the README says
once that the game was developed with the help of AI coding tools. Tests state expectations as
ASCII pictures where the subject is geometric (`stateFromAscii` in `sim/testing.ts`). Findings
that are deferred go into `docs/PLAN.md` rather than being left in chat; completed work is
summarised into `docs/ARCHIVE.md`. Keep this file an orientation: detail goes into the docs it
points to.
