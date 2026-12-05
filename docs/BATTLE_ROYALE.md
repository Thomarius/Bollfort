# Battle royale

A mode for many players, 16 or more, free for all: each round's battle is fought on battlefields of
up to eight, put together for that round, and the build and cannon phases are played on one's own
island alone. Players go out by Sudden Death and by a cut of the lowest points each round, until one
is left. Designed with the user on 2026-12-05 and **approved; not the next work package**, built
later when appropriate (PLAN §11 item 18). Retired into the ARCHIVE once built.

A mode of its own, like the campaign: never a change to versus rules or hashes.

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
- **First version**: no special towers, no mutators.

## 2. Islands and battlefields

- **One island for the whole game**, generated once from the seed. `generateTerrain` retries a
  failed layout with a new seed, so today the island could differ between player counts; the mode
  needs the island's making split from laying out its copies, so every battlefield stamps the same
  island.
- **Each player has their own orientation** (the user's): a mirroring (`flipX`, `flipY`), drawn from
  the seed as the game begins and **kept the whole game**, so a player's island looks the same on
  every battlefield. That is what lets the board be swapped unseen under the zoomed-in view (§6.2).
- **A battlefield is a predefined grid of blocks** (the user's): each slot takes a player's island in
  that player's orientation; whether the whole is symmetrical does not matter. `gridPlacements`
  already spaces boxes by their size and `minWaterGapTiles` and carries a flip per placement; here
  the flip comes from the player, not the column. A grid for each count from 2 to 8, the short last
  row centred as today; 3 on a grid too (the ring is a versus pattern).
- **A slot** is drawn from the seed and the round.
- **Moving an island is a block copy** at an offset, since its orientation travels with it.

## 3. Rounds and regrouping

- **A battlefield lives from a combat to the end of the next cannon phase**: combat, intermission,
  build, cannon placement. Islands do not touch each other outside combat in free-for-all, and a
  bot's build reads only its own island, so it need not be split for the build phase; the player
  only sees their own island (§6.1).
- **Regrouping after the cannon phase**: the resolution has already decided who went out, and the
  cut is made there, so no battlefield carries an eliminated player's rubble. Then the survivors are
  dealt onto `ceil(n / 8)` battlefields whose sizes differ by at most one.
- **Round 1**: castle choice and the opening cannons are on the first battlefields, dealt at
  random, each player seeing only their own island.
- **Grouping**, a config switch (`grouping`), to be measured in BR2: `random` (always the first
  round), `avoidRepeats` (random without last round's opponents; the expected default, for the
  variance the user wants), `swiss`, `byPoints`.
- **A player's state is moved exactly** between battlefields: the island's walls, rubble, cannons,
  castles and crown; score, the piece schedule, the counts the phases keep, statistics the
  achievements read. Every feature that adds per-player state must add it here too, or it desyncs;
  a test moving a player out and back must give the same hash. Players are numbered afresh in each
  battlefield, and the room tells each connection which player it has become, as it does today.
- **Determinism**: each battlefield is an ordinary deterministic match; the regrouping is computed
  from the seed and the standings. State hashes are checked per battlefield, as now.

## 4. The server

- **One room, many runners**: a battle royale room holds the seats, a coordinator and one
  `MatchRunner` per battlefield; each runner broadcasts to its battlefield's seats. `MatchRunner`
  already takes its seats and a broadcast function.
- **Dropped, as gameplay does not need it** (the user's): recordings, a match's statistics file,
  pause. **Kept**: the state hash, at 0.14–0.18 ms a battlefield every 30 ticks, since without it a
  desync goes unnoticed.
- **Each battlefield's messages are serialised once** and sent to its members as the same string.
- **The regrouping message**: a whole snapshot is 25–28 KB as JSON; the terrain is derivable from
  the seed and the layout, so a battlefield message of the layout, each island's contents and each
  player's state is a few KB. A first version may send snapshots.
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
  **staggering the battlefields**: each begins its combat a few ticks after the one before, the
  transition absorbing the wait, so their phases open on different ticks.
- **A plateau in the intermission**, the build phase played out in advance (ARCHIVE 13zf), which
  staggering moves but does not lessen. This sets a room's capacity: about 0.23 ms a tick for a
  Level 5 bot and 0.4 ms for a Level 8, people costing the server nothing. On one thread with half
  the tick kept spare, about 32 Level 8 bots or 64 Level 5 — and the host is a player's desktop
  app, rendering the game too.
- **In reserve**: bots run only on the host and clients receive their actions, so with no
  recordings nothing needs a battlefield's bots reproducible alone; the room may share one
  `PlanningSlots` in a fixed order and stay deterministic, at the cost of bots waiting longer for a
  plan. Past that, worker threads, a few battlefields each.

The network is not a limit: each client receives its battlefield's commits only, about 30 small
messages a second, as in a versus match.

## 6. The client

### 6.1 Your island alone

In the build and cannon phases the island zoom (ARCHIVE 16j) is held on the player's island, not to
be zoomed out, and one fog layer over everything outside its box hides the neighbours at the screen's
edges: one overlay for every style, nothing per style.

### 6.2 The transition (the user's)

As the cannon phase ends, the new battlefield is prepared out of sight, as a new look is primed
(`Scene.prime`); the boards are swapped with the camera on the island's new position, unseen since
the island looks the same, and the camera **zooms out as combat begins**: the reveal of the
opponents, named by their island banners. After combat it zooms in again, the islands drifting
away. No islands are animated apart.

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

- **BR1 — the island once, grids from players' orientations.** In `sim`; versus hashes unchanged.
- **BR2 — the coordinator and moving a player's state, headless.** A battle royale of bots in the
  harness, exact hashes, a player moved out and back unchanged. Measured: rounds and time against
  §1's table, whether the last small rounds drag, and each grouping rule's skill against luck (how
  often the best level wins among mixed levels).
- **BR3 — the load.** Staggering; the host's tick at 16, 32, 48 and 64 bots of Levels 5 and 8;
  the limits for a room and offline decided; shared planning or worker threads if needed.
- **BR4 — the room and the protocol.** The battle royale room, per-battlefield broadcasts, the
  regrouping message, a person dropping and returning.
- **BR5 — the client.** Your island alone, the swap and the zoom, standings, the end screen.
- **BR6 — lobby, menu and offline.** The lobby's settings, Find a game, a battle royale against
  bots on one's own machine.
- **BR7 — the users' play.**

## 8. Left for later

- **Spectating** a battlefield after going out: a connection with no seat subscribed to a
  battlefield's commits, drawn by the client's watch mode, following one player (the leader, or one
  chosen) at each regrouping with its snapshot. Not in the first version.
- **Teams**: teammates on the same battlefield, building together; pairs fit the grids of eight.
- **Special towers and mutators**: each a new kind of per-player state to move (§3).
- **Achievements and rich presence** for the mode.
