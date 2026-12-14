# Bollfort — design and open work

A multiplayer-only castle siege game after a 1990 arcade game ("the original" in this file),
condensed to a single game mode, with online play, AI opponents, and fully procedural visual
assets.

It is called **Bollfort** (renamed Bollwerk 2026-10-02, ARCHIVE 11zw, and Bollfort 2026-11-03,
ARCHIVE 15zh). The original's name is a trademark of another company: on a lawyer's advice
(2026-11-11, ARCHIVE 15zx) the game names it only in the in-game Credits' disclaimer and the
README.

This file describes **the game as it is now, and what is left to do**. How each decision
was arrived at — with the measurements, and the attempts that were reverted — is in
[`ARCHIVE.md`](./ARCHIVE.md). Where the two disagree, this file is right.

**Values are not repeated here.** Every tunable lives in `config/*.json` behind a strict
schema; quoting numbers in prose only guarantees they drift. This file says what is
configurable and why it matters.

---

## 1. The game

### 1.1 Match structure

2–8 players, free-for-all or in equal teams (§1.8). Empty seats are filled by AI. Three
and four players are the focus. **Every match is a team match internally**: free-for-all
is teams of one, so a rule written for teams is the free-for-all rule too.

Every phase is simultaneous and real-time, and each is preceded by an **intermission**,
during which nothing is playable: shots still in the air land, then a pause, then the
announcement for the next phase crosses the screen. The next phase begins only once it
has left.

```
LOBBY
-> CASTLE_SELECT   pick one of the castles on your island
-> [a wall ring is auto-built around it]
-> CANNON_PLACE    place your opening cannons inside that ring
-> COMBAT          click targets; cannons lob shots at enemy walls
-> BUILD           place wall pieces on your island
-> [enclosure resolved; points banked; a player with no enclosed castle spends a life or is out]
-> CANNON_PLACE    place the cannons you earned, ending early once done
-> COMBAT ...
-> GAME_OVER       last player standing, or the best score at the round cap;
                   everyone out, the best score of all
```

Phase durations are in `ruleset.phases`. The intermission is not decoration: its length
is part of match timing, so every client has to agree on it.

### 1.2 Map

One island is drawn inside a rectangular box from the seed, **trimmed to its actual
land**, and stamped into N placements by translation and mirroring. Both transforms are
exact on a square grid, so every island is pixel-identical at every player count.

- **The map's size is measured, not configured.** It falls out of the island and the
  pattern, so two players get a small map and eight get a large one without either being
  cramped or swimming in ocean.
- `terrain.patterns` gives one arrangement per player count: a **grid** at 2, 4, 5, 6, 7
  and 8, a **ring** at 3. A ring puts every player the same distance from the same two
  neighbours; a grid is tighter but gives edge and middle seats different neighbourhoods.
  A grid's short last row — five players on three by two, seven on four by two — is centred
  under the row above. Five and seven were rings until 2026-09-30, and made considerably
  larger maps; on a grid five share six's footprint and seven eight's.
- **Fair team seating** (2026-10-09, ARCHIVE 12zs). A pattern may serve one team size
  (`teamSize`) and list its fair seatings (`teamLayouts`), one drawn by weight each match,
  the teams dealt onto its groups of islands. **Three teams of two play on a hex of six**
  (`hex`, ARCHIVE 13c): a pair above, a pair below, one island at each side outside the rows,
  the rows `rowGapTiles` apart (8) — teammates side by side or directly opposite, half the
  matches each. The three-by-two grid has no fair seating for three teams; a ring of six was
  fair but as tall as wide (80x86), and a flat hexagon, still fair, nearly so (74–87 x 70–74).
  The users chose room over fairness for a wide screen: the compact hex is 106–111 x 52–56,
  its seats unalike (a side island's partner may stand 84 tiles off where a top pair's stands
  28), and a row gap below an island's height only makes it taller, never fairer. **Four teams of two keep the four-by-two grid**,
  each team one corner and one middle island, in one of the four seatings that keep the
  grid's mirror symmetry (side by side, one apart, diagonal near, diagonal far). Teams of
  three and four are always two teams, head to head, and two teams of two on four islands
  are fair however dealt: those, and free-for-all, are shuffled freely.
- **The island is cut from a rounded rectangle** (`island.cornerRadiusTiles`), its coast
  moved by noise (`coastlineRoughness`, `noiseFrequency`). Rounder and rougher reads less
  boxy but turns neighbours' facing coasts into points with open sea between — at three
  players the strip of water shared by two islands fell from about 120 tiles to under 20 —
  which §1.2's rule on channels forbids. The setting is the roundest that kept it.
  Exact fairness is not required — the higher counts exist for team modes, which rebalance
  by how the teams are drawn — so where the two differ the tighter map wins.
- Islands are separated by a channel of `island.minWaterGapTiles`, guaranteed by
  construction rather than tested for. **The channel must be measured from the land, not
  from the generation box**: an island fills about two thirds of its box, and spacing the
  boxes leaves an ocean between the players. Flight time scales with distance, so an ocean
  means slow artillery and matches that will not end.
- The generation box needs real slack over the target area. An island that nearly fills it
  has its coastline pinned by the frame rather than by the noise, and **every seed then
  produces the same map** — which generates perfectly and is caught only by a determinism
  test. The config validator refuses it.
- Each island carries the same number of castles, and **the starting ring is 8x8 around a
  6x6 interior**, as in the original. A castle sits centred in it, so the free band is
  exactly two tiles wide and a 2x2 cannon spans it: opening cannons _must_ touch the wall.
  That is geometry, not a bot failing.
- No fog of war; every island is fully visible to everyone.

### 1.3 Walls and enclosure

- Walls may only be placed on free land of your own island. You cannot build in or
  interfere with an opponent's territory.
- **The shoreline does not count as wall.** Enclosure is a flood from the map border
  across every non-wall tile — water included — and any castle not reached is enclosed.
- **The wall must turn its corners.** The escape flood is 8-connected while the wall is
  not, so the sea slips between two blocks meeting at a point: a diagonal join does not
  seal.
- A single sealed region containing K castles counts as K castles. Separate regions stack.
  This is the central tradeoff: a wide loop earns more cannons but leaves far more
  perimeter to repair each round.
- **A pocket — sealed ground with no castle in it — is territory for every purpose** (guns
  stand and fire there, its tiles score) **while its player holds a sealed castle
  somewhere**, as in the original (`enclosure.castlelessRegionsCount`). It is the island's
  player's alone, never a teammate's by way of their castle, and it never keeps anyone in
  the round: a player whose only sealed ground is pockets has failed, and loses the pockets
  with their last castle.
- **Orphaned wall is swept** between build and combat, in one pass: every block with fewer
  than two orthogonal wall neighbours is marked against the board as it stands, then the
  marked blocks go together. A run of three keeps its middle; a spur loses only its tip.
  Cascading instead takes far too much and means half-built wall can never carry across a
  round. Stranded wall is left standing as an obstacle. Orthogonal deliberately: that is
  the connectivity which makes a wall a wall, and it means **a loop enclosing anything can
  never be swept**.

### 1.4 Cannons

- 2x2 footprint, placed inside your own enclosed territory, including the opening ones.
  The game builds your starting ring, but every cannon you own you placed yourself.
- **Indestructible.** Only walls are damaged; castles and cannons are not.
- Reward per build phase is in `ruleset.cannons`: a fixed number for the **main castle**
  — the one the player chose, afresh after each continue — while it is sealed, and fewer
  for every other sealed castle, as in the original (`firstRewardForMainCastle`,
  `cannonReward`). A player holding other castles with the main one breached earns one
  a castle. The main castle wears a crown in every style, sealed or not.
- A cannon **not inside its owner's territory** (a castle's region or a counting pocket,
  §1.3) at a resolution is **inert**: it cannot fire,
  is not destroyed, and reactivates if re-enclosed. Breaching a leader's wall silences
  their guns, and with them their gun points (§1.7). This is the game's main corrective and the source of most bot trouble.
- Firing: click a target; the nearest ready cannon fires. A cannon is ready only when it
  has no shot in flight — **there is no separate reload, so flight time _is_ the rate of
  fire**. Tune it against shots per cannon in round one, not against a match average.
- Flight time scales with distance. Unlimited range. A shot destroys exactly the tile it
  hits; wider craters remain available through `shots.craterPattern`.
- **Only an opponent's wall can be damaged.** `fire()` refuses a target on your own
  island, and an impact clears a wall only if a live opponent owns it — so a wide crater
  cannot reach your own, and an eliminated player's unowned rubble is indestructible.
  `shots.damagesOwnWalls` turns this off; self-inflicted damage never scores either way.

### 1.5 Continues

Failing to seal a castle spends a life rather than ending the match. The island is wiped —
cannons, shots in the air, and the wall itself — a castle is chosen again during the
coming cannon phase, a fresh ring goes up, and the player places the opening count plus
one cannon for each life already spent. Out of lives, failing is final. A host picks one
to five lives in the lobby, beside the rounds (`elimination.continues`, 2 by default, bounded
by `lobbySettings.continues`; ARCHIVE 12zp).

A continue also **rewinds that player's piece schedule to round one**, so somebody
starting again gets the small pieces they need to close a ring while whoever has survived
longest goes on drawing the wide ones. That makes the schedule a personal difficulty ramp
keyed to how long you have held on — and it is why `build.sharedPieceSequence` is false.
The schema refuses the two being true together.

A player who lets the cannon phase run out without choosing gets a castle and guns picked
for them from a seeded stream, so hesitating does not cost a second life.

### 1.6 Build pieces

Tetromino-like wall pieces, drawn from a bag that **widens by round** (`build.sizeSchedule`)
— small pieces early, large ones late. That is the game's difficulty ramp.
`pieceAt(ruleset, seed, round, index)` is a pure function, so a client regenerates its own
queue rather than receiving it, and the match state stays a fixed size however long a
match runs.

Note the consequence: **one-cell pieces stop being dealt after the early rounds**, so a
one-tile gap with no free neighbour cannot be filled at all.

**Overtime.** When the build clock runs out, every player may still place the one piece
they are holding, within `build.overtimeMs` (3 s); no further piece is dealt, and the
window closes early once everyone still in has used it. Added after human play: a piece
being lined up as the clock hit zero was simply lost, which was frustrating out of all
proportion to what it decided. It gives everyone slightly more wall per round, which the
measurements of 11.2 will be taken with. That is why a cannon jammed
against its own wall is a defensive problem and not merely an ugly one.

### 1.7 Scoring and the round cap

A match ends at the resolution of round `scoring.maxRounds` (default 10; a host picks 5
to 20), or earlier when one player is left. **The cap is the main win condition, not a
tie-breaker**: most matches reach it, so the scoring formula is the game's balance and
elimination the exception. At the cap the highest score among those still in wins, and a
tie is a shared win — which is not a draw. **A player who is out cannot win however many
points they had** while anybody is still in, which keeps attacking worth it for somebody
behind. **When everyone is out, the points decide** (the user's, 2026-12-02), however early
each went out — whoever went out early has usually banked far less — and a tie is shared
(`elimination.allOutOnPoints`, the match ending `all_out`; tournaments place such a match by
score alone). It replaced a draw whatever the scores, which Sudden death made common;
`simultaneousIsDraw` still decides for recordings made before.

Points are banked at each build-phase resolution, after the sweep, by every player holding
a sealed castle:

- `wallPoints` (2) for each **opponent's** wall tile they destroyed that round;
- `tilePoints` (1) × **total enclosed tiles**, across every region they hold, **not
  multiplied by castles**: a tile counts once however many castles hold it. An enclosed
  tile is `territory === id + 1`, castle and cannon footprints included, so placing a gun
  never costs points — and pockets included (§1.3);
- `gunPoints` (5) × their **guns firing** after the resolution (`cannon.active`): the guns
  just earned are not placed yet and do not count. So a castle pays through the guns it
  earns, round after round, and a breach that silences a leader's guns takes their points.

Until 2026-10-14 territory was tiles × castles, which grew with the square of the castles
held, so a minimal ring round an outer castle doubled everything already held and one
flawless round decided a match (ARCHIVE 13zd, its design 13ze).
`scoring.castleMultiplier` and `gunPoints` default to that old rule in the schema, so that
recordings made before it replay; the default ruleset sets the new one. The formula is
`heldPoints` (`sim/src/scoring.ts`), which the bots value walls by too.

Failing to seal forfeits the round's points, damage included
(`scoreDamageOnFailedRound` turns that off), and spends a life as usual — in the final
round too. The HUD shows banked scores only, never a running tally that could still be
forfeited. `maxRounds: null` lifts the cap for tests; no host can choose it.

### 1.8 Teams

- **Equal teams only**: a team size needs at least two teams, so within 2–8 players size
  2 allows 4, 6 or 8; size 3 only 6; size 4 only 8. Odd counts are free-for-all.
- **No attacking a teammate in any way**: `fire()` refuses a teammate's island, an impact
  never clears a teammate's wall, bots never target one.
- **A shared score**, the sum of each member's own (their tiles × their castles, plus
  their damage).
- **Pooled lives**: a team starts with the sum of its members' continues; a member who
  fails spends one, and their own island is wiped as in §1.5. **A member failing with the
  pool empty goes out alone** (the user's, 2026-12-03): their island stays rubble, their
  banked points still count to the team's, and the rest play on and may still win, a win
  every member shares. Where fewer lives are left than members failing in one round, who
  gets one is drawn from the seed, never the lower seat. Until then the whole team went
  out, sealed members included; `elimination.teamOutTogether` keeps that for older
  recordings. The continue bonus counts the team's lives spent, capped by
  `elimination.maxExtraCannons` (3).
- **Helping build**: a player may place pieces on a teammate's island, from their own
  queue. `teams.crossIslandBuild` says who may — `humans` by default, since a bot laying
  wall against a person's plan would be infuriating. The wall belongs to the island's
  owner, not the placer, so every other rule treats it as theirs. Cannons stay on your own
  territory.
- **Teams belong to seats; the host chooses who sits where.** Teams are seats in order
  (teams of two: seats 1–2 are Team A, 3–4 Team B), shown as one column each, and the host
  picks the occupant of every seat — a bot or any person at the table, by name — swapping
  with whoever sat there (`configure.move`). A bot keeps its skill when it moves. There is
  no per-seat team choice: moving one seat's team always unbalanced them, so it could only
  ever be refused. Which island each seat gets is shuffled at the start (§6), and the
  lobby's map shows the deal. Random islands were measured to decide nothing (ARCHIVE 10u).
- **Shown** by colour families — each team one hue, each member a shade — plus a team letter
  over every island, a roster grouped by team, and team wording on banners and the end
  screen. **The letter is the lobby's**: `denseTeams` numbers the host's labels in label
  order, so Team A in the lobby is Team A in play whichever seats the shuffle dealt where.

---

## 2. Technology

| Layer      | Choice                                                          | Rationale                                                                                                       |
| ---------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Language   | TypeScript 5.9.3, end to end                                    | One simulation shared by server, client, AI and tests. Pinned below 6 while `typescript-eslint` requires it     |
| Client     | Vite + PixiJS v8                                                | WebGL batching and filters for shots, explosions, water                                                         |
| Server     | Node + `ws`                                                     | Tiny protocol surface; a hand-rolled room layer beats fighting a framework's state-schema system on a tile grid |
| Transport  | WebSocket, JSON v1                                              | Input is about one message per second per player; binary is unnecessary                                         |
| Validation | zod, server-side                                                | Never trust a client message                                                                                    |
| Tests      | vitest                                                          | Fast, TS-native                                                                                                 |
| Packaging  | npm workspaces                                                  | Internal packages export TypeScript source, so there is no build step between them                              |
| Deploy     | Docker, one process serving the static client and the WebSocket | Fly.io / Railway / self-host                                                                                    |
| Desktop    | Electron, a portable file for Windows and Linux                 | A host needs no Node or terminal; built on demand for major versions (CLAUDE.md, Making a release)              |

Authoritative server, **no rollback netcode needed**: both phases are simultaneous but not
twitchy, and a shot's flight time absorbs RTT entirely.

---

## 3. Repository layout

```
Bollfort/
├── config/            every tunable, as JSON behind a strict schema
├── assets/audio/      audio cues, committed — the image builds from a clean checkout
├── packages/
│   ├── config/        zod schemas, typed defaults, cross-file validation
│   ├── sim/           deterministic core — no DOM, no Node, no I/O
│   ├── protocol/      wire messages and validators
│   ├── ai/            bot logic
│   ├── analysis/      per-round match statistics, shared by the server and the harness
│   ├── server/        authoritative match server, and the recorder of every match
│   ├── client/        renderer, UI, procedural asset generators
│   └── desktop/       the desktop app for releases: the server behind a window
├── tools/headless/    bot-vs-bot harness for balance tuning and soak tests, and replays
├── recordings/        recorded matches and their statistics (git-ignored; §9)
├── .github/workflows/ CI, and release builds of the desktop app on demand
├── CREDITS.md         the attribution and the audio's credits, made from the manifest
└── Dockerfile         build the client, bundle the server, ship three directories
```

---

## 4. Configuration

**No rule is hardcoded.** Every tunable lives in `config/*.json` behind a strict schema —
an unknown key is an error, not a silently ignored one. The ruleset travels in the match
snapshot, because a client on different rules would desync rather than merely look wrong.

| File                   | Governs                                                                                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ruleset.default.json` | Phase lengths, cannon rewards and footprint, shot flight and damage, the piece catalogue and its size schedule, enclosure rules, elimination and continues, scoring and the round cap |
| `terrain.default.json` | Island size and shape, the generation box, castle placement, the starting ring, the per-player-count pattern table                                                                    |
| `ai.default.json`      | Bot skill as a table of levels (pace, aim, judgement, sloppiness, carelessness) interpolated between anchors, and the personality traits: risk, targeting, cannon space               |
| `art.default.json`     | Palettes, per-player colour ramps and each style's own over them, sprite generator parameters                                                                                         |
| `audio.manifest.json`  | Cue names to files, and a credit for every file; see `assets/audio/README.md` for what fires each one                                                                                 |
| `server.default.json`  | Ports, room limits, rate limits, the delay before a bot takes a dropped seat, and the bounds of what a host may set in the lobby                                                      |

`validateConfigBundle` checks what a single file cannot: that there are at least as many
player palettes as allowed players, that every playable count has a pattern, that a cannon
fits inside a starting ring, that the island does not fill its generation box, that the
lobby's round bounds include the ruleset's own cap, and that every audio cue in code exists
in the manifest, and that every credit names a file a cue loads.

---

## 5. `packages/sim` — the deterministic core

### 5.1 Determinism is not negotiable

`(seed, ruleset, ordered input log)` must always produce one identical match. The server
sends **actions and the tick they landed on**, not board state, and every client replays
them — so any nondeterminism is a desync, not a cosmetic bug.

- `Math.random`, `Date.now` and `performance` are banned in `sim` and `ai` by lint rule.
- `Math.sin/cos/sqrt` are implementation-approximated per spec, so `trig.ts` and `math.ts`
  provide exact replacements.
- Every tile layer is a typed array sized `width * height`; no floats in state.
- Every 30 ticks the server sends a state hash and clients check it.

Anything the sim must choose for a player — the fallback castle when somebody runs the
clock out, for instance — comes from `streamFor(seed, name)`, a pure function, so a replay
reproduces it like any other choice.

### 5.2 Core algorithms

- **Terrain**: noise inside a box, thresholded to a target area, eroded, largest component
  kept, castles placed by farthest-point sampling, then trimmed and stamped into the
  pattern.
- **Enclosure**: 8-connected flood from the border across non-wall tiles. What it does not
  reach is enclosed. Re-run whenever wall changes.
- **Sweep**: one marking pass over the wall graph, described in 1.3.
- **Shots**: flight ticks from distance; on impact the target tile is cleared if it is
  wall. The shooter is known; the wall's owner must be read _before_ it is cleared.
- **Resolution of a round**: resolve enclosure, award cannons, spend lives or eliminate,
  strip the eliminated, re-apply enclosure, sweep, re-apply enclosure, bank points, then
  check for the end of the match — one player left, or the round cap.

---

## 6. Netcode

The server owns the match. Clients send intents; the server validates, stamps a tick, and
broadcasts. **The server overwrites the `player` field of every incoming action with the
sender's seat**, so a client cannot act for someone else.

- **Nothing derivable is transmitted.** Terrain and the piece queue are regenerated from
  the seed; the snapshot carries only what cannot be derived.
- Clients run one tick behind the server's confirmed tick and apply committed actions,
  and **catch up at once on anything beyond two ticks** (`CATCH_UP_MARGIN_TICKS`): a
  backlog played only at the page's own clock never shrinks, and the second spent
  building the board as a match opens stayed as a delay on every click (ARCHIVE 11zg).
- **The connection is shown beside Pause** in an online match (`network.ts`): a dot and a
  word, green "Online" with the round trip, amber for a slow one or a page falling behind,
  red for a bad one or "Out of sync" (`art.hud.network`). It was 11 px of grey in the
  HUD's far corner, and nobody saw it say the hosts were behind.
- A dropped seat is handed to a bot after a few seconds (`reconnect.botTakeoverDelayMs`), so
  the match does not stall; the player gets their seat back whenever they reconnect, for the
  rest of the match. A two-minute limit on that was configured and never applied, and was
  removed rather than enforced (2026-10-07).
- **The pause switch** (the user's, 2026-12-04, ARCHIVE 17c): every room's host — a single
  match's, a tournament's, a campaign's — has a switch, off by default and remembered for their
  next room. **On**, anyone at the table may pause a running match and anyone resume it — Esc, or
  the button beside the Sound switch; an overlay names who paused. **Off**, a match of two
  people or more is never paused: Esc opens the menu for its player alone, the match going on
  behind a lighter veil. One person at the table — on this computer, or alone with bots in a
  room, counted as the pause is asked for — may always pause. Every timer is in ticks, so a
  paused room simply steps none: bots, phase clocks and a bot's takeover of a dropped seat all
  wait, and a recording gains nothing. Moves sent while paused are dropped, not queued. A pause
  made by somebody who then drops holds until anyone resumes. Offline, the local match is not
  advanced.
- Rooms are found by a short code from an alphabet chosen to avoid ambiguous characters,
  or from **the open games browser** in the menu: every room is **public**, listed while
  being set with a seat free — the switch for a private one was taken out (the user's,
  2026-10-28: the game is served only among friends, and a room leaves the list once its
  match starts or it is full); `&private=1` keeps one unlisted for tests. The menu polls
  `/api/rooms` over plain HTTP every few seconds (it has no socket open); without a server or
  on another protocol the list says so and the room code's Join is disabled, not hidden. A room
  that filled or started before a Join from the list lands says so, back in the menu,
  whose list is fresh as it opens.
- **One lobby for online and offline.** The lobby is one screen (`lobbyMarkup`) fed by a
  room when a server answers with a welcome within two seconds, and by a table held in the
  browser when not. Both change the table through one rule, `reshapeTable` in config. A
  room nobody else joined is played locally when the host starts it. Solo play never needs
  a network.
- **Seats are shuffled onto islands at the start**, seeded from the match seed, server and
  local alike. The sim's invariant that player p owns island p + 1 is untouched — it is
  the seats that move, and the server tells each connection which player it has become.
- **The seed is fixed when the table is set, not when the match starts**: a room draws it
  at creation and a local table from the browser's entropy as the lobby opens, and the
  host may draw another or type one (`configure.seed`; `?seed=N` for testing). Since
  terrain and the seat shuffle follow from the seed alone, the lobby shows the map that
  will be played and which island each seat gets, in the colour it will play.
- **Seats are held where the host put them** until the start: a newcomer takes the lowest
  free seat, somebody leaving moves nobody, a shrinking table brings anyone beyond it into
  a free seat, and whoever is moved is sent a fresh `welcome` with their new seat.
- **The host may put a bot in their own seat** (`configure.hostBot`) and watch: the server
  marks the seat a bot's, ignores the host's actions, and keeps it the bot's if they
  reconnect. With nobody else at the table that is a match of bots alone, which replaced
  the separate "watch the bots" button.
- **Lobby settings are a mechanism, not a special case**: an explicit list of typed
  settings (`config/src/settings.ts`), bounded by `server.lobbySettings`, accepted only
  from the host before the start, refused whole when out of bounds, and applied over the
  server's ruleset — which is re-validated and travels in the snapshot. `maxRounds`,
  `teamSize` and `continues` exist. Game speed will not join them (decided 2026-10-01): the game is
  played at one speed.

---

## 7. `packages/client`

Twenty-four visual styles behind one `Theme` interface: the scene owns the camera, the layer
stacks, dirty tracking and input mapping; a theme owns only what things look like. **The
client as built — every style, the HUD, the menus, the lobby, the match's presentation — is
described in [`CLIENT.md`](./CLIENT.md)** (moved out of this file 2026-12-09, ARCHIVE 17i;
older references to "PLAN §7" mean it). How to draw a style cheaply is in
[`RENDERING.md`](./RENDERING.md).

**Rules every style keeps**, so the looks can swap mid-match:

- **A player keeps their hue across the look swap.** If red became magenta under the
  banner, nobody could follow who is who. A theme may restyle a player's colour — neon,
  ink, pastel — but not change it; the eight colours and the team families must stay
  distinguishable in every theme.
- **Information stays readable**: the flood of newly sealed ground, where your own
  shots will land, the overtime border, the aiming cursor. These are shared helpers in
  `theme.ts`; a theme restyles them only where it keeps them legible.
- **Land, sea, wall and sealed ground tell apart at a glance**, including in a dark
  theme.

---

## 8. `packages/ai`

Bots play through the same validated action API as a person, so they cannot cheat by
construction, and the soak asserts they never ask for a move the rules refuse.

- **Sealing is a minimum cut.** Enclosure is an escape flood, so sealing is cutting every
  path: buildable tiles get capacity one, everything else infinity, and the minimum cut
  between border and castle is the smallest wall that works. Built over the bot's own
  island alone, which is exact and far faster than the whole grid, and once a plan: every
  wall a plan weighs is cut on one graph and remembered for it (`SealPlanner`, ARCHIVE 12w).
- **A minimum cut is the _tightest_ wall that works** — which is exactly the wall with
  nowhere to put a gun, and the most fragile one. Nearly every bot problem traces back to
  this. Once sealed, `widestAffordable` asks for room first and gives it up a tile at a
  time until the plan fits the phase's budget.
- **But when breached, the tightest wall that keeps the guns comes first**, and room is
  bought once something is sealed. Asking for room first is what lost a quarter of all
  rounds 1–3 cells short (ARCHIVE 10s). A bot counts its sealed castles with
  `computeEnclosure`, never from `enclosedCastles`, which landing shots do not refresh.
- **A wall is never planned through a tile no piece can cover** (`markUncoverable`,
  `coverable`): a shot's hole between wall and sea or gun takes no piece once one-cell
  pieces stop, and a third of failed rounds ended on one; the plan routes round it from the
  start (ARCHIVE 13zg, A).
- **Once sealed, the wall is widened before it is thickened** (`widensWhenSealed`, `widen`):
  the most valuable wall the phase can finish — the standing wall pushed out to take in
  another castle, or a stretch of land beside it — if worth 1.1× what is held. Building
  outside a sealed wall leaves it whole, so it needs no bail-out. One such bot against two
  without won 65 of 96 at Levels 5 and 8 (ARCHIVE 13zg, B).
- **Cannons are never pinned when there is any alternative**: a spot beside a wall block
  with nothing buildable beyond it is where one shot makes a hole only a one-cell piece
  fits. Then clearance from wall and shore, then range.
- **Attacking is a 0-1 BFS** from the border, free across open ground and one per wall
  block, which finds the thinnest part of a defence. One shot per tile: a shot destroys
  exactly the tile it hits, so a second is always wasted.
- **Pace is in human units** — milliseconds per placement, scaling with piece size — so a
  bot slows as the piece schedule widens, for the same reason a person does.
- **A table's bots share their plans** (`PlanningSlots`, `ai.plansPerTick`): a wall's plan or
  a castle's choice costs about 5 ms, and a room cannot send a tick before its bots have
  thought. Everyone is dealt the same pieces, so bots of one level fell due on the same
  ticks all phase; now a bot finding none left waits a tick, and they fall out of step. They
  take their turns in player order rotated by the round (`turnOrder`), so the same ones do
  not always wait (ARCHIVE 12p); every driver takes them through `takeBotTurns`, and seats
  a table through `dealSeats` (ARCHIVE 12w).
- A bot **does not idle while anything is worth building**. Choices are tried in turn —
  the plan, thickening, the next castle (up to every castle on the island), more room,
  and finally any tile against the outside of its wall — skipping tiles already found
  unreachable, and a failed fit falls through to the next rather than pausing.
  Affordability governs whether to commit to a plan over staying alive; it does not govern
  spending time nobody else wants.

**Teammates are never targets**, and cannons face the other teams' castles. Bots build
only on their own island, so they never help a teammate, whatever the rule allows.

**A bot is a skill level and a personality** (11.6). **Skill, Level 1–10**, chosen per seat
in the lobby: pace, aim, replanning, judgement, and at low levels sloppiness — a worse fit
now and then — and carelessness, the chance of a castle taken at random or a gun placed
half by chance, fading from always at Level 1 to never at Level 5 (ARCHIVE 12h). A table of anchors in `ai.default.json`,
interpolated between (`skillAt`); Level 5 is the old gunner, 8 the marshal, 2 the recruit.
**Personality**, dealt from the seed for the whole table (`dealPersonalities`) and hidden
until the end, each trait from a bag so a table is mixed (ARCHIVE 11zi): risk (defensive thickens until no way in takes fewer than two shots, then expands;
offensive widens its wall while repairing a small breach and reaches for more castles,
the old baron) and targeting (point-maximizing, strategic, finisher, grudge, each half of
its aimed shots, the rest by the neutral rule), and cannon space (max cannons walls up to
two pockets for guns against its own wall, `pocketPlan`; secondary asks less room and
thickens first; balanced as before). `botProfile` compiles the two into what the bot
reads. Measured 2026-09-25 under the old tiers at three players, both seats: marshal beats
two gunners 29 of 40, baron 28; gunner beats two recruits 9 of 12. Records in the archive
from before 10l are historical.

---

## 9. Testing

- **Unit** — enclosure golden cases, sweep geometry, placement validation, crater
  application, reward maths, scoring.
- **Determinism** — `(seed, ruleset, input log) -> state hash` must be stable; recorded
  logs are replayed in CI.
- **Property/fuzz** — random valid input streams; assert invariants.
- **Terrain** — generated maps satisfy every fairness constraint across many seeds at
  every player count, and **vary between seeds**, which is a different question from
  fitting.
- **Server integration** — in-process fake sockets: join, reconnect, rejected inputs,
  bot takeover, a full table.
- **Headless harness** — `tools/headless` runs bot-vs-bot matches without rendering.
  `--stats FILE` writes a row per player per round at each resolution; prefer it to
  watching. Watching is for forming the hypothesis.
- **Recorded human play** — every match is recorded to `recordings/` as it runs: the
  server writes its rooms' matches, and a local match sends its lines to the server that
  served the page. When a match ends the server writes its statistics beside it
  (`<id>.stats.csv`); `--replay FILES|DIRS` does the same by hand, and checks each replay
  exact. `recordings.enabled` in the server config turns it all off. Recordings replay exactly
  only against the code that made them, so **the server stamps every header with its
  commit** (`-dirty` with uncommitted changes; `BOLLFORT_COMMIT` in the image, which has no
  repository), and `--replay` names it, and says to check it out when a replay diverges.
  A person's seat has no pieces budget, and its cell in the table is left empty.
  **A recording's format names its fingerprint**: format 1 (before 2026-10-07) carries
  version 1 of `hashMatchState`, which left out each player's piece schedule and a few
  counters; format 2 carries version 2. Each is checked against its own, and the ruleset
  keys removed since (`RETIRED_RULESET_KEYS`) are dropped from an old header as it is read,
  so every recording still replays exactly against the code that made it.

Tests state expectations as ASCII pictures where the subject is geometric
(`stateFromAscii`, with an optional island overlay for walls and castles that belong to
someone other than island 1). A test that asserts "failing to seal ends your match" needs
`withoutContinues`, and so does anything measuring the piece-size ramp; anything about
elimination or long matches needs `withoutRoundCap`. Enclosure in real play is checked at
every resolution against an independent search, not only on unit pictures.

---

## 10. Milestones

| #   | Goal                                                      | State               |
| --- | --------------------------------------------------------- | ------------------- |
| M0  | Scaffold, config schemas, CI                              | Done                |
| M1  | Simulation core                                           | Done                |
| M2  | Playable locally, placeholder art                         | Done                |
| M3  | Style abstraction, then procedural art                    | Done                |
| M4  | Online multiplayer                                        | Done                |
| M5  | AI opponents                                              | Done                |
| M6  | Full scope: 2–8 players, audio, lobby, Docker, deployment | Done                |
| M7  | Balance pass                                              | Done (ARCHIVE 12h)  |
| M8  | Team mode, and one lobby for online and offline           | Done                |
| M9  | Visual pass: phase themes, banner wipe, effects, lobby    | Done (ARCHIVE 11h)  |
| M10 | Alternative visual themes: Night, Blueprint, Cyberpunk…   | Done (ARCHIVE 11h)  |
| M11 | UI and effects polish: roster, combat aids, summary…      | Done (ARCHIVE 11h)  |
| M12 | Second visual pass: scenery, atmosphere, Toy bricks       | Done (ARCHIVE 11w)  |
| M13 | Bots as skill levels and personalities                    | Done (11.6)         |
| M14 | A desktop app for releases                                | Done (ARCHIVE 11zt) |
| M15 | More languages: German                                    | Done (12g)          |
| M16 | UPnP for hosting without touching the router              | Done (ARCHIVE 12j)  |

---

## 11. Open work

**Where to start (2026-12-09).** The latest release is **v0.11.2** (2026-11-20, protocol 37); the
code since is at protocol 65, and the next release is to be cut from it. The users' decisions of
2026-12-09 (ARCHIVE 17i): the campaign, solo and co-op, the mutators, and every mode before them
(single matches, tournaments) are tested in several sessions and **closed**; the campaign is
approved as it is, co-op's colours included (walls, ground and castles in the first player's
colour); the menu is approved as it is, and its online-only states (the open games listed, a room's code,
a tournament match's end, Rematch) were tested with the real server, closing item 5; **the battle royale is kept out of the next release**
until it is properly tested — `royale.menuButton` on for the users' tests, switched off as the release is cut, its
config test changed with it. The release history, and every finished item of this list under its old
number, are in ARCHIVE (17i for the items finished by 2026-12-09). Still open:

**Item 8 — Steam** (`docs/STEAM.md`; a free release, the whole game and every style, no DLC): N, R, K,
B, T, C, S1–S3 done, the store's material ready (`docs/STORE_PAGE.md`). **Open**: the rest of S4
— waiting on Valve's answer to the Steamworks registration (2026-11-11): the fee, the App ID,
the release job's Steam upload (STEAM.md §9.2), the store page typed in — then S5; and AC5, the
achievements entered in Steamworks (`docs/STEAM_ACHIEVEMENTS.md`, 50 of them, AC6 the
campaign's). **The supporter styles** (STEAM.md §6.1, a pack decided later, the trademark and
tax questions first): the first style built in `supporter/`; next the users' play of it, then
the next style (SP4).

**Item 9 — The dearest styles made cheaper — later** (ARCHIVE 16v–16w; PF1, PF2 done, PF5 closed):

- **PF3 — the walls drawn again at a hit**: an island's walls whole, 26 000–42 000 vertices in
  Sakura (render 12 ms at the 99th percentile), 11 000–15 000 in Halloween, 10 000 in
  Chocolate. First an island's walls in a few parts (`IslandParts`), so a hit draws one; blocks
  stamped by their neighbours only if that is not enough.
- **PF4 — each switched off and measured first**: Chocolate's fall and shine and Halloween's
  flowing terrain, drawn every frame, as stamps.

**Item 14 — Campaign mode — approved** (`docs/CAMPAIGN.md`; the users', 2026-12-09, as it is). Left,
checks only, no tuning unless the users' play asks for it: Back to the room under Steam tried
on the bench (STEAM.md §3.4); the campaign's achievements' thresholds checked against the
users' recorded campaign levels (`--replay recordings/ --achievements`). The open questions
of CAMPAIGN.md §17 stay for feedback.

**Item 16 — Skipping the cannons left — kept** (ARCHIVE 17h; `cannons.skipAfterMisses`, `skip_cannons`,
protocol 48; bots of Level 5 and up skip too, `ai.cannonSkip`). Explained by a page of How to
play's Combat (ARCHIVE 17k); deliberately not in the tutorial, nor in words beside the skip meter (the user's). Done.

**Item 18 — Battle royale — built, out of the next release** (`docs/BATTLE_ROYALE.md`; experimental,
`royale.menuButton`). Solo tested by the users (2026-12-09). **Open**: Duos with the users
(BRT4), the leaderboard's timings (BRL4), the hand-over's session (BRH5); the rest in
BATTLE_ROYALE §13, later (the user's); its five achievements are built (AC7, STEAM_ACHIEVEMENTS §4.4,
ARCHIVE 17q). A crash, or a host quitting while
still in, still ends the game (accepted, §11.2). For later, with budget: a dedicated server
running the battle royales — its bots make the processor the cost; whether the Steam build can
reach such a server is unverified.

**Item 19 — Many languages, for the Steam release** (the users' decision, 2026-12-10). Languages
are added in descending popularity among Steam's players, French among them again (it was
dropped only for want of a reader); Chinese, Japanese and Korean are to be supported, Arabic and
Hebrew are not (a mirrored interface is too many changes). Translations are the AI's, as good as
it can make them, and the community is asked for corrections, taken in as they come. Hessian
stays in the list as any other language. The steps, in order:

- **L1 — one language table — done**: `LANGUAGE_TABLE` (`languages.ts`) holds each language's
  own name, `Intl` tag, page `lang` and Steam word; `INTL`, `PAGE_LANGS`, `STEAM_LANGUAGES` and
  `languageOfSteam` read it, and the tournaments' dates and the achievements' numbers no longer
  take every language but English for German.
- **L2 — one place reading the texts — done**: `localeFiles.ts`, used by the configuration, the
  desktop window and its quit dialog; a style's own texts by `LocalesSchema` (the supporter
  styles still list `{en, de, hes}` themselves and should switch). A test fails on a file in
  `config/locale/` without a row. A language is now its file, its row and one import line.
- **L3 — the texts out of the workers — done**: `locales` at `@bollfort/config/locales`, not
  the index, so the workers no longer carry every language: botWorker 616 → 372 kB,
  royaleBotWorker 621 → 378 kB, roomWorker 692 → 448 kB, the desktop's bot worker 1.60 →
  1.43 MB. Loading a language only when chosen, for the web page, is left until it is wanted.
- **L4 — the chooser — done**: `data-ui="pick"` in `choices.ts`, one button showing the
  language in use, opening every language as a grid in a window over the Options (each named in
  itself and marked with its `lang`), Close its way back; a controller's focus starts on the one
  in use, Back and Esc close only it. Fifteen languages fit in three columns, unscrolled, at
  1024×768 and 1280×800, tried with fake options and a fake pad in Playwright.
- **L5 — the translators' tools — done** (`docs/TRANSLATING.md`): a `draft` flag in the table
  (offered nowhere, `&lang=` only, its missing texts allowed); `config/translation/` with a
  glossary (the German and Hessian terms of ARCHIVE 12g), notes on 52 keys, and for each
  language the English each text was made from, so a changed English shows the translation
  outdated, with what the English said. `npm run texts` shows English beside the languages
  chosen, fills missing texts and the plural forms a language's rules ask for, marks a text
  still right, and has `--status` and `--mark`. Every plural must have each form its language's
  rules ask for (a test). Outdated texts are reported, never enforced by a test (the user's,
  2026-12-10). Corrections come by a GitHub issue form, collected into a suggestions
  file and reviewed in the page. Found by the glossary, left to the user: German says
  "umschlossen" in the banners but "ummauert" in How to play for the same thing.
- **L6 — every language looked at — done**: the German screen test runs for every language but
  English (`languages.test.ts`), what each screen must say read from the language's own file;
  `&pseudo=long` (accented, a third longer) and `&pseudo=cjk` (Chinese characters, no spaces,
  the page Japanese) show what translations will do before they exist; `tools/screenshots.sh`
  takes `GAME_LANG`, `PSEUDO` and `SIZE`. Chinese, Japanese and Korean: `--script-font`, Noto
  Sans by the page's `lang`, in every font stack before its generic family (76 stacks; a test)
  and in the six Pixi texts that carry words (`withScriptFont`), their characters fetched for
  the canvas as the language is chosen; Korean breaks lines between words. The fonts themselves
  come with the first language of their script (`docs/TRANSLATING.md`): all four added 18 MB to
  the build, 86 → 104 MB, for no language yet. Tried: with `&pseudo=cjk` the page drew in Noto
  Sans JP, 28 of its files fetched; in German none. Seen with `&pseudo=long` at 1280×800, to
  check against each real language: the menu's Resume row and the tournament's Knockout choice
  run past their panel's edge (the menu's columns are as wide as their words, the user's
  design); every other text went through `t`.
- **L7 — the languages themselves**, one at a time, each committed as a draft and taken out of
  draft once the user has looked at it. **French first** (the user's, 2026-12-10): an easier
  language in our own script, to prove the whole path. Then in Steam's order of popularity, by
  [the ranking of November 2026](https://games.logrusit.com/en/news/the-most-popular-languages-on-steam/)
  (English 39.5%, German 2.9% done; Arabic never): Simplified Chinese 21.9%, Russian 10.2%,
  Spanish of Spain 4.7%, Brazilian Portuguese 4.3%, Japanese 2.3%, Polish 1.8%, Korean 1.3%,
  Turkish 1.3%, Traditional Chinese 1.3%, Latin American Spanish 0.9%, Thai 0.9%, Ukrainian
  0.8%, Italian 0.7%, Czech 0.6%, Hungarian 0.4%, European Portuguese 0.4%, then Swedish, Dutch,
  Danish, Vietnamese, Indonesian, Finnish, Romanian, Norwegian, Greek and Bulgarian, below 0.3%
  each. Where to stop is to be decided as we go. Two need more than a text file: **Thai** has
  its own script, written without spaces, so it wants a Noto Sans Thai script font as the CJK
  languages do, and the line breaking checked; **Vietnamese** stacks diacritics that several of
  the styles' typefaces may lack, so it is to be screenshot in every style. Steam has separate
  words for both Spanishes and both Portugueses (`spanish`/`latam`, `brazilian`/`portuguese`),
  and each is a language of its own here. Each with its Steamworks files and the store
  page's languages, and the supporter styles' texts in it too (translated and marked with
  `--supporter`, committed in `supporter/`).
  **French — done** (2026-12-10): released at once, not as a draft, and not read by the user
  (the user's). Its 1,342 texts and the styles' 71, translated by AI in four parts and
  then made to agree (_château, mur, encercler, manche, partie, salon, championnat,
  corsaires_, the glossary's column); _tu_ to the player, _vous_ in the styles' shouts to
  everyone, as German's _ihr_. French typography: U+202F before ! ? ; and U+00A0 before : and
  inside « », so a mark never starts a line. Nothing breaks on them: Pixi wraps only at
  breaking spaces, the client splits no text on `\s`, and `Intl`'s French numbers carry
  U+202F already. One thing counts them: `howToPlay.test.ts` splits on `\s`, which a no-break
  space matches, so a set-off mark is a word of its own there — four captions were shortened
  to fit twenty. Seen at 1280×800 and 1024×768 with `tools/screenshots.sh`; "Comment jouer"
  takes two lines in the menu's bottom row, which holds it. Steam's rich presence and
  the achievements' sheet have French; the store page's French texts are still to be written.
  **Spanish (of Spain) — done** (2026-12-11): `es`, Steam's `spanish`; Latin American Spanish
  (`latam`) stays its own language, later in the order. Released at once as French was; the
  user reads a little Spanish, the last language they can. Its 1,342 texts and the styles' 71,
  translated in four parts given the glossary's new column (_castillo, muro, cercar, ronda,
  partida, sala, liga, eliminatorias, corsarios, reintento_) and French's lessons up front, so
  the parts agreed. _Tú_ to the player, _vosotros_ in the shouts to everyone. ¡ and ¿ open, no
  space before a mark; a narrow no-break space before %. The four tests that listed the
  languages now read the table. Screenshots with `--texts` alone, nothing else running.
  **Simplified Chinese — done** (2026-12-11): `zh-cn`, page `zh-CN`, Steam's `schinese`, with
  Noto Sans SC (4.6 MB, OFL-1.1, split by characters). Released at once. Its texts and the
  styles' in four parts on the glossary's column (_城堡, 城墙, 围合, 回合, 对局, 房间, 联赛,
  淘汰赛, 劫掠船, 续关_), full-width marks, plurals of one form, ordinals as 第{n}名; the
  established Chinese names for the styles (赛博朋克, 万圣节, 樱花). The lobby's Table and
  Room are both 房间, never on screen together. `detectLanguage` now reads a browser's `zh`,
  `zh-Hans` or `zh-SG` as Simplified and keeps Traditional tags for `zh-tw` (a test).
  **Russian — done** (2026-12-11): `ru`, Steam's `russian`; Inter and Rubik carry Cyrillic, so no
  font (the Manuscript supporter style's blackletter has none and falls back to Georgia, letter
  by letter). Released at once; four parts on the glossary's column (_замок, стена, огородить,
  раунд, матч, комната, лига, плей-офф, рейдеры, попытка_), all four plural forms. Found on the
  way: `campaign.frostEvery` was a plain string while the campaign's interval reaches 1 —
  English said "every 1 rounds" — and is now a plural in every language; the achievements
  whose thresholds stood before a noun say "не менее N", right for every count not ending in 1.
  **Brazilian Portuguese — done** (2026-12-12): `pt-br`, page `pt-BR`, Steam's `brazilian`;
  European Portuguese (`portuguese`) stays its own language, later in the order, and until it
  comes a browser asking for `pt` or `pt-PT` gets Brazil's rather than English
  (`detectLanguage` takes another region's variant of a language, never Chinese's; a test).
  Steam's `portuguese` still starts in English. Released at once; four parts on the glossary's
  column and terms agreed up front (_castelo, muralha, cercar, rodada, partida, sala, liga,
  mata-mata, saqueadores, nova tentativa_), _você_ to the player, _vocês_ in the shouts to everyone.
  The fourteen texts of the Ring of Fire and the Haunted Tower, translated in their own session
  but never recorded, were marked in every language first. Found on the way: French's and
  Portuguese's `one` takes 0 too, and seven French plurals copied English's "1" into it
  ("et 1 bot" for none); they write the count now, and `locale.test.ts` holds every language
  whose `one` takes another number to it.
  **Ukrainian — done** (2026-12-14): `uk`, page `uk`, Steam's `ukrainian`; taken out of the
  order for solidarity (the user's), though 0.8% on Steam. Inter and Rubik's Cyrillic carries
  і ї є ґ, so no font. Released at once; four parts translated from the English, never via
  Russian, on the glossary's column and terms agreed up front (_замок, мур, оточити, раунд,
  матч, кімната, ліга, плей-оф, рейдери, спроба_; brackets _верхня_ and _нижня сітка_), _ти_
  to the player, _ви_ in the shouts to everyone, the apostrophe as ’. Four cardinal forms as
  Russian's, but its ordinal has `few` beside `other` (both "{n}-й"). Past tenses mark a
  player's gender, so the parts rephrased where they could ("Ти перемагаєш!") and kept the
  masculine where they could not (`hud.out`, `lobby.ready`, the royale's "вибув").
- **L9 — counts in plain texts** (found with Russian, 2026-12-11; done the same day): sixty
  English texts put a count before a noun in a plain string ("{n} blocks", "{s} seconds", the
  towers' and tutorial's texts, the achievements'), so a language could not give the noun its
  plural form: English itself said "1 blocks" where a value was 1, and Russian, Polish,
  Ukrainian and Czech need three or four forms. A plural of the whole text, chosen by `n`, could
  not serve: a third of them hold two to four counts (the Lullaby Tower's: guns, blocks,
  seconds, lullabies). So a count is now an **inline plural**, ICU's
  `{r, plural, one {# block} other {# blocks}}`, each its own (`choosePlurals` and
  `inlinePlurals` in `config/src/locale.ts`, used by `t` and the Steam achievements' file;
  `locale.test.ts` asks each for its language's forms). English, German, Hessian, French,
  Spanish and Russian were rewritten so, Russian's word-arounds undone; Chinese needs none.
- **L8 — the supporter styles brought along** (the user's, 2026-12-10; done the same day, ahead
  of L7, so only the languages are left): all ten styles' texts parsed by `LocalesSchema`, so a
  new language needs no code there; their stylesheets' 31 font stacks name the script font, held
  to it by `supporter.test.ts` with the public test's check (`scriptFontProblems`, which skips
  an `@font-face`); the scribe's margin notes take `withScriptFont` (_vacat_ is Latin in every
  language); and their 70 texts' records in `supporter/translation/sources/`, German and
  Hessian marked as made from today's English, reviewed there just before.

**Item 20 — The bots' planning and the looks' changes made smoother** (the user's, 2026-12-13;
ARCHIVE 17n). The analysis found the two felt bottlenecks joined: the bots plan their build
phases while the Rebuild banner crosses the board, up to 50 ms a tick at eight players where a
tick is 33, and a local match's page waited for them, so the banner stood still and leapt. Built,
the hashes unchanged: an intermission stepped without waiting for the bots' worker, an island's
enclosure solved alone, and the whole map's by islands. Left, in the order agreed:

- **Felt by the user** (2026-12-14), a match against seven bots: both banners feel alike now, a
  little choppy on a machine of limited hardware — the rendering's, no longer the bots'. The
  bots' own time was cut a quarter again the same day (ARCHIVE 17o).
- **The banner's movement, still a little choppy at a steady 60 fps** (the user's, 2026-12-14):
  measured even — every frame's step 2.5–5.9 px, smoothly changing — so it is the presentation.
  The band is now a layer of its own and its heights are no longer read every frame (ARCHIVE 17p);
  left, should it still be felt: the banner moved by the browser's compositor (Web Animations),
  kept to the match's clock, so it moves at the screen's rate whatever the page's frames do.
- **An online room's bots** still run in the server's tick, so a slow planning tick delays
  every client's: the room's bots in a worker thread, stepping the intermission ahead as the page
  now does. Only if online play with bots shows it.
- **The page's own spikes at a change of look**, measured in ARCHIVE 16f and dropped then: the old
  look released in combat's first frame (7–53 ms), `prime` and `prepare` steps overrunning their
  share (single chains up to 77 and 121 ms), `placeAnnouncement`'s forced layouts (34–38 ms).
  Only if a stutter is still felt once the bots' is gone.

Only open work is kept here. Finished packages move to `ARCHIVE.md` under their old
numbers — 11.1 scoring, 11.7 team mode, 11.8 the visual pass, 11.9 the themes, 11.10 the
UI polish, all in ARCHIVE 11h; 11.11 the second visual pass and 11.12 the first
test-session feedback, in ARCHIVE 11w; 11.5 the small items and 11.6 the bots, in ARCHIVE
11zd; 11.14 the second test-session feedback, in ARCHIVE 11ze; 11.15 the third visual pass,
11.16 help for new players, the menu and the sea, and 11.17 the desktop app, in ARCHIVE
11zt; 11.18 the fourth visual pass, in ARCHIVE 11zv; 11.19 every style to the edges, in
ARCHIVE 11zz; 11.20 more languages, in ARCHIVE 12g; 11.21 UPnP, in ARCHIVE 12j; 11.2 points decide, 11.3 two players,
11.4 measurements never taken and 11.13 the bots' loose ends, closed by the weekend soak, in ARCHIVE 12h; 11.22 rendering performance, in ARCHIVE 12n, its bots planning on the same ticks in ARCHIVE 12p; 11.23 random looks every round, in ARCHIVE 12q; Cyberpunk under Glowing, in ARCHIVE 12r; the slow plan late in a build phase, in ARCHIVE 12s; 11 item 3, the bots in a worker with the smaller rendering leads, in ARCHIVE 13k; the next item 3, wipes between heavy looks, in ARCHIVE 13o; 11.24 a piece in the corner for every style, in ARCHIVE 12t; Under the sea and Electric, in ARCHIVE 12u and 12v; Cartoon and Christmas, in ARCHIVE 12zb and 12zc; the refactoring of 2026-10-07, in ARCHIVE 12w; the bot learning work (the old item 3), closed in ARCHIVE 13zg; bots that hold ground as people do (the old item 1), in ARCHIVE 13zj; scoring by ground and guns (the next item 3), approved by the test sessions, in ARCHIVE 13zd and 13ze; special towers' finished packages ST1–ST6, in ARCHIVE 13zo, ST4 closed in 13zw; each style's own cannon icon (the old item 3, CI1–CI4), in ARCHIVE 13zv; the Sports style (the old item 5), its design retired, in ARCHIVE 14d; the Berthas' bigger shots (the old item 5 after it), in ARCHIVE 14e; a climax for every style but Minimal (the old item 5 after that), in ARCHIVE 14i, its play-test in 14j; the testers' choice of cannon icon (the old item 3), the style's own, in ARCHIVE 14j; music for the styles (the old item 3 after it), its plan retired, in ARCHIVE 14b and 14za; the performance analysis of 2026-10-26 (the last item 3, P1–P6), in ARCHIVE 14zc–14zi and 14zo; the performance scan of 2026-11-13 (the old item 9), its two large findings built in ARCHIVE 16d and the rest measured and dropped in 16f; and items 2–7, 10–13, 15 and 17, with the earlier text of 8, 9, 14, 16 and 18 and the release history, in ARCHIVE 17i (2026-12-09) — so the open sections keep theirs.

## 12. Deferred (explicitly out of scope for v1)

Quick-match and matchmaking, accounts and persistence, ranking, mobile
and touch input, spectator mode, shipped replays. (Naval units and a single-player campaign were
deferred here until 2026-11-25, when the campaign was designed: §11 item 14.)

**Signing the Windows app** (explained 2026-10-06, not pursued for now): unsigned, Windows
warns of an unknown publisher; a signature names the publisher, though SmartScreen still
warns until downloads build reputation, and since 2023 the key must live in hardware or a
cloud service. The free routes are **SignPath Foundation** (free signing for open-source
projects such as this MIT one, from GitHub Actions, the publisher shown as SignPath
Foundation) and the **Microsoft Store** (free for individual developers; the Store signs and
installs it, with a review, an age rating and a privacy policy). Certificates (about 50–400
euros a year) and Azure Trusted Signing (monthly) cost money.

**Declined for budget** (2026-10-03, the user's: a fan project without one): **macOS builds**,
since an unsigned app is refused by Gatekeeper and signing needs the paid Apple Developer
Program — Mac players can still join a hosted game in the browser; and **a hosted public
server or relay**, which would make online play work without any router setting but costs
money every month (11.21 is the free part of that, and Cloudflare's free quick tunnel, the desktop
app's Share a link online, the rest, ARCHIVE 14zk).
