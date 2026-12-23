# Battle royale

A mode for many players, 16 or more, free for all: each round's battle is fought on battlefields of
up to eight, put together for that round, and the build and cannon phases are played on one's own
island alone. Players go out by Sudden Death and by a cut of the lowest points each round, until one
is left. Designed with the user on 2026-12-05 and **approved** (PLAN §11 item 18). **Built**
2026-12-06 to 2026-12-09: the game BR1–BR7 (§7), Duos BRT1–BRT3 (§8), the standings between build
and cannon phase BRL1–BRL3 (§9), the host's hand-over BRH1–BRH4 and the battle royale over Steam,
BRS, with BRH5's bench passed (§11), and the end (§12). **Open**: the users' play — BR8, BRT4, BRL4
and BRH5's session — and what §13 leaves for later. Kept here until the users' play is done, then
retired into the ARCHIVE.

A mode of its own, like the campaign: never a change to versus rules or hashes. **Experimental**,
in the menu by `royale.menuButton` (`config/royale.default.json`): off until the mode was ready to
be played (the user's, 2026-12-06), on for the users' play since 2026-12-07, whether the next
release keeps it to be decided then (the user's); a config test holds it as set, so changing it is
a deliberate change.

## 1. The rules

- **Players**: 16 and more, free for all; people and bots, empty seats filled by bots (§6.3). The
  upper limit was set by the bots' load on the host (§5): a room takes 2 to 64 (`royale.room`), 32
  at first, and Level 8 plays whole at 64 with a bots' worker per sixteen players (§7, W1–W4). Teams
  of two, Duos, are §8.
- **Sudden Death, no lives** (the user's, 2026-12-05): `elimination.continues` 0. A player who fails
  to seal a castle at a build phase's resolution is out.
- **The cut**: after the opening rounds without one (`graceRounds`, 3 at first: in six Sudden Death
  matches of eight Level 5 bots nobody went out before round 4), each round's resolution leaves at
  most a target of the players who began the round:

  `target = n − max(1, floor(cutShare × n))`, `cutShare` 0.25 at first

  where `n` is the number alive as the round began. If more than the target survive the resolution,
  the lowest-ranked go out until the target is reached; if Sudden Death already took enough, nobody
  is cut. The "at least one" is needed: three players kept at 75%, rounded, stay three for good.

- **No final** (the user's): the cut goes on every round, the last battlefields shrinking to a
  duel, until one player is left, who wins. The length of a game is therefore fixed in advance:

  | Players | Survivors after each cut                       | Rounds | Time at ~54 s a round |
  | ------- | ---------------------------------------------- | ------ | --------------------- |
  | 32      | 24, 18, 14, 11, 9, 7, 6, 5, 4, 3, 2, 1         | 15     | about 14 min          |
  | 64      | 48, 36, 27, 21, 16, 12, 9, 7, 6, 5, 4, 3, 2, 1 | 17     | about 15 min          |

  Doubling the players adds about two rounds. If the last small rounds drag, `cutShare` may grow as
  the field shrinks: a value, not a change of design.

  **Measured in BR2** (bots of Levels 3–8): Sudden Death takes more than the cut, so games are
  shorter than the table — 32 players **10.4–10.9 rounds, 9.3–9.7 minutes of play**, about 18 out
  by failing to seal and 13 by the cut; 64 players 11.8 rounds, 10.6 minutes. **The last small
  rounds do not drag**: from five players left a game ends within about three rounds, sometimes
  with everyone left failing at once.

- **Ranking** is by points over the whole game (one round's gain is too noisy: about 150 a round
  with a deviation of about 90), then the last round's points, then a draw from the seed.
- **Everyone out in the same round**: the winner is whoever of those who began that round has the
  most points, as a versus match everyone went out of is decided (protocol 53).
- **Scoring** is the base game's, ground and guns. Points gained do not depend on a battlefield's
  size: 145, 152 and 150 a round at four, seven and eight players (six Level 5 matches each,
  2026-12-05), so a cut across battlefields of different sizes is fair.
- **No pause** (the user's).
- **Special towers are in the first version** (the user's, 2026-12-06: a core part of the game
  now), behind the table's switch as in versus. **Mutators are left out entirely.**

## 2. Islands and battlefields

- **One island for the whole game**, generated once from the seed (`generateIsland`). A seed is
  rejected only for the island itself, its area or its castles, never for a layout, so the island
  was already the same at every count; BR1 split its making from laying out its copies
  (`stampIslands`), and `generateTerrain` is the two in turn, its maps unchanged.
- **Each player has their own orientation** (the user's): a mirroring (`flipX`, `flipY`), drawn from
  the seed as the game begins and **kept the whole game** (`dealOrientations`, one draw a player
  in player order), so a player's island looks the same on every battlefield. That is what lets the board be swapped unseen under the zoomed-in view (§6.2).
- **A battlefield is a predefined grid of blocks** (the user's): each slot takes a player's island in
  that player's orientation; whether the whole is symmetrical does not matter. `gridPlacements`
  already spaces boxes by their size and `minWaterGapTiles` and carries a flip per placement; here
  the flip comes from the player, not the column (`gridLayout`, `boardTerrain`). A grid for each
  count from 1 (a player's own board) to `battlefieldMax`, 8, in `royale.grids`, the short last row
  centred as today; 3 on a grid too (two above, one below; the ring is a versus pattern).
- **A slot** is drawn from the seed and the round.
- **Moving an island is a block copy** at an offset, since its orientation travels with it.

## 3. Rounds and regrouping

- **A battlefield lives for one combat only** (the user's, 2026-12-06). The build and cannon
  phases are played **in isolation**: each player on a board of their own island alone, an
  ordinary one-player match (the one-player grid exists). Keeping the battlefield through the build
  would save one move a round, but the isolated board is simpler everywhere else: the board holds
  nothing but one's own island, so the client hides nothing (§6.1); a client receives only its own
  island's actions in the build; each player's phases could be staggered on their own (not needed in the end, §5); and a
  bot plans on a board that is only its own island, as its build may read nothing else anyway.
- **The battlefield ends when its last shot has landed**: a shot or a Subwoofer's wave still in
  flight as combat ends lands in the intermission, which waits for it (SPECIAL_TOWERS §2.9). Then
  each island is moved onto its player's own board, and the round's intermission, build, resolution
  and cannon phase run there.
- **Regrouping after the cannon phase**: the resolution has already decided who went out, and the
  cut is made there, so no battlefield carries an eliminated player's rubble. Then the survivors are
  dealt onto `ceil(n / 8)` battlefields whose sizes differ by at most one. A player whose cannon
  phase ended early waits for the others there.
- **Round 1**: castle choice and the opening cannons on each player's own board, then the first
  battlefields, dealt at random.
- **No board ends the game on its own**: a one-player board would declare its player the last
  standing, a battlefield whoever outlasts it. The coordinator alone decides who is out and who
  wins; the boards' own end of match is switched off in the mode.
- **Grouping**, a config switch (`grouping`), measured in BR2 (§7): `random` (always the first
  round), `avoidRepeats` (random without last round's opponents; the expected default, for the
  variance the user wants), `swiss`, `byPoints`.
- **A player's state is moved exactly**, twice a round (battlefield to own board, own board to
  the next battlefield), by one function: the island's walls, rubble, cannons, castles and crown;
  score, the piece schedule, the counts the phases keep, statistics the achievements read; and the
  special towers' (§3.1). Every feature that adds per-player state must add it here too, or it
  desyncs. Players are numbered afresh on each board, and the room tells each connection which
  player it has become, as it does today. **Built in BR2** (`sim/src/royale/move.ts`): `carryOut`
  reads a player's part of a board in their island's own frame — the tiles of its box as it lies,
  every gun and tower, the castles by their place on the island, the freezes and the wall lost for
  the Architects — and `buildBoard` lays carries down on a new board, an ordinary `createMatch` given
  its terrain, at the game's clock. It refuses what it cannot carry whole: a shot or wave in the
  air, a tile of the island owned by another. **Out and back is exact**: a board built from the
  carries of a board the move made is that board hash for hash; against the board the players came
  from, only the guns' numbering differs — a match numbers them as they are placed, every player's
  in turn, a board player by player (`move.test.ts`). The coordinator can check every move so
  (`checkMoves`), and the soaks did (§7).
- **Every board shares the game's clock**: its tick and its round, so a freeze's thaw or a
  phase's end means the same on every board, and nothing carried needs its ticks remapped.
- **A player on their own island waits before the battle** (BR2, in the sim, on a battle
  royale's one-player board only): the intermission before combat never ends there, so a player
  whose cannon phase ended early does not start a battle alone. Every home board ready, the
  survivors are dealt onto battlefields that begin as the last home board's intermission would
  have ended.
- **Who failed and the cut wait for every home board's resolution**: the home boards' build
  phases begin as their battlefield's last shot is down, so a few seconds apart.
- **Determinism**: each board is an ordinary deterministic match; the regrouping is computed from
  the seed and the standings. State hashes are checked per board, as now; the coordinator's
  fingerprint folds in each board's hash as it is taken down (`Royale.hash`).

### 3.1 The special towers' state

Checked against `MatchState` in BR2, and every move of six games of 32 bots with towers carried
whole (§7):

- **On the island**: the towers bought, as guns of their kind and cost with their `barrels`; the
  tower each player brings (`special`), and `specialsBought` and `openingPlacement`.
- **Laid on another's island**: a Frost Cannon's freezes (`frozen`), carried with the island the
  tile is on. A move out of a battlefield comes before the build phase that starts them, so their
  thaw is still pending; with the game's clock shared, nothing needed remapping but the tile.
- **Wall lost to the barrage** (`lostWalls`), for the Architects: carried with its island, though
  the repair has already run and emptied it by the time the move is made.
- **Kept through combat only**: a Lullaby's sleeps end with the battle (`wakeAll`), and a
  Subwoofer's waves are down before the move, so neither is carried.
- **A Haunted Tower's ghosts** (SPECIAL_TOWERS §2.13): carried with the island their tile is on,
  their owner named as the game's player (`ownerGame`), so a ghost finds its owner on whatever
  board it strikes. Walls one takes for an owner on another battlefield wait in the coordinator
  (`credits`, saved with the game) and are added to the owner's count as they are next carried.
- **Not carried: the Drone Tower's aim**, the tile of its owner's last shot, which lay on an
  island not on the next board. The drones wait for the player's first shot there, as at a match's
  start (SPECIAL_TOWERS §2.10).

## 4. The server

- **One room, one coordinator** (as built in BR4): a battle royale room holds the seats and the
  coordinator, which steps every board on the game's one clock; the room runs each board's bots,
  plays each person's moves on their board, and sends each board's commit to its members. A
  `MatchRunner` per board was planned, but the boards must step together for the moves, and a
  runner's pause, recording and campaign cover are all left out here.
- **Dropped, as gameplay does not need it** (the user's): recordings, a match's statistics file,
  pause. **Kept**: the state hash, at 0.14–0.18 ms a battlefield every 30 ticks, since without it a
  desync goes unnoticed.
- **Each battlefield's messages are serialised once** and sent to its members as the same string.
- **The move messages**, twice a round: a whole battlefield's snapshot is 25–28 KB as JSON; the
  terrain is derivable from the seed and the layout, so a message of the layout, each island's
  contents and each player's state is a few KB, and one's own board less. BR4 sends snapshots, the
  terrain left out as every snapshot leaves it: 16 KB a battlefield, 6 KB a home board.
- **A person who drops** is played by a bot after the grace, as today, at the top of the host's
  range (BR4), and comes back by the seat's token (§6.3).
- **A message per subscriber, not per seat**, so spectating can be added without rework (built
  in BR8, protocol 61).

## 5. The bots' load

Measured 2026-12-05, eight bots on one battlefield, two seeds, this machine; a tick is 33 ms:

| Per battlefield of eight            | Level 5                         | Level 8                          |
| ----------------------------------- | ------------------------------- | -------------------------------- |
| Simulation step, any phase          | ≈0 ms (worst 3)                 | the same                         |
| Snapshot as JSON                    | 25 KB, 0.4 ms                   | 28 KB, 0.7 ms                    |
| Terrain                             | 1–2.5 ms                        | the same                         |
| Bots choosing castles, first ticks  | mean 6, worst 14 ms             | mean 15, worst 37 ms             |
| Bots placing cannons, first ticks   | worst 19 ms                     | worst 51 ms                      |
| Bots in combat                      | mean 0.3 ms                     | small                            |
| Bots in the intermission (planning) | mean 1.8 ms, 6% of ticks >10 ms | mean 3.2 ms, 13% of ticks >10 ms |

Only bots matter, in two shapes: **spikes as a phase opens**, every bot choosing its castle or its
first guns at once, and **a plateau in the intermission**, the build phase played out in advance
(ARCHIVE 13zf). With every home board planning on a versus table's budget of its own, the plateau
grew with the bots: 32 took 43–72 ms a tick at the 99th percentile and about 230 at worst (BR2).

**The answer, BR3: one planning budget for all of a game's bots** (`royale.planning`, 4 plans and
16 simulated pieces a tick, against a versus table's 2 and 8). Bots run only on the host and
clients receive their actions, so nothing needs a board's bots reproducible alone; counted in
plans and pieces, never in time, it plays the same on any machine. It bounds the plateau and
spreads the spikes alike — a castle's choice is a plan, so 32 bots choose theirs over eight ticks —
so **staggering was not needed**. Measured 2026-12-06, two games each, one at a time on this
machine, special towers off unless said:

| Bots            | Points a round | Rounds failed | p99   | Worst  | Ticks over 33 ms |
| --------------- | -------------- | ------------- | ----- | ------ | ---------------- |
| 32 × L5, own    | 177            | 6.8%          | 43 ms | 229 ms | 1.42%            |
| 32 × L8, own    | 227            | 10.2%         | 72 ms | 232 ms | 2.51%            |
| 16 × L5         | 176            | 7.5%          | 13 ms | 68 ms  | 0.02%            |
| 16 × L8         | 217            | 7.9%          | 17 ms | 65 ms  | 0.10%            |
| 32 × L5         | 175            | 7.2%          | 14 ms | 43 ms  | 0.01%            |
| 32 × L8         | 181            | 12.4%         | 18 ms | 50 ms  | 0.06%            |
| 32 × L5, towers | 198            | 5.0%          | 15 ms | 98 ms  | 0.05%            |
| 32 × L8, towers | 225            | 10.2%         | 20 ms | 81 ms  | 0.23%            |
| 48 × L5         | 166            | 7.3%          | 16 ms | 50 ms  | 0.03%            |
| 48 × L8         | 180            | 10.9%         | 23 ms | 123 ms | 0.45%            |
| 64 × L5         | 160            | 8.4%          | 20 ms | 117 ms | 0.30%            |
| 64 × L8         | 177            | 11.6%         | 21 ms | 118 ms | 0.40%            |

"Own" is each board on a budget of its own, as BR2; 16 Level 8 bots so played 239 points a round.
**The load hardly grows with the bots**, a fixed budget's purpose; what grows a little is the work
no budget counts, the guns' aim and placing. **Level 5 plays as before; Level 8 loses a tenth to a
quarter of its points**, more as the field grows, its rounds failed 1–2 points more. What Level 8
is short of is pieces searched, not plans (32 bots: 2 plans and 32 pieces 208 points, 8 and 16
189, 4 and 64 227 but 54 ms at the 99th percentile): the work its build phases need, which one
thread has room for only by taking longer.

**Level 8's play is to be had back in BR6** (the user's, 2026-12-06: the weaker Level 8 is accepted
for now, but bots are an important part of the game and many games will be played with substantial
bot support): the same work on more cores — bots of several boards in worker threads, each with a
budget of its own — or another way, such as a longer pause before the build phase to search in.
**Built in BR7** (§7, W1–W4): a bots' worker per sixteen players, threads on the server and nested
Web Workers offline, each on a budget of its own; the longer pause bought nothing measurable.

The network is not a limit: each client receives only its own board's commits, about 30 small
messages a second, as in a versus match.

## 6. The client

### 6.1 Your island alone

In the build and cannon phases the player's board holds their island alone (§3), so there is
nothing to hide: no fog, and no zoom kept close for the purpose. The island is shown fitted to
the screen, as the island zoom (ARCHIVE 16j) fits it. If BR5 finds the zoom on the battlefield
before the swap shows neighbours at the screen's edges, zooming in closer, until only the island
is in view, comes before any fog (the user's, 2026-12-06).

### 6.2 The transition (the user's)

Both ways the same, a swap under a close camera:

- **Into combat**: as the cannon phase ends, the battlefield is prepared out of sight, as a new
  look is primed (`Scene.prime`); the boards are swapped with the camera on the island's new
  position, unseen since the island looks the same, and the camera **zooms out as combat
  begins**: the reveal of the opponents, named by their island banners.
- **Out of combat**: once the last shot lands the camera zooms in on the player's island, the
  islands seeming to drift away, and the battlefield is swapped for the player's own board unseen.

No islands are animated apart.

### 6.3 Standings, lobby, end

- **Standings in the HUD** are the mode's tension, since nobody else is seen while building: one's
  rank among those left and the cut ("6 go out"), a line in the bar, red below the line. Who went
  out, and who goes out, is the leaderboard's between build and cannon phase (§9); the bar's
  line of who went out last went with the users' tests of BR7 (2026-12-07), its last trace in the
  standings' code on 2026-12-09.
- **The lobby** (the user's): the number of players and **a bot level range**, as in a new
  tournament (`levels.min`/`max`), each bot's level drawn uniformly in it; public or private. Find a
  game lists battle royale rooms. As built (BR6, BRT3, BRH1): the archnemesis and the towers too, a
  person's tower, Duos' teams and bot partners, the host's line about keeping the app open, and How
  to play.
- **The end screen**: one's place ("7th of 32") and points; since 2026-12-09 the winners'
  celebration and everyone's results (§12).
- **Offline, against bots** (the user's): the coordinator and every bot on the player's machine,
  the rooms in a Web Worker and the bots in nested workers of their own (BR6, BR7 W4).
- **The player limit of a player's own machine** (2026-12-09, the user's: by its cores, and a Steam
  Deck held to 32), in place of the lower offline limit measured on a Deck that had been planned,
  there being no Deck to measure on. A game hosted on a player's machine — offline, or on the
  desktop app's server, either build — takes as many players as its bots' workers carry at Level
  8's strength, one per sixteen players (§7, W1), counted from the cores less two as the workers
  are: so 16, 32, 48 or 64 (`hostPlayerLimit`, `server/src/royaleBots/driver.ts`) — 32 on this
  machine's four cores, 64 from six. A Steam Deck takes 32 at most (`room.steamDeckMaxPlayers`),
  though it reports eight threads: the app knows one by Steam's `SteamDeck=1` or its board,
  Valve's Jupiter or Galileo (`desktop/src/steamDeck.ts`), and tells its page through the preload,
  which tells the rooms' worker offline. A browser cannot tell a Deck, nor are threads told from
  cores, so a four-core machine with two threads a core is offered 64. A dedicated server (`npm
start`, the image) keeps the config's 64. Below 64 the lobby tells the host why (`royale.hostLimit`).
- **Coming back** (2026-12-09, the user's: as in the other modes). Anyone leaving a game under way
  keeps their seat, played by their bot after the grace (§4), and the room gives it back by the
  seat's token. The menu offers the way back: the host's row of §11.6 (BRH1), extended to guests
  outside Steam, whose room is always on the server their page came from — the page keeps the
  game's code and the seat's token for the tab as it leaves (`royale/hostedRoyale.ts`,
  `keepsLeftRoyale`), the menu asks the server after the game every 5 s and shows "The battle
  royale you left runs on: 9 still in, round 6" and **Back to the game** while it runs. Under Steam a
  guest's way back is Back to the match (§11.8).
- **How to play** (2026-12-09, the user's): a Battle royale tab after the campaign's, six pages of a
  picture and a line each — the goal, building alone and battling together, no lives, the cut,
  Duos, watching once out (`howToPlay.ts`) — opened from the lobby's How to play, which a guest from
  Find a game meets first, and in a game from the pause menu, at the tab; shown only while
  `royale.menuButton` puts the mode in the menu.

## 7. Work packages

- **BR1 — the island once, grids from players' orientations — done** (2026-12-06).
  `generateIsland` and `stampIslands` split from `generateTerrain`, `gridLayout` taking each
  island's mirroring, and `sim/src/royale/battlefield.ts`: `dealOrientations` and `boardTerrain`;
  the mode's config, `config/royale.default.json`, with `menuButton` off. Versus is untouched: the
  printed maps of every pattern (1–8 players, teams of two at 6 and 8; three seeds) and eight bot
  matches' hashes (3 players, teams of two at 6, 8 players with towers) are identical before and
  after.
- **BR2 — the coordinator and moving a player's state, headless — done** (2026-12-06). In `sim`:
  `carryOut` and `buildBoard` (`royale/move.ts`); `ruleset.royale`, a board's marker, under which a
  board never ends the game and a one-player board holds before combat; `createMatch` given a
  terrain. `packages/royale`: the coordinator (`Royale`) and its rules (`cutTarget`, `rank`,
  `group`). The harness, `npx tsx tools/headless/src/royale.ts` (`--players`, `--levels 3-8`,
  `--grouping`, `--specials on`, `--check-moves`, `--out`). Versus is untouched: the eight bot
  matches' hashes of BR1 are identical before and after. Measured, ten games of 32 bots of Levels
  3–8 a grouping rule, six with towers and every move checked, four of 64:

  | Grouping             | Rounds | Minutes | Level against place (Spearman) | Winner the field's top level |
  | -------------------- | ------ | ------- | ------------------------------ | ---------------------------- |
  | random               | 10.4   | 9.3     | −0.59                          | 3 of 10                      |
  | avoidRepeats         | 10.6   | 9.4     | −0.62                          | 5 of 10                      |
  | byPoints             | 10.9   | 9.7     | −0.58                          | 1 of 10                      |
  | swiss                | 10.8   | 9.6     | −0.58                          | 2 of 10                      |
  | avoidRepeats, towers | 11.7   | 10.5    | −0.71                          | 2 of 6                       |
  | avoidRepeats, 64     | 11.8   | 10.6    | −0.58                          | 1 of 4                       |

  **No grouping rule tells skill from luck better than another** at this many games: the
  correlations are alike, and the winners' counts are within their noise. `avoidRepeats` stays the
  default, for variety in whom one meets. Skill tells all the same: Levels 3 and 4 go out first
  (mean place 27–28 and 21–23 of 32), Levels 6–8 last alike (11–13). **The load is BR3's**: with
  every home board planning on its own, the bots of 32 took 51–58 ms a tick at the 99th
  percentile, 200–245 ms at worst, and of 64, 91 and 297 ms — measured three soaks at a time on
  four cores, so high, but far over a tick's 33 ms either way.

- **BR3 — the load — done** (2026-12-06): one planning budget for all of a game's bots,
  `royale.planning`, the harness's default (`--slots board` the old way, `--plans`, `--steps`);
  measured at 16 to 64 bots of Levels 5 and 8, towers off and on (§5). The limits for a room and
  offline are left to BR4 and BR6, on the machines that host them: here the tick is held at about
  20 ms at the 99th percentile at any count to 64.
- **BR4 — the room and the protocol — done** (2026-12-06, protocol 57): `RoyaleRoom`
  (`server/src/royaleRoom.ts`), a class of its own beside the versus `Room`, the two behind one
  interface (`GameRoom`) for the gateway and the manager; reached only by a `create` in the
  `royale` mode, and listed nowhere until BR6. Its lobby (`royaleRoom`): people seated, the host
  setting the players, the bots' levels' range and the towers' switch (`royaleConfigure`) within
  `royale.room` (2 to 64, 32 at first, levels 3–6), the others ready before the start. The start
  fills the table with bots, the people first, and sends each page the game (`royale`: the seed,
  the mode's config, the players, `you`) and the standings. A page is moved by a `board` message —
  the board's members and its snapshot, the terrain laid out from the seed and the members by
  `RoyaleBoards` (`protocol/src/royale.ts`), one message for all its members — and then receives
  only that board's commits, hashed every 30 ticks as a match's; the standings after every round's
  resolutions and at the end. A person's move is played on the board they are on as that board's
  player; a person who drops is played by their bot after the grace, at the top of the host's
  range, and on coming back is sent the game, the standings and their board as it stands. No
  pause, no recording, no rematch. **Measured** (one idle person and 31 bots, two games): the
  room's tick 13–14 ms at the 99th percentile, 41–44 at worst, 0.01% over 33 ms; a home board's
  message 6 KB, a battlefield's 16 KB, a commit under 0.2 KB, the standings 2 KB. The test
  (`royaleRoom.test.ts`) plays a game of six with two people who drop, one coming back in round 2,
  their page's board the server's hash for hash on every tick, both ways through the moves.
- **BR5 — the client — done** (2026-12-06): one match screen for the whole game, its boards
  swapped under it. `Session.royale` (`client/src/royale/royaleSession.ts`) shows the person's
  board and holds the next one until the screen takes it; at the swap the screen measures again
  everything it measured from a board — the islands' places, the controls and the pad (`rebind`),
  the board's effects, the sound's pan, the big timer's spot (`rebindBoard` in `matchScreen.ts`),
  versus calling none of it. **Colours** (the user's, 2026-12-06): the person always the first
  slot, the others the next in seat order (`royale/colours.ts`), so their island looks the same on
  every board; the looks are made again in the new board's colours before it goes in, about 450
  ms, the old board shown meanwhile. **The camera** (`royale/royaleCamera.ts`): onto a battlefield
  the island is held where the own board showed it and the camera pulls out over the island
  zoom's calm pace; at a battle's end it closes on the island until it stands where the own board
  will show it, and only then is the own board swapped in. The island zoom is off in the mode, the
  own board being the island. **Standings** below the bar (`royale/royaleHud.ts`): the rank among
  those left, the cut after this round, red below the line, who went out last; **the end** in
  place of a match's summary, one's place and points and the way back; no watching strip. **A
  battle royale against bots on this computer** (`royale/localRoyale.ts`, pulled forward from
  BR6): the coordinator and every bot on the page's thread, `?royale=1&players=16&levels=3-6`
  (`&specials=1`), not in the menu. Watched at 8 and 16 players, the autopilot playing into round
  3: the swaps both ways, the colours and the close-in as designed; a swap is taken some 13 ticks
  after the board is ready, over 100 before its build phase opens. At three times speed the
  autopilot lost its first round, the swap's real time being the same. Online play of it (a room's
  `board` messages through `RoyaleBoards`) is BR6's, with the lobby.
  **The swaps made smooth** (the user's first test, 2026-12-06: the freeze at every swap broke
  the game's flow, and the cut round the island showed). Measured, the freeze was the looks made
  again in the new board's colours in one frame, 190–260 ms, its terrain and walls drawn whole,
  10–40 ms, and offline the bots all beginning their build plans after a swap home, 30–90 ms a
  frame for a second. Now **the next board is known ahead**: the coordinator decides the next
  battlefields as the round before is resolved, the standings final then, rather than as combat
  begins — the same draw, every game hash for hash as before (`Royale.nextBattlefields`, and
  `preview`, a board laid out with nothing on it). The page makes the next board's looks a frame's
  share at a time — the theme, the terrain drawn at the fit it will have and rendered once
  (`Scene.prepareSpare`) — through the cannon phase for a battlefield and through the battle for
  home, puts them in at the swap at once (`useSpare`; the looks the old way if they are not ready)
  and throws the old away a frame at a time after. A swap's frame went from 230–420 ms to 44–66 ms,
  most of it the first render of the new board's walls; the terrain's pieces while the looks are
  made are 15–60 ms, as a random look's are in versus. Left: the offline bots' planning after a swap
  home, for their workers (BR6). **A veil** (`Scene.setVeil`): the look's sea over everything but
  the player's island's box, faded in as the camera closes on the island at a battle's end, lifted
  off the own board's sea after the swap, and laid over a new battlefield, lifting as the camera
  pulls out, so the neighbours fade out and in rather than cut.
  **The preparation pause** (the user's idea, 2026-12-06): the looks made a little each frame still
  cost 15–60 ms frames in the cannon phase and the battle, where they are felt. Now a pause of
  `royale.swapPauseMs` (1.5 s to begin with) is added by the coordinator to the intermission before
  each battle and before each build phase — the same on every board, on the game's clock — and the
  page makes the next board's looks only in still moments, in one go: on its own board as its cannon
  phase ends, under a callout naming the opponents, and at a battle's end with the camera closed on
  the island under the full veil, "Back to your island" called out after. The battlefield goes in
  as late as lets the camera pull out before "Fire!" (`art.camera.royaleZoomMs`, 1.5 s, quicker
  than the island zoom's 3 s, which left no room for the pause). Watched at 16 players: no frame
  over 34 ms in a cannon phase, a build phase or a battle; the stalls, 250–370 ms, fall on the still
  island or under the veil, the callout the page's own and moving through them; offline the bots'
  plans after a swap home still give 150–300 ms frames before the "Rebuild" banner, for BR6's
  workers. A game of 32 bots is about half a minute longer: 9.7 minutes on average, 3 games.
- **BR6 — lobby, menu and offline.** The lobby's settings, Find a game, a battle royale against
  bots on one's own machine — its driver built in BR5, its bots to move into workers — and the
  online page, a room's boards through `RoyaleBoards`, the room sending each page its next board
  as it is decided (`nextBattlefields`) for its looks to be made ahead.
  **Built so far** (2026-12-06): protocol 58, the standings carrying the next battlefields; one
  client for both (`client/src/royale/royaleClient.ts`), the person's board from its snapshot and
  commits, a board moved onto played ahead until the screen takes it; **offline is the server's own
  gateway and rooms in a Web Worker** (`royale/roomWorker.ts`, `workerDial.ts`), so the page plays
  a battle royale on this computer exactly as online and the coordinator and bots think off its
  thread — the in-page driver of BR5 retired. `?royale=1` on this computer, `?royale=host` on the
  server the page came from. Watched at 16 players: the frames of 150–300 ms after a swap home were
  the dev autopilot's bot, planning on the page with no budget, not the game's bots; without it, one
  frame of about 120 ms after the swap. **The lobby** (2026-12-07, protocol 59;
  `royale/royaleLobby.ts`), in the tournament setup's own controls (the user's: reuse the menus):
  the players, the bots' levels' range, **an archnemesis** as a tournament's — one bot a level
  above the range's top under the host's name for him, the range's top kept a level below the last,
  marked in the standings by his rank or his going out — and the towers; the people seated, the
  guests' Ready, the host's Start. One lobby for a room on the server and one in this computer's
  worker: the menu's entry (`#battle-royale`, behind `royale.menuButton`; `?royale=menu` meanwhile)
  tries the server first, as Play does. A guest's join by a code or Find a game goes through the
  versus lobby, which hands the connection over as the room turns out a battle royale's
  (`royaleRoom`). Find a game lists the rooms, marked, only while the mode is in the menu. Played
  with a host and a guest against the server: joined by the code, ready, begun, each on their own
  board. The host's table is remembered for their next. **BR6 done** (2026-12-07); the bots'
  strength moved to BR7 (the user's), with the hiccups it shares a cause with.
- **BR7 — smoother swaps and transitions** (the user's, 2026-12-06: much better, but still
  unpolished and clunky). The hiccups that are left hidden in ways that look professional, after
  BR6 so that the offline bots are off the page's thread and only the drawing is left. Ways to
  investigate, each measured and watched before it is kept:
  - **A transition the page's compositor plays**, which a busy main thread cannot stall: the canvas
    caught as a picture as the move begins, laid over it in HTML and animated by CSS — blur, zoom,
    a vignette, a style's own sweep, as the banners' wipes are each style's — while the work is
    done under it, then faded into the live board.
  - **Less work at a swap**: the own board's looks kept alive through the battle rather than made
    again, its colours being the same every round; a look's colours changed without making the
    look again, where a style allows it; the terrain of a battlefield cut into finer pieces than a
    versus board's eight strips.
  - **The work where it is not seen**: in the browser's idle time, and spread through the whole
    pause rather than in one go, now that the pause is there.
  - **Sound**: a sting or a sweep over the move, and the music carried across it unbroken.
  - **The pause as a moment of its own**: the standings, the cut line and the next opponents
    presented in it, so that it reads as the game's beat rather than a wait.
  - **Measured on the slowest machine at hand** — there is no Steam Deck to test on (the user's,
    2026-12-07) — with a target for the longest frame seen and the pause's length set from it.
  - **The bots' strength back** (moved from BR6, the user's, 2026-12-07): their planning on more
    cores — worker threads on the server, several workers offline, each with a budget of its own —
    or another way, so Level 8 plays as in versus at the counts a room allows (§5); bots will fill
    many of these games.

  **Built so far** (2026-12-07): **the held board** (`royale/freezeFrame.ts`) — the canvas copied
  right after a render into a canvas of the page's own over it, pushed in slowly by a CSS animation
  the compositor plays, while the next board's looks are made in the pause and while a board is
  swapped in, and dissolved into the live board once it has been drawn again under it: a stall
  shows as a still moment moving, not the screen stopping. **The veil in the island's shape**: its
  hole the island's land grown by a tile, in runs along the rows, and its edge feathered by a blur
  at half resolution, only while it is up — the box's square corners of sea had stood out against
  its plain colour. **A sweep of filtered noise** (`Audio.sweep`), made in Web Audio rather than
  from a file and scheduled on the audio thread, so a stall does not break it: rising as the camera
  pulls out onto a battlefield, falling as it closes in on the island. **Banners over the islands**
  (the users' test, 2026-12-07, in place of a card in the pause listing whom the battle brings,
  with the cut and who went out, which was hard to take in as the players changed every round):
  as a battlefield comes in, each island carries its player's name in their colour there, their
  rank among those still in — none while everyone's points are still alike — and a person's, a
  bot's or the archnemesis's mark, the person's own island too; they move with their islands
  through the pull out, hold under "Fire!" and fade in a quarter second as the battle begins
  (`royale/royaleTags.ts`, `BoardLabels.showRoyaleTags`). Their time is the battle's lead and
  "Fire!" banner, 5.5 s; a longer showing would come from a battle royale's own banner time. **From the user's test of these** (2026-12-07): a board brings no banner for
  a phase that does not begin on it — the own board's "Fire!" had crossed early under the close
  camera, been cut off by the swap and come again on the battlefield; the battlefield's "Rebuild"
  likewise. **An island the same on every board**: the styles' decoration reads each island's tiles
  in the island's own frame on a battle royale's board (`useHashFrame`, `royale/hashFrame.ts`) —
  the island's place and its player rather than its place on the board, the same wherever it is
  laid since its mirroring is the game's — so its trees and fields stay; and each gun's aim is kept
  by its place on its island (`carryGunAims`), so the guns no longer snap round at every swap, as
  the looks and the guns' numbers are new on every board. Versus reads tiles where they are, as
  ever. Measured offline at 32 players over 80 s: six gaps of 77–467 ms in the moves arriving from
  the rooms' worker. **The user's decisions on what is left** (2026-12-07): no playout delay — every phase as fast
  and snappy as can be; no finer terrain pieces — too much effort for little gain; the bots'
  strength last, in a session of its own, where the host supports it. **The own board's looks kept
  through a battle** (`Scene.useSpare`'s `park`): its colours are the same every round, so its
  looks are set aside as the battlefield's go in, their terrain drawn at its fit, and taken back
  at the swap home, only the island's walls and ground drawn again; a look's guns' aims start
  afresh on a board new to it (`GunAims`). A swap's work went to 1–9 ms either way, the swap
  home's from about 250. **A battle begun as every page is ready** (protocol 60): a page says so
  once it has made its battlefield's looks in the pause on its own board (`royaleReady`), and the
  room forms the battlefields as soon as every person still in has, the bots always ready — no
  fixed pause set for the slowest machine; one that does not say so is waited for
  `royale.battle.readyWaitMs` (5 s) at most, and `leadMs` (1.5 s) is kept before "Fire!" for the
  camera's pull out. The pause before a build phase is `homePauseMs` (1.5 s), for the close in and
  the veil's lifting. Left: the bots' strength.

  **The bots' strength** (2026-12-07). **The pause buys nothing measurable**: all bots Level 8,
  three games of 32 each, 205 points a player a round with no pause before the build, 188 with
  1.5 s, 214 with 5 s, rounds failed 9.7–11.2% — noise, no trend (`--home-pause` in the harness).
  What Level 8 lacks is pieces searched a tick, not time (§5: 64 pieces a tick gave 227 points, a
  budget per board's strength). So **more cores, each with a budget of its own**, as designed for
  the next session:
  - **Replicas in lockstep**: each bots' worker holds the whole game, a `Royale` of its own from
    the same seed and entrants — every board stepped, as a page steps its one — and thinks only for
    the bots of its boards, by board id among the workers. The room keeps the authoritative game.
  - **One round trip a tick**: the room sends every worker the tick's applied actions by board —
    the other workers' bots' and the people's — with whether it formed the battlefields that tick
    (`mayRegroup`'s answer, which the replicas take rather than ask); each worker applies what is
    not its own, steps, thinks for its boards on its own `PlanningSlots` (4 plans and 16 pieces
    each) and answers with its bots' actions, applied in turn order on the replica as
    `takeBotTurns` does, so the room applies them in the same order on its board. Four workers give
    the 64 pieces a tick that measured Level 8's strength, at one core's time each.
  - **Checked and fallen back**: the replicas' boards' hashes sent now and then; a worker out of
    step, slow past a tick, or failing has its boards' bots taken back onto the room's thread.
  - **Where the host supports it**: Node's `worker_threads` on the server, as many as its cores
    allow less one; Web Workers from the rooms' worker offline, nested, where the browser has
    them; one thread as today otherwise.

  **W1, the workers measured without threads** (2026-12-07): the harness's `--slots workers:K`
  splits the boards among K workers as the pool will (`BoardAssignment`: a new board to the worker
  holding fewest, kept there until taken down), each with a budget of its own, and times the
  busiest worker's share of each tick. All bots Level 8, one at a time on this machine (4 cores):

  | Bots, planning                  | Points a round | Rounds failed | Busiest p99 | Worst  |
  | ------------------------------- | -------------- | ------------- | ----------- | ------ |
  | 32, one budget (today), 4 games | 195            | 10.9%         | 19.5 ms     | 68 ms  |
  | 32, 2 workers                   | 235            | 10.6%         | 21.3 ms     | 70 ms  |
  | 32, 3 workers                   | 230            | 11.0%         | 23.5 ms     | 119 ms |
  | 32, 4 workers                   | 233            | 11.6%         | 21.2 ms     | 76 ms  |
  | 32, 2 workers of 32 pieces      | 233            | 11.6%         | 31.3 ms     | 113 ms |
  | 32, a budget per board          | 233            | 11.6%         | 73.7 ms     | 297 ms |
  | 64, one budget (today), 2 games | 185            | 11.6%         | 21.8 ms     | 86 ms  |
  | 64, 2 workers                   | 201            | 12.4%         | 23.0 ms     | 68 ms  |
  | 64, 4 workers                   | 237            | 10.9%         | 26.9 ms     | 143 ms |
  | 64, a budget per board          | 241            | 11.0%         | 153.9 ms    | 431 ms |

  Each worker at today's 4 plans and 16 pieces is about as busy as the room's one thread now, and
  **Level 8's play comes back whole once there is a worker for every sixteen or so players**: at 32,
  4 workers, 2 of twice the budget and a budget per board played the very same games, past need;
  at 64, 2 workers are short and 4 are whole. So the pool is to have **one worker per sixteen
  players, rounded up, as many as the host's spare cores allow** — on this machine 3 on the server,
  2 offline beside the page and the rooms' worker, short only above 32 players.

  **W2, the pool's core** (2026-12-07, `server/src/royaleBots/`): the room speaks to its bots
  through one interface (`RoyaleBots`): on its own thread (`LocalBots`, one budget as before, or
  K as the harness's split) or in a pool of workers (`PooledBots`). **A worker follows only its
  boards**, as a page follows its one, rather than holding the whole game: each board's snapshot
  as it is dealt (`RoyaleBoards`), then what the room applied on it after the bots, applied and
  stepped (`RoyaleBotWorker`), so the coordinator, the regrouping and the pages' readiness stay
  on the room. Its answer for a tick is sent as the tick before is stepped, so it thinks while
  the room waits; a tick waits for every answer. Whom the bots play is fixed for the next tick
  as one is stepped, the grace counted down there. A worker failing, its hashes (every 30 ticks)
  not the room's, or an action of its refused, has its boards' bots taken onto the room's thread
  from the next tick, new bots on the room's budget. Checked: two workers in this thread
  (`inProcessTransport`, every message structured-cloned) take the very actions on every tick of
  two rounds of eight bots that the room's thread does on the same split — boards formed, split
  and taken down — and the room's whole game, people dropping and coming back, plays with them.

  **W3, the threads on the server** (2026-12-07): Node `worker_threads` (`royaleBots/nodeWorker.ts`,
  bundled beside `main.js` as `royaleBotWorker.js` by the server's and the desktop app's builds,
  kept out of the app's archive, `asarUnpack`), given to every battle royale room by the server
  (`nodeBotWorkers`): `royale.workers.playersPerWorker` (16) players a worker, rounded up, at most
  `max` (4) and the cores less two — the room's thread and the host's page, who mostly plays on
  the same machine; so 2 on this machine. A worker not answering in `waitMs` (500 ms), or
  `startWaitMs` (10 s) for its first answer while it loads, has its boards taken onto the room's
  thread, logged; an abandoned room retired by the server ends its threads. The harness's
  `--slots threads:K` plays through the real pool, all bots Level 8, one at a time on this
  machine:

  | Bots, threads | Points a round | Room's own thread p99 | Its worst | Wait for workers p99 |
  | ------------- | -------------- | --------------------- | --------- | -------------------- |
  | 32, 2         | 235            | 0.7 ms                | 20 ms     | 26 ms                |
  | 64, 3         | 220            | 1.4 ms                | 23 ms     | 35 ms                |
  | 64, 4         | 237            | 1.6 ms                | 25 ms     | 41 ms                |

  The same games as W1's `workers:K`, hash for hash (32 on 2, 64 on 4); no worker failed; the
  room's own thread, the new boards' snapshots among it, is nearly idle. The waits are a worker's
  thinking, which in a room falls between its ticks; the worst, about 1.2 s, is each game's first
  tick, the threads loading their code. The bundled server, a room of 32 on it over a socket:
  two threads more while it played, no failure logged.

  **W4, offline** (2026-12-07): the rooms' worker on this computer starts the bots' workers as
  Web Workers of its own, nested (`royale/botWorkers.ts`, `royaleBotWorker.ts`), by the same rule
  with the cores less two — the page's thread and the rooms' worker; so 2 here, Level 8 whole to
  32 players offline; none where a worker cannot start one, every bot then in the rooms' worker
  as before. Vite bundles the nested worker beside the rooms'. Watched from the built client,
  32 Level 8 bots, 90 s into the first round's rebuild, twice each way on this machine: both
  workers started and nothing failed; the page's frames alike with and without them, 16.7 ms at
  the median and 11–18 frames over 50 ms, the swaps' stalls of before. The Pixi warnings of
  textures destroyed while bound (18 in each run) come with or without them.

- **BR8 — the users' play.** **The first test** (2026-12-07, `npm start`, `?royale=menu`), its
  three findings built: **each person's tower in the lobby** — the seats show it where the host
  plays towers, as a versus lobby's do, one's own a button opening the tower menu, and every page
  sends its tower as it joins (a guest's had never been sent, so a guest played without one).
  **The looks and their music under Random** — a look made for the next board was made in the
  styles of the moment, the rotation's own next look thrown away at every swap, and the music
  chosen by the board being left: now the round's looks are chosen as a versus match's are, at
  each resolution (the user's choice of the two ways: at the banners, as the other modes, rather
  than at every swap), and each board made with them — a battlefield with the build look shown
  until "Fire!" and the combat look it brings, home with the battle's and the next build look —
  the music asking the style a look will have as it next comes; the own board's looks kept through
  a battle only while nothing is random. Watched over seven rounds: every battle's music and every
  build's its look's. **The music from the first pause**: a battle royale's own boards open in a
  pause naming no phase, so the music waited for castle selection; it starts with the board now.
  **Spectating** (the user's, 2026-12-07; protocol 61), designed and built in one go:
  - **From a player's side.** A person who is out watches a player still in exactly as that
    player sees the game: their island while building, their battlefield in battle, the same
    camera moves between them, the board's sounds, the watched island in the first colour. The
    room sends the watched player's board as it stands at once (`follow`), then its commits and
    every board that player is moved onto, as though the spectator were one of its members
    (`RoyaleRoom.sendTo`); nobody else is sent anything, and nobody waits for a spectator's page
    before a battle (`mayRegroup` already left out those out). A rejoin brings the watched board.
  - **Changed at any time.** A change of whom is watched is swapped in at once, in any phase,
    under the held picture, the camera cut rather than moved (`pendingCut`, `RoyaleCamera.cutTo`);
    a change made while the looks are being made is swapped next frame, for the board that waits.
  - **Whom first** (the user's): the leading person still in, then the archnemesis, then the
    leader (`firstToFollow`, `royale/spectating.ts`); the same as the one watched goes out. With
    teams, a teammate still in first, people before bots.
  - **The strip** in place of the end card while the game goes on (`RoyaleHud`), versus's watching
    strip's place and skin: one's place and points, whom one watches with the players before and
    after (‹ ›) and, on a click of the name, every one still in to choose from, and Back to menu.
    The controls are let go (nothing for the mouse or a pad to do on another's board), and the
    pause menu was already hidden once out, so the strip is the way out. The end card comes back
    as the game ends.
  - **Leaving.** Anyone but the host goes at once. The host, while other people are still in,
    is told so on the strip, and Back to menu asks first: the game runs on while Bollfort is open,
    and closing it ends it for them. Only people still in count (the user's): those out and
    watching lose only their view. Once nobody else is in, the host leaves without a word. The
    room keeps running after the host leaves to the menu, as it did (the user's), until the host's
    app quits — and the app's own warning on quitting counts the same people (`playing`, which
    counted every connected seat before).
  - Tested: the room's spectator replays every board of the watched player exactly through the
    moves, and nothing reaches anyone else (`royaleRoom.test.ts`); a page out, switched every 200
    frames and as the watched go out, hash for hash with the room to the game's end
    (`royaleClient.test.ts`); the order of whom first (`spectating.test.ts`).
  - **Its first play** (the user's, 2026-12-07): a crash while spectating, Pixi reading the
    `alphaMode` of a destroyed texture, came from the Chess supporter style, not the spectating:
    it made its wood patterns again at every change of tile size, destroying the old, and a swap
    draws a look at two sizes — the next board's terrain ahead, the islands at the size still
    shown — so the terrain was left filled with destroyed textures. Reproduced once in two offline
    games under Chess, before anyone was out; Chess and the four styles that did the same
    (Skyislands, Steampunk, Volcano, Manuscript) and Subway keep their patterns by size now
    (`SizedPatterns`), and passed some 120 switches each, every other style too without it. And
    the pause before a battle showed the end card over the strip until the standings next
    changed: it is given whom one watches too.

## 8. Duos

Teams of two, designed with the user on 2026-12-07 and **approved**; built, BRT1–BRT3 (§8.5), BRT4
the users' play.
Teams of three or four would leave a battlefield of eight one team against another; pairs still
put four teams together in many ways. Solo stays as it is, hash for hash.

### 8.1 The rules

- **Solo or Duos**, chosen as the game is set up and fixed for the room's whole life (§8.3).
- **A team is two players**; a person without a person beside them is given a bot at the top of
  the level range, the archnemesis a bot partner at the top of the range as in a tournament.
- **A partner who fails to seal is out alone**, as a versus team member with the pool empty
  (`teamOutTogether` false, protocol 55); the other plays on. **Out is out**: an out partner only
  watches, as in every other mode (the user's) — never builds for the other.
- **The out partner's island goes with the team**, its rubble on every board the team is laid on
  — the duo's board and each battlefield — until both are out; then the team is laid nowhere, as a
  player out in Solo.
- **Team points, whole teams cut** (the user's, 2026-12-07): a team ranks by the sum of its
  members' points over the game, **the out partner's banked points kept**, as a versus team's score
  is counted; then the last round's, then a draw. So losing a partner costs half the income from
  then on, not the team at once. Individual points would cut one of a healthy pair and turn duos
  into a free-for-all with partners; living members' points only would cut a team as its partner
  falls; an average would make a partner's loss free. **The cut counts teams**: `cutTarget` of the
  teams who began the round, lowest teams out whole. Sudden Death takes a team only when both
  have failed, so the cut does more of the work than in Solo.
- **Winning**: the last team with anyone in; everyone out in the same round, the best of the teams
  who began it. Both members take the team's place.

### 8.2 The boards

- **The duo's board in place of one's own**: the build and cannon phases on a board of the two
  islands side by side (the user's: to see one's partner and help them build), the build still
  isolated, a team at a time. A person may build wall on their partner's island
  (`crossIslandBuild`, as versus); bots build on their own.
- **The pair keeps its shape on every board**: the swap is unseen only because the camera holds
  what the own board showed, so the partners sit side by side, at the same spacing, on every
  battlefield too. Duos have grids of their own of horizontal pairs, `royale.duos.grids`: 2 across
  for the duo's board; 4 as 2 × 2, a team a row; 6 as 4 across and 2 centred below; 8 as 4 × 2.
  Islands are spaced evenly along a row, so a pair's offset is the same everywhere.
- **Battlefields are dealt in teams**: at most `battlefieldMax / 2` teams, at least two, the
  counts differing by one at most; `avoidRepeats` keeps apart the teams that met; the slots are
  drawn a team at a time, a team's members in their order.

### 8.3 The game's setup

- **One menu button, then a small panel** (the user's): Battle Royale asks Solo or Duos — two large
  choices, each a line saying what it is, and Back — and the lobby opens in that mode, fixed for
  the room's life; to change it, leave and set up again. The last choice is marked next time. A
  guest joining by a code or Find a game never sees the panel, so Find a game's list and the
  lobby's head name the mode ("Battle Royale · Duos"). The host's remembered table is kept per mode.
  `?royale=menu&duos=1` and `?royale=1&duos=1&players=16` skip the panel.
- **The lobby in Duos**: players in steps of two, 4 to 64. Teams formed freely: each team with a
  person in it a row of two slots, framed as one card under its letter with a plus between the
  partners, teams farther apart than partners and one's own framed in the accent (the users' test,
  2026-12-14: bare slots spaced alike across and down were read as columns); a click on a free slot moves one there, joining that team, a
  click on an empty row leaves one's team. Teams of bots alone are not listed, a line counting
  them. **Bot partners named and their towers chosen** (the user's, 2026-12-08; protocol 63), as a
  tournament's teammates: the place beside a person alone is their partner's name, a name from
  the tournament's pool at first, and where towers are played its tower button, Random until
  chosen (`royalePartner`); kept for their next game. Its level stays the range's top.

### 8.4 The client

The duo's board fitted to both islands, the veil's hole round both, the camera holding the pair
through a swap; colours by `teamFamilies`, one's own team's family first; the standings, island
banners and end screen by team ("3rd of 16 teams"). An out partner stays on the team's boards, so
they watch their partner's side without spectating until both are out; spectating then as Solo.

**Going out said** (the users' test, 2026-12-08: the team's going out came with no word, the view
cutting at once to another player). Out — one's team in duos — the last board was held
`art.camera.royaleOutMs` (4 s) under the end card before spectating began, the card saying why:
cut, one's castle fallen, and in duos the team cut or its last castle fallen, one's own, the
partner's or both (`final.why`); its Watch button goes at once. A partner going out alone is
called out to both: "Your partner is out — fight on for the team", "You're out — watching your
partner" (`partnerNotice`). Solo's going out has the same card.

**Going out seen** (the users' test, 2026-12-14: thrown straight into spectating). The 4 s hold
began at the standings' release, under the leaderboard, which stays up through the cannon phase's
banner (§9.7) and covers the card: both ended together, and the view cut away unexplained. Now
the end card waits until the leaderboard is gone and **stays until Watch or Back is pressed**
(`royaleOutMs` removed); the leaderboard itself says it in red under the rows from the strike,
"You're out — 9th of 32", "Your team is out — 9th of 16 teams" (`Leaderboard.yourOut`), kept
after the fold takes the row away; and versus's elimination sting plays with it
(`MatchAudio.royaleOut`) — a battle royale's boards eliminate nobody themselves, so it is heard
once.

**The end card reached** (the users' report, 2026-12-23: a duo out together was left under the
leaderboard with no button, Esc closed to a player out). The room takes the board of those out down
at the release and sends no more of it, so the leaderboard, which goes a banner after the release by
the board's clock, never went, in Solo as in duos. That clock now runs on by the page's time once
the board is taken down (`RoyaleClient.clock`), and no later round's leaderboard covers the card.

### 8.5 Work packages

- **BRT1 — headless**: teams in the coordinator and its rules — the duo's boards, grouping in
  teams, team points and the cut, places and the winner — the duo grids, and the harness's
  `--duos`. Measured: a game's length, how often a lone survivor's team wins, every move checked;
  versus and Solo hashes the same before and after.
  **Done** (2026-12-07). `Royale` plays teams (`RoyaleEntrant.team`, `RoyaleTeam`, `winningTeam`):
  a home board a team's, its two seats a board's team; battlefields dealt by `group` over teams,
  `battlefieldMax / 2` a battlefield, `met` by team; `resolve` reads every seat, a partner who
  failed out alone (`playerOut`), a team out whole and placed (`teamOut`), the cut and the end by
  `standings`, the members' points summed. In `sim`, `buildBoard` takes each seat's team and the
  duo grids (`royale.duos.grids`, validated: a grid for every even count, even columns, and
  `battlefieldMax` 6 or more, as two teams a battlefield deal three as two and one, a battlefield
  of one team that never begins); and a royale board holds before combat while it is **one
  team's**, not one player's — the same for Solo. **Solo is unchanged**: Solo is a team a player,
  and five bot games (16 of Levels 3–6, 12 of 4–7 with towers, every move checked) gave the same
  hashes before and after. Tests: the duo grids' pairs at their own board's spacing at every count
  (`battlefield.test.ts`), and a game of four duos, one of each a Level 1 so a partner goes out
  alone, every move checked — pairs side by side on every board, an out partner seated with the
  team and unplaced until it is out, places by team (`royale.test.ts`). **Measured**, 32 bots of
  Levels 3–8 in duos (`--duos`):

  | Games              | Rounds | Minutes | Out by failing / cut | Team level against place | Points a round |
  | ------------------ | ------ | ------- | -------------------- | ------------------------ | -------------- |
  | 6                  | 10.5   | 10.0    | 15.5 / 15.7          | −0.56                    | 169            |
  | 3, towers, checked | 10.7   | 10.1    | 11.3 / 19.7          | −0.80                    | 192            |

  As long as Solo's game of 32 (§1: 10.4–10.9 rounds). **Every winning team, nine of nine, had
  lost a member**, and 4–8 teams a game played on alone: in three of the six the partner fell in
  the last round or two, among the last teams, every one of them short by then; in the other three
  the winners played alone from round 6 or 7 among six to nine teams and outlasted whole ones. A
  partner's banked points carry the survivor a long way — half the income from then on, as
  intended, not the team at once; whether it should cost more is for the users' play.

- **BRT2 — the room and protocol — done** (2026-12-07, protocol 62): `create`'s `duos`, fixed for
  the room (`RoyaleRoom.duos`); each lobby seat's `team`, a newcomer in a team of their own while
  one is free of people, else beside the first alone; `royaleTeam` to sit beside someone or to go
  alone, the people's teams numbered from 0 in order (`compactTeams`); the players in whole teams,
  4 at the least, never fewer than the people's teams need; the listing's `teamSize` 2 and
  `royale.duos`. At the start a person alone is given the next bot at the range's top, the bots
  left pair off, the archnemesis last with a partner at the top, never a person's; the game's
  `royale` names each player's team, and `RoyaleBoards` lays a board's seats out in their teams on
  the duo grids. A partner out alone may not `follow` anyone while the team is in: they are still
  a member of its boards, and watch them. Tested (`royaleRoom.test.ts`): the lobby's teams, the
  listing and the pairing with the archnemesis, and two people as one team, one going out in round
  1 and replaying the team's boards hash for hash as long as the other is in.
- **BRT3 — the client — done** (2026-12-07): the menu's panel (`royale/modeChoice.ts`, the last
  choice the main button); the lobby's team rows, a free place a button to sit in, "A team of my
  own", the bot teams counted, the title "Battle royale · Duos", the host's table kept per mode;
  Find a game marks Duos. The page's `out` is its team's (`RoyaleClient.out`): a partner out alone
  plays on as a member of the team's boards, the end card and spectating only once both are out.
  The own board's box, the camera's hold and the veil's hole are the pair's (`RoyaleSession.team`,
  `teamBox`); the next home board is the team's. **Colours by team** (`boardPalette`): versus's
  team families, the person's team the first family on every board, so the pair looks the same
  throughout. The standings by team (`standingsFor`): rank, cut and place of teams, an out partner's
  points kept, who went out named as a pair, "Your team's place". Versus's "Team A" tags and the
  bar's team letters left out in the mode, a board's letters changing with every battle (`body.royale`).
  Watched offline at 8 players (`?royale=1&duos=1&players=8`, autopilot): the panel, the lobby, the
  duo's board, a battlefield of four pairs, and home again.
- **BRT4 — the users' play.**

## 9. The standings between build and cannon phase

Designed with the user on 2026-12-08 and **approved**; **built** 2026-12-08 (BRL1–BRL3, §9.5), its
open questions settled with the user then (§9.6), the users' first two plays' changes made (§9.7,
§9.8). Players barely
see the standings: how many are left, who went out, how many go out this round. So after every
build phase, the moment players lose their lives, an animated leaderboard: each player's points
and what the round added, places changing, and the cut line — and only then do those below it, and
those whose castle fell, lose. Timed throughout, never waiting for anyone's input.

### 9.1 Why the server must change

- **Resolutions are a few seconds apart today**: a home board's build phase begins as its own
  battlefield's last shot lands, so the boards resolve one after another, and a board resolved
  early goes on into its intermission and cannon phase alone.
- **The cut is made as the last board resolves** (`Royale.resolve`): the failed and the cut are
  marked out and their boards taken down in the same tick, the standings sent then, and the page
  shows the out card at once.
- **So no moment exists where everyone stands between the phases with the standings final.** The
  leaderboard is that moment, after the build phase (the user's: lives are lost between build and
  cannon phase, and that is when it must be explained — never in the pause before a battle, where
  those cut would have placed cannons for nothing).

### 9.2 The rules of the moment

- **Every home board holds after its resolution** until every board has resolved, then all are
  released together after the leaderboard's time: one moment for everyone, as a battle begins.
- **The cut and who failed are decided at the last resolution, as now**, the standings final then
  and the next battlefields drawn from them (`planNext`), so nothing of the draw changes. What waits
  is their **taking effect**: the boards of those out are kept through the leaderboard and taken
  down at the release; their end card waits for it too. Those whose castle fell are already
  eliminated by their board's sim and see "Knocked out" on their island at the resolution, as now.
- **Timing** (`royale.standings` in `config/royale.default.json`, values to be tried, the user's):
  `leadMs` 1000 — after the last resolution, so one's own island's moment (the seal, the points
  popping up, a knock-out) is seen before the board is covered; `showMs` 7500 in a cut round;
  `graceShowMs` 5000 in the rounds before the first cut, a version with no cut of its own, the
  first cut's line shown coming (6500 and 3000 until the users' first play, 2026-12-08, BRL4). The release is `leadMs + showMs` after the last resolution. The animation's own steps are
  the client's (`art`), checked by the bundle's validation to fit within `showMs`.
- **The cost**: about 7.5 s a cut round and 4 s a grace round, roughly a minute on a 10-minute game of
  32 — measured by the harness before the client is built (§9.5, BRL1).

### 9.3 The server

- **The hold, in the sim** (`match.ts`, beside the existing hold before combat): on a battle royale's
  home board (one team's, `ruleset.royale`), the intermission that follows a resolution never ends
  by itself — whether it leads to the cannon phase or, with no cannons to place, to combat. Held
  boards carry a marker in their state, hashed and in the snapshot, so a page joining mid-hold lays
  out the same board. A battlefield never holds there.
- **The release, as an action**: the coordinator cannot set a board's clock behind its pages'
  backs — pages replay a board from its actions, and would fall out of step. So a coordinator-only
  action, `royale_release` with the tick the intermission ends, applied by the room to every home
  board at the last resolution and sent in that tick's commit like any action. A page never sends
  it: the room refuses it from a person (as must a versus `Room`), and the sim ignores it anywhere
  but a held royale board. `Royale.step` returns the actions it wants applied, by board, for the
  room to apply before the next step — the order the room already uses for bots' and people's.
- **The deferred take-down**: `teamOut` and `playerOut` mark players out at the resolution, as
  now, but the taking down of boards is queued for the release tick; `seatOf`, the standings and
  spectating read the marks, a board's members stay on it until then.
- **The standings** gain `release`: the tick the outs take effect, null between. Sent at the last
  resolution as now, so the leaderboard begins on receipt; nothing more is sent at the release.
- **Bots' workers and offline**: a worker mirrors what the room applied on its boards, so the release
  goes to it among the applied actions (`PooledBots`); the rooms' worker offline is the same code.
- **A load to measure**: today the cannon phases begin a few seconds apart; released together, every
  bot places its first guns on the same tick (the worst of §5's spikes). The shared planning budget
  may already spread it (a castle's choice is a plan); BRL1 measures it, and if it shows, the release
  is staggered by a tick or two a board.

### 9.4 The leaderboard

- **Built from what the page already has**: the standings carry each player's points, the round's
  gain, who is out and how, and the cut; the page keeps the previous standings for the places
  before. A pure function, `leaderboardRows(previous, next, you, …)`, gives the rows, tested.
- **The rows shown** (the user's: no time for scrolling, only what matters; revised in BRL4): the
  top 3, one's own row, and round a cut line two rows above it and up to six below, then "…" and
  the last row — merged where they touch, "…" between the gaps. Two layouts: this round's, round
  its cut, and once the cut have folded away, the next round's, round its line among those left
  (§9.7). In duos a row is a team, both names, the team's points. Those whose
  castle fell this round are one compact line below ("Fell: Ada, Bo +3"), not ranked rows —
  rows at the bottom since the second play (§9.8).
- **The animation, about 6–7 s** (the timings the user will try and adjust):
  1. 0.5 s — the rows appear in last round's order, at last round's points.
  2. 1.5 s — the totals count up, "+gain" beside each.
  3. 1 s — the rows slide to their new places (transforms and transitions, which the compositor
     plays; a FLIP: measured before, placed after, animated between), ▲/▼ with the places gained
     or lost.
  4. 1 s — the cut line drops into place; the rows below it turn red.
  5. 1 s — the cut rows and the fallen line strike through and fade.
  6. 1 s — the cut rows fold away, and the next round's line drops among those left: "Next round:
     up to the lowest 6 go out" ("up to", since those failing to seal count towards it) (BRL4).
  7. 1 s — held, then gone as the release comes.
     The grace rounds' version: steps 1–3, "nobody goes out", then the first cut's line drops with
     "First cut in 3 rounds: up to the lowest 8 go out", and 1 s held (BRL4).
- **For everyone**: spectators and players out see it too; a page joining mid-moment shows the final
  state without the animation. Under reduced motion, no slides or counting: the final state, faded in.
- **Then the out card** (`RoyaleHud`, the 4 s hold of 2026-12-08) for those cut or fallen, once the
  board reaches `release`; until then the page counts its person still in (`RoyaleClient.out`
  reads the outs as taking effect at `release`).
- **In each style's HUD skin**, as the bar and the end card are; the bar's line stays as it is.
- **Replaces** nothing else. The bar's "who went out last", which this was to replace once played,
  had already gone in BR7; its last trace in the code, the standings' `lastOut`, went 2026-12-09.

### 9.5 Work packages

- **BRL1 — the hold, the release and the deferred take-down, headless**: the sim's hold and its
  marker, `royale_release`, `Royale.step`'s actions and queued take-downs, `standings.release`; the
  harness applying the coordinator's actions and `--standings-ms` to measure. Measured: a game's
  length, and the bots' load at the release. Versus hashes unchanged; Solo and duos games
  hash for hash with every move checked.

  **Done** (2026-12-08). The hold is a marker on the board, `royaleHeld`, set at a resolution under
  the ruleset's `royaleHold` (the coordinator's when `royale.standings` is not null) and hashed only
  while set; held, the intermission's end is kept a whole intermission ahead, so no banner begins.
  `royale_release` carries the intermission's new end, the release tick plus a banner's length
  (§9.6), and is refused anywhere but a held board (`not_held`). `Royale.step` returns it for every
  board staying (`RoyaleStep.actions`), applied by the driver as the next tick's after the bots'
  (`Royale.applyOwn`); the boards of those out, and a game decided, are taken down at the release
  (`released`). Until BRL2 the room plays with `standings` null. With `--standings-ms off`, Solo and
  duos games of 16 with every move checked are hash for hash the code before (four games).
  **Measured** (`tools/headless/src/royale.ts`, 32 bots of Levels 3–8, every move checked, the
  same seeds with the hold off and on, this machine):

  | 32 bots             | Rounds | Minutes of play | Bots' p99 a tick | Cannon phase's first second: p99, worst | Boards opening at once |
  | ------------------- | ------ | --------------- | ---------------- | --------------------------------------- | ---------------------- |
  | Solo, off (3 games) | 10.3   | 9.6             | 13.7 ms          | 0.5, 4.0 ms                             | 5                      |
  | Solo, on            | 10.3   | 10.6            | 12.6 ms          | 2.1, 10.8 ms                            | 32                     |
  | Duos, off (2 games) | 11.5   | 10.9            | 14.4 ms          | 0.6, 5.8 ms                             | 4                      |
  | Duos, on            | 11.5   | 11.9            | 13.8 ms          | 2.9, 15.8 ms                            | 16                     |

  The play is unchanged — the same winners, points, outs and failures seed for seed — since the bots
  plan their build phases in the intermission, which the hold only lengthens. **A minute a game**,
  about 5.8 s a round, less than §9.2's 7.5 s as a board resolving early would have spent part of
  it in its own intermission anyway. **The release's spike is small**: every bot placing its first
  guns on one tick costs 11–16 ms at worst, well inside a tick, as the shared planning budget
  spreads it; **no staggering is needed**.

- **BRL2 — the room, protocol and workers**: the action through the room (refused from people, in
  versus too), its workers and the rooms' worker offline; `standings.release`. Tested as the room's
  tests are: pages and a spectator replaying every board exactly across the hold, a person joining
  mid-hold.

  **Done** (2026-12-08), protocol 64. A page's actions parse by `PlayerActionSchema`, which has no
  `royale_release`, so no room, versus or royale, ever takes one from a page; commits and recordings
  carry the whole `ActionSchema`. The room applies the coordinator's actions on the next tick after
  the bots' and before the people's, sends them in that tick's commit, and hands them to its
  workers among what it applied after the bots, which they mirror as they do the people's; offline
  the rooms' worker is the same code. The snapshot carries `royaleHeld`, the standings `release`;
  nothing is sent at the release itself, a page reading it by its board's clock. **Found in the
  tests**: a person out sits on their board until the release, so one spectating another was sent
  both boards' commits and desynced; a person following someone is now sent that board alone.

- **BRL3 — the client**: `leaderboardRows` and its tests, the overlay and its animation, the outs
  taking effect at the release, the short version, reduced motion, duos, the texts in every language.

  **Done** (2026-12-08). The page keeps the standings before the newest (`RoyaleClient.earlier`)
  and reads the newest as in effect only once its board's clock passes `release`
  (`RoyaleClient.standings`; `latest` the newest, which the leaderboard and the next battlefields'
  preview read): so the out card, spectating, the bar's rank and the end screen all come at the
  release. `leaderboardRows` (`client/src/royale/leaderboard.ts`, tested) ranks the sides that
  began the round as the coordinator does, the fallen apart in their line, a duo a member short
  marked; `leaderboardMoment` times the steps by `art.royaleStandings` (500, 1500, 1000, 1000,
  1000, 1000 ms; the bundle checks they fit `showMs`, the first three `graceShowMs`).
  `RoyaleLeaderboard` draws it over the board in the HUD skin's box on a dark base, rows placed by
  transforms and slid by a transition; a page come back after its start, or under reduced motion,
  shows the final state, faded in. "Waiting for the other islands…" while the person's board is
  held and the leaderboard not yet come. Texts in English, German and Hessian. Watched offline with
  the autopilot at eight players, Solo to round 5 and duos: the wait, the grace rounds' short
  version, the cut rounds' slide, line and strike, and the bar moving on at the release. **For
  BRL4**: the short version's slide ends as the release comes (500 + 1500 + 1000 = `graceShowMs`
  3000), so its final order is never held still; a longer `graceShowMs` or a quicker count would
  give it a moment.

- **BRL4 — the users' play**: the timings tried and adjusted.

  **The first play** (2026-12-08), §9.7: the cut rounds' timing was good. Built from it: a box of
  its own under the skin's, so Parchment's, a gradient, no longer voided the whole background
  (every style's leaderboard screenshotted, the supporter styles' too); the gains' green and the
  cut's red mixed towards the skin's ink, readable on the light boxes; the board a third larger,
  scaled to the screen's height; the next cut's line always shown, in the grace rounds too, and
  after a cut round the fold (`foldMs`); `showMs` 7500, `graceShowMs` 5000.

### 9.6 Settled before building (the user's, 2026-12-08)

- **The cannon phase's banner after the leaderboard**: the leaderboard begins only once every board
  has resolved its build phase, and the "Place cannons" banner only once the leaderboard has been
  shown. A held board holds its intermission's end ahead of it, so no banner begins on a board that
  resolved early; the release sets the intermission to end a banner's length after the release
  tick (the action carries the end itself, so the coordinator decides where the banner falls).
  Shortening the banner, or letting it begin under the leaderboard's last second, is for BRL4.
  Decided in the first play: the banner and the cannon phase keep their times, and the leaderboard
  stays up through the banner, fading out over its second half (a game decided ends it at the
  release, as the end screen follows).
- **The last round too**: the resolution that decides the winner shows the leaderboard first; the
  boards are kept and the game ends at the release, the end screen after it.
- **Waiting for the others**: a player whose board has resolved and is held, the leaderboard not yet
  begun, sees a quiet generic line on their island, "Waiting for the other islands…".
- **Duos, a partner fallen while the team plays on**: named in the "Fell" line with the rest, and
  their team's row carries a mark that it is a member short. Since the second play, the partner's
  name struck through in the row instead (§9.8).

### 9.7 The first play's changes (the user's, 2026-12-08)

- **Always the coming cut**: in the rounds before the first cut the leader saw places 1–3 and
  nothing to say more existed. Every leaderboard shows the bottom rows the next cut would take,
  two above its line and up to six below it, then "…" and the last row, and a note of in how many
  rounds it comes and how many it takes at most; with one's own row (alone, no longer ±2) and the
  top three.
- **The fold**: after a cut round's strike, the cut rows go from the list, and the next round's
  line drops among those left — one more second, `showMs` 6500 → 7500.
- **The grace rounds** 3 s → 5 s: the count, the slide, the first cut's line, a second held.
- **Larger** and **never see-through**, in every style.
- **Through the banner**: the leaderboard stays up through the cannon phase's banner, fading from
  its middle to its end; the cannon phase begins when it did.

### 9.8 The second play's changes (the user's, 2026-12-09)

- **A partner out is struck through at their name** in their team's row, not marked "−1" after
  it: so which one went is seen. From the start in later rounds; in the round they fall, with the
  round's strike.
- **Those whose castle fell are rows at the bottom**, not a grey line under the list, so all who
  go out stand below the line together. They appear in last round's order at last round's points,
  slide below every other row (under the cut, below the line), where they are tagged **Out**
  ("Ausgeschieden"), their points a dash and no place, then are struck and fold away with the cut.
  The note's count is every row below the line: "The lowest 6 go out" counts them too.
- **The rounds with no cut too**: the fallen slide to the bottom, red, struck as the slide ends and
  folded away a second later as the next cut's line drops — the second's hold given up, the board
  still up through the banner; the note says "No cut this round" instead of "Nobody goes out" when
  someone does. A round where nobody fell plays as before.
- **At most six fallen rows**, the person's own among them, the rest counted ("+3"); a duo fallen
  whole is one row.
- Tried first as a tag, the user's: if it does not stand out enough, an alternative then.

## 11. The host

Designed with the user on 2026-12-08 and **approved**; built, BRH1–BRH4 and BRS (§11.7, §11.8),
BRH5's bench passed, the users' session open. It reverses
part of the users' decision of 2026-12-07 (PLAN §11 item 18), which declined moving the game to
another machine as too much work: the moment chosen here makes it a bounded piece of work.

### 11.1 The problem

A battle royale runs in its host's app (the server in the desktop app's main process,
`desktop/src/main.ts`, `steamMain.ts`), and in a game of 16 and more the host is likely to go out
long before the end. The room already outlives the host leaving to the menu, the host's seat to
its bot, and the app asks before quitting while people are still in (`desktop/src/quitWarning.ts`).
But a host out and done with the game closes the app, and the game ends for everyone. Versus,
campaign and tournaments keep their rule, the room ending with its host (ARCHIVE 15zw): small
tables, or a host who stays to the end anyway.

### 11.2 Two steps

1. **Keeping the host's app open is made easy** (BRH1): the quit warning offers to minimise, the
   menu says the game runs on, the lobby tells the host so before it starts.
2. **The room is handed over as the host goes out** (BRH2–BRH5), Steam build only. A host out is
   no longer the host, and may close the app at any time.

**Not covered, accepted** (the user's): a crash, or a host closing the app while still in. Both
end the game as today. A host still in is playing, and has no reason to close it.

### 11.3 When: the hold after the host's out

- **Players go out at one moment only**: `Royale.resolve`, once every board is back on its home
  island and past its build phase, no battlefield left: failing to seal, or the cut. Then the
  standings' hold (§9): every board held in its intermission until the release, for `leadMs +
showMs`. Nothing moves on any board but its clock — no piece placed, no shot in flight — and the
  game's whole state is one held home board per team still in, plus the coordinator's fields.
- **So the hand-over is made in that hold, at the resolution that puts the host out** — failed or
  cut, in Duos out alone with the partner playing on too. Not deferred until the host leaves: made
  at once, it always comes at a safe moment, and the host may then watch as an ordinary guest of
  the new host, or quit.
- **None when** the game is decided at that resolution, when no other person is still in and
  connected (those out and watching lose only their view, as the quit warning counts them), in the
  GitHub build (a guest's machine cannot be counted on to be reachable: UPnP, the tunnel) and
  offline (nobody else to hand to). Then the host stays, as today.

### 11.4 Who takes over

- **A person still in and connected, the highest placed in the standings just made**: the least
  likely to go out next, so a game is handed on as rarely as possible. A dropped seat, played by
  its bot, is never chosen.
- **A second hand-over** is the same: the new host going out hands the room on again, at its hold.
- **The successor runs every bot.** The original host's machine was no better qualified, so
  nothing is chosen by machine for now; if the users' play shows the bots weaker after a
  hand-over (fewer cores, BR7's workers), the core count joins the choice, as a tie-break first.

### 11.5 How: frozen, saved, moved

1. **Freeze**: at the first tick after the resolution — its `royale_release` actions applied and
   sent, so every staying board carries the release's tick — the room stops stepping and sends no
   more commits.
2. **Save**: the game as a `RoyaleSave` — the coordinator's options (seed, ruleset, entrants,
   royale and terrain config; the island regenerated from the seed), its players, teams and fields
   (`resolving`, `began`, `met`, `next`, `nextBoardId`, `digest`, the tick, `releaseAt`, `doomed`,
   `finishing`), each board's id, members and snapshot (`captureSnapshot`); and the room's:
   code, duos, levels, archnemesis, specials, each seat's name, token, team, tower, partner,
   Steam id and whom it follows, the bots' `setups`, `readyFor`.
3. **Offer**: the save goes to the successor's page in `royaleHandover` messages (in parts, under
   Steam's reliable message limit), the page passes it to its app, and the app starts a
   `RoyaleRoom` from it (`RoyaleRoom.fromSave`), paused at the frozen tick, open for connections,
   its bots made fresh from the setups (their plans are lost, which at the hold costs nothing: what
   they do reaches every page as actions). The successor's page answers `handoverReady`.
4. **Move**: the old room sends every page `royaleMoved` with the new host's Steam id. Each page
   reconnects to it with its token, as a rejoin does, and is sent its board (or the board it
   follows) as a snapshot; the successor's own page connects to its own app; the old host's page
   joins as a spectator of the player it followed, or of the successor. The old room then ends
   without `host_left`.
5. **Resume**: the new room starts its clock once every person has reconnected, or after a short
   wait (2 s, to be tried); a person still missing is a dropped seat, its grace ticks running as for
   any drop. The release comes that much later than planned, the freeze lengthening the hold.
6. **Fallback**: no `handover_ready` within a few seconds (3 s, to be tried), or the save refused,
   and the old room resumes as if nothing had been tried: the host stays the host, the quit warning
   as before. No second candidate is tried at that hold.

- **The pages do not start over**: a page moving keeps its match screen, its looks and its
  leaderboard where it is. A reconnect that counted as "a page come back" would cut the leaderboard
  to its final state (§9.4); the move is told apart from a rejoin, and the leaderboard's time must
  not run ahead during the freeze (to be checked: what `elapsedMs` counts).
- **Exactness**: a restored game continues hash for hash with one never interrupted, fed the same
  actions — the coordinator's draws are by seed and round (`streamFor(...).fork`), held in no
  state; the pages' state hashes go on being checked against the new room's.
- **Nothing else moves**: battle royale rooms record nothing and keep no statistics (§4), so the
  host's `recordings/` gets nothing to finish.
- **The Steam lobby**: whether its owner must be changed (`SetLobbyOwner`, not yet bound) or a new
  one made depends on what the lobby is still used for once a game runs — invitations, rich
  presence's join; settled in BRH4.

### 11.5.1 Settled before building BRH3 (the user's, 2026-12-09)

- **The successor is the first in the leaderboard's order** of the players still in (the
  coordinator's ranking, a team's members together), a person connected and reachable by Steam
  ID; the host's duo partner is not preferred. **Never one out at the same resolution as the
  host**: only players still in after it are ranked.
- **The new room waits only for the people still in** who were connected as the old room froze;
  those out and watching come back whenever they do, never holding the clock. The wait is 5 s
  rather than the design's 2, for a new Steam link through a relay, to be measured in BRH5.
- **A failed hand-over is tried again at each later hold** while the host is out, with whoever
  then stands highest; never twice at one hold.
- **The old room stays as a forwarder**: once moved, it answers any of its people joining with
  `royaleMoved` for as long as its app runs (until the server retires it as abandoned), so a page
  dropped during the move still finds the new host. It counts nobody for the quit warning.
- **A host out while away** — left to the menu, their bot cut or fallen — hands over too: the
  hand-over follows the player going out, not the page.
- **Its own switch**, `handsOver` on the room (`RoomManager`'s `royaleHandsOver`), not
  `endsWithHost`, which means something else for versus rooms. On in the Steam build's server
  since BRH4, which gave its app the bridge; off everywhere else.
- **The save in parts in the message itself** (`royaleHandover`'s `part`, `parts`, `data`), as no
  other message comes near Steam's limit.

### 11.6 BRH1 — keeping the host's app open

- **The quit warning gains Minimise**, its default: closing the app while people are still in a
  battle royale it serves asks "Minimise and keep it running" / "Quit anyway" / "Back"; minimised,
  the game runs on in the background (the server is in the main process; a minimised window does
  not slow it). Minimise rather than a tray icon: the taskbar is there on Windows and every Linux
  desktop, a tray is not, nor on the Steam Deck's game mode. Both builds' close handlers
  (`main.ts`, `steamMain.ts`), and Quit from the menu the same. **The host is not counted**
  (`RoyaleRoom.playing`; the users' play, 2026-12-09): a host left alone in their game was warned
  that one person still played in it, themselves. A royale someone else on the LAN started on this
  app's server counts its own host, as the server cannot tell which connection is local.
- **The menu's reminder**: while the app's server runs a battle royale its person has left, the
  menu shows "Your battle royale runs on: 9 still in, round 6", updated as the standings come, and
  **Back to the game**, back into the room by the seat's token — played again by a host still in,
  watched by one out (as built in BRH1, where Watch had been designed). Gone as the game ends. A
  guest outside Steam has the same since 2026-12-09 (§6.3).
- **The lobby's line for the host**: "Your Bollfort runs this game: keep it open until it ends",
  under the Start button, shown to the host alone; after BRH4, in the Steam build, "… until you
  are out".
- Texts in English, German and Hessian. Tested: the people counted and the dialog's three answers
  (a pure function for the choice), the reminder's line from the standings.

### 11.7 Work packages

- **BRH1 — keeping the host's app open** (§11.6).

  **Done** (2026-12-08). The quit warning's three answers (`desktop/src/quitChoice.ts`, tested):
  Minimise the default, then Quit anyway, then Back to the game (Escape), in both builds' close
  handlers and the menu's Quit. The page keeps the game it hosted and left for the tab, by code
  and token (`royale/hostedRoyale.ts`), only where the room is on this computer's server
  (`serverIsHere`: the page's own host a loopback address); the menu asks the server after it every
  5 s (`/api/royale?code=`, `RoyaleRoom.progress`, tested) and shows the line and **Back to the
  game** — not Watch, since a host who left while still in plays again — which rejoins by the
  token, the room catching the page up as any rejoin; the line goes once the game is over. The
  lobby's line under Start for the host. Walked through in a browser against `npm start`: the
  lobby's line, the game left from its menu, the reminder ("32 still in, opening"), back in.
  The desktop dialog and its minimising not yet tried by hand.

- **BRH2 — save and restore, headless**: `Royale.save()` and `Royale.restore(save)`, a plain
  object that survives JSON; the harness's `--handover` saving and restoring the game at every
  resolution through JSON and checking it hash for hash to the end against the same game unbroken,
  Solo and duos, 16 and 32 players. Versus hashes untouched.

  **Done** (2026-12-08). `Royale.save()` gives a `RoyaleSave` (`protocol/src/royaleSave.ts`, its
  schema the wire's, so BRH3 validates what it is sent), each board a `captureSnapshot`; and
  `Royale.restore(save, { mayRegroup, checkMoves })` makes the game again from its entrants and
  seed, lays each board out from its members as a page does and puts its snapshot over it, then
  the coordinator's fields — the doomed boards by id. The royale package depends on the protocol
  now for the snapshot. Tested (`royale/src/save.test.ts`): Solo and Duos games of bots saved at
  every hold through JSON and the schema, hash for hash every 30 ticks with the game unbroken; a
  game saved in its second battle, its restore's save equal to it and stepping on alike; each
  test checked to fail when a restored field (the fingerprint, who met whom) is dropped.
  **Measured** (`royale.ts --handover --check-moves`, levels 3–8, two games each, every hold a
  hand-over, 8 to 12 a game): Solo of 16 and 32, Duos of 16 and 32, Solo of 16 with towers, and
  one Solo of 64 without the moves checked — **every game hash for hash** to its end. **The save's
  size**, largest at the first hold when every player has a board: 140 KiB at 16, 267 KiB at 32,
  493 KiB at 64 (about 8 KiB a player; Duos 95 and 182 KiB). Steam's reliable message holds
  512 KiB at most, so **BRH3 sends it in chunks**.

- **BRH3 — the room and protocol** (protocol 65): `RoyaleRoom.save()` and `fromSave`, the
  successor's choice, the freeze, `royale_handover`, `handover_ready`, `royale_moved`, the resume
  and the fallback. Tested as the room's tests are, two rooms with fake connections: every page,
  a spectator and the old host carried over and replaying their boards exactly to the game's end;
  a person dropped during the move; the successor failing to answer, the old room resuming; a second
  hand-over; no hand-over at a deciding resolution, with nobody else in, or with `endsWithHost` off.
  **Done** (2026-12-09). Protocol 65: `royaleHandover` (the room's save as JSON in parts, each at
  most `royale.handover.chunkBytes` on the wire, 480 KiB, a character counted as three bytes so
  that escaping and UTF-8 never pass it), `handoverReady` (`ok` false refusing at once) and
  `royaleMoved` (the code and the new host's Steam ID). The room's save is a `RoyaleRoomSave`
  (`protocol/src/royaleSave.ts`): the game's `RoyaleSave` and the table, each seat with its token,
  Steam ID, grace, whether connected, whom it follows, team and partner, the bots' setups and
  `readyFor`; the old host, out with nobody of theirs still in, set to follow the successor. The
  coordinator's `ranking(round)` gives the leaderboard's order. In the room (`royaleRoom.ts`): the
  hand-over considered at each resolution (§11.5.1), `due` until the next tick has applied the
  releases, then frozen and offered; `fromSave` restores the game, seats everyone disconnected —
  those connected at the freeze with a whole grace from the resume — makes the bots fresh, on this
  app's workers where it has them, and waits up to `resumeWaitMs` for the people still in; the
  fallback after `answerMs` (3 s), at a refusal, or with the successor gone. `RoomManager
.adoptRoyale(json)` validates the save and registers the room under its code, refusing a code a
  live room has and replacing a forwarder of the same game. Tested (`royaleHandover.test.ts`, apps
  as room managers by Steam ID, pages following the game from one to the next): a game of four
  people handed over twice (host to the leader still in, then on as that one went out, no third
  with no person left in), every page — the old host watching the successor, a spectator following
  a bot — exact to the end, every part within its limit, a latecomer at the old room pointed on; a
  person missing after the move waited for, the clock still, then their bot playing and they caught
  up on return; a silent successor (frozen for the wait, then on), a refusal (on at once), the
  third hold's offer moving; none without the switch, with nobody else connected, or at the
  deciding resolution of two people; the save refused unparsed or under a live code; the
  successor's bots on its workers. Each checked to fail with the old host's following or the
  freeze before the releases taken out.

- **BRS — the battle royale over Steam** (§11.8), found missing as BRH4 began and built first.

  **Done** (2026-12-09), see §11.8.

- **BRH4 — the Steam build**: the page gathering `royaleHandover`'s parts and the successor's app
  starting the room from them (the preload's bridge to `RoomManager.adoptRoyale`, answered by
  `handoverReady`), `royaleHandsOver` switched on in `steamMain.ts`'s server, a page that moved
  saying `royaleReady` again in the new room — what it sent the old room during the freeze came
  after the save and is lost, and the battle would wait `readyWaitMs` for it — the pages
  reconnecting over Steam's peer-to-peer links to the new host, the move told apart from a rejoin
  on the page (the leaderboard running on), the lobby's owner, the quit warning counting only
  while the app serves the room, the lobby's line reworded. Tested over the fake Steam with a host
  going out mid-game.

  **Done** (2026-12-09). The Steam build's server hands its battle royales over
  (`options.localSteamId` sets `royaleHandsOver`, as it sets `endsWithHost`), and the running
  server's `adoptRoyale` takes a save from the page through the preload's `royaleAdopt`
  (`host-royale-adopt`). On the page, `royale/handover.ts` (`takePartInHandover`, DOM-free): the
  save gathered from its parts in order (`RoyaleClient.takeHandover`, a part out of order dropped)
  and passed to the app, the room answered; on `royaleMoved` the connection follows the room
  (`ServerConnection.moveTo`: a new address, dial and retry policy, then a rejoin by the same code
  and token) — to the app's own server over its socket for the successor, over Steam's links to
  the new host for everyone else. The lobby's Steam side changes with it: the old host's lobby
  left and nothing answered for it, a guest's Back to the match moved to the new host, the
  successor answering guests' apps for the game (`hostSteamRoyale` taking no new lobby). **The
  leaderboard runs on**: it is timed by the board's ticks, so the freeze pauses it rather than
  skipping, and standings sent again unchanged — a rejoin, or the new room's catch-up — no longer
  count as news, which had cut it to its final state. A page says `royaleReady` again on every
  welcome back. Whom a spectator follows, chosen during the freeze, is not said again: the board it
  brings would cut the camera, and the old host is set to follow the successor by the save. The
  host is the latest welcome's once the game runs, so the successor's page keeps the game for the
  menu's Back to the game (BRH1) when it leaves, and the old host's does not. The quit warning
  needed nothing: a moved room counts nobody (BRH3). The lobby's line under Start, under Steam:
  "keep it open until you are out, when another player takes it over" (`royale.keepOpenSteam`).
  **The Steam lobby itself is left to Steam** (the user's, 2026-12-09): as the old host leaves it,
  Steam gives it another owner among its members; after the start it only helps people back, and
  they find the game by the host's Steam ID, which now points to the new host. Tested
  (`royale/handoverSteam.test.ts`): three apps, each a server reached by its own page locally and
  by the others' over the fake Steam, the host idle and the guests played by bots on their pages —
  handed to one of the guests, every page following to the same host, none lost or out of step,
  each page's board checked against the new room's dozens to hundreds of times, the leaderboard's
  moment the same before and after the move (checked to fail without the fix); the client's parts
  and the ready said again (`royaleClient.test.ts`). Not yet over Steam itself: BRH5's bench.

- **BRH5 — the bench and the users' play**: STEAM.md §3.4's bench against the VM, a hand-over
  each way; then a session with the users, the host going out early, closing the app, the game
  playing on — and whether the bots kept their strength on the successor's machine. **The bench
  passed** (2026-12-09, STEAM.md §3.4, `royale` and `royale-quit`, each way): handed over at round
  1 in 0.11–0.25 s from the offer to the move, every page following, both played to the end, and
  with the old host's app shut the game went on to its end on the successor's; no error, mismatch
  or rejoin. It made the Steam build log its server's news, a hand-over's steps among them, into
  `start.log` (`server: …`). Not measured there: `resumeWaitMs`, with nobody still in but the
  successor. **The users' session is next.**

### 11.8 BRS — the battle royale over Steam (the user's, 2026-12-09)

Found as BRH4 began: the Steam build's battle royale could not be joined at all. Its lobby made
its room on the app's server but no Steam lobby, never told the app its room — so a guest's app
asking where the game is heard nothing — and had no Invite; Find a game lists Steam's lobbies
there, and Back to the match was kept only from a versus room's messages. BR8's play had been in
browsers on `npm start`. Built first, inside the BRH work (the user's):

- **The host's Steam lobby with the room** (`steam/steamRoyale.ts`, `hostSteamRoyale`), of the
  kind chosen under Play, the app told the room: joinable while the table takes newcomers, and
  while the game runs for those seated in it coming back (the room refuses anyone else by Steam
  ID); rich presence's Join with the newcomers. **A host leaving a game that runs on keeps the
  lobby** for guests to find the game, until the menu learns it is over (BRH1's poll), and
  **Back to the game** takes it up again rather than making another.
- **Invite** in the royale lobby, the code shown the host's Steam code, as a versus lobby's.
- **A guest's game kept for Back to the match** (`guestSteamRoyale`) while it runs, from the versus
  lobby's hand-over to the royale lobby — which now also happens on the game's own `royale`
  message, for a person coming back into one under way, who hears no lobby.
- **Find a game lists battle royales, with a filter of their own** (the user's): the Game filter's
  Battle royale; the lobby's data carries `game` (`match`, `campaign`, `royale`), which Steam's
  search is asked for when a kind is chosen, so a battle royale is not crowded out of Steam's 50
  a search on App ID 480, and the royale's Duos, levels and archnemesis; up to 64 players.
- The presence uses the existing tokens (Lobby, Round N); battle royale's own would need new
  tokens in Steamworks, left until S4.

## 12. The end

The user's, 2026-12-09, after the battle royale tests: "You won the battle royale" on a small card,
with no music, fireworks or move, was far less than a single match's end. Designed with the user
the same day: **a celebration for the winners alone, and results for everyone**; the statistics
that need every board's play (walls, accuracy, awards across the game) left for later (§13).

### 12.1 The winners' moment

- **Only the winners celebrate** (the user's): the winner, or in duos the pair, on their own board
  as the last leaderboard ends. Everyone else, out long before or only now, hears defeat's music and
  has their results at once.
- **The camera pushes onto their island** (`winnerShot`, a single match's, now told `over` rather
  than reading the board's phase, which never reaches game over in a battle royale), **fireworks
  over it** in the style's own look, and **victory's music** (`MatchAudio.royaleEnded`).
- **A banner** over the island in the HUD skin's lettering, "You won the battle royale!" ("You two
  won…" in duos) over "{n} started: you are the last one standing", through the four seconds a
  single match holds its summary back (`summary.delayMs`), gone as the results come.

### 12.2 The results

The single match's end screen with a battle royale's content (`EndScreen.useRoyale`), worked out
from every round's standings the page heard (`RoyaleClient.history`, `royale/results.ts`): nothing
more is sent, and a page come back mid-game has the rounds since.

- **The headline**: the person's win, or "{name} wins the battle royale"; their place ("Your place:
  7 of 32", their team's in duos) and why they went out.
- **A podium** of the first three, the first crowned and highest; in duos one podium of teams (the
  user's: no best player of a duo).
- **Highlights** as award cards: the closest call (the fewest points above those cut, and in which
  round), the best round, the biggest climb, the rounds played of the game's, and how many took part.
- **A chart of the person's place round by round**, the places below each round's cut shaded under
  a dashed line, the winner's place dotted beside it.
- **Everyone** by place, points, and when and how each went out, the winner crowned.
- **Play again**, a new battle royale's lobby as the menu's button opens it, Solo or duos as this
  one was; **Back to menu**; **Show the board**.

### 12.3 Built (2026-12-09)

Built and tested as designed: `royaleResults` (`results.test.ts`), the end screen's battle royale
markup, the winners' banner (`RoyaleHud.victory`), the end card giving way to the results once the
game is over. Looked at with made-up standings in English and German, Solo and duos, and played
through offline with the autopilot.

## 13. Left for later, and open

Gathered from the review after the mode was built (2026-12-09), with what §10 and §12.4 had left.

- **The users' play**: BR8; BRT4, and with it whether losing a partner should cost a duo more (in
  BRT1 every winning team, nine of nine, had lost a member, §8.5); BRL4's timings; BRH5's session —
  the host going out early and closing the app, whether the bots keep their strength on the
  successor's machine (§11.4), and `resumeWaitMs`, which the bench never reached.
- **Several battle royales on one server**: each room sizes its own pool of bots' threads from the
  cores (`nodeBotWorkers`) and counts as one room against `server.rooms.maxConcurrent`, so a
  self-hosted server running two at once oversubscribes its cores, every coordinator on its one
  main thread. Never met on the Steam path, where each host's app runs its own game.
- **Achievements and rich presence** for the mode: later (the user's, 2026-12-09). Five
  achievements of its own, versus play's counting on its boards too: built (AC7, 2026-12-14,
  STEAM_ACHIEVEMENTS §4.4). The presence uses the existing tokens, new ones waiting for S4 (§11.8).
- **Statistics needing every board** (walls destroyed and lost, accuracy, awards across the game):
  the server would count them as the boards play and send them with the final standings, a protocol
  change; the person's own alone could be counted from the boards their page played (§12).
- **A larger crown on the winners' island** during the celebration, which every style would draw.
- **Mutators**: left out entirely (the user's, 2026-12-06).
- **Ideas not taken up** (the review, 2026-12-09): recordings of a battle royale, dropped in §4, so
  the recorded play and `--replay` the other modes are tuned by do not reach it — the coordinator's
  inputs (the seed, the entrants, each board's actions) might be enough to replay a game; a
  Rematch keeping an online group together, where Play again opens a lobby for the person alone; and
  watching a game from outside, spectating being only for those seated in it.
- **Not measured**: a slow machine or a Steam Deck, none being at hand (§7, BR7); the desktop app's
  Minimise tried by hand (BRH1).
