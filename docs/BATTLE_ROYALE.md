# Battle royale

A mode for many players, 16 or more, free for all: each round's battle is fought on battlefields of
up to eight, put together for that round, and the build and cannon phases are played on one's own
island alone. Players go out by Sudden Death and by a cut of the lowest points each round, until one
is left. Designed with the user on 2026-12-05 and **approved; not the next work package**, built
later when appropriate (PLAN §11 item 18). Retired into the ARCHIVE once built. **Being built**:
BR1 done (2026-12-06).

A mode of its own, like the campaign: never a change to versus rules or hashes. **Experimental, and
kept out of the menu** by `royale.menuButton` (`config/royale.default.json`), off until the mode is
ready for release (the user's, 2026-12-06); a config test holds it off, so turning it on is a
deliberate change.

## 1. The rules

- **Players**: 16 and more, free for all; people and bots, empty seats filled by bots (§6.3). The
  upper limit is set by the bots' load on the host (§5), first 32, then measured further. Teams are
  later (§8).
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
  island's actions in the build; each player's phases may be staggered on their own (§5); and a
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
- **Grouping**, a config switch (`grouping`), to be measured in BR2: `random` (always the first
  round), `avoidRepeats` (random without last round's opponents; the expected default, for the
  variance the user wants), `swiss`, `byPoints`.
- **A player's state is moved exactly**, twice a round (battlefield to own board, own board to
  the next battlefield), by one function: the island's walls, rubble, cannons, castles and crown;
  score, the piece schedule, the counts the phases keep, statistics the achievements read; and the
  special towers' (§3.1). Every feature that adds per-player state must add it here too, or it
  desyncs; a test moving a player out and back must give the same hash. Players are numbered afresh
  on each board, and the room tells each connection which player it has become, as it does today.
- **Determinism**: each board is an ordinary deterministic match; the regrouping is computed from
  the seed and the standings. State hashes are checked per board, as now.

### 3.1 The special towers' state

The towers bring state of several kinds, and moving it is most of what they add to the mode:

- **On the island**: the towers bought (three at most), the tower each player brings, a Drone
  Tower's drones and their anchor.
- **The phase's counts**: once a round, the cannons a round earns that pay for one.
- **Laid on another's island**: a Frost Cannon's freezes are a list on the match (`frozen`), each a
  tile index and a thaw tick, made in combat on the target's island and lasting into its build. On
  the move to the target's own board each must be carried with that island, its tile remapped and
  its tick made relative to the new board's clock.
- **Kept through combat only**: a Lullaby's sleeps and paused reloads must be checked to end with
  the battle, or be carried too.

Before BR2 the list is checked against `MatchState` and each tower's module (SPECIAL_TOWERS §3.1),
not taken from here; the out-and-back test with every tower on is what proves it complete.

## 4. The server

- **One room, many runners**: a battle royale room holds the seats, a coordinator and one
  `MatchRunner` per board — a battlefield in combat, each player's own between; each runner
  broadcasts to its board's seats. `MatchRunner` already takes its seats and a broadcast function.
- **Dropped, as gameplay does not need it** (the user's): recordings, a match's statistics file,
  pause. **Kept**: the state hash, at 0.14–0.18 ms a battlefield every 30 ticks, since without it a
  desync goes unnoticed.
- **Each battlefield's messages are serialised once** and sent to its members as the same string.
- **The move messages**, twice a round: a whole battlefield's snapshot is 25–28 KB as JSON; the
  terrain is derivable from the seed and the layout, so a message of the layout, each island's
  contents and each player's state is a few KB, and one's own board less. A first version may send
  snapshots.
- **A person who drops** is played by a bot after the grace, as today, at a level from the host's
  range.
- **A message per subscriber, not per seat**, so spectating (§8) can be added without rework.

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

Only bots matter, in two shapes:

- **Spikes as a phase opens**, every bot choosing its castle or its first guns at once. Removed by
  **staggering**: each battlefield begins its combat a few ticks after the one before, and each
  player's own board its build, the transitions absorbing the wait, so the phases open on
  different ticks.
- **A plateau in the intermission**, the build phase played out in advance (ARCHIVE 13zf), which
  staggering moves but does not lessen. This sets a room's capacity: about 0.23 ms a tick for a
  Level 5 bot and 0.4 ms for a Level 8, people costing the server nothing. On one thread with half
  the tick kept spare, about 32 Level 8 bots or 64 Level 5 — and the host is a player's desktop
  app, rendering the game too.
- **In reserve**: bots run only on the host and clients receive their actions, so with no
  recordings nothing needs a battlefield's bots reproducible alone; the room may share one
  `PlanningSlots` in a fixed order and stay deterministic, at the cost of bots waiting longer for a
  plan. Past that, worker threads, a few battlefields each.

These figures are without special towers, which the mode plays with (§1): BR3 measures the load
with them on, bots buying towers in the cannon phase and planning around them.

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
  rank, the players left, the cut line ("the lowest 6 go out after this round"), who went out.
- **The lobby** (the user's): the number of players and **a bot level range**, as in a new
  tournament (`levels.min`/`max`), each bot's level drawn uniformly in it; public or private. Find a
  game lists battle royale rooms.
- **The end screen**: one's place ("7th of 32") and points.
- **Offline, against bots** (the user's): the coordinator and every bot on the player's machine,
  the bots in several workers (`BotTable`), with a lower player limit than a room, measured on the
  Steam Deck.

## 7. Work packages

- **BR1 — the island once, grids from players' orientations — done** (2026-12-06).
  `generateIsland` and `stampIslands` split from `generateTerrain`, `gridLayout` taking each
  island's mirroring, and `sim/src/royale/battlefield.ts`: `dealOrientations` and `boardTerrain`;
  the mode's config, `config/royale.default.json`, with `menuButton` off. Versus is untouched: the
  printed maps of every pattern (1–8 players, teams of two at 6 and 8; three seeds) and eight bot
  matches' hashes (3 players, teams of two at 6, 8 players with towers) are identical before and
  after.
- **BR2 — the coordinator and moving a player's state, headless.** A battle royale of bots in the
  harness, combat on battlefields and the rest on each player's own board; exact hashes, a player
  moved out and back unchanged, with every special tower on (§3.1). Measured: rounds and time against
  §1's table, whether the last small rounds drag, and each grouping rule's skill against luck (how
  often the best level wins among mixed levels).
- **BR3 — the load.** Staggering; the host's tick at 16, 32, 48 and 64 bots of Levels 5 and 8,
  with special towers off and on;
  the limits for a room and offline decided; shared planning or worker threads if needed.
- **BR4 — the room and the protocol.** The battle royale room, per-battlefield broadcasts, the
  regrouping message, a person dropping and returning.
- **BR5 — the client.** Your own board, the swaps both ways and the zooms, standings, the end
  screen.
- **BR6 — lobby, menu and offline.** The lobby's settings, Find a game, a battle royale against
  bots on one's own machine.
- **BR7 — the users' play.**

## 8. Left for later

- **Spectating** a battlefield after going out: a connection with no seat subscribed to a
  battlefield's commits, drawn by the client's watch mode, following one player (the leader, or one
  chosen) at each regrouping with its snapshot. Not in the first version.
- **Teams**: teammates on the same battlefield, building together; pairs fit the grids of eight.
- **Mutators**: left out entirely (the user's, 2026-12-06).
- **Achievements and rich presence** for the mode.
