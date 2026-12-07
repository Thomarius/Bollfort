# Rampart Remake — decision archive

Why things are the way they are, in the order it was worked out. Each section records a
change that was made, what it was measured against, and what it cost — including the
attempts that were reverted, which are the ones worth reading twice.

This is history, not specification. **`docs/PLAN.md` is the current design**; where the
two disagree, PLAN.md is right and this file records how we got there. Numbers quoted
here were true of the build that measured them and many are now historical — the map
changed shape in 10l, and every bot figure from before that was measured on a layout that
no longer exists.

---

## 10a. Decisions from M2

The prototype plays. Three things came out of it.

**Thin walls versus the piece set — settled, no change.** Only `i3` and `i4` fit along a
straight run of a one-tile-wide wall, so every other piece deposits blocks beside it, and
that litter can eventually leave a gap with no free neighbours to anchor a repair. This
looked like a rules problem when the stopgap opponent hit it, but the stopgap hits it
because it was told to rebuild the exact rectangle it started with. Players do not do
that — they build whatever valid shape of wall works, thickening rather than restoring a
line. The finding is about the opponent, not the design.

**Combat was too long relative to build.** Nearly every wall was destroyed within a 30s
combat phase and 25s was not enough to restore it. Combat is now 20s, and a shot destroys
only the tile it hits rather than a 5-tile cross — a 5x reduction in damage per shot.
Both are single values in `config/ruleset.default.json`.

Worth noting for later tuning: these changes barely move the stopgap opponent's match
length (median 2-3 rounds either way), because that opponent is limited by its own repair
strategy rather than by incoming damage. Bot-vs-bot numbers will not be meaningful
evidence about pacing until M5.

**Opening cannons are placed by the player.** They were auto-placed, which quietly removed
the first real decision of the match. Castle selection now leads into a cannon placement
phase, so the only thing the game hands you is the wall ring.

### Intermissions

Phases used to change instantly, which made them easy to miss and meant the build phase
could begin while the previous volley was still landing on it. Every transition now runs
through an intermission, which holds until three things have happened:

1. every shot still in the air has landed and played its impact,
2. a pause of `endOfPhasePauseMs` has elapsed,
3. the announcement has crossed the screen, taking `transitionBannerMs`.

The banner travels at constant speed and does not dwell — it sweeps past rather than
stopping to be read. Its duration is a ruleset value rather than a stylesheet constant,
because the simulation holds the next phase until it has gone: this is match timing, not
decoration, and the server has to agree with the client about it.

While shots remain in flight the intermission keeps pushing its own end tick back, so the
announcement always plays against a settled board.

### When territory is shown

Territory shading is not merely a readout of the solver — when it updates is a design
decision in itself:

- **On castle selection**, immediately. The wall ring goes up with the choice rather than
  when the last player has chosen, so the shape you committed to is visible at once.
- **During the build phase**, on every block placed. A loop lights up as territory on the
  tick that closes it, which is the feedback that makes building legible.
- **Not during combat.** What is shown under a barrage is the territory you _earned_ at
  the last resolution, and it stays put even as the walls come down. Recomputing here
  would dissolve the map from under the player, and would also be misleading: the
  enclosure that counts is the one at the end of the next build phase, not the one that
  happens to exist mid-volley.

The cannon placement phase also ends as soon as no player has anywhere left to put one,
rather than running a timer that cannot change anything.

### Castles must never block each other's rings

Castle siting enforces separation on an axis, not merely by distance. Euclidean spacing
alone is not enough: an offset of 5,5 clears a minimum distance of 7 while dropping one
castle squarely on another's ring corner, and the ring is then built with a hole in it.

This mattered only once the escape flood became 8-connected. Before that a missing corner
still sealed, so the bug was invisible — a player could commit to a castle whose ring
could never be closed and not find out until the first resolution.

Every castle must be a viable opening choice, so the generator rejects any layout where
one castle's footprint intersects another's ring rectangle, and a test asserts that every
castle on a map yields a complete, sealed ring when chosen.

## 10b. Visual styles

The renderer is split in two. The **scene** owns the Pixi application, the layer stack,
the camera fit, the screen-to-tile mapping and the dirty tracking that decides when a
repaint is needed. A **theme** owns only what things look like.

Everything a theme needs is derived in the client from grid state it already has —
neighbour bitmasks for autotiling, damage states, animation frames — so styles reach into
neither the simulation nor the protocol. A second style costs its drawing code and
nothing else.

```
Theme
  init(layers, art)          prepare; a textured style generates its atlas here
  drawTerrain(state, view)   static for the match
  drawTerritory(state, view) on solver changes
  drawStructures(state, view) on grid changes
  drawEffects(state, view, frame)   every frame
  drawOverlay(state, view, ghost, player)  every frame
  noteImpact(x, y) / destroy()
```

**`flat`** — the minimal style: solid colour, hard edges, no textures and no atlas to
generate. It began as placeholder art for M2 and is kept as a real option. Besides being
a style in its own right it is the fallback when texture generation fails or is slow, the
low-spec option, and by some distance the easiest thing to debug against: an enclosure or
territory bug is obvious in flat colour and easy to miss under texture.

**`pixel`** — the procedural style. Every sprite is generated at boot from the palette and
packed into one texture, so the whole board draws in a single batch and the repository
carries no binary art.

Sprites are generated in neutral stone and grass and tinted per player at draw time. That
keeps the atlas small, and it guarantees the two styles cannot disagree on colour, since
both read the same palette. The land tint is deliberately faint: tinting hard enough to
identify an island by its grass turns the ground muddy and throws away the texture, so
ownership is carried by the tinted shoreline, the walls and the territory shading.

Shore tiles are generated for all 256 neighbour combinations rather than the usual reduced
47-tile blob set. At 16 pixels a tile the whole run is a few kilobytes, and covering every
case outright is far less error-prone than mapping corners onto a reduced set.

Chosen by `art.style` in config, overridden by `?style=` and by the menu. The palette is
shared: the minimal style's colours are the pixel style's colours, so the two cannot drift
apart.

The real cost of keeping two styles is not the abstraction but the discipline — every
renderer feature from here is built and verified twice. That is a deliberate tax, accepted
because the minimal look is a shipping option rather than scaffolding.

## 10c. How the netcode actually works

The server never sends the board during play. It sends **the actions it applied and the
tick they landed on**, and every client replays them into its own simulation. This is only
sound because the simulation is deterministic, which is why M1 spent effort on exact
integer square roots and a hand-written sine: those were not pedantry, they are what makes
this design safe.

```
client intent ──► server validates against the same rules everyone runs
                     │
                     ├─ accepted ──► broadcast commit { tick, actions }
                     └─ refused  ──► rejected { action, reason }  (to the sender only)
```

A client may advance its simulation to `tick + 1` on receiving commit `tick`, and never
further: the server never assigns an action to a tick it has already stepped past, so a
confirmed tick is final. The client therefore cannot display something that did not
happen. The cost is that a player's own action appears after one round trip — well under
the flight time of a cannonball, and far cheaper than local prediction with rollback.

**The hash is not a nicety.** Every 30 ticks the server includes a state fingerprint.
A client that disagrees has desynced, and says so rather than quietly drifting. The
integration suite runs whole matches between in-process clients and asserts zero
mismatches; an end-to-end run over real sockets reported 299 commits, 10 hash checks and
0 desyncs across two clients.

**Terrain is never transmitted.** A snapshot carries the seed, the ruleset and the
dynamic layers run-length encoded; the terrain and the piece sequence are regenerated.
The ruleset travelling with the snapshot matters: a client running different rules would
desync rather than merely look wrong.

**Authority over identity.** The server overwrites the `player` field of every incoming
action with the sender's own seat, so a client cannot act for someone else by writing a
different id. There is a test that tries exactly that.

**Disconnects.** A dropped seat is played by a bot after a grace period, so one dead
connection cannot stall the table. The seat is held, not freed: presenting the token
reclaims it and the returning player is sent a snapshot of the board as it now stands.

## 10d. Bots play at a human pace, and to a plan

Implemented. The two problems recorded here — no strategy, and inhuman speed — were
fixed together, because fixing either alone makes things worse: a better plan without a
rate cap is unbeatable for the wrong reason, and a rate cap without a better plan is just
a weaker bot.

### Pace, in human units

`config/ai.default.json` describes each tier in milliseconds, not per-tick chances. A
probability is opaque, does not survive a change to the tick rate or a phase length, and
cannot be compared against what a person manages. Placement time is `base + perCell *
cells`, so a bot slows down as the piece schedule widens — which is the same reason a
person's rate falls, rather than a separate rule bolted on.

Measured, player 0 across a match: **20 pieces in the first build phase falling to 8 by
the late rounds**, against the roughly 25-then-15 a person manages. Firing is barely
limited at all, at 260-600ms between shots, because clicking is fast and the reload is the
real constraint.

### A ladder, not a single objective

Each time it may place, a bot works down what would hurt most to be without:

1. **Stay alive.** Enclose something, or the rest is moot.
2. **Make room.** Cannons need sealed 2x2 ground; without it the reward is unspendable.
3. **Take more ground.** Another castle is another cannon a round, and a spare life.
4. **Thicken.** A minimum cut is one block thick, so every block of it is load-bearing.
   `weakestWall` against itself says where an opponent would come through, and the ground
   beside those blocks is where a second layer is worth having.

### Reaching for two castles is an affordability question

Combining repair with expansion is the interesting decision, and it is a gamble: more
cannons if the wall closes, elimination if it does not. A rate-limited bot can price it —
it knows how many pieces it can still lay this phase, and `riskMargin` is its appetite for
attempting a wall that does not comfortably fit. Below 1 it insists on slack; above 1 it
gambles.

Tuning found that **over-reaching loses**. A marshal set to bring three castles inside one
wall lost to a gunner reaching for two (8-9); cut to two castles it wins (10-6). Ambition
has to be paid for out of a budget, not assumed.

### What it fixed

|                   | before      | after                  |
| ----------------- | ----------- | ---------------------- |
| marshal vs gunner | 7-6         | **8-3**                |
| gunner vs recruit | 19-1        | **11-1**               |
| stalemates        | ~1 in 20    | **none in 30 matches** |
| match length      | 8-20 rounds | 6-9 rounds             |

The stalemates are gone. Between the widening piece schedule from section 10e and a human
build rate, bots can no longer repair everything thrown at them — so the question left open
there is answered: **the escalation is enough, once the bots stop building at six pieces a
second.**

### A performance note worth keeping

Build-phase thinking was 30.7 seconds of a 31-second match. The cause was not the
planning: when a bot could not fit a piece it forced a replan without also standing down,
so it re-planned on every tick. Standing down for 250ms first took it to 2.1 seconds. The
lesson is that a bot which fails to act still has to pay its own rate limit.

### Still open

- **Personalities.** The tiers carry risk appetite, but a separate axis — turtle, expander,
  aggressor — would make opponents feel different rather than merely better. Deliberately
  deferred; it layers cleanly on the ladder.
- **Late-phase idling.** A bot lays 8 pieces in a late build phase where a person manages 15. Once its wall is sealed, thickened and it cannot afford another castle, it stops.

## 10e. The piece set grows harder as a match goes on

Implemented. The catalogue is complete and the draw narrows by round.

### The set

22 pieces: the single, the domino, both trominoes, all seven one-sided tetrominoes, and
the eleven one-sided five-cell pieces that fit a 3x3 box. The 3x3 limit applies to
five-cell pieces only, so the straight four is in; within size five it excludes the
straight five along with L, N and Y. Enumerated rather than drawn by hand, and a test
asserts the counts per size so the catalogue cannot quietly drift.

### The schedule

`build.sizeSchedule` in the ruleset, as bands of piece sizes by round. Each band runs
until the next begins; the last runs to the end of the match.

| From round | Sizes      |
| ---------- | ---------- |
| 1          | 1, 2, 3    |
| 2          | 1, 2, 3, 4 |
| 3          | 2, 3, 4    |
| 4          | 2, 3, 4, 5 |
| 5 onward   | 3, 4, 5    |

Bands rather than per-piece curves, because a band is a single legible thing to tune.
Individual weights still apply within whichever band is active.

### The draw is a function, not a list

`pieceAt(ruleset, seed, round, index)` — a pure function, with no stored sequence. This is
what lets a client regenerate its own queue from the seed rather than receive it, and it
keeps the match state a fixed size however long a match runs. Every player draws the same
piece at the same position, so the bag is identical for everyone. `pieceIndex` resets at
the start of each build phase, since each phase deals a fresh queue.

### What it measured

Against a control that puts every piece in the bag from round one, three players per
match, eight seeds:

|         | escalating                     | flat bag                |
| ------- | ------------------------------ | ----------------------- |
| recruit | 13 rounds median, 2 unfinished | 14 rounds, 1 unfinished |
| gunner  | 15 rounds median, 1 unfinished | 21 rounds, 3 unfinished |
| marshal | 12 rounds median, 0 unfinished | —                       |

So it helps, clearly at gunner level, and marshal matches now always resolve. **It is not
by itself enough**: recruit and gunner still stalemate occasionally.

That is very likely an artefact of the bots rather than the rules. A bot places up to six
pieces a second (section 10d); a person places about one. Awkward pieces cost a human far
more than they cost a bot, so the escalation's real effect cannot be judged until bots
build at human speed. **Re-measure this after 10d, before adding anything more
sophisticated here.**

### Setting the table

Both the offline menu and the online lobby configure seats individually rather than
just counting players.

**Offline**, each seat is either the person or a bot of a named skill, so a match can mix
tiers — a recruit and a marshal against you — instead of facing three of the same. Setting
_every_ seat to a bot gives a **watched match**: no input is attached and the HUD drops the
control hints, which is much the clearest way to see how the bots actually play.

**Online**, the room reports a row for every place at the table: the people who have
joined, then the bots waiting behind the seats nobody took. Only the host may change a
bot, and only before the match starts — both enforced on the server, since a guest could
otherwise reconfigure the table by sending the message directly.

Seats a person holds still get a bot built for them, which is what covers them if they
drop mid-match.

## 10f. Sweeping, sectors, and what they exposed

Five changes from a session of watching bot matches, plus the bug that watching found.

### Wall that is doing no work is swept away

Between the build phase and the next barrage, **one rule applied once**: a wall block
with fewer than two orthogonal wall neighbours is swept. Every block is judged against
the board as it stood at the end of the build phase, and the failures go together — so
removing a block never condemns its neighbour in the same sweep.

A straight run of three loses both ends and keeps its middle, which is left standing
alone: it had two neighbours when the question was asked. Next round it has none, and
then it goes.

Orthogonal, deliberately: a wall seals only when it is 4-connected, so this is exactly
the connectivity that makes a wall a wall — and it means **a loop enclosing anything can
never be swept**, since every block of a loop has two orthogonal neighbours. A test
asserts that property directly.

**This was originally implemented as a cascade and that was wrong** — see 10n.

### Smaller castles, more of them, closer together

Castles are 2x2 and there are four per sector, on the larger ground the channels free up.
Build phase 25s to 20s.

### The bug watching found

Bots were laying blocks inside their own sealed ground, which is the one place a cannon
may go. Three causes, all now fixed: thickening worked inward as readily as outward,
spill into territory was scored as merely wasted rather than harmful, and the test for
"do I have room for my cannons" compared against `cannonsToPlace` — which is zero for
the whole build phase, because it is set at the resolution that ends it.

### And the bug that was underneath it

Measured while fixing the above: bots owned 15 cannons apiece and had **two active
between them**. A cannon fires only from sealed ground, and a minimum cut is by
definition the _tightest_ wall that works, so each round the planner drew the wall in
closer to the castle — and the new sweep then removed the old outer wall, leaving the
guns outside and silent. The bot was strangling its own artillery, one round at a time.

The fix is to make the player's cannons **sinks in the cut** alongside the castle, so a
valid wall has to enclose them. It costs more wall, which is simply what they are worth.
With it, a bot holds 12 to 18 active guns where it held none.

### Still unresolved

Bot-vs-bot matches now run long and often do not finish inside a tick budget that used
to cover several matches. Nobody is eliminated, because a near-optimal defender with four
castles on a large sector can almost always seal _something_. Damage is not the
constraint: raising fire rates to a person's clicking speed changed nothing.

This wants a human's judgement rather than more tuning, and the seat configuration added
alongside it is what makes that possible — set every seat to a bot and watch. Candidate
levers, in the order I would try them: fewer castles per sector, castles closer together
so one barrage threatens several, and a smaller sector so there is less ground to retreat
into.

## 10g. Sizing the map from the original

The endless matches were mostly a map problem. Measured from a screenshot of the
original's three-player map: roughly **42x30 tiles, about 400 a player including the
river**. Ours were 1100 tiles of pure land each — nearly three times the space, which is
why walling a castle was never in doubt.

Territories are now **440 tiles on a 56x56 grid**, and players start with **three
cannons** rather than two, as in the original.

Not the measured 400: four 2x2 castles each need an 8x8 block of clear ground for their
starting ring — 10x10 on three-player maps, where the 120 degree rotation needs a tile of
slack — and 380 tiles cannot hold four of those. 440 is the smallest that generates
reliably at every player count.

**480 was the first answer and it was quietly wrong.** At four players the island nearly
filled its sector, so the coastline was pinned by geometry rather than noise and every
seed produced _the same map_. A determinism test caught it. 440 restores ten distinct maps
in ten seeds at every player count — worth remembering that "fits" and "varies" are
different questions, and only one of them is obvious when looking at a single map.

### What it fixed, and what it did not

Recruit matches went from 36-43 rounds with frequent stalls to **three rounds, none
unfinished**. Gunner and marshal still do not reliably finish.

Chasing the rest turned up a second mechanism, and it is an interaction with the sweep
rather than a fault in either part alone. When a bot holds two enclosures and one is
breached, the sweep correctly removes that whole wall — and strands every cannon inside
it on open ground. Recovering them never fits one build phase's budget, so they stay
silent. Matches were reaching **zero active cannons for every player**: nobody could hurt
anybody, so nobody could win.

Two changes followed:

- **The planner asks for room.** A minimum cut is by definition the tightest wall that
  works, which is precisely the wall with nowhere to put a gun. It now requires a band of
  ground around each castle, so a bot can spend the cannons it earns.
- **A bot that has lost most of its guns commits to getting them back**, across several
  phases rather than one. That works because a part-built extension of a live wall still
  touches territory, so the sweep leaves it standing and the work carries over.

Together those took matches from zero active guns to one player holding six to eleven.
Still not enough: the other two defend perfectly with no firepower at all.

### Observed while watching, after the above landed

Recorded from playtest observation, and the current top priority:

1. **Recruit** encloses its starting castle and its cannons correctly, but does not
   expand, and **stops placing tiles entirely once its enclosure is valid** — most of the
   build phase goes unused.
2. **Gunner and marshal** tend to enclose _a different_ castle with minimal placement,
   **leaving no room for cannons at all**. Neither side ends up with firepower, and the
   match stalls.

These were seen around the same time as the `ROOM_RADIUS` and stranded-gun changes, so
re-observe before acting on them — set every seat to a bot and watch.

**Next lever, untried:** three castles rather than four, closer together, so a single
barrage threatens more than one at a time. Four spread-out castles give a near-optimal
planner four independent chances to seal something, and it only needs one.

## 10h. The planner asked for the tightest wall, and got what it asked for

Implemented. This is the answer to the two things recorded at the end of 10g, and it
turned out to be one thing wearing two hats.

### First, the harness had to be able to see it

Every diagnosis from 10d onwards was made by watching a match, which is why each of
those sections ends by asking the next session to go and watch again. The harness
printed rounds, ticks and a winner — none of the quantities the open questions were
actually about.

`--stats FILE` now writes a row per player per round, sampled at the resolution that
ends a build phase and nowhere else: `enclosedCastles` is live during a build phase and
the sweep runs inside the same step, so that instant is the only one where the numbers
mean what they look like. It records castles sealed, cannons owned and active, cannon
room, wall tiles, pieces placed against the pieces the tier had time for, and shots
fired. A summary of the same goes to the console, because a number nobody reads is not
instrumentation.

`--difficulty` also takes a comma-separated list now, one tier per seat. It could not
mix tiers before, which means the head-to-head records in sections 8 and 10d could not
have come from it and cannot be reproduced by it.

### What it said, immediately

Three players, eight seeds, averaged over every surviving player-round:

|                             | recruit | gunner  | marshal |
| --------------------------- | ------- | ------- | ------- |
| castles sealed              | 1.0     | 1.42    | 1.39    |
| cannons owned               | 7.1     | 7.2     | 7.1     |
| cannons **active**          | 4.3     | 3.9     | 3.3     |
| **room for another cannon** | **0.8** | **0.3** | **0.3** |
| wall tiles                  | 45      | 41      | 37      |

Room 0.3 is the whole story. A gunner or marshal at a typical resolution had space for
**zero** more cannons, behind a ring of 37 tiles, with half the guns it owned standing
outside and silent. It was not that the bots sometimes walled themselves in too tightly.
It was that they always did, and had no way to do anything else.

### The cause is the thing that made the planner good

Sealing is a minimum cut, and a minimum cut is by definition the _tightest_ wall that
works. Hand a planner the cut and tell it to build, and every round it asks for the wall
with nowhere to put a gun — and then the sweep takes the old, wider wall away, so the
room is not merely unbought, it is actively demolished. Section 10f called this the
bot strangling its own artillery and fixed it for one code path. There were six, and
`ROOM_RADIUS` reached three of them. The three it missed were the ones that matter most:

- the preferred branch of `reseal`, which is what runs after a breach — the exact
  moment the wall is redrawn from scratch,
- `hold`, which is where a settled bot spends most of a match,
- and `chooseCastle`, which scores a castle by how cheaply it can be walled. That is a
  measure of how tightly a castle can be strangled, so it reliably picked the castle
  with the least ground around it, before a single piece was placed.

### Ask for the widest wall you can pay for, not the tightest that works

`widestAffordable` asks at `ROOM_RADIUS` and steps the band down a tile at a time until
a plan fits the phase's budget. Room is what gets asked for first and surrendered last,
which is the exact inversion of the old behaviour, and a tight wall is still reachable
as the bottom rung. The same ladder now runs through `reseal`'s fallback, ending in the
cheapest wall on the board — because a bot that cannot afford any plan should build
toward one it can finish. Without that last rung a bot spent a phase laying fourteen
pieces of a wall that could never close, the sweep took the lot, and it died with
nothing standing.

**`ROOM_RADIUS` is two, and three was actively harmful.** Three tiles buys room for
about fourteen cannons against a reward of three a round — ground that must be walled
and then repaired every round under fire, for guns that will never exist. At three,
marshal matches went from never finishing to finishing in 2.3 rounds, all three players
eliminated together in a barrage none could out-repair. At two the band holds six or
seven and the wall is short enough to maintain.

**And a bot that has finished its plan thickens rather than stops.** Recruit laid 69% of
the pieces it had time for; marshal, which keeps finding expansions to afford, laid 106%.
The gap was simply standing still. This is the late-phase idling left open in 10d.

### What it fixed

Three players, eight seeds, same measurements:

|                         | gunner before | gunner after | marshal before | marshal after |
| ----------------------- | ------------- | ------------ | -------------- | ------------- |
| room for another cannon | 0.3           | **1.1**      | 0.3            | **5.5**       |
| cannons idle            | 46%           | **19%**      | 54%            | **10%**       |
| cannons active          | 3.9           | **5.8**      | 3.3            | **6.3**       |
| build phase used        | 65%           | 69%          | 65%            | **108%**      |
| matches unfinished      | 2 of 3        | **1 of 8**   | 3 of 3         | **0 of 8**    |
| rounds                  | 26.7          | 12.1         | 33+            | 4.5           |

Marshal, which could not finish a single match on any seed tried, now finishes all of
them with essentially every gun it owns firing.

Two players, six seeds, marshal against marshal — a case none of the above touched, and
the one the unit tests run:

|                         | before     | after      |
| ----------------------- | ---------- | ---------- |
| matches unfinished      | **4 of 6** | **0 of 6** |
| rounds                  | 27.3       | 4.2        |
| cannons idle            | —          | 4%         |
| room for another cannon | —          | 4.9        |

**Measure a change against a worktree with its own `node_modules`.** The first attempt at
that baseline pointed the worktree's `node_modules` at the main checkout's, and npm
workspace links are relative — so `@bollwerk/ai` resolved back through the symlink into
the working tree and the "before" run was the after code. It reported hashes identical to
the new run, which read as "the change does nothing" rather than as the setup error it
was. Identical state hashes across a code change are evidence the code did not load, not
evidence it did nothing.

### What it exposed, which is a rules question and not a bot one

For the whole of 10f and 10g the binding constraint was that nobody's artillery worked,
and section 10f records raising fire rates to human clicking speed changing nothing.
That was never a test of the rules — it was a test of guns that were inert whatever
their rate. **Now that the guns fire, damage is the constraint, and there is nothing in
the rules that bounds it.** Cannons are indestructible and accumulate at two or three a
round forever, while repair capacity is fixed by the length of a build phase. The two
curves cross, and with three players they cross for everyone at once: marshal draws two
of eight now, both of them every surviving player eliminated in the same resolution.

`cannons.maxTotal` already exists in the ruleset and is `null`. That is the first thing
to try in the balance pass, ahead of the combat-to-build phase ratio and the reward
schedule.

### Still open

- **Gunner holds room for 1.1 cannons where marshal holds 5.5.** The tiers differ in
  budget, so a poorer bot correctly settles for a tighter wall — but 1.1 is close enough
  to the old failure that it is probably not only that. One of its eight seeds still did
  not finish.
- **Seat bias.** Eight seeds of three identical recruits went six wins to seat 2; the
  baseline runs skewed to a seat as well. The map is meant to be rotationally symmetric,
  so either it is not, or something in the turn order or in three-player targeting
  favours a seat. The stats dump is the tool for this and it has not been pointed at it.
- The **three-castle lever from 10g has now been tried, and it is worse.** Three castles
  a sector at spacing six, three players, six seeds: gunner went from one unfinished match
  in eight to **five in six**, its room from 1.1 to 0.2, and marshal's room from 5.5 to
  1.2 with idle guns back up from 10% to 28%. Fewer castles means fewer candidate walls,
  and the ones that remain are tighter — so it pushes on exactly the thing 10h had to
  correct. Reverted, and it should not be retried without a reason beyond the one in 10g,
  which was that matches never ended. They end now.
- **Matches may now be too short.** Two-player marshal runs 4.2 rounds and three-player
  4.5, against an original whose matches were brisk but not that brisk. This is the same
  finding as the balance note above seen from the other side, and the two should be tuned
  together rather than separately.

## 10i. Deployment is one image and one process

Implemented. `Dockerfile` builds the client, bundles the server, and ships a runtime
stage holding three directories and no `node_modules`.

### The environment may set a port and nothing else

Section 4's rule is that no game rule is hardcoded — every tunable lives in
`config/*.json` behind a strict schema. The tempting extension is a general environment
override, and it is the wrong one: **a rule an environment variable could change is a
rule two clients could disagree about**, which is a desync rather than a setting, and the
snapshot carries the ruleset precisely so that cannot happen.

A port is not a rule. It is where the process binds, and managed hosts assign it rather
than asking. So `PORT` and `HOST` are read from the environment ahead of the config file
in `main.ts`, with a validity check, and nothing else is. The narrowness is the point and
is worth defending if it is ever proposed to widen it.

### The server is bundled, and the no-build-step design survives

The image runs plain JavaScript rather than TypeScript through tsx, which keeps a dev
toolchain out of production and the image at a few megabytes. The obvious way to get
there — emit configs for `server`, `sim`, `ai`, `protocol` and `config`, each with a
`dist` and a `package.json` exports map pointing at it — would have contradicted
section 3's "internal packages export TypeScript source directly, so there is no build
step between them", and left five build graphs to keep in step.

`packages/server/build.js` instead has esbuild resolve the workspace links itself and
emit one file. No package gains a build config, dev is untouched, and the bundle is a
deployment artefact rather than a new layer in the architecture.

Three things it cost, all of them worth recording:

- **`ws` is CommonJS**, and its `require` of Node builtins does not survive ESM
  bundling: the server started and then died with `Dynamic require of "events" is not
supported`. The bundle needs a `createRequire` banner. That same banner is what lets
  `ws` probe for `bufferutil` and `utf-8-validate`, find them absent, and carry on — so
  the image can ship with no `node_modules` at all.
- **The output must live at `packages/server/dist/`.** `paths.ts` finds the repository
  root by walking three directories up from itself, and that is how both `config/` and
  the built client are located; `dist` sits at the same depth as `src`, so nothing
  changes. Somewhere tidier would have needed a code change, and a silent one — the
  server would start and then fail to find its rules.
- **There is no Docker on the development machine.** Everything above was verified by
  assembling the runtime stage's three directories by hand and running the bundle from
  them with no `node_modules` on the path: it served the client, served a hashed asset
  with the right MIME type, answered the healthcheck, and completed a WebSocket room
  creation. That is a good test of the bundle and no test at all of the Dockerfile, so
  CI now builds the image and curls it. **That job is where the Dockerfile is actually
  exercised.**

### Not done here

`assets/audio/` is not copied into the image and the static handler would not serve it
if it were — it serves only from the client's `dist`. Whether audio files ship as static
assets beside the client or go through Vite's `publicDir` is a decision for the audio
work, and guessing at it now would have meant wiring half of it.

## 10j. Audio

Implemented. `packages/client/src/audio.ts` plays; `matchAudio.ts` decides what and
when. No audio files exist yet, so the game still runs and sounds exactly as it did —
which is the property section 7.4 asked for and is now load-bearing rather than
aspirational.

### The cue list is smaller and differently cut than 7.4's

Eighteen effects and four tracks became thirteen and five, and the music is organised by
mood rather than by phase: **castle select, cannon placement and building share one
track**, because they are one experience from the player's side — arranging a position
with nothing incoming — and only the barrage gets its own. Victory and defeat are
separate tracks where there was one game-over cue.

Two of the effects are spoken, and they are the phase boundaries that matter: `voice_fire`
opens combat and `voice_cease_fire` closes it. "Closes" means the step into the
intermission, not the last impact — shots already in the air still land, but no further
one can be started, which is exactly what the call means.

### What the sound is allowed to know

Every cue but one is driven by a simulation event rather than by the client's own
guess, so what a player hears is what the authoritative server actually did: a shot
confirmed, a wall that really came down, a castle genuinely sealed. The exception is
the countdown, which is a clock reading and has no event behind it.

**Nothing in audio may reach the simulation.** Choosing among a cue's variants is
random and uses `Math.random`, never the match `Rng` — drawing from the seeded stream
would make two clients with different audio settings produce different matches. That is
the same rule as everywhere else in `sim`, arriving from an unexpected direction.

The fanfare is deliberately not "you are enclosed". It fires when a wall closes around a
castle the player **was not already holding**, because still holding one castle is true
of every round they survive and is not news. Its counterpart fires when they hold less
than they did. An elimination has its own cue and is left uncrowded.

### Anything the browser can decode

`decodeAudioData` takes bytes and does not consult the extension or the content type, so
the manifest may name any format and cues need not agree with one another. The server's
MIME table knows `.ogg`, `.mp3`, `.wav`, `.m4a` and `.flac`; an unlisted extension is
served as an unknown binary, which still plays but is worth adding.

The one to think about is Ogg, which section 7.4 assumed throughout: Safari's support for
Vorbis and Opus arrived late and older iOS does not have it. `.wav` for short effects and
`.mp3` or `.m4a` for music is the combination with no such asterisk.

### Where the files live, and why that needed no server change

`assets/audio/` is now the client's Vite `publicDir`. The dev server hands the files
straight out and `vite build` copies them into `dist/`, which is already what the
production server serves and what the Dockerfile already copies — so audio needed no
change to the server, the static handler or the image. The manifest's `basePath` is
`audio` because a public directory's _contents_ are served at the site root.

**A missing file cannot be recognised from its HTTP status.** The static handler answers
an unknown path with the client's `index.html` and a **200**, which was measured
directly: `/audio/sfx/cannon_fire.ogg` returns 823 bytes of `text/html`. So an absent
cue arrives as a perfectly successful response, and what identifies it is that it will
not decode. The consequence worth knowing is that **a corrupt or truncated file is
indistinguishable from a missing one and will be silent rather than noisy.**

### Two things that are about taste, and were decided by arithmetic

Identical cues starting within **60ms** of each other are dropped. Three players with ten
guns each put dozens of shots in the air over a ten-second combat phase; twenty copies of
one sample a few milliseconds apart do not sound like twenty cannons, they sound like
distortion.

A browser will not start an `AudioContext` without a user gesture, so the first click or
keypress anywhere switches sound on. Calls made before that are **dropped rather than
queued** — a burst of everything that was missed, arriving at once the moment audio
unlocks, is worse than having missed it. Music is the one exception: the last requested
track is remembered, so the right one is playing when sound arrives rather than whatever
the next phase change happens to ask for.

### What is verified, and what cannot be

`matchAudio.test.ts` covers the translation — twelve cases over the calls in and out of
combat, the shared admin track, wall-versus-ground impacts, own-versus-rival placements,
the fanfare's "new castle" condition, elimination, victory against defeat, silence in a
watched match, and the countdown. It runs without a browser, an audio context or a sound
file, which is what the two-method `Cues` interface is for.

The built client was loaded headless in Chrome, at the menu and through a watched match
at ten times speed, with no runtime error.

The loading and decoding path was then verified against real files. Driving the actual
`Audio` class in headless Chrome with `missingFilesAreSilent` turned off makes every
failure a warning, so the set of warnings is exactly the set of cues that did not decode.
With one `.wav` and one `.mp3` supplied, the context reached `running`, twenty-three of
the twenty-five paths in the manifest warned — every file that does not exist, which is
the negative control that the capture works at all — and **the two real files were absent
from that list**, meaning both fetched and decoded. The server served them as `audio/wav`
and `audio/mpeg`.

So format support is whatever the browser decodes, and both of the formats most worth
having are confirmed. What is still unverified is subjective rather than structural: the
mix. Every `volume` in the manifest is a guess until somebody listens.

## 10k. Flight time is the reload, and it was set too short

A cannon cannot fire again until its shot lands — there is no separate reload — so
`shots.baseFlightMs` and `perTileFlightMs` set the rate of fire, and the honest unit for
them is **shots per cannon per combat phase**. Counted against the original, from
observation: ours fired about four times to the original's three.

Measured from `--stats` (`shotsFired / cannonsActive` at each resolution, three players,
eight seeds), and tuned against that number rather than against feel:

| base / per tile | 20-tile flight | shots per cannon | notes           |
| --------------- | -------------- | ---------------- | --------------- |
| 350 / 35        | 1.05s          | 4.5              | as shipped      |
| 500 / 60        | 1.70s          | 4.5 / 4.1        |                 |
| 600 / 80        | 2.20s          | 4.2 / 3.1        | gunner idle 57% |
| 700 / 90        | 2.50s          | 3.6 / 3.6        |                 |
| **850 / 110**   | **3.05s**      | **3.1 / 3.0**    | adopted         |

### What it says about the bots

The interesting result is one nobody asked for. At 500/60, with **no change to the bot at
all**, gunner's room for another cannon went from 1.1 to 5.3, its idle guns from 19% to
8%, castles sealed from 1.59 to 1.94, and its use of the build phase from 69% to 114%.

`widestAffordable` already asks for room first and surrenders it only to the budget, so
when incoming damage fell the repair bill fell, the budget stretched, and the roomy wall
came back on its own. **The bots' minimal enclosures were largely a symptom of excess
firepower, not an independent defect** — they were not choosing to turtle, they were
being priced into it. Worth remembering before writing a rule against behaviour that a
config value was causing.

### What it did not fix

Match length. Marshal at three players went 4.5 rounds to 4.1; two-player gunner averages
**2.8 rounds with two draws in six**. Mass simultaneous elimination is untouched and
`cannons.maxTotal` is still `null`.

And at 850/110 the accumulation problem is visible from the other side: matches last
longer, so marshal ends up owning 8.6 cannons and keeping only 6.2 of them enclosed —
idle back up to 28% from 13% at 700/90. That is not a flight-time fault; it is the
arsenal growing faster than the territory that has to hold it, which is the same finding
as 10h's and the same lever answers it.

A test asserting a two-player match ran past round five was removed. It was calibrated to
the old tuning and was measuring the ruleset rather than the bot; what replaced it is a
competence floor — both gunners survive the first round — which balance work should not
move.

## 10l. Rectangular islands in a pattern, and the map measured from them

Implemented. The wedge layout is gone.

### One island, copied

An island is drawn inside a rectangular generation box, **trimmed to its actual land**,
then stamped into N placements by translation and mirroring. Both transforms are exact
on a square grid, so every island is pixel-identical at every player count — where the
rotational layout could only manage that at 2 and 4, because a third of a turn has no
representation on a square grid.

What that deleted: the `exactRotation` special case, the slack tile in the channel, the
`repairedTiles` repair pass, and four of the six rejection reasons. `island_overlap`,
`island_area`, `island_split` and `water_gap` are now true by construction, so
`componentCount` and `waterGapHolds` went with them. Only `canonical_area` and
`canonical_castles` remain. `terrain.ts` is shorter than it was despite gaining the
pattern engine.

### Patterns, and why they are configuration

`config/terrain.default.json` carries one pattern per player count: a grid for 2, 4, 6
and 8, a ring for 3, 5 and 7. A ring puts every player the same distance from the same
two neighbours, which is the uniform answer and the right one for odd counts; a grid is
tighter but gives edge and middle seats different neighbourhoods. Exact fairness is not
required — the point of 6 and 8 is team modes, which rebalance by how the teams are
drawn — so where the two differ the tighter map wins.

Measured, seed 1: 2p 52x25, 3p 55x49, 4p 52x48, 6p 77x48, 8p 102x48, with rings at 5 and
7 costing noticeably more. **Both focus counts came out smaller than the 56x56 they
replaced**, and every count generates on the first attempt with exactly equal areas.

Moving 5 or 7 to a grid is a JSON edit, which is the point of the table being config.

### The map is measured, and it has to be measured from the land

The map's size is not configured. It falls out of the island and the pattern, which is
what lets one configuration serve two players and eight without either being cramped or
swimming in ocean.

**Measure the island, not the box it was drawn in.** The first attempt spaced the boxes
by the channel width, which is wrong by the amount of box an island does not fill —
about a third — so eight or ten tiles of open water sat between the land. Section 1.2
rules that out: flight time scales with distance, and an ocean between players means
slow artillery and matches that will not end. The channel test caught it by reporting
zero channel tiles. The box is a frame that needs slack so the coastline is shaped by
noise rather than by the frame; the layout is spaced on the trimmed land.

That slack is now guarded at startup: an island filling more than 80% of its box gets a
configuration error, because a coastline pinned by the frame produces the same map for
every seed — the 10g trap, which generates perfectly and looks fine in one screenshot.

### It reset the balance baseline, as expected

A compact rectangle makes a tight cut cheaper than a wedge did, so `ROOM_RADIUS` — tuned
on wedges at 2 — was mistuned. At 3 it recovers: marshal's room for another cannon went
1.8 back to 7.3. Every number in 10h and 10k was measured on the wedge map and is
historical.

## 10m. Two bot faults found by watching, and what fixing them exposed

### A shot destroys exactly the tile it hits, so two shots at one tile is one wasted

Observed while spectating: a bot's whole opening salvo went into a single block. The
target list was consumed only when a tile stopped being wall, so with a three-second
flight and a gun firing every 150ms, every shot in the air was aimed at the same place.

Targets are now taken off the list when fired at, and any tile with a shot already
inbound — **anybody's** shot, since a block an opponent is about to remove does not need
removing twice — is skipped.

### Idling in a build phase is almost never right

Also observed: bots stopping with time left. `thickenTargets` could come back empty and
the bot would stand down for the rest of the phase.

The ladder now ends in `spareWork`: reach for the next castle, and failing that take in
more open ground for the cannons the wall will earn. **Affordability is deliberately not
consulted.** It governs whether to commit to a plan over staying alive, which is the
gamble 10d found you must not take; spending time nobody else wants is not that gamble.
A part-built extension of a live wall touches territory, so the sweep leaves it standing
and the work carries into the next phase — which is the difference between an expansion
that takes two rounds and one that never happens.

Measured, three players, eight seeds:

|                                | before | after    |
| ------------------------------ | ------ | -------- |
| gunner room for another cannon | 1.7    | **7.6**  |
| gunner build phase used        | 58%    | **121%** |
| gunner cannons idle            | 30%    | **16%**  |
| marshal build phase used       | 88%    | **101%** |
| marshal cannons idle           | 38%    | **31%**  |

Three players is in good order: marshal runs 4.6 rounds over eight seeds with none
unfinished, 3.14 shots per cannon, and wins spread 4/2/2 across the three seats.

### What it exposed, and it is not small

**Fixing the targeting multiplied real damage several times over.** The rate was already
calibrated to the original's three shots per cannon — but three shots that each remove a
block is a different weapon from three shots that remove one between them.

Two-player matches are now erratic in a way three-player ones are not: over six seeds,
two were decided in **round one**, one ran to the tick limit, and the rest scattered
between. Raising flight time to 1050/135 stops the round-one eliminations but drops the
rate to 1.4-2.6 shots per cannon, well under the original's three — so flight time is the
wrong lever. It is correctly set; the damage those shots do is what is now unbalanced.

The levers that remain are the opening cannon count, the build phase length against the
combat phase, and `cannons.maxTotal`, which is still `null`. That is the balance pass,
and two-player is where it should start.

Three bot competence tests were moved from two-seat to three-seat tables. Run on two
players they were measuring this imbalance rather than the bot.

## 10n. The sweep was a cascade, and the original was not

Observed against the original: the sweep removed too much.

It had two rules, both wrong. It pruned to the **2-core** of the wall graph — dropping
loose ends repeatedly until none were left — and then deleted whatever did not reach
sealed ground. Both are gone. What remains is one pass: **mark every wall block with
fewer than two orthogonal wall neighbours, then remove the marked blocks together.**

Marking before removing is the whole of it. Judging each block against a board that is
already being dismantled is what turned one pass into a cascade, and the difference is
not subtle: a five-block spur reaching towards another castle used to unravel completely
in a single resolution, so a wall half-built could never be carried across a round. Now
it loses its tip and keeps the rest.

A run of three reduces to its middle, which then stands alone — it had two neighbours
when the question was asked. It goes next round.

**Stranded wall now stays.** The rule requiring a wall to reach sealed ground is dropped
entirely, so a loop enclosing nothing survives. That is deliberate: it is not litter but
an obstacle, standing where a cannon cannot be placed and where a future wall has to
route around. The original kept it too.

The safety property is unaffected and still tested: every block of a loop has two
orthogonal neighbours, so a wall holding an enclosure together can never be swept —
which is what makes it safe to run automatically at every resolution.

### What it measured

Three players, eight seeds, per surviving player-round. The visible change is how much
wall survives, which is the point:

|                     | before | after  |
| ------------------- | ------ | ------ |
| marshal wall tiles  | 67     | **88** |
| gunner wall tiles   | 53     | **75** |
| marshal rounds      | 4.6    | 5.4    |
| gunner cannons idle | 16%    | 30%    |

Room for a cannon slipped a little at both tiers — 7.0 to 6.6 and 7.6 to 6.0 — which is
the arithmetic of more wall standing on the same ground, and gunner's idle guns rose with
it. Neither is alarming and both are the balance pass's business.

A fourth bot test moved from a two-seat to a three-seat table. Its pacing assertions were
never reached: a two-player match now ends before there are enough build phases to
measure a build rate over. Two players remains the case to fix, as 10m says.

## 10o. Continues

Implemented. Two lives beyond the first, as in the original, and failing to seal now
spends one instead of ending the match.

What happens: the island is wiped — cannons, shots in the air, and **the wall itself**,
which is more than `stripEliminated` did. That function leaves an eliminated player's
wall standing as unowned rubble, which is reasonable for somebody who is out and wrong
for somebody about to build again, who would otherwise have to plan around the wreck of
their last attempt. Then a castle is owed, chosen during the coming cannon phase, and the
ring goes up around it exactly as at the start of a match.

Cannons are the opening count plus one for each life already spent, so a player on their
last life fields more guns than one on their first.

### A continue rewinds the player's piece schedule, and that retires a stated rule

Section 1.5 said every player draws the same seeded sequence. They no longer do. A
continue sets the player's `pieceRound` to zero, so the next round deals them round one's
pieces — the small ones a player starting again needs to close a ring — while whoever has
survived longest goes on drawing the wide, awkward ones.

That makes the piece schedule a **personal difficulty ramp keyed to how long you have
held on**, which is a rubber band with real force: it stacks with the fresh compact ring
and the extra cannon. All three together are what make a continue worth having rather
than merely survivable.

`build.sharedPieceSequence` was dead config — declared and never read, the second such
flag after `layout`. It is now false, and the schema **refuses** it being true alongside
`resetPieceScheduleOnContinue`, so the consequence has to be written down in the config
rather than discovered in a match.

### The pause, and why it is in the sim

A life lost or a player knocked out adds `phases.continueBannerMs` to the intermission.
That is match timing rather than decoration: every client has to spend the same number of
ticks on it or they disagree about when the next phase began. One pause however many
players it was — the banners sit over their own islands and cannot overlap, so they are
all readable at once.

### Three things that had to change to let a player choose mid-phase

- `select_castle` was gated on `phase === 'castle_select'` and on having no castle yet.
  Both now admit a player who owes a choice during `cannon_place`, which is the same
  question asked twice, so it is the same predicate: `owesCastleChoice`.
- **`advancePhase`'s cannon-phase early exit would have ended the phase before they could
  act.** It stops when every player is `eliminated || cannonsToPlace === 0 ||
!canPlaceAnyCannon`, and a player who owes a castle has no territory, so
  `canPlaceAnyCannon` is false and they read as finished. Found by reading rather than by
  playing, which is the only reason it is not a bug report.
- A player who lets the clock run out gets a castle and guns chosen for them, from
  `streamFor(seed, 'fallback:round:player')` — deterministic, because `Math.random` is
  banned in `sim` and a replay has to reproduce these like any other choice. Without it,
  hesitating would leave them with no ring at all and cost them a second life for it.
  Only a person can reach this path: a bot always acts, and a dropped seat is played by
  one.

### What it measured

Three players, gunner, six seeds: **32 continues and 13 eliminations**, no action ever
refused, and every invariant held at the moment of the continue — island empty of walls
and guns, cannon grant equal to `startingCount + spent`, piece schedule at zero, castle
cleared and later rechosen.

Matches run **11.8 rounds** against 4.4 before, which is what three lives each should
cost. Nothing unfinished.

### Verified, and not

The simulation is covered: six tests in `match.test.ts`, and the banner wording and
timing window in `banners.test.ts` — which is why that decision was pulled out of
`main.ts` into a function of its own.

**The banners have not been seen.** Headless Chrome cannot show them: after 120 seconds
of virtual time at ten times speed a watched match is still on round 0, because the
render loop is barely driven. That also means the "ran a watched match with no runtime
error" checks in 10i and 10j were weaker than they sounded — the match was not
progressing far enough to exercise much. Anything time-dependent in the client needs a
real browser and a person watching it.

### Tests that had to say what they meant

`options()` in `match.test.ts` now builds its ruleset with `withoutContinues`, and so
does the stopgap suite. Nine tests broke on this change, all of them asserting that
failing to seal ends a player's match — which is still true, but only once the lives are
gone. Saying so explicitly beats them quietly measuring something else.

## 10p. Cannon clearance, the starting ring, and an arc nobody could see

### A cannon jammed against its own wall makes a hole nobody can fill

Observed while spectating: bots pick a castle on the shore and then stand cannons on the
wall beside it. A shot there leaves a one-tile gap with the cannon on one side and water
on the other — and a piece is at least two cells from round three on, because the size
schedule stops dealing ones after round two. The hole is not awkward, it is **permanent**.

Measured: players eliminated at a resolution had **15.1** such holes against **10.1** for
survivors.

`placeCannon` scored candidates purely on closeness to the nearest enemy castle, so it
had no reason not to press against the wall. It now prefers clearance and settles ties on
proximity — compared as a pair rather than summed, so there is no exchange rate to invent
between tiles of cover and tiles of range. Clearance is Chebyshev distance to the nearest
own wall **or water**, capped at two, from one distance field per placement rather than a
scan per candidate.

### The opening is geometry, not choice

The first survey said all 120 opening cannons across twelve matches sat at clearance one,
which looked like the bot's fault. It is not. A castle sits **centred** in its starting
ring, so at `ringRadiusTiles: 3` the free interior is a band exactly two tiles wide and a
2x2 cannon spans it completely. Surveyed directly: sixteen legal opening spots, every one
at clearance one. The bot had no better move available.

Widening the ring to 4 does make room — opening clearance went from 1.00 to 1.98 and
two-player round-one eliminations from 2 in 12 to none — **and it was reverted anyway.**
An 8x8 starting wall around a 6x6 interior is what the original had and what the game is
built around, and fidelity won. The clearance preference stays, because it governs every
round after the first, once a player holds enough ground to have a choice.

What made the revert cheap is continues (10o): a failed opening now spends a life instead
of ending a match. Measured after reverting, ten matches at each count, no elimination
before **round 4** at three players or **round 6** at two — the early knockouts the wider
ring was protecting against are gone for a different reason.

The cost is real and worth recording: room for another cannon fell from 8.3 to 3.1 at
three players and idle guns rose from 28% to 44%, which is the arithmetic of a 6x6
interior instead of an 8x8. Matches are long now — 15.3 rounds at three players, 25.7 at
two with one unfinished in ten.

### The shot arc followed the reload

Shots were flying off the top of the screen. The lift was `sin(pi * t) * span * 0.25`
where `span` is the flight **in ticks**, so the picture was tied to the reload: when
flight time went from 1.05s to 3.05s at twenty tiles (10k), the apex went from 8 tiles to 23. A five-tile lob peaked 10 tiles in the air.

It now scales with the **range** a shot is thrown, which is what a lob's height should
follow and which survives any amount of balance tuning: `sin(pi * t) * min(range * 0.22,
5)`. At twenty tiles the apex is 4.4 tiles rather than 23. Both styles drew their own copy
of the old formula; there is now one `shotLift` in `theme.ts`, so the next person to tune
it has one number to find.

(The first attempt used 0.16 and a 4.5-tile cap, which watching found too flat once the
shots were no longer leaving the screen.)

### And they were too slow, which is a different number

Flight time had been tuned against shots per cannon averaged over a whole match, and that
average hid the problem: **in round one a cannon at the median range of 26 tiles managed
2.8 shots, and one at 35 tiles only 2.1.** The distribution over eight seeds was 2x:5
3x:30 4x:1 5x:5 6x:1 — so the long guns were firing twice while the close ones fired six
times, and the whole thing looked sluggish.

Tuned against the round-one distribution instead, `850/110` becomes **`1600/45`**: 3x:25
4x:22 5x:1, mean 3.50, **minimum three**. Every cannon now gets its three salvos.

The trade is worth recording, because it is forced by geometry rather than chosen. Shot
distances in round one run from about 10 tiles to 36, a spread of nearly four to one, so
no setting gives every cannon exactly three: guaranteeing three at the far end hands the
close ones four or five. Pushing the mode down to three everywhere needs flight to be
nearly constant with distance — around `2400/20` — which contradicts section 1.4's rule
that flight time scales with distance, and makes close shots _slower_ than they were.
Lowering the per-tile term rather than the base is the compromise: **25-38% faster at
every range beyond twenty tiles, and within 5% of unchanged at point blank.**

## 10q. The online lobby, tested at last and then polished

### It had never been opened at more than four seats

The player cap went from four to eight (10l) and the online path was never exercised at
it: the protocol had validated 2-8 on both sides long before a room was asked to hold
eight. Covered now, both ways.

In `room.test.ts`: eight clients take eight distinct seats, a ninth is refused, and a
600-tick eight-player match leaves every client bit-identical to the server. And over a
real socket against the built server: seats 0-7 assigned in order, the ninth refused with
`room_full`, the match starting with eight people. Both worked first time — the cap was
genuinely the only thing in the way.

**The lobby had no way in except the menu**, which is why it went uninspected for so
long. `?host=N` and `?join=CODE` now open it directly, the way `?autostart=1` has always
opened the offline game. A whole path being untestable is itself the bug that lets it rot.

### Polish

The markup moved into `lobbyMarkup` in `lobby.ts`, a function of the room rather than
something assembled in place — whether a guest is shown the host's controls is exactly
the kind of thing that is obvious in the code and still wrong on the screen. Eight tests
cover it, including the eight-seat case that started this.

What changed for a player: the room code is set large and monospaced with a **Copy**
button beside it (falling back to selecting the text, because the clipboard API is
unavailable over plain http on anything but localhost — which is how somebody will first
try this on a home network); every seat carries the **colour it will actually play in**,
so the lobby and the board agree; seats read _"2 of 8 taken — the rest are played by
bots"_; and each bot tier says what it does, since "gunner" tells a new player nothing.

That last one needed a second pass. Explaining the tier on every row gave eight identical
lines of explanation on a default table, which reads as noise and buries the line doing
the work. It is now explained once per distinct tier.

Names are escaped. They come from other players and the server caps their length, not
their content.

Three copies of "player colour as CSS" became one, in `colours.ts`.

## 10r. The round cap and points scoring

Before this a match ended only when one player was left, and between competent bots
that could take thirty rounds or never happen. A match now ends at the resolution of
round `scoring.maxRounds` (10), or earlier when one player is left; at the cap the best
score among the survivors wins. The rules are in PLAN.md §1.7; this records how they
were settled and what was measured.

### Measured before anything was built

At the bot play of the day, four of eight three-player matches and seven of eight
two-player matches would have reached round 10. **So the cap is not a tie-breaker, it is
the main win condition**, and the scoring formula is the game's balance with elimination
the exception. The default weights split about 65/35 territory to damage at three
players and 76/24 at two.

### Questions that reading the code turned up

- **Territory is total tiles times total castles**, not summed per region. Two separate
  one-castle loops of 30 tiles score 120, exactly as one loop holding both would.
- **An enclosed tile is whatever the solver marks as the player's territory** — castle
  and cannon footprints included, so placing a gun never costs points.
- **Self-fire.** `fire()` had no island check at all, so a player could shoot a spare
  stretch of their own wall for two points a tile and rebuild it in a build phase they
  were spending anyway. The plan had recommended scoring it zero and leaving it legal;
  the decision was to forbid it. `fire()` refuses your own island, and an impact clears a
  wall only if a live opponent owns it — checked at impact too, so a wide crater cannot
  reach your own. An eliminated player's rubble is therefore indestructible, and a player
  can no longer clear their own stranded wall from ground a cannon needs. Both accepted.
- **A shared win is not a draw**, so `winner` became `winners`, beside `draw` and a new
  `endedBy`. The snapshot changed shape and `PROTOCOL_VERSION` went to 2, then 3 with the
  lobby settings. The welcome message had been sending a hardcoded 1 regardless.
- **Failing to seal in the final round still costs a life.** Nothing follows it, but the
  normal path needs no special case.
- **`maxRounds` is nullable, for tests only.** The game is balanced around the cap and a
  host cannot lift it. `withoutRoundCap` sits beside `withoutContinues`.

### Lobby settings, as a mechanism

Only `maxRounds` is settable, but game speed, team mode and special weapons are meant to
follow, so it is an explicit list of typed settings in `config/src/settings.ts` with
bounds in `server.lobbySettings` (5 to 20 rounds), not overrides by path into the
ruleset. The room accepts a change only from the host, before the start, and only inside
the bounds — refused whole rather than clamped — then applies it over the server's
ruleset and re-validates through `RulesetSchema`. The result travels in the snapshot, so
determinism is untouched. The offline menu has the same control, and a host's menu choice
carries into the room they open. The validator refuses bounds that exclude the ruleset's
own cap.

### Things found along the way

- **The HUD roster put player names into `innerHTML` unescaped**, and online they come
  from other clients.
- **`stateFromAscii` gave walls no owner**, so every wall in a test picture was rubble on
  island 1. It now owns walls by island and takes an optional island overlay picture.
- **The gunner-over-recruit position test changed result, not meaning**: it reads
  position at 20,000 ticks, which the cap now ends matches close to, and the lead fell
  from 5 of 8 to 4. It runs uncapped.

First measurement under the rules, four three-player gunner matches: two decided on
points at round 10, two by elimination. Territory 64 per surviving player-round against
24 for damage, 73/27 — damage fell once self-inflicted hits and rubble stopped counting.

## 10s. Teaching the bots to play for points

Bots were tuned for survival, and a soak cannot judge scoring weights while they play
for survival. This is where they learned otherwise — mostly by finding out they were
losing rounds they could have won.

### Three levers that did nothing

Marshal alone changed, in one seat against two gunners, both seats. Baseline 7 of 11.

| Change, marshal only                    | wins    | castles | forfeited rounds |
| --------------------------------------- | ------- | ------- | ---------------- |
| none                                    | 7 of 11 | 1.46    | 26%              |
| `maxCastles` 2 -> 3                     | 6 of 11 | 1.50    | 26%              |
| target the rival with the highest score | 5 of 11 | 1.47    | 27%              |
| `ROOM_RADIUS` 3 -> 4                    | 1 of 12 | 1.09    | 43%              |

The ambition cap was not binding — bots barely held two castles — so the handicap
expected under points was not there. A wider band was badly worse, as it was for
survival. What the numbers did show: **both tiers forfeited about a quarter of their
rounds**, and each forfeit costs the whole round and a life.

### Why a quarter of rounds failed

Headless `--stats` gained `repairAtBuild`, `repairLeft` and `repairStuck` — the cells the
tightest seal needed as the build phase opened, the cells still missing on its last
tick, and how many of those no piece in the bag could cover. Hashes are identical with
and without `--stats`, so measuring does not disturb play.

**Every failed round was affordable**: a tightest repair of 3–12 cells against a budget
of 42–47, ended 1–3 cells short with the whole phase spent. About 30% ended on a hole no
piece in the bag fitted; the rest on cells that could have been filled. Two causes in
`decide()`: a breached bot asked for the _widest_ affordable wall first, against an
estimate of 3.5 cells a piece that is optimistic once the bag widens; and it read
`enclosedCastles`, which landing shots do not refresh, so as a breached phase opened it
believed it was sealed. Most of its second castles came from that stale path.

**The fix: count sealed castles afresh, and when breached close the tightest wall that
keeps the guns before anything else.** Marshal alone with it: forfeits 26% -> 9%, wins 7
of 11 -> 10 of 12, and from seat 0, 2 of 6 -> 5 of 6 — most of the seat bias seen that
week was this bug. With every tier on it the ladder held. Preferring the roomiest repair
within three cells of the tightest was tried and dropped for no measurable gain.

**What it did to the game**: with every bot careful, three gunners forfeited half as
often (22% -> 11%) but held half the territory (80 -> 41 per sealed round), and eight
matches produced no eliminations at all. Careful play under the default weights is a
tight wall around one castle — the turtle the scoring was meant to punish. A finding
about the weights, visible now that the bots play for points.

### Three faults seen watching a match

- **"The sea counted as wall."** It did not. An independent check — a search outward
  from each castle rather than the solver's flood inward — agrees with the sim at every
  resolution of three full matches, and is now a test. The display was wrong: territory
  is refreshed at placements and resolutions, not when shots land, so a castle breached
  in combat stayed shaded as sealed. The client now draws territory and counts castles
  from a fresh `computeEnclosure`. Display only.
- **Cannons against a coastal wall.** Clearance treated a wall with the sea behind it
  like an inland one, and in a tight ring every spot touches a wall, so range decided —
  toward the enemy, where the coast usually is. A spot is now _pinned_ if a wall block
  beside it has nothing buildable beyond, and pinned spots are taken only when nothing
  else exists.
- **Idle beside an unwalled castle.** Thickening targets no piece could reach were marked
  unreachable, but `thickenTargets` never consulted that set, so the bot got them back,
  failed, and paused for the rest of the phase without reaching `spareWork`. Build
  choices are now tried in turn, skipping dead ends, and spare time reaches for every
  castle on the island. Pieces laid against time available went 95% -> 105%, territory
  41 -> 52.

The cramped-walls test held one seed to 0.5 while the soak average sits at 50–56%, so it
flipped with any change. It now measures three seeds against 0.6.

### Is thickening worth it — the baron

Two profile switches, `thickens` and `expandsWhenSealed`. Each variant with marshal's
speed and aim, against two gunners, twenty matches (equal play wins about 7):

| Variant                                   | wins of 20 |
| ----------------------------------------- | ---------- |
| marshal as it is                          | 13         |
| marshal, thickening off                   | 12         |
| no thickening, eager expansion            | 9          |
| eager expansion, thickening kept, `max` 4 | 14         |

Dropping thickening changes nothing; dropping it while expanding eagerly is worse — the
wall an expansion relies on while it is being built is the wall being shot. The 14 did
not survive a forty-match rerun (seeds 101–120): 28 against marshal's 29. It was kept
anyway as the **baron** tier, for variety rather than strength — marshal's skill,
`maxCastles` 4, eager expansion, thickening kept.

## 10t. Polish: looking at the client, combat, feedback, lives

The client had grown a scoring HUD tested only as functions. `tools/screenshots.sh`
changed that: Playwright's screenshot command renders in real time, where headless
Chrome's virtual time barely drives the render loop, so `&snapshot=PHASE&round=N` and a
wait reach any state worth seeing. Its first pass found six things nobody had seen: the
board under the HUD bar, the pixel sea ending in a hard rectangle, inert cannons nearly
invisible in pixel style, a 0.0s timer at game over, the round label jumping every
intermission, and a final table that was one upper-cased line.

**Combat.** The art config had declared banner waves, sixteen barrel rotations, recoil,
muzzle flash and shot trails, and nothing used them. They are built now, barrels
rasterised at each angle since rotating one sprite smears pixels. The barrel first drew at
9 px, too short to read, and in the base's own shade; banners at 5 px vanished. The shake
fires only for your own wall: shots land somewhere all the time.

**Leak hints**, found wrong on screen twice. Red vanished on the red player's island, so
they are in the UI's ink. And the first rule — every missing cell touches standing wall —
refused a real breach, because the corner of a missing run touches only its neighbours
in the run; it is now per run. The limit went 8 -> 12 when the first screenshot showed a
typical first-round breach of nine. The suggested repair keeps the guns inside: the
tightest wall regardless is often a ring that abandons them.

**Lives.** Pips in the roster, a life-lost banner that lands, red on the last, and a
knockout stamped over a greyed island. The old knockout message sat in the middle of the
screen for the rest of the match, over the game the player was left to watch; it is a line
at the bottom now. `&idle=1` leaves your seat undriven in a fast-forward, which is the
quickest way to put a mid-match knockout on screen.

**After the first human play.** Leak marks came out: hard to tell from the piece ghost and
from wall already laid, and read as the one right repair when any closing shape will do.
The castle outline stayed, as it has neither problem. The fire cursor only changed colour
slightly when a gun was ready; it now changes shape, and carries the count. And the time
left, which a player watching their wall never looks up to see, is repeated in large
figures in the sea near the middle — the one place every island faces.

**Second round of human feedback.** The points banner was far too quick at 2.4 s; it now
holds for the intermission, with the total. The aiming cursor appears during the "Fire!"
announcement, so a target can be chosen before the phase opens. The cannon badge counts
guns still to place. And overtime, a rule: a 3 s window after the build clock in which
each player may place the piece they hold. Its early end, once everyone has used it, is
noticed by the next step rather than run from inside the action — run from the action, a
resolution that ended the match did so before its tick was stepped, and the determinism
test's log replay came out different.

## 10u. Team mode

Chosen by the user ahead of the balance work, and built in six steps. The rules are in
PLAN.md §11.7; how they came out:

- **Every match became a team match**, free-for-all as teams of one, rather than a second
  copy of every rule. Checked, not assumed: free-for-all bot matches played out identically
  to the tick before and after, at each step that touched the sim or the bots.
- **PLAN.md had claimed the data model was team-aware already.** It was not; score, lives
  and elimination all belonged to a player.
- **A placed block belongs to the island, not the placer**, which made a teammate's help
  fall under the sweep, damage and rubble rules with no change to any of them.
- **The old bots made 598 refused shots at teammates** in two 2v2 matches before T3.
- **Islands are shuffled among seats, not inside the sim**, which keeps player p on island
  p + 1 everywhere; the server tells each connection who it has become. The shuffle applies
  to free-for-all too. Two room tests had assumed the first seat stays player 0, one passing
  only by luck of the shuffle.
- **One lobby for online and offline.** "A server is there" had to mean a welcome within
  two seconds, not an open socket: under the dev server the socket's address is the dev
  server's own, which can accept and say nothing.
- **Presentation found two layout faults on screen**: the team tag at an island's top middle
  sat under the big timer, and a 4v4 roster wrapped the bar onto two lines.
- **Measured (T6)**: random seating decides nothing measurable, and eliminations are rarer
  than in free-for-all — 5 in 180 team matches.

## 10v. Bugs found by the user's own play

- **No castle to choose after a continue.** The sim accepted `select_castle` in the cannon
  phase from a player owing one — bots and the timeout fallback used it, and it was tested
  — but the client's controls decided what a click meant from the phase alone, so a person
  was offered a cannon with nowhere to put it. What a click means is now `inputMode`, a
  pure function of the state and the player, tested by playing a match to a continue.
- **Announcements wiped everything else drawn over the board.** Each replaced every child
  of the banner layer, which also held the island banners, the team tags, the big timer
  and the cursor count; those went on updating nodes no longer on the page. Screenshots
  jump to a phase and skip announcements, which is why none caught it.
- **The cursor looked ready over a teammate's island**, where the shot is refused.
  `mayTarget` now answers for the cursor and the click alike.

The pattern across all three: the rules were right and tested, and the client asked a
different, simpler question than the sim did. Where the client has to predict a rule, it
should ask the same function or one tested against it.

## 10w. The original's banner: two looks, and the sweep drawn under it (V1)

The first package of the visual pass (PLAN §11.8). In the original, the banners either side
of combat change the board's look as they cross it — plain for building, cinematic for
combat — and the banner after the build phase carries the sweep of loose wall. All three
parts already existed here but were unconnected: one style for the whole match, a CSS
banner that knew nothing of the board, and a sweep drawn at the resolution before any
banner showed.

- **Client only.** The sim still sweeps at the resolution; the client draws the swept
  blocks until the banner's line passes their row. Safe because nothing is playable during
  an intermission and the next phase opens only once the banner has left. Checked with the
  user against the original: "Fire!" and "Rebuild" swap the look, "Place cannons" carries
  the sweep. The rare round with no cannon phase needs no rule — the next banner, "Fire!",
  takes the sweep as well.
- **Two settings, not a mode**: `art.styles.build` and `.combat`, flat and pixel by default,
  chosen per player in the menu. The same style for both simply switches nothing.
- **The banner follows the sim clock** (`bannerProgress`), not a stylesheet, so the wipe is
  always exactly beneath it. It now travels from wholly above the screen to wholly below,
  rather than from -12% to the bottom edge, so the wipe covers the whole board.
- **Each look has its own layer stack.** The pixel style empties its layers with
  `removeChildren()`, which took the other style's graphics with it when they shared. The
  hidden look is only marked stale and redrawn as a wipe reveals it, so between banners two
  looks cost what one did. A look that never ages its effects must not be handed impacts
  while hidden, or they all go off at once when it is next shown.
- **Owners of swept blocks come from the board last drawn**: the sweep has already zeroed
  them in the state, and `islandId` would be wrong for an eliminated player's rubble.
- Seen in real-time screenshots, frames diffed before and after the banner: blocks above
  the line gone mid-crossing, those below still standing, and the pixel look coming into
  view with the cannons placed while it was hidden.

## 10x. The pixel style as the combat look (V2)

With V1 the pixel style became specifically the combat look, the cinematic half of a pair,
so it was pushed further from the flat one. All client-side; the tunables are new fields
under `art.generators`.

- **Height, from light falling from the north**: a wall block with nothing to its south
  shows a front face — a light lip, then dark dressed stone — and walls, castles and guns
  cast a shadow onto the ground south of them. The castle gained a shaded front below its
  roofline. At first the face was too subtle under the owner's tint and was darkened a step.
- **Sealed ground paved**, flagstones tinted with the owner's colour, instead of an alpha
  wash that was hard to read under textured grass.
- **Water**: darker with distance from land, and surf along the coast whose opacity breathes
  a little out of step tile to tile. The first depth measure was a breadth-first flood,
  i.e. Manhattan distance, and the sea stepped in visible diamonds; it is Euclidean now,
  measured outright within the shading range, and only when terrain is drawn.
- **What was generated but never drawn is used**: the crater decals mark shots on land,
  fading over `fx.craterRounds`, and the damaged-wall variants crack the blocks either side
  of a breach for the rest of the round. Both sit below the walls, so rebuilding covers them.
- **Rubble** for an eliminated player's wall: loose stones with the grass showing through,
  no face, no shadow — in the way, but plainly nobody's.
- **Inert guns** slump (a short, unlit barrel) and smoulder instead of the red strike the
  flat style keeps. No reachable snapshot has an inert gun — that needs a gun left
  outside sealed ground at a resolution — so it was first seen by the user in play.

## 10y. Build-phase effects (V3)

The third package of the visual pass. Sealing a castle is the most satisfying thing a
player does, and it used to pass unmarked: the territory simply appeared.

- **The flood** (`seal.ts`). The client compares the enclosure before and after every
  change and floods whatever territory was gained, breadth-first from the castle's own
  footprint or from the edge of the territory already held, so a widened loop floods only
  its new ground. Drawing hides what the front has not reached and never adds anything
  back, so a flood outlived by a breach cannot restore lost ground. A lit front trails
  `sealGlowTiles` behind it. It is drawn in both styles, since it shows exactly what the
  last piece sealed. **40 tiles a second was too fast**: a typical region filled in about
  150 ms and read as a flash. 16 lets the ground be seen being taken.
- **Flags hoisted** in both styles: the flat style gained a plain pennant, since the
  flat look is where building happens by default and the moment would otherwise have no
  flag at all. Its first pennant was too small at a three-player tile size and was
  enlarged.
- **Pieces settle** from slightly large and bright, and in pixel style throw dust from
  their outer edges only.
- **The pixel ghost is the wall it would make**, joined to itself and to the standing wall.
  At first each of its cells was outlined, which cut the joined wall into squares again;
  only the outside is outlined now.
- **Overtime rings the board** in a pulsing red border, drawn just inside the board: drawn
  on its edge, half of it fell under the HUD bar and off the bottom of the window.
- Seen in screenshots driven through Playwright's library (for the mouse, to see the ghost)
  and in bursts of frames from a watched match, picked out by measuring what changed.

## 10z. Combat effects (V4)

The fourth package of the visual pass, mostly in the pixel style, which is the combat look.

- **The lob**: the ball grows by up to half again toward the top of its arc while its
  shadow shrinks and fades, so height reads twice over.
- **Impacts by what they hit**: in the sea a white plume and two rings (no blast, no
  scorch); on open ground a blast, a scorch mark and dust; on a wall a blast, the debris
  already thrown, and a breach that smoulders for `fx.smoulderMs`. **The first splash was
  too faint** against the patterned sea and gained the plume and a thicker bright ring;
  **the first smoke was grey and vanished against the grass**, and is dark now, as burning
  stone gives off, with embers that show more often.
- **Muzzle smoke**: puffs blown out along the barrel, slowing under drag and drifting up.
  The shot's origin is the tile at the gun's centre, so the muzzle is placed from there.
- **The landing mark pulses ever faster** as the shot nears, and turns red and thick over
  the watching player's own wall. Both styles, being the warning a player repairs by; the
  effect frame now carries who is watching.
- **Flags are lowered** on a breach, in a darker shade, and go back up from wherever they
  had got to if the castle is sealed again. `FlagHoist` holds the logic and is unit-tested.
- Looking at water needed the player's own shots, since even recruits land their misses on
  land. Playwright's `mouse.click` did not fire in this game where a move followed by a
  press did — worth knowing before concluding a click handler is broken. The flag coming
  down was not caught on screen; the user checked it in play.

## 11a. The lobby shows the real map (V5)

The fifth package of the visual pass, with three decisions from the user: draw the seed
when the table is set so the preview is the real map; make it random every time a lobby
opens, with `?seed=` kept for testing; and let the host seat a bot in their own place,
which replaces the "watch the bots play" button.

- **The seed moved from the start to the table.** A room draws it at creation (from its
  random generator, which also issues tokens, so match seeds changed for every room seed;
  no test depended on the old values) and sends it in every `room` message; a local table
  takes it from `crypto.getRandomValues`. The host may draw another or type one in.
  Protocol 7.
- **The preview deals exactly what the match will** (`preview.ts`): the terrain from the
  seed, the island of each seat from `seatOrder`, the colour from `matchPalette`. A test
  builds the real local match and compares all three. **The first colours were wrong**:
  `createMatch` renumbers team labels densely in order of first appearance among the
  players, after the shuffle, and the colour family follows the renumbered id. The same
  renumbering means the lobby's team letter can differ from the match's — recorded in
  PLAN 11.5, since it predates V5.
- **A host watching**: the server marks the host's seat a bot's at the start, ignores the
  host's actions, and — found while writing it — must not hand the seat back when the host
  reconnects, which the generic "reclaim a seat a bot was holding" path would have done.
- **Server bots are numbered from one**, as the lobby numbers seats: the match said "Bot 2"
  for the lobby's "Bot 3".
- **Dressing**: a stone-block title and the game's sea drifting behind the menu and lobby
  (`decor.ts`), seat cards with the seat's number in its colour, rank badges per tier
  (chevrons, a star for the baron), team columns, a flash for a newcomer.
- Checked over a real socket on a second port, host and guest in two pages: the guest saw
  the host watching, the host's match ran as a spectator, and the guest's island was the
  one the preview had shown. A server already on 8080 belonged to the user and was left
  alone — it runs the old protocol until restarted.

## 11b. The end of a round and a match (V6), and the team letters

The last package of the visual pass, and the fix for the team letters found in V5.

- **Team letters now survive the shuffle.** `createMatch` numbered team labels in order of
  first appearance among the players, after the seat shuffle, so the host's Team A came
  out as team 1 whenever a Team B seat became player 0 — and the letter changed between
  lobby and match. `denseTeams` (in `teams.ts`) numbers them in label order instead, and
  both `createMatch` and the lobby preview call it, so the two cannot drift again. A match
  created without labels is unchanged: each player is their own team, numbered in player
  order. No recorded hashes existed to break — the replay test records within its own run.
- **Points count up** in the island banner, total and all, while a glow sweeps the
  territory outward from its castles, both over `tallyMs`. The glow is the seal flood's,
  run without hiding anything and at a speed that finishes with the count. The HUD had
  rebuilt a banner's class whenever its text changed, which would have replayed its
  entrance on every counted frame; the entrance now restarts only for a new kind of news.
- **A lost life crumbles outward** from the middle of the island over `lifeCrumbleMs`,
  each block dropping debris as it goes — the deferred-sweep mechanism again, with times
  instead of a banner line. Cannons still vanish at once: the sim removes them from the
  state, and the client does not keep them.
- **Fireworks** over the winners for as long as the game-over screen stays. The first
  bursts were too small and sparse to read as a celebration and were enlarged.
- Seen in frame bursts across a resolution in which the player failed and the bots scored,
  and at a game-over snapshot.

## 11c. Choosing seats instead of teams

**Found by the user**: in a team game the per-seat team dropdowns did nothing. They did
send the change, but a team assignment is taken only if it leaves the teams equal, and
changing one seat's team always unbalances them — so every change was refused and the
dropdown snapped back. Letting it through would have raised the question the user put:
who moves to the other team to make room, and which one?

**The user's answer, built**: teams belong to seats, and the host chooses who sits in each
seat — a bot, or any person at the table by name — swapping with whoever was there. The
per-seat team dropdowns are gone; a seat's team is the column it sits in.

- `configure.move { from, to }`, host only, before the start. A bot swapped out takes the
  mover's old seat and keeps its skill; the host stays host wherever they go; anyone moved
  is sent a new `welcome`. Protocol 8.
- **The room had assumed seats were join order** in three places, all fixed: a newcomer
  now takes the lowest free seat rather than the next number; bots fill whichever seats
  are free at the start, and the seats are ordered by seat before the shuffle; and leaving
  before the start no longer renumbers everyone — which had undone any seating and, as a
  bug of its own, never told the renumbered players their new seat.
- A shrinking table brings anyone seated beyond it into a free seat.
- The local table keeps the host's seat, so a person playing alone against bots can pick
  their side too.
- Checked over a real socket with host and guest (both moved onto Team B; the match
  agreed, islands as the preview dealt them), and in the local lobby.

## 11d. The user's audio, registered; the enclosure cues moved

The user supplied 15 of the 18 cues. The manifest had drifted from the folder — six
effects supplied as `.wav` where it named `.ogg`, new variant counts, renamed music — so
21 files would never have played; `config/src/audioFiles.test.ts` now fails on any file
the manifest does not name, or a variant count a supplied cue does not have. Music takes
`variants` too, so the build-phase track can rotate among the three supplied. All 29
files were decoded in Chromium.

**The fanfare was never heard in play**, the user reported, and rightly: it was judged
at the resolution against the castles held the round before, so the usual round —
breached, repaired, holding the same castle — made no sound, and its one reliable
outing, the end of round one, was buried under the scoring. It now plays the moment a
placement seals one of the player's castles while building, together with the flood of
new ground. `enclosure_failed` now means a round that ends with nothing sealed — the one
that costs a life — rather than holding fewer castles than before, which counted two
down to one as failure.

**Later the same day**: the user's second batch — `enclosure_failed`, `player_eliminated`,
more `piece_place` variants, and a new cue, `place_cannon`, which replaces the menu click
when a cannon is set down — brings it to 18 of 19; `wall_destroyed` is left out for now.
**M had muted the whole page**, so typing a name with an "m" in the lobby muted the
music; the key now belongs to the match alone. That left a mute saved from before with no
visible sign and no way out outside a match — the user reported "no sound at all", and an
instrumented browser showed every file decoding and playing at zero gain — so a **Sound**
switch now sits in the corner of every screen and shows the saved state.

## 11e. Recording human play

For the human test sessions that 11.2 waits on. Decided with the user: automatic, no
questionnaire (feedback comes separately, compiled), no notice to players, no replay
viewer — data for tuning only.

- **A match is its inputs.** The simulation is deterministic, so a recording is the
  header (seed, the exact ruleset, terrain settings, players with team and tier, `null`
  for a person) and the actions of each tick something was done on, plus a fingerprint
  every 30 ticks and an end line. JSON lines, written as the match runs, so an abandoned
  match keeps everything but its end. A ten-round match is under 100 KB.
- **The server records its own rooms** through a callback, so `Room` stays free of files.
  **A local match** records inside `LocalMatch` — a person's move lands between ticks,
  ahead of the bots' on that tick, and the recording keeps that order — and the page
  sends the lines to the server it came from, batched, with `sendBeacon` if the tab
  closes. Uploads are validated line by line; a file must open with its own header.
- **`--replay`** in the headless harness runs recordings through the same statistics as a
  bot soak. The code moved into `stats.ts` for it, and a soak's table came out identical
  to the one before the move, hashes and all.
- Checked end to end over a real server: a local match and an online room with two people
  both recorded, and both replayed exactly; a full ten-round local match replayed to 23
  rows, the person's seat among them. `npm start -w` runs the harness from its own
  directory, so replay paths are resolved from where the command was typed (`INIT_CWD`).

**Statistics written as a match ends**, at the user's request, so nothing is run by hand
after a session: the server replays the finished recording and writes `<id>.stats.csv`
beside it. A replay of a whole ten-round match with every measurement takes about 0.2 s
(the heaviest single measurement about 15 ms), so it runs in the server process, deferred
past the step that ended the match. The statistics code moved to a shared package,
`packages/analysis`, for the server and the harness alike; printing the summary stayed
with the harness. One setting, `recordings.enabled`, turns recording, uploads and
statistics off together — checked on a live server: no folder, uploads refused.

## 11f. The visual pass, as it was planned

Moved here from PLAN §11.8 once all six packages were done, so the plan's own text —
the decisions and the steps as agreed on 2026-09-26 — stays on record. How each package
actually turned out is in 10w–10z, 11a and 11b.

**Agreed 2026-09-26, finished the same day** (ARCHIVE 10w–10z, 11a, 11b). Everything here
is client-side and cosmetic: no sim, protocol or ruleset change, so it cannot desync a match or move a balance measurement,
and it can proceed while 11.2 waits on human play. Cosmetic randomness may use
`Math.random` (the client is outside the lint rule), but durations, sizes and counts
belong in `art.default.json` like every other visual tunable, not in code.

**Verification, for every package.** Headless Chrome cannot check anything timed (§7), so
each package pulls its decisions into pure functions with unit tests — which look is on
screen, where the wipe line is, which walls are still drawn — adds a scene to
`tools/screenshots.sh` where a still frame shows it, and leaves anything under a second
to be looked at by a person.

Work packages in order. V1 is the feature; V2–V6 are independent of each other and can
be taken in any order after it, though V2 comes first because V1 makes the pixel style
the combat look specifically.

### V1 — Phase themes and the banner wipe — done

Kept as it was planned, for the record; how it turned out is §7 and ARCHIVE 10w.

**The original.** The banners either side of the combat phase cross the screen from top
to bottom, and the board beneath changes as the banner passes: from the simple, flat look
of building to the more realistic, cinematic look of combat before it, and back after.
The banner between the build and cannon phases does not change the look; instead it
carries the sweep of loose wall, which vanishes row by row as the banner passes over.

**Today** all three parts exist but are not joined: one style is chosen for the whole
match (`Scene.useTheme` is called once), the announcement is a CSS animation across the
window that knows nothing of the board (`@keyframes sweep`), and the sweep is drawn the
moment the sim applies it at the resolution — before the banner shows — although the sim
already reports exactly which tiles went (`walls_swept`, ignored by the client).

**Decided with the user:**

- Two style settings, **build look** and **combat look**, default **flat** and **pixel**.
  The combat look is on screen during combat; the build look everywhere else — castle
  choice, cannon placement, building. Both are chosen from the same list of styles, so a
  new style is offered for either, and **choosing the same style for both switches
  nothing** (the banner still sweeps; nothing changes under it). No separate "classic"
  mode: it is simply the default pair.
- **"Fire!" wipes build → combat, "Rebuild" wipes combat → build**, and "Place cannons"
  carries the sweep. The sim is untouched: it still sweeps at the resolution, and the
  client only delays _drawing_ it. That is safe because nothing is playable during an
  intermission, and the next phase does not begin until the banner has left.
- **No special rule** for the rare round in which nobody has cannons to place and the
  sim goes straight to combat: the pending sweep is drawn away by whichever banner comes
  next, so that "Fire!" carries both the sweep and the wipe.
- The styles stay a per-player choice in the menu, not a table setting: they are how you
  see the game, not its rules, so they never travel to the server or the snapshot.

**Steps:**

1. **Settings.** `art.style` becomes `art.styles: { build, combat }`, both `ArtStyleSchema`,
   defaulting to `flat` and `pixel`. The menu's single Style select becomes two, "Building"
   and "Combat", remembered in `localStorage`. `?style=X` still sets both, for the
   screenshot script and old links; `?buildStyle=` and `?combatStyle=` set one each.
2. **Which look, as a pure function** of state alone, so a client joining mid-intermission
   gets it right without history. Before an intermission the look is combat exactly when
   `pendingPhase === 'build'` (only combat leads there); after it, combat exactly when
   `pendingPhase === 'combat'`. Outside intermissions it follows the phase.
3. **The banner follows the sim clock.** Its progress becomes a pure function of
   `(tick + tickFraction, phaseEndTick, bannerTicks)` and is applied as a transform each
   frame, replacing the CSS keyframes and the `animationend` removal. Then the wipe line
   _is_ the banner, and both stay right through dropped frames and at `&speed=`. The
   announcement's text and standings lines are unchanged.
4. **Two themes alive at once.** The Scene gets one layer stack per look, each under its
   own root container. Separate stacks are necessary as well as clean: the pixel style
   calls `removeChildren()` on its layers and would wipe the flat style's graphics if
   they shared. During a wipe each root is masked by a screen-space rectangle split at
   the banner's centre line — new look above, old below — covering the whole canvas, so
   the pixel sea beyond the board switches with it. Outside a wipe only the current look
   is visible and drawn.
5. **Cost.** The hidden look is not kept up to date; it is marked dirty on any change and
   redrawn in full (terrain, territory, structures) when a wipe begins and on resize, so
   steady-state cost is what it is today. Its own state — cannon aims, flags, the water's
   frame — simply survives being hidden. Check the frame rate mid-wipe at eight players,
   where both terrains are live; the pixel terrain is the large one.
6. **Effects and overlay.** Only visible looks draw effects. There are no shots in the air
   during a banner — the intermission waits for the last to land — so a wipe never cuts
   a shot in half; debris from the last impact may still be falling and is simply
   clipped. The overlay comes from the look of the coming phase from the moment its
   banner starts, so the aiming cursor that appears with "Fire!" is already the combat
   one. The HTML layer (team tags, island banners, big timer) is above the canvas and
   takes no part. The shake moves the stage and so moves both.
7. **The sweep, drawn late.** On `walls_swept` the client keeps the tile list and draws
   structures from a display copy in which those tiles are still wall until the banner
   line passes their row, as `drawTerritory` already draws from the live enclosure rather
   than the state. **The owner must come from the board the client last drew**: the sim
   has already zeroed `owner` for swept tiles, and `islandId` is wrong for an eliminated
   player's rubble. Territory needs no such treatment — a loop enclosing anything cannot
   be swept (§1.3). Each tile crumbles as it goes: a new `Theme.noteCrumble(x, y, owner)`,
   a puff of debris in the pixel style and a short fade in the flat one. A client that
   joins mid-intermission never saw the event and shows the walls already gone, which is
   correct.
8. **Tests.** Pure: the look before and after every kind of intermission; banner
   progress at its start, middle and end; which swept tiles are still drawn for a given
   line. Screenshots: a new scene caught mid-wipe into combat, and one mid-sweep on "Place
   cannons" (real-time Playwright, with `&snapshot=` and a wait into the banner). Then a
   person watches a whole round at normal speed.
9. **Docs.** §7 describes the two looks and the wipe; the style parameters in CLAUDE.md
   change.

### V2 — The pixel style as the combat look — done

Kept as planned, for the record; how it turned out is §7 and ARCHIVE 10x.

Now that it is the cinematic half of a pair, push it further from the flat style.

- **Use what is generated but never drawn.** The atlas already holds crater decals and
  damaged-wall variants (`wall.<mask>.<damage>`), but `drawStructures` only ever asks for
  damage 0 and the `craters` container stays empty. Scorch marks where shots land on open
  ground; cracked wall beside a breach, tracked by the client from impacts. Both kept by
  the pixel theme, which is hidden while building — whether they fade over rounds or are
  cleared by the "Rebuild" wipe is decided by looking.
- **Pseudo-3D.** Walls with a south-facing front and a drop shadow; castles with a front
  face and corner towers. The original's combat view was in perspective; this is the
  cheap version of it.
- **Sealed ground** as a courtyard or cobble pattern instead of an alpha tint, so "sealed"
  reads at a glance.
- **Water**: animated foam along the shore, deeper colour away from land.
- **Rubble**: an eliminated player's wall gets its own broken texture rather than
  grey-tinted wall.
- **Inert cannons**: a drooping barrel and a wisp of dark smoke rather than a red strike
  through. The flat style keeps the strike-through, where plain information is the point.

### V3 — Build-phase effects — done

Kept as planned, for the record; how it turned out is §7 and ARCHIVE 10y.

In both styles where they are information, shared through `theme.ts` as the build hints
and fire reticle already are; per style where they are decoration.

- **Sealing a castle**: the territory floods outward from the castle in BFS order and its
  flag goes up. The single most satisfying moment in the game, and today it just appears.
- **A piece lands** with a slight settle and a dust puff, rather than appearing.
- **The ghost joins up**: in the pixel style the held piece previews with the wall shapes
  it would form with its neighbours.
- **Overtime** shows as a pulsing red border round the board.

### V4 — Combat effects — done

Kept as planned, for the record; how it turned out is §7 and ARCHIVE 10z.

- **The lob**: the ball grows toward the top of its arc while its ground shadow shrinks.
- **Impacts by what they hit**: a splash ring in water, dust on grass, embers and smoke
  lingering a few seconds on a destroyed wall.
- **Incoming**: the target marker pulses faster as impact nears, more strongly on your
  own wall.
- **Breach**: a castle's flag comes down when it is breached mid-combat, rather than
  vanishing.
- **Muzzle smoke** drifting from each gun after it fires.

### V5 — Lobby and menu — done

Kept as planned, for the record; how it turned out is §6, §7 and ARCHIVE 11a. Decided
with the user: the seed is drawn when the table is set, so the preview is the real map;
it is random each time a lobby opens (`?seed=` still sets one); and the host may seat a
bot in their own place, which replaces the "watch the bots" button.

- **A mini-map** of the table as it stands: the pattern for the chosen player count,
  generated from the seed exactly as a match would be, with team letters. Islands are
  shuffled among seats at the start, so it shows teams, not who gets which island.
  **Open:** offline the menu's seed is known; online the room draws its seed only at the
  start, so either the room draws it when the table is created (a server change, but not
  a game-logic one) or the preview shows a representative map.
- **Seat cards** in team columns, each with its colour swatch and a small rank insignia
  per tier, instead of plain rows.
- **An animated background**: the pixel sea behind the panel, or a blurred bot match being
  watched.
- A **pixel-art title**, and a little feedback when a person takes a seat or the room code
  is copied.

### V6 — Resolution and match moments — done

Kept as planned, for the record; how it turned out is §7 and ARCHIVE 11b.

- **Points count up** across the territory as they are banked, during the intermission.
- **A lost life** crumbles the island's walls outward rather than clearing them at once.
- **Game over**: fireworks over the winning island(s).

---

**The image failed CI after recording landed** (`a38d814`): the server created
`recordings/` at start-up, the image runs it as the unprivileged `node` user in an `/app`
owned by root, and `mkdir` failed with EACCES — the server died before it listened, and
the job's 30-second wait for an answer ran out. Reproduced without Docker by starting the
bundle in a read-only copy of the image's layout. Fixed twice over: the Dockerfile makes
`/app/recordings` and gives it to `node`, and a server that cannot make its recordings
folder now warns and runs on without recording (`openRecordingStore`), since a recording
is never worth the game server.

## 11g. Alternative visual themes (M10)

Planned in PLAN §11.9, agreed 2026-09-27: per-style palettes, then Night as the proof of
them, then offering each look only the styles made for it; Cyberpunk is the next theme
after those.

**Per-style palettes — done.** `stylePalettes` in `art.default.json` lays a style's own
colours over the shared ones; `artForStyle` does the laying, and every theme is handed its
result, so no theme's drawing code changed. Overrides rather than a full palette per style,
since a new theme mostly recolours land and sea and would otherwise repeat the rest.
Player ramps are overridden whole and checked against the shared ones by name, order and
hue: a hue may move at most 15 degrees, the gap between azure and sky in one team family.
One thing a palette alone could not do: the canvas has a single background colour, the
sea's, so a style with a sea of its own would sit in the other's frame. Each look now
fills the window behind the board with its own sea, under the same mask as the rest of
it. Checked with a temporary purple sea for pixel only: the flat look kept its own, and
the wipe split the margins at the banner. With no overrides, before and after screenshots
of both styles differ only by the clock.

**Step 2, every theme reading its own palette, needed no code**: the pixel sprite sheet is
generated from the art each theme is handed, and every shared helper in `theme.ts` takes
that art too.

**Night — done.** The pixel theme under a second style name, `night`, with fourteen
palette entries of its own and the shared player ramps. A near-black sea, dark cool land,
and the shore's pale rim telling the two apart. **Warm stone for torch-lit walls was tried
first and failed**: walls are the stone sprite multiplied by the owner's colour, so a warm
stone turned azure walls grey and violet greyish, which breaks the rule that a player
keeps their hue. Neutral, bright stone keeps all eight hues at eight players. The dark
stone was lifted once, because breached, inert guns vanished into the ground.

**Styles per look — done.** `STYLE_LOOKS` in the config package says which looks each
style is made for: a property of the drawing code rather than a tunable, so a table in
code, typed so that a style cannot be added without an entry. The menu offers each look
`stylesFor(look)`; `ArtStylesSchema` refuses a default pair that breaks it; and the URL
parameters and the menu's saved choice go through `chooseStyle`, which takes the first
candidate made for the look, so a stale saved choice or `?style=` naming a one-look style
falls through instead of drawing a look in a style never made for it. Every shipped style
still serves both looks, so the rules are tested against a table with a one-look style.

**Cyberpunk — done.** A theme of its own (`cyberpunk.ts`), drawn from shapes like the
flat style, for combat only. Its colours are a palette of eighteen entries and neon
player ramps generated from the shared ones: the hue kept exactly, saturation raised, and
lightness mapped as 0.3 + 0.6 L so that each team family keeps its order of lightness —
maxing every colour to one lightness would have made azure, sky, navy and steel one
colour. Its tunables are `art.cyberpunk`. Glow is a second Graphics per layer with
additive blending, as planned; no filter was needed. From the first screenshots, two
changes: a thick wall read as one slab of colour, heavier than the sealed ground inside
it, so its body was darkened and each block's cell drawn faint in it; and the island
tint was halved, so that sealed ground stands out from the land. Screenshots at two,
four and eight players, in teams of two, and mid-wipe against Minimal. The sub-second
effects — impact glitch, sparks, the power-down flicker, the hologram's flicker — need a
person to see them.

**Cyberpunk walls in 3D — done**, asked for by the user so that the swap from a textured
build look reads as the same walls lit differently. The pixel style's geometry, not its
look: a front face on every block with nothing to its south, at `frontFacePx` of the
tile, so faces line up exactly across the banner; the neon rim moves to the top's lip,
and down a shared side where a neighbour has a face and the block does not. Pixel casts
a shadow; on near-black ground a shadow is invisible, so the owner's colour spills onto
the ground in front instead. The first try barely read, because the top and the face
were nearly the same darkness; lifting the top 30% toward the owner's base colour and
darkening the face made it stand up.

**Cyberpunk's neon title — done.** The menu's title follows the combat look: while it is
Cyberpunk, the stone letters give way to the same 5x7 glyphs as a neon sign, in the
style's own magenta with a canvas-shadow glow and a white core, flickering on by a CSS
animation (off under reduced motion). Tubes run between cells side by side or one above
the other, and diagonally only where two cells meet at a corner alone, so an M reads as
strokes rather than a grid (`neonTubes`, tested). Smooth rather than pixel art, drawn
with room for the glow, which a negative margin gives back so the letters stand where
the stone ones do. Checked in a browser: the title switches as the dropdown changes, and
the building look's dropdown does not offer Cyberpunk.

**A title for every style — done**, the user's request once the neon one was in: stone
stays Pixel art's; Minimal's is flat blocks with a hairline gap, as its walls, each
letter in a player's colour; Night's is the stone in Night's palette, moonlight on the
top edge instead of gold, a pale halo and a few seeded stars. `TITLES` is a record over
every style, so a future style must bring one. The menu shows the title of the look
chosen last (the combat look as it opens, so the default pair still shows stone), and
every title reports how its letters sit in its image so `titleLayout` can show all of
them at one letter height, stone exactly as before. Minimal's first gap was a quarter of
a block and read as dots; drawn at twice the resolution with a one-pixel gap it reads
as blocks. Checked in a browser, the title changing with each dropdown.

**Cyberpunk opened to building — done.** Asked by the user whether anything justified
refusing it as a build look: nothing did. The restriction was taste carried over from
the plan ("building wants something calmer"), and the theme already drew everything a
build look needs, since a look is drawn whole during a wipe. What was thin as a build
look was filled in: the piece in hand is drawn by the same code as standing wall, joined
to the player's own wall, with faces; a gun being placed is a lit ring; a placed piece
throws sparks, as the pixel style throws dust. **The first invalid preview was a red
wall, which for the crimson player differed from a valid one by a one-pixel outline** —
so an invalid piece is now hollow, a red outline round a faint fill, and an invalid gun
is struck through. Seen by hovering in a scripted browser, valid and invalid, piece and
gun. The one-look mechanism stays, tested against a table with a one-look style, for
Blueprint.

**The menu title in both looks — done**, the user's idea, "one part in the build theme
and another in the combat theme". Of the ideas offered (a split at a banner's line, the
line sweeping as the banners do, a split by word, a split backdrop, a live preview), the
first two together: every title already puts its letters in one place at 8 pixels a
cell, so two stacked images coincide letter for letter, and CSS clip-paths cut them at
the line. The sweep is a pure function of time (`titleSweep`), a round in miniature that
keeps the game's rule that the arriving look is above a banner's line, and is tested to
change a row only as the line passes it — an earlier sketch that looped the line would
have flipped half the word at once. A backdrop per style, split the same way, was planned
next and then dropped by the user: changing backdrops would be too distracting.

**Blueprint and Parchment — done**, both for either look at the user's wish ("better
give the players more options"), without area tags ("arcade style, not too much
information on the main screen"), and with Parchment's wax seals in owner colours. The
wall geometry and hatching moved out of Cyberpunk into `walls.ts`, tested as ASCII
pictures, and the three shape-drawn styles build on it; Cyberpunk's walls were checked
pixel-identical after the move. Gun aiming, copied between styles until then, became
`GunAims`. Both palettes' player ramps are generated from the shared ones with the hue
kept exactly and each team family's order of lightness kept: Blueprint's washed toward
white (L 0.55 + 0.3 L), Parchment's muted and darkened to read as ink on paper
(L 0.16 + 0.42 L, saturation at most 0.62). Parchment is the first light style, so its
`uiInk` is dark: the shared build hints, flood core and reticle draw in it. From the
first screenshots, Parchment's two contour lines read as boxy frames round every island
at eight players and were cut to one, and its wax seals came out small and cog-like and
were made larger and smoother. Found in the user's first game with it: ink stains, which
last three rounds, were drawn in the effects layer above the walls and showed through
wall rebuilt over them; they now have a layer of their own under the structures, as the
pixel style's scorch marks do. Checked at two and eight players, close up, sealed and
breached, across a wipe from Pixel art, and as menu titles alone and split.

**Night's torchlight — done**, as agreed: torches at every sealed castle with a pool of
light that is lit while sealed and doused by a breach, light from muzzle flashes,
burning shot and smouldering breaches, and a torch at each end of Night's menu title
lighting the stone. Built into the pixel theme and switched on for Night alone. The
rule learnt from the warm stone held: light on the ground goes in the territory layer,
under the walls, so every player keeps their colour, checked at eight players; flames
and the glow round shots in flight are above. The first pool, 2.6 tiles across at 0.22,
was all but hidden by the guns packed round each castle; 4.4 tiles at 0.32 reads.
Seen in one frame: a sealed castle lit, and a breached one dark with its breaches
glowing. The torches' lighting and dousing is a pure function (`nextTorch`), tested.

**Territory held through combat — done**, the user's request, from the original: a
breach counts for nothing until the build phase, so the territory and every sign of a
sealed castle should not come down with the first shots, which in most themes took most
of the combat look's effects with them. Display only. The client already computed the
enclosure itself (it had to, after "the sea counted as wall" in 10s: the sim's
stale territory carried a breached castle's shading into the build phase), so the change
is which copy each look is handed: the combat look the enclosure as combat began, the
build look the board as it stands, the HUD's castle count the held one until building
begins. `Scene` takes a territory and a set of sealed castles per look, and the rule for
when to hold is a pure function beside the look swap (`holdsCombatEnclosure`), tested.
No theme changed. Seen: mid-combat with many walls broken, every castle still lit in
Night and Cyberpunk; and under the "Rebuild" banner, Pixel art above the line already
showing both players' castles unsealed, Cyberpunk below still lit.

**The first recorded test game — checked.** One person against two gunners, played
locally through a page the server served: the recording and its statistics were written
as designed, and `--replay` found it exact, with statistics identical to the server's.
(The person won on points at the cap, 1658 to 1245 and 1062, failing to seal in two
rounds of ten — twice the bots' usual rate, the number 11.2 rests on.) Two fixes came of
it. The pieces budget, priced from a bot tier's pace, was written as 0 for a person and
read as "used none of the phase"; it is now empty, and the summary shows a dash. And a
recording did not say which code made it, though it replays exactly only against that
code: the server now stamps every header it writes — its own rooms' and browsers'
uploads alike, overwriting any claim a page makes — with its commit, from git or from
`BOLLWERK_COMMIT`, which the image is built with and CI passes. The field is optional, so
earlier recordings still read.

**U1, the HUD readable at eight — done.** The HUD rebuilt its whole markup every frame,
so nothing in it could animate; the roster now has a container of its own whose entries
are kept and only their contents rewritten, which lets scores count up (`countUp`,
tested, over `tallyMs`) and a change of places slide. Free-for-all is now in standing,
best first — reusing `standings`, which the end screen already sorted by; a team match
keeps the fixed team order chosen in 10u. Past four players in free-for-all the words
give way to icons, with the words on hover; the phase block never wraps; the bar's gap
tightened. Eight entries first fitted at 1400 pixels and overflowed at 1280, and fit at
both after the spacing was cut. The big timer, already red for the last three seconds,
now beats on each, and on overtime's three. Probed in a browser: scores climbing over
about 1.4 s at a resolution with a change of places, and the beat on 3, 2 and 1.

**U2, combat aids — done**, less the breach markers, which the user dropped: they were
tried before, as the gap marks removed after the first human play, and were very
distracting. Reload rings round the player's own guns, filling with each shot's flight
and flashing as it lands, and an aim line from the gun a click would fire — the sim's
own `findReadyCannon`, so it cannot disagree with `fire` — along the arc the shot will
take. Both shared helpers in `theme.ts`, called by all six styles; `shotLift` now takes
any course, not only a shot. Seen in a scripted game at Pixel art, Cyberpunk and
Parchment: four guns reloading with their rings part filled, and the dotted arc from the
ringed gun to the cursor, whose first brightness, 0.45, was a little faint on grass.

**U3, the end-of-match summary — done.** A `MatchLog` fed the events the client already
receives: wall destroyed credited through `shot_fired` to whoever fired, lives from
`player_continued`, scores and castles at every `round_resolved`. A team's castles are
its best round together (`mostCastlesOf`), not the sum of its members' separate bests.
The table gains three columns and an SVG chart of every score by round follows it. Tested
against hand-made events and a whole three-round match played by bots, where the log's
last scores and lives agree with the state. Seen at the end of a real ten-round match at
four players and at teams of two, watched at four times speed: the caption first
spanned the panel and labelled the chart's start "round 1" where its lines begin from
nought; the island labels, in the layer above the HUD, sat on top of the summary and now
step aside at game over; and a jump straight to the end showed noughts, so the columns
appear only when the log saw a resolution.

**U4, banners in the arriving look — done.** The phase banner is HTML, so each style's is
a class of `.phase-call` in CSS, chosen by a record over every style (`BANNER_CLASS`), so
a new style must bring one as it must a title; the announcement takes the style of the
look that arrives with it. Only the dress changes: the wipe follows the band's middle,
measured each frame, whatever padding a style gives it. Seen mid-crossing in every
style; Blueprint's first title block was the sheet's own blue and read only by its
rules, so it is a deeper blue laid on the drawing. One capture showed a white band over
the board that two repeats and a probe of the page could not reproduce — taken seconds
after the stylesheet changed, most likely the dev server swapping it in.

**U5, before the match — done**, which completes 11.10. The lobby's map takes the chosen
build look's colours, with its seat numbers and ring in the shared ink, since Parchment's
own is near black on its islands; the seat cards keep the shared colours, which read on
the lobby's panel. Castle choice already raised the ring at once, so what it lacked was
the ask and the moment: the castles to choose now breathe in the accent, shared by every
style in place of five plain outlines, and each choice, anyone's, breaks two rings out
from the castle in the chooser's colour (`choiceBurstMs`). The menu's Effects setting is
kept with the looks; `motion.ts` answers whether motion is reduced, from it or from the
system, for the title's sweep and the roster's slide, and a class on the page mirrors the
stylesheet's reduced-motion rules — and, beyond what the system setting did, it stops
the board's shake. Seen: four lobby maps, the pulse on a person's four castles and the
bots' choices bursting, the menu's new field.

## 11h. Finished work moved out of the plan (2026-09-28)

PLAN keeps only open work, so the sections of its §11 that were finished moved here as
they stood, under their old numbers, which commits and the entries above cite. The
theme rules every style keeps moved into PLAN §7, and team mode's one open item, bots
that do not help a teammate build, into PLAN 11.5.

### Formerly PLAN 11.1 Round cap and points scoring — done

The rules are §1.7, the lobby setting §6; how they were settled is ARCHIVE 10r.

### Formerly PLAN 11.7 Team mode — done

The rules are §1.8, seating and the lobby §6; how it was built and measured is ARCHIVE 10u.
Left open: **bots do not help a teammate build**, even under `crossIslandBuild: all` —
teaching one to help without wrecking a person's plan is its own question.

### Formerly PLAN 11.8 Visual pass — done

Agreed and finished on 2026-09-26, touching no game logic: two looks swapped by the
banners either side of combat, the sweep drawn away under the "Place cannons" banner
(V1); the pixel style made the cinematic combat look (V2); effects for building (V3),
combat (V4), the end of a round and of a match (V6); a lobby showing the real map (V5).
The result is §7; the plan as agreed, and how each package turned out, are ARCHIVE
10w–10z, 11a, 11b and 11f.

### Formerly PLAN 11.9 Alternative visual themes — done

**Agreed with the user 2026-09-27; per-style palettes, Night and styles per look done.**
Client-side only, like 11.8: no sim, protocol or ruleset change. A style may be made for
the **build look, the combat look or both** (`STYLE_LOOKS`): the menu offers each look
only the styles made for it, the schema refuses a default pair that breaks it, and a
link's or a saved choice that names a style not made for a look falls through to the next
(`chooseStyle`) — so `?style=` naming a combat-only style changes combat alone.

**First, per-style palettes — done** (§7, `stylePalettes`). The cheapest way to a new
textured theme is now to let the pixel theme take a different set of sprite generators
and a different palette, rather than writing a second large `Theme` class.

**Rules every theme keeps:**

- **A title of its own for the menu** (`TITLES` in `decor.ts`, a record over every
  style, so none can be added without one).

- **A player keeps their hue across the look swap.** If red became magenta under the
  banner, nobody could follow who is who. A theme may restyle a player's colour — neon,
  ink, pastel — but not change it; the eight colours and the team families must stay
  distinguishable in every theme.
- **Information stays readable**: the flood of newly sealed ground, the red mark over
  your own wall, the overtime border, the aiming cursor. These are shared helpers in
  `theme.ts`; a theme restyles them only where it keeps them legible.
- **Land, sea, wall and sealed ground tell apart at a glance**, including in a dark
  theme.

**The themes.** Agreed 2026-09-27: after per-style palettes, Night and styles offered per
look, **Cyberpunk comes next**, ahead of Blueprint:

1. **Night** — **done**: the pixel theme under its own palette, for both looks. Moonlit
   islands on a near-black sea, walls in bright moonlit stone, and torchlight (below), which palette
   alone could not do (ARCHIVE 11g).
2. **Blueprint — done** (§7). Planned as a build look; offered for both at the user's
   wish, for more choice, with no area tags on sealed ground — the game is arcade and
   the board should not carry much text. As planned: blue drafting paper with a grid,
   walls as white technical lines, castles as plan symbols, sealed ground hatched.
   Minimal stays as the style to debug against.
3. **Cyberpunk — done** (§7), neon menu title included — planned as a combat look, the
   user's idea, and opened to building too (ARCHIVE 11g). As planned: **Circuits, not runes** (runes are
   another theme, arcane, not planned). Brightness means structure and colour means
   ownership: walls are the brightest outlines on the board, each in its owner's neon;
   land is a dark grid, the sea near black with circuit traces and pulses running along
   them, fading toward the islands. Castles have a glowing core; sealed ground is a lit
   grid floor in the owner's colour; flags are holograms that flicker on; shots are
   plasma tracers, impacts bursts of light and glitch, gun smoke sparks; a breach shorts
   out with sparks and goes dark; an inert gun powers down with a flicker. A neon title
   for the menu. Glow by additive blending of a second, larger shape rather than a bloom
   filter, which costs frame rate at eight players; try the filter only if that is not
   enough.
4. **Parchment map — done** (§7), both looks. As planned, except that the wax seals are
   in each owner's colour rather than red, which would have been one player's: sepia
   land, the sea in ink contours and wave strokes, walls as inked stone, shots as ink.

**No further styles for now** (decided 2026-09-27): the six are enough. Considered and
not planned: a retro arcade CRT look, an arcane runic theme, and a high-contrast theme
with a pattern per player, the last the one worth reconsidering for six to eight players.
Cyberpunk stays as it is, its sea pulses included in the build look.

**Torchlight for Night — done** (agreed and built 2026-09-27; tunables in `art.night`).
Night is the pixel theme under its own palette; torchlight is drawing code of its own,
switched on for Night alone, so the pixel style is untouched. **The light falls on the ground, not on
the walls' colour**: warm stone was tried and turned azure walls grey (ARCHIVE 11g).

- **Torches at every sealed castle**: two flanking the gate, flames flickering a little
  out of step, and a warm pool of light on the ground two or three tiles across, fading
  at its edge and breathing with the flicker — a wider shape blended additively, as
  Cyberpunk's glow is. **The torches carry information**: a sealed castle is lit, a breach
  douses them with a puff of smoke, and re-sealing relights them, so lit means sealed and
  dark means breached across the whole map.
- **Light from combat**: muzzle flashes briefly light the ground round the gun; shots
  carry a small warm glow, as burning shot; a breach casts a faint flickering glow for as
  long as its embers smoulder.
- **A torchlit menu title**: Night's title with a small torch beside the word and its
  warm light on the stone.
- **Readability**: the pools stay faint over walls, so every player keeps their colour —
  checked at eight players, with the brightness capped if a colour drifts. Sizes,
  flicker and brightness are config. Faces keep their height, so wipes still line up.
- **Not included**: darkening everything outside the light, which would hide a board
  that building and aiming need whole; torches along the walls, which is clutter.

**Verification** as in 11.8: screenshots of each look in combat and building, both
styles mid-wipe, and every player colour side by side at eight players.

### Formerly PLAN 11.10 UI and effects polish — done

**Agreed with the user 2026-09-28 and done the same day**, while human testing went on.
Display only, like 11.8 and 11.9: no sim, protocol or ruleset change. Anything drawn on
the board is a shared helper in `theme.ts`, drawn in every theme's colours, as the
aiming cursor is; anything timed is a pure function with tests, since headless Chrome
cannot check it; tunables go in `art.default.json`. In this order:

**U1 — The HUD, readable at eight — done** (ARCHIVE 11g). The eight-player
screenshots wrapped each roster entry onto three lines and "round 3 / 10" under the
timer.

- A compact roster at six to eight players: icons for castles, guns and lives rather
  than words, a narrower entry, the team layout checked the same way.
- Scores that move: the roster's numbers count up as points bank, as the island banners
  already do, and rows slide into a new order rather than jumping.
- The clock louder at the end: the big timer figure in the sea pulses and turns red over
  the last seconds of a build phase, as the clock's cue sounds.
- Checked with screenshots at two, four and eight players, free-for-all and teams of two.

**U2 — Combat aids — done** (ARCHIVE 11g).

- Reload rings: a thin ring round each of the player's own guns filling as its shot
  flies, and a brief flash when it is ready — flight time is the reload, and nothing on
  the board says which guns will fire.
- An aim line: while aiming, a faint line from the ready gun a click would fire to the
  cursor, chosen by the rule the game uses, so it is never wrong.
- **Not breach markers**: dropped by the user, who found them very distracting when they
  were tried before — the gap marks removed after the first human play (§7).

**U3 — The end of a match — done** (ARCHIVE 11g). A summary under the fireworks: per player the score,
castles held, wall destroyed and lives spent, and a small chart of every player's score
round by round, so it shows where the match was won. From the events the client already
receives.

**U4 — Banners in the arriving look — done** (ARCHIVE 11g). The phase banner is one dark band with gold text
in every style, though it is exactly where the look changes. Each style gets its own: a
neon strip for Cyberpunk, a parchment ribbon for Parchment, a drawing's title block for
Blueprint, flat colour for Minimal; Pixel art and Night keep today's. A record over every
style, as the titles are, so a new style must bring one. The wipe's geometry does not
change.

**U5 — Before the match — done** (ARCHIVE 11g).

- The lobby's map in the chosen build look's colours, not plain ones.
- Castle choice with more to it: the castles to choose pulse softly, and each player's
  choice is marked on their island as they make it.
- An effects setting in the menu, full or reduced, saved with the looks: reduced turns
  off the shake, the flashes of the sweep and the title's repeating sweep, for anyone who
  wants that without changing their system's reduced-motion setting.

## 11i. The second visual pass, W1: fixes found in the screenshots

The first package of PLAN 11.11, all four found in the screenshots taken to plan it.

- **Blueprint's stray line.** A thin stroke ran from near the top-left of the window
  across the first island, in every build-phase capture. Pixi v8 starts each path at the
  last point of the one before, and `arc` joins its start to the current point by a line,
  so the dashes of an inert gun's ring — each a bare `arc` — were joined to wherever the
  previous path had ended. Each dash now moves to its own start first; so does the gun
  being placed, which had the same fault, and Parchment's broken wax seal, whose rim was
  drawn from its centre and carried a spoke.
- **Blueprint's inert guns** were a one-pixel dashed ring in dark rock, all but invisible
  on the sheet; they are drawn in the owner's ink at the style's line width.
- **Parchment's sea was the land's paper**, a shade darker, told apart only by the ink of
  the coast. It is washed a faded grey-green, as old maps colour their seas; the land
  keeps its warm paper. A palette change alone (`stylePalettes.parchment`).
- **Parchment's compass rose** sat under the big timer and muddied its figures. It goes
  to the bottom-right corner, the one the HUD leaves alone (`roseSpot`, tested). The
  first try measured the corner from the sheet drawn round the map, which runs past the
  window, and the rose came out half off-screen at two players and wholly at eight; the
  margin below the board is also shallower than the one above it by the HUD's inset. The
  view now carries the canvas size, and the rose is placed in the sea actually on screen.
  Seen at two, three and eight players.

## 11j. The second visual pass, W2: the pixel style upgraded

PLAN 11.11 W2, in the pixel theme and so in Night, which is that theme under its own
palette. Display only; the new tunables are `art.pixel` and three under
`generators.terrain`.

- **Castles** were a tinted box with a gate. The sprite is a curtain wall round a paved
  court, a round tower standing at each corner, a keep under a hipped roof lit from the
  north, and a portcullis in the front face, at the same face height as before so the
  wipe still lines up. The windows are dark in the sprite and lit over it while the castle
  is sealed: the sprite is multiplied by its owner's colour, so a warm light drawn into it
  would have come out green on one island and grey on another.
- **Guns** were a dark disc under a turning barrel. They stand in a pit of dressed stone,
  on a wooden carriage — cheeks, transom, a wheel either side — that turns and recoils
  with the barrel, generated at every step and recoil frame as the barrels are. The wood
  is its own sprite and untinted, since wood in the owner's colour stopped reading as
  wood; the pit's rim and the iron barrel carry the colour.
- **The coast.** The sand was three ragged pixels inside a shore tile tinted as hard as
  the grass beside it, which made every coast a coloured rim. The beach is now a sprite of
  its own, over the grass, tinted only faintly. Corners are rounded inside their tiles
  (`coast.ts`, tested): cut back where the land turns outward, with the sea drawn beneath
  the tile, and filled in where it turns inward, with a fillet of beach in the corner of
  the sea tile, the two measured to one arc so the beach runs across the seam without a
  step. **A fillet goes only where three tiles of land close round a corner**: two
  meeting at a point are not joined, since the escape flood is 8-connected and the sea
  passes between them — a fillet there would draw a seal that is not.
- **The sea** repeated one tile everywhere, and its flecks made a visible grid. Tiles now
  come in variants (`waterVariants`), scattered by a hash, each with flecks of its own that
  no longer change frame to frame. Glints wink at a rate per tile of sea, and crests form
  on open water at least three tiles from land and drift with the wind. **The first
  crests were little arcs and read as gulls**; a crest is now a lit dash over the shade of
  its trough.
- **Cloud shadows** drift over everything, wrapping round the area drawn. **The first
  were dark smudges** — small, round, too dark — and read as dirt on the sea; they are
  now twice the size, wider than tall, fainter, and softened by six rings a blob.
- **Reduced motion**: the clouds stand still, and there are no glints, which flicker, or
  crests, which drift. **Night** has no clouds, having no sun; its glints are moonlight.
- Seen at two, three and eight players, both styles, close up and whole.

## 11k. The second visual pass, W3: living land

PLAN 11.11 W3, in every style. Display only; tunables in `art.scenery` and `art.pixel`.

- **Scenery** (`scenery.ts`, tested) is placed from the match seed alone, so both looks put
  a tree on the same tile and the wipe does not move it: copses of broadleaf trees or
  pines, thinning to bushes at their edges, and lone trees, bushes and boulders. Only
  inland — a tree on the beach looked washed up — and not on or beside a castle.
  **Fields**, in the plan, were left out: a flat patch of colour is what sealed ground is.
- **Cleared for good.** A tile loses its scenery once anything is built on it or it is
  sealed, and keeps nothing after — so no tree grows back through a breach, and a look
  holding the enclosure through combat clears no differently in the end. Each look keeps
  its own tracker, since a hidden look is only redrawn as a wipe reveals it.
- **The puff** comes only from a piece landing, which the scene tells the looks on screen
  before their redraw; a tracker puffs only for what it last drew. Clearing on the redraw
  alone would have had a hidden look, revealed, throw up every tree cleared while it was
  away. Pixel art and Night knock trees into leaves and boulders into chips; the styles
  drawn from shapes share `ClearingPuffs`.
- **Readability, found in the screenshots**: Blueprint's first tree was a circle with a
  cross — a gun's survey mark in small — and is a landscape plan's scalloped canopy now;
  Pixel art's first boulder was a round grey rock, the double of a cannonball in flight,
  and is two low, earthy stones with moss on them. Cyberpunk's nodes are dim and neutral,
  since on that board brightness means structure and colour an owner.
- **Ocean life** (`pixel/ocean.ts`, tested), in Pixel art and Night: a boat under sail
  crossing a row of open water now and then, gulls wheeling with their shadows on the
  water, a fish jumping. All of it outside the box round the land by a tile, where no shot
  flies, on screen and out from under the HUD — for which the view now carries the HUD's
  inset. None under reduced motion.
- Seen in every style at three players and in Pixel art at two, close up.

## 11l. The second visual pass, W4: atmosphere

PLAN 11.11 W4. Display only; tunables in `art.pixel` and `art.cyberpunk`.

- **The day by round** (`daylight`, tested): morning gold as a match opens, plain noon
  light, sunset at the last round, coming round every ten rounds when there is no cap.
  **A tint on the ground and sea only**, in the territory layer under the walls — the
  rule the torchlight taught, since a wash over everything shifts every player's hue.
- **Weather per match** (`weatherFor`, tested), from the seed and `weatherOdds`: clear,
  overcast (two and a half times the clouds, darker, a grey cast on the ground), rain
  (overcast, with streaks slanting on the wind over everything and rings on the sea) or
  fog (pale banks drifting where the clouds' shadows would). None at Night, and no rain
  under reduced motion. Seeds 1, 2, 5 and 7 give rain, fog, clear and overcast, which the
  screenshot scenes use.
- **Night's sea**: a lighthouse off the outward corner of every island — the one farthest
  from the middle of the map, on the sea tile diagonally beyond its land, so nothing is
  ever built under it — whose beam turns over the water, lit into the ground layer like
  the torches' pools. A path of moonlight on the outer ocean: **first kept above the
  land, where at three players it sat under the HUD bar and was never seen**; it takes
  the deeper band now. Fireflies wander and wink over the land. Its glints, from W2, are
  the stars on the water the plan asked for.
- **Cyberpunk**: thin fast rain in the sea's neon, faint enough to read as weather and not
  as a shot, and a wall hit's flash split into magenta and cyan for a moment.
- **Bloom**: the Effects setting gains **High**, full with the glow layers of Night and
  Cyberpunk under a blur filter — the filter the plan for Cyberpunk held back for frame
  rate at eight players, now there for whoever asks. Read as a theme is made, so it
  takes effect from the next match.
- Seen in each weather at three players, at the last round's sunset, and at Night at two
  and three; the rain's movement, the fireflies' winking and the beams' turning need a
  person to see them.

## 11m. The second visual pass, W5: the board, felt

PLAN 11.11 W5. Display only.

- **The sealing preview** (`sealPreview.ts`, tested), a menu setting off by default:
  while the piece in hand fits and would seal ground, that ground is washed and outlined
  in the valid ink. It asks the sim's own `computeEnclosure` with the piece's cells stood
  in as wall, so it cannot disagree with the rules (the lesson of 10v), and counts anyone's
  ground, for a piece laid on a teammate's island. The ghost is asked for every frame, so
  the answer is kept until the tile, the piece or the board changes. Unlike the gap marks
  removed after the first human play it shows what a move would do, not which move to
  make — but it is information, so the testers are to judge it before it is ever on.
- **A gun set down** is told to the looks as a landing, so it settles as a piece does and
  each style's own dust or sparks, and the scenery under it, go with it — no new hook in
  every theme.
- **The held piece** casts a soft shadow to the south-east and swings a quarter turn into
  place as it rotates (`GhostMotion`). Pixel art draws its piece as sprites, so its shadow
  has a Graphics of its own beneath them.
- **A knockout** (`RuinSmoke`): the island's castles burn for eight seconds and smoke for
  the rest of the match, in every style; Pixel art and Night fly the flags at half-mast,
  struck dark. **The first smoke was dark and vanished on the greyed island**; it is pale.
- **Wall chunks** in Pixel art and Night: four per block shot away, thrown out, bouncing
  once, lying with their shadows while the breach smoulders.
- **Blueprint's draftsmanship**: an eraser's smudge where a block was shot away, for the
  round and under the walls, so a block drawn in again covers it (the ink stains' lesson,
  11g); pencil strokes over a piece just laid, fading as it is inked.
- Seen: the knockout at round five, half-mast and smoke. The preview, the swing, the
  chunks' bounce and the pencil need a person, and a mouse.

## 11n. The first compiled test feedback: five small fixes

PLAN 11.12, the part done at once. All client-side; no sim, protocol or ruleset change.

- **The lobby's Copy button did nothing** over a LAN address (reported from Linux Mint).
  The clipboard API exists only in a secure context — https or localhost — and the call
  was written `navigator.clipboard?.writeText(...).then(...).catch(...)`: with the API
  absent the optional chain skipped the whole expression, fallback included, so the click
  had no effect at all. It now checks for a secure context first, falls back to selecting
  the code and `execCommand('copy')`, which plain http still honours, and only then leaves
  the code selected to copy by hand.
- **"1 team life left" beside two pips.** The `player_continued` event carries the
  continues left in the pool; the roster's pips count those plus the life being played,
  and the banner printed the raw number. Not a team fault — free-for-all said the same.
  The banner now counts as the pips do; "last life" at no continues was already right.
- **The reload ring could not be seen**, and was read as appearing only after the shot
  landed. It always filled over the shot's flight, which is the reload; it was a 1.5 px
  line hugging the pit, under the barrel and smoke in Pixel art. Now thicker, a little
  further out, over a dark halo, with a stronger track. Seen firing in Pixel art,
  Minimal, Parchment and Cyberpunk, rings part-filled on every gun in the air.
- **No hidden keys**, the user's rule: "press R to play again" (which in fact went to the
  menu) is a **Back to menu** button, and M's mute is gone too, the corner's Sound switch
  doing that job. The end screen is a node of its own rather than part of the markup the
  HUD rewrites each frame, since a button replaced between press and release never
  receives the click. R and E still turn the held piece, as a listed control.
- **The name is remembered** in the browser, as the looks are; `?name=` still overrides.

## 11o. Pockets count, as in the original (F1)

PLAN 11.12 F1, reported from the test sessions: walled ground with no castle in it was
refused as territory, which the original did not do. Now a sealed region on a player's
island holding no castle is their territory for every purpose — guns stand and fire
there, its tiles score — while that player holds a sealed castle anywhere. Decided with
the user: per player (a teammate's castle does not make your pocket count), and a pocket
never saves a round, so the life rule is untouched.

- **One change in the sim**: `computeEnclosure` now counts sealed castles before it owns
  the regions, and gives a castle-less region to its island's player when they are in and
  hold one. Scoring, cannon placement, inert guns, the bots and every client view read
  `territory`, so they follow with no change of their own. The old comment defending the
  rule — a bare 2x2 "cannon that can never be silenced" — was not true: a pocket's wall
  is shot like any other, and now its guns also fall silent with the last castle.
- **A ruleset switch**, `enclosure.castlelessRegionsCount`, on by default. The ruleset
  changed shape, so protocol 9; recordings made before replay against their own commit.
- **Tested** as pictures: a pocket with a castle sealed elsewhere is territory and arms its
  gun; breach the castle and the pocket goes with it; island 2's pocket is not made to
  count by island 1's castle; the switch off restores the old rule; pocket tiles score
  with the rest, and a pocket alone spends a life.
- **Measured**, three gunners, twelve seeds, the rule on against off: sealed 1.01 / 1.02,
  active guns 4.8 / 4.9, idle 20% / 19%, territory 51 / 51, every match to the cap either
  way. The hashes differ, so the rule engaged, but the bots barely meet it: they never
  wall a pocket on purpose. The balance question is how people use it, which the test
  sessions will show; teaching bots to (PLAN 11.6) is where the soak would move.
- The client's seal flood already started a region no castle or held ground reaches from
  its own first tile, so a new pocket floods like any other ground.

## 11p. Pause (F2)

PLAN 11.12 F2, for the test sessions: anyone at the table may pause, anyone may resume,
with no limit on count or length. Esc does it — the one keyboard shortcut the user
accepted, being what games use — and so does a button beside the Sound switch; an overlay
says who paused, with a Resume button. Protocol 10: a `pause` request and a `paused`
broadcast naming who.

- **The server steps no ticks while paused.** Every timer in the match counts ticks, so
  that one check stops everything at once — bots, phase clocks, the grace before a bot
  takes a dropped seat — and the recording gains nothing, so a paused match replays
  exactly. Resuming zeroes the room's accumulator, so the pause is not paid out as a
  burst of ticks; the client does the same with its own.
- **Moves sent while paused are dropped**, not queued to land on resuming with a plan made
  against a frozen board. The test shows the control: the same castle choice, sent
  unpaused, lands.
- A player reconnecting mid-pause is told it is paused along with their snapshot. A pause
  made by somebody who then drops holds until anyone resumes, which is the rule anyway.
- **Offline**, not advancing the local match is the whole of it: the bots think inside
  `advance`, and a local recording writes only stepped ticks.
- Checked in a browser: a local match's clock held at 19.2 s through two seconds of pause,
  and Resume, the button and Esc each toggled it; and over a real server with two people,
  Bo's Esc paused both screens ("Bo paused the match" on Ada's, "You paused" on Bo's), the
  clock held on both, and Ada's Resume cleared it for both.

## 11q. The open games browser (F3)

PLAN 11.12 F3, the last of the first feedback batch: why read out a code when the menu
could list the games? Decided with the user: public by default, a Public / Private switch
beside Play (a room is made the moment Play is pressed, so that is where the choice
goes), solo tables listed like any other — to play alone undisturbed, make it private —
and only rooms not started with a seat free. Protocol 11: `create` carries `public`.

- **Over plain HTTP**, `GET /api/rooms`, since the menu has no socket; the reply carries
  the protocol, and a page on another one shows no list rather than rooms it could not
  join. Under the dev server `/api/rooms` answers with the page, which does not parse, so
  the section stays hidden there, as the lobby falls back to a local table.
- **Refreshed every three seconds** while the menu is up, rewritten only when it changed,
  so a Join button is never replaced under a pressed mouse.
- **A stale Join**: `join` is refused `room_full` for a room full or started and
  `no_room` for one gone; either now returns to the menu with a line saying so, over a
  list fetched afresh, instead of the error page.
- Checked over a real server with six pages: a public table listed in another's menu
  with host, seats and rounds, a private one not; Join from the list landed in the same
  room and the host's lobby showed the newcomer; a room filled by code while another page
  still listed it sent that page back to the menu with the notice, and the next refresh
  no longer listed it.

## 11r. The second visual pass, W6: moments

PLAN 11.11 W6. Display only; tunables in `art.camera`, `art.summary` and
`effects.finalStampMs`.

- **The camera** (`camera.ts`, tested) is a container under the stage holding both looks'
  roots, zoomed and moved together. The wipe's masks stay on the stage outside it, since
  the banner's line is in screen space; `screenAt`, `tileAt` and `rowAt` go through it,
  so HTML over the board and clicks stay exact. The view is kept inside the fitted
  window, where there is board. It moves only while nothing is playable, and not at all
  under reduced motion.
- **The opening**: close on the viewer's island (2.4×) for the first 30% of the opening
  intermission, then out to the whole map as the banner crosses, a pure function of the
  sim clock so a client joining part-way is where it should be. **"You are here"** stands
  over the island from the first frame until a castle is chosen. Its first text was the
  player's own colour, and crimson on the dark box did not read: light text in a border
  of that colour.
- **Game over**: a push onto the winners over seven seconds. **First brought to the middle
  of the screen, the winner sat behind the summary**; it now grows about where it stands,
  the others drifting off the edges.
- **The final round**: the banner before its combat is headed "Final round" with "Fire!"
  under it (the small "Final round" line it replaces); a stamp lands across the board as
  the round opens; the round counter reads "final round 10 / 10" in the accent; and a
  faint warm dusk holds at the screen's edges until the end, in every style — Pixel art's
  sunset was its own — and never over the board's middle, so no colour moves.
- **The filmstrip** (`filmstrip.ts`, tested): at every resolution the client sees, the
  board a pixel a tile — sea, land, sealed ground washed in its owner's colour, walls in
  it, castles and guns in its dark shade, rubble grey — kept in the `MatchLog`, turned
  into an image once, and shown under the chart, numbered by round, scaled by whole
  pixels.
- Seen: the opening close with the marker, mid-pull under the banner, and the castle
  choice with the marker still up; the stamp over a final round's combat; the push at
  game over clear of the summary; a five-round watched match's strip of five, the fourth
  showing an island wiped by a lost life. The pull and the push themselves need a person.

## 11s. The second visual pass, W7: the UI in each look

PLAN 11.11 W7. Display only; tunables in `art.menu`.

- **The HUD in each look** (`HUD_SKIN` in `hud.ts`, a record over every style, as
  `BANNER_CLASS` is): the bar, clock, round label, time bar, piece box, cannon count and
  hints read CSS variables on `#hud`, and each skin sets them — Minimal flat under a hard
  gold rule, Cyberpunk near black under a glowing cyan rule with its phase in magenta
  neon, Blueprint a gridded title block ruled double, Parchment a strip of paper lettered
  in ink, where the dark monospace bar had sat worst; Pixel art and Night keep the dark
  bar with gold. The HUD takes the arriving look's skin as a banner starts, since the bar
  is at the top of the screen and above the line is always the new look.
- **The bar had overhung the board by a fifth**: grown to its content it was about 85
  pixels where the board leaves it 64, which the old see-through gradient hid and the
  first solid skin showed at once, its rule twenty pixels below the time bar. It is now
  exactly 64, its rule inside.
- Team letters and the dividers between teams take the skin's accent: the shared gold was
  faint on Parchment's paper. Parchment's hint, which sits on the board, gets a pale
  ground under its ink.
- **The lobby's map breathes**: surf along every coast rises and falls a little out of
  step tile to tile, and the castles brighten together and back (`surfAt`,
  `castleBreath`, tested). Redrawn each frame while the lobby is open — the canvas is
  resized only when its size changes — and still under reduced motion.
- Seen in every style at three players, at eight and in teams of four in Parchment, and
  the lobby's map in two frames a second apart. The eight-player roster's last entry runs
  past the right edge at 1280 pixels, as it did before this; noted in PLAN 11.5.

## 11t. The eight-player roster, made to fit

Seen in the W7 screenshots and older than them: at eight players in free-for-all the
roster's last entry ran past the right edge — measured, 44 pixels at 1280 wide and 86
with sixteen-character names and four-digit scores; 300 and 342 at 1024, a player or two
wholly off the screen. Tightening the gaps would have fixed only the screenshot. Of three
options offered — a compact entry that fits by construction, two rows of four, a side
panel past four players — the user chose the first.

- The compact entry (past four players, free-for-all only) carries what changes: score,
  castles, guns firing (the total on hover) and lives as one pip and a count, red on the
  last, where a pip a life cost the most. Names past nine characters are cut short; the
  whole name and everything in words are on hover.
- The roster may shrink, its gaps and text scale down on narrow windows, and it clips
  rather than ever drawing past the edge.
- Measured the way the fault was, the worst case written into the roster and read in the
  same instant: nothing clipped at 1024, 1280 or 1920. Names at eight characters instead
  of nine changed nothing — the status line is the widest — and trimming the icons'
  margins and the gaps' scaling closed the last seven pixels at 1024.

## 11u. The second visual pass, W8: Toy bricks

PLAN 11.11 W8, the last package, which completes M12. A seventh style for either look,
built from shapes like Cyberpunk, Blueprint and Parchment on the shared wall geometry, so
its walls stand to the pixel style's height and a wipe lines up. Agreed with the user:
shapes rather than sprites, a faint stud on the sea so it stays calm, bright studs on
the land, a light plastic sheen and no weather, and "Toy bricks", never a trademark. The
pixel style's shown name became Medieval in the same stretch, its id unchanged.

- **Everything a style brings**, which the types list the moment the name is added: the
  theme (`bricks.ts`), a palette of its own (green and blue baseplates, grey stone; the
  shared player colours are bright and clean already, so no ramps), a title (the word in
  studded bricks, a letter a player's colour), a banner (a long yellow brick with a row of
  studs), a HUD skin (a blue baseplate under a yellow rule, the piece box with rounded
  plastic corners) and a menu name.
- **Readability, from the first screenshots**: the studs on walls were in the bricks' own
  colour and barely showed, and are in the lighter shade; sealed ground, smooth tiles over
  the studs at 0.55, came out brownish and faint over the green, and is at 0.8.
- The invalid piece is hollow, a red outline with a cross in each cell, and an invalid
  gun struck through — the lesson of Cyberpunk: a red brick would be the crimson player's.
- Seen: building and combat at two and three players, the player's shots in the air, a
  close look at walls, guns, a castle and sealed tiles, a wipe from Medieval, and the menu
  title split with Minimal. Scenes in `screenshots.sh`. The click, the tumbling bricks and
  the bounce need a person.

## 11v. The reload at the cursor

From the test sessions, after 11n had made the rings round each gun visible: they were
still little use, since nobody aiming has time to look at their own island. What a
player wants is to know, while aiming with every gun in the air, when a click will fire
again. So:

- **With no gun ready, a ring round the cursor fills** as the next gun reloads — the one
  whose shot lands first (`nextReload` in `controls.ts`, tested: the soonest landing as
  a share of its flight, nothing while a gun is ready or none could fire, only the
  player's own active guns) — in the player's colour over a dark halo, from the top. It
  sits at the ready crosshair's radius, so as it closes it becomes that ring; the small
  struck-through ring inside it still says "not now". The ghost carries it, computed
  with the frame's tick fraction so it fills smoothly rather than a tick at a time.
- **The rings round each gun are gone**, with their flash, from all seven styles and the
  config (`readyFlashMs`).
- Seen in a browser: with all seven guns in the air, the cursor at "0" and its ring four
  fifths round. Getting there took some care: shots aimed near the channel land within a
  second, so the window with nothing ready is short — which is exactly when the ring is
  wanted — and clicks in one tick claim one gun.

## 11w. Finished work moved out of the plan (2026-09-29)

PLAN keeps only open work, so its finished sections moved here as they stood, under their
old numbers, which commits and the entries above cite: the second visual pass (M12,
entries 11i–11m, 11r, 11s, 11u) and the first batch of test-session feedback (11n–11q,
11t, 11v).

### Formerly PLAN 11.11 Second visual pass — done

**Agreed with the user 2026-09-28**, to run while human testing goes on. Display only,
like 11.8–11.10: no sim, protocol or ruleset change, so it cannot desync a match or move a
balance measurement. The same discipline: anything timed is a pure function with tests,
every package adds scenes to `tools/screenshots.sh`, tunables go in `art.default.json`,
and anything under a second is left for a person to see. The §7 rules every style keeps
still hold — a player keeps their hue, information stays readable, land, sea, wall and
sealed ground tell apart. Considered and dropped by the user: a timelapse replay at game
over (close to the deferred "shipped replays", §12) and an attract mode behind the menu —
too much work for too little in play. Of the new styles offered (an Arcade 1990 tribute
with a CRT filter, Winter, Terminal, High contrast, Woodblock), only Toy bricks is taken.

Packages in order; W1 first and W8 last, W7 before W8, the rest independent.

**W1 — Fixes and readability — done** (ARCHIVE 11i): Blueprint's stray line, Parchment's
sea washed apart from its land, its compass rose moved off the big timer, Blueprint's
inert guns in the owner's ink.

**W2 — Medieval upgrade — done** (ARCHIVE 11j): castles with towers, a keep and lit
windows; guns on carriages in stone pits; beaches and a rounded coast; a sea without a
grid, with glints and crests; cloud shadows. Night took all of it but the clouds.

**W3 — Living land — done** (ARCHIVE 11k): scenery on open land in all six styles,
cleared by building and sealing; boats, gulls and fish on the outer ocean in Medieval
and Night. Fields were left out: flat patches of colour read as sealed ground.

**W4 — Atmosphere — done** (ARCHIVE 11l): the day by round and weather per match in
Medieval; the moon's path, lighthouses and fireflies at Night; Cyberpunk's rain and
colour split; bloom behind a new High Effects setting.

**W5 — The board, felt — done** (ARCHIVE 11m): wall chunks, Blueprint's smudges and
pencil, guns set down as pieces are, the piece's shadow and swing, knockout smoke and
half-mast flags, and the sealing preview behind a menu setting, off by default — **for
the testers to try** before it is ever on by default.

**W6 — Moments — done** (ARCHIVE 11r): the opening on your own island, marked "You are
here", pulled out to the map; the final round's banner, stamp and dusk; the push onto the
winner; the summary's filmstrip.

**W7 — The UI in each look — done** (ARCHIVE 11s): the HUD bar, clock, piece box and hints
dressed per style (`HUD_SKIN`); the lobby's map breathing.

**W8 — Toy bricks — done** (ARCHIVE 11u, §7): a seventh style, for either look.

### Formerly PLAN 11.12 Test-session feedback, first batch — done

Eight items from the user's compiled feedback. Five small ones are done (ARCHIVE 11n): the
lobby's Copy button over plain http, the lives count on the life-lost banner, reload rings
that can be seen, a button in place of the R key at the end of a match (with M's mute
removed too — no hidden keys), and the player's name remembered. Then, in order:

**F1 — Pockets count — done** (ARCHIVE 11o, §1.3): sealed ground without a castle is
territory while its player holds a sealed castle, behind `enclosure.castlelessRegionsCount`.

**F2 — Pause — done** (ARCHIVE 11p, §6): anyone may pause and anyone resume, by Esc or
the button beside the Sound switch; the server steps no ticks while paused.

**F3 — Open games browser — done** (ARCHIVE 11q, §6): the menu lists public rooms still
being set, with Join; a Public / Private switch beside Play decides as the table is made.

## 11x. Bots as a level and a personality (11.6, phase 1)

The first phase of PLAN 11.6: the split, with no change of play. Done in two steps, the
model and then everything that shows it, each checked the same way.

- **The model** (`ai.ts` in config): a level table of anchors — Levels 1, 2, 5, 8, 10 —
  interpolated between, and risk traits; `botProfile` compiles a level and a personality
  into the profile the bot already read, so its play code did not change. Gunner and
  marshal differ in judgement (0.8 against 1.0), so `riskMargin` stays with skill and
  risk scales it; balanced reproduces both, and baron is Level 8 offensive exactly.
- **Sloppiness**, new, in skill: below Level 5 a bot sometimes takes its second-best fit
  for a piece, and chooses its castle and gun spots carelessly as the recruit alone did.
  The random stream is drawn only where there is sloppiness, so careful levels are
  untouched. The recruit's other habits — one castle, a random target — were personality
  hiding in a tier, and went: Level 2 is a weaker balanced bot.
- **The surface**: the lobby offers Level 1–10 per seat, the ranks and their badges and
  blurbs gone for one line under the seats; `server.botLevel` replaces `botDifficulty`;
  the server and local matches deal each bot a personality from the seed by player
  (`dealPersonality`), a person's seat included for the bot that covers a drop; the
  recording header carries level and personality, and old recordings naming a tier still
  read (`setupOfRecorded`); the statistics' `difficulty` column became `level` and
  `personality`; `?level=` and `?personality=` for local matches, `--level` and
  `--personality` (or `dealt`) for the harness, whose soaks stay balanced unless asked.
  Protocol 12. Local bots are named "Bot N", as a room names them.
- **Checked twice**: gunner, marshal and baron tables, six seeds each, hash-identical
  before and after the model, and again through the new flags after the surface. A test
  caught a pattern mangled on its way through the shell — the personality parser split
  on the letter "s" — before anything used it.

## 11y. General tactics for every bot (11.6, phase 2)

Four tactics from the user's play, each measured at three players over seeds 1–36 at
Level 5 and Level 8 (the old gunner and marshal) before and after. One kept, one found
already there, two dropped.

- **Guns toward the enemy was already there**: gun spots compare never-pinned, then room,
  then distance to the nearest enemy castle (10p). Nothing added.
- **Close gaps from the outside — kept, while repairing.** Fitting a piece penalised
  spill onto sealed ground, but inside a broken ring nothing is sealed, so the case the
  user named went unpenalised. First applied to every plan, with the ground the plan
  would seal standing in for territory: room for guns rose 24% at Level 5, but walls came
  out 14% thinner and forfeits rose 10.4% -> 12.7%. An expansion's whole interior had
  counted as inside, including the band outside the current wall where thickening goes.
  Applied only while the bot holds no sealed castle: Level 5 forfeits 10.4% -> 10.4%,
  room 2.48 -> 2.90, active guns 5.12 -> 5.24; Level 8 forfeits 13.4% -> 14.3% (within
  noise at this size), room 4.15 -> 4.38, active guns 5.10 -> 5.49, territory points
  97 -> 91, knockouts 1 -> 7 in 36 matches. Walls have fewer tiles (84.6 -> 80.0,
  82.5 -> 73.6), partly by design: blocks that used to spill inside counted as wall and
  stood where guns belong.
- **No unfillable holes — dropped.** Penalising a fit that leaves a wanted tile with no
  free neighbour, once one-cell pieces stop being dealt, changed nothing measurable: the
  holes `repairStuck` counts come from shots, not from the bots' own placements.
- **Thicken the side that takes fire — dropped.** Trying thickening and outer-layer tiles
  nearest an opponent first raised Level 5 forfeits (10.4% -> 11.8% beside the kept
  rule) with nothing gained. Thickening already targets the weakest wall as seen from
  outside, which is where a breach comes through whichever way the shots fly.
- Attributed with a temporary switch per change, not committed, and the final code
  checked hash-identical to the variant measured.

## 11z. Risk and targeting traits (11.6, phase 3)

Decided with the user before coding: targeting rules as proposed, but half the aimed
shots rather than 70%, to feel out first; defensive judged safe as the phase goes rather
than at its start, which follows a barrage; offensive allowed to widen its wall while
repairing, not only to reach for a new castle; castle choice as proposed; every value
dealt evenly. Cannon space stays balanced until phase 4.

- **Targeting** (`traitTarget`, tested in `targeting.test.ts`): point-maximizing takes
  the nearest opponent's wall closest to one of its own guns — shortest flights, most
  shots — and leaves breaching to its neutral share; strategic breaches whoever earns
  most a round (territory times castles), banked score breaking a tie; finisher the
  weakest — fewest lives in the pool, then fewest castles, then the thinnest wall;
  grudge whoever aimed most at its walls last round, from the shots in the air, and the
  neutral rule when nobody did. Each decides half the aimed shots. The weakest-wall
  search is now kept per opponent, since one bot shoots at several.
- **Defensive**: once sealed, thickens until no way in takes fewer than two shots — the
  user's "each enemy-facing wall", read as every wall, since shots have unlimited range
  — or until no piece can, then reaches for the next castle whether or not the phase
  can close it.
- **Offensive**: with a breach its tightest repair closes in 4 blocks or fewer, it
  repairs with the widest roomy wall that fits the pieces left this phase, widening its
  ground in the same repair; otherwise tight first, as the 10s rule says. Then reaches
  for up to four castles, as baron did.
- **Castle choice**: among castles whose roomy wall costs within 20% of the cheapest,
  offensive opens from the one nearest the other castles, defensive from the one
  farthest from any opponent, balanced from the cheapest.
- **Sanity soak**, Level 5, three players, twelve seeds, every seat one trait: no action
  refused, nothing unfinished. Forfeits — balanced 9.4%, defensive 6.1% (walls 114 tiles
  against 80, but 3.8 active guns against 5.9), offensive 17.5% (eight knockouts, four
  matches ended by elimination), point-maximizing 9.4%, finisher 13.5% (three
  knockouts), grudge 11.9%, a dealt mix 11.8%. Balance is phase 5.
- Strategic targeting changed from the old formula, so default bots are no longer
  hash-identical to phase 1's; that check did its work there.

## 11za. Cannon space: pockets for guns (11.6, phase 4)

Agreed with the user before coding: max cannons walls pockets when short of room,
instead of widening its loop, and as spare work before thickening, only once its castle
is sealed; pockets for one gun (2x2 inside) or two (2x4 either way), the cheapest per gun;
at most two; cheapest first rather than facing opponents; secondary asks less room and
thickens first. And, the user's note: a pocket is far easier against a wall already
standing than on its own.

- **`pocketPlan`** (tested): a small interior of free land outside the territory, ringed
  — corners included, since the sea slips through a diagonal join — by the bot's own
  wall where it stands and new blocks where it does not. Reused wall costs nothing, so
  pockets against the standing wall win by construction, and at least two tiles of it
  are required, so none ever stands alone. Beside a ring, a two-gun pocket down its side
  costs ten blocks, five a gun, where one for a single gun costs eight.
- **`pocketCount`**: sealed regions of a player's territory holding no castle — a new
  `pockets` column in the statistics, so the trait is seen working, not inferred.
- **Cannon-space traits** in config: room band, room margin, thicken-first and pocket
  cap. The room band was the constant `ROOM_RADIUS`; its history now sits with the
  setting. Balanced keeps 3 and a margin of two guns; secondary 2, no margin,
  thickening first; max cannons as balanced with two pockets.
- **Sanity soak**, Level 5, three players, twelve seeds, every seat one value: nothing
  refused or unfinished. Balanced forfeits 9.4%, room 2.75, 0.84 pockets — leftover and
  inner walls enclose small castle-less ground already. Max cannons 13.6%, room 3.71,
  1.74 pockets, but active guns 5.71 against 5.86: the gun reward per castle is fixed, so
  the room goes unused while the pockets' walls add to every repair. Secondary 12.5%,
  room 2.90 — worse than balanced where it should be safer; at twelve seeds about two
  standard errors. Both are phase 5's, starting with pockets only when room is short.

## 11zb. Tuning the levels and personalities, and the reveal (11.6, phase 5)

The last phase of 11.6. Three players throughout; a fair share of wins is a third.

- **The guardrail holds for every trait**: Level 5 against two Level 2 bots with the
  same trait won 10 to 12 of 12 for each of the ten values.
- **The ladder climbs**: one seat at a level against two at Level 5, wins of 12 — Level
  1 and 2 none, 3 one, 4 two, 6 five, 7 five, 8 nine, 9 ten, 10 all twelve. Levels 6 and
  7 play alike; 1 and 2 are not told apart by Level 5, which beats both every time.
- **Traits against balanced**, one seat with the trait against two balanced bots, all
  Level 5, wins of 24 (fair 8, a standard error about 2.3): max cannons 10, finisher 7,
  point-maximizing 6, offensive, grudge and secondary 5 each, defensive 2. Only
  defensive was clearly out of line.
- **Defensive, found**: its own rows showed half the active guns of the balanced seats
  beside it (2.7 against 5.9) and less than half their territory points. Its risk scale
  was not it — 1.0 instead of 0.7 changed nothing. Its castle was: "farthest from any
  opponent" means an outer castle hemmed in by sea, with no room for guns. Opening from
  the cheapest castle instead: 6 wins of 24, active guns 5.3, territory points 53. The
  sheltered choice stays in the schema, unused. Offensive's central choice made no
  difference (5 wins against 6 from the cheapest) and stays, as flavour.
- **Offensive widening while repairing does fire**: counted with a temporary counter over
  eight matches, of 2198 breached plans 1170 were small repairs and 1134 of those widened.
- **Max cannons** forfeits more (13.6% in phase 4) for room its fixed gun reward cannot
  fill, but wins a fair share and a little more; left as it is, its swinginess accepted.
- **The reveal** (`revealLines`, `botSetupsFromSeats`, tested): one line per bot under the
  summary — its colour, name, level and personality in plain words. No protocol change:
  the client deals personalities from the seed and player as the server does, and takes
  levels from the table as the host set it, kept from before the start since the room
  renumbers its people once the shuffle has dealt them. A test checks the client's
  setups equal what a local match dealt. Seen at the end of a watched five-round match.

## 11zc. Small things: a sound dropped, grids at 5 and 7, rounder islands

PLAN 11.5, decided with the user on 2026-09-30.

- **`wall_destroyed` dropped**: the impact already has an explosion, and a second cue for
  a wall was not wanted. Gone from the cue list, the manifest and its one trigger; the
  audio test that keeps folder and manifest in step now sees every cue supplied.
- **Bots helping a teammate build**: not to be done — too complicated for too little.
- **Grids at 5 and 7 players**, rings until now: a grid lays islands row by row, so a
  short last row now sits centred under the one above rather than leaving an empty
  corner of ocean; whole tiles, so every island stays congruent. Five players share six's
  footprint (77x48 at seed 1, rounder islands aside) and seven eight's.
- **Islands less boxy**: the field an island is cut from was the distance to its box's
  edge, square corners and all, roughened by noise of about a tile and a half — a
  rectangle with a ragged edge. It is now the distance inside a rounded rectangle
  (`cornerRadiusTiles`), and the noise may move the coast further (`coastlineRoughness`
  up to 2). The roundest shapes tried read as islands, but **the terrain tests caught
  the cost**: rounded islands meet their neighbours at points, with open sea between, and
  at three players the water shared by two islands within three tiles fell from over 80
  to 9 — the ocean between players §1.2 forbids, since flight time is the reload.
  Measured over five seeds per setting, water within three tiles of two islands:
  today's square boxes 216–256 at four players and 94–147 at three; corner radius 6,
  roughness 1.0, noise 0.1 kept 172–256 and 90–123 on a map two tiles larger each way;
  radius 8 dropped three players to 28 on one seed, radius 12 to 8. Radius 6 it is:
  rounded corners and a wandering coast that still faces its neighbours.
- The terrain settings travel in a match's snapshot, so protocol 13; the new field
  defaults to 0 — the old shape exactly — so recordings made before still replay.

## 11zd. Finished work moved out of the plan (2026-09-30)

As 11h and 11w: PLAN keeps only open work, so its finished sections moved here as they
stood, under their old numbers — the small items (11zc) and the bots as skill and
personality (11x–11zb). What the bots left open is PLAN 11.13.

### Formerly PLAN 11.5 Smaller — done

- Nothing open. Done or decided 2026-09-30 (ARCHIVE 11zc): the `wall_destroyed` cue
  dropped, grids at 5 and 7, rounder islands; bots helping a teammate build will not be
  done — too complicated for too little.

### Formerly PLAN 11.6 Bots as skill and personality — done (2026-09-30)

**The next milestone (M13)**, ahead of 11.2's baseline, which is then measured over the
personality mix real matches will contain. Today a tier bundles two things: **skill** —
pace and aim (`placement*Ms`, `fireIntervalMs`, `aimJitter`, `replanTicks`) — and
**personality** — how it plays (`maxCastles`, `riskMargin`, `picksTarget`, `thickens`,
`expandsWhenSealed`). They become two separate things: a skill level the host chooses, and
a personality the bot is dealt.

#### Decided with the user

**Skill: Level 1 to Level 10**, chosen per seat in the lobby, replacing the ranks —
testers found the military ranks hard to read, and levels are the arcade way. Skill is
pure performance: placement speed, fire interval, aim, replanning, and, new, **sloppy
building**: low levels sometimes take a worse fit for a piece, as a hurried person does —
players like to see bots make mistakes. The config holds anchor levels and interpolates
between them, so the table is tuned by editing numbers. **Level 5 is today's gunner and
Level 8 today's marshal** (recruit falls about Level 2), so earlier measurements still map;
Level 10 has headroom beyond marshal. The default seat is Level 5. Recruit, gunner,
marshal and baron retire as names; baron's play survives as a personality.

**Personality: four traits, dealt at random and hidden until the end.** Three values each,
four for targeting — 108 combinations. Drawn per bot from the match seed
(`streamFor(seed, …)`), so local matches and recordings reproduce them, and written into
the recording header with the level. **Revealed at game over** in the summary, one plain
line per bot — "Bot 3 · Level 6 · offensive · finisher · max cannons" — as a surprise.
**Nicknames** for combinations ("the Turtle", "the Raider") are wanted as an option but
not designed yet: plain trait names first.

- **Risk.** **Defensive** secures its main castle first — sealed, thickened, room for its
  guns — and expands to more castles only once everything else is safe and with a wide
  margin of time: it does expand, since castles are a main way to win, just late and
  safely. **Balanced** is today's. **Offensive** repairs just enough, then reaches for the
  next castle at once, up to three or four, accepting tight margins — baron's play.
- **Targeting.** **Point-maximizing** fires at the nearest opponent's walls: flight time is
  the reload, so near targets mean more shots and more points, and any wall tile scores.
  **Strategic** fires at the points leader's enclosures, so nobody runs away with it.
  **Finisher** fires at the weakest player (fewest lives, weakest wall), to knock them
  out. **Grudge** fires at whoever destroyed most of its wall last round, which makes
  rivalries show in the summary; damage per shooter is tracked already.
- **Cannon space.** **Max cannons** walls pockets for guns (§1.3), new: a planner for a small
  region beside its own wall, the fewest blocks that seal it, and guns placed there.
  **Balanced** is today's. **Secondary** puts castles and safety first, a tighter wall.
- **Castle choice**, as flavour following risk rather than a trait of its own: an
  offensive bot opens from a central castle with neighbours to reach for, the others from
  the cheapest. A defensive bot opening from the sheltered corner was tried and dropped in
  phase 5: it had half the guns and won 2 matches of 24.

**Targeting is a share, not absolute.** Each targeting trait sends a configurable
share of shots to its own choice — 50% to start, the user's call — and the rest by the
neutral rule, breach whoever threatens most, so no bot fires everything one way.

**The guardrail.** Personalities may be swingier, or somewhat weaker or stronger than
others; that is flavour. They must not be decisive: **for every trait, a bot three levels
higher wins most matches against one three levels lower** — no trait lets Level 2
reliably beat Level 5. Measured at three players, both seats.

**General tactics for every bot**, whatever its level and traits, from the user's play:

- **Guns not against a wall with sea or wall beyond** — a shot there leaves a one-tile gap
  that is hard to fix. Done (10p, 10s): pinned spots are the last resort.
- **Close gaps from the outside.** Done (ARCHIVE 11y): while a bot holds no sealed castle,
  spill inside the ring its plan would seal counts against a fit.
- **One shot per wall tile** — a second hit on a tile is wasted. Done (10m), counting every
  player's shots in the air.
- **No unfillable holes** — tried and dropped (ARCHIVE 11y): no measurable effect, since
  the holes `repairStuck` counts come from shots, not from the bots' own pieces.
- **Thicken the side that takes fire** — tried and dropped (ARCHIVE 11y): trying nearest-
  opponent tiles first raised Level 5 forfeits. Thickening already targets the weakest
  wall as seen from outside.
- **Guns toward the enemy** — already done: gun spots compare never-pinned, then room,
  then distance to the nearest enemy castle (10p).

#### Phases

1. **The split, no behaviour change — done** (ARCHIVE 11x). Skill levels and personalities in
   `ai.default.json` behind a strict schema; `Bot` built from a level and a personality.
   Personality "balanced · strategic · balanced", with the targeting share at 100% and
   today's formula, must reproduce today's gunner and marshal **hash for hash** in the
   soak — the check team mode used (ARCHIVE 10u). Lobby: a Level 1–10 choice per seat
   replaces the ranks and their badges; `server.botDifficulty` becomes a default level;
   the server and local matches deal personalities from the seed; the recording header and
   the statistics carry level and personality. `?personality=` and a headless flag fix
   them, so soaks and screenshots are not random. Protocol bump.
2. **General tactics — done** (ARCHIVE 11y): closing gaps from the outside, while repairing
   only; guns toward the enemy was already there; the other two were measured and dropped.
3. **Risk and targeting traits — done** (ARCHIVE 11z): all four targeting rules at a 50%
   share, defensive thickening then expanding, offensive widening while repairing, and
   castle choice by risk.
4. **Cannon space — done** (ARCHIVE 11za): the pocket planner, max cannons walling up to
   two pockets against its own wall, secondary asking less room and thickening first.
   **For phase 5**: max cannons forfeited 13.6% against balanced 9.4% with its extra room
   unused — pockets only when room is short is the first thing to try — and secondary
   forfeited 12.5%, to be re-measured at size.
5. **Tuning and the reveal — done** (ARCHIVE 11zb): the guardrail holds for every trait,
   the ladder climbs from Level 1 to 10, no trait dominates, and defensive opens from the
   cheapest castle — the sheltered one cost it most of its guns. The reveal is in the
   summary. **Still open**: nicknames for combinations, if wanted; Levels 6 and 7 play
   alike; max cannons forfeits more for room it does not use, if that ever matters more
   than its fair share of wins; Level 8 knockouts rose with phase 2.

**Carried in from before**: the pockets note (§1.3, ARCHIVE 11o) — bots obey the rule but
never wall a pocket on purpose, which is why turning it on moved the soak not at all; max
cannons is how the soak will finally measure what it does to balance.

## 11ze. The second compiled test feedback (formerly PLAN 11.14)

Eight items from the user's compiled feedback, triaged with them on 2026-09-30 and built
the same day in three groups: bugs, display, then two rule changes, which land ahead of
11.2's baseline.

- **The banner wipe missed the screen's edges** on a high-density display. The masks were
  sized as `renderer.width / renderer.resolution`, but Pixi v8's `renderer.width` is
  already in CSS pixels, so at a device pixel ratio of 2 they covered half the window each
  way and 2/3 at 1.5 — neither look was drawn beyond them until the wipe ended and the
  masks came off. The camera, first suspect, was innocent. `tools/screenshots.sh` runs at
  a ratio of 1, where the two agree, which is why no screenshot caught it: reproduced by
  capturing a wipe at a ratio of 2 with the fix taken out, where both looks stop short of
  the middle, and seen whole with it.
- **"Lives lost 2" for a player who was out.** The summary counted `player_continued`,
  and the failure that puts a player out spends no continue. The column is **lives left**,
  read from the state — the pool plus the life being played, none once out — so it no
  longer depends on the log having seen every event; `MatchLog.livesSpent` went.
- **No clock in overtime** (`showsClock` in `clock.ts`): the HUD's figures and bar and the
  big timer stop at 0 and go, and no tick sounds; a second countdown from 3 had read as
  the build phase starting over.
- **The countdown ticks over five seconds, louder each tick** (`countdownGain`, 35% of the
  cue's volume up to full), while the big timer's beat and red stay at three: heard
  before it is seen, as the user asked. `play` takes a gain for it.
- **The filmstrip is gone** from the summary, with its config (`filmstripTilePx`); the
  user found it did not look good and added nothing.
- **The fireworks show**: the summary is held back for `summary.delayMs` (4 s) and fades
  in, narrower and see-through. Timed in the HUD, not by a CSS delay, which would restart
  whenever the markup is rewritten; traced in a browser, released about 4 s after game
  over.
- **Only your own shots are marked**, in all seven styles through the shared
  `drawShotTarget` — no opponents', no teammates', and no red warning over your own wall
  (the user's call, on both questions); the balls in flight still show, and a spectator
  sees no marks. Bots, to match, skip only tiles their own shots are headed for: two
  players' shots at one tile race, and the second hits nothing. Grudge targeting still
  counts shots arriving at the bot's own walls, which a person sees come in too.
- **The main castle**, as in the original: `cannons.firstRewardForMainCastle` gives the
  first castle's reward only to the castle the player chose, while it is sealed — afresh
  after a continue, which resets every castle — and every other sealed castle earns
  `perAdditionalCastleReward`. The rule is one pure function, `cannonReward`, used by the
  resolution and the bots' estimate alike. Defaults off in the schema so recordings from
  before replay as played; on in the config. Protocol 14. Bots resealing weigh a plan
  that takes the main castle back as one more gun kept; the tight repair still comes
  first. Tested both ways: main breached and another sealed earns one cannon, two with
  the rule off.
- **The crown** (`drawMainCastles`): the user chose a crown badge over a second flag or a
  ring, shown always, sealed or not, since which castle counts double matters most once
  it is breached. One shared helper in the owner's colour with a dark rim, drawn by every
  theme before its shots in flight; 1.1 tiles wide was a little small at three players,
  1.35 reads. Seen in Medieval, Minimal, Cyberpunk and Parchment.
- **Measured**, both rule changes together, three players, Level 5, dealt personalities,
  sixteen matches before and after: forfeits 11.8% -> 9.2%, knockouts 2 -> 0, cannons
  awarded per player-round 2.36 -> 2.22, active guns 5.53 -> 5.69, damage points 39.5 ->
  39.4, territory points 56 -> 63, every match to the cap either way. Nothing beyond noise
  at this size but the expected fall in cannons awarded: bots racing each other's shots
  did not cost them damage.

### Formerly PLAN 11.14 Test-session feedback, second batch — done

Triaged with the user 2026-09-30. In this order; groups 1 and 2 are display only, group 3
changes rules and bots and lands **before 11.2's baseline**, which it would otherwise
invalidate.

**Group 1, bugs.**

- **The banner wipe misses the screen's edges**: during a transition neither look covers
  the whole visible window, and the new one snaps in whole once the banner has gone. The
  masks are meant to span the canvas, margins included; first suspect is the camera (ARCHIVE
  11r), which the masks sit outside. Reproduce in a mid-wipe screenshot before fixing.
- **"Lives lost 2" for a player who is out** in the summary: it counts `player_continued`,
  and the last failure is an elimination, not a continue. The column becomes **lives
  left** — 0 for a player who is out, the pool for a team.

**Group 2, display.**

- **Overtime shows no clock**: the countdown stops at 0 and disappears; overtime is
  carried by the red border and the HUD's wording, with no ticks.
- **The countdown ticks over the last five seconds, louder each tick.** The big timer's
  beat and red stay at three, so it escalates in two steps: heard first, then seen.
- **The summary's filmstrip is removed** (`filmstrip.ts`, ARCHIVE 11r): it did not look
  good and added nothing.
- **The fireworks show**: the summary appears only after a few seconds of fireworks and
  the camera's push, and is narrower and translucent.

**Group 3, rules and bots.**

- **Only your own shots are marked** where they will land — not opponents', not
  teammates', and not the red warning over your own wall; cannonballs in flight stay
  visible. Bots, to match, skip only tiles their own shots are headed for: of two shots
  at one tile the first to land takes it and the points, the second hits nothing. (10m's
  fix, a bot putting its whole salvo into one tile, stands.)
- **The main castle**, as in the original: the castle a player chose is worth two cannons
  sealed, every other sealed castle one. Today the first sealed castle is worth two,
  whichever it is, so this matters only when the main castle falls while another holds.
  After a continue every castle is reset and the newly chosen one becomes the main
  castle. `startingCastleId` already records it. A ruleset switch, so a protocol bump;
  the bots' reward estimate follows, and likely a preference for resealing the main
  castle first. **Its look, simply for a first version**: a marker drawn by a shared
  helper rather than new art in all seven styles (the original gave it two towers
  instead of one).

## 11zf. The third visual pass, X1–X5 (PLAN 11.15)

Agreed with the user on 2026-09-30 from a list of suggestions, after the second test
feedback, and built the same day; X6, a shape per player, is left for the next session,
off the board only. Display only throughout, like 11.8–11.11: no sim behaviour, protocol
or ruleset change. Each package was committed on its own.

- **X1, mouse only and a roster of points and lives** (`b608c63`). R and E no longer turn
  the piece; the right button and the wheel do, and Esc for pause is the one key left. The
  roster lost castles and guns — the board shows both — and each player became a card:
  their colour down its edge, the name small over a large score and large pips, the last
  life red and glowing. One layout at every count: eight cards fit at 1024 pixels wide with
  room to spare, where a compact form had been needed. Roster entries now keep their inline
  style when rewritten, which the colour rides on. In Toy bricks the blue player's bar
  vanished into the blue plate; there the bar is drawn inside the card with a light rim,
  since a rim drawn outside was clipped for the first card.
- **X2, information on the board** (`59122ab`). The crown is the owner's colour while the
  main castle is sealed and stone grey with a crack once breached — the owner's dark shade
  vanished into a castle of the same colour — by each look's own sealed castles, so the
  combat look holds it through the barrage. Hovering a castle while choosing shows its ring,
  from `startingRingTiles`, which the sim now exports and builds the ring with; a test
  checks them tile for tile. Over the countdown's last five seconds an unsealed player's
  castles flash red on every tick (`countdownBeat`). The points banner says the guns earned.
- **X3, ground lost drained** (`1923df0`). The seal's flood in reverse: as the "Rebuild"
  banner reveals the board, ground held at the start of combat and lost since is washed
  dark red and runs out through the breach (`drainsFrom`). Started together as the banner
  appeared, the upper islands drained before the lower were revealed, so each island's
  waits until the banner's line reaches it (`releaseDrains`). Seen slowed to a tile a
  second; 6 a second in play.
- **X4, moments and atmosphere** (`203babd`). Winners' banners hoisted over their castles
  with the fireworks (`WinnerBanners`); distant thunder in Medieval's rain, a faint double
  flash over the whole board (checked firing at 0.8; 0.13 in play, for a person to judge);
  embers up the screen's edges through the final round, in HTML beside its dusk.
- **X5, Medieval light** (`9d97a89`). Snow as a seeded weather — flakes, and white on the
  tops of walls and castles, kept under reduced motion. Adding it moved which seed gives
  which weather: 1 rain, 2 snow, 3 fog, 5 clear, 21 overcast. Shadows follow the day
  (`shadowCast`): long and leaning west in the morning, the old fixed shadow at noon,
  longest and leaning east at sunset. Walls and castles on a south coast are mirrored
  faintly in the sea below, rippling, warm with torchlight at Night.
- **Found along the way**: a white band across the board in screenshots of a banner's
  crossing, recorded once before in 11g, is headless Chrome capturing a stale strip where
  the banner had just been — the page holds nothing there. And the second test game's
  feedback before the pass: the Holding / Next piece box and the hint line removed, the
  crown centred on its castle, the summary opaque with lifted grey (`7cb909f`).

## 11zg. The online delay on every click

From the third test session: two 2v2 matches over a LAN, a Linux and a Windows machine,
the server on the Linux one, each machine hosting once. **Both times the host felt a
constant delay under a second between a click and its effect**, the whole match long; the
player who joined felt none, and played as offline.

- **The cause was the client's pacing, not the network or the server.** `NetworkMatch`
  plays confirmed ticks at the page's own clock and caught up on a backlog only past 60
  ticks. A backlog under that never shrank, and a click lands on the server's tick but
  shows only once the page has played its way to it. The backlog came from the opening:
  between the snapshot and the first frame the page builds the board and both looks'
  sprites, about a second during which commits arrive and are never made up. A frame over
  250 ms, whose time is capped, adds to it in the same way.
- **Reproduced** with a real server and two headless pages, host and guest in a 2v2 room:
  20–28 ticks behind on both, steady for the whole run, the first game frame about a
  second after the snapshot. The status line beside the ping said so all along, in 11 px
  grey at the HUD's bottom right, where nobody looked.
- **The fix**: anything beyond `CATCH_UP_MARGIN_TICKS` (2) is played in the frame it is
  found, as anything past 60 was. Two ticks so that commits arriving in pairs still play
  at the page's own pace. Tested by feeding a match commits faster than it plays them —
  the old code fails both catch-up cases — and by the same two pages: no longer behind.
- **Why only the hosts is not explained.** Nothing in the room or the client treats the
  host differently once the match starts, and in the reproduction both pages lagged
  alike. A backlog that once passed 60 ticks was cleared outright, so whatever spared the
  guests, the fix removes the delay either way. To be confirmed at the next test session.

## 11zh. A shape per player (X6, PLAN 11.15)

The last package of the third visual pass. Display only: no sim, protocol or ruleset
change. Decided with the user before building: plain geometric shapes; **one per team in
a team match**, so a colour-blind player can tell the teams apart, teammates still told
apart by shade; beside the seat's number in the lobby, not around it; and, beyond the
roster, island banners, lobby and summary already planned, on the "You are here" marker
and at the ends of the summary chart's lines. The bots' reveal and the team tags over the
islands were offered and left out.

- **The shapes are config** (`art.playerShapes`, by player): circle, square, triangle,
  diamond, star, plus, hexagon, inverted triangle, from an enum the schema checks, none
  twice, and at least one per allowed player — the check the palettes have.
- **Dealt as the colours are** (`matchShapes` beside `matchPalette`, sharing its test of
  what makes a team match): by player id in free-for-all, by team id in a team match, so
  Team A, the lobby's first column, has the circle. The lobby's preview deals them by the
  same rule, and a test checks every seat's shape against the local match's.
- **Drawn from paths, not a font** (`SHAPE_PATHS`, a 24-unit box): inline SVG in the HUD,
  `Path2D` on the lobby's canvas. The test sessions run Linux and Windows, whose fonts draw
  ▲ and ★ differently. Each carries a light rim, so a dark colour's form reads on the
  dark bar.
- **In the roster** the shape leads the figures, as large as the pips, the team's in its
  head; in the summary it replaces the colour square, the team's before its name, while
  members keep their squares.
- Seen at eight players in free-for-all and in teams of two, in the lobby at eight, on the
  marker, on a life-lost and two points banners, and on the summary of a five-round match
  with its chart. Two lines ending on nearly the same score overlap their marks; left. The
  screenshot script gains `shapes-eight` and `shapes-teams`. Fixed waits drifted too far
  in headless Chrome for the banners and the chart, so those were caught by waiting for
  the elements themselves.

## 11zi. Personalities from a bag, and small items (2026-10-01)

- **A table's personalities are mixed**, the user's suggestion: each trait was drawn
  independently per player, so two bots at a table of three shared a risk one time in
  three. `dealPersonalities` deals the whole table from one stream of the seed, each trait
  from a bag of its values, shuffled, drawn without replacement and shuffled afresh when
  spent — so no two bots share a value until a bag is out (three risks, four targetings,
  three cannon spaces). **Bots draw first**, then the people's seats, whose personality
  is only for the bot covering a drop: drawn in turn, a person between two bots could
  empty a bag and let them repeat. The room, a local match, the client's reveal and the
  harness's `dealt` all call it, and tests pin the room's deal and the reveal's to it.
  Recordings carry their bots' personalities in the header, so old ones replay as played;
  a soak with `--personality dealt` deals differently from before.
- **The sealing preview is always on**: the test sessions found it helpful, so the menu
  switch and its saved setting went.
- **Dropped from the plan**: nicknames for personality combinations, not worth the work
  for so small a gain, and game speed as a lobby setting — the game is played at one
  speed. The milestone table's "one sound to come" was stale since `wall_destroyed` was
  dropped (11zc).

## 11zj. The connection where it is seen, and a leaking ping

- **A badge beside Pause**, online only (`NetworkBadge`, `netHealth`, tested): "Online · 45
  ms" by a green dot; amber for a round trip of `slowPingMs` or a page `slowBehindTicks`
  behind the server, red for `badPingMs`, `badBehindTicks` or a desync, each saying which
  ("Slow link · 180 ms", "Behind 0.8 s", "Out of sync"). The status line it replaces was
  11 px of grey in the HUD's far corner and said nothing until ten ticks behind; in the
  session where the hosts lagged (11zg), nobody saw it. That line now says only
  "watching" or the last move the server refused. Seen in a real host and guest match.
- **The lobby's ping never stopped**: every lobby opened set an interval that pinged on
  after its connection closed, and a closed connection queued what it could not send, so
  a page that went back to the menu again and again grew a queue forever. The interval
  stops with its connection, and a closed connection drops what it is given.

## 11zk. Ocean life in every style (O1, PLAN 11.16)

The testers praised the land's scenery, and only Medieval and Night had anything on the
sea. Each style's design was chosen by the user: Parchment an engraved ship and a sea
serpent; Blueprint a ship drawn in plan on a dashed course; Cyberpunk drones and a
hover-craft (data packets were offered and refused, too close to the trace pulses and to
tracer shots); Toy bricks a boat, a rubber duck and a shark's fin; Minimal a plain boat,
though it was offered nothing, being the look to debug against.

- **Moved by one module, drawn by each style.** `ocean.ts` now holds the outer ocean,
  moved out of `pixel/ocean.ts`, and three movers: `Crossings` (one at a time along an open
  row, off one side and out the other), `Circling` (wheeling round a spot) and
  `Surfacings` (up for a while, then gone). Medieval's boats, gulls and fish run on them,
  drawn as before; `seaLife.ts` draws the other five, in each theme's effects layer, which
  is cleared every frame and holds nothing else out there. Tested as properties: one
  crosser at a time on an open row, surfacings gone when their time is up, circlers within
  their radius.
- **From the first close-ups**: Parchment's ship sailed the top row with its masts under the
  HUD bar, so a crosser may ask for headroom and keeps to rows whose top is clear of it;
  a serpent surfaced on the compass rose, so surfacings can be kept off a spot; the toy
  boat's cabin overhung its stern when it sailed left; and the serpent was too small to
  read, so it is about 40% larger.
- **Neutral colours throughout** — paper and ink, the sheet's white, the neon of the sea and
  the embers, sand, grey and a duck's yellow — so nothing passing reads as a player's.
  Tunables in each style's block of `art.default.json`.
- Seen in every style at two players, with the rates raised for the screenshots and
  restored after. They come every quarter of a minute or so in play, so no screenshot
  scene can catch them reliably; the bobbing, the coils rising and the drones' blinking
  need a person.

## 11zl. How to play (H1, PLAN 11.16)

For new players, at the user's word: as few words as possible, nobody reads a manual. Seven
pages, approved with their captions before building, opened from a menu button only —
not on a first match — and the button marked until the pages have been opened once.

- **Each page a looping picture**, drawn on a canvas in Minimal's colours, and one caption
  of ten words or fewer: the mouse (left places and fires, right or the wheel turns, Esc
  pauses); the round as four icons lit in turn, ten times round; a block dropping into the
  last gap of a ring and the ground flooding in from the castle; a corner joined at a
  point letting the sea in beside one turned properly; a gun on sealed ground firing
  beside one outside it, silenced, and the crowned castle's "+2"; a shot arcing onto an
  opponent's wall and a block breaking out; sealed ground scoring beside an open ring
  costing the last of three lives.
- **The boards are real**: small ASCII boards through `stateFromAscii`, judged by the sim's
  own `computeEnclosure` — the flood follows its territory, the silenced gun is the one
  `cannonActive` refuses, and the leak pours in by the 8-connected escape. A test holds each
  picture to its rule: the open ring unsealed and the closed one sealed, differing by the
  one block; the diagonal join unsealed and the turned corner sealed, differing at the
  corner; one gun of two silenced; the target an opponent's wall.
- **From the first look**: the water first washed the whole island outside the leaking ring,
  which read as the land flooding, so it shows only where the sea gets in; and the round's
  icons nearly touched, their arrows hooks, so they are smaller with arrowheads.
- Seen page by page in a browser at each key moment. Opened by a click, so no screenshot
  scene reaches it; the loops themselves need a person.
- **The user's edits before committing**: page 2 reads "Choose, place cannons, fire,
  rebuild", page 4 "Walls must include all corners"; and the Effects options became
  Glowing, Standard and Reduced.

## 11zm. A picture of each look in the menu (S1, PLAN 11.16)

The two look choices were picked by name and by the title alone. Each now has a picture
beside it, drawn by the style's own theme, so it is the look itself and not a likeness.

- **One fixed island** (`PREVIEW_BOARD`): a sealed ring round the crowned main castle with a
  gun either side, a second castle outside it, sea round it all; clear weather at noon, so
  Medieval shows no rain and no long shadows. A test holds it to that: the main castle and
  both guns sealed, the other castle not.
- **Rendered once per style, one at a time**: a real `Scene` on a canvas of its own, a few
  long frames of effects so the flags are up, then `toDataURL` and the renderer destroyed —
  each takes a WebGL context, which browsers ration. Kept per style for the page's life;
  built after the title's first sweep, and a slow picture never replaces a newer choice.
- **Sixteen pixels a tile**, the pixel style's own, shown at half that: the first pictures,
  at twelve and shown smaller, were too small to read the guns and the crown.
- Seen in every style for both looks in a browser, with no errors in the console.

## 11zn. The ranking between rounds (I1, PLAN 11.16)

The standings after a resolution rode under the next banner as one line of text. They
are a ranking now, inside the same crossing, so the match's timing does not move.

- **`ranking(state, before)`** (tested): the standings as the HUD ranks them — those in
  ahead of those out, then score, then seat — with each entry's score after the round
  before (the match log's previous resolution; nought before the first) and the places it
  won or lost, the places before ranked by the same rule so a tie breaking differently is
  never a move. Teams in a team match, shown in their first member's colour and shape.
  The text line it replaced, `standingsLine`, went.
- **Drawn** as entries sliding in one after another, each score counting up after them
  (`countUp`, over `tallyMs`), the round's gain popping in beside it, and a green ▲ or red ▼.
  Still under reduced motion, counted at once.
- **From the first look**: on Minimal's gold banner the ranks and gains, in the accent,
  vanished into it; the ranking takes each banner's own ink. Seen in Minimal and
  Parchment, free-for-all and teams, in watched matches; the moves need a round past
  the first and a person to watch.

## 11zo. The elimination target, retired (2026-10-01)

The user's decision after a test game decided on points (PLAN 11.2): almost every match is
to be decided on points at the cap, with elimination a real threat that punishes rather
than the way matches end. The target it replaces — half of three- and four-player matches
ending with one player left before the cap, by one continue instead of two and a new
placement delay — is kept here as it stood, measurements and reasoning included.

### Formerly PLAN 11.2 Elimination tuning — planned, waiting on human play

**Agreed 2026-09-25, not started.** The user is playing test sessions first, so the
tuning is not fitted to the bots alone; those sessions are recorded (§9), and the user
will send compiled feedback.

**Changed since it was planned**: bots are now a skill level and a personality (§8), so
the baseline is measured over the mix they are dealt in real matches; pockets count as
territory (§1.3); islands are rounder and five and seven players sit in grids (§1.2);
only the main castle earns the first castle's reward, and bots no longer avoid tiles
other players' shots are headed for (ARCHIVE 11ze) — so every measurement from before
then is historical. Overtime shipped (§1.6), a
little more wall per round for everyone; and team matches eliminate even less than free-for-all — 5 in 180 at gunner
(ARCHIVE 10u), since a pooled life lasts a team longer. Measure 2v2 alongside three and
four players.

**Target:** at three and four players, about **half of matches end with one player left
before the cap**, under the default rules — a 10-round cap, combat and build phases as
they are. Demanding: it needs two or three players knocked out, each failing to seal
one time more than their lives allow, inside ten rounds. Today's bots manage 0 of 8.

**The weights stay.** They were taken from the original and are believed sound, and they
barely decide how often somebody is knocked out: that comes from how often walls fail
(attack against repair speed), how many lives there are, and how many rounds there are
to fail in. The weights decide who wins at the cap, and shape eliminations only through
how much risk players take. The formula already rewards size strongly — two castles in 60
tiles score 120 a round against 30 for one in 30, so the bigger wall is worth trying
unless it fails more than about 75% of the time. That the bots turtle anyway is their
risk model (affordability, never points), not the formula.

**The soak's limit.** It measures bots, and today's are careful: they forfeit about 11% of
rounds, which makes three failures in ten rounds — two continues and the last — roughly
a one-in-forty event per player. A person reaching for more ground fails more often.
Human testing is not available at scale, so the bots have to bracket human play instead.

Before this state, three gunners over eight matches, before and after bots learned to
close a breach first (10s): forfeits 22% -> 11%, territory per sealed round 80 -> 41,
castles 1.17 -> 0.92, matches won by elimination 3/8 -> 0/8. Later fixes took territory
back to 52 and castles to 1.03; eliminations stayed at zero.

**Levers agreed:** continues 2 -> 1; **a placement delay**, new; and, to be measured rather
than assumed, bot targeting. **Not levers:** the cap length, and combat and build times.

#### Steps

1. **Baseline at three and four players**, current rules, after 11.6 — Level 5 and Level 8
   tables over the personality mix, and fixed personalities to bracket it. Share ending with one player left, eliminations per match,
   lives spent, forfeit rate, and the round each elimination happens in. Measurement only.
2. **An ambitious personality**, delivered by 11.6 as offensive risk: bigger walls, more
   castles, more risk — standing in for the way people play. Every lever is then measured against
   both the careful bots and this one, and the answer should lie between them.
3. **Placement delay, `build.placementCooldownMs`**: after placing a piece, a player
   cannot place another until it has passed. Enforced by the sim for everyone, in ticks
   and per player, so it stays deterministic and is hashed and snapshotted. The client
   shows the cooldown on the piece preview. Bots wait for it, and **their budget must
   include it** — an optimistic estimate of how many pieces fit a phase is exactly what
   cost them a quarter of their rounds (10s). Per piece, a fixed time, to start with;
   scaling with piece size is the variant to try if a fixed delay is too blunt. Default 0
   until measured.
4. **A small grid**: continues 2 or 1, delay 0 and a few values up to about a second —
   measured at three and four players against both ends of the bracket, both seats.
   Choose the setting nearest half on a mixed table.
5. **Guardrails before choosing**, so the target is not bought with a worse game: hardly
   anyone out in rounds 1–2 (an early knockout feels bad, and continues exist to prevent
   it); the ladder still ordered; two players not noticeably worse (11.3).

**Targeting, a third lever to measure in step 4.** Bots that pick targets shoot the
strongest opponent, which spreads damage and keeps everyone alive — the opposite of what
this target needs. Finishing off the weakest — the finisher targeting of 11.6 — may
matter as much as either rule.

**Recording it** (ARCHIVE 11e): every test match lands in `recordings/` with its
statistics beside it once it ends — the same per-round table the bots produce — so how often a person loses a
castle, how much of the build phase they use and what repair they leave undone are
measured, not recalled. The user's impressions come separately, as compiled feedback.

**The first human game** (2026-09-28, one person against two gunners, ten rounds, in
`recordings/`): the person won on points, 1658 to 1245 and 1062, and failed to seal in
two rounds of ten — 20%, about twice the bots' 11%. One game; the number the bracket
rests on, to be firmed up by the sessions still to come.

**What to take from the user's play first:** whether building already feels tight at
default speed, whether a delay would feel like a penalty or like the original's pace,
and how often a person actually loses a castle — the number the whole bracket rests on.

## 11zp. The server as something a program starts and stops (A1, PLAN 11.17)

The first package of the desktop app. `main.ts` built and bound the whole server as it
loaded, and found `config/`, the client and the recordings folder by walking up from its
own file. All of it is now `startServer(options)` in `server.ts`, and `main.ts` a command
line over it, so `npm start` and the image run exactly as before.

- **Options** for what a packaged app keeps elsewhere: `root` (where `config/` is), the
  client's folder, the recordings folder — a folder of the user's in the app, since it
  cannot write inside itself, and still switched by `recordings.enabled` — the port and
  host, the commit stamped into recordings, and where its news goes.
- **It returns** the addresses to open and a `stop()` that closes every socket, the tick
  loop and the listening port, resolving once the port is free; or, when it could not
  bind, `port_in_use` or `no_permission` as an answer rather than a thrown error. The
  command line prints that in one line and exits, where it used to die with a stack.
- **Tested in process** (`server.test.ts`): on a free port it serves the games list and
  welcomes a client creating a room; a second server on the same port is told it is
  taken; after `stop()` the port refuses, and a server started on it again works. The
  built bundle checked by hand the same way: it serves, a second copy says the port is in
  use and exits 1, and a bad `PORT` is still refused.

## 11zq. The desktop app's window (A2, PLAN 11.17)

`packages/desktop`, Electron 44, over A1's `startServer`. Bundled by esbuild as the server's
image is — the main process with the server and the whole simulation in one file, a
CommonJS preload, the window's own script — and run from the repository with
`npm start -w @bollwerk/desktop` after `npm run build`, which it serves the client of.

- **The window**: whether the server is running, the addresses other players open, each with
  Copy; Start and Stop; Open in browser; and Play here, the game in a window of the app's
  own. It starts the server as it opens, since that is what it is opened for, and closing
  it stops the server before the app quits. One copy at a time: a second only brings the
  first forward. Mouse only.
- **A taken port** is a state, not an error: "Port 8080 is in use — another server may be
  running", and a button to try the next. The state machine (`control.ts`) is apart from
  Electron and tested: running, stopping and running again; a taken port and the next;
  starts while running and stops while stopped ignored.
- **Paths**: from the repository, its `config/` and built client; packaged (A3), the app's
  resources. Recordings go to the user's data folder (`%APPDATA%\Rampart`, `~/.config/Rampart`),
  never shown. Packaged, the commit comes from `BOLLWERK_COMMIT`, as the image's does.
- **Seen, driven by Playwright's Electron support**: opened with 8080 free, then with a server
  holding it — told so, moved to 8081, the games list answering there; Play here opening
  the menu; Stop freeing the port. From the first screenshots, a disabled quiet button
  looked enabled; it is greyed now.
- **Electron's binary** did not download in `npm install`: its install script did not run.
  `node node_modules/electron/install.js` fetches it; release builds in CI (A4) must do the
  same.

## 11zr. Packaging the desktop app (A3, PLAN 11.17)

`npm run package -w @bollwerk/desktop` bundles the app and runs electron-builder for the system
it is on: a portable `.exe` on Windows, an `.AppImage` on Linux, into
`packages/desktop/release/` (git-ignored). It wants `npm run build` first, for the client it
carries. `BOLLWERK_VERSION` sets the release's version, as a tag will in CI (A4).

- **Nothing of the workspace's `node_modules` goes in**: the bundle carries the server and
  the whole simulation, so the package's `@bollwerk/*` dependencies became development ones
  and the app holds only `dist/`, `ui/` and its `package.json`. `config/` and the built
  client, audio included, are resources beside it, where A2's packaged paths look.
- **The commit is baked in** at build time (`BOLLWERK_COMMIT` first, then git, `-dirty` with
  changes), since a packaged app has no repository to ask; recordings it makes are stamped
  with it.
- **electron-builder wants an exact Electron version** and an author; Electron is pinned at
  44.5.1. The default Electron icon is used, as no icon is set.
- **Built and checked here**: `Rampart-0.1.0-windows.exe`, 120 MB, unsigned. The unpacked app
  driven by Playwright served its own resources on 8080, the games list answering, Play
  here showing the menu with its look pictures, Stop freeing the port; its recordings
  folder is `%APPDATA%\Rampart`. The Linux AppImage can only be made on Linux: on the user's
  Mint machine, or in CI (A4).

## 11zs. Release builds on demand (A4, PLAN 11.17)

`.github/workflows/release.yml`, apart from CI's own jobs, which it does not touch. Built on
demand only: **a tag `v1.2.3`** builds the Windows portable `.exe` on Windows and the Linux
`.AppImage` on Linux, stamped with the tag's version and the commit, and publishes both as a
GitHub release of that version; **a run by hand** (`workflow_dispatch`) takes a version and
keeps the files as the run's artifacts only, to try before tagging. How to cut one is in
CLAUDE.md.

- **Found on the way**: the Dockerfile copies every workspace's `package.json` before
  `npm ci`, as its comment says it must, and `packages/desktop` was missing from the list —
  harmless so far, CI passed, but it is there now. And Electron's install script would
  fetch its 100 MB binary in every CI run and image build, neither of which runs it:
  `ELECTRON_SKIP_BINARY_DOWNLOAD` skips it in both, and in the release build, whose
  electron-builder fetches the Electron it packages itself.
- **Not yet run**: a release is outward-facing, so the first run is the user's to start (A5).
- **The first run by hand failed on Linux** (2026-10-01): electron-builder names a Linux
  executable after the npm package, `@bollwerk/desktop`, which no file may be called;
  Windows names it after the product, so only Linux broke, and the Windows job was
  cancelled with it. The Linux executable is `rampart` now, with a desktop name so the
  window is linked to its launcher. Found by running the Linux packaging on Windows, which
  goes as far as an AppImage's symlinks before Windows refuses them.

## 11zt. The desktop app checked, and finished work moved out of the plan (2026-10-02)

**A5, the desktop app checked on both systems**: the user ran the release workflow by hand
for 0.1.0 and tried both files — the portable `.exe` on Windows 11 and the `.AppImage` on
Linux Mint. Games were hosted and joined across the LAN, the next port was offered and
taken when the first was in use, and the game ran perfectly. The same session found the
hosts' delay on every click gone (11zg). With that, 11.17 is done, and the desktop app is
milestone M14. How to cut a release, and to build the file locally, is in CLAUDE.md and
the README.

As 11h, 11w and 11zd: PLAN keeps only open work, so its finished sections moved here as
they stood, under their old numbers — the third visual pass (11zf, 11zh), help for new
players, the menu and the sea (11zk–11zn), and the desktop app (11zp–11zs).

### Formerly PLAN 11.15 Third visual pass — agreed 2026-09-30

Agreed with the user from a list of suggestions; left out: points rising from each wall
block your shot breaks (too messy), "Double!" callouts for sealing several castles with
one piece, and "Just in time!" for a late seal (not needed). Display only, like 11.8–11.11:
no sim, protocol or ruleset change, so nothing can desync or move a balance measurement.
The same discipline: anything timed is a pure function with tests, scenes go into
`tools/screenshots.sh`, tunables go in `art.default.json`, anything under a second is left
for a person to see, and §7's rules hold — a player keeps their hue, information stays
readable, land, sea, wall and sealed ground tell apart.

Packages in order. X1 first, since X6's shapes need a place in the roster it redesigns;
the rest are independent.

**X1 — Mouse only, and a roster of points and lives — done** (§7): a card per player,
colour down its edge, name over a large score and large pips; in Toy bricks the bar is
rimmed, since the blue player's vanished into the blue plate.

- **The keyboard controls go**: R and E no longer turn the piece; right-click and the
  wheel do, and every action is on the two mouse buttons. Esc for pause stays, the one
  exception agreed in F2. CLAUDE.md's rule is rewritten to match.
- **The roster shows only points and lives**, per player and per team: castles and guns
  firing go, from the full entry, the compact one and the hover text. The room that frees
  is spent making the score and the lives stand out — larger figures, the pips larger and
  the last life louder — and should let eight players fit without a compact form at all.
  The layout is agreed with the user before building, with screenshots at two, four and
  eight players, free-for-all and teams.

**X2 — Information on the board — done** (§7). The breached crown was first the dark
shade of the owner's colour and vanished into a castle of that colour; it is stone grey.
The ring preview asks the sim's own `startingRingTiles`, which builds the ring.

- **The crown shows the main castle's state**: bright while it is sealed, dimmed and
  cracked once it is breached, still always shown. In the combat look it follows the
  enclosure held through combat, as every other sign of "sealed" does.
- **The ring before the choice**: hovering a castle while choosing — at the start or after
  a continue — shows faintly, in the player's colour, the ring it would get.
- **Unsealed at the end**: while nothing of the player's is sealed, their castles are
  outlined already (`hints.ts`); over the countdown's last five seconds that outline pulses
  red with each tick.
- **Guns earned** in the island's points banner at a resolution: "+3 guns" beside the
  points, since today they show only when the cannon phase opens.

**X3 — Ground lost, drained — done** (§7). Begun together as the banner appeared, the
upper islands had drained before the lower ones were revealed: each island's drain waits,
wholly washed, until the banner's line reaches it (`releaseDrains`). As the "Rebuild" banner reveals the build look, territory
lost to breaches drains away from the gaps in a dark red wash — the seal flood run in
reverse (`seal.ts`), in every style.

**X4 — Moments and small atmosphere — done** (§7).

- **The winners' banners**: large banners in the winners' colours rise over their castles
  with the fireworks, which the camera's push lands on.
- **Distant thunder** in Medieval's rain: a rare, faint flash across the sky, never
  mistakable for an impact; none under reduced motion.
- **Embers** drifting at the screen's edges through the final round, with its dusk; none
  under reduced motion.

**X5 — Medieval light — done** (§7). Adding snow to the odds moved which seed gives
which weather: 1 rain, 2 snow, 3 fog, 5 clear, 21 overcast, as the screenshot scenes now
say.

- **Reflections**: castles and walls mirrored faintly in the sea tiles beside the coast,
  rippling; Night's torches too.
- **Shadows by the time of day**: short at noon, long toward the morning and sunset
  rounds, with the daylight tint that already changes by round.
- **Snow**, as one of Medieval's seeded weathers (`weatherOdds`): falling flakes and white
  edges on walls and castles. Not a style of its own.

**X6 — A shape per player — done** (§7, ARCHIVE 11zh). Beside colour, each player carries
a shape on the roster, the island banners, the "You are here" marker, the lobby's seat
cards and map, the summary's table and the ends of its chart's lines, so eight players
and colour-blind players can tell islands apart. **Off the board only**, the user's
decision of 2026-09-30. Decided 2026-10-01: plain geometric shapes, and in a team match
one shape per team, so teams tell apart without colour.

**The third visual pass is done**: X1–X5 in ARCHIVE 11zf, X6 in 11zh.

### Formerly PLAN 11.16 New players, the menu and the sea — agreed 2026-10-01

Chosen by the user from a list of suggestions; left out for now: hovering a roster card to
light its island, a "Preparing the board" overlay, a rematch, volume sliders, first-match
hints and guns that glow while their shot still counts. Display only, with the discipline
of 11.15. In this order:

**O1 — Ocean life in every style — done** (§7, ARCHIVE 11zk). The testers praised the land's
scenery; the sea gets its own in every style, each design chosen by the user.

**H1 — How to play — done** (§7, ARCHIVE 11zl). Seven pages of pictures and a line each,
from the menu's button only — the words and pages approved by the user, whose rule was
as few words as possible.

**S1 — Style previews — done** (§7, ARCHIVE 11zm).

**I1 — A livelier scoreboard between rounds — done** (§7, ARCHIVE 11zn). To be judged in
the next test session.

**11.16 is done**: O1, H1, S1 and I1 in ARCHIVE 11zk–11zn.

### Formerly PLAN 11.17 A desktop app for releases — agreed 2026-10-01

**The goal**: the game as one portable file for Linux Mint and Windows 11, which starts and
stops the server as `npm start` does, behind a minimal window — so a host needs no Node, no
repository and no terminal. Decided with the user: **Electron**, accepting a file of about
100–150 MB; **portable** files only, a single `.exe` for Windows and an `.AppImage` for
Linux, no installers; no recordings button, since recordings are for internal analysis
and tuning only. **Built on demand for major versions, never for every change**: `npm start`
and the Docker image stay the way the game is run day to day.

No rule, protocol or sim change: a packaged server is the same server, and a page it serves
plays exactly as one `npm start` serves. Packages in order:

**A1 — The server as something a program can start and stop — done** (ARCHIVE 11zp).
As planned: `main.ts` bound the
moment it loads. It becomes a thin command line over `startServer(options)`, returning the
addresses it serves on and a `stop()` that closes every socket and room, so `npm start`
behaves as before. The options carry what is found today by walking up from the server's
own file (`paths.ts`): where `config/` and the built client are, which a packaged app keeps
in its resources; where recordings go, which must be a writable folder of the user's
(`%APPDATA%` on Windows, `~/.config` on Linux), since an installed app — an AppImage above
all — cannot write inside itself; and the port. A port already taken is reported as such
rather than thrown. Tested in process: start, a client joins, stop, start again on the same
port.

**A2 — The window — done** (ARCHIVE 11zq). As planned (`packages/desktop`, Electron): Start and Stop; whether it is running;
the addresses other players open, as `npm start` prints them (`openableUrls`), each with a
copy button; **Open in browser**; and **Play here**, the game in the app's own window for
the host. Closing the window stops the server. A taken port says so and offers another.
Mouse only, as everywhere (CLAUDE.md). The commit is stamped as the image stamps it
(`BOLLWERK_COMMIT`), so recordings made through the app replay against the right code.

**A3 — Packaging — done** (ARCHIVE 11zr). electron-builder, from `npm run build`'s output: the bundled server, the
built client, `config/` and the audio as resources; a Windows portable `.exe` and a Linux
`.AppImage`. One script, `npm run package`, builds the file for the machine it runs on, so a
Windows build can be made here; the version is the release's.

**A4 — Release builds on demand — written** (ARCHIVE 11zs; its first run is A5's). A GitHub Actions workflow run by hand (`workflow_dispatch`)
or by pushing a version tag, building both files on their own systems and attaching them to
a GitHub release. Never on an ordinary push: CI's existing jobs are untouched.

**A5 — Checked on both systems — done** (2026-10-02, ARCHIVE 11zt). The user on Linux Mint, this machine on Windows: start,
another machine on the LAN joins and plays, stop, start again, a second copy finding the
port taken. Known and accepted: Windows SmartScreen warns of an unknown publisher until the
file is signed, which needs a paid certificate and is not planned; Windows Firewall asks
once whether to allow the network, which LAN play needs; an AppImage must be marked
executable. How to cut a release goes into CLAUDE.md.

## 11zu. The fourth visual pass (PLAN 11.18)

- **Y1, preparing the board**: as a match opens, "Preparing the board" stands over the
  screen, three wall blocks lit in turn beneath it, until the board's first frame takes it
  down. The work it covers — building both looks' sprites, about a second today — holds
  the page without yielding, so the screen is painted first: two animation frames after it
  goes in, then the work. In headless Chrome the board is ready within about 300 ms, and
  six-fold slower still too quick to photograph, since a screenshot waits for a frame and
  the first frame is what removes it; its look was checked by placing the same markup over
  the menu.
- **Y2, the pause menu**: the pause overlay is the match's menu — Resume; Effects, taking
  effect at once but for the glow, a filter made with a match's looks, which says it comes
  with the next match; Sound, kept in step with the corner switch; and **Leave match**,
  which asks once more ("Really leave? Click again", in the warning colour) before it
  goes, since one stray click should not end a match. The panel is built once and only
  its line about who paused is rewritten, as a control replaced under the mouse never
  takes the click (10v). Leaving goes through the session: online the connection now
  closes, so the seat goes to a bot after the grace a drop gets — and the end screen's
  Back to menu, which left the socket open with its ping behind the menu, does the same.
  From the first screenshot: a rule giving every `small` in the overlay a display showed
  the hidden glow note, and the hover colour beat the warning one; both fixed.
- **Y3, out and watching**: once a player is knocked out — their team, in a team match — a
  strip at the bottom of the screen says "You're out — watching" ("Your team is out —
  watching") with **Back to menu**, which leaves at once, there being nothing left to lose,
  through Y2's leave. Not for a spectator, and gone at game over, where the summary has its
  own button. Whether it shows is a pure function (`watchingText`), tested; seen in the
  `knocked-out` scene, clear of the corner's buttons and the island's own banner.
- **Y4, volumes and levels**: two sliders, **Music** and **Sounds** — not "Effects", the
  visual setting's name — under the looks in the menu and in the pause menu, 0 to 100,
  each over the manifest's own levels, which stay the mix. Music and sounds each pass
  through a bus of their own under the master, so a slider moves a whole kind at once;
  the corner switch stays the mute, giving the volumes back as they were. Saved in the
  browser (`parseVolume` reads them back, tested), and the pause menu shows them as they
  stand when it opens. The sounds slider clicks at its new level when let go. In the
  lobby a bot seat's level shows as ten pips beside its choice, to the host and guests
  alike (tested), so a glance down the seats tells how hard a table is.
- **Y5, awards at the end**: the summary names up to three awards, cards between the
  table and the chart, each in its player's colour and shape with a line saying what
  earned it. Fourteen categories (`awards.ts`): Wrecker, Landlord, Castle collector, Iron
  wall, Comeback, Front-runner, Photo finish, Last stand, Phoenix, Late bloomer,
  Artillerist, Steady, a named Nemesis ("Bo's nemesis") and Mason. Those that apply are
  drawn from a stream of the match's seed, so every screen at a table shows the same;
  each a different award, and to a different player while any is left without one. An
  award whose best is shared is not given. The match log gained what they need, all from
  events the client already receives: the wall each shooter broke on each island (a wall
  is its island's), pieces laid, lives spent, guns and territory points at each
  resolution — no protocol change. Tested on hand-made logs (sole bests and ties, an iron
  wall, a comeback, a nemesis, a photo finish), the draw (same seed, same awards; spread
  round the table) and a whole bot match. Seen at the end of watched five-round matches at
  three and four players: Phoenix, Wrecker, Bot 3's nemesis; Steady, Artillerist, Bot 2's
  nemesis.
- **Y6, rematch**: Rematch beside Back to menu at the end. Online it is the host's
  (protocol 15, a `rematch` message the room takes from the host alone, once the match is
  over): the room goes back to its lobby — everyone still connected in the seat they had
  before the start, which the start had dealt onto islands and renumbered; the bots that
  filled the empty seats gone; levels, teams, settings and a watching host's bot kept; a
  new map — and tells each person their seat, then the room, which every page reads as the
  lobby, taking its match down. Others see "Rematch — the host decides", disabled.
  Locally it reopens the table as it was, on a new map. Tested in the room (the guest's
  request ignored, seats and settings restored, the seed changed, a new match started
  from it), and driven end to end: locally after a watched five-round table, and online
  over a real server with a host and a guest, both pages back in the lobby. Found by the
  first run: the HUD lets clicks through to the board and its buttons must take them back,
  as Back to menu did — Rematch did not, and a click on it reached the board.
- **Y7, Stained glass**, an eighth style for either look (`glass.ts`, `art.glass`): everything
  a style brings — palette, tunables, a title of leaded panes, a banner of jewel panes, a
  HUD of lead under coloured glass, a menu name and picture, sea life (a glass ship, a
  leaping fish), screenshot scenes. The first board cut one pane a tile and read as a
  mosaic, its lead grid busy at eight players; land and sea are now irregular panes of a
  few tiles (`panes.ts`, tested: one material each, a few tiles on average, the same cut
  every time), and walls stay one leaded block a tile, since that is what a shot takes.
  Approved by the user from screenshots, building, in combat, at eight players, in the
  menu and across a wipe from Medieval; its motion is to be seen in play.

## 11zv. Finished work moved out of the plan (2026-10-02)

As 11zt: PLAN keeps only open work, so the fourth visual pass moved here as it stood. What
it left to check in play is in PLAN §11's where to start.

### Formerly PLAN 11.18 Fourth visual pass — agreed 2026-10-02

Chosen by the user from a list of suggestions; left out: lighting an island while its
roster card is hovered (nobody hovers there) and first-match hints (How to play covers
them). Display and menus only, with the discipline of 11.15: no sim or ruleset change; the
rematch alone touches the protocol. Anything timed a pure function with tests, scenes in
`tools/screenshots.sh`, tunables in `art.default.json`, §7's rules kept — a player keeps
their hue, information stays readable, land, sea, wall and sealed ground tell apart; mouse
only. Packages in order, the small ones first:

**Y1 — Preparing the board — done** (ARCHIVE 11zu). A screen over the board for the moment a match opens while
the looks are built, so a pause that grows with the visuals never reads as a freeze —
today it is about a second (ARCHIVE 11zg). Taken down at the first frame drawn.

**Y2 — The pause menu — done** (ARCHIVE 11zu). The pause overlay becomes a menu: Resume; the Effects and Sound
settings, as in the main menu, taking effect at once where they can; and **Leave match**,
back to the main menu — online the seat goes to a bot after the grace, as for any drop
(§6). The end screen's Back to menu stays.

**Y3 — Out, and watching — done** (ARCHIVE 11zu). A player knocked out sees a quiet strip — "You're out —
watching" — with Back to menu, instead of only their island greying, for the rest of the
match.

**Y4 — The menu's sound, and the lobby's levels — done** (ARCHIVE 11zu). Two volume sliders, music and effects,
in place of the Sound switch's single on and off (the corner switch stays, as a mute);
saved with the looks. A bot seat's level shown as pips on its lobby card beside the
choice, so a glance tells how hard a table is.

**Y5 — Awards at the end — done** (ARCHIVE 11zu). The summary names up to **three awards**, each to a different
player where it can, from a long list of categories, of which those that apply are drawn —
**the same draw on every screen**, from the match's seed, so a table talks about the same
awards (decided 2026-10-02). Every value from the match log the client keeps (`MatchLog`)
and the state, so no protocol change; a new counter or two from events the client already
receives. The first list, to grow:

| Award            | Goes to                                                    |
| ---------------- | ---------------------------------------------------------- |
| Wrecker          | most enemy wall shot down                                  |
| Landlord         | most ground held in one round                              |
| Castle collector | most castles held at once                                  |
| Iron wall        | never failed a seal                                        |
| Comeback         | the biggest climb in the standings from round 5 to the end |
| Front-runner     | led after the most rounds                                  |
| Photo finish     | the winner, by under 5%                                    |
| Last stand       | finished the match on their last life                      |
| Phoenix          | lost a life and still finished in the top half             |
| Late bloomer     | the biggest single round's score, in the last three rounds |
| Artillerist      | most guns at once                                          |
| Steady           | scored in every round                                      |
| Nemesis          | shot down the most of one opponent's wall ("Bo's nemesis") |
| Mason            | most pieces placed                                         |

**Y6 — Rematch — done** (ARCHIVE 11zu; protocol 15). Beside Back to menu at the end: the same table again in one click.
Decided 2026-10-02: **online, only the host** may call it, and it brings **everyone still
connected back to the room's lobby** with the table as it was — seats, teams, levels and
rounds — and **a new map**; the host starts as usual, anyone may leave, and the others see
"waiting for the host" until then. Locally it reopens the local table the same way. The
room is reset for a new match rather than closed, which is a protocol change.

**Y7 — Stained glass, an eighth style — done** (§7, ARCHIVE 11zu). The board as a church window: lead lines between
the tiles, light through coloured glass, the sea in deep blue glass, sealed ground lit
brighter. For both looks. Everything a style brings, as Toy bricks did (ARCHIVE 11u): a
theme, its palette and player ramps (hues kept, §7), a title, a banner, a HUD skin, a menu
picture (`stylePreview`), its sea life (`seaLife.ts`) and screenshot scenes. Its details
are agreed with the user from screenshots of a first board.

## 11zw. Bollwerk: the game renamed, and its attribution (2026-10-02)

The project was "Rampart Remake" and its title said "Rampart": the name of the original,
published by Atari Games in 1990 and today a trademark of Warner Bros. Entertainment, which
received Atari Games' later arcade titles with Midway's assets in 2009. A game's rules are
free to take; its name is not — and in Germany a work's title is protected on its own, as a
_Werktitel_ (MarkenG §5), besides any trademark. So the game was renamed before anything
was released, with the user, on 2026-10-02.

**The name.** Candidates weighed: Mortar (gun and masonry at once), Barbican, Castellan,
Merlon, Breach & Mend, and puns (Siege the Day; Rubble Trouble and Breakwater probably
taken; Fort Night too near Fortnite). The user wanted a German name, and first suggested
_Schutzwall_ — set aside because to German ears it is first the _antifaschistischer
Schutzwall_, the GDR's name for the Berlin Wall, and a game of walling off territory under
that name reads as a joke about it (_Mauer_ and _Mauerbau_ carry the same, more faintly).
**Bollwerk** was chosen: the exact word for a bulwark, no baggage, sayable in English, no
umlaut for file names or the title's glyphs. Searched: no video game of that name; a board
game _Bollwerk 178_ (2021, chess-like). _Bulwark: Falconeer Chronicles_ is another word,
language and kind of game, and was judged no conflict. Bulwark and Bastion themselves are
taken.

**Renamed everywhere**, the user's choice, since nothing was out yet and saved settings
could be lost: the repository (`Thomarius/Bollwerk`, renamed on GitHub by the user; the
local folder stays `RampartRemake`), the `@bollwerk/*` packages, the `BOLLWERK_COMMIT` and
`BOLLWERK_VERSION` variables, the browser's `bollwerk.*` keys (no migration), the desktop
app (`io.github.thomarius.bollwerk`, a name the user controls rather than a domain they do
not, its data folder now `Bollwerk`), the release files and title, the Docker tag and the
page title. The menu's title has the letters B, O, L, W, E and K, drawn in its 5x7 grid;
eight letters are 376 of the menu's 416 pixels. Nothing in the simulation, the protocol or
the recording format carried the name, so state hashes and old recordings are unchanged.
In this file the older entries keep "Rampart" where they meant the project; only command
lines were updated to the new package names.

**The attribution**, approved by the user: _"Bollwerk is an unofficial fan game inspired by
Rampart (Atari Games, 1990). It is not affiliated with or endorsed by Warner Bros.
Entertainment, which owns the Rampart trademark. It uses no code, graphics or sound from
the original; the audio is from OpenGameArt.org under the licences listed in
CREDITS.md."_ It is in the README, `CREDITS.md`, the menu's Credits and the release notes;
a short form, "Inspired by Atari's Rampart (1990)", stands under the menu's title beside
the Credits button, and in the desktop window. Both texts live once, in
`packages/config/src/credits.ts`.

**The credits are enforced.** All the audio is from OpenGameArt under open licences, some
of which (CC-BY, OGA-BY) require the author to be named. The manifest gained `credits`, one
per file (variants may have different authors): title, author, licence from a closed list
of OpenGameArt's licences each with its link, source address, and what was changed. The
bundle validator refuses a credit for a path no cue loads. `npm run credits` writes
`CREDITS.md` from it, with Markdown escaped so prettier leaves it alone, and a test fails
when the file is stale; the menu's Credits is made from the same list and its links open
in the person's browser, from the desktop app too. A file without a credit is a warning
until the user has gathered them all, and an error under `BOLLWERK_REQUIRE_CREDITS=1`,
which the release workflow sets before it builds anything.

## 11zx. The audio credited (2026-10-03)

The user supplied author and licence for every music track, and said every sound effect
is CC0. **CC0 asks for no attribution, so the sound effects are one credit, not thirty**:
a credit's key may be a folder, ending in `/`, covering every file in it without a credit
of its own (`creditFor`), and the Credits and `CREDITS.md` show it as one line where its
first file would stand. A folder credit that covers no file a cue loads is refused, as a
file credit for an unknown path is. A file with its own credit still shows it, so a sound
added under CC-BY beside the others is credited by name.

**Every track has its title and OpenGameArt page.** Two were found from their embedded
tags — the menu's is RandomMind's _Medieval: The Old Tower Inn_ (CC0), the victory cue
Matthew Pablo's _Lively Meadow (Victory Fanfare and Song)_ (CC-BY 3.0) — and the user found
the rest: Alexandr Zhelanov's _Tiny Swords Duel_ (CC-BY 4.0) for combat, Marcelo
Fernandez's _Medieval Rondo_ (CC-BY 3.0) for defeat, and the three build-phase tracks from
Zhelanov's pack _Unused music_ (CC-BY 3.0), whose pieces have no titles and are credited by
their file names there (`Brirfing_theme.mp3` is the pack's own spelling). Which file is
which was settled by size: each is byte for byte the pack's download, so nothing was
changed. A title is optional all the same, since a folder's credit has none.

**The check is unconditional**: with everything credited, `BOLLWERK_REQUIRE_CREDITS` is
gone, and a file without a credit fails `npm run check`; the release workflow still runs
that test first, before it builds anything.

## 11zy. Chocolate, a ninth style (2026-10-03)

The user's idea: "Chocolate", after _Willy Wonka and the Chocolate Factory_ — and the
brief was that it look fun and bring ideas the other styles do not. Proposed and agreed
before any code: **the first style whose material moves** — every other is built of
something solid (stone, ink, neon, bricks, glass) and this one flows, melts, drips and
shines. Decided with the user: the name Chocolate; a milk-chocolate river, never dark, so it
stays clear of Night and Cyberpunk; more chocolate and sweets and less factory, so the only
machinery is a glass pipe at sea. Named after the material, never the film, as Toy bricks is
never named after a maker.

What carries meaning, and how: **a shot takes one square of a chocolate bar**, which is what
a bar is for, so the rule and the look agree; **sealed is the chocolate flowing** over the
castle's cake, started and stopped by `FlagHoist` as the other styles' flags are; a breach
leaves **bite marks** on the blocks either side of it for the round; a player who is out
turns grey-white with **sugar bloom**, what old chocolate does, rather than smoking. The
piece in hand is an empty mould — cracked, not red, where it does not fit, since red is a
player's colour.

Seen in screenshots building, in combat, at eight players, in the final round, in a snowy
match, with a player knocked out, across a wipe and in the menu. What the first look
changed: the river's depth bands stepped in tiles, so they are drawn as overlapping rounds;
the meadow's lighter patches made a checkerboard, so they are round too; the fall read as a
crate and became one sheet between banks of meringue into a round pool; the fountain's
streams, thin lines over the cake, read as a cage, so the flow is a glaze over the tiers;
the overtime drips vanished against the milk river and are dark chocolate; and an icing
drizzle over the title read as a row of V marks and went. Every style shows a full-width
white band in a headless screenshot taken mid-wipe — Stained glass too — so it is the
capture, not the style. Anything moving is still to be seen in play (PLAN §11).

## 11zz. Every style to the edges (PLAN 11.19, 2026-10-03)

Asked which parts of the screen no style reached yet: the board, the phase banner, the top
bar and the title were each style's, but the HTML over the board and the match's finish
were shared. The user chose the four packages proposed: the skin beyond the bar, the big
timer, the island banners and stamps, and the finish. Kept shared on purpose, and agreed:
the crown (11.14), the aids that carry information (§7's rule), the menu and lobby, which
show two looks at once, and the small effects.

**Z1, the skin beyond the bar.** The skin's class moved from `#hud` to the page, its
variables with it, so they reach the banner layer and the overlays; it is taken off as a
match is left. The panels redefine the page's own colours from the skin's, so the rules
written for them work unchanged. Medieval's and Night's box is see-through, which the
summary had been made opaque to escape (its grey figures were unreadable over the board),
so the panels take an opaque `--hud-panel` where a skin's box is not solid, and the
summary's grey is lifted toward the ink in every skin. Text on the accent is dark on every
bright accent and light on Parchment's ink red (`--hud-on-accent`).

**Z2, the big timer**: CSS alone per skin — Medieval and Night share theirs, as they share
a skin. Seen side by side in all eight.

**Z3, the island banners and stamps**: the same, by skin; Parchment's knocked-out stamp
and final stamp are in red ink rather than the owner's colour, as a stamp on a map is.
**Headless Chrome could not reach them by the clock** — a resolution is over forty seconds
of wall time away and virtual time crawls — so they were checked by a Playwright script
that puts each kind into a running match's banner layer under each skin and photographs it.

**Z4, the finish**: `Fireworks` and `WinnerBanners` take a `FinishLook` — a spark shape and
a flag — from each theme, the physics and the hoist shared so the send-off keeps one
timing. Bricks fall heavier and ink lingers longer; nothing else differs in timing. Seen at
game over in all eight.

## 12a. Halloween, a tenth style (2026-10-03)

Pitched before any code and agreed with the user: Night already does dark and torchlit, so
Halloween is purple dusk, a murky green bog and pumpkin orange, and its idea is a board
**haunted** — fog drifting, bubbles, ghosts, bats, eyes in the dark. Decided with the user:
cute-spooky, no gore, skulls and bones only here and there with more ghosts and pumpkins;
crypt stone with spirit-light in the mortar for the walls (over an iron graveyard fence,
which reads less as a solid block); spectral fireballs for shots — not flying pumpkins,
since the scenery is full of pumpkins and nothing on the ground may read as a shot; the
name Halloween.

What carries meaning: **sealed is the house lit up** (the porch lantern, the windows, the
chimney's smoke), by `FlagHoist` as every style's sealed sign is; a wall shot away **sets a
ghost free**, this style's mark of a hit as the bite is Chocolate's; the piece in hand is a
spectral wall, cracked rather than red where it does not fit. The finish gained a burst,
`spirits` — bats in the owner's colour and little ghosts, floating up rather than falling —
and a flag, `tattered`, on a crooked branch. Bats and ghosts are drawn by `spooky.ts`,
shared by the theme and its sea life so neither imports the other. `hash` is Chocolate's.

Seen in screenshots building, in combat, at eight players, in the final round's witching
hour, foggy and snowy matches, across a wipe, in the menu, at game over, and with the
island banners, stamps and pause menu placed into a running match by a Playwright script.
The first look changed only sizes: the freed ghosts and the witching hour's eyes were too
small to notice and were enlarged. Anything moving is still to be seen in play (PLAN §11).

## 12b. A gallery for choosing the looks (2026-10-03)

With ten styles and more planned (Christmas, Sports, Fantasy), the two dropdowns were not
going to scale. Proposed and agreed: **a gallery** of every style's picture behind a click
on the menu's picture, one gallery for both looks with a Building / Combat switch at its
top — two separate galleries are the fallback if one confuses players — **arrows** either
side of each picture to step through the styles in place, and **Random**, drawn from every
style as each match starts, as most games offer. **Looks** in the pause menu opens the
same gallery mid-match. Groups, filters, favourites and a seasonal strip were declined for
now; they are the next step once there are more than about fifteen styles.

The choice is `LookChoice`, a style or `random`, saved as the menu's was; a match resolves
it once with `resolveLooks` — two randoms never draw the same style, which would make the
banners change nothing — and the lobby's map shows the default build look's colours when
building is random. Mid-match, `Scene.replaceLooks` makes the new themes, swaps them in and
redraws them from the board as it last stood; nothing of the sim, the server or the
recordings sees the looks. The pure parts — choosing, stepping, resolving, the gallery's
markup — are tested (`looks.test.ts`); the rest was driven in Chromium by a Playwright
script: the arrows, the gallery and its switch and badges, Random, and a mid-match change.

**A Pixi trap, found that way**: the style pictures are rendered by a throwaway renderer,
destroyed with `destroy(true)` — which also releases Pixi's resources shared by every
renderer on the page, among them a pool of batches the match's renderer had checked out.
Harmless in the menu, where no other renderer runs; over a match, its next frame failed in
the batcher. The pictures are now destroyed without releasing the shared resources.

The order, the user's choice after seeing it: the styles alphabetically by name — Minimal
lands in the middle, which is fine — and Random last.

## 12c. Less text, larger figures (2026-10-03)

The user's list. The menu lost its summary of the rules (How to play has them) and the
note under Join; the open games list says "No open games" when there are none. The lobby
lost the line under the room code (seats taken, the table local) and the one under the
seats (what a level is). In a match, the roster's names and figures are sized by the width
each entry gets, as large as the 64-pixel bar holds — at three players the names went
from 11 to 14 pixels and the scores from 25 to 30, and team members' names grew alike —
and the team tags over the islands, which testers found easy to miss, from 0.8 to 1.2 rem.
Larger, they met the big timer at the map's centre and, in the top row and at the window's
edge, ran under the bar and off the screen: each now takes the top corner of its island
farther from the timer and is kept on screen and below the bar. Seen at three, eight and
eight in teams at 1400 pixels, eight at 1024, and four and six in teams.

## 12d. Sakura, an eleventh style (2026-10-03)

The user's idea: a Japanese style, a clear reference without being called Japan. Pitched
before any code and agreed: every style has one idea of its own, and this one's is **the
board as an ukiyo-e woodblock print** — flat colour in bold outline, colour fading across an
area as a printer wipes the block, and the prints' motifs: the curling wave with claws of
foam, bands of mist, swirled clouds. Kept clear of Parchment, which is light, sepia and a
map, and of Medieval, whose castles are European. Decided with the user: the name Sakura;
the carp streamer as the sealed sign, over paper lanterns lit, which would be near Night's
torches and Halloween's lit house; the season turning in the final round; Mount Fuji in the
corner as the reference, rather than the flag.

What carries meaning: **sealed is the carp flying** (`FlagHoist`), and a breach brings it
down limp; **sealed ground is a raked gravel garden**, raked round the keeps as round
stones (`rakeLines`, tested on pictures: rings that close, inward corners carried past
rather than cut); **a hit throws roof tiles and a curled cloud**, the style's mark of a hit
as the bite is Chocolate's and the freed ghost Halloween's; the piece in hand is a brush
stroke that breaks up dry where it does not fit, not red. No torii, lanterns or vermilion on
the board, which would read as the crimson player. The finish gained `blossom`, a
chrysanthemum's bowed streaks among cherry petals, and `nobori`, a tall war banner hung from
an arm. The wave, the cloud, the petal and the maple leaf are `ukiyo.ts`, shared by the
theme, its sea life and the finish, so none imports another.

Seen in screenshots building, in combat, at eight players, in the final round, in rain, fog
and snow, with a player knocked out, in the menu and at game over; the banner, the island
plaques, a team tag and both stamps placed into a running match by a Playwright script. What
the first look changed: Mount Fuji's snow ended in a comb of teeth and its mist in two hard
bars, its foot outlined under them — fewer, longer streaks, staggered bands and flanks
inked without the foot; snow lying on each block's cap read as candy stripes along a run, so
a snowy match whitens the caps instead; the rain's streaks were lost, since every petal's
fill ended their path before it was stroked, and are drawn in one stroke first; the maple
leaves were too small to notice; and the HUD's pattern ran under the whole bar, its fade
laid beneath it. Anything moving is still to be seen in play (PLAN §11).

## 12e. Oktoberfest, a twelfth style (2026-10-03)

The user's brief, with no pitch to review this time: Oktoberfest, its stereotypes, "we are
German — we deserve a good joke about this fair". The idea chosen is **the fair on islands
in a sea of beer**, every rule of the game told as one of the Wiesn's clichés, the joke
always on the festival and never on a player.

What carries meaning, and the joke in each: **walls are stacked beer crates**, the student's
furniture, a shot taking one crate; a player who is out keeps grey crates of **empties**;
**sealed is the giant Maß on the tent's roof full**, and a breach drinks it dry — nobody
needs telling what a breach costs (`FlagHoist`, like every style's sealed sign); **sealed
ground is the Bavarian lozenges**; **guns are kegs and fire pretzels**, so no pretzel lies
about in the scenery to be taken for a shot; a crate swept goes back for its **deposit**;
in overtime and the final round **the band plays**. A Ferris wheel takes the compass rose's
corner, and the scenery's boulders are one in three **a reveller asleep in the grass** — the
Bierleiche, snoring, with nothing worse than that. Kept off: anything a player's colour could
be taken from, and the Hill of Shame's less printable sights.

The finish gained `pretzel`, pretzels and gingerbread hearts iced in the owner's colours,
and `rauten`, a lozenge flag on a maypole. The pretzel, the heart, the Maß, the reveller and
the band's notes are `wiesn.ts`, shared by the theme, its sea life and the finish. The
banner's lettering was first Comic Sans, as the hearts' icing is bubbly, and was changed to a
rounded face: the joke should be the beer, not the font.

Seen in screenshots building, in combat, at eight players, in the final round with the band,
in rain and snow, with a player knocked out, in the menu and at game over, and the banner,
hearts, a team tag and both stamps placed into a running match by a Playwright script. What
the first look changed: the beer's bands were too strong and read as orange juice, so its
shades were drawn closer; the bubbles, the tents' Maß and the notes were enlarged; and the
lozenge rule under the bar, drawn with a border image, showed as a single blue tab, so it is
two lattices of stripes laid where the rule would be. Anything moving is still to be seen in
play (PLAN §11).

## 12f. Opera, a thirteenth style, and v0.5.2 (2026-10-03)

The user's idea: music — classical, with choir and orchestra, conductors, sheet music and a
fabulous opera house. Pitched and agreed: every other style is built of a material, and this
one is built of **music itself** — the waves are staves, the walls a keyboard, sealed ground
a page of the score, the guns an orchestra's brass. Decided with the user: the name Opera;
**piano keys** for the walls over organ pipes, which are grander but read less as a block a
shot takes; **the house playing** as the sealed sign, over a conductor before every house,
who would be tiny at eight players — so one conductor beats time in the corner instead;
**brass horns, muted when silenced**, over the 1812 Overture's cannons.

What carries meaning: **sealed is the house playing** (`FlagHoist`), windows lit and notes
rising, and a breach brings a rest as the light goes down; **sealed ground is the score**,
ruled in the owner's colour; **a silenced gun is muted** — _con sordino_; **a hit knocks a
key out with a sour note**, the style's mark of a hit; the black keys stand in a keyboard's
true pattern, two and three, so a wall reads as a keyboard. The finish gained `roses`, roses
and flowers thrown at a curtain call, and `lyre`, a pennant with a golden lyre. The notes,
rest, lyre, rose and swan are `music.ts`, shared by the theme, its sea life and the finish.

Seen in screenshots building, in combat, at eight players, in the finale with its
spotlights, with a player knocked out, in the menu and at game over, and the curtain banner,
cartouches, a team tag and both ticket stamps placed into a running match by a Playwright
script. What the first look changed: the black keys, drawn wide and blunt, read as holes in
the walls, and became narrower, shorter, rounded and glossed; the notes riding the staves
crowded the islands, and are fewer and smaller. Anything moving is still to be seen in play
(PLAN §11).

**Released as v0.5.2**, the user's call, to try the three new styles — Sakura, Oktoberfest
and Opera since v0.5.1 — on the desktop app.

## 12g. More languages: English and German (PLAN 11.20, 2026-10-03 to 10-04)

Planned and agreed with the user before any code, in six steps, each committed on its own.
Decided first: a dropdown in the menu and the pause menu; German says _du_; the disclaimer
translated with its names kept; the desktop window in the system's language; style and award
names translated where natural, names that are names kept (Cyberpunk, Halloween, Sakura,
Oktoberfest, Opera).

**Step 1, every text moved, nothing changed.** 272 texts into `config/locale/en.json`, typed
(`TextKey` is its keys, so a mistyped key fails the typecheck), read through
`packages/config` and shown by the client's `i18n.ts`. The proof that nothing moved: every
existing test passed with its English expectations untouched. What took more than a move:
English-only plurals and ordinals, lists joined with "and" (to `Intl.ListFormat`, in
British English so a list of three keeps no comma before "and"), "Ada's nemesis", "… on
points" endings, fragments spliced into sentences — all whole templates now. Texts in
module-level tables became keys looked up when shown, so a change of language reaches them.
The disclaimer's English lives once, in `en.json`, and `credits.ts` reads it for
`CREDITS.md`. Server refusals are shown by `code`, the server's own words for a code the page
does not know; action rejections by reason.

**Step 2, the chooser.** Saved as `bollwerk.language`; the browser's own language on a first
visit; `&lang=` for screenshots, unsaved; the page's `lang` follows. Panels built once and
kept — the pause menu, the network badge, the "out" strip, the sound switch — listen for the
change.

**Step 3, German**, drafted by the agent with fixed terms (Burg, Mauer, Kanone, Runde,
umschließen, Spiel, Teil for a wall piece, Optik for the looks) and read by the user, who kept
"Credits", chose "Spielregeln", "Host" and, for the bots' targeting, "effizient",
"gnadenlos", "nachtragend". `german.test.ts` renders the main screens in German and fills
every text, failing on a key or a placeholder showing through. Found by switching: the old
language's default name was saved as if typed.

**Step 4, the layout pass** at 1024 and 1400 pixels, every screen. Only the HUD's bar broke,
at 1024: the roster sized its figures assuming a 300-pixel phase label, German's is half as
long again, and four teams' pips ran into the next team's letter (English already clipped
the last) while eight players lost a pip each. Fixed for every language rather than by
shortening approved German: the label measured (`--phase`), a team counted as 1.4 entries, an
entry clipped at its own edge, a label over 22 characters set smaller, the pips and gaps a
little smaller. Award titles wrap balanced.

**Step 5, the desktop window**, 22 texts in the system's language. Importing the
configuration whole into its page took its script from 2.5 kB to 870 kB; the language list
moved to `@bollwerk/config/languages`, a module with no dependencies, and the page reads the
locale files directly, 31 kB.

**Step 6**, the tests, came with the steps: parity of keys and placeholders, the plurals and
ordinals of both languages, the German screens. Left to the user's next session: German in
play, and the desktop window's German, not yet read by anyone but the agent. French waits for
a reader.

### Formerly PLAN 11.20 More languages — as planned and recorded step by step

**The goal**: the game in English, German and French to begin with, every text a player
reads in external files that a translator edits without touching code. Adding a language
is adding a file. English stays the reference and the default.

**What is translated** — everything a player reads, all of it in the client:

- the menu and the looks gallery (`main.ts`, `looks.ts` — the style names too), the lobby
  (`lobby.ts`), the open games list (`browser.ts`), How to play's captions (`howToPlay.ts`),
  the Credits panel's headings (`credits.ts`);
- in a match: the HUD's phase names and lines (`hud.ts`), the announcements and the winner's
  line (`banners.ts`, `scores.ts`), the island banners and team tags ("Team A"), the
  connection badge (`network.ts`), the pause menu (`pause.ts`), the "You're out" strip
  (`watching.ts`), the end screen and its awards (`summary.ts`, `awards.ts`), the
  personality reveal, "Bot 3";
- the server's refusals, which arrive as `{ code, message }` (`protocol/messages.ts`): the
  client translates by `code` and shows the English `message` for a code it does not know,
  so an older client still says something;
- the desktop app's two window titles and its server window.

**Not translated**: player names; the title's letters, which spell Bollwerk in every
language; the disclaimer's legal names (Rampart, Atari Games, Warner Bros.); `CREDITS.md`,
the README and the docs; log lines, recordings and the soak's tables.

**The files**: `config/locale/en.json`, `de.json`, `fr.json` — flat keys grouped by screen
(`"menu.play"`, `"lobby.start"`, `"hud.phase.build"`, `"award.wrecker.title"`), values with
named placeholders (`"{name} wins on points"`). Whole sentences, never assembled from
pieces, since word order differs between languages; plurals as an object of the forms the
language needs (`{ "one": "{n} life", "other": "{n} lives" }`), chosen by the browser's
`Intl.PluralRules`. Read through `packages/config` like every other file, behind a schema:
**every language must have exactly English's keys and the same placeholders in each**, an
unknown key is an error, and a test fails on any gap — as the credits' test does — so a
text added to the game cannot be forgotten in a language. A key missing at runtime shows
the English text, never the key.

**The mechanism**: `packages/client/src/i18n.ts` — `t(key, params?)`, the language in use,
and the plural helper. The pure functions that make markup and lines today (`lobbyMarkup`,
`bannersFor`, the awards, the summary) call `t()` instead of holding English, so their tests
keep running in English unchanged; one more test renders the main screens in German and
fails if any key or `{placeholder}` shows through.

**Choosing the language**: in the menu, beside Effects; saved in the browser like the other
settings (`bollwerk.language`). The first time, the browser's own language if the game has
it, otherwise English. A change redraws the menu at once; a match takes it at the next
frame, since the HUD is redrawn every frame anyway. It is the page's own choice: players at
one table may each play in their own language, since nothing translated travels.

**Layout**: German runs about a third longer than English, and the tight places are known —
the HUD bar and the roster, the phase banner, the island banners, the buttons, How to play's
captions of ten words or fewer. A screenshot pass per language at 1024 and 1400 pixels wide,
by `tools/screenshots.sh` with a `&lang=` parameter, and the Playwright script that places
banners into a running match (ARCHIVE 12a) for what the clock cannot reach. CSS
`text-transform: uppercase` turns ß into SS, which is correct; the fonts carry ä, ö, ü, é,
è, ç.

**Steps**:

1. The mechanism and the English file: every text moved out, nothing on screen changes,
   every test still passes. The largest step — a few hundred texts, most of them already in
   the well-separated places listed above.
2. The language choice in the menu, and `&lang=` for screenshots.
3. **German**: drafted by the agent, read and corrected by the user, then the layout pass.
4. **French** the same way, when a reader for it is found.

About one to two sessions for steps 1–3.

**Decided with the user (2026-10-03)**:

- **A dropdown** of the languages in their own names ("English", "Deutsch"), in the menu
  beside Effects **and in the pause menu**; English and German first, French later.
- German says **du**, as nearly every game does.
- **The disclaimer and "Inspired by…" are translated**, their meaning kept and the names
  (Rampart, Atari Games, Warner Bros.) unchanged; `CREDITS.md` and the README stay English.
  `credits.ts` marks "Bollwerk" and "Rampart" in the text by pattern, so every language must
  keep both words.
- **The desktop app's server window is translated too**, following the system's language
  (Electron's locale); the game inside it follows the dropdown as everywhere.
- **Style and award names are translated where natural** — Mittelalter, Nacht, Pergament,
  Spielzeugsteine, Buntglas, Schokolade, Blaupause, and German award titles — while names
  that are names stay (Cyberpunk, Halloween, Sakura, Oktoberfest, Opera).

**What the survey found** (2026-10-03): about 300 texts in the client and 25 in the desktop
app and config. The parts needing more than a move: English-only plurals (`awards.ts`
`plural`, `banners.ts` `lifeWord`, `hud.ts` cannon counts), ordinals (`awards.ts`
`ordinal`), lists joined with "and" (`scores.ts` `names`, to `Intl.ListFormat`),
possessives ("Ada's nemesis"), times and numbers ("18.6s", to the language's number
format), fragments spliced into sentences (`banners.ts` "team lives", `main.ts` "the
building look"), the personality words — which recordings carry, so they get display keys
of their own rather than being changed — and `showError`'s raw English refusals, to be shown
by `code` instead. The tests asserting English (lobby, scores, banners, awards, network,
browser, pause, looks, watching, credits, summary, config) keep running in English unchanged,
which is the proof that step 1 moved nothing.

**Implementation order**: (1) the mechanism and `en.json`, every text moved, nothing on
screen changed; (2) the dropdowns, `bollwerk.language`, `&lang=` and the page's `lang`
attribute; (3) German drafted, read by the user; (4) the layout pass in German at 1024 and
1400 pixels; (5) the desktop window; (6) tests — key and placeholder parity, plurals, the
main screens rendered in German with no key or placeholder showing through.

**Step 1 done (2026-10-04)**: 272 texts in `config/locale/en.json`, read through
`packages/config` (`locale.ts`: the schema, `localeProblems`; `TextKey` is `en.json`'s keys,
so a mistyped key fails the typecheck) and shown by `packages/client/src/i18n.ts` — `t`,
`ordinal` (by `Intl.PluralRules`' ordinal rules), `formatNumber`, `listOf` (`Intl` in
British English, so "Ada, Bo and Cy" keeps its missing comma). Texts held in module-level
tables are keys looked up when shown (style names, phase labels, How to play's captions), so
a change of language reaches them. The disclaimer's English lives once, in `en.json`;
`credits.ts` reads it for `CREDITS.md`. Server refusals are shown by `code`
(`refusalText`, the server's words for a code it does not know), action rejections by
`rejection.<reason>`. Every existing test passed unchanged, and the screens read as before;
`locale.test.ts` checks parity, `i18n.test.ts` the mechanism. **Not yet**: the language
switch (step 2) — panels built once and kept, the pause menu among them, will need relabelling
when the language changes mid-match; the desktop window (step 5); the names in a match's
state ("Bot 3", "You" in a local match) stay as the match began, since they travel.

**Step 2 done (2026-10-04)**: a Language dropdown above Effects in the menu and among the
pause menu's settings, each language in its own name (`languageOptions`). The choice is saved
as `bollwerk.language`; a first visit takes the browser's own language if the game speaks it
(`detectLanguage`: "de-AT" is German), else English; `&lang=` sets one for screenshots
without saving it (`startingLanguage`). The page's `lang` follows, for CSS uppercase and
screen readers. A change in the menu writes the menu afresh, keeping a name typed but not yet
saved; mid-match, the HUD takes it at the next frame since it is redrawn every frame, and the
panels built once and kept listen (`onLanguageChange`) — the pause menu fills itself afresh,
the network badge's tooltip and the "You're out" strip's button are relabelled, as is the
corner sound switch. With English alone the dropdown has one entry; German arrives in step 3,
and with it the first real switch to watch.

**Step 3 done (2026-10-04)**: German, drafted and read by the user, who changed Credits
(kept as "Credits"), How to play ("Spielregeln"), host ("Host", throughout) and the bots'
targeting ("effizient", "gnadenlos", "nachtragend"); the rest was approved. Fixed terms: Burg,
Mauer, Kanone, Runde, umschließen, Spiel; "Teil" for a wall piece; "Optik" for the looks.
`german.test.ts` renders the lobby, open games, gallery and credits in German and fills every
text, failing on any key or placeholder showing through. Seen switching in the menu and, from
the pause menu, mid-match.

**Step 4 done (2026-10-04)**: every screen in German at 1024 and 1400 pixels — menu,
gallery, Spielregeln, Credits, the lobby in teams of eight, the HUD at three and eight and in
teams, the cannon count, the pause menu, the "out" strip, the end screen with awards and the
bots' reveal, and the banners, plaques and stamps placed by script. What did not fit, all at
1024 and all in the HUD's bar: the roster sized its figures assuming a 300-pixel phase label,
and German's "Bau deine Mauern wieder auf" is half as long again — so four teams' pips ran
into the next team's letter (English already clipped the last) and eight players lost a
pip each. Fixed for every language rather than by shortening approved German: the HUD
measures the label (`--phase`), a team counts as 1.4 entries since its figures carry five
pips, an entry clips at its own edge rather than spilling into the next, a phase label over
22 characters is set smaller (`.phase.long`; English's "Next: Rebuild your walls" too), and
the pips' smallest size and the gap between entries came down a little. Award titles wrap
balanced ("Erzfeind von Bot 3"). The Credits keep each audio file's own words, so the
sound effects read "von various authors"; credits are not translated, as decided.

**Step 5 done (2026-10-04)**: the desktop app's server window speaks the system's language
(`detectLanguage` over the page's `navigator.languages`, which Electron takes from the
system), 22 texts under `desktop.*` — its title, the status lines, Start and Stop, the port
messages, Copy, Open in browser, Play here, the two notes. The game in its own window follows
the dropdown as everywhere. The language list and its detection moved to
`@bollwerk/config/languages`, a module with no dependencies, and the window reads the two
locale files directly: importing the configuration whole took its script from 2.5 kB to
870 kB, now 31 kB. Seen in German and English, running and with its port taken.

## 12h. The weekend soak, and carelessness that fades (2026-10-05)

The soak planned in `docs/SOAKS.md` (below, as it stood), packages A, B and D, ran on this
machine from the evening of 2026-10-02 to the next morning: 22,656 matches at `f82decb` in
1,417 chunks of 16, ten processes at a time, about eleven hours, nothing failed. Its folder is `soaks/2026-10-02/`
(git-ignored), its reading `summary.txt`. The weekend's commits — languages, styles,
rendering, and bots planning a third faster (`a287cdd`) — were pulled first, and 57 soak
matches from 19 tables (2–8 players, Levels 1–10, teams, no cap) replayed on the new code
to identical hashes, so the figures describe the code as of `9bdd3ea`.

**PLAN 11.2, points decide, elimination threatens — met.** At Level 5, dealt personalities:

| Table       | At the cap | Knockouts a match | Median margin | Under 10% | Lead changed after round 5 | Round 5's leader won |
| ----------- | ---------- | ----------------- | ------------- | --------- | -------------------------- | -------------------- |
| 3 players   | 100%       | 0.14              | 20.6%         | 27%       | 47%                        | 64%                  |
| 4 players   | 100%       | 0.18              | 15.8%         | 33%       | 53%                        | 61%                  |
| 2v2         | 93%        | 0.14              | 24.1%         | 23%       | 33%                        | 73%                  |
| 6 players   | 100%       | 0.26              | 13.6%         | 38%       | 69%                        | 45%                  |
| 8 players   | 100%       | 0.25              | 13.9%         | 38%       | 75%                        | 35%                  |
| 3p, Level 8 | 100%       | 0.10              | 23.1%         | 22%       | 51%                        | 60%                  |
| 3p, 3/5/6   | 99%        | 0.22              | 28.1%         | 18%       | 42%                        | 67%                  |

960 matches a table (Level 8, 480). No knockout in rounds 1–2 in any capped table, nearly
all in rounds 6–10. 12–13% of player-rounds fail to seal and about 90% of players fail at
least once; the user's four recorded games, replayed, fail 15%. Bot against bot the margins
are wider than the user's 6% game, but a third of matches finish within 10% and the lead
changes after round 5 in half of them. Decided with the user: nothing to change.

**PLAN 11.3, two players — no longer a problem.** At Level 5, 93% end at the cap in 9.9
rounds, cannon room 2.7 (it was 0.7, with matches that would not end). Without a cap, 94%
end by knockout in 19 rounds on average; 4 of 480 reached the tick limit and 27 were
simultaneous knockouts, a draw. Level 3 against Level 6, no cap: 18 of 480 unfinished. A
skill gap tells hard at two: Level 6 beats Level 3 95% of the time, by a median 82%.

**PLAN 11.4, position bias.** None at four players. At three, pooled over 14,976 matches of
rotated and uniform tables, island 3 wins 35.3% and island 1 31.6% (±0.8): a small edge of
the ring, which the seat shuffle hides from players. Left alone, the user's decision. At 5–8
players one island a table falls past two standard errors, as chance alone allows.

**PLAN 11.4 and 11.13, the ladder.** One bot at the row's level against two at the column's,
the odd seat rotated through the islands (96 matches a cell, 480 against Level 5):

```
  vs     L1   L2   L3   L4   L5   L6   L7   L8   L9  L10
  L1      ·  20%  13%   2%   0%   1%   0%   0%   0%   0%
  L2    54%    ·  36%  17%   2%   3%   2%   0%   2%   0%
  L3    66%  42%    ·  29%   3%   2%   1%   0%   0%   1%
  L4    76%  55%  41%    ·   6%   4%   4%   4%   3%   0%
  L5    95%  89%  82%  82%  31%  27%  16%  11%   9%   4%
  L6    95%  86%  92%  78%  42%    ·  24%  15%  10%   7%
  L7    96%  90%  88%  93%  49%  26%    ·  39%  21%  13%
  L8    98%  89%  92%  82%  56%  50%  45%    ·  27%  14%
  L9   100%  96%  97%  81%  70%  71%  54%  51%    ·  23%
  L10   99%  98%  98%  92%  75%  72%  65%  60%  33%    ·
```

The order holds, with a cliff from Level 4 to 5. **Levels 6 and 7** looked alike head to
head, but those cells carry ±9.6 points; against two Level 5s (±4.3) the climb is even —
42%, 49%, 56%, 70%, 75% for Levels 6 to 10 — and the step from 6 to 7 is the same in the
table as 5 to 6 and 7 to 8 (4% faster building, 11–13% faster firing). The three steps
from 5 to 8 build only 4% faster where the others build 7–9%; the user leaves them. The
jump from 8 to 9 matches its 9% building step: building speed is what strength follows.
**Level 8's knockouts** (11.13) are 0.10 a match against Level 5's 0.14: no problem.

**Personalities.** Win share over seat share, 7,200 Level 5 matches: risk balanced 1.15,
defensive 0.96, offensive 0.90; cannons secondary 1.13, balanced 0.95, max 0.92; targeting
strategic 1.04, finisher 1.02, grudge 1.01, points 0.94 — the same in every table. No trait
decides a match (the strongest, 38% where 33% is fair); the user accepts it, offensive play
being meant to swing.

### The cliff from Level 4 to 5, and carelessness that fades

The code said why: below Level 5 any sloppiness at all switched on two careless choices —
the castle taken at random, and a gun's spot weighed half by chance — while the slips in
fitting a piece faded with sloppiness. Measured with a temporary table, 192 matches a cell,
a Level 4 variant against two Level 5s: as it was 6.3% (the soak's 480); with the switches
and no slips in fitting 5.2%; careful, with neither, 13.0% — and that careful Level 4 won
64.1% against two ordinary ones. So the switches were the cliff, the fitting slips nothing,
and the step in speed from 4 to 5 the rest.

**`carelessness`**, a new column of the level table, makes the switches chances: the castle
at random, and a gun placed carelessly, each with that probability — 1, 0.75, 0.5, 0.25 and
0 for Levels 1 to 5, anchored at Levels 1, 2 and 5. The stream is drawn only by a level with
any carelessness, so Levels 5–10 play exactly as before: 96 control matches of theirs ended
on the soak's hashes. Measured on the soak's own seeds (240 matches a level against two
Level 5s, 96 a cell otherwise), before and after:

| One at ... against two at ... | Before      | After        |
| ----------------------------- | ----------- | ------------ |
| L2 against L1                 | 54%         | 58%          |
| L3 against L2                 | 42%         | 53%          |
| L4 against L3                 | 41%         | 53%          |
| L5 against L4                 | 82%         | 58%          |
| L1 against L2                 | 20%         | 7%           |
| L2 against L3                 | 36%         | 17%          |
| L3 against L4                 | 29%         | 19%          |
| L4 against L5                 | 6%          | 15%          |
| L1, L2, L3, L4 against two L5 | 0, 2, 3, 6% | 0, 1, 7, 15% |

The steps from 1 to 5 are now alike — a level wins 53–58% against two of the one below, and
7–19% against two of the one above — where 4 to 5 was a cliff and the steps below it shallow.
Level 1, still careless every time, falls further behind the rest.

### The plan's sections, as they stood

### Formerly PLAN 11.2 Points decide, elimination threatens — goal revised 2026-10-01

**The goal, the user's decision of 2026-10-01**: almost every match is decided **on points
at the round cap**. Elimination stays a real threat and must stay relevant — failing to
seal costs the round's points and a life, and a player who fails one time more than their
lives allow is out, can no longer win, and should feel it coming — but a knockout is the
exception that punishes, not the way matches end. It replaces the target of 2026-09-25,
half of three- and four-player matches ending with one player left before the cap, which
is in ARCHIVE 11zo with the levers it called for.

**So the scoring formula is the game's balance** (§1.7), as it already was in practice, and
what is measured is whether points make good matches:

- **Close finishes and changes of lead**: a winner's margin, and how often the lead changes
  hands after the early rounds, so that the last rounds still matter.
- **The threat is real**: most players fail to seal at least once in a match and spend a
  life for it; a person's failure rate stays near what it is (about 20%); knockouts happen
  now and then — to a player who takes too much risk or falls behind on repairs — and
  hardly ever in rounds 1–2.
- **The ladder holds** under points: a better level still wins most matches, and no
  personality decides a match on its own (the 11.6 guardrail).

**Levers no longer wanted for it**: continues 2 -> 1 and the placement delay
(`build.placementCooldownMs`) were planned to raise eliminations to half; neither is
needed now, and neither is planned. Kept in mind only if elimination stops being a threat
at all — nobody ever spending a life. **The weights stay** (§1.7).

**Today's evidence.** The latest test game (2026-10-01, one person against three Level 5
bots dealt from the bag — balanced, defensive and offensive risk, three different
targetings — in `recordings/`): the person won on points, 1423 to 1335, 1039 and 819, a
margin of 6%. Bot 4 took the lead in round 6 and lost it in round 8. Nobody was knocked
out; seven of forty player-rounds failed to seal (17.5%), every player failed at least once
and three of four twice — one short of being out. The person's territory points led
(113 a round against 45–87) and their damage trailed (30 against 33–46). The user's verdict:
close, and the balance quite good as it is. The first human game (2026-09-28) was also won
on points, failing two rounds of ten. Two games; the soak is what tells it at scale.

#### Steps

1. **Measure points as the deciding thing**, current rules, at three and four players and
   2v2, Level 5 and Level 8 tables over the dealt personality mix: winners' margins,
   changes of lead after round 5, lives spent per player, forfeit rate, knockouts and the
   round each happens in. Measurement only; `--stats` and `analysis` carry all of it but
   the lead changes, which are a few lines over the per-round scores.
2. **The same over the recorded human games**, with `--replay`, as they accumulate.
3. **Decide with the user** whether anything wants changing. The game reads as balanced to
   them today, so the default is to change nothing.

**Recording it** (ARCHIVE 11e): every test match lands in `recordings/` with its
statistics beside it once it ends — the same per-round table the bots produce — so how
often a person loses a castle, how much of the build phase they use and what repair they
leave undone are measured, not recalled. The user's impressions come separately.

### Formerly PLAN 11.3 Two-player balance

The worst thing in the project. At gunner, over ten seeds: **33.8 rounds average, three
matches unfinished, cannon room 0.7, and only 48% of the build phase used.** Three players
is healthy by comparison at 12.3 rounds. The bots are back to cramped walls with idle guns
— the failure mode of 10h — because the smaller starting ring plus heavier incoming fire
leaves no budget for room.

Levers not yet tried: `cannons.maxTotal` (still `null`), the opening cannon count, and the
combat-to-build ratio. **Needs re-measuring before anything is tried**: that figure predates
the round cap and the bots of 10s. At the cap, eight two-player gunner matches all reached
round 10, two ending by elimination. Best done after 11.2's measurements, which say what
balanced means.

### Formerly PLAN 11.13 Loose ends from the bots

Left open when 11.6 finished (ARCHIVE 11x–11zb, 11zd); none blocks anything.

- **Levels 6 and 7 play alike** (5 wins of 12 each against two Level 5 bots), and Levels 1
  and 2 are not told apart by that test, since Level 5 beats both every time. The table is
  anchors in `ai.default.json`, interpolated.
- **Max cannons forfeits more** (13.6% against 9.4%) for gun room its fixed reward cannot
  fill, though it wins a fair share; pockets only when room is short is the first thing to
  try, if it matters.
- **Level 8 knockouts rose** after phase 2's "close gaps from the outside" (1 to 7 in 36
  matches), forfeits within noise. Worth a look when 11.2 measures knockouts anyway.

### Formerly docs/SOAKS.md — the soak plan, agreed 2026-10-02

The runner stays (`npm run soak`, `tools/headless/src/soak.ts`, its usage in that file's
header), and so does the batch list it runs (`soakPlan.ts`), for the next soak.

Agreed with the user on 2026-10-02, to be run at the end of a day, when the machine is free
for an hour or two. **Measurement only**: nothing here changes a rule, a bot or a number in
`config/`. A finding that suggests a change goes into `PLAN.md` as a question for the user,
never straight into a commit. The test games of late September and early October already
read as solid and well balanced, with Levels 3–6 rising in skill without overwhelming a
person — so the default outcome is to change nothing, and the point is evidence.

It serves the open sections of `PLAN.md` §11: **11.2** (points decide, elimination
threatens), **11.3** (two players), **11.4** (measurements never taken) and **11.13** (the
bots' loose ends).

**The weekend run (begun 2026-10-02).** The user chose packages A, B and D of a larger plan, for
a run over a weekend on the user's other machine with nobody watching: A, soaks 1, 4 and 5 at two to ten
times the sizes below (960 matches for the main tables); B, the full ladder — soak 2 at 480
a level, and every other pairing of levels, one bot at _k_ against two at _j_, 96 matches
each; D, two players with no round cap, five and seven players, and soak 6. Package C, rule
variants, was declined: the default rules read as solid and are not expected to change
without a very good reason. The batch list is code, `tools/headless/src/soakPlan.ts` — 291
batches, 22,656 matches, about 39 hours of one core and 11 hours on ten workers (matches run 2.8 times slower ten at a time: the twelve cores are six physical ones) — and it,
not the tables below, is what runs.

#### 0. Before the run: the summary tool — done

The harness's `--stats` table has the per-round numbers; who won is the sim's verdict, so
the harness also writes one row a match with `--outcomes FILE` (`MatchOutcome` in
`@bollwerk/analysis`: teams, levels, personalities, how it ended, winners, final scores,
the state hash). The summary is **`tools/headless/src/soakSummary.ts`**, tested on a
hand-made table, reading both and writing, a line a group then a block each:

| Measure                    | From the rows                                                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| How matches end            | the last round's rows: one player left (elimination), at the cap on points, a draw                                       |
| Winner's margin            | final score of the winner against the runner-up, as a share of the winner's; median, and the share of matches under 10%  |
| Lead changes after round 5 | the leader by score after each resolution from round 5 on, counting changes; and how often the leader after round 5 wins |
| Lives spent                | rounds a player failed to seal (`enclosedCastles` 0); mean per player, and the share who spent at least one              |
| Failed seals               | failed player-rounds over all player-rounds                                                                              |
| Knockouts                  | players `eliminated` by the end; per match, and the round each happened in                                               |
| Wins by level              | in mixed tables, each level's share of wins against its fair share                                                       |
| Wins by trait              | each personality value's share of wins (risk, targeting, cannon space) against its fair share                            |
| Wins by island             | each player id's share — in the harness player p is island p + 1 — against 1 / players                                   |
| Ties                       | matches with a shared win                                                                                                |

Team tables (2v2) score and rank by team, as the game does; a shared win is split between
its winners; a share beside a fair one is starred beyond two standard errors. The ladder and
the pairings are laid out as one matrix: the odd seat's share of wins, a third being even.
`npm run soak -- --summarise FILE...` summarises any stats tables, recordings' included.

#### 1. Where the output goes

Every run writes under **`soaks/<date>/`** at the repository root, which is git-ignored —
soak output is data, as recordings are, and is summarised into the plan rather than
committed. One set of files a chunk of 16 matches — `<batch>.<nnn>.csv`, `.outcomes.csv`,
`.log` — and `run.json` (the commit), `progress.txt`, `problems.txt` if anything failed, and
at the end **`summary.txt`**, the one file to read. The `recordings/` folder is only read.

#### 2. The batches

Personalities are always **`dealt`**, from the seed by the bag, as a real match deals them.
Every batch has its own range of seeds (`--seed` is the first; match _i_ uses seed + _i_), so
no two batches play the same map. The harness puts player p on island p + 1 without the
seat shuffle a real match does, so **mixed tables rotate their level lists** across three
sub-batches, and no level sits on one island.

`H` below is `npm start -w @bollwerk/headless --`.

##### Soak 1 — how good the points game is (PLAN 11.2)

| Batch       | Command                                                                                                             | Matches |
| ----------- | ------------------------------------------------------------------------------------------------------------------- | ------- |
| s1-3p-L5    | `H --players 3 --level 5 --personality dealt --matches 96 --seed 1000 --stats soaks/<date>/s1-3p-L5.csv`            | 96      |
| s1-4p-L5    | `H --players 4 --level 5 --personality dealt --matches 96 --seed 2000 --stats soaks/<date>/s1-4p-L5.csv`            | 96      |
| s1-2v2-L5   | `H --players 4 --teams 2 --level 5 --personality dealt --matches 96 --seed 3000 --stats soaks/<date>/s1-2v2-L5.csv` | 96      |
| s1-3p-L8    | `H --players 3 --level 8 --personality dealt --matches 48 --seed 4000 --stats soaks/<date>/s1-3p-L8.csv`            | 48      |
| s1-mix356-a | `H --players 3 --level 3,5,6 --personality dealt --matches 32 --seed 5000 --stats soaks/<date>/s1-mix356-a.csv`     | 32      |
| s1-mix356-b | `H --players 3 --level 5,6,3 --personality dealt --matches 32 --seed 5100 --stats soaks/<date>/s1-mix356-b.csv`     | 32      |
| s1-mix356-c | `H --players 3 --level 6,3,5 --personality dealt --matches 32 --seed 5200 --stats soaks/<date>/s1-mix356-c.csv`     | 32      |

The mixed table, Levels 3, 5 and 6, is the kind the user plays against.

##### Soak 2 — the skill ladder (PLAN 11.4, 11.13)

One bot at Level _k_ against two at Level 5, for _k_ from 1 to 10, 48 matches each, the odd
level rotated through all three seats, 16 matches a seat:

```bash
for k in 1 2 3 4 5 6 7 8 9 10; do
  H --players 3 --level $k,5,5 --personality dealt --matches 16 --seed $((6000 + k*100))      --stats soaks/<date>/s2-L$k-a.csv
  H --players 3 --level 5,$k,5 --personality dealt --matches 16 --seed $((6000 + k*100 + 20)) --stats soaks/<date>/s2-L$k-b.csv
  H --players 3 --level 5,5,$k --personality dealt --matches 16 --seed $((6000 + k*100 + 40)) --stats soaks/<date>/s2-L$k-c.csv
done
```

480 matches. Level 5 against two Level 5 is the control: about a third of the wins.

##### Soak 3 — personalities

No runs of its own: each trait value's share of wins, read from soak 1's Level 5 tables
(288 matches, about 860 bot seats), against its fair share. The guardrail of the bot work
(ARCHIVE 11zb) is that no personality decides a match on its own.

##### Soak 4 — two players (PLAN 11.3)

| Batch      | Command                                                                                                      | Matches |
| ---------- | ------------------------------------------------------------------------------------------------------------ | ------- |
| s4-2p-L5   | `H --players 2 --level 5 --personality dealt --matches 96 --seed 8000 --stats soaks/<date>/s4-2p-L5.csv`     | 96      |
| s4-2p-36-a | `H --players 2 --level 3,6 --personality dealt --matches 48 --seed 8200 --stats soaks/<date>/s4-2p-36-a.csv` | 48      |
| s4-2p-36-b | `H --players 2 --level 6,3 --personality dealt --matches 48 --seed 8300 --stats soaks/<date>/s4-2p-36-b.csv` | 48      |

Beyond soak 1's measures: rounds played, matches that never end (the old fear of 11.3),
and room for guns (`cannonRoom`), whose 0.7 at two players was the worst figure in the plan.

##### Soak 5 — position bias (PLAN 11.4)

| Batch | Command                                                                                               | Matches |
| ----- | ----------------------------------------------------------------------------------------------------- | ------- |
| s5-4p | `H --players 4 --level 5 --personality dealt --matches 96 --seed 9000 --stats soaks/<date>/s5-4p.csv` | 96      |
| s5-6p | `H --players 6 --level 5 --personality dealt --matches 96 --seed 9200 --stats soaks/<date>/s5-6p.csv` | 96      |
| s5-8p | `H --players 8 --level 5 --personality dealt --matches 96 --seed 9400 --stats soaks/<date>/s5-8p.csv` | 96      |

Wins by island against 1 / players. With every seat the same level and personalities
dealt, an island winning clearly more than its share — beyond about two standard errors —
is the map, not the bots. 4p can reuse soak 1's s1-4p-L5 as a second sample.

##### Soak 6 — the user's recorded games

```bash
H --replay recordings/ --stats soaks/<date>/s6-human.csv
```

Every complete recording, re-measured against the current code (each header names the
commit that made it; a replay that diverges says so, and those rows are set aside). The
person's failed seals, pieces placed, territory and damage against the bots' at the same
tables. A few games only: read as colour, not as a sample.

#### 3. Running it

The runner is **`npm run soak`** (`tools/headless/src/soak.ts`), from the repository root.
It runs the plan's chunks, the dearest first, in a pool of harness processes at
below-normal priority — all cores but two by default — and writes the summary at the end.
A chunk's files are written under a temporary name and renamed when its process ends, so a
chunk with files is complete, and **the same command after any stop carries on** where it
was. It refuses a tree with uncommitted changes, and a folder begun at another commit.

```bash
npm run soak                       # all of it, into soaks/<today>/
npm run soak -- --out soaks/<date>   # resume that folder, after a restart
npm run soak -- --list             # the plan and its cost, running nothing
npm run soak -- --trial            # every batch at two matches, into soaks/trial-<today>/
npm run soak -- --only s1,s4       # batches whose names start so
npm run soak -- --summary --out soaks/<date>   # remake summary.txt from what is there
```

Nothing else should be built or tested on the machine while it runs, and **no code may
change under it**: a soak reads the working tree as it runs, so a commit mid-run mixes two
versions of the bots. The machine must not sleep, and Windows Update should be paused for
the run; a restart costs only the chunks in flight, once the command is started again.

#### 4. Reading it, and what happens next

In the next interactive session after the run:

1. **The summary is read together** and written into `PLAN.md`: 11.2 gains the points-game
   figures for each table, 11.3 the two-player ones, 11.4 the ladder and position bias,
   11.13 what became of its loose ends (Levels 6 and 7, Levels 1 and 2, max cannons'
   forfeits, Level 8's knockouts). Numbers with their sample sizes, and the margin of
   error where a share is compared with a fair share (96 matches is about ±10 points, 48
   about ±14).
2. **What the user's games say** (soak 6) beside the bots'.
3. **Anything that looks out of line is a question, not a change**: written into the plan
   with the evidence, decided with the user, and only then built — measured before and
   after with the same seeds (CLAUDE.md, before-and-after soaks).
4. Once settled, the figures move into `ARCHIVE.md` as the baseline of M7.

##### What would count as out of line

Guides for the reading, not targets to tune to:

- **Matches**: nearly all decided on points at the cap (the 2026-10-01 goal); a knockout now
  and then, hardly ever in rounds 1–2; most players spending at least one life.
- **Closeness**: a good share of matches won by under 10%, and the lead changing after
  round 5 in a fair share of them — a match whose leader after round 5 almost always wins
  is decided too early.
- **The ladder**: each level winning at least as often as the one below, with Level 5 near
  a third against two Level 5s; a level that does not climb is a loose end (11.13).
- **Personalities**: no trait value far outside its fair share (beyond about two standard
  errors).
- **Islands**: none clearly favoured at 4, 6 or 8 players.
- **Two players**: every match ending, and room for guns not back at the old 0.7.

## 12i. Square bases under every gun (2026-10-05)

Test players found the round guns of several styles hard to read while building: a player
building round a gun judges what its 2x2 footprint takes up, and a circle hides the corners,
where the square guns of Minimal and Toy bricks were clear. Every gun now stands on a plain
square filling its footprint, a hair in from the edge so neighbours part, in the owner's
darker shade and outlined in their colour (`cannonBase` in `render/cannonBase.ts`): under the
round guns of Opera, Cyberpunk, Stained glass, Chocolate and Halloween, and the stands of
Sakura and Oktoberfest, which were not round but showed no footprint either; Blueprint's an
outline in the owner's ink, Parchment's tinted paper. Medieval's and Night's gun pits are
sprites, so their square is a stone slab in the pit's sprite, tinted per player with the
rest. Simple on purpose, the user's wish: the gun on it is the style's; the base only says
where it stands and whose it is. Checked in screenshots of every style's build phase.

## 12j. Opening the host's port by UPnP (PLAN 11.21, 2026-10-05)

A host can let friends outside the house join without forwarding a port by hand, where the
router allows it. Decided with the user before building: **off by default** — it opens a
port to the whole internet, which a game among friends at home does not need — so the
desktop app has a switch, **Open to the internet**, remembered once set (`settings.json` in
the app's data folder), and `npm start -- --upnp` asks from the command line; the image
never does, and nothing in it passes the flag. That also settled the plan's contradiction:
it wanted UPnP off in the image through `server.default.json`, which the image ships, while
the environment may say only where to listen. The config holds only the lease
(`server.upnp.leaseSeconds`, an hour) and how long to look for a router.

**How** (`packages/server/src/upnp.ts`): `@achingbrain/nat-port-mapper`, pure JavaScript
and maintained, finds the first IPv4 internet gateway answering UPnP IGD within six seconds,
asks it for its outside address first — a private or carrier-grade one (100.64.0.0/10:
DS-Lite cable, some fibre and mobile) means **no mapping can help**, and the host is told so
rather than shown an address nobody can reach — then maps the same port from this machine's
address on the router's network, with a lease the library renews. The mapping is removed
before the server stops (bounded at two seconds, so a silent router cannot hold up a stop)
and lapses by itself if the process dies. A request the host has withdrawn meanwhile is
dropped. NAT-PMP and PCP, which the plan named for routers without UPnP, were left out: the
library needs the default gateway's address for them, and the routers common here — the
FRITZ!Box above all — speak UPnP IGD. A public IPv6 address of the machine is mentioned too,
"if the router lets them": many routers' firewalls do not by default.

**Saying what happened**: the desktop window under the switch — the public address with a
Copy button, or that the router did not answer (UPnP off or unsupported: forward by hand),
refused (with its reason), or that the line has no public address (a VPN such as Tailscale
helps) — and the console for `npm start`. **The lobby** shows the link for friends outside,
`http://<public address>:<port>/?join=<code>`, under the room code with its own Copy: the
`room` message carries the server's public address while the port is open (`internet`,
**protocol 16**), and every open lobby is told again when it comes or goes.

**Bundling**: `@achingbrain/ssdp`, beneath the library, reads its own `package.json` at run
time to sign its messages, which no bundle resolves — the bundled server died on start. A
small esbuild plugin (`packages/server/bundling.js`, shared with the desktop app's build)
writes the name and version into that code as it is bundled, and fails the build if the
library stops reading it that way.

**Tested** against a fake router (mapping, refusal, no router, no public address, a request
withdrawn mid-search, the lobby's address arriving and leaving), and the window drawn in its
states in both languages. **Not tested on a real router**: this machine cannot reach the
user's; the user tries it at home, from a phone on mobile data.

### The plan's section, as it stood

### Formerly PLAN 11.21 Opening the host's port by UPnP — agreed 2026-10-03, not started

**The goal**: a person hosting from the desktop app or `npm start` is reachable from the
internet without forwarding port 8080 by hand — **where the router allows it**, which is
not everywhere, and saying plainly when it did not work. A hosted public server would solve
it for everyone but costs money every month, which a fan project without a budget does not
spend (decided 2026-10-03, §12).

**How**: as the server starts, ask the router for a mapping of the game's port — UPnP IGD,
and NAT-PMP / PCP for routers that speak those instead — with a lease of about an hour,
renewed while running and removed as the server stops; a lease that expires on its own
covers a crash. A small pure-JavaScript library rather than a native one, so it works in
Electron and Node alike; to be evaluated first (`@achingbrain/nat-port-mapper` is a
candidate). Only the one port, only while the server runs.

**Saying what happened**, in the server window and the console where the addresses are
printed today (`addresses.ts`): "Reachable from the internet at 203.0.113.7:8080"; or "The
router did not open the port (UPnP is off, or not supported) — forward 8080 by hand"; or
**"This connection has no public address"** when the address the router reports is itself
private or carrier-grade (100.64.0.0/10) — common in Germany on cable (DS-Lite) and some
fibre and mobile lines, where no router setting can help. A public IPv6 address, where
there is one, is listed too: guests with IPv6 can reach it directly.

**Configuration**: `server.upnp.enabled` in `config/server.default.json` — on for the
desktop app and `npm start`, off in the Docker image, which is deployed behind its own
networking.

**Testing**: the mapping logic against a fake gateway in unit tests; the real thing only on
the user's router, which this machine cannot reach. About one session.

**Not part of it**: relays, tunnels or a public lobby server, which need a machine on the
internet (§12).

## 12k. The piece schedule's rewind is settled (2026-10-05)

PLAN 11.4's last item was measuring `resetPieceScheduleOnContinue` against the alternative,
since only "on" had ever run. The user's decision: the rewind is absolutely needed, a player
coming back from a continue must get the early pieces again, and there is nothing to learn
from turning it off. The item is dropped, and with it 11.4; position bias and the full
ladder, its other two items, were measured by the weekend soak (12h).

## 12l. Office, a fourteenth style (2026-10-05)

The user's idea: something weird and funny, "Office". Pitched and agreed before building: an
open-plan office at war with itself, every department taking it deadly seriously, built of
office life where the other styles are built of a material. Decided with the user:
**cubicle partitions** for the walls, over stacked reams of copier paper or filing cabinets;
**photocopiers throwing paper planes** for the guns, over staplers firing paper balls; and
**silly** rather than dry, with the little people and jokes of the pitch kept — the
gossips at the water cooler, the colleague racing past on an office chair, the jammed
printer, the ringing phones.

What carries meaning: **sealed is the office working** (`FlagHoist`) — screen on with its
chart climbing, lamp lit, coffee steaming — and a breach puts a sad face on the screen;
**sealed ground is booked**, the owner's carpet tiles inside floor tape; **a silenced gun has
"out of order" taped on**. Changed from the pitch while building: the booked ground's tape is
striped in the owner's colour and white rather than yellow, and the big timer's liquid
crystal is dark on a pale green rather than amber — yellow and amber on the board would read
as the amber player's — and the pails under the leaks are grey for the same reason with
azure. The name stickers carry no "HELLO my name is": a text drawn by the stylesheet would
escape the locale files. The finish gained `memo`, sticky notes and paper clips, and
`necktie`, the winners' flag; the paper plane is `drawPlane` in `seaLife.ts`, shared by the
shots, the planes come down on the carpet and the sea life.

Drawn cheaply from the start (CLAUDE.md, drawing a style cheaply): partitions, offices and
booked ground by island (`IslandParts`), the copiers and planes as stamps turned and placed,
the coffee rings on a change, the shreds of a snowy match as stamps, the popcorn haze as
`Discs`. At eight players in combat, headless Chrome on this machine: 60 fps, render 0.8 ms
and 4,900 vertices rebuilt a frame, against Opera's 1.65 ms and 13,900 in the same run.

Seen in screenshots building, in combat at two, three and eight players, in the final round
with its tubes, at game over with the neckties, in a rainy and a foggy match, with the
printer-paper banner mid-wipe, the name stickers after a resolution, and the menu's title on
sticky notes. What the first look changed: the robot vacuums' bumpers, drawn as arcs with no
`moveTo`, carried on from the last path across the whole screen in long thin lines (an arc
in Pixi starts from wherever the path was); the title's letters, dots of marker, read as
blobs and became joined strokes; memos pinned to one partition in ten were too many, and are
one in sixteen. Anything moving is still to be seen in play (PLAN §11).

## 12m. The bar clear of its rule, written on a change, and the gallery playing (2026-10-05)

Three of six suggestions after Office, chosen by the user; the rest declined — a card on
hovering an island (nobody has time to hover in a game this fast, and the arcade feel wants
information kept minimal), tips on "Preparing the board" (up for a second at most), quick
emotes online, and a preview of the next piece, which would change the balance and give
people more to parse.

**The bar's second line under its rule.** The timer and the round label ran into the rule at
the bar's foot in every skin — unseen under rules of one to three pixels, where it is the
font's empty descent, but under Oktoberfest's lozenges (6 px), Office's tape (8) and Opera's
keyboard (9) the rule was painted over the figures, and the roster's by about three pixels.
Measured in every style at three players in English and eight in German: the phase block is
set at a line height of 1.1, which lifts the clock clear in every skin, and the three thick
rules take less padding at the top (`--hud-pad-top`). Everything in the bar now ends above
its rule.

**The bar written on a change** (PLAN 11.22). It was rebuilt with `innerHTML` and measured
every frame, which had the page restyled, laid out and repainted sixty times a second. The
label is written when its text changes and measured then, and again when the clock gains or
loses a figure; the clock's figures are the timer's text; the time bar's fill is the one
thing set every frame, by its width alone; a change of skin, whose lettering changes the
label's width, measures again. Over 300 frames of a watched build phase the label was
rewritten 7 times where it had been 265.

**The gallery's cards play on hover** (`galleryLive.ts`): the style runs over its still on
the same island, the sea and flags moving and a shot from the first gun every couple of
seconds, at the wall block farthest from it and into the sea by turns (`liveShot`, tested),
so each style's hit and splash are seen. One renderer for the gallery, made at the first
hover, its looks swapped by `Scene.replaceLooks` as the pointer moves — a quick sweep shows
only where it stops — drawing only while a card is hovered, destroyed with the gallery and
never with `destroy(true)`; nothing under reduced motion. Checked over the menu and over a
running match from the pause menu, which drew on unharmed.

## 12n. The test session of 2026-10-05: everything visual checked, 11.22 closed

The user and testers checked everything visual in a session of their own: **Office** ("very
cool", ARCHIVE 12l), **the stutter as the looks swap is gone** (PLAN 11.22 below), **the
German texts** in play and in the desktop window, **the square gun bases** in every style
(ARCHIVE 12i), and every style in motion from the plan's list of things to check in play.
Rendering performance, PLAN 11.22, is closed with it; its one item left, bots of one level
planning on the same ticks, is behaviour rather than drawing and stays in the plan as a
session of its own with a soak before and after. Its other ideas — the banner's HTML,
bringing the hidden look up to date during the pause before a banner, and Pixi's texture
GC — were not needed: the stutter they would have answered is gone.

### The list of things to check in play, as it stood

**To check in play**, since a still frame cannot show them: a knocked-out player's own
roster card looked cut off at its right edge in a screenshot (2026-10-02, the user to test);
Stained glass's shards, glints, fish and ship; the music and sounds sliders by ear; and
Chocolate in motion (ARCHIVE 11zy) — the river's current and the fall, the shine on the
walls, the fountains starting and stopping, a square snapping off, the sweep's melting, the
mould poured and wobbling, and whether the swirls cost frame rate at eight players; and
Halloween in motion (ARCHIVE 12a) — the fog, the bubbles, the freed ghosts, the lanterns
lit and put out, the candles, the cauldrons, the witching hour's eyes, and the frame rate
at eight players with the fog over everything; Sakura in motion (ARCHIVE 12d) — the crests
curling and breaking, the petals and the turn to maple leaves, the carp swimming and hanging
limp, the clouds a hit throws up, the rain's streaks, and the frame rate at eight players;
Oktoberfest in motion (ARCHIVE 12e) — the bubbles, the Ferris wheel, the Maß filling and
being drunk dry, pretzels spinning, bottles flying, the deposit's coin, the band's notes,
the Weißwurst; Opera in motion (ARCHIVE 12f) — the staves swelling and their notes riding,
the conductor's beat and its hurry, the houses playing and falling silent, the horns, the
sour notes, chords and glissandos, the finale's spotlights; Office in motion (ARCHIVE 12l) —
the copiers turning and flashing, the planes' flight and their crashes on the carpet, the
sheets fluttering out of a hit, the shredder, the flat-packs, the marching ants, the offices
working and their sad faces, the cooler's gossips, the deadline's tubes and ringing phones,
the robot vacuums and the chair racer, and the weather's shreds, drips and haze; whether one gallery for both looks reads
clearly, or two would (ARCHIVE 12b); and the larger roster figures and team tags in a
real team match (ARCHIVE 12c).

### Formerly PLAN 11.22 Rendering performance — agreed 2026-10-04, first in the next session

**The problem, the user's report (2026-10-04)**: serious stutter, worst in the newest styles,
Oktoberfest and Opera, even on a fast gaming PC with a good GPU. It is getting in the way of
play, so it comes before everything else. **The user's condition: keep every effect** — make
it cheaper, do not take it away.

**Why, as far as reading the code tells (not yet measured)**: Pixi draws with WebGL, so the
GPU is used, but the styles drawn from shapes **clear and rebuild their moving parts every
frame** in `Graphics` objects, and a rebuilt `Graphics` is cut into triangles on the CPU, in
JavaScript, on one thread, before the GPU sees it. The GPU then waits. Hence no help from a
good GPU. The heaviest by construction: Opera's staves (five wavy lines a stave across the
whole sea, a segment every half tile, stroked anew each frame) and the notes riding them;
Oktoberfest's bubbles (up to 260), the Ferris wheel (12 spokes, 24 lights, 8 gondolas), a
Maß on every tent, the pretzels as stroked polylines; then Sakura's crests and petals,
Halloween's fog, Chocolate's swirls, Night's and Cyberpunk's blur under "Glowing". All grow
with the map, so eight players is the worst case, and the renderer draws at up to twice the
screen's density. Only the visible look is redrawn (`Scene.drawEffects`), so the two looks
cost double only during a wipe.

**The principle: build once, then only move.** Moving, rotating, tinting and fading what
is already built is nearly free on the GPU; rebuilding it is what costs.

**Steps**:

1. **Measure first.** A frame-time readout behind `&perf=1`: milliseconds a frame, split
   into the sim, the HUD, and each layer's drawing (terrain's flow, effects, overlay), with
   the worst of the last seconds. Taken by the user on their PC for every style at three and
   eight players — headless Chrome cannot measure time (CLAUDE.md). The figures before every
   change, and after.
2. **Opera's staves**: drawn once, without the breaks at the coasts, and slid sideways each
   frame by their phase (wrapping by a wavelength); the breaks made by a mask of the open sea,
   drawn once with the terrain. The finale's swell as a second, taller set, or a scale. The
   riding notes as sprites of one note drawn once to a texture.
3. **Many small identical things as sprites** of a texture drawn once, tinted and moved:
   bubbles, petals, leaves, snow, rain, the riding and rising notes, coins, bits of debris —
   in a `ParticleContainer` where there are hundreds.
4. **What turns, turned**: the Ferris wheel drawn once and rotated, its gondolas alone
   moved; spinning pretzels and the like as sprites rotated rather than redrawn.
5. **What changes rarely, drawn when it changes**: the Maß on each tent, the houses' lights,
   the conductor's podium and body, the scorches and puddles — in a `Graphics` of their own,
   redrawn on a change of state, not sixty times a second.
6. **What must still be rebuilt, with fewer points**: plain fills for strokes where nobody
   can tell, fewer segments a curve.
7. Then the older styles the same way, in the order the measurements give.

Each step measured before and after with the readout, and checked by eye that nothing looks
different. Opera and Oktoberfest first.

**Progress (2026-10-04)**. The readout is `&perf=1` (`client/src/perf.ts`): milliseconds a
section, frame intervals with percentiles and stutter counts, and the vertices Pixi cut into
triangles again, by `Graphics` (named by layer) and at their worst in one frame — the count
that matters, since Pixi triangulates a changed `Graphics` inside `render`. Headless Chrome
on this machine renders on its real GPU (AMD Renoir, integrated), so it measures too; a
script drove a watched match at eight players, `seed=3&level=8&snapshot=combat&round=3`.
Found and done, in order of effect:

- **`motionReduced()` read storage and built a media query at every call**, and the styles
  call it per particle and per point of a curve: Opera's staves called it 37 000 times a
  frame, 48 ms. Cached (`motion.ts`): Opera 13.5 → 41 fps alone, and every style gains.
- **Walls redrawn whole at every hit**: Oktoberfest's were 200 000 vertices, 126 times in
  30 s — the stutter. `IslandParts` (`render/islandParts.ts`) draws an island to a
  `Graphics` and redraws the one hit: 35 000 at worst. Done in Minimal, Parchment,
  Oktoberfest and Opera.
- **Stamps** (`render/stamps.ts`): a `GraphicsContext` drawn once, shared by many
  `Graphics` that are only moved, turned, scaled and faded. Opera's riding notes, horn coils
  and notes in flight; Oktoberfest's kegs and pretzels (stroked with round joins, 70 000
  vertices a frame).
- **Drawn once, slid**: Opera's staves, masked by the open sea; **drawn on a change**:
  Opera's ink blots, Oktoberfest's Maß, Parchment's ink stains.

The user's figures on their own machine (the same integrated GPU, 2341x1160) confirmed it —
Opera 20.2 → 58.9 fps, frames over 50 ms 201 → 8; Parchment's render 6.3 → 3.4 ms; Minimal
unchanged — and the same was then done in **every style**:

- `IslandParts` for walls in all eleven styles drawn from shapes, and for **sealed ground**
  too (`of: 'territory'`), redrawn some 300 times in 30 s as breaches change it: each island's
  board carries only its own `islandId`, so `dimEliminated` dims an island once. Cyberpunk's
  additive glow is a second layer of parts.
- **`Memos`** for the guns' barrels in seven styles: a `Graphics` a gun, redrawn as it fires
  and kicks and not between. Halloween's brew keeps bubbling every frame, outside the memo.
- **Stamps** for Chocolate's swirls (a step per sixty-fourth of a turn and twentieth of a
  tile in size, since a squashed spiral turned is not the same shape rotated), Sakura's
  crests (per forty-eighth of their rise, mirrored for direction), Halloween's bog bubbles
  (a ring per half pixel of radius, so the line stays one pixel) and fog banks, and
  **Medieval's cloud shadows** — 700 soft discs a frame, 48 000 vertices, most of its cost.
- **Medieval's terrain sprites as a render group of their own** (`tileLayer`): beside the
  sea's crests, redrawn every frame, Pixi gathered and packed all ten thousand again each
  frame. Render 8.7 → 4.5 ms. Making the scene's layers render groups did nothing.
- **The bots' spikes**: in a local match bots think inside the frame, and a plan of their
  walls takes 15 to 50 ms; bots of one level plan on the same ticks (49 apart at level 8),
  so eight made ticks of 80 to 135 ms. `LocalMatch` now spreads a tick's turns over frames,
  8 ms a frame, the rest and the step waiting for the next: the same actions on the same
  ticks, which a test checks against a run with every bot in a frame of its own.

Final, the same 30 s at eight players on this machine, before any of it and now:

| Style         | fps         | frames > 50 ms | render ms  | vertices/frame | worst sim ms |
| ------------- | ----------- | -------------- | ---------- | -------------- | ------------ |
| Minimal       | 59.2 → 59.9 | 3 → 0          | 0.9 → 0.8  | 3k → 2k        | 83 → 22      |
| Medieval      | 34.7 → 58.9 | 37 → 0         | 18.8 → 4.5 | 57k → 9k       | 99 → 26      |
| Night         | 46.8 → 58.3 | 19 → 0         | 12.0 → 5.5 | 17k → 18k      | 100 → 25     |
| Cyberpunk     | 55.5 → 59.7 | 6 → 0          | 5.3 → 3.9  | 28k → 25k      | 90 → 29      |
| Blueprint     | 55.1 → 59.5 | 9 → 1          | 4.9 → 2.9  | 21k → 16k      | 120 → 33     |
| Parchment     | 53.7 → 59.7 | 14 → 0         | 7.7 → 2.5  | 43k → 10k      | 95 → 25      |
| Toy bricks    | 54.4 → 59.6 | 15 → 1         | 4.3 → 2.0  | 22k → 8k       | 90 → 22      |
| Stained glass | 58.1 → 59.9 | 7 → 0          | 3.5 → 1.6  | 22k → 7k       | 87 → 25      |
| Chocolate     | 44.8 → 58.8 | 49 → 1         | 13.7 → 5.8 | 83k → 19k      | 93 → 24      |
| Halloween     | 53.1 → 59.6 | 16 → 0         | 7.8 → 3.4  | 41k → 14k      | 95 → 22      |
| Sakura        | 50.3 → 59.6 | 20 → 0         | 10.3 → 4.0 | 67k → 18k      | 120 → 22     |
| Oktoberfest   | 45.2 → 58.9 | 84 → 4         | 10.0 → 3.7 | 59k → 22k      | 81 → 25      |
| Opera         | 13.5 → 59.5 | 279 → 0        | 14.8 → 3.7 | 78k → 19k      | 130 → 23     |

The screen's 60 Hz caps fps. Still open:

- **The styles in motion, by eye**: stills before and after matched for every style, but
  the stepped stamps — swirls turning, crests rising, bubbles swelling — and the draw order
  moved where a stamp now lies over later effects (Oktoberfest's pretzels and Opera's notes
  over splashes) need a look in play.
- **The server's bots**, partly answered (2026-10-04, second pass): `SealGraph` lays an
  island's flow graph once and cuts it for every set of castles a bot weighs, instead of
  eleven times a `sealOptions`; the cut is the same, edge for edge, and the headless
  matches end on the same hashes (seeds 3–4 at eight players, 11–13 at three). Bot time
  down a third (eight players, two matches: 25.3 → 17.1 s); in one eight-player match the
  worst tick fell 135 → 80 ms and ticks over 50 ms 65 → 14. Tried and dropped: caching
  graphs across a plan's calls (17.1 → 17.0 s) and a reused BFS queue (no change). Spreading
  the server's bots over its event loop would not help the room, which cannot send a tick
  before every bot has thought on it, and online the stall falls in the build phase, where a
  late tick only delays others' pieces. What remains is behaviour: bots of one level planning
  on the same ticks, which staggering would answer, as a design question first.
- **Night and Cyberpunk** took the same tools: Cyberpunk's barrels and their glow as `Memos`
  (25k → 16k a frame, 59.8 fps), Night's torch pools and flames as stamps of one disc in
  their added layers (`Discs`; 17k → 10k), and Medieval's and Night's wall sprites a render
  group of their own (render 5.3 → 4.9 ms in Night, 4.5 → 4.1 in Medieval).

**The stutter as the looks swap (2026-10-05)**, reported by testers as minor. Measured by a
script logging every frame of a watched eight-player match in headless Chrome on this
machine's integrated GPU, with Chrome's tracer for what lay outside the script: outside the
banners not one frame over 17 ms, but the "Fire!" bringing in the combat look cost two
frames of 117–167 ms (Minimal to Opera); "Rebuild" back into Minimal cost nothing. Three
causes, two done:

- **Done: the hidden look redrew its terrain at every wipe.** It was marked stale as a whole,
  and terrain, each style's dearest drawing, changes only with the window. Staleness is now
  by layer (`Scene`). At a later reveal Opera's drawing went 28 → 4 ms and Pixi's render of
  it 68 → 18.5 ms; Medieval's terrain alone had been 42 ms at every banner, and its reveal
  now drops no frame.
- **Done: a look's first reveal** cut all its drawing into triangles and uploaded its
  textures in that frame. `Scene.warmUp` renders the hidden look once offscreen in the
  match's first frame, behind "Preparing the board", and after a change of looks from the
  pause menu. The first "Fire!": Opera 183 → 68 ms, Medieval 117 → 33, Cyberpunk 100 → 65.
- **Left, the user's decision: the banner's own HTML.** Chrome's GPU process rastered the
  new Opera banner and the eight island banners in their Opera dress for 73 ms at one reveal
  (33 ms at the next), and the banner's first layout costs 7–18 ms, part of it fonts used
  for the first time. Putting the banner on a layer of its own (`will-change`) changed
  nothing. Ideas if it matters: reuse each style's banner element rather than making a new
  one, or make it in the pause before it moves.

**Done since (ARCHIVE 12m): the HUD's bar is written only when its text changes** — it was
rebuilt every frame (`innerHTML` of the phase label and the rest, then `offsetWidth`); now
the clock's figures are the timer's text, the time bar's fill only its width, and the label
measured only when it changes. Further ideas from the same reading, not taken up yet:
**bring the hidden look up to date during the pause
before a banner**, a layer a frame, so the reveal has nothing left to draw (Cyberpunk's
structures still take 13 ms then); and **Pixi's GC** unloads a texture unused for 60 s
(`gcMaxUnusedTime`), while the combat look is hidden 50–58 s around a build phase and longer
with a pause — not seen happening, but raising the limit would rule it out.

## 12o. Levels 2–4 and the volume sliders approved in play (2026-10-05)

The user and testers played the lower levels after carelessness began to fade by level
(12h): Levels 2–4 are approved as they are. The music and sounds sliders work as they
should by ear. Both come off the plan's list; UPnP on a real router is the one manual test
left.

## 12p. Bots share their plans, so they no longer plan on the same ticks (2026-10-05)

Left from 11.22 (12n): the stall a room feels when several bots plan at once. **Why they
coincided**: the pieces are dealt by `(seed, round, index)`, the same to every player, so
bots of one level take the same time over each piece, and a replan falls due only on a bot's
placement ticks. Every bot planned on the build phase's first tick, and bots of one level
stayed in step all phase. The room cannot send a tick before its bots have thought, and the
client does not predict, so a person's own piece showed up to two ticks late about every
1.5 s of an online build phase. Measured with a throwaway probe timing every bot's turn
(two matches a table, seeds 3 and 4, this machine; a tick is 33 ms): eight Level 8 bots all
planned together every 40–49 ticks, 40 ms a tick and up to 79, a plan being about 5 ms.

**The fix, the user's choice of two**: a table's bots share **a number of plans a tick**
(`PlanningSlots` in `packages/ai/src/planning.ts`, `ai.plansPerTick`, 2) — a wall's plan, the
spare work planned afresh at each placement once the plan stands, and a castle's choice — and
a bot finding none left waits a tick. Counted in plans, never in time, so a match plays the
same on any machine. Once apart they stay apart, keeping the same pace from different starts.
**The turns go in player order rotated by the round** (`turnOrder`), in the room, the local
match and the harness alike, so the bots that wait as a phase opens are not the same every
round. The other way offered, staggering each bot's first move of a phase, needed nothing
shared but guaranteed nothing once bots fell back in step. A bot made without slots, as in
tests, is never held back.

Build ticks over 33 ms, before and after; worst build tick in brackets:

| Table                  | Before   | After   |
| ---------------------- | -------- | ------- |
| 8 players, Level 8     | 111 (79) | 4 (59)  |
| 8 players, Level 5     | 99 (92)  | 13 (54) |
| 4 players, Level 5     | 33 (47)  | 8 (61)  |
| 8 players, Levels 3–10 | 29 (77)  | 3 (46)  |

Every bot choosing its castle on one tick cost 39–69 ms; now 30–46. One plan a
tick gained nothing over two (eight at Level 8: 4 slow ticks either way). What is left is a
different thing: a single bot's plan of 30 to 55 ms in a build phase's last few seconds (PLAN
§11), and the first salvo of combat, where every bot looks for each opponent's weakest wall
on one tick (one slow tick in two matches).

**No soak**, the user's decision: it does not matter that matches play out differently; the
probe is enough to show the gain. Every hash changed, so recordings made before replay only
against the commit that made them, as ever.

## 12q. Random looks every round, and the leak in every swap of looks (PLAN 11.23, 2026-10-06)

**The idea**, a play tester's: Random drew one style for the whole match. Instead it draws a
new one at every banner that brings its look, repeating none while any is left, and every
banner changes one style for a different one. **Agreed with the user**: the per-round Random
replaces the old one; both looks on Random share one cycle; the pause menu offers Random; short
hitches in the pauses between phases are acceptable; and the menu's title rotates its random
halves too. The user asked for the frame-rate cost first, and would have dropped the idea had
it been substantial.

**Measured first**, by a script in headless Chrome on this machine's integrated GPU, in a
watched eight-player match, swapping the hidden look through every style twice. Play is
untouched — only two looks are ever alive, and the hidden one costs nothing between banners —
but building a look in one frame was 75–295 ms: the theme's `init` 0–2 ms except Medieval and
Night, 160–180 ms (their generated atlas); terrain 8–80 ms; territory and structures 2–45 ms;
the warm-up 35–135 ms. After the warm-up a banner's reveal cost 3–25 ms, as before. All
fourteen looks built up front took 1.9 s and **+437 MB** of heap: not that way.

**A leak in every swap, already there** (the pause menu's Looks had it): forcing the
collector, the heap grew about 13 MB a swap, 50 → 585 MB over 42. Two causes, both Pixi's:

- **`destroy({ children: true })` hands its options down, and a `Graphics` destroyed with any
  options keeps its own context**, still registered with the renderer, geometry and all: 255
  contexts a pass through the styles. `release` (`render/release.ts`) destroys each one bare;
  every `destroy({ children: true })` in the renderer uses it. Contexts held steady at 51.
- **`BigPool` keeps what it is given back, with its last batcher's buffers** — several
  megabytes each, and a look's drawing is larger than the next's reuse: still about 45 MB a
  pass. `Scene.drop` empties it after throwing a look away; only free items go. Six passes then
  stayed between 76 and 175 MB, wherever the collector happened to be.
- And Medieval's and Night's frames share an atlas none of them owned, left uploaded: two
  textures a pass, now destroyed with the theme.

**Built** (`looks.ts`, `render/scene.ts`, `decor.ts`, `main.ts`):

- **`LookRotation`**: the looks come on screen as building, combat at "Fire!", building at
  "Rebuild" and so on, and are drawn in that order. One random: every style but the other
  look's, shuffled, a cycle at a time. Both: one shuffled cycle of all fourteen drawn by turns,
  seven rounds a cycle. A new cycle keeps the styles last on screen to its end: drawn anywhere,
  the first watched match brought the combat look back in Parchment straight after Parchment.
  The page's own `Math.random`, since no look reaches the sim, the server or a recording.
- **`Scene.prepare`** makes a look hidden, in a slot of its own kept up to date like the
  others, a frame's share (`SHARE_MS`, 8 ms) at a time: the theme — Medieval's and Night's atlas
  drawn a sprite at a time between calls to `pace` (`buildAtlasPaced`) — each board layer, and
  a first render of each thing in them, one at a time. **`promote`** puts it in place once the
  look it replaces is out of sight; until then the old one shows again, so a look not ready in
  time costs only the change. After each resolution the client prepares the combat look "Fire!"
  will bring and the build look of the "Rebuild" after it; the first round's build look is
  made at the start, behind "Preparing the board".
- **The pause menu** offers Random, and a change starts a new rotation; **the title**
  (`SplitTitle.use`, `titleTurn`) gives a random half its next style while it is out of sight in
  the sweep — the combat half as the line leaves the word, the build half once the combat banner
  has crossed — which is when a banner on the board would. Random's card and the menu's row say
  "A new style every round" on hover.

**After**, a watched eight-player match at double speed with both looks random: the looks
followed one cycle of fourteen, then a new one. Building a look is spread over about a third of
a second after each resolution; Medieval and Night now take half a second with no frame over
67 ms, where one frame of 270 ms was. The frames left long: 100–133 ms at a resolution, which
fixed looks show too (133 ms), and up to 133 ms when one first render cannot be split (Sakura's
terrain, 113 ms); and **each banner's first frame is now 67–100 ms**, where fixed looks pay that
only once, since every banner brings a style seen for the first time — about 25 ms of it the
board brought up to date, the rest, as in 12n, the banner's restyled HTML rastered for the
first time. With the pause menu, Office for building and combat switched to Random, the combat
look went through eight styles, never Office, and the choice was saved.

**Checked in play** by the user and testers (2026-10-06): the rotation works, the hitches are
barely noticeable, and the title reads very well. PLAN 11.23 closed.

## 12r. Cyberpunk under "Glowing": sharp cores, and the blur at half resolution (2026-10-06)

**Reported by testers**: under Glowing, Cyberpunk's banners stuttered at the phase changes and
combat dropped frames badly, with fixed looks as well as random ones. Night, the other bloomed
style, did not.

**Why**: Cyberpunk's glow was five layers, each spanning the board and each under its own
`BlurFilter` (strength 5, quality 2): a texture the size of the screen and four passes over it
apiece, about 2 ms of GPU each whatever was in it. Night has two. Measured with the match
paused at eight players, 1600x900, on this machine's integrated GPU, the variants switched live
and alternated three times: Standard 57 fps and 6.6 ms of GPU a frame, Glowing 39.5 fps and
15.1 ms. The cost grows with the screen's pixels, so the user's 2341x1160 paid nearly twice
that. Half resolution brought it to 8.5 ms; one blur alone cost 1–3 ms, whichever.

**And a fault the pictures showed**: the glow layers held the sharp cores as well as the glow —
the shots' white-hot heads and inner lines, the castles' cores, muzzle flashes, the power-down
rings, the holograms' flags, impact rings and glitch bars, arcs, fade outlines, sparks, and the
lit grid of sealed ground. Unbloomed, an added layer draws them sharp; bloomed, the blur took
them too, and shots flew as coloured smudges with the cores put out.

**Done, the user's approval of both**: the cores are drawn in `effectCore`, added like the glow
but never bloomed, above it; the grid of sealed ground is a layer of its own, added and never
bloomed, which leaves its glow layer empty, so four blurs rather than five; and the four run at
half resolution, which looked nearly alike side by side. Measured the same way: GPU 7.9 ms a
frame under Standard, 14.6 under Glowing before, 9.7 now — the blur's own cost 6.7 → 1.8 ms;
46.7 fps against 40.9, Standard 54.2 in that run. Under Glowing a shot's coloured trail and halo
are glow alone, so they read as a soft haze of the owner's colour round a sharp white head.

**Checked in play** by the user (2026-10-06): it looks very good and runs stable.

## 12s. A slow plan late in a build phase, and v0.7.0 (2026-10-06)

**The problem** (ARCHIVE 12p): with bots sharing their plans, the slow ticks left at eight
players were one bot's plan of 30 to 55 ms in a build phase's last seconds, against about 5 ms.
**Why**, from a throwaway probe timing every `decide()` in two matches of eight Level 5 bots
(seeds 3 and 4): 17 plans of 2046 over 25 ms, up to 104 — all with nothing sealed, under 2.5 s
left and a budget of 0.1–1.1 pieces, each three searches of about 10 ms that could not succeed:
`widestAffordable` for two castles at every room radius, `reseal`'s `widestAffordable` for one
castle keeping the guns, and `reseal`'s `sealOptions` at every radius, for its last resort.

**The fix, exact**: a wall that must enclose more — more castles, the guns, a band of room — is
never cheaper than one enclosing less, since any wall round the larger set also cuts off the
smaller. So `reseal`'s gun-keeping search is gone, which could never succeed: `decide` calls it
only once the tightest gun-keeping wall, its radius 0, is past the budget. And the two-castle
search runs only when the cheapest pair at no room fits. Tried first as a probe: no plan over
25 ms, the worst in a phase's last 3 s 15 ms. **Play is unchanged**: nine matches — eight at
Level 5, three at Level 8, four of mixed levels, six with personalities dealt — end on the same
hashes before and after, and whole matches run 5–9% faster.

**v0.7.0** was released the same day: random looks every round (12q), Cyberpunk's glow (12r)
and this.

## 12t. A piece in the corner for every style (PLAN 11.24, 2026-10-06)

Testers liked the piece seven styles stand in the sea's bottom-right corner — Parchment's
compass rose, Chocolate's chocolate fall, Halloween's moon, Sakura's Fuji, Oktoberfest's Ferris
wheel, Opera's conductor, Office's water cooler — so the other seven were given one, each
chosen by the user from two proposals: **Minimal** a signal buoy (Minimal kept, since players
choose it for its plainness: not only the style to debug against); **Medieval** a windmill;
**Night** a fishing boat with swaying lanterns; **Cyberpunk** a holographic billboard;
**Blueprint** the drawing's title block; **Toy bricks** a crane on a barge; **Stained glass**
an hourglass.

**Shared**: `corner.ts` — `cornerSpot`, the spot every piece stands on, and `pressing`, a
phase's last five seconds or overtime, when they hurry as the conductor does; every sea life
hides what passes behind the piece (`behindCorner` in `ocean.ts`). Each piece's timings are in
its style's config.

**How each was drawn**: the buoy, the crane and the hourglass are shapes redrawn each frame in
a `Graphics` of their own in the terrain layer, under everything, as the cooler is; the
windmill and the boat are pixel art on a grid of 40 by 40, each art pixel as many screen
pixels as the spot allows, the sails plotted a pixel at a time so they stay pixel art as they
turn, and in the terrain layer so the day's tint and the clouds pass over them. The boat's
light on the water is drawn under its hull in its own layer: with the torches' pools, which
lie over the terrain, it covered the hull as two brown discs. The billboard is drawn sharp in
`effectCore` and glows in `effectGlow` (12r). The title block is the first text on the board:
Pixi `Text`, rastered only when the words change, so the sheet's number and the "FINAL" stamp
are in the reader's language (`plan.sheet`, `plan.final`); a word too long for its cell is
lettered smaller. Corrected by looking: the buoy and the crane made a third larger than their
square, which their slender shapes do not fill; the billboard's cube tipped further and turned
a little, since face on it read as an 8 beside the big timer; the title block wider than its
square and its stamp larger; the boat's hull edged in moonlight, lost in the dark sea before.

**Measured** in a paused eight-player match, each piece on and off by turns three times: frame
rates 54–60 either way, render time within 0.6 ms; drawing a piece 0.1–0.3 ms a frame.

**Checked in play** by the user and testers (2026-10-06), every style: the new pieces are great. Released as **v0.8.0** the same day.

## 12u. Under the sea, a fifteenth style (2026-10-06)

The user's idea: "Under the sea" / "Unter dem Meer". Pitched and agreed before building: the map
turned upside down, **each island a sunlit reef plateau on the seabed and the sea round it the
deep**, so land and sea still tell apart at a glance — bright sand against the dark. Chosen by the
user from the pitch: **a colourful living reef** over a sunken Atlantis (which would have stood
too near Medieval); **coral blocks** for the walls, over clam shells or barnacled stone; **shell
palaces** for the castles, with the giant clam opening on its pearl as the sealed sign, as
pitched; **pufferfish** for the guns, over an octopus or a ship's cannon; and **a shipwreck with
an octopus** for the corner piece, over a diver in a brass helmet. Named for the place, never the
film the phrase is a song from.

What carries meaning: **sealed is the clam open on its glowing pearl** (`FlagHoist`), a breach
shutting it; **sealed ground is a meadow of seagrass** in the owner's colour; **a silenced gun is
a pufferfish deflated and limp**, and a firing one puffs up round; **a hit frees the little fish
living in the coral**; a player who is out has their coral bleached. Kept off the board: any
colour a player has — the octopus is taupe rather than a real one's red or orange, the light
white, the sea life silver and slate — and coral and urchins in the scenery, since they are the
walls and the shots. The finish gained `bubbles`, bubbles and little fish in the winners'
colours, and `trident`, a pennant under a bronze trident. The fish, bubble, urchin, pufferfish,
clam and conch are `reef.ts`, shared by the theme, its sea life and the finish.

**Drawn cheaply**, and measured to it. The caustics are two sets of wavy lines drawn once with the
terrain and only slid, each its own way, through a mask of the land, as Opera's staves are; the
pufferfish and urchins are stamps, every small bubble a stamp of one bubble, the clams a `Memos`
each, redrawn only while one opens or shuts. The first version, in headless Chrome on this
machine (SwiftShader) in combat at eight players, rebuilt 140 000 vertices a frame against
Office's 36 000 in the same conditions: a wall redrawn at a hit was 21 000 vertices an island
against Office's 8 000 — curved grooves, discs and round joins on every block — the seagrass
meadow 22 000 against 1 900 for Office's booked ground, round caps on every blade, and the clams
and bubbles redrawn every frame. Drawn in straight strokes and small squares with plain caps and
joins, the clams memoised and the bubbles stamped: 40 000 vertices a frame, a wall at worst
7 600 against Office's 8 500, the meadow out of the list.

Seen in screenshots building, in combat at two, three and eight players, in the final round with
its lures, in rain and fog, at game over with the tridents, and the menu's title. What the first
look changed: rain's rings drew opaque and too large, since a long frame carried one past the end
of its life before it was dropped — its alpha went negative, which Pixi draws solid — so a ring
past its end is no longer drawn; the depth bands of the deep stepped like stairs, and are discs;
the plankton bloom's discs had hard edges, and are each three, one inside another; the castles
and their clams were too small to read the sealed sign, and were enlarged; the title's bubbles
were lost on the menu's dark sea, and are lit and glowing; the lures read as grey dots and the
manta as a kite.

**Checked in play** by the user (2026-10-06): it looks great.

## 12v. Electric, a sixteenth style (2026-10-06)

The user's idea, and a personal one: they love electricity, lightning and thunderstorms — Tesla
coils, chain lightning, plasma balls, "give me all electric and thunder-themed things". Pitched
and agreed before building: **a storm laboratory**, the analogue force and the apparatus that
tamed it, set apart from Cyberpunk's digital neon, with white lightning the storm's and a
player's colour in an arc meaning it is theirs. Chosen by the user: the laboratory over a purely
natural storm; **a Faraday cage** for the walls, over Leyden jars or insulators on a bus bar;
**plasma globes** for the castles, "as the Tesla towers are cooler as guns"; **Lichtenberg
figures** for sealed ground, over a charged field grid; **Tesla coils firing ball lightning**
for the guns; and **a Jacob's ladder** for the corner piece, over Franklin's kite.

What carries meaning: **sealed is the globe lit**, filaments dancing in the owner's colour
(`FlagHoist`), a breach sputtering it out; **sealed ground is a Lichtenberg figure** glowing out
from the castles (`lichtenberg` in `electric.ts`, seeded so a figure is the same at every
redraw); **a silenced coil is grounded**, a cable slack from its torus, smoking; **a hit chains
through the cage** to the blocks beside it. Kept to a rule PLAN §7 already held, that a flash at
one spot is an impact: the storm's bolts strike only the outer sea, five tiles or more off the
land so no branch swings over an island, and over the board the sky only flickers faintly;
nothing of it under reduced motion. The finish gained `bolts`, forked streaks in the winners'
colours, and `rod`, a bolt-cut pennant on a copper lightning rod sparking at its point. The arcs,
bolts and ball lightning are `spark.ts`, shared by the theme, its sea life and the finish; the
halos go in one added layer, bloomed under "Glowing" at half resolution as Cyberpunk's are.

**Drawn cheaply from the start**, the lesson of Under the sea: walls, sealed ground and coils in
straight strokes with plain caps (the coils, which never turn, drawn with the structures by
island); the globes a `Memos` each, drawn anew only every 70 ms while lit — lightning jumps, it
does not glide — and not at all while dark; ball lightning and rain stamps. In headless Chrome
at eight players in combat: 45 000 vertices a frame against Office's 36 000, a wall redrawn at a
hit about 10 000 at worst against Office's 8 500, render time alike.

Seen in screenshots building, in combat at two, three and eight players, in the final round's
storm, in fog, at game over with the lightning rods, the switchboard banner mid-wipe and the
menu's title. What the first look changed: the cage's thick frames with brass rivets read as
tartan, and are thin, the mesh leading; the mesh in copper made every player's walls one orange
— walls are where ownership is read — and is in the owner's light, copper kept to the faces'
bars; the Lichtenberg figures were too faint under the coils, and are thicker and brighter; the
balls and the rain were too small. A bolt cannot be caught in headless Chrome at all: it draws a
frame about every 700 ms, so a bolt of 380 ms is over before its first frame; it was seen by
stretching its life for one run.

**After the user's first look in play** (2026-10-06): "very cool", and three changes. **The
guns became Tesla towers** built in levels, after the C&C towers the user likes, taken as
inspiration rather than copied: a riveted drum in the owner's colour with lit vents, a brass
collar, three copper rings on a rod and a steel sphere the arcs leap from; a wall redrawn at a
hit rose from about 10 000 vertices at worst to 12 500, accepted. **Sealed ground became the
charged floor** — the pitch's alternative — once the user found the Lichtenberg figures
uninteresting: both were built behind a setting and compared in screenshots and in play, and
the figures, which grew only from the castles, left much of the ground empty and vanished under
the towers; the floor's plates, grid and pulses fill it evenly. The setting and the figures were
removed; the burns a strike leaves on the rock keep their small Lichtenberg figure. **The piece
in hand calmed down**: its pulses jumped a stretch of the wire every 45 ms, about twenty tiles a
second, which the user found hectic and unnerving; they glide at 1.2 tiles a second now, on one
lattice so they run on from stretch to stretch, and the short circuit's arcs change shape about
six times a second rather than every frame.

**Checked in play** by the user (2026-10-06): the calmer piece in hand "much better", the
style "perfect". Released, with Under the sea, as **v0.8.1** the same day.

## 12w. A refactoring, the game unchanged (2026-10-06/07)

Asked by the user for a cleanup session: the code analysed by four read-only agents
(the styles, the client's screens, sim and bots, the server and tools), the findings
checked in the code and offered as a list, approved, and done in work packages one at a
time, each committed with the user's approval. **The rule throughout: the game must not
change.** Every step that touched the simulation or the bots was checked against
headless matches before and after (the same state hashes, eighteen matches over 2 to 8
players and Levels 1 to 10, until protocol 17 changed the hash itself, below), against the recordings in `recordings/` (the same statistics,
byte for byte), and the client in a browser: every style in build and combat at eight
players, watched matches through their banners, a knockout and the game's end, the menu
to a match and back, and online against a rebuilt server, in sync.

**Speed.** Bot planning asked the same questions of one board many times: now one seal
graph a plan, each set of castles cut once and only when asked (`SealPlanner`), what a
turn learns about the board worked out once (`Look`), the piece looked up once a fit
rather than once a spot (`buildRefusal`, `cellsRefusal`), and max-flow, `weakestWall`
and `computeEnclosure` on typed arrays kept between calls, visit order kept wherever it
decides between equals. Profiled first: max-flow was 57% of a bot's time, and stays the
most of it, since what remains is the cuts a plan really needs. **Bot thinking over four
fixed tables 14.7 s -> 9.4 s, the worst single turn 32 -> 24 ms.** In the client:
Medieval and Night made some two hundred sprites a frame and left them to the collector,
and a new shadow `Graphics` at every wall hit, never destroyed — now `SpritePool`s and
one `Graphics` cleared; snow lies on the walls drawn with them, under the clouds'
shadows now; `Intl` formatters are kept (the HUD built twenty and more a frame); the team
tags were read and written in turn, a forced layout a tag a frame; the sealing preview,
the pause button, Halloween's scorches, Oktoberfest's puddles, the outer ocean's
spawner, the menu's titles and the lobby's map were recomputed every frame. Not measured
with `&perf=1`, which wants the user's machine. The server encodes a broadcast once for
every seat and fingerprints the state once a hash tick. **The tests: one file held 98 of
the suite's 103 seconds on one worker; split, 45 s, and `npm run check` runs its four
steps at once, 88 -> 70 s.**

**Structure.** Split where the code divides, functions moved whole: the bot into
`Gunner`, `Builder` and `Siting`; main.ts (2,025 lines) into app, prefs, session, menu,
lobbyFlow and matchScreen; `runSession`'s board as drawn into `BoardEffects`; the HUD's
labels over the board into `BoardLabels` and its summary into `EndScreen`; the sixteen
titles into titles.ts; a room's running match into `MatchRunner`, handed the room's own
random stream so every draw is as before. Seating a table, written four times, is
`dealSeats`; a tick of bot turns, written three times, `takeBotTurns`. The eight styles
since Chocolate extend `ShapeTheme`, which held four methods word for word in each;
`mixed`, `hash`, `GunAims`, `roseSpot`, `seaDepth`, `climax` and `shotProgress` each live
once. Removed as used by nothing but their own tests: the stopgap opponent,
`bestSealPlan`, `upcomingPieceIds`, `legalPiecePlacements`, `parseAscii` and seven grid
helpers. **Not done**: `applyEvents` stays in `runSession` as the coordinator; the
recording writes stay synchronous (a stream would make the statistics replay wait on its
flush); one helper for the three overlays, whose closing differs; `startServer`'s
260-line closure.

**Bugs found along the way, fixed.** A watched local match said "watching" untranslated;
the menu saved the translated default name as if typed, so it stayed English after a
change to German; the sound's mute and volume read storage unguarded and threw where a
browser refuses it (now `storage.ts` for every saved setting). One socket could hold
seats in several rooms, so a room it left was never emptied or closed — refused now
(`in_a_room`). Uploads could add lines to a server's own recording, whose name is its
start and its room's code — only a browser's own now. The headless harness ran its
defaults on a mistyped flag (`--players x` played NaN players); the harness and the soak
now parse strictly (`node:util`). A sloppy bot's "worse fit" was often the placement it
had chosen, a square's four turns or one anchor reached twice ranking second: Levels 1–4
now slip for real, Levels 5 and up play exactly as before, and the soak of the coming bot
work covers it (PLAN §11).

**Protocol 17.** The state hash left out each player's piece schedule, which a continue
rewinds, and a few counters; version 2 adds them after everything version 1 hashes
(`HASH_VERSION`). A recording's format names its version, 1 before and 2 since, each
checked against its own, so every recording still replays exactly. Ten settings no code
read were removed — the coast never counts and only walls are ever damaged, whatever
the ruleset said — and an old header is read without them (`RETIRED_RULESET_KEYS`).
`reconnect.graceMs` promised a seat back "within the grace period" and was never applied:
a dropped player can reclaim their seat for the rest of the match, and PLAN §6 now says
so rather than the limit being enforced. The four recordings of 2026-09-28 fail to parse
as they did before, on fields added since.

## 12x. The testers' play measured, and holes no piece can fill (2026-10-07)

The first two pieces of the bot learning work (13zg, where the tables
are). **Step 1**: every piece of the five recordings that replay exactly, measured against
every wall the player could have been building and, in hindsight, against the wall they
finally sealed (`tools/headless/src/placements.ts`). The testers' pieces that leave the
cheapest seal where it was end in the final wall as often as their repairs (66–67% of
cells) where the bots' are spill and thickening (33–47%); Thomas seals walls a median 30
blocks against a tight repair of 8 and ends a phase worth 214 against L5's 62, taking the
risk with more slack in hand than his repairs. Every failed phase was affordable and ended
1–3 blocks short; a tight repair is safe (~90%) only at about a third of the budget. The
planned `reachableValue` over minimum-cut walls did not tell testers from bots: people's
walls follow the old wall and the coast.

**The unfillable last gaps**: 10 of the bots' 21 failed phases in the recordings ended on
a gap no piece of the bag could fill, against 1 of the testers' 19; in bot soaks a third
of failed rounds, mostly a shot's hole between wall and sea or gun that was unfillable as
the phase opened. Bots now rule such tiles out before each plan (`markUncoverable`,
`coverable` in `ai/src/coverage.ts`), so the wall routes round them from the start. 96
matches a variant at three players: rounds failed 12.8% -> 11.5% at Level 5, 12.4% ->
11.4% at 8, 13.9% -> 11.8% at 3, failures on an unfillable gap halved, points up 2–5%, no
cost in time. A guard in the fit against boxing a planned tile in added nothing and was
dropped. The final code reproduces the measured variant's hashes.

## 12y. Bots widen their walls once sealed (2026-10-07)

Step 2 of the bot learning work (13zg, B, where the tables are), as
adjusted by step 1's findings. **Tried and dropped**: going big while breached for as
long as the tight repair costs at most a share of the budget (a third, measured from the
recordings) — the bail-out held it back in two thirds of breached plans and it changed
nothing measurable; and widening the territory all round once sealed, which asks for a new
perimeter past any phase's budget. **Kept**: once sealed, the bot builds the most valuable
wall it can finish this phase — the standing wall pushed out to take in another castle,
or a stretch of land beside it — if worth 1.1× what it holds, valued as the scoring does.
Castles carry the gain; the reach (0.8 blocks for each cell left) was tuned against a
measured 0.55 that left castles the old ladder would try out of reach. One such bot against
two without, 96 matches a level: 65 wins at Level 5 and at Level 8, fair share 32. Every
bot widening: failed rounds 11.5% -> 11.6% at Level 5 and 11.7% -> 12.7% at 8, points up
5–9%, every match at the cap; the ladder in order, Level 6's edge over 5 smaller (33 of 96
against 12h's 42%). Plans cost 7–21% more on average.

## 12z. A learned fit, and the learning work paused (2026-10-07)

Step 3 of the bot learning work, a first run (13zg, where the tables
are). A bot may lay its piece by a learned score (`fitWeights`, null by default) instead of
the hand-made fit: every legal placement near the plan, the tightest repair, the thickening
targets and the outer skin, weighed by ten features. Trained by the cross-entropy method
(`tools/headless/src/cem.ts`, `fitEval.ts`): ten iterations of sixteen candidates, 24
matches each head to head against two of today's bots at Level 5, seventy minutes. It
learned what step 1 found by hand — a placement finishing the tight repair weighs most,
repair counts more as time runs short. On 96 fresh seeds it about equals the hand-made
fit: relative score +0.19 against today's +0.09 at Level 5 (wins 35 and 32), none at Level
8 (30 and 35). With the ladder choosing the walls, where a piece goes has little left to
give. Paused there by the user's decision, the pipeline kept for later; the next steps —
learning the choice of wall, better training, a straighter objective, levels from a
learned bot — were 13zg §6, dropped on 2026-10-14.

## 12za. Small fixes and new music, and v0.8.2 (2026-10-07)

From the user's list at the end of the bot session. **Electric's title** joins cells that
meet only at a corner when no cell beside both joins them already: the diagonal strokes of
R, K and W ran as loose dots, each with an electrode, and B's and O's corners stood apart;
now every letter is one charged stroke, electrodes only at its ends (checked in a
screenshot). **"You are here"** stood over the island's middle, often on a castle, until a
castle was chosen: it now holds through the opening announcement and three seconds into
the choice, then fades over 0.6 s (`hud.youAreHereMs`, `youAreHereFadeMs`; seen gone nine
seconds in). **The points an island banked** held eight seconds, three of them into the
cannon phase with its clock running: held no longer than the intermission now
(`pointsHoldMs`), the fade timed to it. **Music**: three tracks from Pixabay (Pixabay
Content License, credited to their authors with the links they ask for) — a waltz as the
fourth building track (`music_admin.4.mp3`), a tournament as the second battle track
(`music_battle.2.ogg`, converted from MP3, since a cue's variants share its extension) and
a brass fanfare replacing the victory music; loudness within 1.5 LU of their neighbours,
so the volumes stand. The credits disclaimer, the README and CLAUDE.md now name Pixabay.
Released with the bot work of 12x–12z as **v0.8.2**.

## 12zb. Cartoon, a seventeenth style (2026-10-07)

The user's idea: the "rubber hose" style of the old cartoons, and of modern games drawn like
them — mostly black and white, only the player colours popping out. Pitched and agreed before
building: **a 1930s cartoon reel**, the era's conventions (pie-cut eyes, white gloves, hose
limbs, squash and stretch, one beat for everything) and no studio's characters. Chosen by the
user: **a grey sea** with white land, over a black one; **living castles**, over a circus tent or
a dancing cottage; **cannons with faces**, over gloved hands striking a match or a catapult; **a
dance floor** for sealed ground, over a halftone wash or flowers with faces; **an alarm clock on
legs** for the corner piece, over a gramophone or a sun with a face; **pure black and white**
film, over a warm paper tone, line boil left undecided; named **Cartoon** / **Zeichentrick**
("Inkwell" was too near a studio's series). The style is PLAN §7's Cartoon.

What carries meaning: **colour is ownership** — the walls, the dance floor, the castles and guns,
a bomb's fuse spark and the bricks a hit throws; **sealed is a castle dancing**, unsealed one
fretting, **a breach a castle panicking** for 2.4 s (the shared hoist lowers in 550 ms, gone
before it read), out a castle grey and X-eyed; **a silenced gun sleeps**. A hit's starburst is
the one flash at a spot. The final round's dusk and embers, HTML over every style and orange,
were the one colour on the screen not a player's: under Cartoon's HUD they are the film
darkening and white dust. The shared finish gained `stars` and the flag `glove`; the glove, star,
cloud and pie-cut eye are `toon.ts`, shared by the theme, its sea life and the finish.

**Drawn cheaply from the start.** Walls and the floor in straight strokes by island; the castles,
guns, bombs, puffs, bricks, stars, notes, Zs, wave crests, grain and rain all stamps — a figure's
dance is a stamp's scale, turn and place, so it costs a placing; the waves and the grain are
placed again only at each of the twelve steps a second; the clock a `Memos` redrawn at each step.
In headless Chrome at eight players in combat: about 18 000 vertices a frame against Office's
30 000 measured the same way, one after the other, render time alike (8.6 ms against 8.1); a
wall redrawn at a hit about 4 200 vertices at worst against Office's 9 000.

Seen in screenshots building, in combat at two, three and eight players, in the final round, at
game over with the gloves' pennants, the menu's title, and the banner and stamp set on the page
by hand, since headless Chrome could not be caught mid-wipe. What the first look changed: the
gloves stood off their arms — Pixi's `rotateTransform` turns the translation before it too, so a
shape is turned first and moved after; a vignette of stroked rounded rectangles showed its bands,
and a Pixi radial gradient darkened the whole screen, losing its stops' alpha, so it is a canvas
drawn once and stretched; the castles' gloves were enlarged.

**After the user's look in play** (2026-10-07): "super cool", and one change asked for: **the
trees sway**, leaning one way and then the other on the beat from their foot, the canopy squashing
as it lands, neighbours a little out of step — stamps placed again at each step, the shadow left
in the scenery's drawing; at eight players the cost unchanged within the measurement's noise.
Approved as it stands; line boil not taken up.

**Then the rest of the scenery** (2026-10-07, after the user played it again): only the trees
moved, and the user asked for the other land elements too. Every piece is a stamp now, each look
moving its own way from its foot — daisies and grass swaying further, light on their stems,
toadstools and haystacks bouncing, squashing as they land, rocks only breathing — the shadows left
in the scenery's still drawing. At eight players about 21 800 vertices a frame against 20 300 with
the trees alone, within the measurement's noise.

## 12zc. Christmas, an eighteenth style (2026-10-07)

The user's idea, its design left to us — "be creative, make it unique", no pitch, only the
result. Made to stand apart from the styles already there: Chocolate's sweets, Oktoberfest's
gingerbread, Medieval's snowy weather. **Christmas Eve on snowy islands in a midnight sea**: walls
of wrapped presents, castles Christmas trees, guns snowmen, sealed ground a tartan, a snow globe in
the corner, Santa's sleigh and ice floes on the sea — PLAN §7's Christmas.

What carries meaning: **sealed is the tree lit**, fairy lights and star, a breach sputtering them
out, a bare brown tree for a player who is out; **a silenced gun is a snowman half melted**; the
owner's colour on the presents, the tartan, the baubles and the tree's present, the scarves, the
sparkles a snowball trails and the scraps a hit throws. The lights are warm white, so nothing on
the board is a player's colour but theirs; Santa's coat a wine darker than any player's red. The
shared finish gained `flakes` and the flag `stocking`; the snowflake, stocking and bow are
`yule.ts`.

**Drawn cheaply from the start.** Presents and tartan in straight strokes by island; the trees,
their lights and stars, the snowmen, snowballs, sparkles, scraps, puffs and snow all stamps, the
halos `Discs` in an added layer. At eight players in headless Chrome: about 19 500 vertices a frame
against Office's 30 000, render 6.9 ms against 8.1, a wall redrawn at a hit about 5 000 vertices at
worst against Office's 9 000.

Seen in screenshots building, in combat at two, three and eight players (fog at eight), in the
final round's blizzard, at game over with the stockings, the menu's title, and the banner and
stamp set on the page by hand. What the first look changed: the presents' ribbons ran on from box
to box into a grid, so each box has a dark seam, a narrower ribbon and one in three a bow; a
snowman north of a tree hid its top, so trees and snowmen are stamped in one, nearest last.

**Checked in play** by the user (2026-10-07): "absolutely awesome".

## 12zd. v0.8.3 (2026-10-07)

Released with the two styles of the day, Cartoon (12zb) and Christmas (12zc), eighteen styles in
all; the game, the bots and the protocol (17) unchanged from v0.8.2.

## 12ze. Tournament mode, T1: the core (2026-10-08)

The first work package of tournament mode (docs/TOURNAMENT.md, since retired, its design in 13w; designed with the user the same
day): **`packages/tournament`**, the whole tournament without a screen — pure, deterministic,
no DOM or Node, under the same lint rule as `sim` and `ai`. A save is its settings, the field,
the plan fixed at creation and every finished step; `Progress` replays those into everything
else — the table, the bracket, who is out and when, the next step's matches — so nothing
derived is stored and nothing stored can disagree with it. Rolled results are stored, though,
so retuning the ratings cannot rewrite a saved tournament's history.

- **The schedule is made at creation**: the knockout's round sizes, the league's every matchday
  (its pairings are random, not drawn from the table, so nothing was gained by waiting), the
  losers' bracket's shape, the draw without a league, and the field. Only who meets whom in
  the knockout waits on results.
- **Steps** are the unit of play: the matches played at once, of which the host's team plays at
  most one. `recordMatch` takes the host's placings, rolls the rest of the step, and rolls on
  through every step the host has no part in (byes; the winners' bracket while the host is in
  the losers'), stopping at the host's next match or the end. Every roll draws from a stream
  of its own (`roll:step:match`), and the map (`map:step`) and a tie's coin (`tie:step`) too:
  a test records one match won and lost and finds the rest of the step identical.
- **Seeding at any match sizes** deals seeds to the final's branches in a snake, each branch
  dealing its own likewise — for two-team matches exactly the familiar bracket — and moves
  the archnemesis to the next branch along if it shares the host's.
- **The losers' bracket** is TOURNAMENT §1.5's pool, its rounds' sizes drawn at creation. Rolled
  by the harness, a host who loses in the first round and then wins everything plays 5 to 10
  matches against Medium's 4.

**The cap became hard** (TOURNAMENT §1.3; to be confirmed by the user). The design accepted a
field the minimum match size forced over the cap; measured, eight-team matches in Long made
4,096 teams, 8,192 with a league — 2.4 s to play a step until the table's counting was fixed,
and then still a save of 2 MB, where a browser keeps about 5 MB for everything. Now rounds are
dropped until the field fits, with the cap raised from 64 to 128 so only a minimum of four
teams a match or more loses a round in Long (six in Medium). The largest saves left, a league
over Long in double elimination, are about 55 KB.

**Provisional for T2**: the level ratings, a quick Plackett–Luce fit to the soak's ladder (one
bot against two, ARCHIVE 12h): 1, 3, 4, 7, 58, 79, 117, 155, 279, 414 for Levels 1–10, the
cliff from 4 to 5 plain in them. The name pools, 157 given names and 106 one-word team names
chosen to read alike in most languages; a used-up pool goes round again as "Anna II".

**The headless runner**, `npm start -w @bollwerk/headless -- --tournament`, plays whole
tournaments by rolls, the host as a bot of `--host-level`: one prints the shape and the host's
road, `--count N` how far hosts get. A first look, the host as Level 5 against Levels 3–6:
a short single-elimination of up to eight teams a match won 5% of the time; long double
elimination 0.5–4%. Multi-team matches are hard to win as an average team; whether that is
right for people is for T2's ratings and T8's play.

## 12zf. Tournament mode, T2: ratings, names, and one size a matchday (2026-10-08)

**Linear ratings**, the user's choice: Level _n_ counts _n_ in a quick roll. T1's fit to the
soak's ladder ran from 1 to 414, the cliff from Level 4 to 5 a factor of eight, and the user
would rather a roll felt like a contest than replayed the bots' real gaps. The soak of team
matches T2 planned, to test whether summing the fitted ratings modelled a team, is therefore
not needed. Rolled, a host as Level 5 against Levels 3–6 wins a Medium knockout of eight teams
in pairs 13.9% of the time, near the one in eight of equal teams.

**Name pools for every field.** The largest field any settings allow, enumerated over every
match range and length (`largestField`), is 256 teams: 512 bots at teams of two. The pools are
now 627 given names and 298 team names, so no name needs a numeral; a test enumerates the
bound and checks the pools against it. Given names from many languages, written without
accents; team names single words that read alike in most languages, Rampart (the trademark),
Zulu and Sherpa (peoples) and Pirate left out.

**One match size a matchday.** Linear ratings brought out a flaw in the league: with sizes
mixed within a matchday, a win in a two-team match earned 1 point and a win in an eight-team
match 7, and a host who won every league match missed the cut — 5.4% of the time in a Short
league of 2–4 teams a match, 3.8% at 2–8, 0.5–0.7% in Long, never at 3–5 (1,000 seeds each).
The user chose, of three fixes, to give each matchday one size, drawn among those in range
that divide the field, as each knockout round has one; ranking by wins first, or scoring a
win the same at any size with fractions, were the others. The league's field is now exactly
the knockout's times `leagueFactor`, which every knockout size divides, and a test confirms an
unbeaten host goes through on 200 seeds.

## 12zg. Tournament mode, T3: fixed tables (2026-10-08)

A tournament's match is an ordinary match at a table whose seats are named and whose bots
keep the personalities they have all tournament. **`dealSeats`** takes a seat's personality
when the table gives one; it still deals every seat as if none were given and then puts the
given ones in, so no other seat's deal moves and every table without one is dealt exactly as
before. **`LocalMatch`** and the client's `Setup` take each seat's name (the person is no
longer always "You", nor a bot "Bot 3") and personality, and the tournament the match is part
of, which goes into the recording's header as `tournament: { id, step }`. The end screen's
reveal shows the given personalities with nothing changed, since it reads the match's setups.

**The recording format is not bumped**, where the plan said it would be: the format names the
state's fingerprint, which has not changed, and the key is only added — every reader of this
format reads it, and a recording replays only against the code that made it anyway.

In `packages/tournament`, **`matchTable`** lays a match's teams out in seat order, each labelled
by its place in the match, so the simulation's team _i_ is the match's team _i_ (`createMatch`
numbers labels densely in order); **`placedFrom`** reads a finished match back into places by
tournament team, its ties decided by the match's own coin. A test plays a whole Short
tournament match of two teams of two locally, every bot the tournament's, replays its
recording exactly, and records the result into the tournament: about 4 s.

The server's room still deals as before; a room taking a tournament's table is T6, with
protocol 18.

## 12zh. Tournament mode, T4: saves and the menu (2026-10-08)

**The menu** has New tournament and Resume tournament side by side above Single match — Play
renamed, its Public/Private switch kept beside it — then How to play, Join and the open games.
Resume is greyed while nothing is saved.

**The new tournament's screen** is the lobby's wide panel: the team on the left (team size,
team name from two up, the host and a row for each teammate with a name and a level), the
tournament's shape on the right (length with a line of how many matches winning every one
takes, league, knockout, teams a match from–to, opponents' levels from–to, archnemesis and its
name, rounds a match). Only what applies is shown: no team name alone, no teams a match from
three up (a line says every match is two teams), the archnemesis's name only with one, the
note that double elimination's final is two teams only above a minimum of two. The form is a
model (`tournamentSetup.ts`) changed through `reshapeForm`, which keeps the constraints: a team
size resizes the teammates and clamps the teams a match; a range's ends never cross, the end
not moved giving way; an archnemesis holds the range's top at 9. Teammates and the team are
named from the tournament's pools to start with, at the server's default bot level; the form
is kept while the page is open. The length's line counts what `createTournament` will build,
rounds dropped for the cap included (`unbeatenRoad`, tested against every shape).

**The resume list** (`tournamentResume.ts`) shows each save's team, its settings in a line,
the stage it goes on with and when it was last played, played last first. A save of another
version or a damaged one is named as far as it can be read and offers only Delete; a delete
asks first, Resume hidden while it does.

**Saves** (`tournamentSaves.ts`): one key a tournament under `bollwerk.tournament.`, found by
prefix, so there is no index to fall out of step — the plan had one. A refused write (storage
full or switched off) is reported, not swallowed as the page's other settings are.

`?tournament=new` and `?tournament=resume` open the screens directly, for screenshots, as
`?host=` opens the lobby; `tools/screenshots.sh` has both. Its Playwright is pinned at 1.63.0,
whose browser is the one cached here: the latest had moved on to one not downloaded. Checked
by clicking through in headless Chrome: a tournament set up, saved with its settings, listed,
deleted after the question, and back to the menu, with no page errors.

## 12zi. Tournament mode, T5: playing a tournament offline (2026-10-08)

**One screen between matches** (`tournamentView.ts`, `tournamentFlow.ts`), where the plan had a
pre-match screen and a standings screen: the user's description, after each match the
standings and the choice of the next match or the menu, is one decision, so it is one screen.
The team's name and settings; the last match in a line (the stage, the place, the points);
the next match, every team in it a card with its members' levels, the host's and the
archnemesis's marked; and the standings. In the league they are its table cut to the top
five, the host's neighbourhood and the lines either side of the cut, a dashed line under the
last place through (`tableExcerpt`); before the first matchday, a line of what the league is.
In the knockout, how many teams are still in — each bracket's in double elimination, and
which the host is in — whether the archnemesis is still in, by its name, and the step's other
matches, the first six. Play match and Back to menu.

**A match** is a local match at the tournament's table on the map of its step. Its result is
placed, recorded and saved the moment the match is over (`MatchExits.finished` in
`runSession`), before the summary shows, so closing the page on the summary loses nothing; the
summary's Rematch is Continue, back to the tournament. **Leaving before the end** — Leave
match in the pause menu, which now asks "Leave? The match is played again", or Back while
watching after a knockout — records nothing and returns to the tournament, which says the
match will be played again. The plan marked a started match in the save; nothing needs to be,
since an unrecorded step is simply played again on the same map.

**The endings**: Champions! in gold, or Out of the tournament, with the line of where, and the
team's road match by match (stage, opponents, place, score), the victory or defeat music, and
Back to menu. The save goes as the end is shown; one ended but never shown its end — the page
closed on the summary — is listed as Finished and shows its end when opened.

`&snapshot=PHASE` works on a tournament's match as on `?autostart`; `game_over` plays it out
at once, its result counted. Checked by clicking through in headless Chrome, English and
German: a match started and left (the save untouched, the note shown), a match played out
(recorded before the summary, Continue to the standings with the last result), both endings,
and no page errors. Unit tests cover the table's excerpt, the screen's parts and both endings.

**Open**: the match's HUD and summary still name the teams Team A and Team B rather than the
tournament's names.

## 12zj. Tournament mode, T6: online, and the teams' names (2026-10-08)

**The teams' names**, the gap T5 left: `MatchState.teamNames` (by team id, null for letters)
is set from the table — `createMatch`'s `teamNames`, a tournament's — carried in the snapshot,
and never hashed: no rule reads it, so a page with other names cannot fall out of step.
`teamName(state, team)` names a team in words wherever one is named: the island banners, the
ranking between rounds, the banner of a knockout, the summary's rows and its headline, "Die
Wälle wins on points". The HUD's tags keep the letter, which is what fits beside a score.
Done with T6 rather than before it, the user agreeing: online the names can only reach a
teammate's page from the server, which is the same change.

**Protocol 18.** The host sends the room each match's table, `tournament`: every seat's name,
level, personality and team, which seats a person may take (the host's team's bots'), the
teams' names, the settings, the map, the tournament's id and step, and the stage in the host's
words. A room so set (`Room.setTournament`) seats newcomers only in those open seats and turns
away the rest; lets the host only move people between open seats, the bots staying with their
seats, so the bot whose seat a person takes is the one that sits the match out; starts with
the tournament's bots by name, level and personality, a person's seat covered by its bot,
the teams' names in the snapshot and the tournament in the recording's header; is started only
from the seat whose tournament it is, not by a guest left as host; refuses a rematch; and,
sent the next table once a match is over, goes back to its lobby with everyone in their new
seats. The table refused mid-match waits for the host to send it again. The games browser
lists a tournament's room by its team; `room` messages carry the table.

**The host** (`tournamentRoom.ts`, `tournamentFlow.ts`): in a team of two or more, opening a
tournament opens a room if a server answers within the lobby's two seconds, and holds it while
the tournament is open — public or private by the menu's switch, as Play's tables are. The
tournament screen gains the room: its code and invitation, and the team's seats, each a bot or
the person in its place, who may be moved to another bot's seat. Play starts the match in the
room when somebody has joined, and on this computer when nobody has. The result is recorded as
offline, from the host's own replicated match; Continue keeps the connection and sends the next
table, bringing the teammates back to the lobby. Leaving before the end closes the room, as
leaving any online match does, and a new one is opened for the replay; the user's choice,
confirmed by a second run with the server: the teammate rejoined the new room in place of the
same bot, and the same semi-final started again on both pages. Tournament rooms are public or
private by the menu's switch, public to start with as Play's are — the user's choice over the
design's "private by default".

**The teammates** join by code or from the browser into the room's lobby, read-only for a
tournament: "Tournament of Die Wälle", the stage and the rounds, the bots by their names, the
teams' columns by theirs. Their summary's button reads "The host goes on"; the bots' reveal
shows the tournament's personalities, not ones dealt from the seed.

Checked with the built server and two headless browsers: a tournament made, its room opened,
a teammate joined by code (seated in place of the host's bot, both screens saying so), the
match started on both pages with the teams' names on the islands, the host leaving mid-match
(nothing recorded, a new room opened), no page errors; the test match's recording removed.
Seven room tests cover the table, the seats, the moves, the start, the rematch refused, the
lobby after a match and the listing.

## 12zk. Tournament mode, T7: texts, help and the documents (2026-10-08)

Every text of tournament mode is in English and German, as each package went (`locale.test.ts`
holds them to it). **How to play** has an eighth page: a bracket of eight, the player's team in
blue winning its way along to the final, the cup lit over it — "Tournament: win each match to
reach the final." **`?tournament=demo&seed=N`** opens a tournament of teams of two, with a
league, double elimination and an archnemesis, between matches — saved as `t-demo`, so looking
again replaces it — and `tools/screenshots.sh` has it as `tournament-demo`, beside
`tournament-new` and `tournament-resume`. CLAUDE.md names the shortcuts and where the work
stands; PLAN.md §11 says tournament mode is built and T8, the users' play-testing round, is
what is left of it.

Tournament mode in all, T1–T7 (ARCHIVE 12ze–12zk): a tournament is made from a screen of its
own and saved in the browser; a league of one match size a matchday, then single or double
elimination at any match sizes, the rest of the field rolled from linear level ratings; the
host's matches played at the tournament's table, offline or in a room their teammates join by
code, its result saved the moment it ends; a match left before its end played again; the two
endings, the team's road shown match by match. Protocol 18, recording format unchanged, save
version 1.

## 12zl. The tournament test session's first feedback (2026-10-08)

From the users' play-testing round (TOURNAMENT T8), mid-tournament, triaged with them first:

- **The new tournament's screen**: a "Team members" heading over the teammates, with a line
  saying they are bots that friends who join play in place of; team size Solo (Einzel) rather
  than Alone; the archnemesis No/Yes (Nein/Ja) rather than None/One.
- **The score bar** sorts teams by standing as it sorted players: the leader first, a change
  of places sliding. Teams had kept their letters' order, and the leader was hard to see.
- **The title** glides without pause, one pass of the line every 6 s at one speed
  (`menu.titlePassMs`), each pass a banner bringing the other look over the whole word and the
  half out of sight taking its next style; it swept for 2.6 s every 12 s, stopping at the
  middle.
- **The match's summary** drops the bots' personalities — "not useful for the players" — and
  with them the reveal's whole plumbing (`Session.setups`, `botSetupsFromSeats`,
  `revealLines`); the rest is about a third larger: the table 13 to 18 px, the award cards,
  the chart 360 by 110 to 520 by 160, the buttons.

**Stutter at the looks' wipes, measured** (8 players watched, a probe timing every frame, in
headless Chrome on this machine's integrated GPU, Radeon Renoir, found by `--enable-gpu
--use-angle=gl --ignore-gpu-blocklist`): a wipe as such costs 2 to 3 ms a frame and holds
60 fps for its 4 s. The hitches are its first frame, 33 to 50 ms with chosen looks and 83 to
100 ms with Random, the incoming look redrawing its whole board at once as the line reveals it;
and with Random, about 4 s before a wipe, gaps of up to 167 ms while the next look is made in
the background, its steps meant to take 8 ms of a frame overrunning it. Freezing the outgoing
look as an image would save only the 2 to 3 ms. Two fixes chosen: the incoming look drawn
before the line reaches it, and the background making cut finer (12zm).

## 12zm. The looks' wipes made smoother (2026-10-08)

The two fixes chosen in 12zl, measured as far as the machine allowed and then left to the users'
own tests in the tournament sessions (their decision).

**The look primed before its wipe** (`Scene.prime`): in the pause before a banner that brings
the other look — the last shots landed, the board still — that look is readied out of sight in
6 ms of each frame: its stale board layers drawn, its new drawing rendered offscreen an island's
drawing at a time, and its effects drawn once with no time passing (a new look's first frame of
them made its stamps and pools, 16 ms). The frame the line first reveals it then has nothing
left to do. Measured on a quiet machine before the effects were primed: the hitch at the wipe's
start gone for Cartoon to Electric (50 ms) and Christmas to Electric (33 ms), Electric to Opera
down from 50 to 33 ms.

**The next random look made finer**: `IslandParts` draws under a budget (`withDrawBudget`),
stopping after any island once it is spent and taking up the rest at the next call, never an
island twice and always one; a new look's board layers are made so, a frame's share at a time,
and rendered offscreen an island's drawing at a time rather than a layer of every island's.
`refresh` reports a layer unfinished only when the budget cut it short — reporting one with no
board yet to draw froze the page in the loop at the first look of a Random match, found at once.
With Random, the wipes' starts fell from 83–100 ms to 33–50 ms in two of three; the making ran
in about 2 300 steps where it had run in 40.

**Left**: every style draws its terrain whole, one drawing — made in 20 to 52 ms and first cut
into triangles in up to 90 ms (Sakura, Opera, Halloween the worst) — so a new random look still
costs one such moment, in the points' count-up after a resolution, where nothing is playable
(PLAN §11). A last measurement was spoiled by the users' own session running on the machine,
which the benchmarks may also have taken frames from: measuring stopped there.

## 12zn. Noir, a nineteenth style (2026-10-08)

The user asked for more ideas for styles while the tournament was being tested; of fourteen
settings and eight animation styles offered, they took up **cel-shading like the modern games
drawn in ink** — Cartoon their favourite so far. Pitched as "Ink & Hatch" (a light that moves with
the phases, hatching in the shadows), then turned with them into **film noir**: "not only a
harbour — dark alley cities too". Their choices: **neon glow** for the players' colours over flat
spot colour; **smooth motion with impact frames** over stepping on twos like Cartoon; **sound
words in each language** on big moments; a **detective under a lamp** for the corner piece over a
ringing payphone or a flickering hotel sign; named **Noir** in both languages. Approved and built
the same day, the tournament's play-testing undisturbed, since a style changes nothing in play.
The style is PLAN §7's Noir.

What carries meaning: **light is sealed** — the turf in a street lamp's pool, lit and unhatched,
the owner's colour faint in it; everything out of the light hatched. A breach makes a club's sign
and lamp sputter out (the shared hoist, `FlagHoist`, flickered by `flickerMs`) and letters a sound
word; a silenced gun stands cross-hatched in the dark; a player who is out has their club closed
and their lamp broken. The players' colours are the only colour on the board but the lamplight's
warm white; the blasts are white and grey, and the final round's orange dusk and embers are, as
under Cartoon, a darkening and white specks.

**Drawn cheaply from the start.** The hatching, cross-hatching and cobbles are `FillPattern`s,
drawn once on 16- and 32-pixel canvases and laid into shapes in screen space — the first style to
use them, and the answer to 12zm's terrain cost: hatching drawn stroke by stroke would have been
thousands of vertices. Walls and the turf by island; the clubs, lamps, guns, beams, shells, blasts,
bricks, smoke and rain stamps; the detective a `Memos` redrawn when he turns; the sound words a
few Pixi `Text`s kept and lettered again. At eight players in combat, watched, on this machine's
integrated GPU: render 1.77 ms a frame against Office's 2.09, about 2 100 vertices rebuilt a frame
against Office's 4 900, 60 fps.

Seen in screenshots building, in combat at two and eight players, in the final round, in the
menu's gallery, and its banner set on the page by hand in German. What the first look changed:
the blasts' and muzzle flashes' halos were white blobs, now a third their size and fainter; the
banner's black lettering was lost on the blinds' light and dark slats, now white inked thick, and
its lines sat beside the heading and took its outline, now under it in caption boxes; the shared
final-round dusk tinted the sky orange, now overridden as Cartoon's is. A white band in one
screenshot was the lightning caught mid-frame, which twelve frames sampled after confirmed.

## 12zo. A crash at a tournament's end: a look made into a destroyed scene (2026-10-08)

Found in the users' tournament test: Continue on the last match's summary showed "Unhandled
rejection — Cannot read properties of null (reading 'render')" in `Scene.renderOffscreen`,
from `warmChain` and `prepare`, on the slower of the users' machines, with Random looks. The
next random looks are made in the background after each resolution (`prepare`, ARCHIVE 12q),
and the match's teardown destroyed the Pixi application with nothing to tell that making it
was gone: it went on drawing into the destroyed scene at its next frame and failed at its next
render. The flaw was old; 12zm made it likely, cutting the making into thousands of steps
where there had been forty, so that on a slower machine it outlasts the match. Leaving any
match while a look was being made could fail the same way.

The scene has a `destroy` now, which `runSession`'s cleanup calls: it marks the scene gone and
moves the generation on, so a look being made stops at its next step; nothing renders offscreen
in a destroyed scene, and a look finished for a scene already gone is let go rather than
thrown away into it. Reproduced in headless Chrome by taking the scene down the moment the
next looks began to be made, eight players watched with Random looks: the old teardown failed
in `renderOffscreen`, as the users saw; the new one left nothing failing.

## 12zp. The tournament test session's second feedback (2026-10-08)

From the users' play-testing round (TOURNAMENT T8), triaged with them first:

- **Lives, one to five**, three by default, chosen by the host: in the lobby beside Rounds
  (the users' choice of place) and in a new tournament's settings. A lobby setting like the
  others, `MatchSettings.continues`, bounded by `server.lobbySettings.continues` (0–4) and
  applied over `elimination.continues`; the bundle checks the ruleset's own value lies in the
  bounds. It changes what a room is told, so **protocol 19**. A tournament saved before it has
  no `continues` and plays on the ruleset's (`matchSettingsOf`).
- **A tournament's matches of 1 to 15 rounds** (`tournament.maxRounds`), a single round
  included; the lobby's own bounds stay 5–20. A one-round match was played out headless: it
  ends at its first resolution, on points.
- **The archnemesis**: only he is a level above the chosen top, his teammates at the top
  rather than dealt from the range. He never drops out before the final unless the host's
  team puts him out: a quick roll with him in it places him first in the league, the losers'
  bracket and single elimination's rounds before the final. In double elimination's winners'
  bracket he rolls as anyone does, so he may drop into the losers' bracket by chance — the
  users' wish — where rolled matches carry him again. (This entry first said he could be
  rolled out of it; the code never allowed that, and the users confirmed on 2026-10-09 that
  he must leave only by a match against the host's team.) A match against the host's team is played, and
  its result stands (their answer). Tested over seeds: never out before the final without the
  host in single elimination; in double elimination, seen in the losers' bracket.
- **The last match marked**: the next match's frame in gold with a line, "The last match: win
  it, and the tournament is yours", and a trophy before its stage, here and in the room's
  lobby (`stageLabel`).
- **The bracket** (the users chose "a match tree, hover for details" of three drafts): a
  Bracket button on the tournament and end screens opens the knockout in a window of its own,
  a box a match rather than a team, since a knockout of 128 teams in pairs is 127 matches.
  `bracketLayout` (pure, tested) lays the winners' bracket as a tree, each match level with
  the middle of those it draws on; double elimination's losers' bracket in a band below, joined
  where a winner is known, and its final at the right. The host's road is gold, the
  archnemesis's matches carry a red dot, a played match is lettered with its winner while the
  tree has 24 rows or fewer. Pointing at a box shows its stage and teams, placed with scores
  or rolled; a click keeps them shown. Drawn at its own size and scrolled: fitted to the
  window, a long double elimination's 64 first-round boxes were too small to read.

## 12zq. A crash on a guest's screen after a tournament match (2026-10-08)

Found in the users' tournament test with v0.8.4, a team of two, both on Random looks: when
the host went on from a won match's summary, the partner's page showed "Unhandled rejection —
Cannot read properties of null (reading 'addChild')" in `Scene.slotFor`, from `prepare`. 12zo
had stopped a look being made from going on into a destroyed scene, but not a new one being
begun there: a round's next looks are made one after another, the combat look and then the
build look, and when the scene went while the first was made, the first stopped as it should
and the second was then begun in a scene whose stage was already gone.

`prepare` and `replaceLooks` now do nothing in a destroyed scene, and a look already being
made when it goes is no longer put on its stage. Reproduced in headless Chrome by taking the
scene down a frame after the next looks began to be made, four bots watched with Random looks:
the same error before the fix, nothing failing after it.

## 12zr. The tournament test session's third feedback (2026-10-09)

From the users' play-testing round (TOURNAMENT T8), triaged with them first:

- **UPnP works**: the user's test from outside succeeded, and the item left PLAN §11.
- **The archnemesis must leave only by a match against the host's team.** The code already
  did so — every rolled match that could put him out carries him, the losers' bracket's
  included, and a test over 60 seeds says so — but 12zp and TOURNAMENT §4 said he could be
  rolled out of the losers' bracket, which is what the users read. The documents were
  corrected; nothing else changed.
- **Checked, not changed: the final's size.** Only double elimination's final is always two
  teams, by its making (the two brackets' champions), as the setup screen's note says; a
  single elimination's final is its last knockout round, sized within the range like any
  other, so three-team finals are as designed, and the users keep them. TOURNAMENT §1.5,
  which said every final was two teams, was corrected.
- **Checked, not changed: the pieces.** Enumerated against every polyomino up to five cells:
  all seven one-sided tetrominoes are in the bag (S and Z, J and L each a pair), and the
  eleven one-sided pentominoes that fit a 3x3 box (P and Q, F and G, Z and S pairs; T, U, V,
  W, X their own mirror). Left out on purpose since 10e: the straight five and both hands of
  L, N and Y, which need a 2x4 box. A piece is turned, never flipped, so a mirror image is a
  piece of its own, drawn at its own weight.
- **One lobby for host and teammates.** The host saw the tournament — its standings and the
  bracket — and no map; a teammate saw the map and only a line of the tournament. Now both
  see the lobby, in two tabs: **Match** (the map, the seats by team with the host's and the
  archnemesis's tags, who plays in place of which bot, the stage, framed in gold at the last
  match) and **Tournament** (the settings, the last result, the standings), the code and
  invite above both. The screen opens on Match each time it appears (the users' choice); a
  tab chosen stays while people come and go. Both tabs share one grid cell, so the buttons
  below do not move when the tabs change. A single match's lobby has no tabs. The host seats
  teammates with the lobby's own seat choice, offered only on the team's open seats.
- **The bracket as an icon** (the users' choice of place): a small tree beside the standings'
  heading, and on the end screens beside a new heading over the team's matches, rather than a
  text button by Start.

**Protocol 20.** A teammate's page has no save of its own, so the host's tournament message
carries it as JSON, and the room passes it on in a message of its own, `tournamentSave`, after
every welcome — a join, a return, a new table — and never in the room's state, which is sent
at every change of seat. The teammate's page reads it with `parseSave` and draws the same tab
and bracket; one it cannot read leaves the match's tab alone, as before. The save is at most
80 KB (measured over every team size, range and both knockouts in Long with a league; a
finished double elimination of 216 teams), where a message may be 4 KB: the server allows
the tournament message alone up to `limits.maxTournamentBytes`, 256 KB. Seen with the built
server and two browsers, host and teammate: both tabs on both pages, the bracket opened from a
teammate's, no error on either.

## 12zs. Fair seating for three and four teams of two, and the tournament's recordings (2026-10-09)

**The recordings** of the tournament session of 2026-10-08, four matches (two 2v2, two
2v2v2v2), all of Thomas with an L5 bot as his teammate, all replayed exactly on the current
code and all won by his team on points at the round cap. What they add to PLAN §11 item 1 is
written there: accuracy as measured before, people firing as fast as bots once combat opens,
no late fade of L5 this time, L3–L4 still leaving most guns inert. And, for what follows: in
the two eight-player matches the bots on the grid's outer columns banked 1 363 points on
average against 767 on the inner ones, though the inner were if anything of higher levels —
two matches, mixed levels and a dominant person, so a tendency only, but the one the
geometry predicts: the middle islands have more neighbours.

**The users' finding**: in three and four teams of two, where a team's islands fall decides
too much. On the four-by-two grid the islands are of two kinds under its exact mirror
symmetries, four corners and four middles; a team is equal to every other only if each has
one of each, related alike. That leaves exactly four seatings (same letter, same team):

```
side by side   one apart   diagonal, near   diagonal, far
A A B B        A B A B     A C D B          A D C B
C C D D        C D C D     C A B D          C B A D
```

Teammates one above the other give two teams the corners and two the middles. On the
three-by-two grid no seating of three teams is fair, so three teams of two play on **a ring
of six**, the users' choice: fair with teammates side by side or directly opposite. The
islands are mirrored, not turned, so the ring is not exactly six-fold — the top and bottom
islands are mirror images of themselves only in part — but every island's centres are equal
to a tile: neighbours 32.0–32.2 apart, the next round 55.6–56.0, opposite 64.0–64.5 (seed
1). The ring costs room: 80x86 on seed 1 against the grid's 80x50, open sea in its middle.
The users chose all four grid seatings, drawn alike, and on the ring neighbours and opposite
half the matches each; no soak (their decision): fairness is by construction, and a test
checks every seating on real maps gives each team the same distances, to a tile and a half.

**How**: a pattern may name a team size (`teamSize`), serving only tables of teams of that
size, and its fair seatings (`teamLayouts`: groups of placement indices and a weight). A
table's team size is the size all its teams share (`tableTeamSize`), else 1; the pattern is
that size's or the count's own (`patternFor`). `seatOrder` takes each seat's team: with
layouts it draws one by weight, deals the teams onto its groups and each team's members onto
its islands, all from the match seed's `seats` stream; without, the shuffle is the old one,
so every other table is dealt exactly as before. The map follows the team size, so
`createMatch` reads it from the players' teams — and a page joining a running match now
rebuilds the match with the snapshot's teams, which it had left out, or it would have built
the grid under a ring. The lobby's preview, a room, a local match and the harness deal the
same way (`--map --teams 2` prints the ring). Seen in play: a ring of three teams of two, and
four teams of two on the grid, one apart.

## 12zt. The style review, and the crown made smaller (2026-10-09)

The user found the newest styles far more finished than the older ones and asked for every
style to be reviewed, Minimal excepted. Each was screenshotted in the same three scenes —
build at three players in round 3, combat at two, combat at eight — and four reviews read
them against the code and PLAN §7. Rated against Cartoon and Noir: Parchment, Blueprint, Toy
bricks and Stained glass 2.5 of 5; Night 3; Cyberpunk, Halloween, Opera and Office 3.5;
Pixel, Chocolate, Sakura and Under the sea 4; Oktoberfest, Electric, Cartoon, Christmas and
Noir 4.5 to 5. The pattern: the older styles' castles and guns are Minimal's box and disc in
other materials, where the finished ones made them things of their setting. The review's
checklist and its nine work packages, S1 to S9, are PLAN §11 item 3; the users approved the
plan and the order.

**The crown** over each main castle was found covering most of every style's castle and its
own sign of sealed — lit windows, a glowing globe, a keep's face. A shared mark per style was
offered and declined: with Random looks, a main castle's mark that changed every round would
confuse. So it stays one drawing, made smaller and moved: a tile wide rather than 1.35, its
band a fifth of a tile below the castle's foot, so it overlaps only the castle's lowest strip,
far from the flag at its top. Seen in Minimal, Pixel, Cartoon, Christmas, Noir, Electric,
Parchment and Sakura, at two, three and eight players: the castles show whole, and the crown
still reads at eight players' tile size.

## 12zu. The style pass, S1: readability first (2026-10-09)

PLAN §11 item 3's first package: what the style review found hard to read, fixed in each
style's own idiom, every fix seen before and after at two or three players and at eight.

- **Silenced guns that looked live.** Halloween's cauldrons a grey, skinned-over potion under a
  pale cobweb (the potion had stayed bright); Christmas's snowmen half their height in a
  large blue puddle with drips and a wisp of steam; Opera's horns tarnished grey-green with a
  near-black mute filling the bell; Under the sea's pufferfish drained three quarters to grey
  and deflated to 85%; Noir's guns a grey shield, the owner's colour a band along its top,
  hatched heavier; Cyberpunk's a dim housing with a red offline scanline, where they were
  black on black.
- **Owner colour lost at eight players.** Under the sea's conches tinted half-way to the
  owner's light colour, their bands twice as deep; Office's copiers with the lid in the
  owner's colour; Chocolate's sealed cakes glazed with a pool at the top, a collar and two
  drips a tier, rather than the whole cake — every sealed cake, not only the main one, had
  read as neutral brown.
- **Contrast.** Night's paving the owner's colour pulled 45% to shadow, so lit walls stand
  out of a dark court; Blueprint's inks washed towards white by how near their hue is to the
  paper's (blue fully, teal and steel a little, the rest unchanged); Halloween's crypt lifted
  and the land round it darkened by how near the owner's hue is to the dusk (violet only);
  Electric's charged floor lit rather than shaded; Office's big timer a desk clock's sage LCD
  face; Cartoon's gun bases at a third of their fill, so the dance floor shows under the guns.
  The two hue nearnesses are one helper (`render/hue.ts`).
- **Seen wrong.** Night's moon path short pale glints, widening and fading, each winking on
  its own beat, where it was a column of grey dashes; its lighthouse beams cut where they would
  leave the screen under the HUD; a one-tile sealed pocket in Pixel and Night opaque paving
  with a sparse grey grain, where it had looked like a breach; Blueprint's shot courses dashed
  only over their last four tiles, fading with more than six in the air; Toy bricks' muzzles a
  round plate in the owner's dark colour, not a white ball like a shot; Glass's ship never under
  about twenty pixels a unit, leaded heavier and in panes, where at eight players it was a
  glitch of fifteen pixels; Noir's unlit clubs a faint paper rim, findable on the cobbles.

Done by four agents on disjoint files at once, each checking by eye, then reviewed whole;
Office's timer, in the shared stylesheet, and Glass's ship, in the shared sea life, were done
last. Nothing per frame was added that is not stamped or memoised as its style already did.

## 12zv. The style pass, S2: Parchment (2026-10-09)

Parchment's castles and guns were Minimal's box and disc on paper, and its coast the tile
grid's staircase, which no old map has (the style review, 12zt). Now:

- **A coast drawn by hand.** The tile edges joined into loops, walked with the land on their
  left so islands touching only at a corner stay apart (`loops` in `inkline.ts`, tested), their
  corners cut twice by Chaikin's method, and wavered across their course by two slow sines of
  the position (`coastWaverTiles`), so a line bends rather than shivers. The land is filled
  inside that line rather than tile by tile, the pale shallows and the engraver's contour drawn
  the same way, the shallows under the land's coastal tiles so a corner the line cuts off shows
  shallows, not open sea. Stipple along the sea side of every coast, two rows (`stippleTiles`).
- **Rhumb lines**, sixteen, from the compass rose across the sea and under the land
  (`rhumbAlpha`); **island names** in italic Georgia across the foot of each island, under the
  paper's grain, from a list of twelve Latin names shuffled by the seed (`islandNames`), never
  under eleven pixels high.
- **Castles as a chart's vignettes** in elevation: two round towers with conical roofs, their
  shaded sides hatched, a crenellated curtain and its arched gate, a swallowtail pennant; a main
  castle a walled town, a keep with its spire behind a lower curtain. Drawn per island
  (`IslandParts`), which a castle chosen always redraws, since its ring of walls comes with it.
  The wax seal smaller and pressed on the lower right, clear of the gate and the keep.
- **Guns as engraved cannon** from above: a banded bronze barrel in the owner's colour, swelling
  at the breech, flared at the muzzle, a cascabel behind, on a hatched wooden trail with two
  spoked wheels, all of it turning with the aim and kicking back on a shot (`Memos`, redrawn
  only as it turns or kicks); silenced, the same faded, struck through with one stroke.
- **Stone coursing** on the wall tops — a bed joint and staggered joints — where each block's
  own square had read as floor tiles; **ink blots** with flicked splashes.

At eight players, watched with `&perf=1`: 60 fps, render 1.45 ms a frame (Office 2.09), 4 200
vertices rebuilt a frame.

## 12zw. The style pass, S3: Blueprint (2026-10-09)

Blueprint's castles were Minimal's square with a dot at each corner and its guns a ringed
crosshair (the style review, 12zt). Now the sheet is drawn as an architect draws:

- **Castles as plans of a keep**: the walls cut through at their thickness, hatched as a
  section until the keep is sealed and then filled solid in the owner's ink (`drawKeeps`, the
  same rectangles, `keepWalls`); round towers at the corners with their own wall inside; the
  door left open in the south wall with its leaf and the quarter arc it sweeps; a stair in the
  room, treads and an arrow going up; a main castle's outline doubled. Each keep tagged over
  it, "KEEP B-2" ("BURG B-2" in German): the island's letter and the castle's number, lettered
  only from 16-pixel tiles up, where it reads (`tagMinTilePx`).
- **Guns as emplacements**: an octagonal platform on the gun's square with the mount's ring;
  with the barrel, its centreline in dash and dot run on past the muzzle and a dashed arc
  either side for the swing (`Memos`, redrawn as it turns); silenced, the platform dashed and
  crossed out.
- **A breach ringed by a red revision cloud** and its delta tag, where it was a red cross —
  eight scallops of three points each rather than curves, since it is redrawn every frame it
  fades.
- **A drafting compass** as a ring seals: needle in the keep, its pencil leg swinging one arc
  round the enclosure at the ring's radius over `compassMs`, then lifted away; timed from the
  sealed flag's change rather than the pennant's hoist, which is over in 0.7 s.
- **Contour lines on the land**, two rings in from the coast (`landContourTiles`), rounded
  (`inkline.ts`'s loops, cut three times), and **a graphic scale** over the title block, whose
  rectangle is now one function (`titleBlockRect`) for both.

At eight players, watched with `&perf=1`: 60 fps, render 2.62 ms a frame against 2.45 ms
before the package. Blueprint already rebuilt about 11 600 vertices a frame before it —
against Parchment's 4 200 — which is worth a look of its own one day.

## 12zx. The style pass, S4: Pixel and Night (2026-10-09)

Medieval and Night share one renderer and one atlas of sprites generated at boot (`pixel.ts`,
`pixel/generators.ts`), so the package was one. The style review (12zt) found them the most
finished of the styles but with nothing alive on the land, a shot of pale grey chips that read
as stone, a main castle known only by the crown, and at Night a lighthouse the size of a
candle under a flat grey wedge. Now:

- **The main castle** has a sprite of its own: a larger keep, rising over the curtain's north
  side, under a gilded roof — the four slopes in gold leaf, lit and shaded as the stone ones
  are, with a finial on the apex — laid over the tinted sprite untinted, since gold tinted by
  the owner is not gold (`KEY.mainCastle`, `KEY.gilt`). Gilding only the hips, tried first,
  drew an X across the keep, which reads as struck through. Old gold rather than the UI's
  yellow, which made the roof a marker; dimmed at Night. The crown at its foot is unchanged.
- **Iron shot**: a dark ball, a pixel of light on its shoulder and a lighter rim beneath so it
  reads over the dark sea, trailing powder smoke — four pooled puffs along the arc, thinning
  (`shotTrailLengthPx` 6 to 14). At Night a **burning ball** shedding embers over a fainter
  smoke, as well as the glow it had.
- **Life on the land**, laid into the terrain's render group once from the seed: a dirt track
  wandering two or three tiles south from each castle's gate, a quarter tile aside at a time
  (straight, it read as a pole lying under the castle), and two fields an island in strips of
  tilled earth and crop, two tiles in from the sea, clear of the trees, at 0.8 alpha so the
  grass shows through and a field is never taken for paving; darkened at Night, where pale
  strips beside a wall did read as paving. **Sheep** by day, two or three to an island,
  placed from the seed, ambling and grazing, running from a shot landing within three and a
  half tiles, and moving off ground built on or sealed under them. **Masons** with a hod walk
  off from each piece laid in the build, eight at most. Both are pooled sprites in the
  territory layer, under the walls, and keep to open ground, so neither can hide a wall, a gun
  or a castle.
- **Guns**: sandbags over the outward side of the pit's ring, away from the island's middle,
  inside the gun's own square (a shade under the sand: brighter, they read as gold rings
  marking the gun); a pile of three balls in the corner across from them, one gone with each
  shot of the barrage and full again next round, the bottom right taken first so two left
  stand one on the other — side by side, with their lit pixels, they looked out of the dark at
  Night as a pair of eyes. A silenced gun has no pile and grey sandbags.
- **A sealed castle's chimney smokes**, a slow wisp of three pooled puffs; a breach stops it —
  the wisps in the air rise on, no new one follows — and sealing starts it from the chimney.
- **Lit means sealed, more of it**: the keep's windows, the front towers' and two arrow slits in
  the curtain, one untinted sprite over a sealed castle in place of four rectangles a frame.
  At Night **braziers** burn on the outer corners of each island's sealed rings, three at most,
  spread as far apart as they go, alight with the torches of the castle they guard, with a
  faint pool on the ground outside the corner (`pixel/life.ts`, tested by picture).
- **Night's lighthouse** is a sprite a tile wide and two high with the terrain — a tower banded
  red and white on its rock, a gallery, the lamp room lit under a pointed cap — and its beam a
  warm soft wedge, nested wedges in bands fading from the lamp, drawn once and only turned and
  scaled (`Stamps`), still shortened to stay on the screen.

At eight players, watched with `&perf=1` in the 30 s window: Medieval rendered 3.32 ms a frame
(worst 7.4), against 3.76 (7.8) before, effects 1.66 ms against 1.62, 5 863 vertices rebuilt a
frame against 5 955; Night 3.61 ms (7.6) against 3.86 (7.4), effects 1.93 against 1.69, 5 940
vertices against 6 408 — the windows and the lighthouses moved out of the redrawn `Graphics`
into sprites. 60 fps throughout.

## 12zy. The style pass, S5: Toy bricks (2026-10-09)

Toy bricks' castle was a box with a smaller box on it, its guns a grey mount with a stick
of a barrel, its sealed ground the land tinted, and its sea studs came out as diamonds at
board scale (the style review, 12zt). Now the board is built of the toy:

- **Castles as towers of bricks** (`drawCastle`, per island in `IslandParts`): a lower
  storey on the 2x2 square, coursed in staggered bricks, its right side in shade, an arched
  dark doorway; a ledge carrying a stud each side; a narrower upper storey with a clear window
  brick, a glint across its glass; a row of 1x1 crenellation bricks along the top, each with
  its stud. A main castle's upper storey is wider and taller, with four merlons and a round
  turret brick at each end of the ledge; the shared crown at its foot is unchanged. **A hinged
  flag panel** on a grey bar replaces the stick flag: hoisted on sealing as `FlagHoist` says,
  swinging out level on its hinge as it rises, darkening and hanging down off the hinge as a
  breach lowers it — a `Graphics` a castle (`Memos`), redrawn only while the flag moves.
- **Guns as toy cannon** (`drawGuns`, `Memos`): on a grey plate filling the gun's square, the
  square testers asked for, with the owner's band along its edge and a stud at each corner, a
  grey bracket brick on two black wheel plates with grey hubs, and a round barrel brick in the
  owner's colour with a sheen and two bands where its bricks join, the muzzle plate in the
  owner's dark (S1), all turning with the aim and kicking. Silenced, the plate is dark grey,
  the bracket darker and the barrel lowered — short, dark, its muzzle dropped toward the
  ground; at eight players a silenced gun is a dark square with no colour in it, a live one a
  light square with the owner's barrel.
- **Sealed ground as tiles** (`drawSealed`): each bevelled, lit on its north and west edges and
  shaded on its south and east, in two shades by a hash of the tile (`tileShift`), opaque
  enough that the land's studs no longer show through (`territoryAlpha` 0.8 to 0.94); one in
  about sixteen printed with a grille of three slots or an arrow pointing one of four ways, in
  the owner's base colour (`printedTileOdds`) — chevrons, never a ring or a cross, which say
  target. Walls still stand apart: studded, in the base colour, with a dark front face.
- **A baseplate sea**: the studs of sea and land a pattern drawn once on a canvas for the tile
  size and laid in as a fill lined up with the board (`studPattern`, `FillPattern`), round
  with a shade and a lit rim, where a circle of a few pixels drawn as a shape was a diamond;
  the sea's a little stronger (`seaStudAlpha` 0.16 to 0.32 — 0.45, tried first, made the sea
  busy). A darker seam every eight tiles where plates join (`plateSeamTiles`,
  `plateSeamAlpha`), and a plate of shallow water one tile out from every coast
  (`shallowPlateAlpha`). The terrain is fewer vertices than before, the studs being fills.
- **Life**: two brick gulls wheel over the outer ocean (`gulls`, `Circling`), seen from above
  with a shadow on the sea, beating their wings now and then between glides — stamped, three
  wing positions (`Stamps`). Straight wings on a long body, tried first, read as aeroplanes;
  they are long, bent back at the wrist and black at the tips. The brick boats were kept as they
  were. **Studs pop off a castle as it seals** (`drawPops`), ten flying up and falling with a
  twinkle among them, stamped, only on a change from open to sealed seen in play.

One Pixi trap met on the way: a `fill` straight after a `stroke`, with no shape between,
fills the stroke's path, so the printed tiles' fill is called only when one was printed.

At eight players, watched with `&perf=1` in the 30 s window: render 1.50–1.79 ms a frame over
four runs (worst 7.1–15.7, one spike), against 1.50–1.56 (worst 6.0–7.3) before; effects
0.59–0.64 ms against 0.62–0.71; 4 113–4 157 vertices rebuilt a frame against 3 989–4 100, most
of them the crane and the sea life as before. 60 fps throughout.

## 12zz. The style pass, S6: Stained glass (2026-10-09)

Stained glass's panes were flat fills with no painted detail, its walls Minimal's squares
with a corner of light, its guns Minimal's disc with a white bar, its bushes green discs, and
its light never moved; the rose windows were the one strong idea (the style review, 12zt).
Now the window is lit and painted:

- **Moving light**: a shaft of warm light, a fifth of the window wide, sweeping across it
  once in `lightSweepMs` (38 s) and round again, falling from the upper left — a gradient
  drawn once on a canvas and stretched, one sprite only moved, added (`lightAlpha` 0.16,
  tinted `emberHot`). It lies over the land and sealed ground but under the walls, so no
  wall's colour changes and walls still stand apart from sealed ground. One pane in nine,
  chosen from the seed, **shimmers**: the panes are white in six groups drawn with the
  terrain, each group faded on its own slow beat (`shimmerOneIn`, `shimmerAlpha`), rather
  than a `Graphics` a pane.
- **Glass with texture**: streaks and seed bubbles drawn from the seed on a canvas and laid
  into every pane as a fill in screen space (`FillPattern`, as Noir's hatching), a rectangle
  a run of a row; sealed ground takes it too. Painted strokes in a pale grisaille on every
  pane of four tiles or more that holds its own middle, so none crosses its lead: two wave
  crests on the sea, a leaf's midrib and veins on the land (`paintAlpha`). At eight players
  the first streaks, long and strong, read as scratches across the sea; they were made
  shorter and fainter and the pattern's alpha lowered (`textureAlpha` 0.5 to 0.42, paint 0.3
  to 0.24).
- **Walls as jewels**: each block's top bevelled — an inner band lit on its upper and left
  sides, dark on the others — a glow of lighter glass in its dome and a sheen high on it,
  over the dark face; still leaded block by block, so a shot takes one.
- **Rose windows with tracery**: a ring of stone pierced by trefoils of the owner's palest
  glass round the petals (stone grey: pale stone hid the pale trefoils). The centre is dark
  old gold in the structures; while sealed, as `FlagHoist` says, it is lit gold with a hot
  core, glowing on a slow breath (an added `Discs` stamp); breached — seen sealed, then not,
  forgotten when castles are chosen — a crack in lead runs across one petal, the glass clouded
  between its arms. Both are a `Graphics` a castle redrawn only when they change (`Memos`). A
  main castle's rose has twelve petals and trefoils where the others have eight, a ring tinged
  with gilt and a gilt rim; the shared crown at its foot is unchanged.
- **Guns as lancets**: on the plain square (`cannonBase`) a pointed arch, equilateral,
  leaded into two lights and a head of the owner's glass, a sheen down the left; a barrel of
  amber glass edged in lead with a streak of light along it (`Memos`, as before). Silenced,
  the lancet's glass is cloudy grey under a milky film and the barrel short and grey: at
  eight players a live gun is a coloured arch with an amber bar, a silenced one a grey arch.
  A muzzle disc, tried, was dropped, as a round bead at every barrel's end could be taken for
  a shot. The cannon-placing ghost is the lancet's outline over its square.
- **Scenery and life**: bushes are fleurs-de-lis, green glass and one in three gold, leaded
  finer than the window and not at all below 20-pixel tiles, where a pixel of lead round a
  glyph of six made a black blot. On the outer sea a pair of painted doves now and then
  (`doveEveryMs`, `doveTilesPerSecond`), white glass with gold beaks, two wing positions; the
  ship redrawn as a leaded glass ship — an amber hull in three panes on a pane of foam, a
  cream main sail leaded into panes, a gold jib and pennant; ship, doves and fish are now
  stamped (`Stamps` in `GlassSeaLife`), where the ship and fish were cut into triangles
  every frame. The doves were first drawn under the window's lead and came out dark specks;
  their lead is finer and they are larger.

Shared files: `seaLife.ts` only within `GlassSeaLife`, and its imports.

At eight players, watched with `&perf=1` in the 30 s window: render 1.32–1.36 ms a frame
(worst 7.1–8.3) against 1.06 (5.1) before, effects 0.57–0.58 ms against 0.45, 3 019 vertices
rebuilt a frame against 2 684 — the added sprite and shimmer layers, and the amber barrels'
streak. 60 fps throughout.

## 13a. The style pass, S7: Cyberpunk (2026-10-09)

Cyberpunk's traces, pulses, rain, drone, holograms and billboard all worked, but its castle
was Minimal's square-in-square in neon with a dot for a core, its guns dark discs with a bar,
and its sealed "lit grid floor" the land's grid in colour, hardly reading over the owner's
tint (the style review, 12zt). Now the board is a city:

- **Castles as server towers** (`drawTower`, per island in `IslandParts`; `towerOf` places the
  parts): a podium inset as the housing was, with its face and a row of windows; a tower
  stepped back on it with its own face and a band of shadow below, its roof rimmed brightest;
  vents in the podium's roof before the tower; two antenna masts, tapering rods with a short
  spar, rising off the left and right edges, outside the 1.3 tiles of the hologram flag; a
  vertical sign hung down the front corner over the face, with glyphs of a few strokes each
  (eight shapes, none a real character, picked by the castle's number); and a reactor ring in
  the tower's roof, from which the hologram's beam now rises. A main castle is an arcology: a
  third tier, a third mast, the masts taller. All of it is drawn unlit; **what lights up**
  (`drawTowerLights`) is stamped — the sign's glyphs in the owner's light with a wash round
  the panel, the ring with six spokes turning slowly in a breathing soft glow, a white-hot
  inner ring, the lamps at the masts' tips blinking briefly on their own beats
  (`mastBlinkMs`) — shapes drawn once in white for the tile size and only placed, turned,
  tinted and faded (`Stamps`, `StampBook`), in one added container never bloomed. Lit means
  sealed, as `castleSealed` says each frame; a breach puts the lights out in a sputter, on and
  off ever more rarely over `powerDownMs` as a gun powering down does, and sealing flickers
  them on. The crossbar first drawn on each mast as wide as its foot made a plus sign of it;
  the podium and tower in near shades did not read as stepped until the podium was darkened,
  the tower's rim drawn in the light line and its shadow added.
- **Guns as hex turrets** (`drawTurret`): on the plain square (`cannonBase`) a flat-topped
  hexagonal mount whose side shows below it, two chevrons a flank pointing out to its corners,
  and the ring the barrel turns on. The barrel is twin rails with a breech block across their
  foot and a coil of three dark bands across their end (`Memos`, redrawn as they turn or
  kick); the coil **charges between shots**, its bands lighting one by one from the breech
  as the gun's shot in the air nears its landing (`shotProgress`: flight time is the
  reload), all three lit when no shot is out — stamped, since it changes every frame. A soft
  glow round a charged coil, tried first, and the rails' glow with round ends both put a
  glowing ball at every muzzle, as a shot's head is: the coil has no glow and the rails' is
  square-ended and narrower. Silenced, S1's offline look on the hexagon — grey and unlit, a
  red scanline across — with short grey rails and no coil; at eight players a silenced gun
  is a grey hexagon with a red bar, a live one the owner's. The power-down flicker and the
  cannon-placing ghost are the hexagon too.
- **A lit sealed floor** (`drawSealed`): over the owner's wash (`territoryAlpha` 0.16 to
  0.22) a floor of hexes in the owner's light colour, added (`floorAlpha` 0.4,
  `floorHexTiles` 0.4), with a node at every other centre, from a pattern drawn once a colour
  on a canvas a period of the tiling and laid in as a fill lined up with the board
  (`hexPattern`, `FillPattern`: a pattern takes no tint, so one a colour, eight at most); and
  a dashed neon edge in the owner's light a seventh of a tile inside its border, two dashes a
  tile so corners meet on a gap (`floorEdgeAlpha`). Still: nothing scrolls under the walls.
  Hexes are a shape no wall or gun has, so sealed ground reads at a glance at eight players and
  the walls, square, filled and rimmed, stand apart from it.
- **A city at the coast** (`drawCity`, with the terrain): low blocks on the sea tiles beside
  the land, set against the coast, a lit back edge to the roof and a face of a fifth to near
  half the block with rows of windows, most warm and some cyan, a vent on some roofs; seeded,
  on 45% of such tiles (`cityOdds`; 60%, tried first, was a ragged fringe round every
  island). Only where no other island's land is within four tiles (`cityClearTiles`), so none
  stands in a channel shots cross, and clear of the big timer and the corner's billboard. Over
  two blocks with open water behind them a holographic advert, magenta or cyan, bars of text
  that is no text (`holoAds`): each a `Graphics` drawn with the terrain and only faded after,
  out for a moment now and then. On the water, never the land, so no block can be taken for a
  wall or hide one.
- **A glitch as a banner arrives** (`drawPhaseGlitch`): when `bannerProgress` turns from none
  to some, for `phaseGlitchMs` (140 ms) six slices across the board at a place that jumps
  every 45 ms, each a magenta copy and a cyan copy set apart along and across it with a white
  line through, fading — the picture losing its sync. None while motion is reduced.

At eight players, watched with `&perf=1` in the 30 s window: render 2.67–2.75 ms a frame
(worst 6.1–7.3) against 2.66 (7.0) before; effects 1.18–1.31 ms against 1.09; 8 393–8 401
vertices rebuilt a frame against 10 653 — the castles' cores and their glow, drawn into the
effects' `Graphics` every frame, are stamps now. 60 fps throughout.

## 13b. The style pass, S8 and S9: the middle styles' walls and guns, and the last touches (2026-10-09)

The style pass's last two packages, done together by four agents on separate files at once, no
config or shared render file touched (their tunables named constants in each style file), then
reviewed whole. What each look became is PLAN §7's "The style pass's last touches".

**S8.** Sakura's walls roofed (`drawRoofs`): a two-thick wall first drew a ladder of ridges and
a three-thick one a lattice, so a thick wall is one broad roof, ridged on the seam between its
blocks; the ridge darkened and doubled in width when at eight players the seams drew the run;
the shachihoko shrunk when at eight players they read as bananas. Its guns bronze on lacquered
carriages, the crest a lozenge because a disc with a pale rim is what a Sakura shot looks like,
the muzzle bead dropped for the same reason; silenced, a hemp cloth tied over them. Opera's
keyboard (`drawKeys`): pure ivory keys left red and magenta walls alike at eight players, so the
keys take 40% of the owner's light. Office's partitions (`drawPartitions`, `drawPinned`): the
weave at 0.5 greyed the owner's colour, 0.35 kept it; the pinned things white, cream or grey and
the red pin gone, since a red mark reads as a shot. Halloween's crypt (`drawCrypt`,
`cryptStones`): darker stone with the owner's cast, so S1's lift for a dusk-hued owner rose from
0.35 to 0.45; skulls in the stone's own tone, never white; ivy a green no player has. Under the
sea's nests (`drawNest`): opaque at 0.8 they still hid the seagrass, 0.62 shows it; round
barnacles with a dark middle looked like eyes, so they are slit hexagons.

**S9.** Chocolate: bar segments with hashed drips; the shallows three smooth strokes along the
coast where they were stepped circles; the fall in three streams and a cream-rimmed pool; gummy
bears 1.3 times a lollipop, since at its size one read as a crumb. Oktoberfest: pretzels salted
in the owner's colour inside a ring of it, now one stamp per height and owner; bottles from a hit
crate in it. Christmas below 18-pixel tiles: one ribbon cross a present, the tartan's bands
fainter, its fine lines gone. Electric: one raindrop in three over land, chosen by its place in
the list so a streak never flickers at a coast. Noir's HUD as a comic page, all CSS
(`body.hud-noir`): the phase label a caption box set as a table, since in German it pushed the
clock onto its line; a team marked by a white rule inside its panel, an underline having run
through the names; the urgent timer white on black with a beat of its own, the shared one
flashing red. Toy bricks' score bar: every shape on a light stud tile, a team member's swatch
too. Stained glass's trees: four leaf panes, three reading as a fleur-de-lis and five too fine at
eight players.

**Measured** afterwards on a quiet machine, eight players, `&perf=1`: every changed style at 60
fps but Chocolate, 58–59 — and Chocolate measured the same with S9's file swapped out (render
6.10 ms before, 5.98 after), so its cost is older; it and Blueprint's vertices are PLAN §11's
item 3. Render a frame: Sakura 2.66 ms, Opera 2.79, Office 1.81, Halloween 2.55, Under the sea
3.22, Oktoberfest 2.84, Christmas 1.85, Electric 1.83, Noir 1.62, Stained glass 1.72, Toy bricks
1.73. Not seen in motion: a shot taking one of the new walls' blocks, a player out in the new
walls; the silenced Sakura guns were seen with every third gun forced silent for a moment.

## 13c. Three teams of two on a wide map (2026-10-09)

The ring of six (12zs) put one island at the top and one at the bottom, two down each side, and
was as tall as it was wide — 80x86 — which a wide screen fits badly. The users asked for one
island at each side and two above and below, pushed together, the gap configurable.

Measured first (seeds 1–3, centre distances, the worst difference between two teams' sorted
distances): **turning the ring** a twelfth puts the islands where asked and gives 84x74, still
fair; **squashing it** vertically does not lower it — the corner islands overlap the side ones
in height, so the radius grows sideways instead (132x72 at half height). A side island can only
come in beside the rows once they are an island's height and two channels apart: there the six
are **a flat hexagon**, 74–87 x 70–74, fair to 7–9 tiles. Any closer and the side islands must
stand outside the rows, **compact** at 106–111 x 46–50 but unfair: 26 tiles between seatings
side by side, 46 between opposite ones, a side island's partner 84 tiles off where a top pair's
is 28. Between the two, a gap adds height and nothing else.

The users chose the compact layout, a little taller than its minimum: a pattern kind of its own,
`hex`, with `rowGapTiles` 8 (106–111 x 52–56), its side islands as far out as keeps every
neighbour alike once the rows allow it and otherwise just clear of them (`hexPlacements`), in
ring order so the seatings read as on the ring. The ring stays for three players. The test of
equal standing now holds the four-team grid alone; the hex's own test checks its shape, and that
at a gap of an island's height and two channels it is the flat hexagon, neighbours alike.

## 13d. v0.8.5 (2026-10-09)

Released with the day's work since v0.8.4: one tournament lobby for host and teammates in two
tabs (12zr, protocol 20, so v0.8.4 pages and servers cannot meet it); fair seating for four
teams of two and the compact hex for three (12zs, 13c); the crown smaller and the style pass,
every style but Minimal reviewed and finished (12zt–12zz, 13a, 13b). The game's rules and bots
unchanged.

## 13e. Random looks repeated: Pixel's and Night's never finished making (2026-10-09)

The user watched a three-player bot match with Random for both looks and listed the 21 looks
shown: five times a look came round in the style it had the round before, and Pixel, Night and
Electric never came at all. The bag itself was sound — 2 000 matches simulated through
`LookRotation`, drawn as the match screen draws, first repeated on the twentieth look, after all
nineteen. Logged in the page instead: every style's next look was made and ready within half a
second, but Pixel's and Night's never were. Their board layers were done at once; the first
render offscreen (`warmChains`) split every container of more than one child into a chain a
child, and their tile layers are six thousand sprites — 6 336 and 6 423 chains, one a frame,
each hiding all its siblings: a minute and a half and more, long after the banner. A look not
ready by its banner is not put on screen, so the old one came round again, and the next round's
making dropped the unfinished one with its style; a making overtaken still went on to draw a
build look and threw it away (Noir, in the log), which is where Electric went.

Now only a container's drawings are warmed one by one — their first render, cutting them into
triangles, is what costs — and its sprites together, the container whole after its drawings;
Pixel and Night are ready in well under a second, as every other style, and in a logged match
of Night, Pixel and Minimal drawn by turns every look was ready before its banner. A round's
making that a newer one overtakes now stops before drawing its build look.

## 13f. Music at once, a Sharpness setting, and Chocolate's and Blueprint's frames (2026-10-09)

**Music.** The users asked for the music to start as the page opens, where a browser starts no
sound before a click. The audio context is now made at boot (`app.ts`): where the browser lets
the site play sound unasked — a site permission, Chrome's own judgement of a much-used site — it
runs at once; elsewhere it waits suspended and the first gesture resumes it, as before. A cue is
dropped while the context is not running, since cues started in a suspended context all sounded
together as it resumed; music may wait in it and starts as it does. The desktop app's game window
(`play-here`) is given `autoplayPolicy: 'no-user-gesture-required'`, so there the music always
starts at once. Checked in headless Chrome under both policies: running at load where allowed,
suspended otherwise.

**Sharpness** (`sharpness.ts`): Sharp or Fast beside the Effects in the menu and pause menu,
the renderer's resolution the screen's density up to 2 or 1, resized at once mid-match
(`onSharpness`). On a density-2 screen the board's canvas is 2400x1600 Sharp and 1200x800 Fast for
a 1200x800 window: a quarter of the pixels to fill.

**Chocolate** was the dearest style at eight players (render about 6 ms, 58–59 fps, 11 700
vertices rebuilt a frame). Two causes: still things redrawn every frame — the fountains (6 500 of
the effects layer's 8 200 vertices), the bite marks piling up over a round, the shots, the fall's
streams, the crowns — and, the larger, Pixi rebuilding the whole stage's draw list every frame,
because one of the 500 swirl stamps changed shape nearly every frame as each turned on its own
beat (`_buildInstructions` 178 ms a second in a CPU profile). Now the fountains' still parts are a
`Graphics` a castle redrawn only as a fountain starts or stops, jets and drips stamped; bites,
crowns and the fall's streams behind keys; shots stamped in shot order; and the swirls in 16
render groups whose turns step together a sixteenth apart, so about one group of 30 re-sorts a
frame. Measured on a quiet machine: render 3.37 ms, 2 470 vertices a frame, 60 fps. Visible
differences: sizes rounded to an eighth of a pixel, a melted swirl replaced up to a quarter second
later, a group's swirls stepping together.

**Blueprint** rebuilt about 11 600 vertices a frame: the eraser's smudges (7 300, two ellipses a
shot-away block redrawn all round), the layer over the guns (4 200: crowns, every fading revision
cloud, every shot head), and the ship's dashed course and the sealed keeps' fills. Now the smudges
are one stamped shape placed again only as they change, the crowns keyed, each revision cloud a
`Graphics` of its own drawn once and faded by its alpha, shot heads stamped, the keeps' fills keyed
and the ship's course redrawn as it passes a dash. Measured on a quiet machine: render 1.90 ms,
1 155 vertices a frame (from 2.6 ms). Visible differences: a shot's head now over every trail, a
landing ring under older breaches' clouds.

Both done by agents on their own files at once, each checked by eye in before and after
screenshots, then measured again here. What they found in shared code is PLAN §11 item 3's
smaller leads. **The bots' planning off the page's thread**, the larger lead, was planned in
detail and is PLAN §11 item 3, to be built in a session of its own.

## 13g. v0.8.6 (2026-10-09)

Released the same day as v0.8.5 for its fixes: Random looks that came round again (13e), the
music starting at once where the browser allows and always in the desktop app's window, a
Sharpness setting, and Chocolate's and Blueprint's frames cut to the other styles' (13f). Protocol
20 as v0.8.5; the game's rules and bots unchanged.

## 13h. The tournament tests' feedback: the end for teammates, and Noir calmed (2026-10-09)

**A teammate stuck after the last match.** Between matches a teammate's page leaves the summary
when the host's page sends the room the next match's table. After the last match — the
tournament won, or the host's team out — there is no next table: the host's page closed the room
and showed the end to the host alone, and the teammate waited on "The host goes on" for good,
holding a save from before the final. Now the host's page sends the finished save alone as the
room closes (`tournamentEnd`, protocol 21, the server passing it on as `tournamentSave` only from
the host and only once the match is over), and a teammate's page shows the same end screen
(`showEnding`, shared). As a safety net, a summary whose host has left — any room's, not only a
tournament's — drops the waiting button, leaving Back to menu.

**Noir**, four complaints of the testers: the top bar stretched its panels across the whole
width where every other style sets the phase left and the roster right (now as the others); its
white paper glared above the dark board (now dark grey); the impact frame, a white flash with
ink speed lines at a share of hits, was too much, while the sound words were liked — the frame is
gone (`impactFrameMs` removed) and the words come at 0.4 of wall hits rather than 0.15; and the
banner's venetian-blind slats were too busy — now a plain strip of ink ruled in white. The final
round's lightning is kept. Checked by eye in screenshots; the teammate's end is tested at the
room, not yet seen in play with two pages.

**A tournament seemingly lost across versions** was not: a save lives in the local storage of the
address the game is played at, port included, so a page at another port or in another browser
starts with an empty list. The save from 0.8.4 was intact in the desktop app's storage and reads
under 0.8.6.

## 13i. A Ready button, and favourite looks (2026-10-10)

Two features asked for together, their questions settled with the user before building.

**Ready.** A room's guests now say they are ready where the host's Start is (Ready, then Not
ready to take it back), every seat but the host's shows `ready` or `not ready`, and the host's
Start stays off with "Waiting for N players to be ready" until none is left. The host's Start is
their own ready, and bots are always ready. The server refuses a `start` while any guest is not
ready (`Room.everyoneReady`), not only the button. The `ready` flag and message had been in the
protocol since the first rooms, stored and cleared but never read; no new message, so protocol
21 as 13h. Being moved by the host to another seat asks for ready again — the seat is the team
agreed to — while a change of settings keeps everyone ready, or a host trying a few would have
every guest clicking after each. A tournament's teammates ready up as any guest; a match's end
asks again of everyone, as before; a guest who leaves no longer holds the table up. A local
table has no guests and no ready.

**Favourite looks**, declined in 12b while there were ten styles and asked for now at nineteen.
A heart in each card's corner of the gallery but Random's, with ♥ All and ♥ None beside the
title; clicking a heart never chooses the style. One set for both looks, kept in the browser
(`bollwerk.favourites`), never sent. Random draws only from the favourites made for its look
(`drawnFrom`), or from all its styles when none is; one favourite is the only style used, for
both looks if both are random, even the one a fixed look has. With two favourites and both looks
random a look keeps its style rather than take the other's, so every banner still changes
something. `LookRotation` reads the favourites at every banner and starts a new cycle when they
change, so hearts given in the pause menu's gallery count from the next banner. Checked with two
pages against a built server, and the gallery by eye.

## 13j. v0.8.7 (2026-10-10)

Released for the tournament tests' feedback — the end shown to the teammates too, and Noir
calmed (13h) — and for the Ready button and favourite looks (13i), both tested and approved by
the user. Protocol 21, so a v0.8.6 page cannot join a v0.8.7 room; the game's rules and bots
unchanged.

## 13k. The bots in a worker, and three rendering leads (2026-10-10)

PLAN §11 item 3, built in one session from its seven work packages, the user having waived the
check and go-ahead after each.

**Lockstep.** An offline match's bots — a single match, a rematch, a tournament's match played
here — plan in a Web Worker, and the page waits for them as it waited while they thought over
several frames, but with the screen drawing. The page alone holds the match: it sends the
worker a tick's turn with the person's moves on it (`turn`), the worker plays those on its
mirror, runs the bots in `turnOrder` and steps (`BotTable`, `client/src/bots/`, pure and tested
without a worker), and answers with the bots' accepted actions and, every 30 ticks, the mirror's
hash; the page applies them, steps, checks the hash and sends the next turn at once if time is
owed. Late answers applied ticks on were rejected in the plan: bots would react by the machine's
speed and a match would no longer follow from its seed. So the bots play action for action as on
the page's thread, and no soak was needed.

**One turn loop** (W1). `botTurns` takes a tick's turns from a given one, stopping when asked,
and is called by the worker's `BotTable`, the page's `ThreadDriver` (today's frame-spread loop,
moved out of `LocalMatch` unchanged) and the dev fast-forward. `LocalMatch` is a host of a
`BotDriver` (W2): the refactor gave the same recording and hash as the old code, seed 7 at
`[4, 6, 8]` over 3 000 ticks, and a fast-forward to round 3's combat the same state.

**What changes for a person**: a move made while a turn is out is applied at the start of the
next tick, where it was applied at once between bot turns; the session already ignored refusals,
and the recording, being what the page applied, stays exact.

**Fallbacks.** The worker is used where `Worker` exists and the address has no `&bots=thread`.
No `ready` within 3 s, or no answer within 2 s (and in both cases at least four frames, so a page
itself blocked is not mistaken for a quiet worker), a `failed`, an error, a refused action or a
hash mismatch: the worker is ended with a warning and a `ThreadDriver` goes on — from tick 0 the
very same bots, mid-match new ones seeded from seed and tick, their memory of the match lost. The
time owed while waiting is dropped rather than played through in a rush. A dev fast-forward
(`&snapshot=`) keeps the bots on the thread (`localMatchFor(…, worker)`). One worker serves the
page, each match a new generation, so a late answer is never taken for the next match's; a
failed worker is ended and the next match makes another. Pause sets `LocalMatch.halted`, so no
turn is sent; the match screen's cleanup, leaving and the match's end send `dispose`.

**Tests**: `BotTable` gives the page's hash on `init`, exactly `takeBotTurns`' accepted actions
for 1 500 ticks, drops stale turns and fails on a refused move; `WorkerDriver` over a transport
of timers at seeded random delays plays the same 3 000 ticks as the thread, line for line and
hash for hash; a person clicking four moves a frame, most of them while a turn was out,
replays with no refusal or mismatch; pause sends nothing; a disposed match ignores its late
answer and the next plays on the same worker; and three failures — never ready, a wrong hash at
tick 900, an answer lost at tick 300 — fall back with the recording exact.

**Checked in a browser**: a watched match at eight players in the built server and the dev
server (the worker a 270 kB asset of its own, `worker.format: 'es'`; the server's and desktop
app's bundles do not contain it); the worker closed from outside mid-match, the page falling
back after its 2 s and playing on; `&bots=thread` and `&snapshot=` with no worker; leaving
mid-match and starting another, the one worker reused. The recordings of those matches, the
fallbacks' included, replayed exact. Not tried: the desktop app, which loads the client from
`http://localhost` like the built server.

**Measured** (W7) by the user, on an AMD Renoir integrated GPU at 2341x1160, Medieval at eight
players, seed 7, each window of 30 s opened at the first build banner (`&bots=thread` before,
none after; answers are applied and stepped between frames, counted to "sim" through
`LocalMatchOptions.timed`):

| link                   | "sim" p99, before → after | "sim" worst | frames over 33 ms |
| ---------------------- | ------------------------- | ----------- | ----------------- |
| watched                | 13.2 → 3.0 ms             | 28.1 → 7.6  | 2 → 1             |
| a person against seven | 12.0 → 2.7 ms             | 24.5 → 7.7  | 2 → 1             |
| watched at `&speed=4`  | 15.5 → 4.9 ms             | 34.8 → 17.3 | 22 → 14           |

The page's heap fell from 160–210 MB to 80–140 MB, the bots' memory now the worker's. The
target, a worst under 4 ms, was met by the p99 but not the worst, and what is left is not the
bots: timed in Node at eight bots, a tick's `step` costs under 0.25 ms and the hash every 30
ticks up to 1.3 ms, but the step that ends a build phase, resolving every island, 1.4–7.6 ms
once a round. That is the simulation's own, a matter for `sim` should it ever be felt.

**Combat juddered with the worker**, the build phase smooth either way, as the user felt it
though no figure showed it: a tick taken from the clock leaves the accumulator at once, and
with the worker the state steps only when the answer comes, after the frame is drawn. A frame
drawn with a turn out — every other frame at 60 fps — showed the tick before at its start
rather than its end, so shots and banners were drawn at 0, 1.5, 1, 2.5, 2 ticks. `tickFraction`
is now 1 while a tick is taken but not stepped, and a test checks that the drawn time never
goes back, with the worker and with the thread spread over frames (which had the same fault,
rarely seen).

Felt again by the user with the same links: combat and the banners as smooth with the worker
as with `&bots=thread`. Item 3 closed.

**The smaller rendering leads** (ARCHIVE 13f):

- **The crowns keyed** in every style: `MainCastles` in `theme.ts` holds them in a `Graphics` of
  their own, redrawn only when one changes, as Blueprint and Chocolate had done alone. Each style
  places it where it drew the crowns, and what it drew after them in the same `Graphics` moved to
  one above (`aboveCrownsGfx`, or a named one — Undersea's and Office's `shotGfx`, Sakura's
  `carpGfx`, Halloween's `lanternGfx`), so the draw order is unchanged; where the crowns came
  first or last in theirs, no new one was needed. Done by four agents on their own files.
- **An empty `Graphics` left alone** by its frame's clear: `clear()` marks a drawing changed even
  when empty, and Pixi then rebuilds its render group's draw list. `clearDrawn` clears only a
  drawing with something in it (dropping an open path and transform either way), at the 133
  per-frame clears in the styles.
- **A stamp's skew reset** by `Stamps.place`: one fitted by a matrix kept its skew when reused,
  which Chocolate had worked around by hand.

## 13l. v0.9.0 (2026-10-10)

Released for the bots' planning in a Web Worker in local matches — "sim" p99 at eight players
from 12–16 ms to 3–5 ms, combat as smooth as before by the user's feel — with the crowns keyed,
empty layers no longer rebuilt and a stamp's skew reset (13k). A minor version rather than a
patch for the change in how every offline match runs. Protocol 21 as v0.8.7, so the two play
together; the game's rules and bots unchanged.

## 13m. The tournament's play-testing closed (2026-10-10)

The users' play-testing round, TOURNAMENT T8, ran from 2026-10-08 alongside 12zp–13l, its
feedback triaged with them and built as it came (12zl, 12zp, 12zr, 12zs, 13h). After several
more tournaments the user reported that everything works, and closed it: tournament mode is
done, T1–T8, and PLAN §11 no longer carries it.

## 13n. Every style's terrain in strips of rows, and wipes measured (2026-10-10)

The user reported that look changes still stutter a little, most in the costly styles, Opera and
Office, and felt it for the whole of a wipe rather than at its start. PLAN §11 had one lead left:
each style's terrain was one drawing.

**Measured first** with a script driving a watched eight-player match at double speed on this
machine (Ryzen 4000-series, Radeon Vega 6), recording each frame's interval, its work, the
effects' and the render's share and whether a wipe was on screen. Headless Chrome told little:
without a wait for the GPU every frame met 60 fps, and with one (a `readPixels` after each
render) every frame was inflated. In a visible window at 1600×900 every wipe held 60 fps, Opera
and Office included, and the banner's line moved by an even step every frame — so the bots'
lockstep never stalled it; only a new random look's first wipe frame ran long, 50–83 ms. At the
user's 2560×1440 ordinary play already dropped about three frames a second, and wipes about as
many, but for those with Sakura. The effects were 1–3 ms of a wipe's frame, so culling them by
the line, the first idea, would have saved nothing.

**Each style's terrain, whole** (eight players, 1600×900, headless with the GPU waited for): drawn
in 1–54 ms (Night 54, Glass 46, Opera 43, Pixel 35) and its layer first rendered in 12–118 ms
(Chocolate 118, Sakura 99, Glass 85, Undersea 79, Opera 74) — one piece each, which neither the
draw budget (`withDrawBudget`) nor the warming a piece at a time (`Scene.warmChains`) could split.

**Built** (`render/terrainStrips.ts`): `TerrainStrips` draws a style's terrain as a plan —
whatever is worked out across the board, once — and passes, one for each fill or stroke of the
old drawing, each over eight strips of rows into a `Graphics` of its own. Every strip of a pass
comes before any of the next, a container a pass, so the shapes are laid down in the order the
old loops drew them; a pass with several fills (a tint a player) is one only where its shapes
never overlap. A drawing the budget cuts short is taken up where it stopped while the board and
the view are unchanged; any other call draws it all again. `outOfBudget` in `islandParts.ts`
serves both. The scene warms a strip of every pass together: `warmChain` now takes the pieces to
render and keeps visible only them and what lies above them. Pixel and Night lay sprites in a
render group a strip; their farmland and lighthouse towers are a whole pass above the tiles.
Office and Minimal were converted by hand, the other fifteen by five agents in parallel to the
same rules, and Pixel and Night by hand.

**Checked pixel for pixel**: each style's terrain extracted on its own at eight players
(1400×900) and at three (1100×850), before and after — all seventeen drawn styles identical,
"0 of 255" everywhere; Pixel and Night, whose sea and surf animate, against the old code run
from a worktree, within the same 2–4 levels two runs of the old code differ by. Sealed ground and
walls of every style were compared too, since Glass's pane drawing serves its sealed ground as
well: identical.

**After**: the longest single call drawing a terrain under the budget is the plan and its first
strip, 2–27 ms (Glass 27, Night 27, Opera 21, Blueprint 17, Pixel 16; the rest 14 or less); each
piece's first render is a strip, though the headless measurement carries a floor of 15–17 ms an
offscreen render. **In a visible window at 2560×1440**, the same seeded sequence of Random looks
through seven wipes, old code against new: frames over 50 ms in wipes 5 → 3, in the rest of play
11 → 8; over 33 ms 8 → 6 and 23 → 16; dropped frames a second in the rest of play 2.1 → 1.7. One
run each, so tendencies.

**The same run corrected the earlier finding**: with this sequence's heavy pairs — Sakura with
Halloween and with Undersea, Cartoon with Undersea, Chocolate with Office and with Glass — the
wipes averaged 20–22 ms a frame for their whole two seconds and dropped about 9.5 frames a
second, against about 2 in the rest of play, old code and new alike. That is the stutter the user
felt. The frame's CPU work stays at 8–15 ms, so it is the GPU's: both looks are rendered whole
during a wipe, each only masked to its side of the line. Hiding what lies wholly on the other side
is the lead, now that the terrain's strips and the islands' parts make it possible: designed in
PLAN §11 item 3, to be built in the next session (the user's decision).

## 13o. Wipes cut by the scissor, not masked (2026-10-11)

PLAN §11 item 3: a wipe between two heavy looks dropped frames throughout at a large window
(ARCHIVE 13n). The design was to hide, on each frame of a wipe, the terrain's strips and the
islands' parts lying wholly beyond the line, so each look would draw about its own share.

**Built first as designed, and measured not to work.** Each look hid the strips and islands a
margin beyond the line, by their bounds (a strip's declared rows would not do: Blueprint draws its
contour rings in the strip of their topmost row and its upright grid lines whole with the first),
and flipped each only once a wipe. It was checked to be hiding what it should, 80 of 130 pieces
mid-wipe, and gained almost nothing: Sakura to Undersea, wipes 22.4 dropped frames a second as
before, 20.3 with it.

**The measurement's first lesson: one run decides nothing, and the load must be there.** At
2560×1440 two runs of the same code gave 12.0 and 6.4, and the old code went from 16.8 in the
morning to 0.4 later in the same session, the machine having become faster — so at that size the
GPU was no longer the limit, and old and new could not be told apart. The runs that decided were
at 2560×1440 with a device scale of 1.5 (3840×2160 rendered), two or three of each, alternating.

**The diagnosis**, hiding parts of the leaving look during its wipes (Sakura to Undersea, DPR 1.5,
two runs, dropped frames a second): nothing 24.6 / 20.3; its terrain's strips 11.8 / 6.6; the rest
of its terrain layer (the sea's animation) 21.1 / 16.2; its effects 21.9 / 17.4; all its board
layers and effects 5.9 / 1.2; its whole root 5.3 / 2.0; one style for both looks 0.2 / 0.0. Hiding
the leaving look's strips whole helped, but hiding each strip only beyond the line did not: the
cost was not in what was drawn beyond the line but in the pixels of it. In Pixi v8 a `Graphics`
mask is a stencil (it has a scissor mask class but no pipe for it): every shape of the masked-off
side is still rasterised and tested, and most styles' terrain begins with a full-board fill, drawn
whole in the first strip and so never hidden by the culling. Frames with a change of visibility
were no slower than the others (18.5 ms the next frame against 18.7), so the rebuilt draw lists
were not the cost either.

**Built instead** (`Scene.render`): during a wipe the stage is rendered twice, each pass with one
look shown and the GL scissor cut to its side of the line — the line in the canvas's pixels,
shaken as the stage is, counted from the foot as GL counts — and the scissor off again before
anything else renders; Pixi never sets it itself. Each look's root is a render group, so hiding
one per pass rebuilds only the stage's short list. The masks remain for a renderer without a
WebGL context, and are no longer drawn otherwise. Mask against scissor, Sakura to Undersea at DPR
1.5, two runs each: masks 22.4, 22.4; masks with the culling 20.2, 20.3; scissor 9.6, 9.1;
scissor with the culling 9.6, 8.9 — mean wipe frame 26.6, 25.2, 19.8 ms, the rest of play about 19.
The culling was taken out again, the user's choice: no gain under the scissor for its code.

**Checked pixel for pixel** in the page at several moments of wipes: the scissored frame against
the arriving look rendered alone above the line and the leaving one alone below it, with the stage
offset as the shake moves it and without, at DPR 1 and 1.5, in Sakura/Undersea, Pixel/Cyberpunk,
Night/Electric, Cyberpunk/Night and Electric/Cyberpunk, the last two with bloom on (effects
High): every pixel identical, the scissor off and both looks shown after each frame. The camera's
zoom is under the stage and the scissor in screen space, so the zoom onto a winner does not enter.

**After**, the old code from a worktree on port 5174 against the new, the same seeded sequence of
Random looks as ARCHIVE 13n's run (Cyberpunk/Halloween, Sakura with Halloween and Undersea,
Cartoon with Undersea and Office, Chocolate with Office and Glass), 90 s, two runs each. At
2560×1440 and DPR 1.5: wipes 20.0, 18.7 dropped frames a second → 7.6, 6.6, against the rest of
play's 5.1–5.6; mean wipe frame 25.0, 24.2 ms → 19.1, 18.7, the rest 18.2–18.4; wipe frames over
50 ms 5, 3 → 2, 1. At DPR 1, where on this day the old code too was near 60 fps: 1.3, 1.0 → 0.6,
0.6. `tools/wipes/measure.mjs` takes `DPR` for the device scale.

## 13p. v0.9.1 (2026-10-11)

Released for the rendering of looks changing: every style's terrain drawn in strips of rows, so a
new look's terrain no longer costs one long frame (13n), and wipes cut by the scissor rather than
masked, so a wipe between two heavy looks costs about what the rest of play does (13o). A patch:
nothing but how frames are rendered changed. Protocol 21 as v0.9.0, so the two play together; the
game's rules and bots unchanged.

## 13q. The terrain cached as a texture: measured and dropped (2026-10-11)

An idea from the list of further improvements: since the GPU's limit at high resolution is the
pixels it fills (13o), and each style's terrain is many overlapping translucent bands, render a
look's terrain strips once into a texture (Pixi's `cacheAsTexture` on the `StripContainer`,
redrawn when the terrain is) and draw that one quad a frame.

**Measured** behind a temporary switch on one server, the seeded Random sequence of 13n and 13o,
2560×1440 at a density of 1.5, 90 s, three runs each, alternating: rest of play 1.9, 2.0, 1.8
dropped frames a second → 1.1, 1.1, 1.2; wipes 1.6, 1.6, 2.2 → 0.7, 0.7, 0.6; the render call's
CPU 4.4 → 3.7 ms a frame and the frame's work 7.2 → 6.2 ms (Pixi skips the terrain's
instructions). A small, consistent gain — on a day the machine held this load near 60 fps either
way.

**Not pixel for pixel**: the same frame rendered with the cache off and on, every pixel compared.
Sakura was identical at density 1, but its disc edges moved a device pixel at 1.5; Pixel, Opera
and Blueprint differed even at density 1 — mostly by 9–30 levels in fine detail, some edges and
grid lines a device pixel off (up to 174 levels there). An invisible anchor to pin the texture's
corner to a whole number of device pixels and pattern repeats, an exact resolution (the renderer
reports 1.0000000056) and nearest sampling changed nothing measurable: the differences come from
drawing into a texture and then onto the screen, inside Pixi. By eye at 1:1 the two were the same.

**Dropped**, the user's choice: a small gain against exactness, a screen-sized texture a look
(about 33 MB at 4K, 70–100 MB with Random looks) and the work to keep it right — off while the
camera zooms (2.4× in the opening, 1.35× onto a winner), and redrawn after `warmChain` renders a
single strip, which would otherwise leave the texture holding that strip alone. Worth taking up
again only if the rest of play is found GPU-bound on the testers' machines.

## 13r. Bots that miss as people do (2026-10-11)

PLAN §11 item 1, the user's task of 2026-10-06: bots were superhumanly precise in combat — their
one error, `aimJitter`, chose a worse target, never a worse shot.

**Measured first**, with a new script that follows every shot from launch to landing
(`tools/headless/src/shotStats.ts`): eleven recordings that still replay exactly (2026-09-30 to
10-09; the four of 09-28 are in an older format), 4,186 shots by the testers, 8,583 by bots.
Thomas is a good player but not a pro, Mausica a casual one. Where shots landed:

|            | on a wall | gone, own earlier shot | gone, anyone else's | beside a wall | farther, or sea |
| ---------- | --------- | ---------------------- | ------------------- | ------------- | --------------- |
| Mausica    | 57%       | 21%                    | 4%                  | 18%           | 0%              |
| Thomas     | 73%       | 14%                    | 3%                  | 9%            | 0%              |
| bots L3–L6 | 90–93%    | 0%                     | 7–10%               | 0%            | 0%              |

People miss in two ways only: a second click on the tile just fired at — 150–300 ms later
mostly, under 150 ms for 40% of Thomas's — and a tile beside a wall, never two tiles off nor into
the sea. Their own accuracy (a wall taken first by someone else not counted against them): Mausica
61%, Thomas 77%. Both are most accurate early in a combat phase (Thomas 82%, Mausica 62%) and
less so later (68%, 51–58%); bots the reverse, early shots of several bots meeting on one wall.
Thomas improved over the sessions, 68–76% on a wall in the room matches, 70–82% in the
tournament, his second clicks from about 18% of shots to 11%.

**Speed** is not where people and bots differ: flight time is the reload, and both fired about
3.3–3.4 shots a gun a combat phase. What differs is attention: a gun stood ready a mean of 561 ms
(Thomas) and 598 ms (Mausica) before it was fired, though they clicked every 167–200 ms. The
figure that sums up a combat phase is **walls destroyed per gun**: Mausica 1.90, Thomas 2.50,
the old bots L3 2.76, L5 3.01, L6 3.08 — even Level 3 out-shot Thomas.

**The build phase**, from the first write-up of the task (the recordings of 09-30 to 10-05):
bots within human range — pieces a build phase L3 13.6, L4 13.4, L5 14.2, Thomas 16.2, Mausica
12.8; median time between pieces L5 1.5 s, Thomas 1.1 s, Mausica 1.5 s; overtime for 5–7% of
pieces by everyone. Not human: bots choose their castle and place their guns at once (people
1.4–5.4 s for the castle, 4.4–5.7 s for the guns, against 0.4–0.9 s), and Levels 3–4 left half
their guns inert outside sealed ground or more (65–83% in the tournament), people almost none.
Thomas won all four tournament matches of 10-08 by 3.5 to 5 times the next team.

**Built, as the user decided** (`ai.aim`, `readyDelayMs`, `rivalDistanceExponent`):

- **Own accuracy** from 60% at Level 1 to 100% at Levels 9 and 10, linear between. A shot that
  misses (`Gunner.missed`) is, half the time, a second shot at the tile of the bot's last shot
  within a second, and otherwise a tile of land beside the wall aimed at that the rules allow. A
  perfect level draws nothing, so Level 10 plays exactly as before (its figures identical).
  Measured: L1 61%, L3 71%, L5 80%, L7 90%, L9 100%.
- **A gun is fired only once it has stood ready for `readyDelayMs`**: 500 ms at Level 1, 450 at
  2, 250 at 5, 150 at 8, 0 at 10 (a level between, by the table's interpolation). Slowing the
  clicking instead (`fireIntervalMs` 450 ms at Levels 1–5) was tried first and was the wrong
  knob: a cadence caps all of a bot's shots together, so a bot with more guns fired fewer per
  gun (L5 2.56 shots a gun, L1 3.23), and at 450 ms a bot fired at most 22 shots a phase where
  Thomas fired 35. `fireIntervalMs` stays the clicking speed, as before. At 500 ms for Levels
  1–5, Level 5 reached 2.31 walls a gun; at 250, 2.47 (both before nearness counted).
- **Nearness counts in choosing whom to shoot**: unweighed, bots at eight players sent 46–55% of
  their shots past their three nearest rivals, where Thomas sent 21%, and shot 41–44 tiles where
  he shot 32 — the longer flights cost them a third of their shots. The neutral rule's threat
  (sealed castles × 10 + guns), the strategic trait's leader and `aimJitter`'s worse target are
  now weighed by `(nearest / distance) ** 2`, so a rival twice as far must be four times the
  threat; the finisher hunts the weakest within twice the nearest's distance; a grudge is still
  carried across the map. With only the neutral rule weighed nothing changed (54% still beyond
  the third): a quarter of a Level 5's shots are jitter and half the rest its trait. At eight
  players the bots now shoot 33/25/18/24% at their nearest, second, third and farther rivals
  (Thomas 35/37/7/21%), 30 tiles away.

**Result**, walls destroyed per gun per combat phase (bot tables of one level, balanced, six
matches of four or three of eight):

|               | Thomas | Mausica | L1   | L3   | L5   | L6   | L7   | L9   | L10  |
| ------------- | ------ | ------- | ---- | ---- | ---- | ---- | ---- | ---- | ---- |
| four players  | 2.43   | 1.84    | 1.67 | 1.99 | 2.57 | 2.69 | 2.87 | 3.39 | 3.52 |
| eight players | 2.62   | —       |      |      | 2.39 | 2.57 |      |      |      |

Thomas at Level 5–6, a little below Level 5 at four players and at Level 6 at eight; Mausica at
Level 2–3. **The ladder held**: four-bot tables of Level L against L+1 in alternating seats, 24
matches a pair, wins old → new: 1–2 5:19 → 6:18, 2–3 7:17 → 8:16, 3–4 3:21 → 4:20, 4–5 4:20 →
3:21, 5–6 6:18 → 7:17, 6–7 7:17 → 7:17, 7–8 12:12 → 10:14, 8–9 5:19 → 4:20, 9–10 6:18 → 7:17.
That soak also covers the change of 2026-10-07 made without one (Levels 1–4's sloppy fits). The
task closed with this (the user's decision); the testers' next matches judge it in play.

## 13s. v0.9.2 (2026-10-11)

Released for the next test sessions with bots that miss as people do (13r): own accuracy from
60% at Level 1 to 100% at Levels 9–10, a gun fired only once it has stood ready, and nearness
weighed in choosing whom to shoot. The bots' strength changed at every level but 10, so a test
session should name the levels played; recordings of it measure against 13r with `shotStats.ts`.
Protocol 21 as v0.9.1, so the two play together; the game's rules unchanged.

## 13t. A hollow seal is worth less than a life (2026-10-11)

PLAN §11 item 1, direction 2. The first test match against v0.9.2 left a defensive Level 5 bot
with ten guns and none firing for three rounds; `tools/headless/src/botReplay.ts` (a recorded
local match played again with live bots, every bot action checked against the recording: exact)
showed why. Breached every round, its wall round a castle and its guns cost 22–28 cells against
a budget of its pace times `riskMargin` times the defensive `riskScale` — 56% of 11.9 pieces,
about 23 cells — so each round it sealed a cheap castle with no gun beside it, or began the gun
wall, ran short and switched to the cheap one late; its recovery branch began the gun wall only
after, with too little time left.

**The user's rule**: with a life left, a round held with a tiny seal and its guns dead is worse
than a round lost — a continue hands back a castle, a clean ring, the starting guns (3, and 1
more for each life the team has spent, at most 3) and round one's pieces. **Built** (`Builder`,
`freshStartGuns`, `gunsAfter`): a seal is hollow when the guns it keeps, plus the reward its
castles earn, are fewer than a continue would give. With no castle sealed and a life left, the
wall keeping every gun is tried at the bot's full pace, not only within its margin for risk;
`reseal` passes over hollow walls and weighs the rest at full pace, and when none of them fits
the phase builds toward the one keeping the guns, the round lost if it is not finished, rather
than seal a castle with nothing in it. With no life left, or no wall but hollow ones, nothing
changes. A test (`hollowSeal.test.ts`) fails with the rule switched off.

**Measured**, with a temporary switch per seat: one bot with the rule against three without,
48 four-bot matches a level, the seat rotating — wins 15, 10 and 13 at Levels 3, 5 and 7, fair
share 12 each (38 of 144 against 36), failed rounds within 0.7 points of the others'. And the
case it is for, a Level 5 breached by two Level 9s, 72 matches each way: mean score 921 with the
rule against 934 without, failed rounds 12.2% against 11.3%, guns firing 91% against 86%, castles
1.23 and 1.24, one knock-out each; the rule chose 354 times, 177 of them building toward a wall it
could not finish. So it does what it is for — no bot sits rounds on end with its guns dead, which
a person reads as broken and gets a free round from — at no measurable cost, and it does not
close the gap in points: a round lost scores nothing and the fresh ring is breached again, which
about cancels what the guns and clean walls bring the round after. **Kept**, the user's decision;
the gap is ambition (direction 4: every level walls 1.7–1.8 castles, Thomas 2.2–2.9).

## 13u. Ambition by level: the simple levers measured (2026-10-11)

PLAN §11 item 1, direction 4. Every level walls 1.7–1.8 castles and 117–146 territory points a
round in bot tables, where Thomas holds 2.2–2.9 and 301–433 (13t, `buildStats.ts`).

**Measured**: one bot changed against three unchanged, four-bot tables, 48 matches each at Levels
5 and 8, the changed seat rotating; each variant against a control on the same seeds (no change at
all, which itself read 16 wins of 48 and +12% points at Level 5 — the noise of 48 matches).

| variant                                              | L5 wins / score / castles | L8 wins / score / castles |
| ---------------------------------------------------- | ------------------------- | ------------------------- |
| control                                              | 16 / 1792 / 1.81          | 11 / 1805 / 1.75          |
| `maxCastles` +1, +2                                  | 16 / 1790 / 1.81          | 11 / 1805 / 1.75          |
| `widen` bolder (gain 1.1 → 1.0, reach 0.8 → 1.0)     | 11 / 1661 / 1.69          | 8 / 1599 / 1.59           |
| both                                                 | 11 / 1659 / 1.69          | 9 / 1604 / 1.59           |
| balanced expanding when sealed (`expandsWhenSealed`) | 14 / 1723 / 1.75          | 12 / 1874 / 1.79          |
| no thickening                                        | 8 / 1405 / 1.59           | 9 / 1691 / 1.71           |
| expanding, no thickening                             | 6 / 1339 / 1.56           | 10 / 1700 / 1.73          |

The cap never binds (identical at Level 8, as in 10s); a bolder widen reaches walls it does not
finish, fewer castles; dropping thickening loses — a thick wall is what stands after a barrage;
expanding when sealed is within noise. None raises the castles held. **Why**, from Bot 3's build
phases in the test match (`botReplay.ts`): every round opens breached, and two thirds of the phase
go on the repair, at about two cells a piece, since pieces rarely fit a gap exactly — a bot has
little time left for ambition whatever its settings, and in bot tables every bot is breached every
round.

**Pace**, from the recordings (median time between a person's pieces, by the size of the piece
laid): Thomas 800, 967, 967, 1267 and 1633 ms for one to five cells, about 650 + 190 a cell;
Mausica 1233–1967 ms, about 1050 + 180. A bot is set as `placementBaseMs + placementPerCellMs ×
cells` — 420 + 360 at Level 5, 750 + 500 at Level 1 — and charges the wait after a piece by the
size of the piece just laid, where a person's time goes on fitting the piece in hand. So bots are
about as quick as people with a one-cell piece and much slower with four and five cells (a Level
5's median gap 1.5–1.9 s against Thomas's 1.0–1.6), and lay 13–14 pieces a phase to his 16.
Nothing changed; the temporary switches were removed.

## 13v. Bots build at people's pace (2026-10-11)

PLAN §11 item 1, direction 3. A person's time between pieces grows with the piece in hand
(13u); a bot charged its wait after a piece by the size of the piece just laid, and was set far
slower per cell. **Built**: a bot's time now goes on the piece in hand (`Builder.readyTick`):
`placementBaseMs + placementPerCellMs × its cells` after its last piece, or after the build phase
begins — so a bot no longer lays its first piece at once either. **Tuned**, the user's targets:
Thomas's pace at about Level 6, Mausica's at about Level 3. Anchors, base and per cell, ms: Level
1 1300 + 200, Level 2 1150 + 190, Level 5 600 + 200, Level 8 400 + 170, Level 10 300 + 150 (were
750 + 500, 600 + 420, 420 + 360, 360 + 320, 300 + 270). `buildStats.ts` measures the median time
before a piece by its cells, for recordings and bot tables alike:

|         | 1 cell | 2    | 3    | 4    | 5    |
| ------- | ------ | ---- | ---- | ---- | ---- |
| Thomas  | 800    | 967  | 967  | 1267 | 1633 |
| Level 6 | 733    | 900  | 1100 | 1300 | 1467 |
| Mausica | 1267   | 1367 | 1533 | 1667 | 2167 |
| Level 3 | 1167   | 1367 | 1533 | 1733 | 1933 |

**What the ambition levers could not do, pace did** (four-bot tables of one level, six matches
each): territory points a round Level 1 85, 3 149, 5 194, 6 211, 8 266, 10 358 (all levels 117–146
before); castles sealed 1.3 at Level 1, 2.0 at 5–6, 2.4 at 10; pieces a phase Level 6 16.0, Thomas
16.2; in round 1 Level 6 21.3, Thomas 22.3. Failed rounds 8–12%, as before. **The ladder held**:
Level L against L+1, 24 four-bot matches a pair, wins 2:22, 10:15, 9:15, 8:16, 4:20, 6:18, 4:20,
7:17, 4:21 (was 6:18, 8:16, 4:20, 3:21, 7:17, 7:17, 10:14, 4:20, 7:17) — gentler in the middle,
the old near-tie at 7–8 now clear, and Level 1, the slowest builder by far, steeper below 2. The
sloppy-fit test now steps the clock to the bot's first piece.

## 13w. Tournament mode's design, moved here from TOURNAMENT.md (2026-10-11)

`docs/TOURNAMENT.md` held tournament mode's design as agreed with the user (2026-10-08) and its
plan in eight work packages; all eight are done, so it was retired and its design kept here, as
the one description of how a tournament works. Code comments name its sections as `ARCHIVE 13w
§1.x`. The work packages: T1 the tournament core (12ze), T2 ratings and names (12zf), T3 fixed
tables (12zg), T4 saves and the menu (12zh), T5 the flow offline (12zi), T6 online (12zj: protocol
18, the host's table sent to the room, teammates joining by its code; the host leaving a match
before its end closes the room and the replay opens a new one, the user's choice), T7 texts, help
and documentation (12zk), T8 the users' play-testing (13m). Later rounds of feedback: 12zl, 12zp,
12zr.

A tournament is a run of matches against a field of named bot teams, played by one team of
people and their bots. It has an optional league stage first, then a knockout bracket, and it is
saved between matches so it can be resumed later. Every match a person plays is an ordinary match
under the current rules. Every match without them is decided by a quick roll. Like PLAN.md, the
design says what is configurable and why, and leaves the values to `config/*.json`.

### 1. The design

#### 1.1 What a tournament is

- **Strictly cooperative.** The host's team is the only team of people. Everybody else is a
  bot, in teams generated when the tournament is made. A tournament of team size 1 is
  single player.
- **The schedule is made once, at creation**: every team and its name, every bot's name,
  level and personality, the league's matchdays and the bracket's shape. Nothing about the
  opponents changes over the tournament. Which team meets which in the bracket depends on
  results, but the bracket's shape does not.
- **Saved on the host's computer**, in the browser's local storage (the desktop app's window
  counts). Saved after every match, deleted when the tournament ends either way.
- **One deterministic stream.** The tournament has its own seed. Every draw (field, names,
  levels, personalities, pairings, map seeds, quick rolls) comes from a stream named for what
  it decides and where in the schedule it falls. Reloading, deleting and resuming a copy, or
  replaying a match therefore changes no result that was not the host's to change. The
  simulation is untouched. All of this lives outside `sim`, but it keeps the same discipline:
  no `Math.random` or `Date.now`, apart from a save's "last played" date.

#### 1.2 Settings, chosen once at creation

| Setting           | Values                       | Notes                                                                                                                             |
| ----------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Team size         | 1–4                          | Constant for the whole tournament.                                                                                                |
| Team name         | text                         | Team size 2 or more only. At size 1 the team is the player.                                                                       |
| Your team's bots  | a name and level each        | One per seat beyond the host's. Fixed for the tournament, like everyone else's.                                                   |
| Opponents' levels | a range, _x_ to _y_          | Each opponent bot is dealt a level in the range.                                                                                  |
| Archnemesis       | on/off, and a name           | One bot at _y_ + 1, the leader (first seat) of its team; his teammates at _y_. Needs _y_ ≤ 9.                                     |
| Length            | Short, Medium, Long          | Sets the field size, which is not shown (§1.3).                                                                                   |
| League stage      | on/off                       | §1.4.                                                                                                                             |
| Knockout          | single or double elimination | §1.5.                                                                                                                             |
| Match size        | min–max teams a match        | Shown only at team sizes 1 (2–8 teams) and 2 (2–4). Sizes 3 and 4 allow only two teams a match, so every match is 3 v 3 or 4 v 4. |
| Rounds a match    | 1–15                         | One value for every match, the final included (`tournament.maxRounds`).                                                           |
| Lives             | 1–5                          | Each player's, as in the lobby: continues 0–4, three lives by default.                                                            |

Not settings, on purpose: the league's points (§1.4), tie-breaks (§1.6), and the field size.

#### 1.3 Length

Length is measured in **the matches the host's team plays if it wins every one**:

|        | League matchdays | Knockout rounds |
| ------ | ---------------- | --------------- |
| Short  | 2                | 2               |
| Medium | 3                | 3               |
| Long   | 4                | 4               |

The numbers are config, not code (`tournament.lengths`). **Each knockout round's match size
is drawn once at creation**, within the min–max, and holds for every match of that round, so
the bracket stays regular. The knockout field is the product of those sizes, counted in
teams. With a league, the field is larger and the league's table decides who goes through
(§1.4). Without one, the field is exactly the knockout field.

A field can grow large: four rounds of eight-player free-for-all is 4,096 teams. Quick rolls
cost nothing, but names run out, the save is kept whole in the browser, and nobody needs that
many. So **`tournament.maxField` caps the knockout's field, hard**: while the product is over
the cap, the largest round size is lowered by one, never below the minimum; if every round is
at the minimum and still over, **rounds are dropped until it fits**. With the cap at 128 that
happens only for a minimum of four teams a match or more in Long, and six or more in Medium,
where a match knocks out three or more teams at once. (Accepting the field as it was, the first
design, gave 8,192 teams with a league and a 2 MB save, where a browser keeps about 5 MB for
everything; ARCHIVE 12ze.)

#### 1.4 The league stage

- **Matchdays.** On each, every team plays one match against opponents drawn at random from
  the whole field. **Each matchday has one match size**, drawn within the min–max among
  those that divide the field, as each knockout round has one — three teams or more where any
  such size divides it (`leagueMinTeams`, ARCHIVE 13zb). A team meets the same opponent twice
  only if the draw cannot avoid it.
- **Points: one for every team you finish ahead of.** A win in a four-team match is 3, a win
  in a two-team match 1, last place 0. With one size a matchday a win is worth the same to
  everyone that day, so **a team that wins every league match always goes through**: the
  unbeaten can never outnumber the places. (Sizes mixed within a matchday, the first design,
  let 5% of unbeaten hosts miss the cut in a Short league; ARCHIVE 12zf.)
- **One table.** Ranked by points, then matches won, then head-to-head among the teams still
  level, then **Buchholz** (the sum of the points of every team you met), then placings (most
  second places, then thirds…), then a seeded draw (ARCHIVE 13zb; until then points, Buchholz
  and the draw, which a save from before keeps). See the note below on why no tie-break uses
  match scores.
- **Who goes through:** the top _K_ after the last matchday, _K_ being the knockout field.
  The league field is `tournament.leagueFactor` × _K_, which every knockout size divides.
- **The host's team plays every matchday.** It is out if it is not in the top _K_ at the end.
  It plays on even when it can no longer reach the top _K_: there is no early "you cannot
  qualify", which would be cruel to work out and confusing to show.

> **Why Buchholz and not total match score.** Quick-rolled matches produce placements, not
> scores. A table tie-broken on scores would compare the host's real points with numbers
> invented for the bots. Buchholz is the usual tie-break in Swiss-style leagues: it rewards
> having met strong teams, needs only placements, and is fair to every team.

#### 1.5 The knockout

- **Seeding.** After a league, by its table, in standard seeding so the top seeds meet as
  late as possible. Without a league, by a random draw. Either way, **the archnemesis's team
  is placed in the half of the bracket opposite the host's**, so the earliest the two can
  meet is the final. In double elimination they can also meet in the losers' bracket.
- **The archnemesis reaches the final** unless the host's team puts him out: a quick roll
  that has him in it places him first in the league, the losers' bracket and single
  elimination's rounds before the final. In double elimination's winners' bracket he rolls
  as anyone does, so he may drop into the losers' bracket by chance, and win his way back
  from there. A match the host's team plays against him is played, not rolled, and counts as
  it ends (the test session, 2026-10-08).
- **Only a match's winner goes on.** In single elimination everyone else is out.
- **Double elimination.** The winners' bracket runs as single elimination. Every team it
  beats drops into the losers' bracket, and a team the losers' bracket beats is out. The
  losers' bracket keeps a pool: after each winners' round, that round's losers join it, and
  the pool plays one round of matches (sizes within the min–max, byes to the best-seeded when
  the count does not divide), one winner a match staying in. It ends when one team is left
  in it. **The final is one match**, the winners' champion against the losers' champion,
  with no reset. Since every count is known in advance, the losers' bracket's shape is fixed
  at creation too.
- **Double elimination's final is always two teams**, the two brackets' champions, even if
  the minimum match size is larger. That is the one exception to the min–max, and the
  configuration menu says so. A single elimination's final is its last knockout round, sized
  within the min–max like any other, so it may be three teams or more (kept so by the users,
  2026-10-09).

#### 1.6 Results

- **A match's placement**: teams still in by team score (best first), then teams knocked
  out, by how late they went out (`eliminatedRound`, later first).
- **Ties in a played match** (a shared win at the cap, a simultaneous knockout): the higher
  score ranks first, then the later knockout, then a seeded coin flip. Quick rolls cannot
  tie.
- **The quick roll.** Each level has a **rating** (`tournament.levelRatings`), **linear on
  purpose** — Level _n_ counts _n_ — rather than the bots' real gaps, which run from 1 to over
  400 (the user's choice, 2026-10-08; ARCHIVE 12zf). A team's strength is the sum of its members'
  ratings. A full placement order is drawn in proportion to strength, Plackett–Luce: first
  place in proportion to strength among all, second among the rest, and so on.
  Personalities play no part.

#### 1.7 Playing a match

- **The pre-match screen** is the lobby, the same on the host's page and their teammates'
  (the users' feedback, 2026-10-09), in two tabs. **Match**, open whenever the screen
  appears: the map, who is playing whom by team, the stage ("League, matchday 2 of 3",
  "Semi-final", "Losers' bracket, round 3"), framed in gold at the last match. **Tournament**:
  the settings, the last result, the standings, the bracket as an icon beside their heading.
  If team size is over 1 and a room could be opened, the code and invite sit above the tabs,
  and the host chooses which of the team's bots sit out for the people who joined. The
  opponents are fixed: no levels, names or seats to change. A teammate's page shows the
  tournament from the host's save, which the room passes on with each match's table.
- **One room for the whole session.** The room is opened when the host starts or resumes,
  and keeps its code across matches until the host returns to the menu. People join it with
  the existing Join and games browser. It is public or private by the menu's switch beside
  Single match, public to start with as Play's tables are (the user's choice, 2026-10-08), and
  a public one is listed as a tournament, with the team named. **A person
  who joins may only take a seat on the host's team.**
- **With no server answering**, the tournament plays offline, the team's bots in every seat
  of the host's team, and the invite is not shown.
- **Interrupted is replayed.** A match the host leaves, or loses its connection to, is not
  counted. On resume it starts again, with the same opponents and the same map, since the
  map is drawn from the schedule. Only a finished match is saved. The Leave dialog says the
  match will be replayed.
- **Recorded** like any match the server sees, with the header naming the tournament and the
  match. Quick rolls are not recorded.

#### 1.8 Between matches and at the end

- **After a match** of the host's team, every other match of the same stage is rolled, the
  results applied, and the tournament saved. Then the **standings**:
  - in the league, the top of the table and the host's neighbourhood in it;
  - in the knockout, the bracket around the host's path: the next opponents, and who is
    still alive elsewhere, the archnemesis included.

  The next match is framed when it is the tournament's last, its stage under a trophy. The
  **bracket's icon**, beside the standings and the end screens' list of matches, opens the
  knockout as a tree of matches
  in a window of its own: rounds as columns, the losers' bracket in a band below, the
  host's road in gold, the archnemesis's matches marked; pointing at a match shows its teams
  and places, a click keeps them shown.

  From there the host plays the next match or returns to the menu.

- **The tournament ends** when the host's team is out (single elimination, or losing a
  losers'-bracket match, or missing the top _K_) or wins the final. Each ending has its own
  screen, summarising the team's path match by match: stage, opponents, placement, score.
  The save is deleted and the screen leads back to the menu.

#### 1.9 The menu

- **New tournament** opens the configuration screen (§1.2).
- **Resume tournament** lists the saves: team name, length and modes, the stage reached and
  the date last played. The host can resume one, delete one (after a confirmation), or go
  back. A save from an incompatible version is listed as made by an older version and can
  only be deleted. Saves are not migrated.
- **Single match** is Play as it is now, with its Public/Private switch.
- **Join** and the list of open games stay on the main menu. They join single matches and
  tournament rooms alike.

### 2. Where it lives

- **`packages/tournament`**, a new package: pure, deterministic, no DOM, no Node. The save's
  schema, roster generation, the schedule (league and brackets), quick rolls, placement from
  a finished `MatchState`, standings, tie-breaks, advancing, and the ending. It depends on
  `config` and on `sim` (for `Rng`, `streamFor` and the state's types), never on `ai`.
- **`config/tournament.default.json`**, behind a strict schema: the lengths, the league
  factor, the field cap, the level ratings, and the name pools (T2).
- **`client`**: the saves in storage, the menu, the configuration and resume screens, the
  pre-match screen, the standings and end screens, and the flow driving a session from one
  match to the next.
- **`protocol` and `server`**: a room told its table rather than letting its host set one, and
  kept across matches (protocol 18), the host's save passed on to the teammates' pages
  (protocol 20), and the finished tournament sent alone as the room closes, so their pages
  show its end too (`tournamentEnd`, protocol 21).
- **`ai`**: `dealSeats` takes fixed setups when a table brings them, rather than dealing
  personalities from the match seed.

The **simulation is untouched**. A tournament match is an ordinary match on a table with
given names, levels and personalities, and the rules are the current ones with the
tournament's rounds a match.

### 3. Risks and things to watch

- **Double elimination with matches of more than two teams** has no standard form. §1.5's
  pool is the design. T1's tests must show it ends, and that the host's path through the
  losers' bracket is long but not absurd. If it is, its match sizes can be bounded
  separately.
- **Summing ratings** may misjudge mixed teams, given the cliff from Level 4 to 5. T2
  measures this before the rolls are trusted.
- **Save size**: a large field with a long league is thousands of results. They are kept
  compact (placements as small arrays, names as indices into the pools) and the save is
  measured in T1.
- **The archnemesis in double elimination** can meet the host in the losers' bracket before
  the final. That is accepted: it makes for a better story, not a worse one. A rolled
  losers' match carries him, as every rolled match that could put him out does: he leaves the
  tournament only by a match against the host's team (the users' intent, 2026-10-09).

## 13x. v0.9.3 (2026-10-11)

Released for the next test sessions, the bots' building after the first match against v0.9.2:
with a life left a bot passes over a hollow seal for the wall keeping its guns (13t), and bots
build at people's pace, a piece's time charged to the piece in hand, Thomas's pace at about Level
6 and Mausica's at about Level 3 (13v) — so territory now rises with level. The yardstick for
building (`buildStats.ts`) and the bot replay (`botReplay.ts`) came with them, and the ambition
levers measured and dropped (13u). The bots' strength changed again at every level, so a session
should name the levels played. Protocol 21 as v0.9.2; the rules unchanged.

## 13y. Guns kept, counted by the wall that keeps them (2026-10-11)

Two test matches on v0.9.3 (Thomas and Mausica against Level 4 and 4, then Level 4 and 6, both
room matches) the testers won easily: 461 and 181 points a round against the bots' 115 and 66.
Aim and pace were as tuned (Level 6's time a piece 733–1467 ms, Thomas's 733–1567; own accuracy
Level 4 75%, Level 6 86%), and the bots laid as many pieces as the testers or more. But the Level
6 bot had 36% of its guns firing: in rounds 3–5, 8 and 10 it ended each round with one castle
sealed and every gun dead, and a Level 4 did the same in round 9 of the first match (20 guns, 11
territory points).

**Diagnosed** by replaying the recordings to each build phase (a room match cannot be replayed
with live bots: the server does not record its bots' random seed). All the Level 6's guns stood
round its main castle; a fresh bot at each phase's start planned the 14–18-cell wall round it,
well within budget; yet the round ended with castle 5, nine tiles away and gunless, sealed — 17–20
points. The fault: `reseal` counted a gun as kept by a wall when it stood within twelve tiles of
one of the wall's castles (`GUN_REACH`), so a wall round a gunless castle near the guns looked to
keep every one; and the hollow-seal rule of 13t, using the same count, never saw it as hollow.
Breached every round by two people, the bots met that choice every round.

**Fixed**: a gun is kept when it stands on the ground the wall would seal, read from the board
with the wall built (`computeEnclosure`, once per candidate, only while breached). A test with the
gunless castle nine tiles from the guns fails on the old count and passes on the new.

**Measured, and not measurable in bot tables**: the case seldom arises there. Tables of one level
at 4, 6 and 8 the same within noise (Level 6 identical); a Level 5 against two Level 9s, 72
matches, 1598 points against 1615, guns firing 87% against 85%; Levels 4 and 6 as a team against
two Level 9s, 36 matches, 1318 against 1380, 90% against 88% — bots breach the gun castle less
relentlessly than people do. Planning time unchanged (3.3 s a match against 3.2). To be judged
in the testers' next matches.

## 13z. Build phases played out in advance (2026-10-12)

The user's idea, for PLAN §11 item 1: a bot's build phase depends on nothing but its own
island, its pieces and its pace, so it can be played out on a copy of the match before it
starts, several strategies weighed by their real outcome, and the best laid piece by piece. The
design, every step and every measurement are in 13zf; in
short:

- **Exact** (step 1): a rollout (`RolloutRun`, `rollOutBuild`) predicts every piece, its tick
  and the round's result, once two leaks were closed. `weakestWall` counts only the target
  island's wall now. The sim re-solves the enclosure as a build phase opens, a change to the
  sim and so to the state hashes (protocol 22).
- **The ceiling** (step 2): one bot weighing about 50 strategies against two of the ladder, at
  Level 8, won 22.7 of 32 against 10.7, territory a round 307 → 411.
- **In real time**: an anytime search (`PlanSearch`) works down the strategies in a learned
  order, a simulated look at the board at a time, within 8 a tick for the whole table, and
  ends at the bot's first piece. The game never waits for it. Strategies sharing a first wall
  are played once and branched. Eight Level 8 bots planning cost a tick about what the ladder
  did (p99 about 25 ms on a loaded machine); each weighs about 8 strategies a phase. Short
  fixed lists and an estimate ranking strategies unplayed were measured and dropped.
- **Switched on** for every bot (`ai.planning`); every driver gives its table `tableSlots`. A
  person building on a bot teammate's island turns the bot to its strategy's walls at once.
- **Three guns** (step 4, the user's minimum): a plan leaving three guns ready is chosen over
  any that does not, and with none and a life to spare the bot fails the round on purpose,
  with an effort (the failing plan that laid most). Guns firing 63–72% → about 90%.
- **By level** (step 6, the user's design): `planDepth`, `planSlip` (another good plan) and
  `planBlunder` (a failing plan, while a life is to spare) in the level table, a Level 4
  anchor smoothing a cliff. Each level against three of the level below won 15–18 of 32,
  Level 9 24 (perfect aim). Calibrated to the user's first match against planning bots, three
  Level 5s he beat by 16%: Level 6 beat three Level 5s in half its matches, by about 4%, the
  user's target of being on par with Level 6.

Step 3, tuning the score's weights, is left until play shows a need.

## 13za. v0.9.4 (2026-10-12)

Released for the next test sessions: bots that play their build phase out in advance (13z),
much stronger at every level than v0.9.3's, with mistakes by level and the user's minimum of
three guns. The levels' strength changed again throughout, so a session should name the levels
played; the user's target is Level 6. Protocol 22: the simulation changed (the enclosure
re-solved as a build phase opens), so a test session needs the server rebuilt and every page
reloaded.

## 13zb. Feedback after v0.9.4: the title, the lobby's music, the league (2026-10-12)

Five points from the test session, triaged with the user first.

- **The title's sweep** eases in and out and waits 0.7 s out of sight between sweeps, the
  word whole in one look (`titleGlide`, `art.menu.titlePauseMs`; the sweep 6 s → 5.5 s). The
  first sweep sets off from rest at the middle, where the title rests. The even, never-still
  line of 2026-10-08 read as mechanical; the old stop at the middle is not back.
- **A guest kept the victory music** after the host's Continue or Rematch: the room brings
  guests back to its lobby without the menu, and only the menu asked for its track. `drawLobby`
  asks now, a no-op while it plays.
- **"Geg"** was Buchholz, explained only on hover. The table now has Pts · W · Opp (Pkt · S ·
  Gegn) and a line under it naming the tie-breaks in order; a place decided by one without a
  column (head-to-head, placings, the lot) is marked * with its reason on hover.
- **Tie-breaks** (the user agreed the order): points, wins, head-to-head, Buchholz, placings,
  the draw (`Progress.table`, `TableRow.tie`). With two or three matchdays most of the table is
  level on points, and with Buchholz alone the draw settled places at the cut. Average place,
  proposed in the triage, was dropped: every team plays every matchday at one size, so it is
  fixed by the points. Rolled matches have no scores, so none is used. The plan records
  `tieBreaks: 2`; a save without it keeps the old order, since its knockout may already be
  seeded from it.
- **No two-team league matches** where a larger size divides the field (the user's addition,
  `tournament.leagueMinTeams` 3): a two-team match is worth 1 or 0, and leagues of them left
  the table flat. Teams of two in a 2–4 range now play 3- and 4-team matchdays; a field only
  two divides still plays pairs.
- **The league's window**: in the league the standings' icon opens the league instead of the
  knockout's tree (`tournamentLeagueView.ts`) — the whole table and every matchday, results
  with scores where played and the fixtures to come (all drawn at creation), the host's match
  first in each. The bracket's icon returns with the knockout.

## 13zc. v0.9.5 (2026-10-12)

Released for the next test sessions: the feedback of 13zb — the title's eased sweep with a
pause, the menu's music back for guests after a match, and the league's tie-breaks, table,
match sizes and window. The bots are v0.9.4's. Protocol 23: a tournament's save, which the
host's room passes to teammates, carries a new field (`tieBreaks`) a v0.9.4 page refuses, so a
test session needs the server rebuilt and every page reloaded.

## 13zd. Scoring by ground and guns (2026-10-14)

The user's decision after a test match on 2026-10-13, the design and evidence in
13ze: territory scored tiles × castles, which grew with the square of
the castles held (people's rounds: one castle 43 points, four 724 where the tiles were 181), so
a minimal ring round an outer castle doubled everything already held and one flawless round
decided a match.

- **The rule** (PLAN §1.7): `tilePoints` a tile, not multiplied by castles, and `gunPoints` (5)
  for every gun firing after the resolution, the guns just earned not among them. Both behind
  config — `scoring.castleMultiplier` off, `gunPoints` 5 — defaulting in the schema to the old
  rule, so the recordings made before it replay exactly (checked on the three newest). The round's
  result carries `gunPoints` and the banner counts it in its one total (the user's choice: a split
  tally is too much to read between rounds). Protocol 24.
- **One formula**: `heldPoints` and `holdingsOf` (`sim/src/scoring.ts`), called by the resolution
  and by the bots' three former copies — the planning's prospect, the widening and the strategic
  target. Under the old rule the bots played exactly as before (eight matches, hashes identical).
- **Castles valued for their guns** (the user's concern, and the user's rule on room): by points alone a
  castle was worth its few tiles, and a sealed bot walled a strip of land rather than the castle
  beside it. A bot values a wall by `wallValue` (`ai/src/tactics.ts`): its points, plus the guns
  its castles earn at the planning's `weights.gun`, only as many as the wall leaves room to stand.
- **Measured** (13ze §9), 368 matches a variant: the ladder flatter (each level against
  three of the one below, 157 wins of 288 summed → 132, fair share 72), castles held 0.15–0.2
  fewer at every level, guns firing and failed rounds unchanged; damage a quarter of a score
  rather than a seventh; the winner's lead over second at the mixed table 1.60 → 1.27.
  `gunPoints` 10 made guns as large as ground and flattened the ladder most; `weights.gun` 15 and
  30 were alike within noise, so it stays 20. `tilePoints` stays 1, damage counting for more
  accepted by the user.
- **Statistics**: a `gunPoints` column in every `stats.csv`, read as 0 from older ones, shown by
  `buildStats.ts` and the harness summaries. How to play's caption names the guns.

Still to come: the testers' matches under it (PLAN §11 item 3).

## 13ze. Scoring's design, moved here from SCORING.md (2026-10-14)

`docs/SCORING.md` held the design of scoring by ground and guns as agreed with the user
(2026-10-13), its evidence, the work packages and their measurement. Packages 1–4 are done
(13zd), so it was retired and kept here; code comments name its sections as `ARCHIVE 13ze §n`.
The last package, the testers' matches under the new rule, is PLAN §11 item 3.

Territory was scored as **tiles × castles**. The change agreed on 2026-10-13 after a test match:
**no multiplication by castles any more; instead every gun firing at the resolution earns a flat
bonus, 5 points as the starting value.**

### 1. The problem

The user's findings from the match `20261013-143405-local-5kh5gb` (alone against Levels 4, 5
and 6):

- **A minimal ring round an outer castle doubles the points of everything already held.** With
  the main castle sealed, sealing a second castle with the tightest wall multiplies all the
  ground by two — worth far more than widening the ground itself, which is against the spirit of
  the game. More ground should matter more; a castle is already rewarded with guns.
- **One flawless round decides a match.** A round with all four castles and wide ground gives a
  lead that only another flawless round can close.

### 2. The evidence

From the `stats.csv` of the 27 recorded matches with a person (all of `recordings/` on
2026-10-13). A round's tiles are its `territoryPoints / enclosedCastles` (`tilePoints` is 1),
castle and gun footprints included (`enclosure.ts` floods every tile but wall; checked).

**Points grow with the square of the castles held**, since each castle adds only 40–45 tiles:

| castles sealed | people's rounds | mean tiles | points now | tiles alone |
| -------------- | --------------- | ---------- | ---------- | ----------- |
| 1              | 84              | 43         | 43         | 43          |
| 2              | 147             | 90         | 180        | 90          |
| 3              | 63              | 128        | 384        | 128         |
| 4              | 38              | 181        | 724        | 181         |

The bots' rounds follow the same curve (1 castle 41 tiles, 4 castles 156).

**The test match**: in rounds 3–5 the user held as much ground as the bots, on two castles
against their four — round 4, 112 tiles × 2 = 224 against 119 × 4 = 476 and 132 × 4 = 528 —
and lost 2,384 to 2,687 after leading on ground most of the match.

**The matches rescored** (a static rescoring: people played to today's formula, so it shows a
tendency, not what would have happened):

|                                   | now  | tiles only | tiles + 5 a gun | tiles + 10 a gun |
| --------------------------------- | ---- | ---------- | --------------- | ---------------- |
| winner changed, of 27             | –    | 6          | 7               | 7                |
| guns' share of a player's score   | –    | –          | 23%             | 37%              |
| winner's score / second's         | 1.94 | –          | 1.39            | –                |
| winner's best round, share of all | 23%  | –          | 18%             | –                |

Under tiles + 5 a gun the test match goes to the user, 1,545 to 1,468; the match of 2026-10-11
against two Level 5 bots stays clearly Thomas's, 2,249 to 950 (4,841 to 1,220 today).

**Guns firing at the resolution do not run away** — breaches, guns left outside and continues
keep them down. Mean per player and round:

| round  | 1   | 2   | 3   | 4   | 5   | 6   | 7   | 8   | 9   | 10  |
| ------ | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| people | 3.0 | 5.5 | 7.0 | 7.5 | 6.4 | 6.0 | 6.8 | 7.3 | 7.9 | 8.4 |
| bots   | 3.0 | 4.7 | 6.4 | 6.0 | 5.4 | 5.2 | 5.8 | 5.2 | 5.0 | 5.4 |

### 3. The options weighed

- **Tiles only**: the cleanest fix, but a castle then scores nothing beyond its tiles, and the
  incentive to keep guns walled in is lost.
- **Tiles plus a flat bonus a castle**: no square growth, but it still rewards the minimal ring
  round an outer castle, only less.
- **A softened product** (each castle after the first adds half the tiles again): changed one
  winner in 27; it dampens the problem rather than removing it.
- **Tiles plus a bonus a gun firing — chosen.** A castle stays worth having, through the guns it
  earns, but pays over the rounds rather than at once; and walling the guns in is rewarded twice.

### 4. The rule

At each build phase's resolution, a player holding a sealed castle banks:

- `tilePoints` × the tiles of their territory — every sealed region, pockets included (PLAN §1.3),
  castle and gun footprints included — **not multiplied by castles**;
- `gunPoints` (5) × their **guns firing**: those standing on their sealed territory after the
  resolution, `cannon.active`. Guns earned at this resolution are not placed yet and do not count;
- `wallPoints` × the opponents' wall tiles they destroyed, as today.

A failed round forfeits all three, as today (`scoreDamageOnFailedRound` unchanged). In teams the
score stays the sum of the members' own.

### 5. How the games change

1. **Ground is the main thing.** A tile counts once however many castles hold it; a minimal ring
   round an outer castle earns its few tiles and the guns the castle brings.
2. **A castle pays over time.** About a gun a round, worth 5 points every round it stays walled
   in: an early castle is worth much, a late one little, and a castle first sealed in the final
   round brings no gun points at all, since its gun would be placed after the match. The last round
   is about ground and damage.
3. **A lead grows steadily rather than in a leap**, through guns kept and ground held.
4. **Breaching hurts where it should.** A breach of the wall round a leader's guns silences them
   and takes their points: the best attack, and its repair the best defence.
5. **Room for guns is worth a wide wall**: a gun's footprint is territory, so placing one costs
   no points and earns 5 a round.
6. **Damage weighs more.** Territory points about halve while damage stays; `tilePoints` 2 may
   restore today's balance of ground to damage (§8).
7. **Guns pay twice**, in fire and in points — a mild snowball, held down by breaches and
   continues (§2's table).

### 6. Where it lives

- **Config** (`packages/config`, `config/ruleset.default.json`): `scoring.gunPoints` and a
  switch for the castle multiplier (for instance `scoring.castleMultiplier: boolean`), strict as
  every schema. **An old recording's ruleset lacks both**, so a missing key must mean today's rule
  (multiplier on, no gun points), or old recordings no longer replay; the new defaults go in the
  default ruleset only. Check how `--replay` and the server read old headers before choosing.
- **Sim** (`packages/sim/src/match.ts`, `scoreRound`): the formula, behind one exported function
  (territory and gun points from tiles, castles and guns firing) that the bots call too, so no copy
  of the formula remains. The round's result carries the gun points beside `territoryPoints` and
  `damagePoints`. The ruleset travels in the snapshot, so the protocol version goes up (24).
  Tests: `scoring.test.ts` — "multiplies total area by total castles" becomes the switch's old
  side, new ASCII cases for guns counted, guns outside not counted, guns just earned not counted,
  pockets' guns counted, a failed round forfeiting them.
- **Bots** (`packages/ai`) — three copies of the formula, to call the sim's function:
  - `buildPlanning.ts` `prospect` (the castle nearly sealed, valued at area × castles);
  - `building.ts` the widening's `valueOf` (area × castles, against `WIDEN_GAIN`);
  - `combat.ts` the strategic personality's target (`tiles × enclosedCastles`).

  Built as `heldPoints` and `holdingsOf` (`sim/src/scoring.ts`). Valued by points alone, a
  castle was worth its few tiles, and the widening walled a strip of land rather than the castle
  beside it (`widening.test.ts`). So a bot values a wall by `wallValue` (`ai/src/tactics.ts`):
  its points, plus the guns its castles earn at `weights.gun` each — **only as many as the wall
  leaves room to stand** (the user's rule, 2026-10-14): a castle whose gun has nowhere to go is
  worth its tiles and no more. The widening and the planning's `prospect` both use it, at the
  bot's own `weights.gun`.

  And the planning's score (`scoreOf`) takes the round's points from the sim, gun points
  included, while `weights.gun` already values every gun left ready — **the guns would count
  twice**: lower `weights.gun` by about the gun points, measured. Expect bots to reach for
  castles less, with fewer guns; the repair of the wall round the guns (ARCHIVE 13t) gains.

- **Analysis** (`packages/analysis`): a `gunPoints` column in the per-round statistics, so the
  `stats.csv` of server, harness and `--replay` alike; `buildStats.ts` to show it.
- **Client**: the points banner after a round (it names the guns earned), the match summary and
  awards if they break points down, How to play and its screenshots, every text in English and
  German (`config/locale/`).
- **Docs**: PLAN §1.4 and §1.7, CLAUDE.md where it explains the scoring, ARCHIVE once done.
- **Tournaments**: quick rolls use level ratings, not scores, so they are untouched; a saved
  tournament carries its matches' rules, to be checked that a save from before still loads.

### 7. Work packages

Each ends with `npm run check` passing and the user's go-ahead to commit.

1. **Rule and config**: the switch and `gunPoints`, the sim's function and result, old
   recordings replaying exactly, the tests.
2. **Bots and statistics**: the three copies replaced, `weights.gun` adjusted, the `gunPoints`
   column.
3. **Measured**: a soak of the new rule against today's — the ladder across levels, points,
   failed rounds, castles held, guns firing — and the values of §8 settled by it.
4. **Client and docs**: the banner, summary, How to play, both languages, PLAN and CLAUDE.md.
5. **Play-testing**: the testers' matches under it, read with `buildStats.ts` — moved to
   PLAN §11 item 3 when this file was retired.

### 8. Open questions, for the measurement

1. **`gunPoints`**: 5 to start; 10 made guns 37% of a score in the rescoring, likely too much.
2. **`tilePoints`**: 1 or 2 — whether ground should keep today's weight against damage.
3. **`weights.gun`** in the bots' planning, once gun points count in the round's score.
4. **Whether bots then hold too few castles** to keep up in guns — if so, the planning's
   `prospect` weight rather than any rule.

### 9. Measured (2026-10-14)

Work package 3: one soak, the same seeds under five variants, every bot's personality dealt as
in a match — the old rule (commit `6d1fbfd`), the new as built, `gunPoints` 10, and
`weights.gun` 15 and 30. Each variant: the ladder (each of Levels 2–10 against three of the
level below, four players, 32 matches in every seat, 288 in all), three Level 5s (48 matches) and
Levels 3/5/7/9 at one table (32). The files and the script are in `soaks/scoring-2026-10-14/`
(git-ignored). With 32 matches a cell is ±3 wins, the ladder's sum ±8.

**The ladder** — wins of the one Level k in 32 (fair share 8):

| variant          | L2  | L3  | L4  | L5  | L6  | L7  | L8  | L9  | L10 | sum |
| ---------------- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| old rule         | 15  | 16  | 16  | 17  | 12  | 18  | 25  | 21  | 17  | 157 |
| **new**          | 13  | 11  | 14  | 14  | 11  | 19  | 17  | 18  | 15  | 132 |
| `gunPoints` 10   | 12  | 11  | 13  | 14  | 10  | 17  | 15  | 16  | 11  | 121 |
| `weights.gun` 15 | 14  | 12  | 16  | 16  | 12  | 17  | 22  | 18  | 13  | 140 |
| `weights.gun` 30 | 12  | 14  | 16  | 16  | 14  | 16  | 16  | 17  | 17  | 144 |

Flatter than under the old rule, as expected once a castle no longer multiplies a lead, and still
every level well above its fair share; Level 9 won 27 of 32 at the mixed table (26.5 before).

**Three Level 5s**, per player and round:

| variant        | castles | failed | guns firing | ground | guns | damage | damage share | winner / second | best round |
| -------------- | ------- | ------ | ----------- | ------ | ---- | ------ | ------------ | --------------- | ---------- |
| old rule       | 2.28    | 10%    | 7.3         | 217    | 0    | 36     | 14%          | 1.34            | 22%        |
| **new**        | 2.09    | 11%    | 7.3         | 73     | 36   | 36     | 25%          | 1.26            | 20%        |
| `gunPoints` 10 | 2.08    | 11%    | 7.3         | 73     | 73   | 36     | 20%          | 1.28            | 20%        |

At the mixed table the winner's lead over second fell from 1.60 to 1.27. Across the ladder's
tables castles held fell 0.15–0.2 at every level (Level 5 2.29 → 2.10, Level 10 3.06 → 3.02), guns
firing hardly (Level 5 7.4 → 7.2), failed rounds not at all (10–12%).

**The questions of §8, settled:**

1. **`gunPoints` 5.** At 10 guns score as much as ground at Level 5 and the ladder is flattest.
2. **`tilePoints` 1.** Damage counts for more — a quarter of a score rather than a seventh — which
   the user accepted (2026-10-14).
3. **`weights.gun` 20, unchanged.** 15, 20 and 30 are alike within noise in castles, guns and the
   ladder. It does not count a gun twice: the gun points are banked this round, `weights.gun`
   prices the gun's use in the barrages to come.
4. **Castles held**: down a little, guns not — once a wall is valued with its castles' guns
   (`wallValue`, §6). Valued by points alone they fell further in a first look (Level 7 3.04 →
   2.70 in eight matches).

## 13zf. Build planning's design, moved here from BUILD_PLANNING.md (2026-10-14)

`docs/BUILD_PLANNING.md` held the design of a build phase played out before it starts, the
user's idea (2026-10-12) for PLAN §11 item 1, with every step and its measurement; it is built
and released (13z, 13za), so it was retired and kept here. Code comments name it as `ARCHIVE
13zf` and its steps by number. What was open — the testers' matches, and the score's weights
only if play shows a need — is PLAN §11 item 1.

### The problem

Even strong bots end a round with one castle sealed and a thickened wall, which earns
nothing more. When they reach for a second castle, with a repair on top, they often fail and
lose a life. The reason is that the bot judges what it can finish by an estimate: its pace, the
bag's average piece (`cost / 3.5`) and a safety factor (`riskMargin`, 0.5 to 1.1 by level). So a
bot either never commits to a wider wall or commits to one it cannot finish. The bolder `widen`
of ARCHIVE 13u lost because it started walls it did not finish.

### The idea

1. **A build phase can be computed in advance.** A bot's build phase depends on nothing but its
   own island, its pieces and its pace, so it can be played out on a copy of the match before
   it begins. The bot then knows the outcome of a plan exactly, not as an estimate.
2. **Several strategies played out, the best one carried out.** The bot plays the phase out
   once for each of several strategies, scores every result, and then lays the winner's pieces
   in order, with no more decisions during the phase.

### Why a build phase can be computed in advance (checked against the code, 2026-10-12)

- **No shot lands during build.** The intermission before build lasts until every shot has
  landed (`match.ts`, `advancePhase`), and then for the pause and the banner, about 5 s or 150
  ticks. Once the last shot is down the board is fixed until the build phase opens, and bots do
  nothing in that time. It is the planning window.
- **The pieces are known.** `pieceAt(ruleset, seed, pieceRound, index)` is pure.
- **The pace is exact.** The piece in hand may be laid `placementBaseMs + placementPerCellMs × its
cells` after the last one (ARCHIVE 13v). Overtime cannot close before the bot has laid its own
  last piece, since it ends early only once everyone has.
- **Nobody else builds on a bot's island.** Bots never build on a teammate's island
  (`crossIslandBuild: "humans"`). **The exception**: a person may build on a bot teammate's
  island. See _Interference_ below.
- **The rest is fixed when the plan is made.** The sloppiness draws come from the table's
  shared stream, so they are drawn when the bot plans. `PlanningSlots` holds a bot back a tick
  only when it plans. A bot carrying out a finished plan needs no slots.
- **The rules' own code does the evaluating.** A rollout clones the `MatchState`, applies only
  this bot's actions, and `step`s through `resolveRound`. The sweep, the points, the gun reward
  and the continue are exactly the game's, with no second copy of the rules to drift. In the
  clone every other player is marked out of the match, so a teammate sharing the pool of lives
  cannot change the bot's own result.

### Design

**Strategies.** A strategy is a goal plus what to do with spare time. Each goal is a wall
round chosen castles and ground, or keeping the guns. Spare time goes either to thickening or
to starting the next castle. Each strategy is played by a fresh `Builder` on the clone. The goals
mostly come from generators that exist already:

- **S0, today's ladder, always included.** At worst the bot does what it would have done.
- The tightest repair, then thicken.
- The tightest repair, then each reachable further castle. These share the repair at the start,
  which can be computed once.
- The wall that keeps every gun (`reseal`'s options).
- Room for the reward's guns (`pocketPlan`, `widen`'s bulges).
- The widest affordable wall (`seal.options` with room).
- Each of these again, spending spare time on the next castle rather than on thickening.

**Score of a finished plan**, read from the board after the clone's resolution:

- the round's banked points, territory and damage (a failed round forfeits both);
- a weight times **guns ready for the next barrage**: guns active after the resolution, plus
  the reward as far as there is room for it (`cannonRoom`);
- a weight times the **prospect**: for each castle still open, the points it would add, scaled
  down by the cost of its cheapest seal on the final board (`SealPlanner`) against the next
  round's cells. A nearly sealed second castle is worth something, since it may be finished
  next round;
- optionally a weight times the wall's strength (`weakestWall`). The user suspects thickening
  is wasted; this term lets the measurement decide.

The weights are to be tuned by soak, by hand first. The learned fit's trainer (`cem.ts`,
ARCHIVE 13zg) could tune them later.

**A minimum of three guns.** The user decided (2026-10-12): a plan should leave at least three
guns ready for the next barrage, counting active guns plus reward with room. With a life left, a
round that is not the last, and no person in the team (the pool of lives is shared), the bot may
**fail on purpose** rather than carry out a plan below the minimum. A continue gives a fresh
castle and ring, the starting guns plus one for each life spent, and round one's pieces again.
This generalises the hollow-seal rule of ARCHIVE 13t. It is **measured before it is kept**: with
and without, and at minimums of two, three and four.

**Every level.** The user decided (2026-10-12): every level plans this way. The weaker levels are
held back by their slower pace and their sloppiness, which the rollout keeps since it plays at
the bot's own pace. If the ladder flattens, the levels are told apart by how much planning
each may do (the number of strategies).

**Interference.** If the board differs from the plan's prediction, because a person teammate
built on the bot's island, the bot must react at once, with no new search. It keeps the chosen
goal's wall as its target and fits each piece to that wall's remaining tiles (one `fit`, no
plan). Once that wall stands, it goes on with the ladder's spare work.

**Carrying a plan out.** The bot lays the plan's placements at their ticks. Before each one it
checks that its island is as predicted and that the placement is legal; otherwise it switches
to the interference fallback.

**Compute.** This is the main risk. A rollout is about 17 placements and up to as many plans of
about 5 ms each at Level 10. Eight strategies for each of eight bots exceed the 5 s window if
done all at once, and a room cannot send a tick before its bots have thought. So the work is
spread over the intermission, **counted in rollout steps, never in time**, so a match plays the
same on any machine (as `PlanningSlots` does). The repair shared at the start of several
strategies is computed once, and the number of strategies is set by measurement.

### Steps, each with its measurement

Each step ends in a measurement, and the next is built only if it is worth it. The baseline is step 1's
commit, not v0.9.3: its two fixes change how bots play.

1. **The rollout, and its exactness.** `rollout.ts`: clone, play one `Builder` at its pace,
   resolve, and report the placements and the result. A test plays real bot matches and checks
   that at every build phase the rollout of a fresh `Builder` predicts exactly what the live
   bot then did: every placement and tick, the points, castles and guns. A tool measures ms per
   rollout by level and players. This proves idea 1 on its own.
2. **The ceiling, with unlimited compute.** In the harness, strategies and the score with
   hand-set weights, chosen with no budget. Against the baseline: territory points a round,
   castles, guns firing, failed rounds and pieces a phase (`buildStats.ts --bots`); one such bot
   against two of today's, both seats, 96 matches at Levels 5 and 8 (as in ARCHIVE 12y); and
   points against a fixed field. **If the ceiling barely beats the ladder, stop here.** The
   score's terms are tested one at a time, each behind a temporary switch.
3. **The weights**, on a grid by hand, judged on points and failed rounds together.
4. **Failing on purpose**, behind its own switch: points a match, wins, lives spent on purpose
   against lives lost, at minimums of two, three and four guns.
5. **In real time.** Planning in the intermission under a step budget, the plan carried out,
   its checks and the interference fallback. The step 1 test keeps passing. Measured: the worst
   tick with eight Level 10 bots, on the server and in the local worker.
6. **The ladder across levels**, all planning. If the levels' gap narrows, the number of
   strategies is set by level.
7. **The testers' matches**, read with `buildStats.ts` beside Thomas's yardstick (301 territory
   points a round, 2.2 castles, 8.4 guns firing).

### Progress

Released in **v0.9.4** (ARCHIVE 13z, 13za). Step 7, the testers' matches (Level 6 first), and
step 3 only if play shows a need, moved to PLAN §11 item 1 when this file was retired.

- 2026-10-12: designed with the user; step 1 begun.
- **Step 1, the rollout** (2026-10-12): `rollOutBuild` (`ai/src/rollout.ts`). Exactness
  found two leaks, both fixed:
  - **`weakestWall` searched the whole map, other islands' walls included.** They changed
    which of several equally thin ways in it found, and so a bot's thickening depended on
    what its neighbours built. Shots fly over every other island, so only the target
    island's wall counts now. This touches the gunner's aim as well.
  - **As a build phase opened, `territory` and `enclosedCastles` still showed the board
    before the barrage** until anyone laid a piece, so a bot's first move depended on
    whether someone else had placed first that tick. The sim now re-solves the enclosure as
    a build phase begins (`beginPendingPhase`). This is a change to the sim: it changes the
    state hashes, and recordings made before it no longer replay exactly.

  With both fixes, `rollout.test.ts` (three bots at Levels 5, 8 and 10, two matches) predicts
  every piece, its tick and the round's result. So did five more matches at four players. The
  cost, measured with `tools/headless/src/rolloutCost.ts` at four players on this machine:

  | level | pieces a phase | ms mean | p90 | max | exact   |
  | ----- | -------------- | ------- | --- | --- | ------- |
  | 1     | 9.9            | 31      | 58  | 84  | 3/120   |
  | 3     | 11.8           | 45      | 80  | 94  | 15/120  |
  | 5     | 14.6           | 60      | 104 | 143 | 120/120 |
  | 8     | 18.5           | 81      | 181 | 216 | 120/120 |
  | 10    | 22.6           | 105     | 222 | 327 | 120/120 |

  Level 10 at eight players: 138 ms mean, 306 ms max, 80 of 80 exact. The sloppy levels (1–4)
  disagree only because they draw their slips from the table's shared stream as they fit. Once
  a bot carries out a plan, its draws are made when it plans, and these levels will be exact by
  construction. Eight strategies for each of eight Level 10 bots come to about 9 s of work
  against a 5 s window, as estimated: the work must be spread over ticks (step 5), and the
  number of strategies kept small or their shared start computed once.

- **Step 2, the ceiling** (2026-10-12): `buildPlanning.ts` (`strategiesFor`, `choosePlan`,
  `scoreOf`), a `Strategy` a `Builder` may follow (`follow`), and a `Bot` with `plansAhead`
  that plans in the intermission and lays the chosen rollout's pieces on their ticks
  (`playPlan`), its slips drawn from a stream seeded when it plans; the harness's `--plans
1,0,0` seats such bots. Strategies: the ladder; then from each first wall — the walls held,
  or when breached the tightest repair keeping the guns and each castle walled alone without
  them — the wall thickened, reaching on (`spareWork`), with room, with each castle beyond it
  tight and with room, and with every castle. Up to 51 a phase on an island of four
  castles. Score: the round's points, 20 a gun ready (firing, or a reward with room), and
  half the best prospect; a failed round −100,000.

  The first try started every repair with the wall keeping the guns, too dear after a
  barrage: every strategy but the ladder failed the rounds the bot was breached in. Walling
  each castle alone as an alternative first wall fixed it.

  One planning bot against two of today's, three players, 32 matches with the planning bot in
  each seat (96), against the same seeds with no planning bot (each seat's own baseline, per
  seat averaged):

  |                   | wins of 32 | score | territory a round | castles | guns firing | failed rounds | pieces | wall tiles |
  | ----------------- | ---------- | ----- | ----------------- | ------- | ----------- | ------------- | ------ | ---------- |
  | Level 5, today    | 10.7       | 2,230 | 187               | 2.0     | 6.9         | 8.6%          | 15.1   | 110        |
  | Level 5, planning | **19.0**   | 2,831 | 246               | 2.4     | 7.5         | 7.7%          | 14.9   | 110        |
  | Level 8, today    | 10.7       | 3,519 | 307               | 2.3     | 6.7         | 12.7%         | 20.3   | 109        |
  | Level 8, planning | **22.7**   | 4,641 | 411               | 2.9     | 8.7         | 9.6%          | 19.5   | 119        |

  The opponents' scores barely move (Level 5 2,230 → 2,265; Level 8 3,519 → 3,388). Every plan
  came true (0 divergences in 192 matches). Chosen: the ladder in 29% of phases at Level 5 and
  40% at Level 8; thickening as the spare work only 7–9%; reaching for another castle (`reach`,
  `reachAll`) 40% at Level 5 and 26% at Level 8; the bot almost never opens a phase with its
  wall whole (`hold` under 1%). **The ceiling is far above the ladder; step 2's gate is
  passed.**

  The cost: a planning bot's matches took 17 s at Level 5 and 23 s at Level 8, against 2.5
  and 3.6 s, so about 1.5–2 s of planning a round for each bot, about 50 rollouts. Far over
  what real time allows (step 5): the strategies must be pruned to those that win, measured
  by how often each is chosen and what the score loses without it.

- **Pruning, and the search in real time** (2026-10-12; the user: a long wait at the start of a
  build phase is unacceptable, the flow of the game comes first).
  - **Strategies named by role**: castles by the cost of their wall, cheapest first (`alone1`,
    `reach2#1`), so a strategy means the same on every board. `--plan-log` writes every
    phase's strategies and scores. Over 960 planned phases (four players, two planning bots,
    Levels 3, 5, 8, 10), measured against the best of all 51, the greedy best sets lose 159
    (one strategy), 84 (two), 55 (three) and 33 (five) points a phase, where today's ladder
    alone loses 196. Wall the cheapest castle alone, then reach for every castle
    (`alone1/reachAll`), is the best single strategy at every level.
  - **Fixed short lists fall short.** In soak the lists of two, three and five kept only
    25–55% of the gain at Level 8 (territory a round 330–365 against 411 for all 51 and 307
    today). A different strategy suits each board. **An estimate** that ranked strategies
    without playing them, from their walls' cuts against the cells the bot will lay, did no
    better: with three rolled out it still lost about half the gap. It was dropped.
  - **Cheaper rollouts.** The ladder rolled out lean (`leanLadder`: planning again only once
    its plan is built) is faster and better (Level 8: 110 → 66 ms, score 395 → 433). Lean
    hurt the stage strategies (score −5–12%), so they keep replanning. A strategy's spare work
    is kept until built (`keptSpareWork`): it had been half of such a rollout's time
    (37.5 → 23.1 ms). **Strategies sharing a first wall** play it once and branch
    (`RolloutRun.fork`, `Builder.fork`, spare `halt`), exactly as each played alone
    (tested). That saved less than hoped (about 20 ms a strategy at four players, 31 at
    eight), since repairs are short.
  - **Anytime search** (`PlanSearch`): each bot works down its strategies, in a learned
    order first (`DEFAULT_PLAN_ORDER`) and then the rest, a simulated piece at a time from a
    snapshot of the board taken in the intermission. The table grants `stepsPerTick`
    simulated pieces a tick (`PlanningSlots.takeSteps`), shared out evenly by seat. Starting
    a search costs 8 of them (`SEARCH_SETUP_STEPS`): eight bots starting on one tick took
    130–180 ms. The search ends at the bot's first piece of the phase, the same tick for
    every strategy, since its island has not changed till then, with the best played out so
    far. With nothing played out, or every plan failing, the ladder builds live as before.
    **The game never waits for it.**
  - **The budget, 8 a tick.** Eight Level 8 bots, all planning, one process alone (3
    matches): the bots' time a tick p99 14.6 ms, p99.9 54.2, worst 222, against 14.9, 34.8
    and 211 for today's bots. The worst ticks are today's own spikes. Each bot weighs 11
    strategies a phase (at four players 21, at three 25–33). 16 a tick doubled the
    strategies but raised the worst tick to 130–160 ms with eight bots. A step costs 1.2 ms
    on average; the ladder's own plans are the dearest, up to 33 ms.
  - **Measured under that budget**, one planning bot against today's, 32 matches a seat:

    | three players            | today     | all 51, unlimited | real time |
    | ------------------------ | --------- | ----------------- | --------- |
    | Level 5, territory, wins | 187, 10.7 | 246, 19.0         | 256, 21.7 |
    | Level 8, territory, wins | 307, 10.7 | 411, 22.7         | 380, 19.0 |

    Eight players at Level 8 (one planner among seven, 24 matches from each of three seats;
    12.8 strategies a phase): territory a round 322 → 370, wins 15 → 25 of 72, castles 2.4
    → 2.7, failed rounds 11.8% → 10.4%.

  - **Still to do for step 5**: planning switched on in the game. Its budget and order go into
    `ai.default.json`, and every driver (room, local worker, thread) must give the table's
    `PlanningSlots` its steps. Also a test of the interference fallback with a person
    building on a bot teammate's island: the builder takes over with the chosen strategy's
    walls, one plan, no new search.
- **Switched on in the game** (2026-10-12): `ai.planning` in `ai.default.json` (`enabled`,
  `stepsPerTick` 8, the `order`, the score's `weights`). Every driver makes its table's slots
  with `tableSlots(ai)`: the room, the local worker (bot protocol 2, the worker reads the
  config itself) and the page's thread. The worker and the thread still play the very same
  match with planning on (`workerDriver.test.ts`, `localMatch.test.ts`).
  - **Two faults found switching it on.** One search start needed a whole tick's steps, which
    a bot already searching took first, so later bots never began: one start a tick now
    (`takeStart`), its share spent on weighing its walls. And a step ran until a piece was
    laid, so a builder with nothing left to lay planned every quarter second to the phase's
    end inside one step, up to 260 ms: a step now ends at every look at the board
    (`Builder.attempts`). The deadline is now the bot's first piece by its pace, not a finished
    rollout's: with none finished, the search had run on past the first piece's tick, and at
    4 steps a tick 102 phases could not be laid as planned.
  - **The cost**, eight Level 8 bots all planning, 3 matches, on a loaded machine (load 6–8):
    the bots' time a tick p99 24.5–26.4 ms, p99.9 47–53, worst 100–270, against 13.9–15.8,
    34–41 and 85–150 for today's bots; 7.8 strategies a phase. At 4 steps a tick: p99 18.9,
    p99.9 38.6. **To be measured again on a quiet machine**, and 4 kept in mind if play
    shows hitches.
  - **A person building on a bot teammate's island**: before each planned piece the bot
    counts the wall on its island against the search's snapshot and its own pieces since. If
    they differ, the builder takes over at once with the chosen strategy's walls, planned
    afresh, with no new search (the user's rule). Tested.
  - **Tests**: the whole-match ladder tests (`testing.ts`'s `bot`, `rollout.test.ts`) build by
    the ladder alone (`plansAhead: false`). With unlimited steps they planned every strategy
    and the suite took 9.5 minutes. Planning has its own tests.
- **The user's first match against planning bots** (2026-10-12, `20261012-122157-local-12pi7wy`,
  three Level 5 bots, replayed exactly): Thomas 4,184, the bots 3,599, 3,223 and 2,881
  (v0.9.2's Level 5 bots: 1,220 and 844). Per round: Thomas 369 territory points, 2.7
  castles, 8.8 guns firing (100%), 10% of rounds failed. The bots: 284, 2.6 castles, 9.1 guns
  firing of 12.9 (70%), 7% failed, fewer pieces than he laid (15.1 against 16.7). No hitches
  felt, at four players or at eight. "A bit too strong for Level 5." The bots often walled all
  four castles, then after a heavy breach sealed one tiny castle with every gun outside: 0 of
  17–22 guns firing in four bot rounds. The `alone…` strategies bypass the ladder's rule
  against hollow seals (ARCHIVE 13t), and step 4's minimum is the answer.
- **The user's decisions** (2026-10-12): **Thomas should be on par with Level 6**. Levels are
  told apart by how far they search, and **weaker bots sometimes choose a worse plan**, like
  a person's mistake under time pressure. **Every strategy stays open to every level.** The
  order of work: step 4, then step 6. Step 3, the weights, only if still needed.
- **Step 4, the minimum of three guns** (2026-10-12): `ai.planning.minGuns` and
  `failsOnPurpose`. A plan leaving three guns ready is chosen over any that does not; with
  none, and a life to spare (not the last round, no person in the team), the bot lays
  nothing and takes the continue. One such bot against two of today's planning bots, three
  players, 16 matches a seat (seeds 1–16), in each seat:

  |                                 | wins of 16 | score | territory | guns firing | of owned | failed rounds |
  | ------------------------------- | ---------- | ----- | --------- | ----------- | -------- | ------------- |
  | Level 5, today's planning       | 5.3        | 2,825 | 245       | 7.3         | 63%      | 7.1%          |
  | Level 5, minimum 3, fails       | 5.0        | 2,809 | 243       | 7.5         | **90%**  | 11.0%         |
  | Level 5, minimum 3, never fails | 5.7        | 2,872 | 249       | 7.4         | 64%      | 7.1%          |
  | Level 8, today's planning       | 5.3        | 4,449 | 392       | 8.4         | 72%      | 9.2%          |
  | Level 8, minimum 3, fails       | 6.3        | 4,707 | 417       | 8.7         | **89%**  | 11.9%         |
  | Level 8, minimum 3, never fails | 5.3        | 4,449 | 392       | 8.5         | 72%      | 9.2%          |

  The minimum alone changes almost nothing: when the best plan is hollow, no plan reaches
  three guns. Failing on purpose ends the dead guns (63–72% of guns firing → 89–90%), about
  one round a match given up, with no eliminations and the score even (Level 5 −0.6%) or
  better (Level 8 +5.8%, within noise at 16 matches). **Kept: `minGuns` 3, `failsOnPurpose`
  true.** The minimums of 2 and 4 were not measured: the soak at three planning bots a table
  ran too slowly on a busy machine, and the result is clear enough.

- **Step 6, mistakes and depth by level** (2026-10-12; the user: weaker bots sometimes take a
  worse plan, and sometimes a failing one — a repair not finished, a wall too ambitious —
  every strategy open to every level; failing on purpose must look like an effort). New
  level columns: `planDepth` (strategies weighed at most: 2, 3, 8, 16, 60 at Levels 1, 2, 5,
  8, 10), `planSlip` (another of the three next best plans that seal: 0.4, 0.35, 0.15, 0.05, 0) and `planBlunder` (a failing plan, while a life is to spare: 0.12, 0.1, 0.04, 0.01, 0).
  Failing on purpose now plays the failing plan that laid the most; with none failing, the
  hollow seal is kept. The draws come from the search's seed.
  - **Calibration** against the user's match (Thomas against three Level 5 bots: 4,184
    points, the best bot 3,599, territory 369 a round). One bot of each level against three
    Level 5 bots, four players, 8 matches in each seat:

    | level | wins of 32 | score | best Level 5 | territory | castles | guns firing | failed | pieces |
    | ----- | ---------- | ----- | ------------ | --------- | ------- | ----------- | ------ | ------ |
    | 4     | 0          | 1,367 | 3,177        | 111       | 1.6     | 5.4 (85%)   | 12.2%  | 14.3   |
    | 5     | 8          | 2,425 | 3,148        | 207       | 2.2     | 7.2 (87%)   | 11.2%  | 15.7   |
    | 6     | 16         | 3,001 | 2,880        | 261       | 2.5     | 7.3 (80%)   | 10.6%  | 16.9   |
    | 7     | 25         | 3,834 | 2,882        | 333       | 2.8     | 8.0 (81%)   | 10.6%  | 18.3   |
    | 8     | 31         | 4,610 | 2,777        | 406       | 2.9     | 8.4 (77%)   | 10.3%  | 18.9   |

    The ladder is steep and in order. Level 6 wins half its matches against three Level 5s,
    by about 4%. Thomas won his by 16%, with territory between Level 7's and Level 8's. Per
    8 matches about 30 rounds were given up on purpose, 5–11 hollow seals kept, 42–50 slips,
    1–4 blunders. Level 4 to 5 is a cliff again (0 wins against 8).
- **The Level 4 cliff, and the whole ladder** (2026-10-12). A Level 4 planning like a Level 5
  (depth 8, slip 0.15, blunder 0.04) won 3 of 32 against three Level 5s rather than 0
  (score 1,367 → 1,690). Its planning mistakes are part of the cliff, and the old weaknesses
  that fade by Level 5 the rest. A **Level 4 anchor** now gives it milder ones (depth 7,
  slip 0.18, blunder 0.05), its other columns as interpolated before. Each level against
  three of the level below, four players, 8 matches in each seat (fair share 8 of 32):

  | level | 2   | 3   | 4   | 5   | 6   | 7   | 8   | 9   | 10  |
  | ----- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | wins  | 18  | 17  | 17  | 17  | 16  | 16  | 15  | 24  | 15  |

  (Level 6 from the calibration above, against three Level 5s.) Even steps throughout,
  except Level 9, where bots stop missing their shots (`aim.perfectFromLevel` 9, ARCHIVE
  13r), not a planning matter. Territory a round rises from 165 at Level 2 to 511 at
  Level 10, pieces a phase from 11 to 24.

## 13zg. Bot learning, moved here from BOT_LEARNING.md (2026-10-14)

`docs/BOT_LEARNING.md` held the plan agreed with the user on 2026-10-07 — stronger bots by
valuing options, then learning the weights, and learning how machine learning fits a game — and
its progress: steps 1 and 2 done (12x, 12y), step 3's first run a learned fit about as good as
the hand-made one (12z), then paused. On 2026-10-14 the user closed it, its remaining steps
dropped, since the bots have changed much since; it is kept here, and code comments name its
parts as `ARCHIVE 13zg` with the step or finding (A, B).

### 1. The idea

#### What the current bot measures, and what it misses

The bot's build phase is driven by the minimum cut (`SealPlanner` in `ai/src/tactics.ts`,
`Builder.decide` in `ai/src/building.ts`): how many blocks the cheapest sealing wall still
needs. After a breach it repairs tight first (ARCHIVE 10s), and widens only within a
budget (`widestAffordable`, `piecesAffordable`).

The testers often did something else: **while repairing, they laid pieces that already
surrounded new ground — even new castles — so after five pieces they had as many gaps as
at the start of the phase, then closed a far larger loop in time.** It paid off in
points and gun room. Any score built on "gaps left" calls those moves mistakes, because
by that measure they are.

#### What the player was reasoning about

1. **The best result still reachable in the time left.** "Twelve pieces left: the big
   loop needs ten more blocks and gives two castles and 150 tiles; the tight repair needs
   three and gives one castle and 40 tiles."
2. **The bail-out.** "If it goes wrong, I can still close the tight ring in time." Going
   big costs little while the cheapest seal stays affordable; the risk is real only once
   it no longer fits.

Both are computable from what the bot already has: the candidate walls with their
remaining cost (`SealPlanner.options` at several widths, single castles, pairs, all),
and the pieces it can still lay (`Builder.piecesAffordable`, ~3.5 cells a piece).

#### The measures (the "features")

Defined per player, on the board as it stands during their build phase:

| Name               | Meaning                                                                                                                                                     | Source                                        |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `cheapestSeal` (T) | Blocks still needed for the cheapest wall sealing ≥1 castle                                                                                                 | `SealPlanner.cheapest(1, …)`                  |
| `budget` (B)       | Blocks the player can still lay this phase                                                                                                                  | time left × placement rate × cells a piece    |
| `bailoutSlack`     | B − T: the safety margin                                                                                                                                    |                                               |
| `reachableValue`   | max over candidate walls W of value(W) × P(finish W)                                                                                                        | below                                         |
| value(W)           | Points W would bank: enclosed tiles × castles (the scoring formula, PLAN §1.7), plus a term for gun room (`cannonRoom`)                                     | build W's tiles on a copy, `computeEnclosure` |
| P(finish W)        | Chance of closing W in time, from its slack: B against W's remaining cost, with an allowance for fit waste (pieces/budget runs 108–137%, ARCHIVE 12h stats) | to be fitted                                  |
| `carryOver`        | Wall that survives the sweep into the next round (touches territory)                                                                                        | `sweep.ts` rules                              |

**The key effect:** laying five tiles on the big loop barely changes T, but cuts the big
wall's remaining cost by five, so `reachableValue` rises. A score using it prefers exactly
what the testers did.

**Cost:** cutting every candidate wall again for every candidate placement is far too
slow (hundreds of placements × several cuts). Cut the walls **once per turn**, as the bot
already does, and score a placement by how many tiles of each wall it covers, weighted by
that wall's value — a softer version of today's `fit`, which aims at one wall. Caches last
one turn, never a tick (CLAUDE.md gotcha: bots act in turn and change the board).

---

### 2. The steps

#### Step 1 — Check the theory against the testers' recordings

**Question:** do the measures explain the risky play? Do the two testers differ as the
user observed — **Mausica cautious, valuing immediate repair; Thomas, the more skilled,
taking bigger risks and playing longer-term**?

**Data:** `recordings/` — five matches replay exactly (2026-09-30 to 10-05, protocol 16,
format 1); the four of 2026-09-28 do not parse (fields added since). Sparse: tendencies,
not proof. Bots L3–L5 at the same tables give a baseline.

**Method:** replay each recording (`replayRecording`'s loop, `protocol/src/recording.ts`)
and, for every `place_piece` by every player, take the measures on the board just before
it, then after:

- ΔT: did the piece reduce the cheapest seal? (gap-closing vs gap-neutral moves)
- Δ`reachableValue`, `bailoutSlack` at the time
- per build phase: T at the start and end, castles and enclosed tiles at the start and at
  the resolution, points banked, whether the seal failed.

Per player: share of gap-neutral placements, how they correlate with slack (risk taken
only with slack in hand?), phases that ended with more castles/area than they began with,
failed phases. Compare Thomas, Mausica, and the bots by level.

**Deliverable:** a findings section below, and the analysis kept as a harness mode if it
proves useful (`--replay … --placements FILE`, a CSV per placement), else a script
outside the repository.

#### Step 2 — The rule: "go big while a bail-out remains"

In `Builder.decide`, when something needs repair (and when expanding):

1. Take the tight repair and the bigger options (walls with more castles or room).
2. Pursue the most valuable option that fits the budget, **provided the tight repair
   would still fit after it** (slack after the big plan ≥ a margin).
3. At every replan, re-check; switch to the tight repair as soon as the bail-out is
   threatened.

**History to respect:** ARCHIVE 10s — widest-first repair lost a quarter of all rounds,
one to three cells short with the phase spent on a wider wall that did not close. It had
no bail-out check. Tight-first fixed the losses by giving up the upside. The offensive
trait's small-breach widening (`widensWhileRepairing`, `SMALL_REPAIR`) is a narrow form of
this idea.

**As a personality variant first** (a risk trait value, `config/ai.default.json`,
`botProfile`), so it is measured, not assumed.

**Measure:** soak against today's bots — same seats both ways (CLAUDE.md: position
matters), Levels 5 and 8, three players and teams; `--stats` columns: castles sealed,
cannon room, forfeited rounds, points. Success: more points and room, no rise in
forfeits. Use `npm run soak -- --only …` style batches or headless runs directly.

#### Step 3 — The learned scoring function

Replace "which wall, then fit it" with "score every legal placement of the piece in hand":

- **Score** = Σ weightᵢ × featureᵢ(board after the placement), features from §1 plus
  cheap ones the tactics already compute: one-tile holes no piece can fill, thickness on
  the weakest path (`weakestWall`), pockets, guns left inert, cells spilt inside the wall.
- **Training:** the cross-entropy method (CEM) — sample weight vectors from a Gaussian,
  play headless matches with each (bots using the score against fixed opponents, both
  seats), keep the best ~10%, refit the Gaussian, repeat. Objective: points banked and
  rounds survived; forfeits heavily penalised. Plain TypeScript in `tools/headless`,
  the existing harness and soak machinery, this machine's CPU. No money.
- **Why CEM:** it is how linear-feature Tetris agents were trained to clear millions of
  lines; the problem (place pieces on a grid, delayed reward) is the closest studied
  cousin of this one; it needs no gradients and is easy to inspect.
- **Readable result:** a weight per feature, kept in `config/ai.default.json` behind the
  schema (no rule hardcoded). Personalities become weight sets (offensive weighs
  `reachableValue`, defensive `bailoutSlack`).
- **Levels:** strength from noise (choosing among the top few by a temperature), the
  existing pace and sloppiness, and the planned "misses like a person" work. The soak
  must show the ladder in order (ARCHIVE 12h).

**Success:** beats step 2's bot and today's bot in soaks at the same level and pace.

#### Step 4 — Later, if wanted

Lookahead (play the rest of the phase out with random future pieces and a cheap policy,
score by the average outcome), or a neural value function trained in Python. Not now.

---

### 3. Constraints that hold throughout

- **The game must not change for people.** Only how bots choose; rules untouched.
- **Determinism.** `sim` and `ai` may not use `Math.random`, `Date.now`, `performance`
  (lint rule). Weighted sums and argmax are deterministic; avoid `Math.exp` and friends in
  bot code (implementation-approximated), or use `math.ts`/`trig.ts`.
- **No upcoming pieces.** The sequence is derivable from the seed, but people see only the
  piece in hand (the preview was removed); bots must too.
- **Pace.** A bot lays pieces at its level's pace (`placementBaseMs`,
  `placementPerCellMs`); learning chooses where, never how often.
- **Time per plan.** A plan costs ~5 ms and the server's tick waits on its bots; plans are
  spread by `PlanningSlots`. New features must fit; profile with the think-time benchmark
  method of ARCHIVE 12w (time `Bot.think` over fixed tables, `--cpu-prof`).
- **Before-and-after soaks** per CLAUDE.md: `git stash`, run, pop, run; edit nothing while
  a soak runs; check hashes reproduce.
- **Commits** are the user's to approve, each time.

---

### 4. Progress

- 2026-10-07: plan agreed and written. Step 1 started: a first pass with simple
  measures (below). Still to do in step 1: `reachableValue` and `bailoutSlack` proper
  (area a wall would enclose, the player's own placement rate for the budget), and the
  split of gap-neutral pieces into progress and waste by them.
- 2026-10-07: step 1 proper done (findings below). The question is answered by hindsight;
  `reachableValue` over minimum-cut walls was built and does not explain the play.
  Decided with the user: A, the unfillable last gaps, then B, step 2 adjusted by the
  findings.
- 2026-10-07: A done (below): plans route round tiles no piece can cover; failed rounds
  down about a point at every level measured. Step 2 (B) started.
- 2026-10-07: B done (below). Going big while breached and widening the territory all
  round were measured and dropped; **widening once sealed — pushing the standing wall out
  to another castle, or a stretch of land beside it — is kept for every bot**: one such
  bot against two of the old won 65 of 96 at Levels 5 and 8. Next: step 3.
- 2026-10-07: step 3 started: a learned fit (`fitWeights` in `ai.default.json`, null =
  the hand-made fit; `buildScored` in `building.ts`) scoring every legal placement near the
  plan, the tightest repair, the thickening targets and the outer skin by ten features;
  trained by `tools/headless/src/cem.ts` (each candidate head to head against two of
  today's bots, `fitEval.ts`).
- 2026-10-07: step 3's first run done (findings below): the learned fit about equals the
  hand-made one — a small gain at Level 5, none at Level 8. **Paused here by the user's
  decision**; the pipeline is committed with `fitWeights` null, and the work left is §6.

### 5. Findings

#### Step 1, first pass (2026-10-07)

**Data:** the five recordings that replay exactly — two testers against L3–L5 bots, two
two-against-two and one six-player match per pairing; 3,080 pieces in 214 player-phases.
The script is `tools/headless/src/placements.ts` (run `npx tsx src/placements.ts` in
tools/headless; writes /tmp/bw/placements.csv and phases.csv). Its measures: for every piece, the cheapest seal of ≥1 castle before and
after (T), and of ≥2 castles; per build phase, what the player held as it opened and at
the resolution.

**Per build phase** (almost every phase opens breached; castles and tiles are the change
from the phase's opening to its resolution):

| Player  | phases | failed   | points/phase | castles Δ | tiles Δ | gap-neutral share in breached phases |
| ------- | ------ | -------- | ------------ | --------- | ------- | ------------------------------------ |
| Thomas  | 44     | 7 (16%)  | 232          | +1.80     | +81     | 37%                                  |
| Mausica | 44     | 12 (27%) | 99           | +1.07     | +44     | 32%                                  |
| bots L3 | 18     | 3 (17%)  | 66           | +1.00     | +30     | 24%                                  |
| bots L4 | 38     | 8 (21%)  | 53           | +0.79     | +28     | 23%                                  |
| bots L5 | 70     | 10 (14%) | 165          | +1.31     | +62     | 22%                                  |

**Per piece:**

| Player     | pieces | laid while unsealed | of those, gap-neutral | median T then | median s left | sealed: piece brings a 2nd/next castle closer |
| ---------- | ------ | ------------------- | --------------------- | ------------- | ------------- | --------------------------------------------- |
| Thomas     | 731    | 68%                 | 50%                   | 6             | 12.9          | 61%                                           |
| Mausica    | 576    | 78%                 | 41%                   | 5             | 12.4          | 59%                                           |
| bots L3–L5 | 1,773  | 54–62%              | 33–37%                | 3             | 10–14         | 25–38%                                        |

**What it hints at** (five matches: tendencies, not proof):

- **Thomas plays the long game the user described, and it pays.** Half his pieces laid
  while unsealed leave the cheapest seal where it was, and he lays them with twice the
  gap the bots leave open (median 6 blocks against 3). He ends a phase with +1.8 castles
  and +81 tiles, banks 232 points a phase — 40% more than L5 bots — and fails 16% of
  phases, about as often as L5.
- **Mausica repairs more and expands less, but caution did not make her safer.** Fewer
  gap-neutral pieces (41%), more of her pieces spent while unsealed (78%), less gained
  (+1.07 castles, +44 tiles, 99 points a phase) — and the most failed phases of anyone,
  27%. She also lays fewer pieces (13.1 a phase against Thomas's 16.6): with fewer pieces
  the tight repair is the right call, and still it often did not close. Speed and fit,
  not strategy, look like her limit.
- **The bots are the cautious ones.** The fewest gap-neutral pieces (22–24% in breached
  phases), and once sealed, only 25–38% of their pieces bring another castle closer,
  against about 60% for both testers: they thicken where people expand. That is the gap
  steps 2 and 3 aim at.
- **Not yet shown:** that Thomas's gap-neutral pieces are progress rather than waste. By
  the crude test (does the piece lower the cost of sealing two castles?) about half are
  for him and for Mausica alike; but that test misses a wall widened round the same castle
  for room. `reachableValue` (ground a wall would enclose, step 1 proper) is what can tell.

#### Step 1 proper (2026-10-07)

**The script** (`tools/headless/src/placements.ts`, three minutes over the five
recordings) now measures, for every piece and on the island it landed on (37 pieces went
on a teammate's), before and after: every candidate wall (each castle alone, each pair,
all of them, at room radii 0–3) with its remaining cost and its value (enclosed tiles ×
castles, the wall stood in on a copy); the budget (time left × the owner's own rate of
laying cells × their own efficiency, blocks of the cheapest seal removed per repairing
cell, 0.41–0.48 for everyone); `bailoutSlack` = budget − T; and `reachableValue`, max over
walls of value × P(finish). **In hindsight**, at the resolution: whether each cell of the
piece ended in the wall round the player's territory ("sealing"), standing elsewhere, or
swept — and per phase, the wall finally sealed, priced as its blocks not yet standing as
the phase opened.

**1. Gap-neutral pieces are progress for people, mostly not for bots.** Of the cells of
pieces laid while unsealed in phases that sealed, the share that ended in the sealing wall:

| Placer  | repairing pieces | gap-neutral pieces |
| ------- | ---------------- | ------------------ |
| Thomas  | 66%              | 67%                |
| Mausica | 61%              | 66%                |
| L5      | 55%              | 47%                |
| L4      | 54%              | 43%                |
| L3      | 57%              | 33%                |

A tester's piece that leaves the cheapest seal where it was is as much part of the final
wall as one that closes a gap. A bot's is spill and thickening.

**2. Thomas closes far bigger walls than he needs, and they cost more than his "budget".**
Sealed phases that opened breached, medians:

| Player  | phases | tight seal | wall sealed | budget | sealed / budget | sealed > 1.5× tight | value at the end |
| ------- | ------ | ---------- | ----------- | ------ | --------------- | ------------------- | ---------------- |
| Thomas  | 36     | 8          | 30          | 22.4   | 1.4             | 97%                 | 214              |
| Mausica | 31     | 8          | 17          | 18.1   | 1.1             | 58%                 | 48               |
| L5      | 58     | 7          | 17          | 18.6   | 0.9             | 64%                 | 62               |
| L4      | 28     | 11         | 14          | 20.4   | 0.7             | 36%                 | 37               |
| L3      | 15     | 7          | 14          | 20.8   | 0.7             | 47%                 | 35               |

The budget, priced at repair efficiency, understates what a long wall costs to lay: on a
long run nearly every cell becomes wall, while a repair's last blocks are dear. **Budget
for a wall in cells, at about 0.6 of a cell laid a block** (the sealing share above),
not in blocks of the cheapest seal. Once sealed, the same holds: 45% of Thomas's cells end
in the sealing wall (he widens), against 12–24% for bots and Mausica (they thicken — 60–75%
of their cells stand off the seal).

**3. Risk with slack in hand.** Median `bailoutSlack` (blocks) when laying a repairing /
a gap-neutral piece while unsealed: Thomas 6.9 / 9.2, Mausica 3.6 / 5.0, bots 9.3–10 /
8.4–8.8. Thomas goes neutral when he has more margin than when he repairs; bots do the
opposite (a bot's neutral piece is mostly a bad fit, not a choice). Mausica plays on half
Thomas's margin throughout. By slack band, the share of neutral pieces whose phase sealed:
slack 0–5: Thomas 61%, Mausica 51%, bots 27–41%; 10–20: Thomas 88%, Mausica 79%, bots
64–84%.

**4. What fails, fails at the end, and was affordable.** Every one of the 40 failed phases
opened with a tight seal of 5–12 blocks against a budget of 14–24 (as ARCHIVE 10s found
for bots), and ended 1–3 blocks short in 37 of them. The chance of sealing by the cheapest
seal over the budget at the time, every piece laid while unsealed, pooled:

| T / budget | < 0.2 | 0.2–0.4 | 0.4–0.6 | 0.6–0.8 | 0.8–1 | 1–1.5 | > 1.5 |
| ---------- | ----- | ------- | ------- | ------- | ----- | ----- | ----- |
| sealed     | 97%   | 85%     | 66%     | 58%     | 59%   | 49%   | 12%   |
| Thomas     | 100%  | 96%     | 78%     | 57%     | 67%   | 38%   | 0%    |
| bots       | 96%   | 80%     | 62%     | 57%     | 46%   | 33%   | 9%    |

So **a bail-out needs a large margin**: the tight repair should cost no more than about a
third of the budget to be ~90% safe — far from "it still fits". At the same margin Thomas
seals more often than the bots (96% against 80% at 0.2–0.4), and **10 of the bots' 21
failed phases ended on a gap no piece in the bag could fill** (`repairStuck` > 0 in the
recordings' statistics), against 1 of the testers' 19: the bots' endgame fitting, not
their choice of wall, is where they lose rounds.

**5. `reachableValue` over minimum-cut walls does not explain the play.** Gap-neutral
pieces raised it for 34–37% of the testers' pieces and 26–41% of the bots' — no
difference — and in 33 of Thomas's 37 sealed phases the value he ended with exceeds every
affordable candidate wall. The walls people close are not minimum cuts round castles and a
band: they follow the old wall and the coast and take in whole stretches of land at once.
Value by the min-cut family is the wrong family; step 2 needs candidate walls of that kind
(the wall last round, its ring widened, the coast-hugging loop), or step 3 a feature that
does not depend on enumerating walls.

**For the next step**, then: the testers' long game is real, it is progress and it pays
(Thomas 232 points a phase, L5 165); it is taken with slack in hand; a bail-out must keep
the tight repair to about a third of the budget; and separately, the bots lose half their
failed rounds to unfillable holes at the end.

#### A: the unfillable last gaps (2026-10-07)

**Where they came from**, 16 matches of three bots a level (Levels 3, 5, 8), on the build
phase's last tick: 12–14% of rounds failed, and in a quarter to a third of those the
cheapest seal still ran through a tile no piece of the bag could cover. Two thirds of
those tiles were unfillable already as the phase opened — a shot's hole between wall and
sea or wall and gun, once one-cell pieces stop being dealt — and a third were boxed in by
the bot's own pieces during the phase. At the opening, 36–58 of ~470 player-rounds had
their tightest repair running through such a tile.

**The change** (`markUncoverable` in `building.ts`, `coverable` in the new
`ai/src/coverage.ts`): before each plan, every empty tile of the island that no piece of
the bag could cover joins the bot's `unreachable` set, which the planner already routes
round. The bag is the rules' (which pieces the round can deal), not foresight. A build
phase only fills the board, so a tile uncoverable now stays so for the round. `analysis`
uses the same `coverable` for `repairStuck`.

**Measured**, 96 matches a variant, three players, dealt personalities, seeds 1001–1096,
with a temporary switch per part (rows are player-rounds, ±1 SE ≈ 0.6 points):

| Variant          | failed rounds | of them on an unfillable gap | points a round | knockouts |
| ---------------- | ------------- | ---------------------------- | -------------- | --------- |
| L5 before        | 12.8%         | 120                          | 103.5          | 12        |
| L5 routing       | 11.5%         | 55                           | 108.6          | 11        |
| L5 fit guard     | 12.4%         | 105                          | 104.8          | 13        |
| L5 both          | 11.5%         | 60                           | 108.0          | 6         |
| L8 before / both | 12.4% / 11.4% | 131 / 71                     | 129.9 / 133.2  | 14 / 13   |
| L3 before / both | 13.9% / 11.8% | 120 / 48                     | 82.2 / 84.0    | 28 / 17   |

The routing does the work; a guard in `fit` against placements that leave a planned tile
uncoverable (penalised as one covered tile) added nothing beside it and was dropped. No
cost in time (the soaks ran as long). The final code reproduces the routing variant's
hashes. Every level gains, the low ones most; the ladder is not re-measured.

#### B, first version: going big while breached (2026-10-07)

**As built** (measured behind a temporary switch, then dropped): breached, a bot builds the most valuable wall it can finish — the
ground it held as combat began (remembered during combat, since the first placement of
a build phase refreshes territory for everyone), that ground widened by 1–3 tiles, or a
castle wall with room — while the tightest repair costs at most `bailoutShare` of the
cells it can still lay, priced at repair efficiency (0.45 blocks a cell); a big wall is
finishable at 0.55 blocks a cell (the bots' sealing share), must be worth 1.25× the tight
one, and a chosen one is kept unless another is worth 1.15× more. Checked at every plan.

**Measured**, every bot balanced at Level 5, three players, 96 matches, seeds 1001–1096:

| bailoutShare | failed rounds | points a round | castles | room | knockouts | time  |
| ------------ | ------------- | -------------- | ------- | ---- | --------- | ----- |
| off          | 11.9%         | 103.1          | 1.09    | 2.88 | 5         | 251 s |
| 0.33         | 11.4%         | 106.9          | 1.10    | 2.94 | 2         | 297 s |
| 0.5          | 11.9%         | 105.6          | 1.09    | 2.99 | 2         | 331 s |
| 0.7          | 12.3%         | 106.0          | 1.09    | 3.03 | 2         | 354 s |

Points +3–4% and no rise in forfeits, but within noise, castles unchanged, and planning
18–40% slower. Counted over four matches at 0.33: of ~920 breached plans the bail-out
held 628 back, the tight repair was the most valuable affordable wall in 263, and a big
wall was chosen 27 times. At a bot's pace a third of the budget is ~8 blocks as a phase
opens, against a median tight repair of 7, and it shrinks as the phase runs. **Breached is
not where the testers' value comes from**: it is castles — Thomas ends a phase with +1.8
castles, and value is tiles × castles — and 45% of his cells once sealed go into a wider
wall where the bots thicken (step 1, finding 2). Once sealed, the wall standing is the
bail-out.

#### B, second version: going big once sealed (2026-10-07)

**Widening the whole territory does not work**: sealed, the candidate "territory widened
by 1–3 tiles" asks for a new perimeter outside the old wall, beyond any phase's budget.
Counted over four matches, the best wall within reach was the territory already held in
479 of ~530 plans. People push a **bulge** out from the wall they have. So sealed, the
candidates are the territory plus a patch of land of radius 2 or 4 round eight points
spread along the outside of the wall (the cut reuses the standing wall), and the castle
walls with room; the ground chosen is remembered, so the same bulge is built from plan
to plan. Bulges then won 100 of ~580 sealed plans at a gain threshold of 1.25×, and many
more gained 10–25%.

**Every bot changed**, balanced, three players, 96 matches, seeds 1001–1096:

| Variant              | failed rounds | points a round | castles | active guns | knockouts | time  |
| -------------------- | ------------- | -------------- | ------- | ----------- | --------- | ----- |
| L5 off               | 11.9%         | 103.1          | 1.09    | 5.45        | 5         | 251 s |
| L5 sealed, widening  | 11.7%         | 104.0          | 1.09    | 5.46        | 5         | 285 s |
| L5 bulges, gain 1.25 | 11.6%         | 102.4          | 1.08    | 5.54        | 1         | 363 s |
| L5 bulges, gain 1.1  | 11.6%         | 100.7          | 1.04    | 5.59        | 0         | 356 s |
| L8 off               | 14.7%         | 128.6          | 1.29    | 5.21        | 11        | 260 s |
| L8 bulges, gain 1.25 | 13.5%         | 132.4          | 1.27    | 5.67        | 3         | 380 s |
| L8 bulges, gain 1.1  | 13.2%         | 134.9          | 1.24    | 5.81        | 4         | 383 s |

**Head to head**, one bot with bulges at 1.1 and the breached rule at 0.33 against two of
today's, rotated through the three seats, 96 matches a level (seeds 2001–2096, fair
share 32, one standard error about 4.6):

| Level | wins     | failed rounds, it / today's | points a round, it / today's | active guns, it / today's |
| ----- | -------- | --------------------------- | ---------------------------- | ------------------------- |
| 5     | 32 (33%) | 11.5% / 11.6%               | 108.4 / 105.7                | 5.61 / 5.54               |
| 8     | 39 (41%) | 12.3% / 14.3%               | 137.7 / 131.9                | 5.75 / 5.34               |

A small gain at Level 8, about one and a half standard errors, and none at Level 5, for
planning about 45% slower. Castles do not rise: the bulges buy ground and gun room, not
the second castle that makes the testers' value.

#### B, third version: reaching for castles — kept (2026-10-07)

**The candidates added**: for each castle outside the territory, the territory and that
castle with a band of 0 or 2 tiles, so the cut reuses the standing wall and only bridges to
the castle; reaching for every castle on the island, as spare work already did. Head to
head as above (one changed bot, balanced, against two of today's, 96 matches a level):

| Changed bot                                 | L5 wins | L8 wins |
| ------------------------------------------- | ------- | ------- |
| bulges and the breached rule, no castles    | 32      | 39      |
| castles only                                | 41      | 46      |
| castles and the breached rule               | 51      | 47      |
| castles, bulges and the breached rule       | 49      | 47      |
| castles and bulges                          | 48      | 54      |
| castles and bulges, reach 0.8 blocks a cell | **65**  | **65**  |
| castles and bulges, reach 1.0               | 67      | 64      |

Castles carry most of it; the breached rule adds nothing reliable and was dropped, with
its memory of the ground held. **Reach** was what held it back: at 0.55 blocks a cell (the
bots' measured wall efficiency) a castle the old ladder would have tried was out of reach,
and a cheaper bulge was built first — found by a test board where widening sealed one
castle where the old ladder sealed two. At 0.8: castles a round 1.39 against 1.06 at Level
5 and 1.74 against 1.29 at Level 8, points 23–33% more, failed rounds 12.9% / 12.1% and
14.1% / 14.8% (it / today's).

**As kept** (`widensWhenSealed` in each risk trait, true for all three; `widen` in
`building.ts`; `SealPlanner.around` cuts round given ground): sealed, after the guns are
recovered, a pocket is taken when short of room, and a thin wall is thickened for the
secondary and defensive traits, the bot weighs the wall it chose last, eight bulges at radii
2 and 4, the castles, and the castle walls with room; builds the most valuable it can
finish (cost at most cells left × 0.8 × the level's risk margin) if worth 1.1× what it
holds; keeps its choice unless another is worth 1.15× more; else the ladder as before.

**Every bot widening**, dealt personalities, three players, 96 matches (seeds 1001–1096):

| Level      | failed rounds | points a round | castles     | knockouts | at the cap |
| ---------- | ------------- | -------------- | ----------- | --------- | ---------- |
| 5 off / on | 11.5% / 11.6% | 108.6 / 113.8  | 1.13 / 1.20 | 11 / 12   | all / all  |
| 8 off / on | 11.7% / 12.7% | 136.5 / 148.4  | 1.28 / 1.38 | 13 / 18   | all / all  |

The ladder, all widening, one bot against two Level 5s, 96 matches: Level 4 won 12 (12h:
15%), Level 6 won 33 (12h: 42%) — in order, Level 6's edge smaller, about 1.7 standard
errors. **Time**: a build plan's mean 7.3 -> 7.8 ms at three players (Level 5) and 5.0 ->
6.1 ms at eight (Level 8), the worst 82 -> 93 and 47 -> 67 ms (four runs at once on this
machine, so for comparison only).

#### Step 3, first run: a learned fit (2026-10-07)

**What is learned**: only where the piece in hand goes. The ladder still decides which
walls matter; a learned score then weighs every legal placement near any of them — the
plan, the tightest repair, the thickening targets, the outer skin — by ten features
(`FIT_FEATURES` in `config/src/ai.ts`): cells on each, cells spilt inside, cells wasted,
the plan's and the repair's cells times urgency (the repair's cost over what the phase can
still lay), and whether the placement finishes the plan or the repair. `fitWeights` in
`ai.default.json`, null by default (the hand-made fit), so the game is unchanged.

**Training** (`cem.ts`, `fitEval.ts`): ten iterations of sixteen candidates and the
current mean, each 24 matches head to head against two of today's bots at Level 5, the
same seeds within an iteration; the best four refit the Gaussian; `plan` held at 4 for
scale. Seventy minutes on this machine. The mean, by iteration: −0.08, −0.06, −0.12,
+0.06, +0.06, +0.33, +0.07, +0.10, +0.16, +0.33 (relative score: its points minus the
opponents' mean, over that mean, a match each).

**Learned** (plan 4): finishes the repair 8.3, the repair's cells 1.9 plus 2.3 × urgency,
spilt inside −4.2, skin 1.7, thicken 0.9, finishes the plan 0.3, the plan's cells −0.2 ×
urgency, waste −0.2. It learned what step 1 found by hand: rounds are lost in the last
blocks, so a placement that closes the repair is worth most.

**Checked on 96 fresh seeds** (900001–900096), today's bot in the same seat as the noise
— the measure sits above zero even then, since a mean of ratios leans upward:

| Level | relative, today / learned | wins, today / learned | failed rounds, today / learned |
| ----- | ------------------------- | --------------------- | ------------------------------ |
| 5     | +0.086 / +0.193           | 32 / 35               | 97 / 102                       |
| 8     | +0.088 / +0.074           | 35 / 30               | 118 / 114                      |

A small gain at Level 5, where it was trained (about two standard errors on the relative
score, nothing in wins), and none at Level 8. **The learned fit about equals the hand-made
one**: with the ladder choosing the walls, where a piece goes has little left to give.
What could: features for the choice of wall itself, training at more levels than one, and
more matches a candidate (24 leave one iteration's figure noisy by ±0.1).

---

### 6. The tools left

The next steps this section listed (learning the choice of wall, training better, a straighter
objective, levels from a learned bot, lookahead) were dropped on 2026-10-14 by the user's
decision: the bots have changed much since (13r, 13t–13v, 13z, 13zd). The pipeline stays,
`fitWeights` null.

**How to run what exists**: `npx tsx src/fitEval.ts --weights '{...}' --seeds 1,2,3
[--level 5]` in `tools/headless` plays one weight vector head to head (`--weights null`
measures today's bot against itself); `npx tsx src/cem.ts [--iterations 10] [--population
16] [--elite 4] [--matches 24] [--level 5] [--out DIR] [--resume]` trains, writing
`state.json` (the mean and spread) and `log.jsonl` (every candidate) to `DIR`. The first
run's mean is in §5; to try it, put it in `fitWeights`.

## 13zh. v0.9.6 (2026-10-14)

Released after the test sessions approved it: scoring by ground and guns (13zd, its design 13ze)
— territory no longer multiplied by castles, 5 points a gun firing at the resolution — and bots
that value a castle for the guns it earns, where the wall leaves them room. Protocol 24: the
ruleset gained two keys, so a test session needs the server rebuilt and every page reloaded. The
testers' matches the scoring and the build planning were waiting on are done, and their open
items left PLAN §11.

## 13zi. More ground for the same pieces: bold widening (2026-10-14)

PLAN §11 item 1.4, with the user's rule to take a small meaningful gain and close there. The
yardstick: Thomas over 17 recorded matches, 155 rounds, held about 120 tiles of ground a round
with 2.1 castles, 16.4 pieces and room for 8.5 more guns — 7.3 tiles a piece. Level 6 bots in the
scoring soak's ladder tables held 88 with 2.2 castles and 17.1 pieces: the castles were no longer
the gap, the ground was.

**Measured, step by step** (Level 6, four players, 16 matches on the same seeds; the harness's
new `--record` makes bot matches recordings, and `placements.ts` takes their folder):

|                                                    | castles | ground  | pieces | a piece | room    | failed | score     |
| -------------------------------------------------- | ------- | ------- | ------ | ------- | ------- | ------ | --------- |
| the planner as played                              | 2.27    | 91      | 16.9   | 5.4     | 5.9     | 11%    | 1,556     |
| every strategy, no budget                          | 2.44    | 96      | 17.3   | 5.5     | 6.1     | 13%    | 1,608     |
| + wider walls (room 3–6, reach 4, all castles 2–4) | 2.46    | 100     | 17.2   | 5.8     | 6.7     | 11%    | 1,701     |
| + room 8–10, all castles 6                         | 2.45    | 100     | 17.1   | 5.8     | 6.6     | 11%    | 1,704     |
| + bold widening, no budget                         | 2.62    | 115     | 17.3   | 6.7     | 8.6     | 11%    | 1,891     |
| **bold widening, the real budget**                 | 2.48    | **106** | 17.0   | **6.2** | **7.7** | 11%    | **1,767** |

So the search was not the limit (every strategy weighed gave 96), nor the walls offered (wider
rings gave 100 and were dropped). **The diagnosis** (`placements.ts`, Thomas's recordings against
16 recorded Level 6 matches): the bots laid faster (3.0 cells a second against 2.7) and repaired
as efficiently (0.42 seal blocks a repairing cell against 0.40), but were cautious — breached, they
sealed walls 1.2 times their budget where Thomas went to 1.5, keeping 13–14 blocks spare to his
8; sealed, 42% of their cells ended in the sealing wall and 47% standing elsewhere (thickening),
against his 48% and 41%. The widening's reach is the bot's pace times its level's
`riskMargin`, a caution right when a bot judged by estimate; a planned phase is exact.

**Built**: a strategy's spare work may be `widen` — the walls widened while it pays, then
thickened — with `bold`, a margin of 1 or 1.3 in place of `riskMargin` and any gain worth
building, offered from every first wall (`BOLD`). The two lead `ai.planning.order` after the lean
ladder, so a level's few strategies include them. The wider wall chosen is kept until built, as
`keptSpareWork` keeps its own: weighed afresh at every piece it doubled the bots' worst ticks
(p99 26 → 63 ms); kept, the cost is small (one process, three matches: Level 2 p99 5.9 → 7.7
ms, Level 6 15.6 → 16.9 ms, the worst tick no higher).

**The ladder** (each level against three of the one below, the scoring soak's seeds): wins of 32
for Levels 2–10 13 11 14 14 11 19 17 18 15 → 11 20 25 17 17 15 14 23 17, summed 132 → 159 (fair
share 72); ground up at every level (Level 1 44 → 51, Level 6 88 → 104, Level 10 153 → 172) at the
same pieces, failed rounds 10–13% → 11–14%. The soak's files and script are in
`soaks/ground-2026-10-14/`.

## 13zj. Bots that hold ground as people do, moved here from PLAN §11 item 1 (2026-10-14)

The user's task of 2026-10-11, worked in steps each agreed before it was built; every step is
done, so the item left PLAN as it stood. Its parts: the yardstick (`buildStats.ts`, 13r), the
dead guns (13t, 13y), the opening and pace (13v), more ground (13zi), and the build phase played
out in advance (13z, its design 13zf). One thing stays conditional: the planning score's weights
(13zf step 3), only if play shows a need. Code comments that named the item name this section.

1. **Bots that hold ground as people do** (the user's task, 2026-10-11; a longer one, worked
   in steps, each agreed before it is built). Bots now shoot as well as the good tester at
   Level 5–6 (ARCHIVE 13r), and lose to him badly all the same: the gap is in building.

   **The finding** (2026-10-11, v0.9.2, `20261011-125336-local-le4ylw`: Thomas alone against
   two Level 5 bots, Bot 3 balanced / points / balanced cannons and Bot 2 defensive /
   finisher / secondary; ten rounds, replayed exactly). Thomas 4,841 points, the bots 1,220
   and 844. In combat they were even: own accuracy 82% against 83%, walls destroyed per gun
   per combat phase 2.68 against 2.74. Per round on average:

   |        | territory points | damage points | castles sealed | guns active | wall tiles |
   | ------ | ---------------- | ------------- | -------------- | ----------- | ---------- |
   | Thomas | 433              | 51            | 2.9            | 9.5         | 100        |
   | Bot 3  | 94               | 28            | 1.6            | 4.3         | 60         |
   | Bot 2  | 59               | 26            | 1.2            | 3.5         | 71         |
   - **Ground is the game.** Nine tenths of Thomas's score was territory. In round 1 he
     sealed 3 castles and 378 points of ground, laying 28 pieces; each bot sealed one castle
     and 36–44 points, laying 17. The castles brought guns (12 by round 3, 21 by round 5,
     against the bots' 7–8 and 4–10), the guns brought damage, and the lead was never in
     question. The bots' walls are the tightest that seal (the minimum cut, CLAUDE.md), with
     room for 0–7 guns where his held 20–22, and a balanced or defensive bot holds two castles
     at most (`maxCastles`).
   - **Dead guns.** Bot 2 owned 10 guns with none active in rounds 5–7 and fired nothing in
     rounds 6 and 7: it kept one castle sealed while every gun stood round another. The bot
     has a recovery for this (`Builder.decide` walls the castle with the guns once fewer than
     half fire, `reseal` weighs the guns kept), so something defeated it here — the cost, the
     budget, or the sweep. People almost never leave guns inert (ARCHIVE 13r); Levels 3–4 did
     for half or more of theirs in earlier sessions.
   - Thomas failed a round (round 6) and the bots could not punish it.

   **Research directions**, roughly in order:

   1. **A yardstick for building, people against bots**, as `shotStats.ts` is for shooting:
      from recordings' and bot tables' statistics (the `stats.csv` rows already hold castles,
      territory and damage points, guns owned and active, gun room, wall tiles, pieces placed
      against the pace allowed) — per round and by round, Thomas and Mausica beside each
      level. The target is the user's from 13r, now for the whole game: Thomas on par with
      Level 5–6 in points, not only in combat. One match is a tendency; more recordings at
      several levels (5, 7, 9) are wanted. **Built** (2026-10-11):
      `tools/headless/src/buildStats.ts` (recordings, `--alias You=Thomas`, `--since`; or
      `--bots` tables). Over the ten earlier matches Thomas held 301 territory points a round,
      2.2 castles and 8.4 guns firing (92% of his own); Mausica 93, 1.2 and 4.7 (99%) — about a
      Level 4–5 in building, with every gun firing; the bots in those matches L3–L5 52–107,
      1.1–1.3 castles, 50–78% of their guns firing. **Ambition does not grow with level**: in
      four-bot tables of one level (v0.9.2, six matches each) L3, L5, L7 and L9 all held 1.7–1.8
      castles and 117–146 territory points a round; the levels differ by pace (pieces a phase
      11.3 to 16.6) and aim, not by how much ground they wall.
   2. **The dead guns** — diagnosed and fixed (2026-10-11), with `tools/headless/src/botReplay.ts`,
      which plays a recorded local match again with live bots and reproduced every bot action
      of this one exactly. Bot 2 (defensive, Level 5) was breached every round. Its gun-keeping
      repair (`seal.cheapest(1, …, keepCannons)`, a wall round a castle and every gun) cost
      22–28 cells, and its budget is the pieces it can lay times `riskMargin` (0.8 at Level 5)
      times the defensive `riskScale` 0.7 — 6.7 pieces, about 23 cells, of a phase of 11.9.
      Round 4 it walled the guns back in; round 5 it began the 23-cell wall, could not finish,
      and as the budget shrank switched late to a cheap gunless castle (9); rounds 6 and 7 the
      gun wall was over budget from the start, so `reseal` (which skips any plan over budget,
      however many guns it keeps) chose the cheap castle (10), and the recovery branch began
      the 28-cell gun wall only after, with 6.8 pieces left. No fault in the code's own terms:
      a survival margin that never prices dead guns. Every repair against a person who
      breaches it each round ends the same way. **Built** (ARCHIVE 13t): with a life left, a
      seal keeping fewer guns than a continue would give is passed over, and the wall keeping
      the guns built at full pace —
      the user's rule. It ends the dead guns at no measurable cost (a Level 5 against two
      Level 9s: guns firing 86% → 91%, score 934 → 921 and failed rounds 11.3% → 12.2%, within
      noise, 72 matches each), and does not close the gap in points.
      2b. **Guns kept, counted by the wall** — fixed (ARCHIVE 13y): two test matches on v0.9.3
      showed bots sealing a gunless castle near their guns round after round, a wall judged to
      keep any gun within twelve tiles of its castles. Now a gun counts as kept only on the
      ground the wall would seal; not measurable in bot tables, approved in play (2026-10-14).
   3. **The opening, and pace** — done (ARCHIVE 13v, 2026-10-11): a bot's time goes on the
      piece in hand, Thomas's pace at about Level 6 and Mausica's at about Level 3, as the user
      set. It did what the ambition levers could not: territory a round now rises with level
      (Level 3 149, 6 211, 10 358 points, from 117–146 at every level), castles from 1.3 at Level
      1 to 2.4 at 10, and the ladder held.
   4. **More ground and more castles**, by level — done (ARCHIVE 13zi, 2026-10-14): bots of
      Level 5–6 sealed as many castles as people but held about a quarter less ground for the same
      pieces, kept 13 blocks spare where people ran theirs down to 8, and thickened where people
      pushed the wall out. The planner now also weighs widening once the walls stand, boldly
      (`BOLD`), before thickening. Level 6: ground 91 → 106 tiles a round, score +14%, the same
      pieces and failed rounds; the ladder held, ground up at every level. Thomas's 120 tiles
      at 7.3 a piece are not quite reached; closed there, the gain small but worth it (the
      user's rule).

   5. **The build phase played out before it starts** — done (ARCHIVE 13z, v0.9.4): every bot
      plays strategies out in the intermission and lays the best, with a minimum of three guns,
      failing on purpose with an effort, and slips, blunders and search depth by level; Thomas's
      target is Level 6. The ideas once item 5 — a little knowledge at the higher levels, the
      exact cells it can still lay and the next piece in view — were dropped (the user's decision,
      2026-10-14): planning several times a phase is smoother. Approved by the test sessions
      (2026-10-14); its step 3, the score's weights, only if play shows a need. ARCHIVE 13zf holds
      the design and every measurement.

## 13zk. Every tower at two costs (ST3b) and its first balance (2026-10-16)

**The idea** (the user's, 2026-10-16, after ST6): every special tower at a cost of 2 and of 3
cannons, the player choosing the tower and the cost that suits them, each variant told apart by a
lever of its own while what defines the tower stays: Big Bertha's cross-shaped crater, the
Architect's repair round it, and the Rapid Cannon redesigned by the user from "fast reloads" to
"more ammo" — as many cannons stacked on one footprint as it cost, a barrel each with its own
flight. The first design's single barrel at a flight factor of 0.4 would have needed about 0.27 at
cost 3, some 450 ms, where the bots' `readyDelayMs` and a person's clicking set the pace rather
than the flight. Never a cost of 1. A variant that will not balance may be left out in config.
The goal loosened with it: each variant 50–70% against an equal bot with no tower, a tower's two
variants 40–60% head to head — the towers are a fun addition, not a tournament standard.

**Built** (ST3b): a loadout is a variant, `bertha2` … `rapid3` (`TowerVariant`); `ruleset.specials`
has each kind's variants by cost, `"2"` and `"3"`, each with its footprint, flight factor and own
lever, one left out not offered (`offeredVariants`). A gun carries its `cost` (1 for a cannon) and
its shots in flight, `shotIds`, ready while a barrel is free (`isLoaded`, `barrelsOf`). State hash
version 4 and recording format 4; version and format 3, the towers at one cost, lived two days
between commits, were never released and are refused. Protocol 26. Bots draw among the offered
variants (`drawnSpecial` takes the ruleset's towers), count a Rapid Cannon by its barrels against
`minGuns` and in `gunsReady`. The lobby lists every variant ("Big Bertha · 3 cannons") with a line
by its own numbers; the emblem gains a pip a cannon it cost; the Rapid's flatter arc went with its
quick flight.

**Measured**: two-player tables of equal bots, seats in both orders, 96 matches a pairing at
Levels 3, 5 and 8 on the same seeds for every pairing of a level — each variant against none, each
tower's variants head to head, none against none as the control (49%, 43%, 47%: at 96 matches a
share reads ±10 points). About 2,900 matches a full round, 45 minutes on ten processes; later
rounds reran only the variants whose levers changed. Wins against none, Levels 3 / 5 / 8:

| round | Bertha 2             | Bertha 3           | Architect 2        | Architect 3                 | Rapid 2      | Rapid 3            |
| ----- | -------------------- | ------------------ | ------------------ | --------------------------- | ------------ | ------------------ |
| 1     | flight 1.5: 60/44/50 | flight 1: 69/52/47 | radius 2: 77/80/58 | radius 3: 84/89/62          | 68/57/56     | flight 1: 67/76/62 |
| 2     | 1.1: 63/63/46        | 0.75: 73/78/68     | radius 1: 75/64/66 | radius 2: 73/81/70          | (as round 1) | 1.15: 58/71/64     |
| 3     | 1.0: 73/65/60        | 0.85: 74/63/46     | (as round 2)       | radius 2, gun 1.5: 71/72/60 |              |                    |
| 4     |                      |                    |                    | radius 2, gun 2: 75/79/54   |              |                    |

Head to head, the cost-2 variant's share at the end: Bertha 49/53/50, Architect 43/40/43, Rapid
47/40/49 (round 1: 38/49/47, 27/28/44, 35/32/43 — the dearer variant far ahead but for Bertha).

**Read**: Big Bertha at an ordinary flight does at full accuracy about what the three cannons she
replaces would — a cross of about three walls a flight against three shots — so in round 1 she
gained nothing above Level 3; she needed a quicker shell, and the cheap one turned out to need
none slower. The user's idea of a slower cost-2 Bertha was the right lever in kind, and the soaks
put both on the other side of 1. The Architect was the strongest tower at Levels 3–5 (80–89%) and
fades with level, as better bots lose fewer walls; its radius moves in whole steps, so cost 3
keeps the larger one and a slower gun — a weak lever, within the noise against none, which moved
the head to head inside the goal. The Rapid Cannon came out on target at its first numbers but for
Rapid 3, its barrels slowed a little. Every variant is bought in about 65–75% of rounds (Bertha 3
and Rapid 3 at Level 3 in 50–55%, a second castle rarer there).

**Where it stands**: within the goal or at its edge everywhere but at Level 3, where every tower
reads 70–75%, and Architect 3 at Level 5 (79%) and Bertha 3 at Level 8 (46%), each a single
measurement at ±10. Final levers: Bertha 2 flight 1, Bertha 3 0.85; Architect 2 radius 1, Architect
3 radius 2 with its gun at 2; Rapid 2 at 1, Rapid 3 at 1.15. The balance is to how the bots use the
towers, by ST3's first buying rule. The soaks' files are in `soaks/towers-2026-10-16*/`.

## 13zl. The Architect's reach a circle, its gun at a cannon's flight (2026-10-16)

**Why** (the user's, 2026-10-16): Architect 3's slower gun (flight 2), the lever 13zk left it
with, was not liked — the tower is defence, and slowing its gun was a debuff beside the point.
Its reach was a square (Chebyshev), which moves in whole rings round a 2×2: 16 tiles at radius
1, 36 at 2, nothing between — and radius 2 at a gun's flight had been 73/81/70 against none.

**Built**: the reach is a circle, a tile's centre within `repairRadius` of the footprint's centre
(`inRepairReach`, in doubled coordinates so only the radius is fractional), in the repair and in
the bots' siting alike. The radius is a real number now; round a 2×2 it steps 2.2 → 16 tiles (the
4×4 square, so Architect 2 plays exactly as before), 2.6 → 24 (the square and the middle two of
each side), 3 → 32 (the 6×6 without its corners). The lobby tells the reach as blocks across,
twice the radius rounded. The harness gained `--set path=json` (a ruleset value overridden and
checked by the schema), and the tower soaks a runner in the repository,
`tools/headless/src/towerSoak.ts` — 13zk's `run.sh` and `analyze.py` stayed on another machine.

**Measured**: as 13zk, two-player tables of equal bots, 96 matches a pairing (48 seeds from 1000,
both seat orders), Architect 3 at a gun's flight; the share is Architect 3's:

| radius | vs none L3 / L5 / L8 | vs Architect 2 L3 / L5 / L8 |
| ------ | -------------------- | --------------------------- |
| 2.6    | 76 / 69 / 55         | 55 / 36 / 50                |
| 3      | 73 / 76 / 59         | 65 / 64 / 50                |

Level 5 at 2.6 again on 48 other seeds: 68 against none and 53 against Architect 2, so over 192
matches 68% and 45% — the 36 was noise (one standard error of a share at 96 is about 5 points).

**Kept**: radius 2.6 at flight 1. Against none 76/68/55, Level 3 strong as every tower is (13zk);
head to head Architect 2 takes 45/55/50, inside the goal. Radius 3 put Architect 3 back above the
goal at Level 5 and out of the head to head's band at Levels 3 and 5. Soaks in
`soaks/towers-2026-10-16-circle/`.

## 13zm. Feedback after the towers' first tests (2026-10-16)

Seven points from the users' test matches, triaged with them before building; all in the client.

- **Big Bertha on the cursor**: while she is ready, her cross outlined under the reticle — the
  tiles her shot would clear, from the gun the sim itself would fire (`nextTowerShot`) — and
  flames rising round it in place of the generic glow. A first try of tongues pointing outward
  read as sun rays; rising, curving tongues, longest over the ring, read as fire.
- **The Architect's reach shown**: it had been invisible. The player's own Architects' circles,
  a faint outline in their colour, grey for one inert, in the cannon and build phases (the user's
  choice: only their own, only where walls are planned); the ghost's while placing one.
- **Cannons to place as icons beside the cursor**, where the number had looked exactly like the
  combat's count of guns ready; the tower chosen leads the row as its emblem and takes its cost's
  cannons out of it. The bar's count went with it (the user's), its castle-choice prompt and the
  tower line kept.
- **The right button's hint** beside the icons whenever it would switch: a mouse with the right
  button lit, a turning arrow, and the symbol a click switches to.
- **Bug, no fanfare for a seal by the overtime's last piece**: the client sounded a seal only
  while the phase read `build` after the frame's steps, and that piece ends the round in the same
  step, so the frame already read the intermission. It asks the phase the frame began in too.
- **Bug, cannons still shown with no room for them**: the sim ends the phase early for a player
  with nowhere left but keeps the count until combat, and the client showed the count. It shows
  none once no cannon fits (`placeableCannons`), and the right button no longer offers the tower.
- **The cannon ghost a square in every style** (the user's, after these): most styles drew it as
  their own shape — a ring, an ellipse, a cupcake, a cauldron, a hexagon, rounded boxes — which
  hid what a 2×2 takes up. One shared ghost (`drawCannonGhost`, `theme.ts`), the footprint's
  square with sharp corners, struck through where it cannot go, in each style's colour and line;
  Minimal's and Pixel's plain filled squares kept.

## 13zn. The special tower menu (2026-10-16)

**Why** (the user's): the lobby's list of every variant — each tower at each cost — would not
scale to more towers. Designed with the user before building: type cards with a cost switch
(rather than a grid of every variant), a click choosing at once with Done only closing (as the
gallery of looks), a live preview played by the real rules (rather than a scripted animation), in
the player's combat look — a style drawn from their favourites, or from all, where it is Random.

**Built**: a button in the person's own seat showing the choice opens the menu (`towerMenu.ts`;
what it offers and draws in `towerChoice.ts`, testable without a page). A card a tower — none
first, its icon the cannon's — by emblem, name and role; the cost switch under them, a cost not
offered greyed; a card's click takes the cost last chosen for that tower, else the cheapest; what
the variant does by its own numbers and when it can be afforded. The preview is `TowerShow`: a
28 by 10 board of two sealed rings, the chooser's gun and a rival's two, and a loop of shots fired
through the sim's own `fire`, landed by `resolveImpacts` and rebuilt by `repairWalls` — so Bertha
2's slower shell, Architect 3's wider reach (it takes in the wall above the tower, which cost 2
leaves broken) and the Rapid's barrels are the rules' and tested as such. `TowerPreview` draws it
with a `Scene`, the Architect's reach shown in combat for it (`Scene.showReachAlways`). Seen in
headless Chrome: the menu, each tower's preview, the lobby's button.

After a first look (the user's): the line on what the tower does went from under the lobby's
button, the menu saying it; and Bertha's two costs, which read alike, are told apart by her shell
against a cannon's — as fast at cost 2, faster at cost 3, so reloading sooner.

## 13zo. Special towers ST1–ST6: the packages as planned, moved here from SPECIAL_TOWERS.md (2026-10-17)

Built 2026-10-14 to 2026-10-16 in the order below; what the soaks and the users changed after
them is in 13zk–13zn. The design itself stays in `docs/SPECIAL_TOWERS.md` until the towers are
finished.

### ST1 — The rules in the simulation

`CannonKind`, the loadout on the player, `ruleset.specials` with its schema, buying (cost, once a
round, the cap, not at the opening), the impact towers first in line, the three towers' effects,
a tower as its cost in guns for the points; the state hashed; ASCII tests for each rule and each rejection.
No client, no protocol yet: the harness can already play matches with towers.

### ST2 — Settings, protocol and recordings

`MatchSettings.specials`, a seat's loadout in local and room setups (bots' drawn from the seed),
protocol 25, recording format 3, the server's checks, `--replay` reading the new header, the
tournament's switch in its settings and save.

### ST3 — Bots

Buying and placing in `Siting`, aiming a Bertha's shot in `Gunner`; the harness's `--specials`
and `--special`; `shotStats.ts` and `buildStats.ts` by kind. Tested in tables of bots before any
person plays it.

### ST3b — Every tower at two costs

Added after ST6 (the user's, 2026-10-16), before the soaks, since balancing one cost a tower
first would be soaked again. A loadout becomes a variant, a tower and its cost: `ruleset.specials`
per kind per cost with its own levers, a variant absent where it is not offered; the Rapid Cannon
as stacked barrels, a shot in flight each; state hash and recording format bumped, a header
naming each player's variant; protocol 26 (the `special` message and the seats carry the cost);
bots drawing among the variants; the lobby's and the tournament lobby's chooser **one list of
every variant** ("Big Bertha · 3"), for now; the emblem marking the cost (pips, say); the HUD
line and the harness's `--special bertha3,none` naming it. A fuller chooser, with descriptions
and a preview, choosing tower and cost apart, is for later (the user's, 2026-10-16).

### ST5 — The client: lobby, controls, HUD

The switch and the tower chooser in the lobby and in the tournament's setup, the right button in
the cannon phase, the ghost, the HUD's state, the second reload ring and the cursor's glow, every
text in English and German.

### ST6 — The client: emblems, effects, sound

The emblem in every style (one shared mark), the generic effects, the cues and their credits,
checked by screenshots in every style and by `&perf=1` at eight players.

## 13zp. Special towers ST8: the play-testing closed (2026-10-17)

The users played the game as it stands on main — the special towers at both costs, the tower
menu and its preview, the cursor's icons and hint, Bertha's cross and flames, the Architect's
circle, the square cannon ghost — and found no issues; the play-tests are finished (the user's,
2026-10-17). Left from ST8 for the user to decide: the next tower (§4 of SPECIAL_TOWERS.md, the
Bastion first) and a test without the cap of three towers on an island.

## 13zq. v0.9.7 (2026-10-17)

Released after the users' play-testing found no issues (13zp): special towers — Big Bertha, the
Architect and the Rapid Cannon, each at a cost of 2 and 3 cannons, switched on per table and off
by default — with bots that buy, site and fire them (13zk–13zo); the tower menu with its preview
played by the rules (13zn); the cursor's cannon icons and the right button's hint, Bertha's cross
and flames, the Architect's circle, the cannon ghost a square in every style, and two fixes, the
cannon count with no room and the seal's fanfare for the overtime's last piece (13zm). Protocol
26 and recording format 4: a test session needs the server rebuilt and every page reloaded, and
a v0.9.6 page cannot join a v0.9.7 room.

## 13zr. Special towers ST7: help and documentation (2026-10-17)

How to play gained two pages after the guns' (`howToPlay.ts`, ten pages now): **Special
towers** — two or three guns drawing together into one tower's badge, the three towers in turn
and both costs between them, "chosen in the lobby, costs 2–3 cannons" — and **the switch** — the
mouse's right button switching the ghost's square between a gun and the tower, the cursor's hint
beside it. What each tower does is not told there (the user's): the tower menu says it, by each
variant's own numbers, where it is chosen. Two screenshot scenes, `towers-cannons` and
`towers-combat` (`tools/screenshots.sh`). The docs were brought up to date with it.

## 13zs. The Lightning Tower (2026-10-17)

**The design** (the user's, settled with them before building; SPECIAL_TOWERS.md §2.4): an
impact tower that strikes the tile clicked on the instant, then jumps 2 (cost 2) or 3 (cost 3)
times, each to a wall at random within 4 tiles of the last strike — any live opponent's, across a
channel too — or, with none in reach or by its miss chance, to a tile at random in reach, the chain
going on from there. Its reload is an ordinary shot's flight to the tile clicked, though nothing
flies. A crackle of bolts on the cursor while it is ready (no reach circle, the user's), the
cannon's crack played high for its sound until the towers get their own (a work package, TS).
From it on, a new tower is balanced at Level 5 only: its variants against each other and against
no tower (the user's).

**Built**: `sim/src/lightning.ts` (`strikeLightning`, its chance from `streamFor(seed,
'lightning:' + shot id)`); the shot struck in `fire` and kept in the air as the reload, landing
nothing in `resolveImpacts`; one rule for what a strike clears (`strikable`, `strikeWall`), as
`resolveImpacts` always judged it. The kind and its two variants appended to the hash's codes, so
hash version 4 and recording format 4 stand and v0.9.7's recordings replay; `specials.lightning`
optional in the schema, absent offering none. Protocol 27. Bots aim it at the block of an
opponent's weakest wall with the most of their wall in its reach. The client: its emblem, a
jagged bolt from the tower through every strike, jumping a step at a time with a flash at each
(`TowerMarks.noteLightning`), the crackle on the cursor, the styles shown the match without the
shot that only reloads (`withoutLightning` in `Scene`), the menu's fifth card and its preview, and
How to play's tower page.

**Measured** at Level 5, 96 matches a pairing: with every jump finding a wall the tower was far too
strong — Lightning 2 82% and Lightning 3 90% against no tower, 3 against 2 64%. A miss chance of
0.5: 73%, 80%, 54%; of 0.7: 66%, 63%, 46%. The user found 0.7 high and asked for Level 8 and 0.6
beside it (Level 5 / Level 8): 0.5 68 / 77 / 47 at Level 8; **0.6 67 / 69 / 53 and 57 / 64 / 55**;
0.7 56 / 61 / 46 at Level 8. **0.6 kept at both costs** (the user's): all inside the goal, the
cost-3 variant the stronger again, which 0.7 had turned round; Level 5 near the upper edge, 0.7 the
fallback. Lightning 2 hardly moves with the miss chance; Lightning 3, with a jump more, does.

After a first look (the user's): each strike's flash short and its own, where held to the bolt's
fade every flash burned at once at the end; and the cursor's crackle running along the ring
rather than leaping out from it. Soaks in `soaks/towers-2026-10-17-lightning/`.

## 13zt. A tower that does nothing: the trade itself measured (2026-10-17)

**Why** (the user's): to make sure the special towers are a real advantage for the bots, and not
only the trade — fewer guns, so less room to find and an easier wall to repair.

**How**: a control tower with no ability, made by the soak tool's `--set` alone — Big Bertha with
an ordinary single-tile crater and an ordinary cannon's flight: a 2×2 gun costing 2 or 3 cannons,
scored as the cannons it cost, bought and sited as a tower, firing one ordinary shot a reload (it
still fires first when ready, which changes nothing a shot does). Against an equal bot with no
tower, 96 matches a pairing, ±5:

| control | Level 3 | Level 5 | Level 8 |
| ------- | ------- | ------- | ------- |
| cost 2  | 56%     | 50%     | 58%     |
| cost 3  | 61%     | 47%     | 50%     |

**Read**: at Levels 5 and 8 the trade alone is even; the towers' 57–79% there is their abilities.
At Level 3 the trade itself is worth some 6–11 points, which is part of why every tower reads a
little strong there (68–76%, 13zk). **Accepted** (the user's): no lever is turned for Level 3.
Soaks in `soaks/towers-2026-10-17-dummy/`.

## 13zu. v0.9.8 (2026-10-17)

The Lightning Tower (13zs) — a strike on the instant that jumps from wall to wall, at a cost of 2
and 3, balanced at Levels 5 and 8 with a miss chance of 0.6 — with the tower menu's cards
without their subtitles, and the control soak that showed the towers' advantage to be their
abilities (13zt). Protocol 27: a test session needs the server rebuilt and every page reloaded,
and a v0.9.7 page cannot join a v0.9.8 room; the state hash and recording format are unchanged,
so v0.9.7's recordings replay.

## 13zv. Each style's own cannon as the placement icon (2026-10-17)

The user's wish (2026-10-16, PLAN §11 item 3): the row of icons beside the cursor in the cannon
phase (13zm), a cannon each still to place, showed one generic SVG cannon for every style; it now
shows the gun of the style on screen. Its plan, `docs/CANNON_ICONS.md`, is retired into this entry.

- **Decided before building** (the user's): the gun alone, without its base — not the square it
  stands on (`cannonBase`), nor the style's plate, sandbags or stand; drawn, never copied from the
  board, since there is no gun to copy before the first is placed and one changes with its state;
  a fixed pose, active, never fired, the barrel to the upper right, a figure in its ready mood, no
  animation. The tower keeps its emblem; the right button's hint switches back to the same cannon
  as the row.
- **A switch in config**, the user's: `art.cannonIcons`, `"style"` (the default) or `"generic"`,
  the old SVG for every style, kept until the testers' readings decide between them. Config only,
  no setting in the menus.
- **How**: every style implements `Theme.drawCannonIcon(root, size, player)` by calling the code
  its board draws with, refactored out where it was inline or a memo's closure (`iconFrame` gives
  the made-up view, cannon and aim). Into a `Container`, so Pixel's sprites and Cyberpunk's
  blurred glow fit. `Scene.cannonIcon` renders it once to a PNG at the screen's density, cached by
  look, player and size, and the row's `<img>` takes the generic icon's place and size (1.3rem),
  so the box, the "+N", the struck-through grey and the hint stay in the page as they were; Pixi
  icons laid over the page would have sat under its box. The read-back costs 5–65 ms the first
  time (headless Chrome on this machine's GPU), so the person's icon is made in the still pause
  before the cannon phase, not as the cursor arrives.
- **What "the gun alone" took**: Minimal its square and bore (it has no base, so the square is the
  gun); Blueprint its octagon, Glass its lancet, Halloween its pot, Sakura its carriage — each the
  gun's body, the barrel alone a bare stick; Chocolate the cane, its cupcake the base; Pixel and
  Night the carriage and barrel sprites at 16 CSS pixels a tile, so their pixels stay whole;
  Cyberpunk the hex mount, rails and lit coil, its glow blurred into the image; Cartoon, Christmas
  and Noir their figures facing right without their shadows, Noir without its sandbags.
- **The boards unchanged**: each style's preview board in a build and a combat phase at two sizes
  (`?icons=boards`), against six runs of the old code, a pixel counted only if it changed in each
  of three runs of the new and lay outside the animation's noise — all nineteen identical.
- **The review** (CI4): `?icons=sheet` shows every style's icon for every player at 21, 28 and
  42 px, over its own board and over dark, beside the generic one. Seen at 21 px, Opera's horn has
  no player colour (it was the stand's disc), Noir's near-black barrel fades over dark, Christmas's
  players differ only by scarf and hat band. The user checked the sheet and kept every icon as it
  is (2026-10-17): no simpler drawings. Left open: the testers' choice between the styles' guns and
  the generic cannon.

## 13zw. Special towers: the balance closed, off by default for good (2026-10-17)

The user's decisions, closing ST4 without its remaining soaks (Bertha 3 at Level 8 again, the
level ladder with towers on and off, four-player tables with one tower against three without):

- **Towers stay off by default.** They are a wacky addition, not the base game; the plan had been
  to switch them on once balanced. The switch among the match settings stays as it is.
- **The rest of the soaks dropped for now.** The first rounds (13zk, 13zl, 13zs) put every variant
  at or near 50–70% against no tower, and the control tower (13zt) showed the advantage to be the
  abilities.
- **The bots' buying rule kept as it is** (`Siting.buysTower`, SPECIAL_TOWERS.md §3.5): buy the
  tower as the first placement whenever the rules sell it and at least `minGuns` guns remain; a
  tower drawn at random per seat, by neither level nor personality. It never asks whether the
  tower is worth it that round and every level plays it alike, but with it every tower won 57–79%
  at Levels 5 and 8 against the same bot without, and a tower with no ability about even — so the
  bots draw real value from the abilities, and a better rule would mostly make the towers stronger.
  Considered and not taken: towers by personality (offensive Bertha or Rapid, defensive Architect),
  buying by the situation (an Architect after walls were lost), and mistakes in buying by level.

## 13zx. Special towers TS: the towers' own sounds (2026-10-17)

The user brought three files, CC0 from OpenGameArt and so under the `sfx/` folder's credit, and
said how each tower is heard; until then every tower borrowed a cannon's or an impact's file,
played higher or lower (`rate`).

- **Firing**: every gun with a cannon's sound (`cannon_fire`), Big Bertha and the Rapid Cannon
  too; the cue `tower_fire`, Bertha's lowered cannon, is gone.
- **Big Bertha's shell** lands with `tower_bertha.mp3` (`tower_impact`).
- **The Lightning Tower**, `tower_lightning.mp3` once a strike (`lightning_strike`), nothing for
  the jumps.
- **The Architect**, `tower_architect.mp3` twice for each of the player's own Architects that
  rebuilt a wall, every knock 0.3 s after the last — two such towers four knocks over 0.9 s (the
  user's choice over a pair for every Architect, or one pair however many); a rival's unheard, as
  before. The sim's `walls_repaired` event counts them (`towers`), events not being hashed; the
  page's audio may start a cue later (`play`'s `delayMs`), its repeats kept apart by when they
  sound.
- **Volumes** set by the files' loudness against the cues beside them (`volumedetect`): Bertha's
  explosion 0.8, a little above a cannon's impact; the strike 0.6; the knock 0.6.

## 13zy. v0.9.9 (2026-10-17)

Each style's own cannon as the placement icon beside the cursor (13zv), behind `art.cannonIcons`
until the testers choose; the towers' own sounds (13zx); the tower menu keeping the cost chosen
when the tower changes; and the towers' balance closed, off by default for good (13zw). Protocol
27 still, the state hash and recording format unchanged: a v0.9.8 page can still join, and
v0.9.8's recordings replay.

## 13zz. The Allerdickste Bertha (2026-10-17)

The user's design, settled with them before building (SPECIAL_TOWERS.md §2.5): an absolutely
massive cannon whose one shell a combat phase has to count. A fifth tower, `biggest`, at costs 2
and 3, 2×2 and under the cap of three like the rest: an impact tower that fires first whenever it
is ready (Bertha's rule kept, the user's, over a button of its own); its flight fixed at 10
seconds near or far (`flightMs`), the flight its reload, so once a combat phase — fired late it
lands in the intermission, which waits for it (accepted: nobody holds their first shot); its
crater a circle (`craterRadius`, `circleOffsets`), only opponents' walls. The kind and variants are
appended to the hash's codes and `specials.biggest` is optional, so hash version 4 and recording
format 4 stand and v0.9.9's recordings replay; protocol 28.

**Balanced at Level 5**, 96 matches a pairing, the radius the lever, cost 2 / cost 3 against no
tower and 3 against 2: radius 3 / 4 gave 45 / 42 and 50 — one shell a phase is worth less than
two or three cannons when a wall is a thin line a wider circle takes only a few more blocks of;
5 / 6 gave 69 / 71 and 65, cost 3 too far ahead; 4.5 / 5 gave 63 / 49 and 40, the third cannon
costing cost 3 some 20 points at the same radius; **4.5 / 5.5 gave 63 / 63 and 52**, kept — 69
and 97 tiles, 9 and 11 across.

In the client: a lit bomb for its emblem; while it is ready, its circle outlined under the cursor
and a ring of flames as wide; a blast over every tile it clears, longer for a wider crater; the
menu's sixth card (the panel widened to keep one row) and its preview, the real 10 seconds in the
air; How to play. Fired with a cannon's sound, landing with `tower_biggestbertha.mp3`, the user's,
CC0 from OpenGameArt (`tower_biggest_impact`). Bots aim it as Bertha, where its crater takes the
most of an opponent's weakest wall, and buy it by the rule every tower has.

## 14a. v0.9.10 (2026-10-18)

The Allerdickste Bertha (13zz), a fifth special tower: one enormous shell a combat phase, 10
seconds in the air, its crater a circle 9 or 11 blocks across. Protocol 28, a variant and a ruleset
key a v0.9.9 page does not know: a test session needs the server rebuilt and every page reloaded,
and a v0.9.9 page cannot join a v0.9.10 room. The state hash and recording format are unchanged,
so v0.9.9's recordings replay.

## 14b. Audio loaded once: Package A (2026-10-18)

The plan was §2 of `docs/STYLE_MUSIC.md`, retired with Package B into 14za (the users' choice: every file once, behind a loading
screen, over fetching tracks as looks need them). Built for today's files, the game sounding as
before, as the framework the styles' own music (Package B) will extend.

- **The music re-encoded** (A1) from the user's originals' copies: every track MP3, 96 kbps
  stereo, 44.1 kHz, loudness normalised to −14 LUFS with peaks under −1.5 dBTP (two-pass
  `loudnorm`); they had ranged from −11.3 to −19.6 LUFS, so the defeat track and the menu's are
  some 5.6 and 3.4 dB louder than before and the rest within 2 dB. The three Ogg tracks became MP3,
  which every browser plays. 25 MB → 9.2 MB. Credits note the change.
- **Cached** (A2): the static handler sends an `ETag` (size and modification time),
  `Cache-Control: no-cache` and the length, and answers a matching `If-None-Match` with 304 and no
  body (`staticAnswer`). Against the built server at 10 Mbit/s: the first load 11.5 MB of audio,
  the menu after 11.6 s; a reload 12 KB, the menu after 1.1 s.
- **Played compressed** (A3): sound effects decoded as before; every track kept as its bytes (an
  object URL) and played by an `<audio>` element through a `MediaElementAudioSourceNode` into the
  music bus, crossfaded by its gain as before. A track is known present by its first bytes
  (`isAudioData`), never by decoding. A track the browser refuses before the first gesture is
  started at it (`unlock`), as the context is resumed. Memory of the page in an eight-player
  match: 633 MB with every track decoded, **356 MB** so — the 277 MB the decoded music took.
- **The loading screen** (A4, `loading.ts`): before the first menu, a bar over every sound and
  music file, counted in bytes. Weighed by file it leapt to two thirds as fifty small sounds
  finished and crawled through the music; by bytes, the music asked for first and an unknown
  file's length guessed by its kind (`loadProgress`), it climbed evenly, 2% to 96% over 11 s.

## 14c. v0.9.11 (2026-10-18)

Audio loaded once (14b): every sound and music file fetched once behind a loading screen before
the first menu, kept by the browser between visits by the server's `ETag` and 304s, the music
re-encoded at 96 kbps and loudness normalised, played compressed rather than decoded whole.
Protocol 28 still, the state hash and recording format unchanged: a v0.9.10 page can still join,
and v0.9.10's recordings replay.

## 14d. Stadium, the Sports style (2026-10-19)

The users' choice (2026-10-18) of the themes brainstormed — Sports, Superheroes, Comic books,
Anime / Kawaii, Mythology. Mythology as Greek vase painting (black figures on terracotta, the
meander as the wall) was the runner-up; Superheroes and Comic books would make one pop-art comic
style between them; Anime / Kawaii overlaps Sakura, Chocolate and Cartoon and fights the player
colours with its pastels. Sports because the game already speaks it — a score, overtime, the
final round, teams, a tournament with a league and a knockout — and the player colours are team
jerseys; generic sport only, no clubs, leagues, logos nor the Olympic pictograms. Designed with
the user in `docs/SPORTS_STYLE.md`, retired into this entry once built, before a line of the
style was written, through two rounds of sketches on a dev page since removed: the guns in every state at tiles of 12, 16, 24 and 32 pixels, and a patch
of the stands. The twentieth style, `sports`, named Stadium in the menu.

**The guns are sportsmen** (the user's idea): ten ball sports, a sport to a gun by
`hash(cannon id, seed)`, so every client sees the same mix. One skeleton for all, each sport a
table of joint angles for ready, release and follow-through, and one seated pose for the bench.
Pictograms in ink with the jersey white, stamped and tinted the owner's colour, so the shapes are
sports × poses whatever the number of players; the ball a stamp of its own in its own colours.
What the sketches decided:

- **The pool.** Curling's stone read worst of all at 12–16 pixels; Handball took its place. Water
  polo out: it needs water where the guns stand on land. Baseball is a batter, not a pitcher, who
  read as a handball thrower; golf a golfer at address, the backswing's club looking odd.
- **Ready is the moment before the strike, the ball apart from the figure** (the user's, from the
  first sketch): a ball in hand merged with its figure at a small tile. The tennis ball tossed high,
  the shuttlecock falling cork first towards the player, the volleyball above a spiker in the air,
  the ball on the ground before the kicker, the golfer and the slapshot, the baseball incoming. The
  release meets it there, so the shot leaves from that very spot.
- **Reloading is the ready pose without its ball**, tried first and kept: flight time is the reload,
  so the ball in the air is the missing one. It grows back into the figure as the shot lands.
- **The ball flies from the ball**: drawn at the sim's path plus the offset from the shot's start
  to the ball in the figure, mirrored with it, shrinking to nothing by the landing; the shadow from
  the feet. The sim is untouched. The shuttlecock and the football turn along their velocity on
  screen (the first had it backwards); the puck spins, which the user liked better than flat.
- **Mirrored only**, to face the target, never turned: a figure upside down or facing down reads
  wrong. The gun's box is its chalk outline alone: a wash of the owner's colour over the turf
  turned red olive.
- The Rapid Cannon simply has its ball back while a barrel is loaded; no tower animation of its
  own. The Berthas' bigger shots were judged a thing for every style (ARCHIVE 14e).

**The stadium**: pitches ringed by a running track, the sea the stands — a crowd seen from above in
rows of seats, drawn once on a canvas for the tile and laid in as a fill, toned into navy so it is
a ground for the pitches and not their rival (its first draft, at full colour, was noise). A wave
is the same crowd drawn on its feet, laid over the seated one in a band rows long, running both
ways from a castle as it is sealed: a few rectangles a row, nothing while none runs. Padded
barriers for walls, trophies for castles (goals would have picked a sport), a scoreboard in the
corner, a blimp, floodlights and flashes at the climax; the banner and HUD an LED scoreboard with
the stadium's words under the call (`BANNER_FLAVOUR` in `hud.ts`); confetti and a supporters'
scarf to finish (`FinishLook` gained `confetti` and `scarf`). Sealed ground's wash went over turf
lifted towards white, since red over green was khaki.

**Cost**, `&perf=1` in a watched eight-player combat (round 3, 1600×1000, GPU on), means of a
2-second window: Stadium effects 0.71–0.82 ms and render 1.54–1.66 ms, 1,600–2,400 vertices
rebuilt a frame in one `Graphics`; Noir 0.87 and 2.18 ms, 3,900 in three; Cartoon 1.11 and
4.49 ms, 5,500 in three. All at 60 fps.

## 14e. The Berthas' shots drawn bigger, in every style (2026-10-19)

The user's, out of the Sports design: a Big Bertha's shell and the Allerdickste Bertha's are
drawn bigger than a cannon's in every look, since their craters are wide and their shots should
read as heavy. One factor a kind, `effects.towerShotScale` (Bertha 1.5, the Allerdickste 2.2, at
either cost), read by `shotScale` in `theme.ts`; each of the nineteen styles' shot drawings (Night
shares Medieval's) multiplies its shot's size by it at the one place it sets it — a radius, a
sprite's size or a stamp's scale — so its glow and highlights grow with it. Trails, shadows and
the target marker stay as they are. Every other gun, the Rapid Cannon's barrels too, flies as a
cannon's.

## 14f. The fanfare for the overtime's last piece, again (2026-10-19)

A tester's seal with the overtime's last piece made no sound, though it had been fixed once
(2026-10-16): the check asked the phase the frame began in as well as the one it ended in. That
held only where the steps are taken in the frame. A local match's bots plan in their worker, and
the page steps the match as the worker answers, between frames: the frame began in the
intermission already, and the step's events, the sealing piece among them, were handed over in
it. Found by replaying the tester's recording (`20261019-112754-local-10j5zwj`, round 5: no castle
sealed before the last piece, four after, the round ending in the same step). Now `MatchAudio`
asks the phase as of the events it has handled: the seal is checked before the batch is handled,
so that is the phase the batch began in, wherever its steps were taken — in the frame, on a
worker's answer, or from a room's messages.

## 14g. The climax in every build phase's last seconds (2026-10-19)

The user's: each style's climax — Chocolate's drips, Halloween's eyes, Sakura's maple leaves,
Oktoberfest's band, Opera's finale, Office's deadline, the deep coming up under the sea,
Electric's storm, Cartoon's alarm clock ringing, Christmas's blizzard and shaken globe, Noir's
storm and its detective looking round faster, the Stadium's floodlights — played only in overtime
and the final round. Now also over the last `effects.climaxBuildSeconds` (5) of every build
phase, the moment the corner pieces hurry (`pressing`); not the cannon phase nor combat; overtime
and the final round as before. 0 restores the old rule.

`climaxLevel` in `corner.ts` says how far in, 0 to 1: 1 in overtime and the final round; in the
build phase's last seconds coming in over the first of them; `climax` is whether it is above 0.
Every caller used it for its own effect alone — none for anything else, so none stayed on the old
rule. The overtime border and the final round's dusk and embers never asked it and keep their
meaning. Eased in, at no cost outside the climax: Chocolate's melt creeps down from the top,
Halloween's eyes open slowly, Opera's calm staves crossfade into the swell (they swapped at once
and the waves jumped on, their phase now run on frame by frame) and its spotlights brighten,
Office's tubes and the deep's dark and lures fade in, the undersea light dims gradually, the rain
of Electric and Noir and Christmas's snow thicken over the second, the globe's shaking grows, the
floodlights warm up and their flashes start one by one, and Sakura's petals turn to leaves a few
at a time. **They still pop**: Cartoon's clock starts ringing, Office's phones, and Noir's detective
looking round quicker — a pose switched, a ring being sudden. Oktoberfest's notes rise one by
one from the tents, which comes in by itself.

## 14h. The Allerdickste Bertha re-balanced, with bots that aim it as people do (2026-10-19)

The play-testers found the Allerdickste Bertha very strong, at least at cost 2. Its balance
(13zz) had been measured bot against bot, and the bots used it badly. In the testers' recordings
(one match, one tester, 12 shells, all cost 2) a shell took **14.8 wall blocks**, up to 29,
opening two or three castles nearly every time, and with three of them, the cap, about 60 blocks
a combat phase; in bot matches a shell took 9.0. Two causes, both in `combat.ts`:

- **The aim.** Like Big Bertha it was centred on the weakest wall, its blocks counting three, but
  its crater is wider than a castle's ring, so half of it fell on open ground. Now it scores every
  rival block it clears, the weakest wall's double, from any centre in reach of the rival's wall.
  As fired, its crater covered 87% of the most any centre could take, the tester's 64%.
- **Its own guns.** Over the shell's ten seconds the bot's cannons kept shooting the wall under the
  crater, so it landed on 42% of what it was aimed at, the tester's 73%. A bot now counts every
  tile under its shells' craters as taken, as it does a shot's target, and a second or third
  Allerdickste aims away from them: **16.4 blocks a shell**, a little above the tester's.

Big Bertha and the Lightning Tower aim as before, so their balance stands. Against these bots
the old radii won almost everything, so the soak was run again at Level 5, 96 matches a pairing,
cost 2 / cost 3 against no tower and 3 against 2: 4.5 / 5.5 gave **94 / 97** and 55; 3.5 / 4 gave
78 / 88 and 50; 3 / 3.5 gave 76 / 80 and 52; 2.5 / 3 gave 70 / 77 and 51; **2 / 2.5 gave 63 / 64
and 48**, kept — 13 and 21 tiles, both 5 across, the old balance's shares again. The cap of three
towers of any kind and both costs stay (the user's). The tower menu tells its crater by its tiles
(13 and 21), not blocks across, which is 5 for both costs (the user's).

## 14i. A climax for every style but Minimal (2026-10-19)

PLAN 11 item 5, the user's: the seven looks with no climax of their own each got one, designed
with the user first and approved together. Each follows the twelve before it (14g): it returns at
once at `climaxLevel` 0, so it costs nothing outside the climax; it is scaled by the level, so it
eases in; anything that speeds up carries its phase from frame to frame rather than reading the
clock over a shrinking period, which jumps; its tunables are keys in the style's art config.
No new filter or bloomed layer anywhere — Cyberpunk's four blurs already cost 1.8 ms (12r).

- **Medieval, the beacons are lit**: fires catch one after another, going round, on rock stacks
  in the outer ocean round the board (laid out with the terrain), in the pixel style's own flame,
  ember and smoke sprites — more smoke in rain, the glow wider through fog; the windmill races and
  the clouds hurry.
- **Night, the blood moon**: the moon's path turns amber-red, the beams turn twice as fast and
  brighter (the wedge laid again, fainter, since a stamp's alpha stops at 1), the torches flare
  taller, the fireflies thicken; the boat's lantern flare, the final round's alone before, comes
  with the climax.
- **Cyberpunk, system overload**: the sea's circuit pulses race and turn magenta, the adverts
  stutter, the rain thickens, the phase glitch's slices tear at the screen's edges (in
  `effectCore`, never bloomed), and the billboard's warning comes with the climax.
- **Blueprint, rush job**: red dimension lines run out round the board's sides (kept, so drawn
  again only while the level changes), a T-square slides along the margin, and the title block is
  stamped RUSH (`plan.rush`, EILT in German) — FINAL still in the final round.
- **Parchment, fair winds turn foul**: three wind heads in their clouds — the fourth corner is the
  rose's — blow curling gale strokes over the sea, never over land, where one could pass for a
  shot's course; a needle swings over the rose; the sea serpent surfaces more often.
- **Toy bricks, light-up bricks**: the sea plate's studs in a ring round the islands light up as
  a marquee's chase, yellow-white, one stamp; the crane hurries and its hazard light strobes.
- **Stained glass, the sun breaks through**: two more shafts of the same texture, hidden outside
  the climax — three at most, each a screen of fill rate — warmer and sweeping quicker; many more
  panes shimmer, laid once into groups of their own; the roses glow brighter; the hourglass's
  sand runs thicker, sparks falling down it.

**And their corner pieces hurry as the others' do** (the user's): `hurry` in `corner.ts` is the
climax's level, or 1 eased in whenever the clock presses (`pressing`) — the cannon phase's and
combat's last seconds too. The windmill, the boat's lantern, the billboard's cube, the crane, the
hourglass's thread and the rose's needle follow it; the rest keeps to the climax. Blueprint's
title block has nothing to hurry. Checked in final-round screenshots (`final-pixel` …
`final-glass` in `tools/screenshots.sh`, 8 s each, the jump to round 10 being slow); not yet
watched in play nor measured with `&perf=1`.

## 14j. The climaxes play-tested, and the cannon icon chosen (2026-10-19)

The users checked the seven new climaxes (14i) in the game, with their corner pieces hurrying,
and found nothing to change. And the testers decided PLAN 11 item 3: **each style's own gun** is
the icon beside the cursor in the cannon phase (13zv), as it already was by default. Against the
plan, the generic cannon is not removed (the users'): `art.cannonIcons: "generic"` stays, to
switch back to; config only, as before.

## 14k. The Laser Tower (2026-10-21)

The user's design, settled with them before building (SPECIAL_TOWERS.md §2.6): a sixth tower,
`laser`, at costs 2 and 3, 2×2 and under the cap of three, the next tower the user chose over the
Bastion of §4. An impact tower that fires first whenever it is ready. Its beam runs on the instant
from the tower's centre through the centre of the tile clicked to the map's edge and clears the
first `pierce` walls on its line, any live opponent's, across a channel too; its owner's own, a
teammate's and the rubble of the eliminated it passes over. The click sets only the direction, and
a click on one's own island is still refused, as for every shot (the user's). Its reload is an
ordinary shot's flight **to the first wall it clears** (the user's: to the tile clicked, a click by
the tower's own shore would reload in no time), to the tile clicked if it clears none; the shot
stays in the air that long and lands nothing (`strikesOnFiring`, shared with the Lightning Tower).
A fraction of `pierce` is the chance of one wall more (the user's), drawn per shot from
`streamFor(seed, 'laser:' + id)`, whole lever or not.

The line is walked exactly in doubled coordinates (`traceLaser`, pure, so the bots try aims with
it). Through a tile's corner the ray steps diagonally, touching neither side tile: a sealing wall
is 4-connected, so it always holds one of the two tiles the ray enters, and no beam slips through.
A 2×2 tower's centre is itself a corner, so a beam from it meets such corners often — the first
test board had the walls on the wrong side of one. The kind and its variants are appended to the
hash's codes and `specials.laser` is optional, so hash version 4 and recording format 4 stand and
v0.9.11's recordings replay; protocol 29.

**Balanced at Level 5**, 96 matches a pairing (±5), `pierce` the lever, cost 2 / cost 3 against no
tower and 3 against 2: 3 / 4 gave 77 / 84 and 52 — the bots' beams cleared 2.67 and 3.33 walls of
the 3 and 4 they might, a cannon's shot 0.75, since a line through a wall finds nearly as many as
it may take; 2 / 3 gave 66 / 75 and 56; 1.5 / 2.5 gave 52 / 67 and 59; **2 / 2.5 gave 66 / 67 and
56**, kept — every figure inside the goal, the costs alike against no tower.

In the client: a lens and its beam for its emblem; while it is ready, a faint line from the tower
through the cursor to the board's edge, a red glow round a white core (the red alone vanished over
a red island), and not the walls it would clear; its beam drawn out from the tower in its owner's
colour round a white core, held and faded, each wall flashing as it burns (`noteLaser` in
`TowerMarks`); the menu's seventh card, the panel widened to 54rem to keep one row; its preview,
a beam along the rival's top wall; How to play. Heard once a beam (`laser_fire`), the user's
`tower_laser.mp3`. Bots aim it at the block of the chosen opponent's wall whose traced beam clears
most, the weakest wall's blocks counting three, and buy and site it as any tower. `shotStats.ts`
now counts the Lightning and Laser Towers' walls by kind, which it had missed, as their shots land
nothing. Checked by eye in Minimal and Cyberpunk.

**The users' first test** (2026-10-21): it works. Two changes. The aiming line is in the player's
colour round its white core, as their beam is, no longer red. And the beam flashed back up for a
moment at the very end of its fade, in play and in the menu's preview: on the frame that passed its
end, before it was dropped, its fade fell a little below 0, and Pixi packs a colour's alpha as
`alpha * 255 << 24`, so −0.04 came out as 246 of 255, nearly opaque, on a narrow line. The fade is
now held at 0 and a faded effect not drawn; the Lightning Tower's bolt had the same flaw, fixed
alike. The sound is CC0 from OpenGameArt, under `sfx/`'s credit (the user's).

**The tower menu alphabetical, and no "No tower"** (2026-10-21, the user's): the cards by their
names in the language shown (`menuTowers`), English and German each in their own order;
`SPECIAL_KINDS` keeps the order the towers were added, which the bots' draws depend on. The card
for none went, since buying a tower is always optional; a person who never chose one, or had
none saved, brings a variant drawn at random once a visit, among every one offered as a bot's is,
not saved (the user's choice over a fixed default). With six cards the panel is 52rem, wide
enough for "Schnellfeuer-" at a soft hyphen in the German name: the browser's own hyphenation
had broken it as "Schnellfeu-erkanone", and at 46rem it ran past its card. The rules still take a
seat with none, which an old page or recording may send.

## 14l. The Frost Cannon (2026-10-21)

The user's design, discussed with them before building (SPECIAL_TOWERS.md §2.7): a seventh tower,
`frost`, at costs 2 and 3, a risky one on purpose — a shot like a cannon's whose tile, wall or bare
ground, can take no piece in the next build phase, so a precise hit can leave a ring unsealable,
the risk the Magma Thrower was dropped for. Settled with the user: frozen for a share of the build
phase from its start, never into the cannon phase; every tile hit, ground too (the simplest
rule); impact tower rules; an Architect thaws what it reaches; a continue wipes the island's
freezes; no cap. A one-tile area always, and neither some shots a phase nor a cap a victim as
levers — too hard to explain. Themes weighed: frost, bubblegum, a sheep, a stink bomb, napalm,
scrap, a clock; frost kept, its thaw the rule.

In the sim (`frost.ts`): the freezes a list in the match, each a tile, its share, whether it lasts
the overtime and its thaw tick, given as the build phase opens (`startFreezes`), dropped as they
thaw (`thawExpired`) and all of them as the phase ends; placement refused on a frozen tile
(`frozen`); hashed only while there are any, so a classic match and every older recording hash as
before; the snapshot carries them. A rollout's copy copies them too: it opens the build phase
itself, and sharing the list would have written the real match's thaw ticks from a bot's look
ahead. `throughOvertime` came after the first soak, the user asking whether the overtime mattered.
Hash version 4 and recording format 4 stand; protocol 30.

Bots aim it as Bertha, at the weakest wall; in building, a frozen tile of their own island is one
no piece covers (`coverable`), ruled out of their seal while it is frozen and given back as it
thaws (`markUncoverable`). Every build phase went as the bots' rollouts had planned it. The
statistics gained `frozenAtBuild` and `repairFrozen`, to measure the risk.

**Balanced at Level 5**, 96 matches a pairing (±5), cost 2 / cost 3 against no tower and 3 against
2: the user's start, 50% / 100% through the overtime, gave 58 / 74 and 64; 50% / 75% gave 58 / 57
and 46, the dearer no longer the stronger; **60% / 100% until the clock runs out gave 59 / 70 and
56**, kept (the user's). Losing the overtime took Frost 3 from 74 to 70 on the same seeds, a hint
within the noise. The risk, 24 matches a setting at the start: the rival failed 12.3% of rounds
against no tower, 12.5% against Frost 2 and 13.3% against Frost 3, in 12 of the 32 with a frozen
tile in the seal still missing — some 5% of rounds; about 5.5 tiles of an island frozen a build
phase, the bots building round them. A freeze seldom forces a lost life; the whole phase won by
leaving its victims less ground.

In the client: a snowflake emblem; each frozen tile a block of ice in every style, whole until its
build phase opens, then shrinking and puddling towards its thaw, so the time left shows; a burst
of frost where the shot lands, and the user's `tower_frost.mp3` over the cannon's impact
(`frost_impact`, CC0 from OpenGameArt under `sfx/`); the menu's card, its preview, How to play,
and its texts. Checked by eye in Minimal: the ice in the gaps the frost made, the bots' walls
round it. Its play-test by the user is open.

**The ice made plainer** (2026-10-21, the user's first look in play): the blocks blended into some
styles and player colours, and a block shrinking as it thawed looked passable while it was not.
Now each is the whole tile, a dark rim outside a white one and a shadow, a glint running across it
every few seconds (still under reduced motion); solid until it thaws, its time left shown by cracks
spreading across it, its going by a shatter of shards — as it thaws, as an Architect thaws it, or
as the phase ends; and a red cross on every frozen cell under the piece in hand, which had only
turned invalid without saying why. The user's choice of seven ideas: contrast, full size, the
glint, cracks and shatter, the cross; a surface pattern, a pie timer and a pulse as the phase
opens left out.

## 14m. The Lullaby Tower (2026-10-21 to 2026-10-23)

The user's design, discussed before building (SPECIAL_TOWERS.md §2.8): an eighth tower, `lullaby`,
an impact tower whose shot hits as a cannon's and sings enemy guns to sleep — a gun asleep fires
nothing, its reload paused, so a sleep costs it exactly that long whenever it falls (the user asked
whether the reload could pause; it can: the sleep runs from when the gun could next have fired).
Every gun wakes as combat ends; nothing carries over. Themes weighed: a net, a cork, a lullaby, an
EMP; the lullaby kept, its Zs counting the seconds down.

**The first design**, the user's: one gun a shot, the enemy's nearest within 1.5 tiles of the tile
hit, for 2 or 3 seconds. Balanced at Level 5 it was weak — 52 / 43 against no tower — and 4 / 6
seconds barely moved it (42 / 52; 26–35 against the cost-3 impact towers), with the bots aiming
for towers in reach. Counted by kind, its sleep fell on a Bertha in 7% of its shots: bots stand
their towers off the walls, and the nearest gun to a wall is a cannon. A cannon in reach worth 2
to the bots' aim had them breach less and win less; set back to 1.

**Reworked by the user** as an area of effect: the `targets` nearest viable guns within
`sleepRadius` — 2 at cost 2, 3 at cost 3 — each lulled once, a cannon asleep at once, a special
tower once lulled as often as its threshold; the Allerdickste Bertha and the Architect immune
(`immune`), a gun asleep not viable. At any range it worked: 72 / 80 against none, 55 / 44 against
the Rapid Cannon. Then a matrix of the user's, overnight: range 5 and 8, each with towers asleep
after 2 lullabies, towers lulled first, lullabies kept between combats, and the last two together
(table in SPECIAL_TOWERS.md §5 LB). No change touches a match without towers; range 5 lost to the
Rapid Cannon whatever was changed (30–41 at cost 3). Kept, the user's: **range 8, towers asleep
after 2 lullabies** — 57 / 71 against none, 51 head to head, 53 / 49 against the Rapid Cannon;
towers first (mixed) and lullabies kept (no gain anywhere) dropped with their levers. Against the
impact towers: Lullaby 2 48 / 52 / 52 against Bertha, Laser and Lightning at cost 2, on par as
meant; Lullaby 3 43 / 51 / 43 against them at cost 3, 48 against the immune Allerdickste.

In the sim (`lullaby.ts`): `lullTargets`, pure, nearest first, ties by id; a gun's `asleepUntil`
and `lulled`, hashed only while any gun has one; the snapshot carries both; `findReadyCannon`
passes a sleeping gun over. Bots aim at the weakest wall, two more for a block whose lullaby
reaches as many viable guns as it may, and treat their own sleeping guns as not ready. Protocol 31. In the client: a crescent moon; a sleeping gun dimmed under Zs counting its seconds; a tower
lulled short of sleep a row of pips; the reload rings ignoring a sleeping gun; the user's
`tower_lullaby.mp3` over the cannon's impact once a shot that puts a gun to sleep; the menu's card,
preview, How to play and texts. `shotStats.ts` counts guns slept by kind; the statistics' new
`sleepDealt`. An overnight runner left in the background was stopped, its loop carried on, and two
ran the matrix at once: the chunks are deterministic, so only the time was doubled; a runner now
starts as a process of its own.

**The Architect lulled as a cannon** (2026-10-23, the user's): it fires as a cannon in combat, so it
is no longer immune but sleeps after one lullaby as a cannon does (`asCannons`); its repair, after
combat, is untouched, every sleep over by then. Not soaked again: the user's judgement, the
balance otherwise unchanged. The Allerdickste Bertha alone stays immune.

## 14n. The Frost Cannon and the Lullaby Tower played (2026-10-23)

The user played both and found them working. One change from it: the Lullaby Tower's cursor had
only the ready glow every impact tower shares. Now, while it is ready, its reach is a soft
lavender circle round the tile aimed at — where a gun's nearest tile is still within
`sleepRadius`, half a tile out past the tile centres it measures to — and four Zs circle the
cursor, drawn as the sleeping guns' are, still under reduced motion; the shared glow gives way to
it, as to the Berthas' flames and the Lightning Tower's crackle. The cursor's tower now carries
its cost (`NextTower.cost`), for its variant's reach.

## 14o. Eight towers at one table (2026-10-23)

A check of the user's, for trends only: eight-player tables at Level 5, one special tower of each
kind a seat — every cost-2 variant, every cost-3 one, and each kind at a cost drawn per chunk —
192 matches each, the towers rotated across seats chunk by chunk, the same seeds throughout
(`soaks/eight/run.py`, not in the repository). Mean placing, 1 to 8 (±0.2):

| tower        | all cost 2 | all cost 3 | cost drawn |
| ------------ | ---------- | ---------- | ---------- |
| Architect    | 3.76       | 4.18       | 3.65       |
| Laser        | 4.03       | 4.01       | 4.07       |
| Lightning    | 4.12       | 3.89       | 3.91       |
| Big Bertha   | 4.10       | 4.45       | 4.47       |
| Allerdickste | 4.79       | 4.12       | 4.37       |
| Rapid Cannon | 4.78       | 4.90       | 5.06       |
| Lullaby      | 5.22       | 5.08       | 4.96       |
| Frost        | 5.20       | 5.36       | 5.51       |

The same order in all three: the Architect, Laser and Lightning ahead, the Frost Cannon, Lullaby
Tower and Rapid Cannon behind. Read as the setup's: among eight, a tower that hinders one rival —
the frost, the lullaby — helps the six others as much as its owner, where in the two-player soaks
that rival was the only one; a tower that guards its owner gains from being shot at from every
side; and walls cleared score, so the towers clearing many gain points by it. No change made (the
user's: the outliers explained by the setup); a four-player check offered and not wanted.

## 14p. Towers in the lobby alike, and the switch remembered (2026-10-23)

Two small additions of the user's. Every seat's tower in the lobby is now drawn as the person's
own button is — the tower's emblem, its name and a pip a cannon — after "Brings", a badge not to
be pressed, its border quieter; it had been a line of text ("Brings Big Bertha · 2 cannons"), unlike
the button. And the host's switch for special towers is remembered (`preferredSpecials`,
`bollwerk.specials`): a local table, a room created — the room opens on the rules' default, so the
page asks for towers on just after the welcome — and a new tournament's setup all start as it was
last set, in either place; never set, off. Checked in play by the user.

## 14q. Pirates, a twenty-first style (2026-10-23)

The user's idea. Discussed before building: **Caribbean daylight, not a treasure map** — Parchment
is already the old sea chart, with its rose, engraved ship, serpent and wind heads — and a
storybook tone, bold outlines and warm colour, skulls only where pirates use them (the flags, a
little scenery), as Halloween keeps them. Chosen by the user from two or three proposals each: **a
log stockade** for the walls, over stacked barrels and crates or coral stone (Under the sea's);
**the cannon alone with a parrot in a pirate hat on it when ready**, over a gunner figure (the
user's twist on the parrot proposed); **chain shot**, over round shot; **a galleon at anchor** for
the corner piece, over Skull Rock; and banner words under the call. The climax (the Kraken) and the
title (planks) were the recommendations, taken when the user left them open. Named Pirates /
Piraten; nothing from any film or game of pirates — the Jolly Roger and _Treasure Island_ are
everyone's.

What carries meaning: **sealed is the Jolly Roger in the owner's colour flying over the fort**
(`FlagHoist`), struck by a breach, the fort's windows lit while it flies; **a gun ready to fire has
its parrot on it** — a shot scares it up, it circles over the gun until the gun is loaded again
(`isLoaded`), then lands (`parrotFlight`, tested); **a silenced gun has a wooden plug in its
muzzle** (a tampion, which ships used) and no parrot. A silenced gun is not a sleeping one, since
the Lullaby Tower's sleep has its own Zs (the design's one conflict, noted before building). The
walls take the owner's colour as stained stakes and a rope lashed along their face. Sealed ground
is swept sand under the owner's wash, **raked in furrows** — the first screenshots showed an
azure player's sealed ground plain pale blue, the reef's own turquoise — with tiki torches at its
corners (`torchSpots`, tested: the corners, at most `torchesPerPlayer`, spread). A player who is
out has grey driftwood, a fort with its roof stove in and its pole snapped.

The rest: the deep ocean with a swell of short arcs, the slope lighter, turquoise shallows over the
reef, foam on the beach, white sand round jungle; ship's cannon on painted truck carriages, mirrored
to face their target and kicking back, a flash and smoke at the muzzle; a hit throws splinters in
the stockade's stain and, one time in three (`coinOdds`), a doubloon; a miss in the sea a column of
spray; ghost crabs that amble sideways over open sand and run from shots, never on sealed ground or
anything built; palms, huts, barrels, a half-buried chest, cannonballs, an X, a skull for scenery;
a sloop, a rowboat, a bottle with a message, dolphins and gulls on the outer sea. **The climax**:
the squall comes in, the board darkening and rain driving across, and **the Kraken rises** — slate
arms out of the outer ocean round the screen's sides, clear of the galleon, curling and swaying on
a phase carried frame to frame. The corner's galleon rolls quicker, its flag flies harder and its
lookout sweeps his spyglass faster when hurried (`hurry`). The banner a torn sail lettered in black
("Fire at will!" / „Feuer frei!" under the call), the HUD a deck of planks under a rope rule, the
timer carved driftwood, the island banners wooden signs, the title nailed-up planks; doubloons
and jewels and the Jolly Roger on a mast to finish (`FinishLook` gained `doubloons` and `jolly`,
the skull, coin and jewel in `jolly.ts`).

**Cost**, `&perf=1` in a watched eight-player combat (round 3, 1600×1000, headless Chrome with the
GPU on), two runs each alternating with Stadium: 60 fps, effects 0.67 ms and render 1.40–1.79 ms
a frame against Stadium's 0.71–0.74 and 1.43–1.90; 2 000–3 600 vertices rebuilt a frame in one
`Graphics` against Stadium's 770 (Noir's 3 900). The crabs, drawn afresh each frame at first,
were 7 800 of them; they are stamps now, a context a step of their legs.

Seen in screenshots building, in the cannon phase, in combat at two, three and eight players, in
the final round with the Kraken, its banner set on the page by hand, and the menu's title. What the
first look changed: the flying parrots circled too low over their guns, now higher; a highlight
along each stake top read as planks laid across them, and went; the jungle's clearings made a
chequer, now faint; the Kraken's arms lay over flat and were placed almost anywhere on the outer
sea, now upright, longer, curling only at the tip and kept to a band along the screen's sides; the
rain fell in one line after a snapshot's long first frame. Not yet watched in play nor checked by
the user.

## 14r. Corner gaps pinged (2026-10-24)

The user's idea: a ring that is missing only a corner block, or a thick wall holed in its two rows
one column apart, looks sealed and is not — the escape flood is 8-connected and the wall is not,
so the sea slips between two blocks that meet at a point. Discussed before building. **The rule**:
a castle has only corner gaps left when a 4-connected flood would leave it sealed and the real
one does not; every leak of its ground is then a diagonal step through a 2×2 window with wall on
one diagonal and open tiles on the other, one inside and one out — had either side tile been open,
it would join the two orthogonally — so the windows found are all of them, and filling one open
tile of each seals it (`cornerGaps.ts`, tested on both of the user's pictures, a straight gap, a
sealed castle, another player and a wall meeting the sea at a point). The user's choices: **your
own island only**; **the build phase only**; **only castles' ground**, no castleless pocket (a
pocket in a thick wall would be pinged for nothing); **marked at the pinch point**, the corner the
two walls share, never a tile — the leak marks of 10t were taken out for reading as the one right
repair, and either tile closes a corner; and a corner no piece can fill marked like any other,
since knowing is still worth something. Pinged whatever else is sealed: a second castle is where
they hide (`buildHints`, its `cornerGaps`, worked out at each change of the board).

**The mark** was chosen from four drawn through every style on one page (`?gaps=preview`): a
breathing ring, a four-pointed glint along the leak, chevrons running in along it, and a ping —
the ping taken by the user, at about 1.1–1.4 tiles across. The glint read as an ×, like a target
or a "not here"; the chevrons on a diagonal read as wall corners. The ping is two rings going out
from a dot and fading, in the UI's ink over a halo of its opposite, so it stands off Parchment's
dark ink and the red player's walls alike (`drawCornerGaps` in `theme.ts`, drawn by
`drawBuildHints`, which every style calls); still rings under reduced motion. Weakest on the light
floors of Office, Cartoon and Christmas, where the white ink leans on its dark halo. The page stays,
drawn through the match's own overlay, for checking the ping in every style. Not yet seen in play
by the users.

## 14s. Graphics and Motion in place of Effects and Sharpness (2026-10-24)

**The user's wish**: one setting with easy levels, High, Medium and Low, in place of Effects
(Glowing, Standard, Reduced) and Sharpness (Sharp, Fast). Discussed first: Reduced was not a
level of quality but of comfort — no shake, no flicker, no camera moves, for whoever gets queasy,
whatever their machine — so it became a switch of its own, **Motion**, Full or Reduced
(`motion.ts`, the user's choice). **Graphics** (`graphics.ts`) steps down by the dearest thing
left: High is the screen's density with the glow of Night, Cyberpunk and Electric bloomed; Medium,
the default, the same without the bloom; Low one pixel a pixel, the browser scaling it up. On a
screen of density 1 Low is Medium, which the user accepted. Both are dropdowns, as every other
setting is, in the menu and the pause menu; the Graphics label's title says what High and Low do.

**Saved choices carried over** while the new keys are absent: Fast becomes Low, winning over
Glowing, since it was chosen for a slow machine; Glowing alone High; anything else Medium; and the
old Reduced becomes Motion's Reduced (`carriedGraphics`, tested). The stylesheet's class is
`reduced-motion` now.

**The bloom taken at once**: it was a filter read as a look was made, so Glowing waited for the
next match, with a note in the pause menu to say so. Now every bloomed layer is registered
(`render/bloom.ts`), its blur made the first time High asks for it — below High none is made —
and put on or taken off as the level changes; a layer leaves the registry as it is destroyed, its
blur destroyed with it, which the old filters never were. The cannon icon's key names the bloom,
since Cyberpunk's glow is a blur in the icon itself. Checked in the page: Cyberpunk, Night and
Electric switched mid-match, the pause menu's choices saved, no errors. **Night's four blurs**
(ground and air light, each a pair) ran at full resolution, unlike Cyberpunk's and Electric's
since 12r; they run at half now. Not measured on the GPU, with or without the bloom, at any of the
three; nor yet seen in play by the users.

## 14t. The menu's Options (2026-10-24)

**The user's wish**: the settings that are not about a match took most of the menu. Language,
Graphics, Motion and the music and sounds volumes moved into **Options**, a panel over the menu
in the family of How to play and the Credits (`options.ts`), opened by a button beside How to
play and closed by its button or a click on the dimmed menu around it. The building and combat
looks stay on the menu, one of the game's highlights (the user's). A change of language writes
the panel and the menu behind it afresh, keeping a name typed but not saved, as the menu did
before. The pause menu is unchanged, its settings in one row as before. Checked in the page: the
menu, the panel in English and German, the choices saved, no errors.

**And the Public / Private switch beside Play** the other way round, the user's: Public, the
default, in the accent, and Private muted, where it had been the exception that was marked.

## 14u. v0.9.12 (2026-10-24)

Since v0.9.11: two styles, Stadium (14d) and Pirates (14q), making twenty-one; the Berthas' shots
drawn bigger (14e) and the overtime's fanfare again (14f); a climax in every build phase's last
seconds (14g) and one for every style but Minimal (14i), play-tested (14j), with the style's own gun
as the cannon icon; the Allerdickste Bertha re-balanced (14h); three special towers by the user's
designs, the Laser Tower (14k), the Frost Cannon (14l) and the Lullaby Tower (14m), played (14n),
eight at one table (14o) and drawn alike in the lobby, the switch remembered (14p); corner gaps
pinged in the build phase (14r); and Graphics and Motion in place of Effects and Sharpness, in the
menu's Options (14s, 14t). Protocol 31, so a v0.9.11 page cannot join; recording format 4
unchanged, the new towers' ruleset keys optional, so v0.9.11's recordings still replay. Not yet seen
in play by the users: Pirates, the corner gaps, and Graphics with Options.

## 14v. Corner gaps through a pocket (2026-10-24)

**Reported by the user** after playing v0.9.12: one or two corner gaps pinged round a castle,
both filled, and the castle still not sealed. **The fault**: the marks were the windows between
the castle's ground and the 4-connected flood's outside, but the sea can reach a corner gap through
ground that floods at 4 to neither — a thick wall missing both blocks of a corner leaves the inner
one a pocket, which the sea enters only diagonally. That corner was never marked: with another gap
marked, filling it left the castle open and nothing marked; with none, nothing was marked at all.
**Fixed**: the sea's side is now the real 8-connected flood, kept out of the castle's ground, so
every diagonal step into it is a mark and filling one tile of each seals it (`cornerGaps.ts`, the
user's case as a test). A fuzz of 40,000 random dense walls round a castle, 12,712 of them with only
corner gaps left: before, 7,974 marked nothing and 863 marked too little to seal; after, none of
either, filling the inside or the outside tile of every mark sealing the castle each time.

## 14w. Anime, a twenty-second style (2026-10-24)

The user's idea: an anime style, distinct from every other — Anime / Kawaii had been turned down for
Stadium (14d) as overlapping Sakura, Chocolate and Cartoon and fighting the player colours with its
pastels. Designed with the user before building, in a design note since retired into this entry,
and on a sketch page (`?anime=sketch`, removed once built) of the guns in every state at tiles of
12 to 64 pixels and the banner portraits. **The idea: the match is an anime season** — a round an
episode, the banners episode cards with your hero's face for the moment. Its answer to the old
objections: modern anime Japan on a summer's day (no blossom, torii or ukiyo-e, Sakura's), a
saturated palette rather than pastels, faces on the guns and not the castles (Cartoon's), colour
rather than black and white (Cartoon's and Noir's).

**The user's choices.** **Clans, one to a team** (the user's, so the guns are a cast and the match
a rivalry, where Stadium deals a mix): martial artists, mages, maids, school geniuses (pushing up
their glasses), soldiers with bazookas, swordmasters, mecha pilots with their heads bare, idols —
eight, the user's list; a maid, not a shrine maiden (Sakura's ground); the magical girl left out
as too near the mage. **The hair is the owner's colour** on every figure, so none hides it under a
hat (a beret worn back, a circlet, a headset); two hairstyles a clan by the gun's id and the seed.
The rest as first suggested: a magic circle as the sealed sign, cel-shaded stone walls,
screentone for sealed ground, one school with a clock tower for every clan (a castle per clan left
for later), the cel sea under drifting cloud shadows, a mascot in the corner, focus lines at the
climax. **Cut-ins on hits**, which Noir's full-screen impact frame (13h) had warned against: small,
and **only on neutral ground** (the user's rule) — open sea, or bare land with nothing in play
within a tile, never the viewer's own island, never the big timer or the corner — and only at the
big moments: a sealed castle breached in combat, a Bertha's or the Allerdickste's shell, a player
knocked out. One at a time, 3.5 s apart at least.

What carries meaning (`anime.ts`, `anime/`): **the reload is a charge** — an aura of flame in the
owner's light colour grows round a figure while its shot flies, full and with a glint in the eye
when ready (flight time is the reload, as Stadium's missing ball is); firing, a shout, `><` eyes
and speed lines; silenced, white shocked eyes, a sweat drop and "…"; **lulled, anime's snot
bubble** with the shared Zs; out, grey hair and spiral eyes. Each clan shoots its own shot — an
energy ball, a fireball, a teacup, a paper plane, a rocket, a crescent slash, a rocket punch (the
fist flies and is back as it lands), a heart (not notes: the Lullaby Tower's). **Sealed is the
magic circle turning under the school**, its clan's emblem at four points, a breach shattering it
into shards of the owner's colour. Sealed ground is manga screentone, dots in the owner's colour
(a `FillPattern` a player). The clans are dealt by a shuffle of the eight from the seed
(`clanOrder`, tested: every team of eight its own, the same everywhere). The figures were drawn
first for the sketch, with the arm before the body moved to the torso's edge after the user saw
it growing out of the chest.

**The banners** (`animeBanner.ts`): the call in heavy italics on a slanted white card of speed
lines, the episode tagged over **your hero's portrait** — your clan's, in your hair colour, inline
SVG — determined into combat and choosing a castle, shocked rebuilding after a breach, relaxed
placing guns, in tears choosing again after a life spent (`heroExpression`, tested); a page
watching shows the leader's. The cut-ins are the same portraits split on a diagonal, the attacker
shouting over focus lines and the one hit shocked, made images once a pair (`cutInSvg`), placed by
`cutInSpot` (tested) and slid in, held 1.7 s and slid out — faded where they stand with motion
reduced. A ferry and gulls on the outer sea; sound words ("DOKAN!") at 0.3 of wall hits; a white
HUD with screentone and pink, a title in white and yellow over pink; the finish inked stars and a
forked banner (`FinishLook`'s, no new ones).

**Cost**, `&perf=1` in a watched eight-player combat (round 3, 1600×1000, headless Chrome with the
GPU on, after its first seconds), two runs each alternating with Stadium: 60 fps; effects 1.4 ms
and render 2.7–3.9 ms a frame against Stadium's 1.0–1.5 and 2.2–5.0; 2,900–4,100 vertices rebuilt a
frame against Stadium's 2,840–4,230. Every figure, aura, school, circle and shot is a stamp.

Seen in screenshots building, in the cannon phase, in combat at two, three and eight players, in
the final round, the banner crossing, a cut-in forced for the look, and the menu. What the first
look changed: the cloud shadows were lobes laid over each other, darker where they met, now one
scalloped outline and fainter; the shots were specks, now half again as big; the banner's white
letters were lost on its white card, now inked; the soldier hero had no beret in the portrait;
the focus lines reached over the islands for a whole final round, now kept to the screen's edges.
Not yet seen in play by the users.

## 14x. Mythos, a twenty-third style (2026-10-24)

The first of the two last styles, the user's choice from their shortlist of eight (Wild West,
Food, Beach, Mythology, Nordic, Egypt, Supermarket, Microscopic): Egypt was too near this one in
age and technique and shared the Wild West's desert; Nordic, Beach, Food and Supermarket repeated
Christmas, Pirates, Chocolate and Office; Microscopic is kept as a reserve. The runner-up when
Stadium was chosen (14d). Pitched with options for every element, decided by the user, written up
in a design note since retired into this entry, and built after a sketch page (`?styles=sketch`,
removed once built) the user approved.

**The idea: the board is a black-figure vase** — black glaze on the clay, details incised through
the black, touches of white and purple-red. **The user's rule for this style and the next: one gun
design, no people as guns**, since Stadium and Anime already vary theirs as figures.

What carries meaning (`mythology.ts`, `mythology/drawings.ts`): the sea is **the wine-dark sea**,
black glaze with waves incised to the clay and a line incised round each island; the islands the
clay, ringed in black. **Walls are the meander**, the owner's colour laid on as slip with a Greek
key in the glaze across each block, the keys of neighbouring blocks meeting in one band; **sealed
ground a mosaic** in the owner's colour (`mosaicCanvas`, a `FillPattern` a player); castles
**temples** whose **altar fire burns while sealed** (`FlagHoist`) and goes out in smoke at a
breach; a player who is out has their columns toppled. **The guns are onagers** (the user's,
over a single hero figure — clones of one man across an island — and a ballista, since the
game's shots arc and a catapult lobs): ready, the arm lying back with a stone in its sling;
firing, the arm swinging up against the padded crossbar; **reloading, the arm creaking back down
as the shot flies**, which is the reload, taken the long way round from the crossbar so it swings
back over the top (tested); silenced, the rope slack; a shield in the owner's colour hung on the
frame, a vase's blazon on it by the gun's id. **Mirrored only** to face its target, the doc's
fallback taken with the user: drawn in profile, as the painters drew, a turned engine would stand
on its end. Shots are stones, the Berthas' pots of burning oil; a hit cracks the glaze and throws
potsherds in the wall owner's colour.

**The player colours on the clay**, the design's one risk: the clay a terracotta between the
crimson and amber players, every owner's colour inside black; all eight checked on the sketch
page and read. **The corner**: Sisyphus pushing his boulder up his hill, watching it roll down and
trudging after it, quicker when the clock presses — in **a cup's tondo**, a disc of clay ringed in
glaze, since black figures on the black sea were not seen (the first look). **The climax**: the
gods leaning out of clouds at the screen's edges to watch — Zeus with a fillet and **a full beard
(the user's: "Zeus is not Zeus without a proper beard")**, Hera crowned, Athena helmed, Poseidon
bearded with his trident — jutting past the neck so it is seen against the cloud. Triremes and
leaping dolphins in clay on the outer sea; olives, cypresses, amphorae, broken columns and herms
for scenery; a frieze banner between meander borders ("Into battle!" / „In die Schlacht!"), a
glaze HUD with a meander rule, the title in black figure on clay; **laurel leaves** to finish
(`FinishLook` gained `laurel`).

**Cost**, `&perf=1` in a watched eight-player combat (round 3, 1600×1000, GPU on, after its first
seconds), alternating with Stadium: 60 fps; effects 0.9–1.0 ms and render 2.8–2.9 ms a frame
against Stadium's 0.9–1.1 and 2.5–2.7; about 4,100 vertices rebuilt a frame against 3,900.

What the first look changed: the arm swung the wrong way round mid-reload, forward and down;
the gods' beards were black on their black necks, now jutting forward; an arc drawn without a
move to its start joined the canvas's origin to the boulder in a line across the whole board
(every arc now starts with one). Seen in screenshots building, in combat at two, three and eight
players, in the final round, the banner crossing and the menu. Tested in play and approved by the
users the same day.

## 14y. Wild West, a twenty-fourth style (2026-10-24)

The second of the two last styles (14x), designed and sketched with it. **A showdown at high noon
among the mesas**: the frontier as the westerns showed it, its humour the genre's and never at a
player, and **nothing of its darker history** — no "cowboys and Indians", no caricature of the
Native peoples; the cast implied, never drawn.

**There is no sea** (`wildwest.ts`, `wildwest/drawings.ts`): the islands are **mesas**, dusty
ochre tops whose **cliffs of red rock in bands** drop below every south edge, a sliver down every
east one, to **a canyon floor far below**, greyer and cooler with the distance, pebbled, the
mesas' shadows on it. The design's one risk, the floor read as ground to build on: in the first
sketch it read as paler ground; greyed, pebbled, shadowed and under taller cliffs it reads as
lower, approved by the user. A cliff is shorter where another mesa stands close below.

What carries meaning: walls **adobe whitewashed in the owner's colour**, brick showing here and
there; sealed ground **a staked claim**, furrowed, a ribbon in the owner's colour round it, pegs,
gold glinting; castles **frontier buildings** by id — saloon, sheriff's office, bank, store — each
with **a windpump whose vanes in the owner's colour turn while sealed** (`FlagHoist`, the turn
carried frame to frame), its trough full, stopping at a breach, its tail swinging loose; boarded
up once its player is out. **The guns are mortar barrels** (the user's, over cannons wearing hats
— Pirates' parrot again — and cacti, the desert's own scenery): ready, the mortar out of the top
tilted at the target, its fuse sparking; firing, a hop and a puff of smoke; reloading, the mortar
pulled in and the barrel rocking until the shot lands; silenced, the lid nailed shut with two
planks; out, staved in and grey. Their hoops and star in the owner's colour, widened after the
first sketch so it reads at a 12-pixel tile; no loose barrels in the scenery. Shots are dynamite,
turning end over end; a hit throws adobe chips and dust, and at 0.3 of wall hits a sound word
("KA-BLAM!" / „KA-BUMM!").

**Tumbleweeds** (the user's): a few to each island rolling with the wind over its open ground and
bouncing, never over walls, sealed ground, buildings or guns, a new one setting out where one
stopped; now and then one across the canyon floor. A stagecoach and vultures on the floor;
saguaros, wagon wheels at hitching posts, troughs, crates, cow skulls and red boulders for
scenery; **a locomotive at its water tower** in the corner, puffing, whistling when the clock
presses; **high noon** at the climax, the screen closing to a western's widescreen bars, the heat
shimmering along them. A wanted-poster banner pinned with nails, one corner torn ("Draw!" /
„Zieht!"), a poster-paper HUD, the title in wood type with its red off register; gold nuggets and
sheriff's stars to finish (`FinishLook` gained `nuggets`).

**Cost**, measured as Mythos's in the same runs: 60 fps; effects 1.1 ms and render 3.1–3.8 ms a
frame against Stadium's 0.9–1.1 and 2.5–2.7; 5,000–5,700 vertices rebuilt a frame, Cartoon's
order, the tumbleweeds, the gold glints and the floor's life among them. Seen in screenshots
building, in combat at two, three and eight players, in the final round, the banner crossing and
the menu. Tested in play and approved by the users the same day, with Mythos.

## 14z. The bots' towers chosen, and No tower back (2026-10-25)

The user's request: in a single match the host chooses each bot's special tower, and anyone may
bring none. **No tower is back** for people, reversing the decision of 2026-10-21 (the user's);
**a bot's tower stays its draw** from the seed and its seat, never none, until the host chooses —
any tower at either cost, or none, Random taking the draw again. Only the host chooses; the
choice stays with the seat, as the bot's level does, through the host's moves and into a rematch;
a tournament's bots always bring their draws (`setTournament` resets them).

Built as a `BotTower` (`config`), a variant, null for none, or `drawn`, which `dealSeats` reads
from `TableSeat.botTower` (`botSpecial`); a table's list read by `botTowerOf`, since `?? 'drawn'`
turned a bot set to none back into a draw — caught by the seating test. Protocol 32: `configure`'s
and `room`'s `botTowers`. Recordings unchanged: each player's tower was already in the header.

**The tower menu for ten choices** (the user's: one more tower is planned, so No tower and nine
towers): No tower the first card, then the towers alphabetically, **two rows of five** (three to a
row on a narrow screen); the cost switch shown greyed for none, so the menu keeps its height.
A bot's menu, titled by its seat, has **Random** above the cards, a die on it; chosen, the drawn
tower's card is marked dashed rather than chosen, and the line under the cards names the draw.
In the lobby a bot's tower is a button for the host, a badge for everyone else, the draw marked
with the die.

## 14za. The styles' own music: Package B (2026-10-25)

The users' idea (2026-10-18), its plan `docs/STYLE_MUSIC.md`, retired here once built; Package A,
the framework it stands on, is 14b. **Why A came first**: decoding every track into an
`AudioBuffer` took some 21–23 MB a minute, so the styles' tracks decoded would have taken a
gigabyte; held compressed (14b) they are some 0.7 MB a minute.

**The user's rules (2026-10-18)**:

- **Some styles get a track of their own**, one each, for building and combat alike. Not all:
  Minimal, Medieval and Night are the shared music's own and keep it.
- **A chance, rolled at every start of a look**: as a build look's span opens (castle selection,
  building and the cannon placement are one build look) and as combat's does, a style with a track
  plays it in place of the shared one with a chance of **`styleTrackChance`** — rolled even when the
  style has not changed, so one style for both looks rolls at every build phase and every combat.
- **A pause per style**: once a style's track has played, it may not play again for
  **`styleTrackPauseRounds`**, 3, rounds; meanwhile the style plays the shared music, and other
  styles' tracks are not held back. As intended, a style that won as building began and is also
  the combat look finds its pause running at combat, which plays the shared battle music.
- Both values in `config/audio.manifest.json`, behind its strict schema, never in a menu.

**Details settled with them**: a track replaces `music_admin` over the build look's span and
`music_battle` over combat, never the menu's, the lobby's, victory's or defeat's; a round is the
match's, as the sim counts it (up as combat begins), and the pauses start afresh each match; the
roll is the page's own `Math.random`, music being no part of the simulation, so two players at one
table may hear different music, as they may see different looks; a look changed from the pause
menu rolls again as its look would have, and one changed to while its pause runs plays the shared
music; the opening's build look rolls as any other.

**The files (B1)**: 21 tracks from Pixabay (the Pixabay Content License, each credited to its
author's page), every style but those three, in `assets/audio/music/styles/<style>.mp3` by the
style's id (`mythos` became `mythology`, `western` `wildwest`). All came at 256 kbps (Office at
160 kbps, 24 kHz), so all were re-encoded as in 14b: MP3, 96 kbps stereo, 44.1 kHz, two-pass
`loudnorm` to −14 LUFS with peaks under −1.5 dBTP. They had ranged from −7.6 LUFS (Wild West,
peaking over 0 dBFS) to −28.6 (Office, a 24-second loop, kept as it is: the user's); after, −14.2 to
−14.6. 44 minutes of music, 81 MB → 31 MB, so all the game's music some 40 MB. The manifest's
`styleMusic` (by style, file and volume, always looped), `styleTrackChance` and
`styleTrackPauseRounds`; a style left out has no track. The credits' check covers them.

**The choosing (B2)**: `chooseStyleTrack` in `client/src/styleMusic.ts`, pure — given the style, the
round, the pauses and a roll, whether the track plays and the pauses after — tested without a
browser: both outcomes of the roll, a pause holding and lifting, another style unaffected, the same
style in both looks, thirty rounds of random looks. `MatchAudio` keeps the span under way, rolls
only as a look's span starts, and plays a `MusicTrack`, a cue or `style:<id>`, which the player
(`audio.ts`) loads with the rest behind the loading screen. The style is the scene's for the look
as its intermission begins, when the music starts: a random look is prepared after the resolution
and in place well before (`Scene.prepare`), so it is the one the wipe brings.

**Played by the user** (2026-10-25) at a chance of 100% to hear every track: "works really well".
The chance stays at 100% for now (the user's), the planned 50% to come.

## 14zb. v0.9.13 (2026-10-25)

Since v0.9.12: three styles, Anime (14w), Mythos (14x) and the Wild West (14y), making
twenty-four; corner gaps through a pocket marked too (14v); the bots' towers chosen by the host, and
No tower back (14z); and the styles' own music, 21 tracks played in place of the shared building and
battle music (14za), at a chance of 100% for now. Protocol 32 since the bots' towers, so a v0.9.12
page cannot join; recording format 4 unchanged, so v0.9.12's recordings still replay.

## 14zc. Hidden looks off the stage (2026-10-26, PLAN §11 item 3, P1)

The first package of the performance analysis of 2026-10-26 (PLAN §11 item 3). **Found**: Pixi
8.21 updates every render group on the stage at each render, visible or not
(`RenderGroupSystem._updateRenderGroups` recurses into all of them), and skips only drawing a
hidden one. A look being made in the background (`Scene.prepare`) or readied before its banner
(`prime`) was therefore cut into triangles and its draw list built inside the game's own render,
outside the 8 ms share, and the paced warming (`warmChain`, ARCHIVE 12zm) found the work done.

**Built** (`render/scene.ts`): a look out of sight is off the stage, not only hidden —
`applyVisibility` puts a root under the camera as it is shown, beneath the towers' marks, and
takes it off as it goes out of sight. The warming renders the look's root alone into a small
texture, kept rather than made for every piece, the root shown for that render only, since Pixi
renders nothing of a container not visible; and once a look's last piece is warm its whole root
is rendered once, so its draw list is built there and not in the wipe's first frame.

**Measured** with a probe in headless Chrome (CPU only), a watched eight-player match with Random
looks at double speed, 90 s, `scene.ts` swapped by stash, two runs each, alternated: the hidden
look's triangulation in the warming 27–32 ms → 434–437 ms, as it was meant to be; the worst one
frame's work on a hidden look in the game's render 95, 87 ms → 14, 22 ms (what remains is a wipe's
two passes, each with one look hidden). The same nine looks in the same order in all four runs, so
every random look was ready by its banner. Frame intervals cannot be told apart headless, as ever;
the check in a visible window is `tools/wipes/measure.mjs`. A wipe screenshotted mid-way and after:
both looks drawn on their sides of the line, the arriving one whole after.

## 14zd. The banner's first frame measured, and the HUD's cheap leads (2026-10-26, PLAN §11 item 3, P2–P3)

**P2, measured and not built.** ARCHIVE 12q put each banner's first frame at 67–100 ms, the most
of it guessed to be the banner's restyled HTML rastered for the first time, and the analysis
planned to build the next banner ahead in the pause. Measured first, after P1, in a watched
eight-player match with Random looks at double speed, by Chrome's Long Animation Frame entries
and the frame intervals round each of twelve banners: headless, eleven of twelve first frames at
16.7 ms and one a frame late; in a visible window no frame of the page's thread over 50 ms within
400 ms of any banner, the odd frame late two or three frames after it in one run of two and not
in the other. Nothing left there for building ahead to win; the layouts the banner's frame forces
(measured under the old skin, then the skin swapped) stay as they are.

**P3, built** (`style.css`, `matchScreen.ts`, `boardLabels.ts`, `hud.ts`):

- The menu's sea, `#backdrop`, drifted its `background-position` for the whole match under the
  canvas covering it: paused while the page has `in-match`, set for the match's length.
- The cursor's row of cannon icons was compared with `row.innerHTML` every frame — the row
  serialised, up to eight images' data URLs — and an SVG's `<polygon/>` reads back as
  `<polygon></polygon>`, so the tower's and the generic icons never compared equal and were parsed
  every frame. Compared now against the markup last written.
- A tally's figures, in the roster and the island banners, changed the markup every frame of the
  count-up, so the entries and banners, shapes' SVGs and all, were parsed and built again each
  frame. The roster's score is set apart as text (`entry`'s `score`), and an island banner's title
  sets only its text while its colour and detail stay.

**Measured** with the DevTools protocol's page metrics over 60 s of a watched eight-player team
match, old and new alternated, two runs each: style recalculations 116.3, 116.5 a second → 67.6,
67.5, their time 9.2 ms a second → 4.7, 5.1; layouts unchanged, about 47 a second and 7.5 ms. Small
— about 0.07 ms a frame — but for nothing.

`cornerGaps.test.ts`'s "the preview's board" times out at 5 s importing the gap preview, and Pixi
with it, when the whole client's tests run in parallel on this machine, before P1 as after; alone
it passes in under five seconds. Given 30 s, as the bots' long tests are — and that too was
run past once (14zf), so the preview is imported with the file, at collection, which has no
timeout.

## 14ze. The board's layers as render groups, and what a rebuild costs (2026-10-26, PLAN §11 item 3, P4)

In Pixi 8.21 any drawing redrawn rebuilds its render group's whole draw list
(`GraphicsPipe.validateRenderable`'s `wasBatched` is always true), and each look was one group,
so the effects' drawings redrawn nearly every frame rebuilt the terrain's strips and every
island's walls with them. **Built** (`render/scene.ts`): the terrain, territory and structures
layers are render groups of their own; the effects and overlay stay in the look's. 12n had found
"making the scene's layers render groups did nothing", before the terrain was in strips and the
walls in island parts. Pixel and Cyberpunk, sprites and bloom, looked at in combat after: as
before.

**Measured** with the probe of P1, a watched eight-player match with Random looks at double
speed, 90 s: building draw lists, triangulation taken out of it, 0.65 and 0.62 ms a frame on the
old code against 0.49 and 0.56 — about 0.1 ms. The analysis had counted the triangulation done
inside a rebuild as the rebuild's own cost, 1.3–2.6 ms a frame; taken apart, cutting the drawings
redrawn every frame into triangles is the larger part, 1.6–2.0 ms a frame. A look's own group
holds few things to gather (most seen: Cyberpunk 341, Opera 104, Sakura 55), so isolating stamp
pools style by style can win at most the half millisecond left; the redrawing itself (P5) is the
lead. What changes every frame, by group: every style's effects; Opera's and Sakura's terrain
layer too (a drawing in it redrawn every frame, 0.15–0.3 ms a rebuild).

## 14zf. Every style's triangulation measured, and the three dearest cut (2026-10-26, PLAN §11 item 3, P5)

**Measured** with a probe in headless Chrome (CPU), each style for 35 s of a watched
eight-player match at double speed: the time a frame spent cutting drawings into triangles in the
game's render, by `Graphics`. Sakura 1.57 ms, Cyberpunk 1.39, Oktoberfest 1.17, Opera 1.14; Night,
Halloween, Undersea, Pixel 0.77–0.81; Parchment, Office, Electric, Toy bricks, Chocolate
0.60–0.69; Stained glass, Blueprint, Pirates 0.39–0.50; Cartoon, Anime, Wild West, Christmas,
Minimal, Noir, Stadium, Mythos 0.16–0.27. Then, per routine, a second probe: on every tenth frame
the drawing instructions each `draw…` routine added were copied into a scratch context and
triangulated alone. Switching routines off in turn, tried first, was too noisy to read.

**Built**, each looked at in close crops against the old code:

- **Cyberpunk's rain** (0.41 ms, one stroke of 2,700 vertices, 2.5 times as many drops at the
  climax): six sheets drawn once and slid — three falling at three speeds, three more for the
  climax faded in with it — each a torus the size of the area drawn, so a drop leaving the foot
  comes in at the top. The sea life moved to a `Graphics` of its own under the rain, as it was
  drawn before it. 1.39 → 0.79 ms a frame.
- **Sakura's carp streamers** (0.48 ms, 5,500 vertices): stamped, a fish drawn once for each of
  32 steps of its ripple's 1.4 s cycle and each owner's colours, placed and turned with the
  wind. 1.57 → 1.06 ms.
- **Opera's horns, windows and rising notes** (0.44 and 0.45 ms): the horns' tubes and bells in
  `Memos`, drawn again only as a horn turns, kicks or sounds; the houses' lit windows in `Memos`
  by their light; the rising notes stamped, a note for each count of flags. 1.14 → 0.73 ms.

## 14zg. v0.9.14 (2026-10-26)

Since v0.9.13: the performance plan's first packages (PLAN §11 item 3) — a look out of sight off
the stage, so a look made in the background no longer costs the game's frames (14zc); the menu's
sea paused under a match, the cursor's icons and a tally's figures no longer rebuilt every frame
(14zd); the board's layers as render groups (14ze); and Cyberpunk's rain, Sakura's carp and Opera's
horns, windows and rising notes drawn once rather than every frame (14zf). Nothing in play changed:
protocol 32 and recording format 4 as v0.9.13, so the two play together and its recordings replay.

## 14zh. Oktoberfest's bubbles and Ferris wheel, and every style measured again (2026-10-26, PLAN §11 item 3, P5)

Oktoberfest's cost in its terrain layer (0.44 ms a frame) was the beer's bubbles, up to 260
circles, and the Ferris wheel, drawn into one `Graphics` every frame. **Built**: the bubbles are
discs stamped (`Discs`); the wheel's foot, legs and hub are drawn again only as the view changes,
and its spokes and rims, its ring of lights — drawn once for each of the chase's three steps —
and its gondolas, one a colour, are stamps turned and moved. Looked at in close crops against the
old code: alike. 1.17 → 0.69 ms a frame.

The probe was widened to every routine of a style and the helpers it holds (sea life, scenery,
ruins), over every layer. **All 24 styles measured again**, as in 14zf: Sakura 1.57 → 1.00,
Cyberpunk 1.39 → 0.81, Oktoberfest 1.17 → 0.69, Opera 1.14 → 0.61 ms of triangulation a frame,
their render 0.2–0.9 ms a frame less; the styles not touched within ±0.05 of before, the noise
of one run. No style is over 1.0 ms now; the routines left are 0.1–0.26 ms each (PLAN §11 item 3).

## 14zi. Two bugs found by the analysis, and the enclosure in combat (2026-10-26, PLAN §11 item 3, P6)

**Two bugs**, found by reading in the analysis of 2026-10-26: `IslandParts` calls a style's drawing
once for each island that changed, and two styles emptied a list kept for the whole style inside
that call. **Halloween** kept its candles so, and only the island drawn last had its candle flames
— the others' candles stood unlit, as a close crop of the old code showed; **Chocolate** its walls,
so the gloss sweep crossed only that island's. Both lists are now kept by the island's `Graphics`
and gathered where used, an island's thrown away with its drawing; Chocolate's shine groups the
walls by owner only after an island is drawn, not every frame, and now holds all eight players'.
With every island's flames, Halloween's candles are stamped — a glow and a flame drawn once,
flickered by scale — under a `Graphics` of their own for the sea life, drain and seal glow drawn
before them: its triangulation 0.83 ms a frame, as before the fix.

**The live enclosure in combat**: `BoardEffects.refresh` counted the enclosure afresh at every
batch of wall hits, 0.2 ms on an eight-player board with the flood comparison and the board copied
after it. Through combat nothing reads it — every look shows the enclosure held from its start but
the build look, out of sight, and the hints and the seal's fanfare are the build phase's — so it is
counted once as combat ends. A watched match across the Rebuild banner: the breached castles' ground
gone and their guns struck out, a sealed one's kept.

The HUD's other leads were read as negligible and left (PLAN §11 item 3, P6).

## 14zj. v0.9.15 (2026-10-26)

Since v0.9.14: the performance plan finished — Oktoberfest's bubbles and Ferris wheel drawn once,
no style over 1.0 ms of triangulation a frame (14zh); Halloween's candle flames and Chocolate's
gloss sweep on every island, where only the island drawn last had them, and the enclosure counted
once in combat rather than at every wall hit (14zi). Nothing in play changed: protocol 32 and
recording format 4 as v0.9.14, so the two play together and its recordings replay.

## 14zk. A link online by Cloudflare's tunnel, and the firewall reported (2026-10-26)

Many hosts could not be reached on port 8080 even with UPnP (12j): no public address (DS-Lite,
carrier-grade NAT), UPnP off on the router, two routers, or Windows Firewall keeping the game
out with nothing saying so. The user chose, from the options weighed (a quick tunnel, Tailscale
and its like, WebRTC with free signalling), the tunnel in the desktop app and a report of the
firewall.

**Share a link online** (`packages/desktop/src/tunnel.ts`, `cloudflared.ts`): a second switch
under UPnP's, remembered as it is. On, the app runs Cloudflare's `cloudflared tunnel --url
http://127.0.0.1:<port>` — a quick tunnel, free and without an account — which connects out, so
no router or firewall setting matters, and shows its `https://<words>.trycloudflare.com` with a
Copy button; the server's `setInvite` puts it in the lobby's invitation ahead of UPnP's address.
The program is not shipped (55 MB on Windows): it is fetched the first time from GitHub, one
release pinned (2026.10.4) with the SHA-256 GitHub published for each build, checked after the
download and again at every start, into the app's data folder; Windows x64 and ARM (the x64
build, emulated) and Linux x64 and ARM64. The link is called open only once a connection stands
**and the address answers**: measured here, the name was unknown for 12 s after Cloudflare
reported the connection, in which a guest would have been told it does not exist. Tried for
real, a page and a WebSocket through it. Quick tunnels have no promise of uptime and a new
address each time, which the window says.

**The firewall** (`firewall.ts`): Windows only, read as the server starts and whenever the window
comes back to the front (from Windows' question, or its settings). The cmdlets
(`Get-NetFirewallRule`) are refused without administrator rights; the firewall's COM interface
(`HNetCfg.FwPolicy2`) is not, and answers in 0.07 s. The rules naming the app's program, or a
port and no program, are weighed against the networks the machine is on: off, allowed (only
from this network's addresses, if so), blocked (a Cancel to Windows' question writes blocking
rules, which win), allowed on other kinds of network only (Private ticked on a public network),
or no rule. A warning names where to allow it, and that the online link works anyway.

With it, the portable Windows app unpacks to a folder of a fixed name (`unpackDirName`), so a
firewall rule, which names the program's path, carries over to the next version; it had been a
new folder for every build.

**A splash while the portable app unpacks** (the users' report of a long wait after a double
click): measured here, the portable `.exe` spent 10–11 s unpacking 389 MB in 126 files into
`%TEMP%` at every start, deleting the last copy first, before any of the app ran; the app itself
took 0.5–1.3 s from there to its window. Nothing was seen in those seconds. An installer would
unpack once, but the app stays portable (the user's decision), so the unpacker now shows
`packages/desktop/splash.bmp` (`portable.splashImage`), drawn by `splash.ps1` in the server
window's colours, English and German: a still picture, all NSIS can show — no progress or time
left without a script of our own. Checked in a local build: its window, 480×220 and centred,
stands from half a second after the launch until the unpacking ends.

## 14zl. v0.9.16 (2026-10-26)

Since v0.9.15: the desktop app — Share a link online, a Cloudflare quick tunnel for hosts no
port can be opened for; Windows Firewall's verdict in the window, and a fixed unpack folder so a
rule carries over; and a splash image while the portable app unpacks (14zk). The game itself is
unchanged: protocol 32 and recording format 4 as v0.9.15, so the two play together and its
recordings replay.

## 14zm. The cap of three kept, and the new features approved (2026-10-27)

The users' decisions, after a short round of testing. **The test without the cap of three towers
on an island is dropped**: `maxOwned` stays at three, and of special towers only one tower is
left to build, the last, which the users are still choosing among themselves; its design will
come from them. **Every feature up to v0.9.16 was tested and approved**, so the open play-tests
are closed: the desktop app's Share a link online and the firewall's report (14zk), Graphics,
Motion and the menu's Options (14s, 14t), the corner gaps' pings (14r), Anime (14w) and Pirates
(14q).

## 14zn. How often the styles' own music plays, the player's choice (2026-10-27)

In place of the planned move of `styleTrackChance` from 100% to 50% (14za), the user's: a setting
in the menu's Options and the pause menu, **Style music**, with three choices — Always (100%, the default, as it
was), Half the time (50%) and Never (0%, the shared music only). The pause of
`styleTrackPauseRounds`, three rounds after a style's track has played, holds as before at the
first two. Saved in the browser as the Motion is (`styleMusicSetting.ts`), and read as each look
starts, so a change in the pause menu decides the next track and leaves the one playing to finish
(the rules' `chance` a getter in `matchScreen.ts`); the manifest's `styleTrackChance` is gone, since the chance is no longer the game's to
set. `chooseStyleTrack` is unchanged.

## 14zo. The performance plan's leftovers (2026-10-27, PLAN §11 item 3, P5)

The routines left after 14zh, measured again and built where it paid. **Measured** first per
routine, each `draw…` triangulated alone on a sampled frame (the probe of 14zf), then by the
real triangulation in the game's render, every style for 35 s of a watched eight-player match at
double speed in headless Chrome (CPU only). The first overstates small shapes: a routine it put
at 0.1 ms often cost a few hundredths in the render, and a stamp switching shapes reads to it as
drawing. So what was left was decided by switching it off and measuring the render.

**Built**, each looked at in close crops against the old code:

- **Medieval's and Night's sea**: the glints and crests stamped under the sea's `Graphics`.
- **Cyberpunk's circuit pulses**: a trail stamped in the glow, a head in the cores — both added,
  so the order in them changes no sum; the glow and its pulses bloomed together in a container.
- **Undersea's wreck**: the hull drawn as the view changes, the weed and the octopus as their
  sway moves on a step of 64 a cycle, the bubble every frame.
- **Parchment's wax seals**: a `Graphics` a castle (`Memos`), drawn as a seal is pressed or breaks.
- **Toy bricks' crane**: the barge and cab drawn once and moved by their bob, the foam still; the
  jib, hook and light every frame.
- **Office's cooler and desks**: in parts drawn as each changes, the chart's bars to half a pixel,
  the steam stamped.
- **Halloween's lanterns and brew**: a house's windows drawn as its light changes, its pumpkin's
  glow and face drawn once and flickered by scale and alpha (`Memos.draw` now hands back its
  `Graphics`); the chimney smoke and the cauldrons' bubbles stamped, a ring to each of 16 sizes.
- **Sakura**: its walls apart from its keeps and guns (`IslandParts` of `'walls'` and
  `'pieces'`), so a shot taking a block no longer draws its island's keeps and carriages again;
  its ink blots a `Graphics` each, drawn as one comes rather than all of them at every new one;
  its splashes' rings, flying bits and cloud curls stamped, a size to a step where a line's width
  follows the size.

Triangulation a frame, before and after: Cyberpunk 0.81 → 0.48 ms, Halloween 0.85 → 0.53,
Undersea 0.79 → 0.62, Parchment 0.68 → 0.48, Medieval 0.70 → 0.52, Night 0.68 → 0.50, Office 0.63
→ 0.51, Toy bricks 0.64 → 0.51, Sakura 0.98 → 0.80; the other styles within the noise of a run.

**Measured and left**, each the most it could give, switched off whole: the sea life, 0 to 0.08
ms a frame (Undersea 0.08, Christmas 0.07, Office 0.03, Oktoberfest and Sakura nothing) —
twenty classes of their own to draw as pieces for a few hundredths, tried on Pirates for 0.01 and
reverted; Electric's coils 0.06, Halloween's shots 0.05, Sakura's shots 0.07, its drifts and mist
0.05 each; Night's torchlight and Oktoberfest's flying bits nothing. The craters layers redrawn at
each new crater measured nothing over a match. The performance plan is closed.

## 14zp. v0.9.17 (2026-10-27)

Since v0.9.16: how often the styles' own music plays, the player's choice in Options and the
pause menu — Always, Half the time or Never (14zn); and the performance plan's leftovers, nine
styles drawn cheaper, Sakura's walls apart from its keeps and guns (14zo). With them the users'
decisions: the cap of three towers kept, and every feature up to v0.9.16 approved (14zm). The game
itself is unchanged: protocol 32 and recording format 4 as v0.9.16, so the two play together and
its recordings replay.

## 14zq. How to play in sections (2026-10-28)

The pages had grown from seven to ten one at a time (towers, the tower switch, tournaments),
and their order no longer told the game in the order it is played: the controls came before
the goal, the two tower pages split the guns from firing, and what is at stake, a life lost,
came ninth. Analysed with the user, who chose tabs by section, the three new pages proposed
and How to play in the pause menu; no mark for new pages, the game being feature-complete.

- **Four sections, a tab each**: Basics (the round, the mouse, scoring against losing a life),
  Building (choosing a castle, sealing, corners), Combat (guns on sealed ground, castles
  earning guns, firing) and Extras (teams, special towers, the tower switch, tournaments).
  Back and Next still walk every page, across the sections; the page count became a dot a
  page of the section shown, each clickable, its caption its label. The panel is one width
  whatever the caption, so the tabs and buttons do not move from page to page.
- **Three new pages, their boards real and tested as the others**: _choosing a castle_ (the
  pointer weighs two of three castles, clicks the third; its ring goes up block by block, it
  is crowned, its ground floods); _a gun for every sealed castle_ (two sealed rings, "+2"
  over the crowned castle and "+1" over the other, then the guns stand, the crown's two
  first) — the crown left the guns page for it, one idea a page; and _teams_ (red lays the
  block that seals blue's castle, which lands blue, the block belonging to the island; one
  score and one pool of lives joined over both islands). Castles are drawn in their island's
  colour now.
- **From the pause menu**: a How to play button beside Looks, opening at the section of the
  phase being played — Building for choosing and building, Combat for the cannons and
  combat, an intermission by the phase it announces, Basics otherwise
  (`howToSectionFor`). It closes with the pause menu, so Esc resumes the match as ever and no
  key was added.
- Seen in a browser page by page in English and German, and from the pause menu in a build
  phase, with no errors in the console. The loops themselves need a person.

## 14zr. UI polish, UP1: in the match (2026-10-28, PLAN §11 item 4)

The first of three packages from a review of the screens with the user, display only.

- **"You are here" clear of the castles**: over the island's middle it stood on the middle
  castle, just when the castles are what to choose. It points now at the island's land
  nearest its middle from where the label, hung above its arrow, covers no castle of the
  island and stays on the board (`hereSpot`, pure, tested on an ASCII board). The label's size
  is measured once as it is made and taken in tiles at the whole map's scale
  (`Scene.tilePx`): the opening's camera only zooms in from there, which makes the label
  smaller against the board, so the spot found stays clear and does not jump. Seen at two,
  three, four and eight players on several maps.
- **"opening" in place of "round 0 / 10"** while castles are chosen and the first cannons
  placed (`roundLabel`; German "Auftakt") — the user's choice over counting it round 1.
- **The pause menu as a column**: its four choices a label and a select to a row, as the
  menu's Options has them, the volumes lined up under them, and Sound, Looks and How to play
  in a row of their own; in one long row they had nearly filled a 1400-pixel window.
- **Readable**: the corner's Sound and Pause buttons a size up, brighter, with a visible
  edge; the round label in the skin's ink, a little faded, at 0.9rem rather than the muted
  small print; "Watching" likewise, in capitals as the bar's other words.
- **The viewer's row in the end screen's table** a band in the skin's accent, beside the
  underline it had, which was missed among eight.
- **A local match pauses as its window loses focus** (`pausesOnBlur`): measured first, a
  hidden page already stood still — its frames stop and `LocalMatch.advance` caps the time on
  return at 250 ms — but came back straight into play, and a window left for another one in
  view played on. Now `blur` pauses it and the player returns to the pause menu. Never
  online, where a pause stops everyone, nor a match only watched. Checked in a browser: the
  pause menu opens on `blur` in a local match, not in a watched one.

## 14zs. UI polish, UP2: the menu (2026-10-28, PLAN §11 item 4)

- **Single match first and largest**: the menu's four rows of equal buttons gave no way in
  more weight than another, and the tournaments came first. Single match now leads, filled
  in the accent and a size up, the tournaments' two buttons under it.
- **The Public / Private switch shows both states**, stacked beside Single match, the chosen
  one lit (Public in the accent, Private in the ink, the colours the user chose on
  2026-10-24); one button reading "Public" had looked like an action. It still sets a
  tournament's visibility as well as a match's (`readCommon`).
- **Full screen beside Sound**, in the browser and the desktop app's window (Electron allows
  the page's full screen by default): F11 is a key, and the game is played with the mouse.
  It reads "Full screen" and "Window" as the state changes, whether by the button or the
  browser's own Esc, and is left out where a page may not go full screen. Sound, Full screen
  and Pause stand in one row in the corner (`#corner`), spaced by their own widths, which
  change with the language, in place of fixed offsets.
- Seen in a browser in English and German: the switch, full screen on and off with its
  label following, and Pause working from the row.

## 14zt. UI polish, UP3: the lobby (2026-10-28, PLAN §11 item 4)

The last of the three packages; the lobby's empty half beside few seats, first proposed
here, was dropped by the user.

- **The last table remembered** (`tableMemory.ts`), local and a hosted room alike, the
  user's choice: the seat count, the teams, each seat's bot level and tower, the rounds, the
  lives and where the host sat — never the map, which is new each time, and never a
  tournament's table. Special towers keep their own memory (`towers.ts`). Saved at every
  change of a local table and at every report of a room its host holds; read back part by
  part, so a value out of today's bounds, from an older version or edited by hand, falls back
  to its default, and the seats and teams are shaped by the lobby's own rule
  (`reshapeTable`) — tested. A room is given the table in its own order: its shape, then the
  host to their seat (which swaps the bots), then the bots. An address asking for a count
  (`?host=N`, as the screenshot scenes do) opens a fresh table, so a scene is the same on
  every machine.
- **The settings explained on hover**: Teams, Rounds, Lives and Special towers each have a
  short text, as the level pips have theirs; the switch for towers in the tournament's setup
  has it too.
- **Found on the way**: Leave did nothing in a local lobby once the table had been changed —
  the lobby is drawn afresh at each change and its Leave was wired only after the first
  drawing. It is wired at every drawing now, as the room's always was.
- Seen in a browser, local and against the built server: a table of teams of two, six seats,
  six rounds, one life and a bot at Level 8, left and opened again as it was on a new map; a
  remembered host seat landing the host in seat 3 with every bot's level where it was, in a
  room and locally alike. No recording was written.

## 14zu. v0.9.18 (2026-10-28)

Since v0.9.17: How to play in four sections with three new pages and opened from the pause
menu (14zq); and the UI polish from a review of the screens with the user — in the match,
"You are here" clear of the castles, "opening" for round 0, the pause menu as a column,
readable corner buttons and round label, the viewer's row marked at the end and a local
match paused as its window loses focus (14zr); in the menu, Single match first and
largest, the Public / Private switch showing both states and a Full screen button (14zs);
in the lobby, the last table remembered and the settings explained on hover, with Leave
working again in a local lobby after a change (14zt). The game itself is unchanged:
protocol 32 and recording format 4 as v0.9.17, so the two play together and its recordings
replay.

## 14zv. The menus' new look, MS1: foundations (2026-10-28, PLAN §11 item 4)

The first of four packages after the mockup the user approved (`packages/client/mockup/`, a
reference until MS4): a neutral, modern base, everything outside a match sharing it, since
every screen there is a `.menu` (the menu, the lobby, the tournament screens) or a
`.how-to-play` (Options, the Credits, How to play), and the look gallery beside them.

- **Typefaces**: Inter for text, Rubik for headings and the main buttons, bundled from
  `@fontsource-variable` (the desktop app needs no network) under the SIL Open Font License,
  whose texts are served from `assets/fonts/` and named in the Credits (a section of their
  own) and the README. In a match the HUD keeps its lettering; only the corner's switches
  take the new one.
- **Tokens in `:root`** — three surfaces and a solid one, a hairline, two radii, a deep
  shadow, the on-accent ink — and the panels from them: rounded, see-through over the sea, and
  solid where one stands over another, since Options showed the gold Single match through it.
- **Three button tiers**: secondary by default (a raised surface, the accent on hover), the
  window's main button filled in the accent in the headings' lettering (`primary`: Single
  match, Start match, Play match, Start tournament, the gallery's Done) and quiet, no box until
  hovered (How to play, Options, Leave, Back). A disabled button stays readable.
- **Icons** (`icons.ts`, line drawings in the text's colour) beside the words of the menu's
  buttons, Leave and Back, and the corner's Sound, Full screen and Pause, each showing its
  state (sound or muted, expand or shrink, pause or play); the words in a span of their own,
  so a state change rewrites only them.
- **Our own hover texts** (`data-tip`), at once and in the panels' dress, in place of the
  browser's `title` across the menu, the lobby, Options, the pause menu's settings, the
  gallery and the tournament tables; opening rightwards or leftwards near an edge. The HUD's
  own few in a match are left as they were.
- **Found on the way**: `.split span` greyed the words of every button in a row of them once
  the words were in a span; it now reaches a row's own separators only.
- Seen in a browser in English and German: the menu, Options, the Credits, How to play, the
  lobby, the tournament's setup and its screen between matches, the gallery, the corner in a
  match. Three tests updated for the attribute and the class.

## 14zw. The menus' new look, MS2: choices in sight (2026-10-28, PLAN §11 item 4)

Every `<select>` of a few options in the lobby, Options, the pause menu and the tournament's
setup is shown as what it is (`choices.ts`): a row of buttons (`data-ui="seg"`: Lives, the
language, Graphics, Motion, Style music, a tournament's length, league and knockout), a
stepper (`"step"`: the team size, the players, the rounds, each bot's level beside its pips
showing its number by `data-short`, a tournament's ranges and teammates' levels) or a switch
(`"switch"`, off then on: Special towers, the archnemesis). One click where a list took two.

- **The select stays, hidden, and is still the choice**: a click sets it and fires its
  `change`, so every handler, the room's messages and the tests are as they were; a select set
  by a script, as the pause menu's are as it opens, is shown afresh by `syncChoices`. Each
  screen builds its controls after drawing (`enhanceChoices`), the lobby at every redraw.
- **Left as lists**: who sits in a seat, and who plays the host's own seat — a person or a
  level — whose options are of two kinds.
- **Fitted**: a tournament's ranges, two steppers beside their label, made compact; Options
  widened for German's longest choice, "Etwa jedes zweite Mal".
- Seen in a browser in English and German, and clicked: the rounds, the lives, the towers' switch,
  a bot's level and the player count each changed the table as their lists did, and Graphics
  in Options was stored. Two lobby tests updated for `data-short`.

## 14zx. The menus' new look, MS3: layouts and motion (2026-10-28, PLAN §11 item 4)

- **The menu in two columns**, as the mockup had it: the ways into a game on the left, the two
  looks on the right as cards — which look, its picture at its full 224 by 160, the style's
  name in the headings' lettering, the arrows either side — each column a panel of its own;
  one column on a narrow window, the looks under the rest. The room code and Join one
  control. The left column 30rem, so "Resume tournament" stays on one line.
- **The seats as cards**, in the lobby, a tournament's screen and its setup alike: each edged in
  the colour it will play in (`--who` on its row), the viewer's own tinted with it; tags as
  pills, the selects and the tower buttons in the fields' dress.
- **Windows fading in** (`windowEntry.ts`): every window outside a match is one `.menu`
  element written into `#app`, some again at every change, so an observer marks a window only
  when its kind — its classes — is new, and the stylesheet fades it in and lifts it a little
  over 220 ms. The lobby redrawn at a choice is the same window and does not flicker. A panel
  opened over a window (How to play, Options, the Credits, the gallery) grows in over 160 ms.
  Neither under reduced motion. Only in, never out: the old window is gone as the new one is
  written, which keeps every screen's code as it was.
- Seen in a browser in English and German and on an 800-pixel window: the lobby marked as it
  arrived and not again when a choice redrew it, the menu marked again on leaving. A test for
  the window's kind; the lobby tests' pattern for a seat's row widened for its colour.

## 14zy. The menus' new look, MS4: each window in a look (2026-10-28, PLAN §11 item 4)

The user's design, to be tried in play for distraction: every new window outside a match in
the next of the game's looks (`menuLook.ts`), the build look and the combat look in turn as
the banners bring them in a match, Random drawn from the favourites by the game's own
`LookRotation`, none again until all have been shown.

- **Medium**, the user's choice from the mockup: a look brings its skin's accent, its panels'
  edge and glow over the base's shadow, and its lettering for headings and the main buttons —
  read from the HUD skin by wearing its class on the page for one synchronous instant, so no
  skin class lingers outside a match to meet the HUD's own, and set as `--look-*` on the page
  with `body.looked`. The panels' edge, shadow and headings became variables a look sets
  (`--panel-edge`, `--panel-shadow`, `--heading-font`). Tested: the turn of the two looks,
  a skin's dress and a skin with no edge, glow or lettering of its own.
- **Which windows**: the window watcher (`windowEntry.ts`) says when one of a new kind
  arrives — the menu, a table, a tournament's setup, its screens; a lobby redrawn at a choice
  is the same window, and a panel over a window (Options, How to play, the Credits, the
  gallery) keeps its look. A passing screen ("Setting the table…" while a server is sought) is
  `interim` and no window: counted as one, it took the look its lobby should have had. As a
  match begins the dress comes off; the match dresses itself.
- **In a match at Medium too**: the pause menu and the end-of-match summary had worn the
  skin's whole dress, its box and ink and lettering; now they are the menus' base with the
  skin's accent, edge, glow and headings, as are How to play and the gallery opened from the
  pause menu. Resume and Rematch the main buttons; Back to menu beside them. The HUD's own
  pieces — the ready count, the cannons beside the cursor, "Watching" — keep the skin whole.
- **Readable accents**: on the dark panels two skins' accents, made for paper, failed —
  Parchment's ink at 1.9:1, Wild West's brick at 2.9:1, where every other is 5.8:1 or more.
  Each has a brighter one of the same hue for the panels (`--panel-accent`, 6.7 and 6.3:1)
  with dark lettering on it; the HUD keeps its own.
- **The tower menu, found broken by the user**: MS2's controls had taken the class `choice`,
  which the tower menu already gave the box holding its cards, cost and text, so their rule
  laid all of it out as one squeezed row and no name fitted its card. The controls' class is
  `ui-choice` now. With it the tower menu in the menus' base, as the gallery is — its cards and
  costs in the panels' dress, Done the main button, the window's look — and every tower's name,
  in either language, on one line in the new typeface.
- **Not done**: the style's corner piece in the menu's corner. The pieces are drawn by the
  match's scene in the sea beside the board, so the menu would need a scene of its own per
  style; left for the user to weigh.
- Seen in a browser: under Random four windows in four looks, the lobby keeping its look at a
  choice and Options its menu's, Parchment and Wild West as menu looks, and the pause menu
  and the summary in Cyberpunk, Parchment, Cartoon and Wild West.

## 14zz. The menus' new look, the corner piece (2026-10-28, PLAN §11 item 4, MS4)

The last of MS4, the user's: the look's corner piece in the screen's corner while the menus
wear it — Minimal's buoy, Medieval's windmill, Parchment's compass rose, Oktoberfest's Ferris
wheel, the Pirates' galleon, the Wild West's locomotive and the rest.

- **Drawn by the style itself**: the pieces stand in an open square of sea by the board's
  bottom-right corner (`roseSpot`, clear of the big timer) and are drawn among a theme's
  effects, so `cornerPicture` (`stylePreview.ts`) renders each style once on a board of open
  sea with a small island in the far corner (`CORNER_BOARD`, at 24 pixels a tile), works out
  the spot as the themes do, and cuts out the piece and three quarters of a tile round it. In
  the look pictures' queue, one renderer at a time, each thrown away once drawn; all 24 in
  about five seconds the first time, each only when first asked for. A test holds the board to
  having room for the largest piece, clear of the timer.
- **Shown** framed in the look's edge in the bottom-right corner, faded in once drawn, over the
  sea and under the panels, not on a narrow window; the window's look, so the lobby after an
  Oktoberfest menu shows the next look's piece; taken away as a match begins, which draws its
  own. Loaded only when asked for, so the look's module needs no renderer.
- **The mockup removed**, as agreed, with MS4 done.
- Seen in a browser: every style's piece on one sheet, whole and recognisable, and the menu and
  the lobby each with their look's.

## 15a. A resize during a wipe crashed the match (2026-10-28)

Found by the user: full screen left by its button during a phase's banner, and the match
stopped on "Cannot read properties of null (reading 'length')" in Pixi's
`buildContextBatches`. Not the full screen's own: any resize of the window during a wipe,
in v0.9.17 as now — reproduced by resizing a watched match with Random looks every few
hundred milliseconds, which crashed it within 3 to 15 resizes.

- **The cause**: a `StampBook` draws its shapes for the tile size and, when it changes,
  destroyed the old ones a microtask later (`clear`), on the belief that every stamp is placed
  again in the same frame. A look coming in is readied out of sight a layer at a time under a
  budget (`prepare`, `prime`), so its effects could be drawn at the new size — retiring the
  old shapes — while its terrain and territory still showed stamps of them; on screen at the
  wipe, Pixi rendered a `Graphics` whose context was destroyed. Found by a probe walking the
  stage for such drawings as the render threw: in the build look's terrain, territory and
  effects, in Medieval, Wild West and Opera alike.
- **The fix** (`stamps.ts`): every `Stamps` is known to the module, and a book retiring shapes
  first gives any stamp still showing one an empty shape and hides it, until its layer places
  it again — which a layer made stale by the resize does before it is next seen — and only
  then destroys them; so too as a book is thrown away. Tested as it happens, two layers from
  one book and only one drawn again at the new size; both tests fail on the old code.
- Checked: three runs of a minute's resizing, about 600 resizes through many wipes, no error;
  the board whole once settled.

## 15b. v0.9.19 (2026-10-28)

Since v0.9.18: the menus' new look from the mockup the user approved — Inter and Rubik,
rounded panels, button tiers, icons and our own hover texts (14zv); every few-option choice
as buttons, a stepper or a switch (14zw); the menu in two columns with its looks as cards,
the seats as cards and windows fading in (14zx); every window in the next of the game's
looks at Medium, the pause menu and the summary at Medium in the match's look, and the
look's corner piece in the screen's corner (14zy, 14zz) — whether a new look at every
window distracts is for the users to try. And a crash fixed: the window resized during a
banner's wipe, full screen left among other ways, stopped the match (15a). The game itself
is unchanged: protocol 32 and recording format 4 as v0.9.18, so the two play together and
its recordings replay.

## 15c. The lobby after the user's look at v0.9.19 (2026-10-28)

Four points of the user's, each as they asked:

- **The host's own seat** had a list of "You play" and the ten levels where every bot has the
  pips and a − / + stepper. Now a switch, You | Bot, and for a bot the level as every bot's is
  set (`hostSeatControl`); a bot taken at the default level. On the host's own seat the "you"
  tag gives way to the switch and the tinted card, and the seats' steppers are a little more
  compact, so the seat as a bot keeps to one line.
- **The room's code** a chip at the right of the heading, its Copy button in it, rather than a
  line of its own; the invitation's long link keeps one.
- **A seat's tower** a small icon after its number and shape and before its name, a dot a
  cannon under it, its name and what it does on hover, Random's die in its corner — where it
  had a line of its own under every seat, and eight seats needed scrolling. Pressed, it opens
  the tower menu as before.
- **Teams and Players** rows of buttons again: Solo, 2, 3, 4, and the counts the team size
  allows, up to seven of them, which fit beside their label.
- **The tournament's setup** the same, at the user's word: its team size a row of buttons,
  Solo, 2, 3, 4, as the lobby's.
- Seen against the built server in English and German at eight seats with towers on: the
  switch, a level stepped up, teams of two leaving 4, 6 and 8 players, a tower opening its
  menu. The lobby's and the towers' tests updated for the new markup; the three texts no
  longer used ("You play", "Your tower", "Brings") taken out of both languages.

## 15d. A tournament's bots keep their towers (2026-10-28; protocol 33)

The user's question and design. A tournament's bots had drawn their towers afresh at every
match, from its map's seed and their seat, so a team met again brought others. Now every
bot's tower is fixed as the tournament is made and kept in its save (`Member.tower`):

- **Half the other teams one tower's**: of the teams beyond the host's, half, rounded up,
  bring one variant between all their members and go by a name of that tower's, from eight
  a tower in the tournament config (`names.towerTeams` — Howitzer, Masons, Gatling, Tesla,
  Behemoth, Photon, Snowcap, Sandman and the rest, none in the ordinary pool); the rest bring a
  tower each and are named as ever — the user's mix, since a whole field of one-tower teams
  read oddly. Teams of one are their bot's name, so there every bot simply draws its own.
  From streams of their own (`towers`, `tower-teams`, `tower-names:<kind>`): a tournament
  without towers is the one it always was, names and levels and all, which a test holds.
- **The host's teammates** have a tower button in the setup, before their name as in the
  lobby: Random, a die, by default — the menu offering Random with no draw yet to show,
  "drawn as the tournament begins" — or the host's choice; drawn or chosen, fixed as the
  tournament is made. The host still chooses their own before every match.
- **At a match**: `matchTable` carries each bot's tower; the client resolves a seat's
  (`seatTowers`) — a save from before drawing one from the tournament's seed, the bot's team and
  its place in it, the same at every match, as the user agreed for tournaments under way — into
  a local match's bots and the lobby's seats, and the room's table sends it, so a teammate's
  page and the server's bots bring the same (`TournamentTable` seats' `tower`, protocol 33).
  The room's table is built field by field now: spread whole, the table's seat would have sent
  the server a key its schema refuses.
- **Found on the way**: since MS2 a teammate's level in the setup did nothing — the setup
  matched a select by its whole class, and a select behind its buttons wears `replaced` too.
  Matched by its own class now.
- Seen in a browser: a tournament of teams of two made with towers, a teammate set to the Laser
  Tower, the saved field's one-tower teams (Gatling, Snowcap, Behemoth, Sandman, Zeus…) and
  mixed ones, and the first match's seats each with its fixed tower. Tests: the field's
  towers and names, the host's choices kept and Random drawn, an old save's draws the same at
  every match, the room's table taken by its schema.

## 15e. v0.9.20 (2026-10-28)

Since v0.9.19: a tournament's bots keep their towers for its whole length, half the other
teams one tower's and named for it, the host's teammates' chosen in the setup (15d); and the
lobby after the user's look — You | Bot for the host's seat, the room's code beside the
heading, a seat's tower a small icon before its name, teams and players as rows of buttons, the
tournament's team size too (15c). Protocol 33, since a tournament's table now carries its bots'
towers: a v0.9.19 page and a v0.9.20 server, or the other way round, do not play together.
Recording format 4 as before, so recordings replay.

## 15f. Windows that keep their size, rounds and lives left to the config (2026-10-28)

The user's feedback after v0.9.20, each point as they asked:

- **"Ada watches a bot play their seat"** taken out of the lobby: the You | Bot switch says it.
- **The lobby keeps one size.** It had grown and shrunk with every choice, mostly through the
  map, drawn at the column's width and its own height — 141 to 275px. The map is now drawn in a
  box of one shape (`PREVIEW_ASPECT`, 0.97, the tallest map being four players' 52x50 tiles at
  0.962 over every table and seeds 0–39), centred on open sea at the same whole-number scale as
  before; and the panel holds a minimum height. Measured in a browser over all 288 tables
  (team size, players, towers, You | Bot) in both languages at three window sizes: 768px each.
- **The tower menu keeps one size.** Every choice's text is in the page, stacked in one grid
  cell with only the chosen one visible, so the cell is the longest's height in either
  language — 751px for the person's menu, 790px for a bot's with Random, whatever is chosen.
- **Rounds and lives no longer offered**, in the lobby or a new tournament: 10 and 3, the
  config's (`scoring.maxRounds`, `elimination.continues`), were never changed in play. The
  remembered table no longer keeps them, so an older save's values are dropped rather than
  played unseen; `&rounds=` stays for testing.
- **The new tournament keeps one size**: the archnemesis on by default, his name always shown
  and disabled without him, and Teams a match always shown, disabled at 2 – 2 for teams of
  three and four, in place of a note saying so. A minimum height of 674px holds the one line
  left that comes and goes, the double elimination's note on its final; measured over 576
  combinations of its choices in both languages, 674px each.

## 15g. v0.9.21 (2026-10-28)

Since v0.9.20: the lobby, the tower menu and the new tournament keep one size whatever is
chosen; rounds and lives left to the config, no longer offered; the archnemesis on by default
(15f). Protocol 33 and recording format 4 as before, so v0.9.20 and v0.9.21 play together and
recordings replay.

## 15h. The online link's steps shown, and found 30 s sooner (2026-10-28)

The user's report: switching on Share a link online (14zk) took a long time with no reaction
until it worked. The window had said only "Connecting to Cloudflare…" for all of it. Now the
tunnel reports its steps (`TunnelStatus`): starting the program, asking Cloudflare for a link
(running until an address and a connection stand), and Cloudflare announcing the link (until the
address answers). Each step carries when the opening began, so the window's line counts the
seconds waited, and a bar under the switch fills while the program downloads and slides while a
step runs (pulses with reduced motion). The address is shown greyed and "not ready yet" as soon
as Cloudflare gives it, without a Copy button and not selectable, so it is not passed on before
it works.

Timing the steps against Cloudflare found why the wait was long: the third step always ran
out its 30 s cap (`reachableWaitMs`), so the link was given without ever confirming it. Checking
the address through the system's resolver before the name existed made Windows and the router
remember that it does not exist, and they kept answering ENOTFOUND for a minute after
Cloudflare's own resolver (1.1.1.1) knew it — 60 s here, four runs. The check now asks
Cloudflare's resolver and connects to that IP itself, falling back to the system's where 1.1.1.1
cannot be reached. Measured over four runs: open after 7.4–8.1 s rather than 35–37 s; the third
step about 2 s; and the host's own machine, whose resolver is no longer asked early, reaches the
link at once.

## 15i. v0.9.22 (2026-10-28)

Since v0.9.21: the desktop app's Share a link online shows its steps, the seconds waited, a bar
and the address on its way, and opens in about 8 s rather than 36, its check asking Cloudflare's
resolver rather than the system's (15h). The game itself is unchanged: protocol 33 and recording
format 4 as before, so v0.9.21 and v0.9.22 play together.

## 15j. The menus reviewed, and the user's answers built (2026-10-28)

A review of every menu window from screenshots of the dev client (the menu, Options, How to
play, the looks' gallery, the Credits, the lobby at three and eight seats, the new tournament, a
tournament's match tab, the pause menu, the menu at 1024×640) proposed eighteen changes; the
user approved most and answered the rest. Display and menus only — no rule, ruleset or protocol
changed, so v0.9.22's recordings replay.

- **Every room public** (the user's question, then their decision): the Public / Private switch
  beside Single match is gone. Private kept a room out of the open games only; a room leaves
  that list anyway once its match starts or it is full, so nobody joins a match under way, and
  playing alone works as before. `&private=1` keeps one unlisted for tests.
- **The looks as cards to click**, the arrows stepping in place taken out (the user's: everybody
  clicked the picture, and the menu had too many controls): each card one button, its picture,
  its name and a Change chip in the accent, lifted on hover.
- **The name a placeholder**, so the default no longer reads as a name somebody typed.
- **Without a server** the open games' section stays in its place and says so, the room code
  and Join disabled rather than hidden; the menu's left panel no longer ends in empty space.
- **Small windows**: the menus centred above the corner's buttons (they ran into Sound and Full
  screen at 1024×640), the lobby's minimum height to match, and the look's corner piece only
  above 1240px wide, where it no longer lies over the looks' panel.
- **One settings column for Options and the pause menu** (`settingsRows.ts`): the pause menu's
  had been smaller, dimmer and in another order. Its own Sound button is gone (the corner's is
  beside it); each volume has a speaker silencing it and bringing its level back (full where it
  was dragged to nothing, `speakerToggle`) and its percentage while the pointer is on the row or
  the slider is dragged. Leave match is in the warning colour from the start.
- **The lobby**: "Sit here" / "Swap with Bo" buttons in place of the list of names that looked
  like a choice of bot, with several who could move a small list behind "Seat…" or "Swap…"; the
  map's seed never shown (the user's), a die for a new map in its corner; the level pips gone,
  the stepper alone (the user's), in the new tournament's teammates too; the numbers on the map
  where they cover no castle (`labelSpots`: of an island's tiles, the fewest castles covered, then
  the nearest its middle — none covered at every table tested); the host's tag readable, and at a
  tournament's table "you" only on the team's heading.
- **The new tournament's ranges** read "2 to 4": the dash between two steppers had read as a
  third minus. Its left column stays as it is (the user's: one panel format, not information
  shown under some conditions).
- **The gallery**: a picture still being made shows its place with a light passing over it, and
  the last row fades while there are more below.
- **The Credits** in four folded groups — the music, the styles' music, the sound effects, the
  typefaces — each style's track named for its style, the panel one height whatever is open.
- **Motion**, none under reduced motion: the main button pressed in, seats the table gains
  sliding in (`addedSeats`), and a setting another changed glowing a moment (`nudgedSettings`:
  a team size of two took the odd player counts away unseen).
- **`tools/screenshots.sh`** waits for the loading screen to end (`#app > *`) before each
  scene's wait: shot side by side, its menu and lobby scenes had caught only the loading screen.

Kept as they were (the user's): a new look at every window. The end screen is to be reviewed in
a session of its own. Tested by the user in play and approved, 2026-10-28.

## 15k. The end screen in the menus' look (2026-10-28)

Reviewed from five-round matches played to the summary — three players, teams of two and eight
players in Minimal, Night, Parchment and Cyberpunk, a person's seat knocked out on the way, and
1024×640 — against the menus' new look (15j and before). Every suggestion was approved by the
user and built; screenshots before and after were shown for comparison.

- **Fixed**: Pause stood on the end screen, its hidden attribute overruled by `#pause`'s own
  display (the corner's buttons now hide as their switches say); and at 1024×640 the summary ran
  under the HUD's bar and the corner's buttons. It now sits between them, scrolling inside if it
  must, and a low window (under 760px) tightens it so it fits whole at 640.
- **The headline** in the look's lettering and accent, as the menus' headings; under it, for a
  viewer who did not win, their place ("Your place: 3 of 3", their team's in a team match;
  `yourPlace`).
- **The standings**: headings right-aligned over their figures and explained on hover; the
  winner crowned and edged in the accent (none at a draw); your row without the underline that
  read as a link; out as a tag; a team's members on a line under its name; lives as the roster's
  pips (`lifePips`, now shared with the HUD).
- **Award cards** with an icon each (`AWARD_ICONS`, fourteen line drawings), in one row.
- **The chart** with a scale — nought, half and the top score, every round numbered — a plain
  caption, and a line down the round under the pointer with everyone's score there.
- **The buttons** in the menus' tiers: Rematch (or a tournament's way on) filled with its icon,
  Back to menu quiet beside it, or a plain button alone; and **Show the board**, quiet, folding
  the summary to a bar with the headline and Show the summary, to look at the final map. It
  first stood beside the headline, which it crowded, and moved into the row of buttons.
- **The score bar** faded back while the summary is up, in full view again with the board.
- **Arriving**: the points counting up from nought (`countUp`, as the island banners count), the
  award cards turning in one after another and the chart's lines drawn left to right, once the
  fireworks have had the screen; none of it under reduced motion.

The user's question after the first screenshots: the buttons were out of sight in matches with
many players. Measured over four tables at four window sizes, the summary had run past its
space wherever its content was taller — at six players and more below 1280×720, at eight even at
1400×900 (830px of content in 762) — and scrolled with its buttons below the fold. The buttons
are now pinned to the panel's foot, what does not fit scrolling above them and fading out under
them; and a table of more than five rows is set tighter (rows, the chart 27rem), so eight
players fit 1400×900 whole (756px). Measured again: the buttons in view at every table and
size; the summary whole from 1400×900 up at every table, and at 1280×720 up to four rows and for
teams of two; below that the middle scrolls.

Not reached by a scripted match, and so not looked at: a tournament match's end with its way
on, and a person's Rematch in a match opened from the lobby.

## 15l. v0.9.23 (2026-10-28)

Since v0.9.22: the menus reviewed (15j) — every room public, the looks as cards to click, one
settings column for Options and the pause menu with a speaker on each volume, Sit here in the
lobby, no seed or level pips, the map's numbers clear of castles, the Credits folded, small
motions — and the end screen in the menus' look (15k): your own place, the winner crowned, award
icons, a chart with a scale and each round's scores on hover, the menus' button tiers pinned in
view, Show the board, the points counting up, and Pause gone from it. Display and menus only:
protocol 33 and recording format 4 as before, so v0.9.22 and v0.9.23 play together and
recordings replay.

## 15m. A demo behind the menu, and a leak it found (2026-10-29)

The user's design, an attract mode as arcade cabinets had: dropped once as too much work (11w),
cheap now that a match can be watched, its bots think in a worker and the looks rotate. Their
answers to the questions asked before building:

- **Starting**: after **30 s** of the bare menu untouched — no Options, How to play, Credits or
  gallery over it, the window in front; a mouse move, click, wheel or key starts the clock
  afresh — or from the corner's **Demo** button, beside Sound and Full screen, shown on the bare
  menu only. `?demo=1` goes straight in, for looking at it.
- **The tables**: three or four free-for-all, or two against two, alike in chance; special
  towers on or off by a coin, each bot drawing its own from the seed; every bot **Level 5**;
  **five rounds**; the looks as the menu has them. Rolled by the page (`Math.random`), nothing
  of it simulated; a match's table named in a caption as it starts (the user's choice).
- **Like a screensaver**: the menu's music plays on, so the way back is instant, and **no
  sounds** — the match's `MatchAudio` is not made at all; no Pause, no summary (`EndScreen.disable`);
  the HUD's bar kept for now, the user to judge it in play; held still while the window is
  away, going on as it returns. The winners' camera shot for 6 s, then black and the next table,
  without end. **Never recorded**: `recordings/` is the user's tuning data.
- **Leaving**: a left click anywhere but the corner's buttons, or Esc, fades to black and back
  to the menu in a new look, in about half a second. A right click, the wheel or a move does
  nothing. Leaving while a match is still being made waits for it, then takes it down.

`demo.ts` (the page) and `demoTable.ts` (the table, its caption and the idle clock, tested); the
timings in `art.demo`.

Checked in a scripted browser: the button shown on the bare menu and hidden over Options and in
the demo; the demo starting after 30.0 s; Sound switching without leaving; a move and a right
click staying; a left click, Esc, and a click during "Preparing the board" each back at the menu
with nothing left behind (no stage, fade, strip or `in-match`); no errors.

**The leak.** Left running at `&speed=10`, the JS heap after a forced collection grew by some
11 MB a match — 39 MB to 216 MB over fifteen matches — while the page's nodes, listeners and
canvases stayed flat. Heap snapshots put it on about 7,300 Pixi `Sprite`s a match, and the
shortest path from the roots ran through `stamps.ts`'s module-level `live` set: every `Stamps`
registered itself there for `retire` (15a, v0.9.19) and left only in `destroy()`, which most
styles never call, letting stamps go with their look — so each held its container, and through
its render group the whole stage of every match since the page opened, and presumably of every
look thrown away mid-match. Not the demo's: any player's second match onward carried the last.
The set now holds `WeakRef`s, a `FinalizationRegistry` forgetting a stamp collected without
being destroyed. Measured again over the same fourteen minutes: 38 MB at the start, then
between 47 and 59 MB through twenty-six matches, with no trend; no errors.

## 15n. v0.9.24 (2026-10-29)

Since v0.9.23: the demo behind the menu (15m) — after 30 s of the bare menu untouched or from
the corner's Demo button, level-5 bots play five-round tables of three or four, or two against
two, towers on or off, under the menu's music without sounds, until a left click or Esc — and
the leak it found fixed: every `Stamps` had held the whole stage of every match since the page
opened, some 11 MB a match, since v0.9.19. Client only: protocol 33 and recording format 4 as
before, so v0.9.23 and v0.9.24 play together and recordings replay.

**After v0.9.24** (2026-10-29): the user tried the demo — the fades and the caption good — and
had the top bar taken out: without it the demo reads as a screensaver, not a game whose scores
are kept. In a demo the page carries `demo`, which hides the bar and the time bar under it, and
the board takes the whole window (no inset for the bar); island banners, team tags and the
announcements stay.

## 15o. v0.9.25, and a screensaver weighed and dropped (2026-10-29)

Since v0.9.24: the demo without its score bar and time bar, the board the whole window (15n).
Client only: protocol 33 and recording format 4 as before.

**A Windows screensaver made of the demo** — the user's question, Windows only, to start as
fast as possible, silent, and behave as screensavers do (`/s`, `/c`, `/p`; any input quits;
the cursor hidden) — was weighed and **dropped by the user**. The behaviour was all within
reach; the size was not, by trimming. The portable Windows build measured 414 MB unpacked
(136–143 MB as the download): Electron's Chromium about 305 MB, its 55 interface languages
49 MB, its licence text 20 MB, the WebGPU shader compiler 27 MB, our audio 42 MB, our client
3 MB. Leaving out the audio, the other languages and the WebGPU compiler would bring the
download only to some 85–95 MB, Electron's floor; and the portable file unpacks itself at every
start, several seconds, so a screensaver would have to be installed instead. The small way
would have been a host of its own over Windows' WebView2, some 4–6 MB and quicker to start, at
the cost of a second program to keep beside the desktop app. Not to be proposed again unless
the user asks.

## 15p. The Subwoofer, the ninth tower (2026-10-30)

The user's design, discussed before building (SPECIAL_TOWERS.md §2.9): the last special tower, the
one no click fires. Its cooldown starts with each combat phase, so it is never ready at its
start, and each time it runs out the tower sends a wave in one of the four cardinal directions,
towards the nearest enemy wall — the nearest lane deciding, ties by the next lanes, then north,
east, south, west; with no enemy wall on any lane it stays silent. Each lane travels on its own,
20 tiles a second, and clears the first wall it reaches; a lane whose wall another shot took runs
off the map; a wave sent late lands in the intermission, which waits for it (the user's). No range
limit, no chance, lulled as a tower with its cooldown paused. Names weighed: Shockwave, Tsunami, the
Jericho Horn, a Foghorn; the Subwoofer the user's.

In the sim (`subwoofer.ts`): `aimWave` and `waveLanes`, pure, the waves a list in the match
(`state.waves`), a lane's front from its launch tick, a gun's next wave its `waveTick`, set as combat
begins and gone as it ends; both hashed only while there are any, so a match without them hashes as
before, hash version 4 and recording format 4 standing; the snapshot carries them, protocol 34. No
barrel (`barrelsOf` 0), so `findReadyCannon`, the reload rings and the bots' ready guns pass it over;
`inFlight` for "anything still in the air", which the intermission, the bots' planning and the
looks' priming now ask. Bots site it where its lanes meet the most enemy wall, three deep a lane,
the nearest first. In the client: a loudspeaker emblem, its cooldown a ring round its badge, a wave
as arcs bowed forward down each lane in its owner's colour round a white core, a blast where a lane
clears a wall; the styles that draw a gun's reload draw it ready (`looksLoaded`); the tower menu's
preview, How to play, and its texts. The user's `tower_subwoofer.mp3` as it fires, once a tick
however many fire and not again within a second — towers bought alike fire together, the sound is
1.5 s long, and the user asked that it not get messy.

**Balanced at Level 5**, 96 matches a pairing (±5). The cooldown, the planned lever, did not move
it: the wave two wide (the tower's own width), from 2 waves a barrage to 7 the cost-2 variant stayed
at 45–50% against no tower, the cost-3 never above it head to head (table in SPECIAL_TOWERS.md §5
SW). Replayed, there were targets enough — 92–94% of the possible waves sent at the start, 93–95%
of lanes hitting — and faster waves cleared 25–40% more walls without winning more: the nearest walls
on two fixed rows are patched in the next build. The user chose to widen it rather than rule which
walls it may hit: **four lanes**, one more either side, gave **49 / 55** against no tower and **46**
head to head at the user's 4 s / 3 s, kept. The user's question whether a two-player table hides
rivals off its lines: `towerSoak.ts` now plays N-player tables (`--players`), the variant in one
seat against the other in the rest, each seat in turn. At four players, 192 matches (±3–4), against a
fair 25%: two wide 27 / 40, four wide **46 / 54**. No other tower had been soaked at four, so the
Laser Tower was, the same tables, as a reference: **38 / 55**. At cost 3 the two are alike, at cost
2 the Subwoofer 8 points above, within about one and a half standard errors: four players lift a
balanced tower to twice its share too, and the Subwoofer was kept as it is.

## 15q. Every tower against every other, and the Subwoofer aimed (2026-10-30)

With all nine towers built, the user planned a longer balance session; two of its four runs were
made, on one commit, Level 5, two-player tables, 96 matches a pairing (±5), the same seeds
throughout (SPECIAL_TOWERS.md §5 BS): every variant against no tower, and every variant against
every other at its cost — 90 pairings, 8,640 matches. The team runs (2v2 against none, and tower
against tower with a cost-2 and a cost-3 member a team) wait for a team mode in `towerSoak.ts`.
Run as background tasks, which a harness stops at two hours: a soak's task stopped leaves the soak
running, but its workers can no longer start (Windows' 0xC0000142, no console), so a long run is
split into tasks under two hours, the tool resuming where it stopped.

Against no tower every variant was inside the goal or at its edge, as its own soak had left it.
Against each other the spread was wider: Architect 2 at 61 on average and Lightning 3 at 64 on top,
the Subwoofer and the Frost Cannon at the bottom of both costs (41–44). The user's choice, tower by
tower: **Architect 2's gun slower**, a flight factor of 2 — a reach without the ring's corners, which
are what a breach takes, and a cap on walls rebuilt, a rule not seen, were dropped, the slower gun
asked for again despite the debuff once declined (13zl); **Lightning 3's miss chance 0.67**; **the
Frost Cannon faster**, 0.85 at both costs, and cost 3's freeze through the overtime (cleaner, and
measured before at about the same strength); and **the Subwoofer aimed**: the click sets a direction
as the Laser's does, at any angle, and a wave 2 (cost 2) or 3 (cost 3) lanes wide, a tile apart,
travels through it, each lane clearing the first wall it reaches; its reload the flight to the
nearest of those walls. The lanes are exact rays, the Laser's walk made a shared `walkRay`, and a
lane's progress is measured along the line's longer axis, so no square root enters the sim. The
first Subwoofer's cooldown, its ring, its cardinal aim and its bots' siting were taken out; the
waves and their sound kept, the sound now not again within half a second.

Measured again, each changed variant against no tower and against every other at its cost:
Subwoofer 3 at a cannon's reload went to the top (60, 73 against the Allerdickste); at a flight
factor of 1.15 it came to 48. **Every tower now averages 44–56 against the others at its cost**
(table in SPECIAL_TOWERS.md §5 BS). Against no tower: Architect 2 64, Lightning 3 74, Frost 2 58,
Frost 3 74, the Subwoofer 61 / 67 — Lightning 3 and Frost 3 at the goal's edge, within the noise of
their old 69 and 70.

## 15r. The towers' emblems by the cursor (2026-10-30)

The user's report from the tests: the impact towers' reload, a second ring inside the guns' one
on the aiming cursor, was always confusing. Weighed: the tower's emblem beside the cursor,
filling; showing only that a tower is ready; a bar under the reticle; a pip for each tower. Kept,
the user's: **the emblem**, below and right of the reticle, clear of its arms — a dark disc
filling from the bottom in amber as the tower reloads, a glass rather than a ring, lit amber whole
with its emblem dark while it is ready, greyed while a lullaby has it asleep (`towerBadges` in
`controls.ts`, drawn by the shared fire reticle, so in every style). A new setting, **Tower
emblems**, in Options and the pause menu: Next, the one ready soonest (the default), or All, side
by side, three at most (`towerBadgesSetting.ts`, read every frame, so kept in memory). A tower
that will not be ready before the barrage ends shows none — the Allerdickste Bertha once fired,
the user's case, and any tower whose shot lands after the clock. No ready sound (the user's). The
ready glow and each kind's own sign stay; the Subwoofer, aimed since the morning, has the Laser's
sign, a faint line a lane through the cursor, and the shared glow. Checked in screenshots, ready
and reloading, Next and All.

## 15s. v0.9.26 (2026-10-30)

Since v0.9.25: the ninth and last special tower, the Subwoofer, a wave 2 or 3 walls wide aimed as
the Laser is (15p, reworked in 15q); every tower evened out against the others at its cost,
44-56% — Architect 2's gun slower, Lightning 3's miss chance 0.67, the Frost Cannon faster and
cost 3's freeze through the overtime, Subwoofer 3 at 1.15 (15q); and the towers' emblems by the
cursor in place of a second reload ring, with the Tower emblems setting (15r). Protocol 34, the
Subwoofer's variants, ruleset key and waves in the snapshot: a v0.9.25 page cannot join a v0.9.26
room. Recording format 4 as before. For the users' test: the Subwoofer, the changed towers and the
emblems.

## 15t. The towers' play-test, and Show the board pulled out (2026-10-30)

The user's play-test of v0.9.26: the Subwoofer and the evened-out towers great, the emblems by the
cursor working well. The online functions are for a session with the real server, to be
scheduled. One report: the end screen's **Show the board** showed only the winners' islands, the
camera still pushed in on them. Now the camera pulls out to the whole map while the board is shown
and pushes in again as the summary comes back, eased over `art.camera.peekMs` (700 ms) either way
from wherever the push has got to (`peek` in `winnerShot`, `peekTowards`, `EndScreen.peeking`).
Under reduced motion the camera never pushes in, so there was nothing to pull out.

## 15u. v0.9.27 (2026-10-30)

Since v0.9.26: the end screen's Show the board pulls the camera out to the whole map and back in
with the summary (15t). The special towers are finished: play-tested by the user, and the team
soaks planned in SPECIAL_TOWERS.md §5 BS dropped (the user's, 2026-10-30) — nothing of item 2 is
open. Protocol 34 and recording format 4 as before: a v0.9.26 page can join a v0.9.27 room.

## 15v. The Frost Cannon's and the Subwoofer's signs on the cursor (2026-10-30)

The user's question after v0.9.27: do all impact towers have an effect of their own round the
cursor while ready? Four did — the Berthas' flames, the Lightning's crackle, the Lullaby's Zs —
while the Laser, the Frost Cannon and the Subwoofer wore the shared amber glow, the Laser and the
Subwoofer with their aiming lines. The user's choices: for the **Frost Cannon** snowflakes, now a
ring of frost round the cursor with six snowflakes drifting round it, each turning on its own
(`drawFrostFlakes`, Christmas's `drawSnowflake`); for the **Subwoofer** rings of sound pulsing out
from the cursor (`drawBassRings`), and in place of a laser's line a lane, which did not fit, **the
band its wave will sweep** — one shape from the tower through the cursor to the board's edge, as
wide as its lanes together, its ends cut square to the axis the lanes are spaced along, as
`waveRays` sends them (`drawSubwoofer`). The shared glow is now the Laser's alone. Under reduced
motion the flakes and rings stand still. Checked in screenshots, Minimal and Christmas, over either
island.

## 15w. v0.9.28 (2026-10-30)

Since v0.9.27: the Frost Cannon's snowflakes and the Subwoofer's pulsing rings and the band its
wave will sweep on the aiming cursor, the shared glow now the Laser's alone (15v). Protocol 34 and
recording format 4 as before: a v0.9.26 or v0.9.27 page can join a v0.9.28 room.

## 15x. Walls and the piece in hand readable in every look (2026-11-01)

The testers' feedback: in some looks the borders of wall pieces were hard to see against the
ground in the build phase, Halloween above all (the user's view too). Every style was shot in the
build phase — three players, seed 7, round 3, a piece in hand over the person's island — and each
island compared at twice the size. Sixteen styles read well; they share a dark outline round the
wall and an owner's colour clearly lighter or darker than the ground, not only a different hue.

- **Halloween**, the worst: the crypt stone, rock with 38% of the owner's colour, was as bright as
  the dusk land (luminance contrast 1.10:1 for red walls, 1.54:1 for blue), its dark rim lost on
  the dusky ground and the thin glowing seams the only sign of a wall; the piece in hand, the
  owner's light at 0.35, measured 1.10:1, a thin pale outline its only edge. The user's choice:
  walls stay dark stone, with a glowing rim. Now `STONE_CAST` 0.55 and the stone sunk 15% towards
  the shadow (`STONE_SHADE`), the seams wider and their halo 0.26 → 0.4, and the wall's outline
  glowing in the owner's light over the ink, a soft halo spilling onto the land. A first try (the
  halo 0.32 of a tile at 0.3, the line 0.12, the stone sunk 30%) read as hollow neon tubes, the
  stone barely seen; toned down to 0.22 at 0.22 and 0.09. At eight players the violet owner's
  walls, which had sunk into the dusk, now read as clearly as the rest.
- **The piece in hand**: one helper, `strokePieceEdge` in `walls.ts`, a dark line under a light
  one, so an edge shows on light ground and dark alike. Halloween's piece filled at 0.6 and edged
  so; Pixel and Night's piece no longer one green pixel round it, its sprites at 0.9; Sakura's
  wash 0.35 → 0.6, its paper line inside the ink opaque and wider; Noir's ink edge, black on its
  night cobbles with paper on every other side, now paper all round over the ink, the fill 0.7;
  Stained glass and Toy bricks, a see-through wall with no edge at all, now edged in the UI's ink
  over shadow. Pieces that do not fit keep their own forms.
- **Blueprint**: an owner of the paper's own hue, already washed pale (`colour`), was still pale
  blue hatching on blue paper. In proportion to its hue's nearness (`hueNearness`, as Halloween's
  violet), its tops fill more strongly (0.45 → up to 0.85) and its outline is chalked white over a
  dark edge; the other owners look as they did.

Left as they were: Pixel's placed walls (2.3:1 on the grass, readable), Pirates' slate-blue
stockade (readable, a matter of taste). Before and after compared in screenshots, the same
scenes, and Halloween and Blueprint at eight players.

## 15y. v0.9.29 (2026-11-01)

Since v0.9.28: walls and the piece in hand readable in every look — Halloween's crypt walls with a
rim glowing in the owner's light, Blueprint's walls of the paper's own hue chalked round, and the
piece in hand edged dark under light in seven styles (15x). Protocol 34 and recording format 4 as
before: a v0.9.28 page can join a v0.9.29 room.

## 15z. Hessian (2026-11-01)

The user's wish, as a joke: the game in Hessian, the user's own dialect — southern Hessian, as
the comedy group Badesalz speak it. A third language like the others, a normal third button
**Hessisch** in Options and the pause menu (the user's choice), its texts in
`config/locale/hes.json`, written from the German file: medium thickness — clearly Hessian
(_isch_, _net_, _kaa_, _uff_, _iwwer_, _parat_, _fott_, _Lewe_, _Burch_, _Weg vom Fenster_,
_Allmächd!_ among Noir's sound words) but easy to read — with thick alternatives, a sound shift
everywhere (_Dorm_, _Kanoone_, _Schbiel_, _Bunkde_, _Deem_, _Dunier_) or a phrase each (_Druff!_,
_Mach hinne!_), for the user to choose from a review sheet. The user chose two shifts, _Schbiel_
and _Dunier_, applied over every Hessian text, and seven phrases: _Druff!_ for the call to fire,
_Ei, du host gewonne, gell?_, _Abhaue_ for leaving the lobby, _Uff geht's_ for Play and
_Duniersieg! Ei, des gibt's doch net!_. The disclaimer stays in German, as
do the licence line, "Inspiriert von Ataris Rampart", the desktop window's fan note and the
ordinal (the user's choice); the Windows menu path in the firewall messages as Windows writes it.
Written in the spirit of Badesalz, never quoting them.

Hessian has no language code, so `hes` inside the game, never sent anywhere; no browser asks for
it, so it is only ever chosen. To the browser it is German (`PAGE_LANGS` in `languages.ts`): the
page's `lang` is `de`, so uppercase writes ß as SS and a screen reader reads in a German voice,
and `Intl` counts, lists and writes numbers as `de-DE`. The desktop window carries its texts as
every language must, though it follows the system's language and so never shows them. The
German screen tests run in Hessian too (`german.test.ts`). Checked in screenshots with
`&lang=hes` — the menu, Options, How to play, the lobby, a tournament, the HUD, the tower hint and
the end screen: nothing overflows; "Dunier weiderschbiele" takes two lines in the menu's button.

## 15za. v0.9.30 (2026-11-01)

Since v0.9.29: Hessian, a third language — southern Hessian after Badesalz, a normal button
beside English and Deutsch, its disclaimer German (15z). Protocol 34 and recording format 4 as
before: a v0.9.29 page can join a v0.9.30 room, each player in their own language.

## 15zb. The server's robustness, PR1 (2026-11-01)

The first package of PLAN §11 item 7, from a review of the whole project that day, triaged with
the user. Server only, no protocol change:

- **A heartbeat** (`reconnect.heartbeatMs`, 5000): every socket is pinged, and one that has
  answered nothing since the last ping — no pong, no message — is terminated, so its seat goes
  to a bot after the usual `botTakeoverDelayMs`. A half-open connection (Wi-Fi gone, a laptop
  asleep) had been noticed only when TCP gave up, minutes in which the match waited for it. The
  client's own pings every 2 s were answered and never watched. A browser answers a ping below
  the page's JavaScript, so a page in the background is not dropped.
- **`maxPayload`** on the `WebSocketServer`, three times the larger of the two character limits
  (a character is at most three bytes in UTF-8): `ws` had taken a frame of up to 100 MiB whole
  before the size was checked. Such a frame now closes the socket with 1009.
- **Recordings written without blocking**: a room's lines gathered and appended by
  `fs/promises.appendFile`, one append at a time per match and no file held open between them,
  where `appendFileSync` had run on the rooms' tick. A browser's upload stays synchronous — a
  request's few lines. A stop waits for the last appends (`RecordingStore.flushed`). Two caps,
  `recordings.maxFileBytes` (8 MiB; the user's largest recording is 257 KB) and
  `maxTotalBytes` (1 GiB): a file stops growing at the first, and past the second no new
  recording is begun, each said once in the log. **Nothing is ever deleted to make room** — the
  folder is the user's tuning data.
- **The build's hash-named files kept for good**: `/assets/<name>-<8-char hash>.<ext>` is sent
  `public, max-age=31536000, immutable` (`cacheControl`); everything else `no-cache` with its
  `ETag` as in 14b, and the page that answers a missing asset never under that asset's name.
  Some sixteen requests a load no longer asked again.

Checked against the real server and the built client (the headers by `curl`), and by tests: a
socket told not to answer pings dropped within a second at a 50 ms heartbeat while one that
answers stays, a 4 MiB frame refused with 1009, both caps, and the cache headers.

## 15zc. The connection in the match, PR2 (2026-11-01)

The second package of PLAN §11 item 7. Client only: the server already handed a seat back to
anyone joining with its token (`Room.join`), with a fresh snapshot, but the page did so only
after a reload. No protocol change.

- **A dropped socket rejoins by itself** (`ServerConnection`): through a match and its summary
  (`rejoinWhile` — the room's `started`, as the room last said), a socket that closes without
  being closed here is opened again after `art.hud.network.reconnectDelaysMs` (0.5, 1, 2, 4,
  then every 5 s), joining with the seat's token, for `reconnectTries` (15) tries, about a
  minute; the listeners stay the same, so the match sees only a welcome and a snapshot arrive.
  A rejoin refused (the room gone) ends the trying at once and is not passed on, which the
  lobby would have shown as an error over the match. In a lobby a drop is the end — a seat left
  there is gone — and the menu says so (`connection.lobbyLost`), where the page had sat still.
  Nothing is sent while reconnecting.
- **Shown** (`connectionNotice.ts`): over the board while it is down, "Connection lost" and that
  a bot plays meanwhile, with the preparing screen's three blocks; once given up, the way back
  to the menu. Never over the summary. The badge says Reconnecting… or Connection lost. Before,
  the board froze under "Online · 30 ms".
- **Out of sync mended the same way**: a hash mismatch rejoins for the server's board, the page
  held still meanwhile, up to `resyncLimit` (3) times a match; past that "Out of sync" stays.
  A snapshot replacing a board on screen tells the match screen to draw everything from the new
  one (`takeResynced`), since the board is redrawn only on events.
- **A person away marked on their score card**, AWAY in the corner and the edge dashed, from
  the room's `seats[].connected`, shown till now only in the lobby.
- And the **badge moved into the corner's row** after Pause: placed at a fixed 10.6rem since
  before Full screen joined the row (UP2), it lay over Full screen and Pause, in German by half
  a button.

Checked with two pages on the real server (Playwright, a host and a guest in a room's match): a
socket closed under the guest showed the notice and the badge, rejoined within a second, the
host's card said AWAY meanwhile, and no desync followed; with every rejoin refused the notice
gave up after 56–62 s and its button brought the menu. The recording of that match replayed
exact. Tests: the connection against a fake socket (rejoin, its waits, giving up, a refused
rejoin, a close made here never reopened), a desync rejoined and held still until the snapshot
and its limit, the notice and the badge's words.

## 15zd. Shots heard where they land, PR3 (2026-11-01)

The third package of PLAN §11 item 7, the user's choice from the review: panning a cool idea to
try, pitch variation worth a try, and every shot at one volume.

- **Panned by place**: every cannon's shot by its gun's column, every impact by where it lands,
  the Lightning and Laser Towers by their tower, a Subwoofer's wave by its lanes' start and a
  freeze by its tile — across the board's width, at equal power through a `StereoPannerNode`
  per sound, so a shot is as loud at the edge as in the middle. How far the board's edges go is
  the manifest's `panWidth`, 0.7: a sound never quite in one ear. Every gain unchanged, the
  player's and the rivals' alike. `MatchAudio.pan`; the board is seen whole, so its columns are
  the screen's.
- **Pitch varied a little**: `jitter` on a cue in the manifest, each play's speed off by up to
  that fraction at random — 4% on the cannon's fire and the impact, so a barrage of one sample
  is less a machine's. The page's own roll; no sound is part of the simulation.

Checked in a watched four-player match: 48 sounds panned in 25 s, from −0.41 to 0.41, since the
islands stand short of the board's edges; no errors. Heard by the user and approved as it is, the width and the pitch both (2026-11-01).

## 15ze. Feedback in the match, PR4 (2026-11-01)

The fourth package of PLAN §11 item 7. Display only; no sim or protocol change.

- **The piece in hand shakes where it does not fit, in every style**: seven styles shook it
  (Pirates, Anime, Wild West, Stadium, Mythos, Cartoon, Noir), the other sixteen only turned it
  red. `GhostMotion.shaken` gives the view the piece is drawn in, side to side by 5% of a tile,
  rounded to Pixel's own pixel there (and so Medieval's), still under Reduced motion; every style
  without its own shake draws its piece through it, and Anime and the Wild West, which shook only
  the fill by the same formula, now shake the whole piece. Pirates, Noir, Mythos, Stadium and
  Cartoon keep their own, a rope, a hatch, a chalk line, a wagging head.
- **A life spent marked on its pip**: the first hollow pip (or the count, past five) red and
  swelling back to size over 1.6 s as the life goes (`lifePips`' `justSpent`), held still under
  Reduced motion; and **the timer pops** at each second of the countdown, as its tick is heard.
- **The life-lost banner says why**: "No castle sealed", in italics on a line of its own
  (`BannerText.reason`).
- **Where it leaked**: as the player's own round is lost, the empty tiles of the tightest wall
  that would have sealed a castle — the bots' `cheapestPlanFor`, the statistics' `repairLeft` —
  framed in the UI's ink and pulsing while the banner holds (`leak.ts`, `drawLeaks` in every
  style's `drawBuildHints`), on the board as last drawn, before the wipe.
- **Hover texts** at 13 px rather than 12, shown on a keyboard's focus too, and opening below
  what they explain within 96 px of the window's top (`data-tip-below`, set as the pointer
  arrives).

Checked on the dev server: an idle seat's life lost showed the banner's reason, the marked pip
and its leak framed; a piece over a wall moved between frames in Minimal, Pixel and Stained
glass. Approved by the user as it is, the leak's frames partly under the banner included
(2026-11-01).

## 15zf. The styles loaded when needed, PR5 (2026-11-01)

The last package of PLAN §11 item 7. `render/scene.ts` imported all 24 styles, so the client
was one 1.58 MB file (468 KB gzipped) that every page fetched and parsed before its menu, for
the two or three styles a menu shows. Now each style is a module of its own, fetched the first
time it is asked for (`STYLE_MODULES`, `loadStyle`), and `createTheme` is async: the match
screen awaits a look's module before making it (its random looks in the pause after a
resolution, as before), as do the pictures, the gallery, the tower menu's preview and the dev
sheets. Night comes from Pixel's module.

Measured on the real server, fetched up to the menu and four seconds after: **1,987 KB of
JavaScript before, 1,361 KB after** (−32%), the menu fetching Minimal's and Pixel's modules
(8 and 54 KB); the main file 1,576 → 387 KB, each style 8–54 KB. The server sends files
uncompressed, so a guest on a home connection is spared the whole 626 KB. The menu's time on
this machine, 1.0–1.5 s, did not move measurably.

**Pixi registers some render pipes as their class is first imported** — `Text`, `BitmapText`,
`HTMLText`, `TilingSprite` and `NineSliceSprite` each import their `init` — and a renderer made
before has no pipe for them. Fetched late, Anime, Blueprint, Parchment, Noir and the Wild West
brought `Text` after the match's renderer was made, and its first text threw in
`updateRenderable` (two watched matches with Random looks in three). `scene.ts` imports
`pixi.js/text` up front; six further runs, Blueprint, Anime, Noir and the Wild West among the
styles fetched mid-match, were clean, as were three on the old build. Checked too: the icon
sheet (every module, 1,152 pictures), the gallery's 25 pictures and its live previews, and the
tower menu's preview in Noir.

## 15zg. v0.9.31 (2026-11-01)

Since v0.9.30, the polish before the first feature-ready version (PLAN §11 item 7), its five
packages: the server's robustness — a heartbeat, a limit on a frame, recordings appended without
blocking and capped, the build's hashed files kept for good (15zb); the connection in the match —
a dropped page rejoining its seat by itself, a notice over the board, a desync mended by
rejoining, a dropped person marked AWAY, the badge in the corner's row (15zc); shots heard where
they land, and their pitch varied a little (15zd); the bad piece shaking in every style, a spent
life's pip marked, the reason and the leak shown as a life goes, larger hover texts (15ze); and
the styles loaded when needed, 32% less script before the menu (15zf). Protocol 34 and recording
format 4 as before: a v0.9.30 page can join a v0.9.31 room, though only a v0.9.31 page rejoins by
itself.

## 15zh. Bollfort: the game renamed again (2026-11-03)

Package N of the Steam release (STEAM.md §9.1, where the search is recorded in full). Another
game called BOLLWERK, by a new studio of that name, is announced for 2027, and TMview lists five
live marks of the word in the games' classes 9 and 41 (in Germany, Switzerland and Austria; none
of the two in class 9 names computer games, none is the studio's). The search of October (11zw)
had looked for games of the name, not at the registers. A subtitle was set aside, since a work
title is compared by its main word, and the game was renamed everywhere, with the user.

**The name.** Weighed with the user: German fortification words (Trutzburg, Ringwall), plays on
the build phase's pieces (Flickwerk, Klotzwerk, Brixade — the user's, which sounds as _Brickade_,
a brick-breaker on Steam), Latin (Vallum), and the user's shortlist Wallwerk, Wallfort, Blockwerk
and Blockfort, each sharing its name with a business or, Blockfort, standing beside _Block
Fortress 2_ on Steam. **Bollfort**, the user's, was free in every place looked: no mark in TMview
(nor Bolfort, Boll Fort), nothing on the web, Steam, SteamDB or itch.io, its domains unregistered.
Its one risk, nearness to BOLLWERK, judged low. No domains registered and no mark filed, the
user's choice. Nothing built on Tetris's name.

**Renamed everywhere**, as in 11zw and again with **no migration**, since only internal testers
have the game: `@bollfort/*`, `BOLLFORT_COMMIT` and the other variables, `window.bollfort`, the
browser's `bollfort.*` keys (a tester's settings, name, favourites, last table and a tournament in
progress are lost once), the desktop app's `appId` `io.github.thomarius.bollfort` and its files
(`Bollfort-<version>-windows.exe`, `…-linux.AppImage`), every locale's texts, the README and the
documents; this file's history keeps the old name. The title's 5x7 bitmaps (`titles.ts`), a logo
rather than a font, gained **F** (its middle bar as long as E's) and **T** (a full top bar), the
user's choice, and dropped W, E and K. The repository becomes `Thomarius/Bollfort`, renamed on
GitHub by the user; the local folder stays `RampartRemake`. The protocol, the recording format and
the rules are unchanged. It ships with the next release, not one of its own.

## 15zi. No recordings in packaged builds, R (2026-11-03)

Package R of the Steam release (STEAM.md §1): recordings are for tuning the rules against
people, not part of a release, and a player's disk is no place to gather them. `startServer`
takes `record` (the config's `recordings.enabled` by default), and the desktop app passes
`!app.isPackaged` — the GitHub builds and, later, the Steam build record nothing, and make no
folder for it; run from the repository it records into the user's folder as before, and
`npm start` on the user's own server records test sessions as it always did. The page needed
nothing: a local match's upload refused with a 404 goes quiet for the rest of the match
(`recordingUpload.ts`), one request a match.

A server test starts one by the config (the folder made, a bad upload refused by the store with
a 400) and one told not to (no folder, a 404). Checked in the packaged Windows app: an upload
answered 404, no `recordings` folder under `%APPDATA%\Bollfort`.

## 15zj. The host's Remove and Find a game, K and B (2026-11-03)

Packages K and B of the Steam release (STEAM.md §4, §5, decided with the user the same day), built
together for one protocol bump, **35**, and working outside Steam as under it.

**The kick (K).** The host's seat card for each guest has **Remove**, asking "Remove Bo?" at the
first click and removing at the second, back by itself after 4 s (`removeButton`, `showRemove`,
the armed seat kept by seat and name across the lobby's redraws). In the lobby only, a lobby
after a match included, never during one; in a tournament's room too, the teammate's seat its
team's bot again. The guest gets `removed`, goes back to the menu with "The host removed you from
this game.", and may not join that room again for its life: the room keeps the removed browser's
ID and the seat's token (`Room.refuses`), and `server.ts` answers such a join with the error
`removed`, which the page shows as the same notice. The browser's ID is a random one kept in its
storage (`bollfort.browserId`, `browserId.ts`), sent with every create and join; the tab's token
alone let a new tab back in, and an address would have shut out every guest arriving through the
tunnel. Outside Steam a deterrent, not security, as STEAM.md says; under Steam the Steam ID (S3).

**The games browser (B).** The menu's list of open games is gone for a **Find a game** button and
window (`findGames.ts`): two filters, free-for-all or teams and special towers on or off, each
also Either, remembered (`bollfort.browserFilters`); the rows with the host, the mode, the free
seats against all and the towers, refreshed every 3 s; and with none — or none through the
filters, said apart — **Host a single match**, "Public: anyone can find it here and join.", which
opens the lobby as the menu's Single match does (`filterRooms`, `gamesMarkup`, pure and tested).
The listing gains `towers` and drops `maxRounds`. The menu asks the server once as it opens, to
disable joining by code without one; its notices sit under Find a game, and a game that filled or
closed while listed reopens the window with the notice in it.

Walked through on the real server with three browsers (Playwright, two contexts and a new tab):
the empty window, Ada's room listed, the Teams filter emptying it, Bo joining, Ada's Remove asking
and removing, Bo's menu notice, and Bo's new tab refused. The Remove's hover text, cut off at the
window's edge, opens leftwards. No recording was made.

## 15zk. v0.9.32 (2026-11-03)

Since v0.9.31: the game renamed **Bollfort** everywhere (15zh), its files now
`Bollfort-<version>-windows.exe` and `…-linux.AppImage`; and PLAN §11 item 8's first packages
needing no Steam — no recordings in packaged builds (15zi), and the host's Remove and the Find a
game window (15zj). Protocol 35: a v0.9.31 page cannot join a v0.9.32 room, so every tester takes
the new build. A tester's saved settings start afresh once, under the new name.

Released ahead of the next feature package, the user's, so the releases page shows the new name:
then every older release, all 46 named Bollwerk (v0.5.0 to v0.9.31), was deleted from GitHub with
their files, the user's decision; their tags stay, as version marks in the history, which keeps
the old name as this file does.

## 15zl. The transport, T (2026-11-04)

Package T of the Steam release (STEAM.md §7.1): the wire between a page and the server made an
interface at both ends, so that S3's Steam peer-to-peer channel is one more implementation of it,
the protocol, rooms and rejoin unchanged.

**The contract**: whole messages as text, reliably and in order, or the link closes. Not chosen but
found: a commit lost leaves the page stepping its tick without its actions, a commit overtaken the
same (`NetworkMatch` takes the highest tick heard as confirmed), so the protocol has always leant on
TCP's order. A WebSocket and Steam's reliable sends keep it; an unreliable carrier would need
sequencing over it first, which nothing yet asks for.

**The page's end**: `Link` and `Dial` (`client/src/net/transport.ts`), events handed in at the dial
and never fired inside it; `ServerConnection` takes a `Dial` in place of a socket factory, the
WebSocket's being `dialWebSocket` (`webSocketLink` wraps a socket, which the old tests' fake socket
still goes through). **The server's end**: `Peer` (send, close) and `Session` (receive, closed) on a
`Gateway` (`server/src/gateway.ts`), which took over from `server.ts` everything done with a
client's messages — the rate and size limits, the protocol check, one room a connection, create,
join and its refusals, routing to the room, the encoding kept once per message. `server.ts` keeps
only what is a WebSocket's: `maxPayload`, the heartbeat, and turning a frame into text.

**The fake and the suite**: `FakeNetwork` (`client/src/net/fakeNetwork.ts`) between pages'
`ServerConnection`s and a `Gateway`, timed by `setTimeout` so fake timers run a match in a second
or two, its jitter from a seeded stream: latency, jitter that keeps the order, links cut as a
network fails, and — breaking the contract on purpose — a message dropped or held back 200 ms for
those after it to overtake. `transport.test.ts` plays whole two-round matches through it, the
people bots thinking on their own pages' boards and sending through their connections (over 20 of
their moves landing in the quick link's match). Passing is the design's: every page ends with the
server's final hash, never a resync, and its commits since its last snapshot are the server's
recording. Three tables keep the contract — a quick link, 120 ms one way with up to 150 of jitter,
and the guest's then the host's link cut mid-match, each page rejoining by itself — and two break
it, one commit with moves lost or overtaken, each caught by the next hash and mended by one rejoin.
Checked to have teeth: with the fake's order broken for one message in 97, all five fail on their
resync counts. The suite takes some 9 s.

The suite sits in the client package and reaches the server through two new subpath exports,
`@bollfort/server/gateway` and `/rooms`, a dev dependency: neither imports Node, which the
client's types do not have, so the real WebSocket server cannot be started from it and stays
covered by `server.test.ts`. A Steam transport gets its own rig in S3.

## 15zm. Native controller support, C (2026-11-04)

Package C of the Steam release (STEAM.md §8, its five parts there in detail), for every build:
a controller does what the mouse does, through the browser's Gamepad API — A the left button, B
the right, Start Esc — the user's rule amended to "mouse, or a controller through the same actions".

**C1, the match** (`gamepad.ts` pure, `pads.ts`, `padMatch.ts`): the ghost by grid positions from
the island's centre, a step at once then repeating faster with the stick's push; castles jumped to
in the direction pushed; in combat a free reticle, B held for 2.5 times the speed. `Controls`
gained `accept` and `turn`, which the mouse calls too, so both share one path. The pointer hides
while the pad is in use. Played by the user with a real pad: working very well.

**C2, the menus** (`padMenus.ts`): one focus walker for every window, nothing per window. It
focuses what the mouse could click, topmost at its centre; moves to the nearest control beyond the
edge pushed, by the boxes' gaps; changes rows, switches and sliders with left and right and leaves
them past their end; Back is a window's `data-back` or Esc. The focus starts on the window's
opener, else its main button (`.primary`, `data-main`), and survives redraws by position within
the same window. Its bugs, all found by walking with a faked pad: centre-to-centre scoring skipped
the button straight below a wide one; a gallery's fade-in hid its redrawn tab for a frame; a
closed window's successor was found in the window beneath (found in C3).

**C3, the bindings** (`controllerWindow.ts`, `padSettings.ts`): Options' and the pause menu's
Controller row opens a window — in the column it would have made the pause menu taller than the
Deck's 800 pixels — where the next button pressed is bound, one to an action, a taken one swapped
so none is ever left without; the cursor's speed; Restore defaults.

**C4, glyphs and the Deck's screen** (`glyphs.ts`): while a pad is in use every text of the mouse
or Esc names its bound button, drawn as the pad prints it, Xbox's by default and PlayStation's for
Sony's pads. Valve's compatibility page, read the same day, set the bar: no character under 9 px
at 1280 × 800, 12 recommended; glyphs matching the input; a game needing text opening a keyboard
itself. At 1280 × 800 every window fits; the 10–11 px labels became 12 on screens of that size,
and the bar's score is sized by its digits too, since a fourth hid the last life pip at eight.

**C5, the on-screen keyboard** (`padKeyboard.ts`): Accept on a text field opens one of our own,
the room code's alphabet or a name's letters with the German ones, Shift, Space, Delete and Done,
typing into the field as it goes.

A bug was caught before its commit by walking with a PlayStation pad: the pause menu wrote its
hint before finding its Leave button, and threw as a match opened.

## 15zn. The store's art and the trailer, S4 (2026-11-04 to 2026-11-06)

The pictures and the film of the Steam store page (STEAM.md §9.2), made from the game itself by
`tools/storeart` against the dev server, so each can be made again when a look changes.

**The capsules and the logo** (2026-11-04, the user's, in two rounds), in `assets/store/` under
Steam's names. The client's store-art mode (`client/src/storeArt.ts`, `?storeArt=scene|logo`)
shows only the board of a watched match — round 3, mid-combat, top-level bots, seed 7 — with the
title in a style's own lettering over it; the tool takes the picture at each size, with a contact
sheet. The direction: the Medieval board under Minimal's rainbow lettering, the letters outlined
dark so they read on any board, and the game's change of look held still across the picture
(`&split=`), Cyberpunk above the line, the same moment of one match on both sides. The small
capsule plain on a band ruled in gold, so its title nearly fills it; the library's logo the title
alone, transparent. Dropped: Minimal's board (too plain for the game's range of looks) and
Medieval's stone lettering (grey on grey). `npm start -w @bollfort/storeart -- assets/store final`
renders the chosen set again.

**The screenshots** (2026-11-04, the user's, in three rounds): eight in `assets/store/screenshots/`,
numbered in Steam's order, all a player's view at 1920 × 1080 — the person's seat played by a bot
shown as a person plays it (`&autopilot=1`, `client/src/autopilot.ts`: the ghost glides to the
bot's tile, turned as it turned it, rests, and the move is made as a click makes it), the corner's
buttons left out (`&clean=1`), the camera held close where wanted (`&cameraZoom`, `&cameraOn`),
and a tower's effect caught as it fires (`data-effect` on the page). Two players and close-ups
showed far more than four islands did (the user's finding).

**The trailer**, 55 seconds on `assets/trailer/BollfortTrailer.mp3` (Pixabay, shortened by the
user; credited in the trailer's description, not the game's Credits, as the game never plays it).
Filmed live from a browser window with the person's seat on the autopilot, cut to the music's
sections by `tools/storeart/src/trailer.ts`, captioned in Rubik: Ready… Aim… as "Fire!" sweeps four
Medieval islands into Cyberpunk; the loop, _Fire at their walls_ close on a duel and _Rebuild
yours_ over one shot of a ring closed and sealed; 24 styles on the beat; 8 players, online and
bots, the towers, tournaments; half-second cuts of the most action to the music's climax; the
title over the Cyberpunk split and _Free on Steam_ in the silence. Four cuts on the development
machine (2026-11-04), and what they found: the graphics card's encoder (VAAPI) stuttered worse on
graphics sharing the processor's memory; heavy moments are filmed slowed — the page's clock at a
half or a quarter, sped up again in the cut — which leaves no repeated frames; slowing CSS
animations through the DevTools protocol as well slowed the frame times twice and froze the game;
the game's banner eases in from the top for seconds, so a change of look is timed to it crossing
the middle.

**Filmed again on the user's gaming PC** (2026-11-05, `docs/TRAILER.md`): an RTX 3070, the screen
taken by DirectX's desktop duplication (`ddagrab`) and encoded by NVENC; repeated frames 0–9% a
clip, 0–3% at the heavy moments, where the development machine had left it a little laggy. No
aiming cursor nor towers' emblems (`&reticle=0`), the user's. Three changes after watching it, the
user's: **the shake at half** (`&shake=0.5`, half as far over the same 260 ms, `TRAILER_SHAKE`) —
a version without it was made in full and dropped, the shake being disliked in videos; **the
Cartoon seal in round 1**, the main castle's starting ring closed round its three sleeping
cannons, which wake as the ground fills — round 5's had been an outlying castle with no room for
a gun beside a crowd of them; and **one rebuilding shot** of 4.3 s under _Rebuild yours_ alone,
where a Pixel building shot and the seal, two seconds each under two captions, went by too fast
to follow. Then **the music at the game's loudness**: the trailer measured −9.3 LUFS with peaks at
−0.2 dBTP, the track as mastered, some 5 dB over the game and most videos (the user's ear);
`assemble` now measures it and brings it to −14 LUFS with peaks under −1.5 dBTP by a linear
`loudnorm`, one gain, its dynamics kept. And the captions lost their full stops, as only two had
any. The version for Steam is `trailer-build/half/BollfortTrailer.mp4` (git-ignored), its clips
kept to cut again without filming.

## 15zo. The store page's material, the app's icon and the splash (2026-11-06)

What S4 needs that no Steamworks account does, gathered in `docs/STORE_PAGE.md`: the texts, the
settings, the description's loops, the icon and the events' art. Made on the gaming PC.

**The texts** (STORE_PAGE.md §4): the short description and About This Game in English and German
— du, British English as the game's own texts, plain, the whimsy left to the pictures — the tags,
features and system requirements, with the user's decisions: "free" left out (Steam shows the
price), Single-player, Online PvP and Online Co-op claimed, not every style and tower listed, the
developer and publisher the user's own name, as Bollfort is a one-off. The AI disclosure is to be
answered from the form as it stands: two answers the user obtained said no disclosure is needed,
the second asked about Claude Code itself (a development tool, no AI content in the game).

**The loops.** Valve asks text in a picture to be translated, and the first ten loops, cut from the
trailer's clips, carried the HUD's English. So the description's loops are scenes of their own,
filmed with no words on the screen but a phase banner's (`&labels=0`: the score bar, names, tags,
ranking and hints hidden, the banner's word and the countdown's digits kept), those with a banner
in English and German — the recorder's second set, `TRAILER_SET=loops`, `TRAILER_LANG=de`. 22 were
filmed, then four takes of Cartoon's combat for a loop running almost seamlessly: its last 0.6 s
crossfaded into its own first frames, and filmed with `&timer=0`, the countdown hidden, as its
count jumping back gave the seam away. The user chose one loop for each stage of a round — cannons
placed (Chocolate), combat (Cartoon, seamless), a seal (Stadium, its crowd's wave), the change of
look into combat under "Fire!" and "Feuer!" (Christmas to Halloween) — and the Frost Cannon, in
`assets/store/description/`: 9.8 MB a page, under Valve's 15, each under 4.7 MB in case 5 MB means
5,000,000 bytes, the heavy ones at 12–16 frames a second. `tools/storeart/loops.sh` cuts them from
the filmed clips, byte for byte as committed. Seen in the candidates and not chosen: the cannon
phase's guns are placed in its first seconds, so a loop of it shows one or two; the final round's
climax showed its dusk and embers but not Night's blood moon nor the Pirates' Kraken.

**The icon.** The desktop app had none and showed Electron's. 120 candidates, drawn by every style
through its own `Scene` (`?icons=app`, `client/src/appIcon.ts`; `npm run icons -w
@bollfort/storeart` saves them with a sheet at 184 and 32 px): the crowned castle in its ring, a
castle and a cannon in theirs, the castle alone, crowned and not, and the title's B in each
style's lettering. At 32 px no castle read, the cannon and the castle one red block; only the B
did, and the user chose Minimal's, to match the trailer. A castle on open ground had its crown grey
and broken, as an unsealed main castle's is, so the castle alone is sealed in its ring and the
ring left undrawn. `assets/store/shortcut_icon.png` (512 × 512, opaque) is Steam's shortcut icon,
the AppImage's and the windows' (shipped beside the client, `icon` in both `BrowserWindow`s), and
`shortcut_icon.ico` the .exe's. electron-builder's own conversion stored every size as PNG, which
Windows could not load from the .exe — its generic icon, read straight from the file past the
shell's cache — so the .ico is made by ffmpeg with 32-bit bitmaps to 128 px and PNG only at 256.
The PNG keeps an alpha channel, opaque throughout: saved without one, Windows read no PNG in an
icon. Checked on the packaged .exe, its window's title bar and the taskbar; the AppImage's is not
yet seen.

**The events' art**: a cover (800 × 450) and a header (1920 × 622) added to the store-art tool's
assets, the capsules' board and title; the header's two islands fill only its middle, and Anime's
board carries a sound word ("DOKAN!"), text again. Not chosen yet.

**The splash** of the portable Windows app still read BOLLWERK: `packages/desktop/splash.ps1` spells
the title letter by letter, so the rename (15zh) searched for the word and never met it. Drawn
again; the repository holds the old name nowhere else but the docs' history.

## 15zp. The system requirements measured (2026-11-07)

The store page's minimum and recommended lines (STORE_PAGE.md §4.3) from the packaged desktop
app itself, on the user's gaming PC (i7-8700K, 6 cores and 12 threads, 16 GB, RTX 3070).
`tools/storeart/src/sysreq.ts` starts `release/win-unpacked/Bollfort.exe` with a devtools port,
clicks Play here, starts an eight-player match of top-level bots in the game window
(`?autostart=1&watch=1&players=8&level=8`, every bot planning in the page's worker), and for
four minutes samples every process of the app — six of them — for memory and processor time
every two seconds while the page times its own frames. `--affinity` holds the app to some of
the processor's threads once the match runs, to see a weaker processor through this one.

| Run                        | Private MB, avg / peak | Cores busy, avg / peak | fps  | 99th % frame | Over 25 ms |
| -------------------------- | ---------------------- | ---------------------- | ---- | ------------ | ---------- |
| Window 1384 × 861, round 1 | 871 / 1024             | 1.15 / 2.58            | 60.0 | 17.2 ms      | 0.01%      |
| Full screen 2560 × 1440    | 912 / 1171             | 0.87 / 2.26            | 60.0 | 17.2 ms      | 0%         |
| Full screen, two threads   | 956 / 1144             | 0.93 / 1.88            | 59.7 | 17.6 ms      | 0.5%       |
| Full screen, one thread    | 1013 / 1209            | 0.76 / 0.98            | 53.7 | 50.1 ms      | 9.0%       |
| Full screen, from round 8  | 955 / 1268             | 0.96 / 2.21            | 59.7 | 17.2 ms      | 0.38%      |
| From round 8, two threads  | 952 / 1206             | 0.80 / 1.64            | 59.5 | 17.9 ms      | 0.78%      |

The working set peaked at 1.25–1.30 GB in every run. **The whole app takes three times the
page**: 356 MB had been the page's own in an eight-player match (14b), and Electron's main,
GPU and helper processes come on top, so 4 GB is the minimum that leaves Windows its share and
8 GB the recommendation. **Two threads keep the game smooth**, late in a match too, and one
does not — every eleventh frame slow — so the minimum is two cores, four recommended, since
this processor's cores are quicker than an old dual-core's. Late rounds cost little more than
early ones: more guns and shells, the same drawing. The graphics line stays 12n's: integrated
Renoir graphics at 58–60 fps with eight players; Electron draws WebGL through Direct3D 11.

Not measured: a slow processor of its own (affinity takes threads away, not speed), the styles
other than the default looks, Minimal for building and Medieval for combat, which the
performance work put at most at some 1 ms a frame each (14zc–14zo), and the machine without
Sunshine encoding its screen for the user's stream, a few percent of processor and card.

**On Linux, the same day**, on the development machine: a Ryzen 3 4300U (four cores, no SMT,
14 GB) with its integrated Renoir graphics, the weaker machine and a slow processor of its own,
which the gaming PC could only imitate. `sysreq.ts` learnt Linux: it starts the newest
`release/*-linux.AppImage` in a process group of its own, takes the app's processes from /proc —
the AppImage's runtime and its whole tree, and anything running from the image's mount, not by
name — and their processor ticks from `/proc/<pid>/stat` (`ps` counts whole seconds),
`taskset -a` for the affinity, `wmctrl` to put the game window on xrandr's primary display, and
records the WebGL renderer, to prove the card drew and not a software fallback. Memory is not
Windows' measure: the processes' resident sets overlap on Electron's libraries, so their sum
(1.3–1.4 GB here) overstates the app; the proportional set (PSS) is the honest total, the
unshared pages (USS) the nearest to Windows' private bytes.

| Run (Linux, 2560 × 1440 display) | USS MB, avg / peak | PSS MB, avg / peak | Cores busy, avg / peak | fps  | Over 25 ms |
| -------------------------------- | ------------------ | ------------------ | ---------------------- | ---- | ---------- |
| Window 1080 × 988, round 1       | 694 / 769          | 848 / 923          | 1.09 / 2.49            | 58.7 | 2.1%       |
| Full screen, round 1             | 633 / 717          | 787 / 870          | 1.13 / 2.48            | 58.3 | 2.6%       |
| Full screen, from round 8        | 632 / 728          | 786 / 880          | 0.89 / 2.02            | 58.2 | 2.9%       |
| Full screen, two cores           | 625 / 698          | 777 / 852          | 1.01 / 1.94            | 57.6 | 3.8%       |
| From round 8, two cores          | 659 / 720          | 811 / 874          | 0.81 / 1.70            | 56.3 | 5.8%       |

Nine processes; the renderer ANGLE on OpenGL 4.6, Mesa's radeonsi. The median frame was 16.7 ms
in every run, the slow ones a refresh missed (33 ms) — one frame in 35 to one in 17, against
Windows' one in a few hundred — and the window, a third of full screen's pixels, slow as often,
so the slow frames are more the processor than the card. **Every line stands**: integrated
graphics keep close to 60 fps at full screen in the real app, two slow cores keep 56–58 fps late
in the match, and the app takes less memory than on Windows. The game window opens on the
portrait monitor beside the main one here; a first set of runs, before `wmctrl`, measured full
screen there (1080 × 1920) and, on round 1 only, 51.5 fps with 15% slow, against 58.1 from round
8 — not repeated on the main display, so set aside as an outlier rather than explained.

## 15zq. S1, the spike, and the Steam bench (2026-11-07 to 2026-11-09)

STEAM.md §3.3 holds the answers and §3.4 the bench; this is how they were reached.

**The spike** (branch `s1-steam-spike`, never merged): the game unchanged, its host's server
inside an Electron app with `steamworks.js` 0.4.0, and each guest's page talking to a relay on
its own machine that carries every WebSocket message over Steam's old P2P (reliable sends) to the
host's relay and on to the server. `auto.mjs` checked what one account can (2026-11-07, on
Windows and Linux): the binding, the overlay — which draws on Windows in the first window made
and not at all on the Linux desktop — lobbies of each type, `+connect_lobby`, no listening socket,
Steam missing, and a whole match on the bundled server.

**The first two-machine evening (2026-11-08) joined no lobby**: every guest's page said "kein
Server antwortet unter ws://127.0.0.1:8091", the host's log "WebSocket was closed before the
connection was established". The P2P session took 3.9 s to set up — the first ping's round trip
on every attempt, every later one 3 ms — while the page waits 2 s for the welcome
(`SERVER_WAIT_MS`), then closes its socket; the host's open and the guest's close arrived
together. On one machine the session is instant, so `auto.mjs` could not see it. The guest now
opens the game only once the host has answered a ping.

**The bench** came of the question whether the tests could run without two people. A VM on the
development machine (libvirt, Ubuntu 24.04's cloud image with Xfce, 2 cores, 4 GB, virgl) with a
second account, arnoldex83, reproduced the two machines' 4 s first contact; a trial match between
them ran clean, the VM's game at 17 fps and this machine's at 53 with 83% of its cores busy —
enough for correctness, not for speed. The user approved the design (§3.4) and the sudoers line
for `tc`; the bench was built in `tools/steambench` and run the same day. Its own first faults:
the scenario named on the command line was dropped by the options' parsing; `pkill` on the VM
never matched, Electron showing its whole path; the frame meter died on tsx's `__name` helper in
the page (its scripts go as text since); and a cut was judged by a line logged before it.

| Scenario | Result (2026-11-09)                                                                 |
| -------- | ----------------------------------------------------------------------------------- |
| join     | 5 of 5 seated, first answer 3.8–4.0 s, seated after 13–15 s                         |
| public   | listed by `getLobbies` (50 on 480, 1 ours), joined from the list                    |
| private  | an Invite-only lobby joined by `+connect_lobby`, seated                             |
| match    | three runs, 9.8 min, end screens alike, no rejoin or mismatch, 9–10 ms round trip   |
| reversed | the VM hosting: the same, 12 ms                                                     |
| lag      | +50 and +150 ms round trip (measured 55, 156), then 1% loss each way (24 ms): clean |
| outage   | 10 s lived through; after 30 and 90 s the guest never back                          |
| restart  | the guest's app killed in the match: Steam refuses it the lobby                     |

**Why a guest cannot come back**: a cut network takes the guest's whole Steam client offline, and
Steam drops it from the lobby within 10 s; the P2P session fails after some 20 s of silence and is
made again some 20 s after the network returns; then the spike's host refuses the rejoining socket
("not in the lobby"), and the refusal closes nothing, so the page hangs on Reconnecting while a bot
plays the seat. A restarted app cannot join the lobby at all, closed at the start. These are S3's
to design: readmission by Steam ID, a way back for the match's own players, a refusal that closes.

**By hand** (the user and Mausica): the overlay works on Windows; invites and Join Game seat the
guest with the game running, Invite only by invite alone; a closed game starts Spacewar, 480's
own; a controller works under Steam Input; and a guest's invite seats a third account (Q4).
An Invite-only invite failing in the VM, and a crash there ("No packet available"), were two
spikes started at once on one Steam client, reading each other's packets: the spike keeps one
instance since, a second start handing over its `+connect_lobby`.

Two things seen in the bench's matches are a room match's, not Steam's: every bot marked AWAY,
and the last wrong-phase refusal shown all match. (Both fixed with S3, ARCHIVE 15zs; the "PLAN
item 9" once named here was never written, as found 2026-11-11.)

## 15zr. S2, the Steam build (2026-11-09)

The plan in STEAM.md §3.5, approved the same morning with the user's decisions: fullscreen by
default, `RestartAppIfNecessary` once the App ID is ours, the Deck in S5 with a Deck owner the
user knows; and no fork of `steamworks.js` (§3.2), the old P2P being enough.

**Built**: `BOLLFORT_STEAM=1` makes the desktop's `entry.ts` take `steamMain.ts` instead of the
launcher, so a GitHub build never bundles or loads `steamworks.js` (0.4.0, unpacked beside the
app in the Steam folder). The start's decisions are a pure function (`steam.ts`, tested). The
game's window is the first and only one; the page learns of the app through
`window.bollfortHost` (`gamePreload.ts`, `client/src/host.ts`): Steam's state, the lobbies an
invite asked for (for S3), the window's fullscreen and Quit. Packaging with the flag writes
`release/steam/<os>-unpacked` and refuses any `steam_appid.txt`; the release workflow builds both
folders as downloads, kept out of the GitHub release.

**Found on the way**, each by a test rather than a guess:

- The sandbox switch set from inside the app came too late on Linux: Chromium's helper processes
  were already sandboxed and the page's crashed on /dev/shm. The app starts itself again with
  `--no-sandbox`, the single-instance lock taken first so a second start hands over at once — the
  bench's second start had otherwise handed over only after the restart.
- The bench's start without Steam failed at 90 s, though the app is up in 1.1 s without Steam
  (`steamworks.init` fails in 20–30 ms): the bench's stop had given up after 10 s, the first
  instance still held the lock, and the new start handed over to it. The cause, SIGTERM leaving
  the app running past 30 s — as Steam stops games on Linux — is fixed (0.4 s); `start.log`, added
  to find it, stays for players. An earlier "61 s" was a mismeasurement: the server had moved to
  the next port while a dying instance held 8080.
- On Windows the user found the Full screen button a click behind: the window does not yet say it
  is fullscreen as the page first asks. The app answers with the state it set. And the user asked
  for Quit in the menu, which the Deck needs.

**Tested**: on Linux by the bench's `start`, every check (STEAM.md §3.5); on Windows by the user,
twice: straight into fullscreen, the overlay on Shift+Tab, the button, Quit, the notice without
Steam. Left for our App ID: a closed game started by an invite, `RestartAppIfNecessary`, the
Linux runtime container, the Deck.

## 15zs. S3, Steam lobbies, and its first bench run (2026-11-09)

S3 was designed and built on the Windows gaming PC in one day (STEAM.md §7.3, its sections S3.1 to
S3.5 with what each built): the transport over Steam's P2P and a seat's Steam ID in the room
(protocol 36), readmitting a seated player by it after an outage or a restart; Steam lobbies with
the room, the host's Steam code, invites, Find a game from Steam's list, Back to the match;
avatars through `koffi` on Steam's flat C API, since `steamworks.js` has no friends interface; and
Steam's language on the first start. Checked there with one account; everything with two waited
for the Linux machine, where the bench runs (STEAM.md §3.4), and a handoff, `S3_BENCH_RUN.md`, was
written for it and is retired here.

**The bench on the Linux machine** (this machine as Arnoldex against the VM as arnoldex83), the
Steam build packaged afresh — the pull had not yet been installed or built. Every scenario passed,
some 60 minutes for the whole set:

- **start**: the page in 1.7–2.2 s, again without the sandbox as one process, fullscreen, the
  server on 127.0.0.1 only, a second start handing its lobby over, SIGTERM quitting in 0.5–0.7 s.
- **join**, **public**, **private**, **code**: seated every time; the host's first answer over P2P
  3.8–3.9 s in every try of the run (the guest waits 10 s, `OPEN_WAIT_MS`), seated 13–18 s on.
- **match**, **lag** (+50 and +150 ms round trips, 1% loss), **reversed** (the VM hosting): the end
  screens alike, no rejoin, no mismatch, no game error, no P2P session failed.
- **outage**: cuts of 10, 30 and 90 s. The host answered again after 11.6, 60 and 120 s — after
  the longer two Steam had given the session up and made it again — and the guest's game was in
  the match after each; the ends alike. The spike could not come back from either long cut.
- **restart**: the guest's app killed mid-match, started again: Back to the match offered, and in
  the match 23 s after; the ends alike. The spike could not do this at all.
- **Avatars** on both end screens: the FFI's first run on Linux, `libsteam_api.so`. arnoldex83's
  "?" is Steam's own picture for an account without one (the user's).

**Three faults, all the adapter's**, as the handoff expected of an adapter never run:

- The second start's check read the queue of handed lobbies, which the page now empties itself as
  it joins (`startSteamJoins`): it reads the build's `start.log` for the join instead.
- Every deploy after the first failed: the VM's `chrome-sandbox` is root's after one, and rsync as
  the tester could not chgrp it. Removed with sudo before copying.
- The 10 s cut's "the host answers again" was never seen: the log's lines were split on newlines
  and the empty string after the last counted as a line, so a `from` taken before the cut skipped
  the first line written after it — that one. Empty lines are dropped, in the spike's adapter too.

**Two things on the screen, neither Steam's** (both PLAN §11's item 9 since that morning, gone
from it now):

- **Every bot was AWAY** on the score bar. A bot's seat, made as a match starts, has no connection,
  and the page marked any seat without one away. Since the AWAY tag (15zc), in every room match
  with bots; read from `room.ts` rather than tried in a plain room, since the seat is made the same
  way there. A seat is away now only if a person's (`!isBot`), in the match and the lobby after
  it, with a test.
- **"Wrong phase" in the corner all match**: the HUD's bottom-right line showed the server's last
  refusal of a move and nothing cleared it — here the autopilot's moves, which land after their
  ghost glides there. The user's decision: **refusals are not shown at all**; nobody reads that
  corner, and the bad piece's shake and the cannon count say what a refusal would. The line now
  says only "Watching" for a match watched on this computer; the 25 `rejection.*` texts are gone
  from the three locales. The server still sends `rejected`, the client ignores it.

Left by hand with two people (STEAM.md S3.5): Steam's friend picker in the overlay, an invite
accepted during a match, a guest restarted coming back.

## 15zt. The spike retired, and the third-party licences (2026-11-09)

**The spike's leftovers removed**, the Steam build having passed every scenario it failed (15zs):
the bench's target for it (`--target spike`) and its adapter (`App`, driven through the spike's
control window), its build here and its folder in the VM, and its test's steps on `main`,
`STEAM_SPIKE_TEST.md` and its German — the branch's own README keeps them. And the branch
`s1-steam-spike`, as STEAM.md §3.4 had planned once S3 passed (the user's), its last commit
`185c2ae02705`; what it found is in 15zq and STEAM.md §3.3. The other documents were looked through: each
still serves (the store page's and the trailer's for S4, the checklist for S5); `SPECIAL_TOWERS.md`, finished since 15t, stays
as the towers' reference, which the code cites by section (the user's), not retired as a finished
design otherwise is.

**The third-party licences** (STEAM.md §9.2's open point for S4): `npm run licences`
(`tools/licences`) writes `THIRD_PARTY_LICENSES.md`, a table of every npm package a build ships
— version, licence, which builds — then each licence's text whole. The desktop app carries it
beside Electron's own two files (`extraFiles`); a test bundles the builds afresh and fails when
the file is stale (some seconds).

- **Taken from what the builds bundle, not from the lockfile**: the client through Vite with a
  plugin reading the module IDs (its bots' worker and the styles' modules included), the desktop
  app's processes, windows and the server through esbuild's metafile, as `build.js` makes them,
  both builds' defines; and the Steam build's unpacked native modules by name. The lockfile's
  production tree of the three shipped packages held 75 packages, the desktop bundle 20: koffi's
  binaries for twenty systems, type packages, and the parts of libp2p that tree-shaking drops.
  34 packages ship: Pixi and its parts and the fonts in the page; the UPnP library, `ws` and zod
  in the app; steamworks.js and koffi in the Steam build.
- **Nine published no licence text**, or only a line saying they are dual licensed: koffi's
  per-system binaries take koffi's file; for Pixi's fork of colord, the four achingbrain
  packages, `@libp2p/logger`, `freeport-promise` and `multiformats` the MIT text was fetched from
  each repository (the dual ones, Apache-2.0 OR MIT, taken under MIT), kept in
  `tools/licences/texts/`; `err-code` has none anywhere, its README naming MIT, so the MIT text
  with its author as holder.
- **Not packaged any more**: `@types/node` and `undici-types`, which the Steam build carried as
  steamworks.js's dependency, types only; steamworks.js and koffi still load without them.
- **The store page's legal notice**, a line in English and German (STORE_PAGE.md §4.3): the
  copyright, the open-source licences named and where the list is, the audio credited, Valve's
  trademarks. Not covered by the list, noted for S4: the crates compiled into steamworks.js's
  native module (Rust, under their own licences), which its package does not list.

**Released as v0.9.33** (2026-11-09), the first since v0.9.32 a week before: protocol 36, S3's
Steam lobbies in the Steam build (the release run's downloads, never the GitHub release), the
licences beside the app, and since v0.9.32 the controller support, the store's art and the
fixes of 15zs. The release workflow checks the licences list as it checks the credits.

## 15zu. S3.6, coming back to a match over Steam (2026-11-09)

The user's design (STEAM.md §7.3, S3.6): nobody new joins a running match, but a player who left
comes back as fast as possible — by the host's invite, by themselves, and on restarting the game
asked whether to rejoin. Decided with the user before building: no Join in the friends list during
a match (friends would only be refused); Invite back in the pause menu, which covers the score
bar's cards; the restart's prompt with Rejoin and Leave it, a short notice when the match is over;
a lobby's seat held 10 s for a person who dropped; a tournament's lobby no different from any.

- **Why an invite failed**: every invite went through the Steam lobby, closed for the match, so a
  dropped player was told "no game" before the host was asked. The lobby now stays joinable
  while a person's seat is away (`lobbyOpenness`), the room refusing anyone unseated as
  `match_running`; Find a game leaves out a lobby marked `running`.
- **Faster than the lobby**: a running game hears who invited, and an invite from the kept
  match's host dials them straight back (`joinRoute`); the host's answer to "where is your game"
  now says whether the asker holds a seat and the round (`Room.standing`, `hereAnswer`), so a
  seated player skips the lobby altogether.
- **The host's Invite back**: Steam's `InviteUserToLobby` through `koffi` (`steamInvite.ts`), as
  the avatars' calls — `steamworks.js` has only the overlay's picker, which draws nothing on the
  Linux desktop.
- **The lobby hold** (`reconnect.lobbyHoldMs`, 10 s) holds for every room and also for a guest who
  left on purpose, which the server cannot tell apart; a held seat goes to a bot at the start.
- **Found on the way**: a tournament's room under Steam had no Steam lobby at all, so teammates
  could reach it only by code; it has one now, with its Steam code and Invite friends.

**The bench** (on the Linux machine against the VM, the Steam build): `restart` now rejoins from
the prompt — offered, back in the match 20 s after the app was started again, both end screens
alike; `invite`, new — the prompt left, the host's Invite back sent by Steam, the invite accepted
on the guest with `steam://joinlobby/480/<lobby>/<host>` and handed by Steam to the running game
with the inviter (`GameLobbyJoinRequested`), back in the match 22 s after the restart, some 8 s
after the invite; `join`, `public`, `private` and `code` again unchanged, every check passed. Left
for our App ID: an invite starting a closed game.

## 15zv. Rich presence's texts and the Steam upload, prepared (2026-11-09)

Two of S4's steps that need no App ID, while Valve reviews the registration (the user's choice).
Valve's pages read first (Enhanced Rich Presence, ISteamFriends, Uploading to Steam).

**Rich presence**: the page had set a raw `status` key ("lobby", "match"), which Steam shows only
in the game's info dialog. Now `steam_display` names a token (`PRESENCE_TOKENS`, in the config
beside the languages): the lobby, a match at its round of its rounds, the opening, and each also
for a tournament — eight, the round and the cap filled in from the keys `round` and `rounds` —
and the table is a `steam_player_group` with its people's count, so friends at one table show
together; Join only while the lobby takes newcomers, as before (`presence.ts`, sent only on a
change, worked out at every message a room hears). The texts are the game's own, in
`config/locale/` (Hessian too, though Steam never lists it), and `tools/steamworks` writes the
files to upload, `assets/steam/rich_presence_english.vdf` and `_german.vdf`, `{round}` as Steam's
`%round%`; a test fails when they are stale. The two pages show two shapes of the file; the
Enhanced page's is written, and the first upload settles it.

**The upload**: `release.yml`'s job `steam` takes the build job's two Steam folders, makes the
Linux programs executable again (an artifact keeps no file modes), writes the app build script
(`write.ts app-build`, tested: each folder whole to its depot, live on the beta branch — Steam
refuses the default branch from a script, and so does the writer) and runs `steamcmd
+run_app_build`, logged in by a build account's `config.vdf` from a login made once by hand, as
Valve's page has a build machine do. Off until the repository's variables name the app and the
depots; the steps to switch it on are in STEAM.md §9.2. Not run: it needs the App ID.

## 15zw. S3's checks by hand, and three fixes (2026-11-11)

The two-person session STEAM.md S3.5 named, on two Windows machines with two Steam accounts and
the v0.10.1 Steam build on 480 — the first time S3 ran on Windows; the bench had covered the rest
on Linux. Twelve checks, the ones only people can make: the overlay's friend picker, an invite
while in a match of one's own, Invite back after a restart, Join Game in the friends list, Find
a game by lobby type, names and avatars, the overlay over a match, the host's Remove and the
refused rejoin, the host quitting, a lobby seat held 10 s, a tournament with a teammate over
Steam, and Steam closed. Nine passed. A guest's invite to a third account had passed on
2026-11-09 (Q4), and five of the checklist's spike lines, answered then, were ticked.

**The leave prompt over the demo**: an invite asked "Join another game?" whenever the menu was
not on screen, and the demo hides it. Now the demo ends and the invite is taken without asking
(`endDemo`, which waits for the menu even if a quit is already under way).

**Find a game listed nothing**, for any lobby type. `steamworks.js` asks Steam with no filter,
and Steam answers 50 lobbies of the App ID, nearest first; on 480 thousands of other developers'
lobbies share that list. The spike had seen ours found "by luck of distance", and the bench's
`public` only noted a miss before joining by ID. And Steam's search never returns Friends lobbies:
the design's friends' games at the top were never built. Now Steam's filters are set through
`koffi` right before the search (`steamLobbyFinder.ts`: our tag and protocol, not running,
worldwide), as Invite back's call is — the fork §3.2 had kept them for is not needed — and
friends' lobbies come from which lobby Steam says each friend playing is in, their data asked for
and waited on up to 2 s (`gatherLobbies`). The host writes its Steam ID and the lobby's type
into the lobby data, since Steam tells a lobby's owner only to its members and a search's finder,
and an Invite only lobby is never listed. The bench now fails `public` when the list misses the
lobby, checks the Friends lobby in `join` and the Invite only one's absence in `private`.

**The host leaving**: the host's Leave match ended nothing — under the Steam build the server
is the host's app, and the room went on with a bot in the host's seat, so the guest resumed and
played on. Closing the app then closed every link without a word, and the guest took it for a
dropped network: Connection lost, retrying for ten minutes, no way out. Now a room ends with its
host (`endsWithHost`, set by the server when it is the Steam build's): every guest is sent
`host_left` and closed, the room gone for joins; the host's app ends its rooms before Steam's
links go, and waits 300 ms for Steam to send it. A guest's page gives up at once on `host_left`
and shows "The host has left — the match ran on the host's game, so it is over", Back to menu (in
the lobby, the menu says so); and the notice while reconnecting offers Back to menu too, for a host
whose game crashed. A server of its own keeps the room, as before. Handing the host to a guest was
weighed — feasible, since every page replays the whole match, but two to three sessions — and left
for after the first test rounds (the user's, STEAM.md §10).

Tested: the room ending (four cases, `room.test.ts`), a whole table over the fake Steam whose
guests all give up at once as the host leaves (`steamTransport.test.ts`), the connection and the
notice, the lobbies gathered and filtered (`steamLobby.test.ts`), the filter against the lobby
data; every FFI signature bound against the shipped `steam_api`. Not yet run against real Steam:
the bench's `public`, `join` and `private`, and the three by hand on Windows again.

**Tried again on Windows** with v0.10.2 (2026-11-11): all three approved. Asked how often Find a
game refreshes — every 3 s on an interval, which a slow Steam answer could overlap — the user
chose to ask again 5 s after each answer (`REFRESH_MS`), and a refresh button beside the heading
as its clock: a ring filling clockwise over the wait, a quarter of it turning while the answer is
awaited, a click asking at once, still under Reduced motion.

**The bench** (2026-11-11, the Steam build of v0.10.2, `join public private`, 3 min): every check
passed — the Friends lobby in the friend's Find a game, five joins seated in 12.7–14.6 s; the
Public lobby the only one Steam's filtered search returned, joined from the list; the Invite only
lobby listed nowhere and joined by its invite. S3's checks are done.

## 15zx. The original's name, on a lawyer's advice (2026-11-11)

The user asked a lawyer about the trademark before anything could be sold (STEAM.md §6.1). The
answer: name the original only in the **in-game Credits** and the **README**, and nowhere else;
otherwise everything is fine, and registering Bollfort as a mark is worth it only if the game
has substantial success, which is not expected.

So the original's name went from the menu (the "inspired by" line under the title, now the
Credits link alone; `credits.inspiredBy` and `INSPIRED_BY` removed), the desktop app's start
window (`desktop.fanNote`), the release notes written by `release.yml`, `CREDITS.md` (now the
audio's authors and licences only) and the root `package.json`'s description. Steam's store
material never named it. The Credits' disclaimer (`credits.disclaimer`) and the README's stay,
the README's other mention rephrased. The opening lines of CLAUDE.md and PLAN.md now say "a
1990 arcade game"; the docs' history, this file included, keeps the name where it records what
happened (the user's choice). The three published releases, v0.10.0 to v0.10.2, which carried
the name in their notes and the menu, were deleted with their tags (no outside users yet), and
one compliant release, v0.10.3, replaces them.

## 15zy. A server closing tells everyone (2026-11-11)

The Steam build's fix for a host leaving (15zw) asked the same of the GitHub desktop app, where the
host's app is the server too. It is not the same there: that server is open to anyone — a guest
on the network or through the Cloudflare link may make a room — and its owner may play in its
window, in a browser or not at all, so a room's host is not always the app's owner; and a host's
Leave match leaves a match the still-running server can finish, a bot in their seat. Ending a
room on its host's Leave there would also need a "leaving" message, since a browser's reload
closes the socket as a Leave does. The user's choice: only the server's closing.

So a server stopping — the desktop app's window closed or Stop, `npm start` ended — now ends every
room with `server_closed` and gives the message 300 ms to leave before cutting the sockets
(`RoomManager.endAll`, `Room.end(why)`; the Steam build's quit still says `host_left` first). A
page told so gives up at once, as on `host_left` (`ServerConnection.ended`), and says "The
server has closed — the match ran on that server, so it is over", Back to menu; in the lobby, the
menu says so. Tested against the real WebSocket server (`server.test.ts`) and in the room.

## 15zz. Steam achievements: the list of 35 (2026-11-12)

While S4 waits on Valve, the user asked for Steam achievements (STEAM.md §10), designed in
`docs/STEAM_ACHIEVEMENTS.md`, its package AC1 the list. The user's rules: bot matches count, a
level floor only where named and then Level 5 or 8 (10 too hard); a stat no more than 10–20
matches of ordinary play; special towers a core feature; no hidden achievements and few online;
puns where they suit.

**A first draft of 62**, in seven groups, judged one by one against the recordings rather than
by soaks (the user's: they hold enough). A throwaway script, removed after, read all 34
recordings (2026-09-28 to 2026-10-23): round figures from each match's own `.stats.csv`, written
by the code that played it; event figures by replaying with today's code, 20 exactly and the
rest up to their first hash mismatch, results from the exact 20 only. Seats: Thomas 36
seat-matches (the local "You" and "Du" counted as his), Mausica 14, bots 115 (Level 3–6). Caveats:
33 of 34 from before scoring by ground and guns, the people mostly a team against Level 4–5, one
match with towers, no tournament ends, looks or awards recorded, never a person against a person.

What the recordings changed:

- **Easier than guessed**: an overtime piece saving the round (Thomas 73%, Mausica 100% of
  matches), a single shot opening a castle (6 a match), four castles at once (42 / 21%).
- **Harder than guessed**: nobody played a whole match without spending a life (0 of 29 full
  matches; failed seals a median 1 a match for every group, Level 5 bots 6% clean) — so "Iron
  wall" and the team pool kept whole were dropped, and Untouchable became "finish a match never
  spending a life", no floor, no win.
- **Thresholds raised to the measured spread**: walls a combat phase 30 → 40 (Thomas 45%, Mausica's
  best 27), pieces a build phase 14 → 20, longest hit 40 → 50 tiles, guns active 12 → 15; stats
  at about 10 matches for Thomas and 17–19 for Mausica (250 castles sealed, 10,000 tiles, 2,500
  walls); 10 wins → 5.
- **Unmeasurable or unreachable**: the tightest seal's cost as a phase opens (`repairAtBuild`)
  never exceeds 12, so "back from the brink" said nothing; "win online against a person" never
  happened in 17 rooms, the friends always one team.

**The user's review**: Read the manual kept, for a different kind of achievement; the end screen's
awards dropped as a collection (never listed, hard to grasp); the Architect's (walls rebuilt in
one repair) redesigned as **Zoning laws**, three Architects whose reaches do not overlap — the old
one depended on where the enemies shot; nothing about the looks (styles subjective and hard to
track), so Grand tour went; Gude! (a match in Hessian) dropped; and no name the same as an end
screen award's in either language, which renamed seven. Then the 45 best, each named in English
and German, with ten marked to drop first; the user chose **35**. Left out on the way, among
others: two castles (94% of matches), real estate beside seals, checkmate, wire to wire (the
Front-runner award), late surge, the league's top, the archnemesis (mostly the final), veteran,
a narrow win and a last-life win (luck), the eight-player free-for-all, the long shot (it comes
with large tables), Arsenal, three crowns, a perfect phase of shots (people lose shots to walls
others took), the long way round, and a win online. The 35: 14 easy, 13 medium, 5 hard, 3 stats;
every tower its own.

## 16a. Steam achievements, AC2: their definitions and detection (2026-11-12)

The 35 of 15zz as code (STEAM_ACHIEVEMENTS.md §6). **The config**, `config/achievements.json`:
every achievement under its API name, with its numbers, in the list's order, which is Steam's.
Its schema names every key (`AchievementsConfigSchema`), so an achievement cannot be missing from
the file or unknown to the code, and `ACHIEVEMENT_IDS` is read from it; `achievementProblems`
refuses what the ruleset makes impossible — more towers than the island holds, a beam, wave,
chain or lullaby asked for more than its dearer variant can do, Warlord's floor not above
Seasoned's. It stands apart from the config bundle, which no rule of it reads.

**The detector**, `AchievementWatcher` (`packages/analysis`), for one seat, fed after every
step as `RoundStats` is. It reads only the match's events and its state, so nothing is sent and
nothing taken on another page's word. Where it had to choose:

- A breach (Knock knock) is seen by counting the sealed castles afresh after walls fall, once a
  step, since `enclosedCastles` is not refreshed by shots — and only until the achievement is
  held, its one dear check.
- The overtime is a piece laid at or after the build clock's end, from the build phase's own
  `phase_changed`; "with no castle sealed" is the seat's `enclosedCastles` before the step, which
  placements and the phase's opening keep true.
- A barrage runs from the combat phase to the build phase, so shots landing in the intermission
  count; Lights out reads the barrage before the resolution, and Cold shoulder a freeze from it.
- Good neighbour: a block the seat laid on a teammate's island, still a wall, bordering ground
  that teammate holds sealed at a resolution.
- A win is the seat's team's alone; a floor reads only opponent bots; Untouchable needs no life
  spent, not out, and never a bot in the seat.
- `present` false while a bot plays for an absent person: nothing is credited, and a result
  needs the person seated at the end. Achievements already held are skipped.

The stats' three are `statAchievements` over Steam's totals, a tournament's three
`tournamentAchievements`, Read the manual the client's (AC3).

**Over the recordings** (`npm start -w @bollfort/headless -- --replay recordings/ --achievements`,
the 20 that replay exactly), the detector agreed with 15zz's measurement but for two: an overtime
save is rarer than the throwaway script had counted (Thomas 53%, Mausica 56% of matches, where it
had 73 and 100%: it had compared against a seal count gone stale during the build phase), and
castles sealed came to 20 a match for Thomas and 12 for Mausica, so Seal of approval went from 250
to 200 to keep within the user's 10–20 matches (Thomas about 10, Mausica 17). Walls destroyed
234 and 135 a match, 2,500 kept. Ground: Land grab Thomas 58%, Mausica 11%; Kingdom come Thomas
11%. Nobody's match without a life spent, as before.

The check also found `steamworks.js` and `koffi` missing from this machine's `node_modules` —
the desktop app's typecheck and the licences' test failed on it — which `npm install` restored.

## 16b. Steam achievements, AC4: their texts and icons (2026-11-12)

**The texts**: `achievement.<id>.name` and `.desc` for the 35 in English, German and Hessian, the
names as the list of §4 gives them, the Hessian ones new. A description's numbers are placeholders
named by its thresholds' keys (`{tiles}`, `{walls}`, `{levelFloor}`…), so they cannot drift from
`config/achievements.json` and German can write 2.500; `achievements.test.ts` holds each
description to exactly its achievement's keys. **The localisation writer moved to AC5**:
Steamworks' file keys each text by a token Steam assigns as an achievement is entered, unknown
before the App ID.

**The icons** (the user's choice, 2026-11-12: a picture of its own for each, in one frame):
`packages/client/src/achievementIcons.ts`, SVG on the menus' 24-unit grid inside a 256 px frame —
a dark field, the rim bronze for E, silver for M, gold for H, steel segmented like a progress bar
for a stat, the picture lifted by a shadow. Built from the game's marks where one fits — the nine
towers' emblems (`EMBLEMS`), the menus' trophy, the awards' heart — and the rest drawn from a few
parts: keeps, brick courses, bursts, crowns, stars, people. Filled shapes and heavy lines, since
Steam shows them at 64 px. `PICTURES` is typed over every `AchievementId`, so a new achievement
without an icon fails the typecheck. `?icons=achievements` renders them and makes each locked
icon from its coloured one (greyed, dimmed, flattened: `grayscale(1) brightness(0.62)
contrast(0.85)`); `npm run achievements -w @bollfort/storeart` writes the 70 PNGs by API name, a
contact sheet at 256, 64 and 32 px and an overview of the set (`overview.png`). The first six
were judged by the user before the rest were drawn ("great"); the 70 are kept in
`assets/steam/achievements/` (3.5 MB) for AC5's upload.

## 16c. Steam achievements, AC3: the client and the bridge to Steam (2026-11-12)

**Which matches count** is one pure function, `matchCounts` (`client/src/steam/achievements.ts`):
a person seated, not the demo, and none of `snapshot`, `speed`, `autopilot`, `round`, `watch` or
`demo` in the address — the bench's `--game-params autopilot=1` among them, so the bench earns
nothing. Only in the Steam build with Steam up and achievements on, which the app decides
(`SteamInfo.achievements`).

**The detector is fed every step**, not every frame: `LocalMatch` and `NetworkMatch` tell an
`onStep` listener after each step with that step's events, so a frame spanning a resolution
reads each state as the detector expects. `runSession` asks Steam for the achievements already
held before it builds the board — so no step comes first — and wires a `MatchAchievements` to
the session (`watchSteps`). Each achievement goes to Steam as it is earned. A board replaced by
the server's (a rejoin, `onReplaced`), or first seen after its start, was played in part by a bot:
the detector is told the seat was away, so nothing whole is credited (Untouchable), while a win
with the person seated at the end still is. The bots' levels by player come from the match locally
(seats are dealt onto players) and from the lobby's table online.

**At the match's end** `settleStats` adds the match's counts to Steam's totals, ORs the towers'
mask and counts it, unlocks the stats' achievements the totals meet, and asks for Steam's progress
popup where a stat crossed a quarter of its way without arriving. A match left before its end adds
no stats. A tournament's end (`showEnding`) gives its achievements from `tournamentResultOf` (the
host's team's matches, and those it placed first in); How to play keeps the pages shown in the
page's storage, and the last one unlocks Read the manual.

**The app's side**, `SteamAchievements` (`desktop/src/steamAchievements.ts`), behind IPC calls
checked for shape: `steamworks.js`'s `activate`, `isActivated`, `getInt`, `setInt` and `store`,
with `IndicateAchievementProgress` and `RequestCurrentStats` through `koffi`. Its library is from
before Steam loaded a player's stats by itself (`ISteamUserStats` v012), so they are asked for as
Steam starts, and an achievement asked for before they arrive waits and is tried again every 2 s,
given up after 15 tries — a name Steamworks does not know fails for ever. Stats are only ever
raised, and stored once a match. Under App ID 480 achievements are off unless
`BOLLFORT_ACHIEVEMENTS=spacewar`, which puts ours onto Spacewar's: the first match and win onto
its first two achievements, the rest onto its third, three stats onto its integers — its names as
its example has them, to be confirmed by the trial.

**The trial on 480** (2026-11-12, this machine, the user's account, Steam running): the Steam
build with `BOLLFORT_ACHIEVEMENTS=spacewar`, driven from its menu over Chromium's debugging port —
an address's `autostart=1` takes a branch that never starts Steam play, so such a match counts for
nothing, as it should. A two-player match with the person's seat idle ran to its end in 4 min 20 s:
`FIRST_MATCH` taken by Steam at once (no retry), the stats stored, Steam then reporting the
achievement held and the stats read back through the page's own bridge. Two findings: 480's schema
has no `ACH_HEAVY_FIRE`, which Valve's example names — its achievements are `ACH_WIN_ONE_GAME`,
`ACH_WIN_100_GAMES`, `ACH_TRAVEL_FAR_ACCUM` and `ACH_TRAVEL_FAR_SINGLE`, its integers `NumGames`,
`NumWins`, `NumLosses` — so everything else now goes to `ACH_TRAVEL_FAR_SINGLE`, after which
`IndicateAchievementProgress` answered true; and `steamworks.js`'s `activate` stores by itself —
Steam's stats file was written at the unlock, with no `store` — so Steam's popup shows the moment
an achievement is earned, mid-match. The trial left Spacewar's first two achievements unlocked on
the account.

## 16d. Bots twice as fast, and a hit drawing only the island it hit (2026-11-13)

A scan for performance while S4 and the testers were awaited (three reviews: the frame, the
look's change, the bots), and the two findings that were large built; the rest is in PLAN §11.

**The bots, every match unchanged.** A CPU profile of headless matches at Level 6 put half the
bots' time in `MaxFlow.maxFlow` and 16% in `computeEnclosure`. Three exact changes:

- Dinic's levels are taken **from the sink** (`buildLevels` in `flow.ts`), backwards over the
  twins of edges with room, stopped as the source is reached. From the source the search fanned
  out over every coastal tile and labelled nearly the whole island, and the augmenting walk then
  wandered into ground that never reaches the castle. Every maximum flow leaves the same nodes
  reachable from the source, so the cut and every plan are the same however the flow is found.
- **No wall possible, known at once** (`SealGraph.plan`, `MaxFlow.uncuttable`): 73% of the cuts
  ran to the cap of 400 because a sink tile is joined to the coast by ground that cannot be built
  on. The nodes reachable from the source over infinite edges alone are found once a graph, and a
  sink joined to one of them returns null without the flow — exactly what the cap returned.
- `insideOf` reads the player's `enclosedCastles` in a build phase rather than flooding the map
  again (every placement and the phase's opening re-solve it; 9,509 checks, no difference).

Eight matches before and after — Levels 5, 6, 8 and 9, two to eight players, towers on — every
hash the same. Two matches of four players: Level 6 28.0 s → 15.5–16.7 s, Level 9 50.6 s →
28.0–28.4 s, the process's start included. Measured and left: an island's own enclosure for the
bots' what-if questions (some 15–20% more, but it wants a test against the whole solver), one seal
graph shared by `follow` and `spareWork`, and `weakestWall` cut short, which would change targets.

**A gun's firing out of `IslandParts`' key.** A part's key held `JSON.stringify` of its guns, and
`shotIds` changes as a gun fires and as its shot lands: at eight players nearly every hit drew
most islands' walls and guns again, not the island hit — part of what `IslandParts` was made to
end (ARCHIVE 12n). `shotIds`, `asleepUntil` and `lulled` are left out (`unseen`); only the styles'
effects, drawn every frame, read them. Measured in a watched eight-player match at Level 8 in
combat, seed 3, Chromium with its GPU, each key twice alternating:

| Style       | islands drawn a hit | render p99  | frame interval p99 |
| ----------- | ------------------- | ----------- | ------------------ |
| Oktoberfest | 3.9 → 1.4           | 27 → 13 ms  | 33 → 17 ms         |
| Cyberpunk   | 3.9 → 1.4           | 16 → 11 ms  | 17 → 17 ms         |
| Sakura      | 4.3 → 1.4           | 21 → 17 ms  | 33 → 17 ms         |
| Pirates     | 3.9 → 1.4           | 14 → 6.5 ms | 17 → 17 ms         |

Oktoberfest and Sakura no longer drop a frame at the worst hits; Sakura's keeps and guns are no
longer drawn in combat at all.

## 16e. Medieval's and Night's particles as sprites (2026-11-13)

A frame-by-frame log of watched eight-player matches put the steady late frames in combat and
the intermission in Medieval's and Night's effects (`pixel.ts`): the silenced guns' smoke, the
flying chunks, the smoulders and the gun smoke, drawn as shapes into one `Graphics` every frame,
two thirds of what it held. Stamped as shared shapes (`Stamps`) the triangulation went, but the
render did not get faster: Pixi still copies every vertex of every stamp into its batch each
frame, some thirty a disc, and placing them cost more script time than drawing them had. As
sprites of a hard-edged white disc or square (`Particles`, `render/particles.ts`), four vertices
each, the effects `Graphics` split in four so the order of everything drawn is as before.

Eight players, combat in round 5, the perf meter's 30 s window, three alternating runs each:
Medieval's render 4.5 → 3.7 ms mean, 10.3 → 8.1 ms at the 95th percentile; Night's 6.7 → 5.8
and 13.5 → 11.2. Without the particles at all, 2.9 / 6.3 and 4.6 / 8.8. Screenshots of the same
moment match.

## 16f. The scan's other findings measured, and dropped (2026-11-14)

What the scan of 16d found besides its two large findings (PLAN §11 item 9), measured before
building anything, and judged by the user not significant enough: **every item dropped**, item 9
closed. The measurements, so they are not taken again:

**How.** A watched eight-player match at Level 5, seed 3, Random looks every round, `speed=2`,
in a visible Chromium with its GPU (`--enable-gpu --use-angle=gl --ignore-gpu-blocklist`, this
machine's Ryzen 3 with Renoir graphics, 1600×900), `Math.random` seeded so both runs saw the
same looks; two runs of 150 s, agreeing closely. A Playwright script (beside `tools/wipes/
measure.mjs`, not kept) wrapped the scene's `drop`, `promote`, `prime`, `showLooks`, `render`,
`renderOffscreen`, `refresh`, `warmChain` and `drawEffects` per frame, took a CDP CPU profile of
the run, and read the perf meter's report through `import('/src/perf.ts')` on the dev server.
The bots: `node --cpu-prof` over two four-player matches at Level 6.

**Where the frames went.** About 450–480 frames dropped per run (3 a second):

| Cause                                                         | dropped / 150 s                 |
| ------------------------------------------------------------- | ------------------------------- |
| render outside wipes — a hit's island redrawn in heavy styles | ~200                            |
| render during wipes                                           | 47–72                           |
| a look made in the background (`prepare`)                     | ~55                             |
| other frame work: the HUD's forced layouts, board redraws     | ~60                             |
| effects                                                       | 25–30                           |
| `prime`                                                       | 17–23                           |
| the old look dropped                                          | 8–10, and 1–2 after each change |

**Item by item.**

- The look made in the background: its pacer checks `SHARE_MS` only between steps, and one step
  (a chain warmed and rendered offscreen) is 11 ms typically, 40 at the 95th percentile, up to
  121 ms. Only with Random looks.
- The HUD's layout read each frame: `placeAnnouncement` at a banner 34–38 ms in one block, the
  roster's `placeEntries` up to 72 ms, the team tags' `barBottom` 29 ms (forced layouts,
  `getBoundingClientRect`); 0.8 ms a frame otherwise, not the tenth guessed.
- The old look dropped in combat's first frame: 7–53 ms, a frame or two lost a change.
- `prime` overrunning its 6 ms: single chains up to 77 ms.
- Two looks rendered with the wipe's line off the screen: 10% of a wipe's frames, +1 ms render
  on average, no frame lost.
- The bloomed styles' blur over both sides of the line: High and Medium the same, wipes included
  (Night and Electric).
- The next styles fetched a round ahead: the modules are 25–52 KB, fetched once and cached.
- The flood's board copies (`drawFloodedTerritory`) 0.1 ms a frame; `IslandParts.partOf` nothing.
- The bots, as ceilings: an island's own enclosure for `widen`, `reseal` and `prospect` 7.5% of
  their time; one `SealGraph` for `follow` and `spareWork` 3.8%; `reachable`'s array under 1%.
  `computeEnclosure` 23% self, `maxFlow` 15% after 16d. Local bots are in the worker anyway.

The largest cause by far was outside the list: in Cyberpunk a hit rebuilds an island's walls at
about 40,000 vertices (`structures/0/N` in the meter), a render up to 60 ms; Oktoberfest, Office,
Sakura, Stadium and Halloween alike — the kind of cost 16d took out of Sakura. A survey of every
style's cost at a hit was offered and not taken up.

## 16g. Styles as self-contained units, and the supporter styles' seam (2026-11-14)

The user's, while Valve answers: prepare new styles now, keep them out of every public build, and
decide later whether they join the free game or a paid pack (STEAM.md §6.1). The repository is
public and MIT, so hidden is not enough: such styles must never be in it. That needed a seam.

**SP1a, every style in one registry.** A style was named in some fourteen shared files: the
config's enum and `STYLE_LOOKS`, its schema and defaults in `art.default.json`, `stylePalettes`,
the audio manifest's track and credit, three locale files, eight tables in the client
(`STYLE_MODULES`, `BANNER_CLASS`, `BANNER_FLAVOUR`, `HUD_SKIN`, `TITLES`, `STYLE_NAMES`…), its sea
life in the shared `seaLife.ts` and its skin in `style.css`. Now `client/src/styles/registry.ts`
answers for every style (`StyleDefinition`: looks, name, banner, skin, flavour, stylesheet,
title, theme), and the tables are gone. The 23 base styles are rows in `styles/base.ts`, their
parts still in the shared files; the user's decision: they stay so, converted only if one is
reworked anyway — a move earns players nothing, and Night shares Pixel's renderer, many styles
`seaLife.ts`. The Wild West moved into `styles/wildwest/` whole: theme, drawings, sea life,
title, stylesheet, its tunables, colours, track and credit (`style.json`) and texts in every
language (`texts.json`), its data apart from its drawing (`StyleData`) so Node reads it — the
credits writer and the audio-files test moved to the client for that. The config no longer knows
which styles exist (`ArtStyle` is a name); the registry checks every name as the page loads.
Its tunables are now outside `config/`, behind their own strict schema: a private package could
not write there.

Checked against the code before: every style's preview boards, all 1152 cannon icons and the
title pixel for pixel; some 170,000 computed CSS values of the HUD and banners in the skin, with
fixtures for every rule, in dev and in the production build. **The CSS order**: imported as
plain CSS, the stylesheet went into the chunk the registry fell into (`scene`), linked before
`style.css` in production only, and two ties turned — a titled banner's letter-spacing (12 px for
4.8) and the news line's. Found by a pass over every rule pairing the Wild West's with the
shared ones of equal specificity, then confirmed by putting the plain import back. A style's
stylesheet now comes as text (`?inline`) and the registry appends it after `style.css` in every
build. A watched eight-player Wild West match, two alternating runs each: 59.4–59.8 fps either
way, render 2.4–2.8 ms, the same `Graphics` rebuilt; 2 kB more before the menu (0.15%).

**SP1b, the private package.** `Thomarius/bollfort-supporter`, private, checked out as
`supporter/` in the root and in `.gitignore` — not `packages/supporter`, as planned, since every
folder there is a workspace written into the public `package-lock.json`. The public code knows an
empty stub (`styles/supporter.ts`, `SUPPORTER_DATA` and `SUPPORTER_STYLES`); `supporterPlugin.ts`
answers it with the package's entry on the dev server and in tests when the package is there, in
a production build only with `BOLLFORT_SUPPORTER=1` (the user's: nothing built here for a
release or a test session can carry it by accident), fails the build if asked without the
package, and fails it if anything else loads from the folder. Even linked, the styles join only
in the admin mode, `?supporter=1` (`admin.ts`), not saved. The package imports the public code by
relative paths, so it must sit exactly there. One throwaway style, `sample` (Minimal's drawing
under its own name in sepia, its own skin, banner, title and texts in three languages), proves
the seam but music. A default build with the package present carries nothing of it; the flagged
one does; `npm run check` passes with it (1366 tests and `supporter:check`) and without (1360).
Not built: serving the package's own audio and pictures, needed before real styles (SP4).

## 16h. The supporter package's own files, and the seam on Windows (2026-11-14)

The step before SP4 (STEAM.md §6.1): a supporter style needs its own music and pictures, and SP1
brought no file — Vite's `publicDir` is the public `assets/` alone. Now `supporterPlugin.ts` serves
`supporter/assets/`, laid out as `assets/` is, at the same URLs — its
`audio/music/styles/x.mp3` is `/audio/music/styles/x.mp3` — so a style names its track as every
style does. On
the dev server by a middleware before the public folder; in a build carrying the styles
(`BOLLFORT_SUPPORTER=1`) copied into `dist/`, and a default build copies nothing. A file shadowing a
public one fails the build; the package's tests check every audio file of its own is a style's
track and credited, and none shadows a public file. The in-game Credits list a supporter track only
in the admin mode, where the manifest has it; `CREDITS.md` never does.

With it, `?supporter=1&page=NAME` opens a developer's page the package brings (`SUPPORTER_PAGES`,
the stub's third list, empty in public): a style's sketch while it is designed, kept private with
the style rather than in `main.ts` as the public styles' sketches were.

**The seam had never worked on Windows.** Vite's module ids have forward slashes there too, and the
plugin compared them with `path.resolve`'s backslashes: the stub was never answered, and the guard
failing a build that reaches into `supporter/` never fired. SP1b was checked on Linux. Both are
compared as Vite writes them now (`normalizePath`); the package's test that the stub is answered
found it. And a clone on Windows took CRLF endings from `core.autocrlf`, which prettier refuses:
the checkout here is set to LF.

**The first supporter style built** (the same day, SP4's first): designed with the user, sketched
on such a page in two rounds and built in the package, its design and its record in
`supporter/docs/`, not here, since the style itself is private. Two things learned for every style:
a gun must stand on a block filling its footprint, or open gun space is hard to see (the user,
from the sketch, as Mythos's testers the same day); and a climax drawn at the screen's edges must
be kept to the sea beside the map, measured from `tileX(view, 0)` and `tileY(view, 0)`, or at a
tight window it covers the islands' outer rows. The sketch page was removed once the style was
built; the `page` hook stays for the next.

## 16i. A style's own sounds (2026-11-15)

A supporter style asked for a sound of its own (`supporter/docs/`): a clock striking where every
other style ticks over a phase's last seconds. Until now a style could bring a track and nothing
else. Now `StyleData.sounds` holds sounds by the shared cue each stands in for while that style is
the look on screen (`STYLE_SOUNDS` in `config/src/audio.ts`). There is one so far, `countdown`,
which replaces the countdown's tick. They are added to the manifest as the tracks are
(`withStyleSounds`, beside `withStyleMusic`), credited by their files, listed among the sound
effects in the Credits, and loaded and decoded with the other sounds.

`MatchAudio.frame` asks the player for the phase's look's own `countdown` first (`playStyle`,
optional on `Cues`) and plays the tick only when there is none, or when its file is not there. So
the sound follows the look on screen: a match built in one style and fought in another ticks in
one phase and strikes in the other. No public style has one, and `audio.manifest.json`'s
`styleSounds` is empty. The supporter package's test that every file of its own is named and
credited covers sounds too. The countdown and the manifest each have a test.

## 16j. The island zoom (2026-11-16)

**The tester's wish**: to zoom in on one's own island while building, to see the wall better.
Discussed with the user before building: zooming can confuse, and the other islands matter while
building — above all in a team match, where people build on their teammates' islands — so it is
an option, never forced, and combat always shows the whole map.

**The design** (the user's):

- **Two states only**: the whole map, or the player's **own** island fitted to the screen. No
  other island (helping a teammate is done from the whole map, one click away), no free zoom, no
  panning.
- **A magnifier on the island's bottom-right corner** (`zoomButton.ts`), in the build and cannon
  phases. It is the mouse's way to zoom, since the wheel already turns the piece and the rule is
  that a controller only does what the mouse can. It is also the hint that the zoom exists. With
  a pad in use it wears the glyph of the controller's new **Zoom** action (RB by default; saved
  bindings without it take RB or the first button free, `parseBindings`).
- **A setting**, Island zoom, in Options and the pause menu: **Off** (no button, the game as it
  was), **Start out** (the default) and **Start in**. The chosen state is applied as **every
  build phase** opens, behind its "Rebuild" banner. The user's case: open each build phase on
  one's own wall, zoom out to help a teammate, and be back on one's own wall after the next
  barrage. A setting changed during a build or cannon phase takes effect at once.
- **From the first build phase on**: the opening (castle choice and first cannons) and a
  continue's castle choice show the whole map, which is what the player decides by. The cannon
  phase after a build keeps whatever the build phase ended on. The move out is made as the
  cannon phase closes, before "Fire!".
- **The island is never under the HUD**: it is fitted below the bar and above the corner's
  buttons, with a tile of sea round it (`art.camera.islandMarginTiles`), at most 4× closer
  (`islandZoomMax`). The camera keeps the board's edges on screen, which pushes an island on the
  board's edge off the middle, so the zoom is eased back until the island is whole in that frame
  (`islandShot`).

**How it is built**: `islandZoom.ts` is pure and tested — the stages (`zoomStage`), the state
through a match (`IslandZoom`), the fit, the move from the map to the island (the island's middle
moving steadily as the zoom grows in proportion), the magnifier's and the big timer's spots.
`placeShot` (`camera.ts`) is the scene's camera placement as a pure function, and a shot may
now put its focus at a screen point (`at`). **Two paces** (the user's, after the first build): a
move the player asks for — the magnifier, a controller's Zoom, the setting changed — takes 280 ms
(`islandZoomMs`), since it is made under the build clock; a move the phases make — in behind
"Rebuild", out before "Fire!" or for a castle to choose — takes 3 s (`islandAutoZoomMs`), calm
like the opening's pull out (3.5 s of its 5 s intermission), and still done within the 4 s
banner. A press during a calm move finishes it at the quick pace. Either is a cut under reduced
motion: it is asked for, not imposed, so it is not left out. While the camera moves,
the ghost stays under the mouse (`Controls.followCamera`); a controller's ghost keeps its tile.
When zoomed in, the big timer's spot in open water is off screen or under the island, so it
goes into the sea beside the island's shore at the size the whole map gives it (`timerBeside`).
Out in the middle of that strip of sea it sat on the neighbour's island. A How to play page in
Building shows the magnifier at work. The pause menu, one row longer, is 759 px tall at
1280×800.

**Measured in the page**: at 1400×900 the zoom is 2.7× at eight players, 2.0× at three and four,
and 1.3× at two, where the islands are already large; on the Deck's 1280×800 at eight the island
fits whole (by screenshot). Display only: the sim,
the protocol and recordings are untouched. Not yet played by the users.

**The mouse wheel as the zoom** (the user's, the same day): a setting, Mouse wheel, beside the
island zoom's in Options and the pause menu — **Turns piece** (the default, as before) or
**Zooms**: up zooms in, down out, as games do, wherever the magnifier would; the right button
still turns the piece. The wheel sets a direction rather than toggling (`IslandZoom.zoomTo`), so a
run of a wheel's or a touchpad's events makes one move and one sound, with no threshold to tune;
a sideways scroll does nothing. With the island zoom Off the wheel turns the piece again rather
than doing nothing (`wheelZooms`). How to play's mouse and zoom captions follow the setting.
The extra row made the pause menu 804 px tall on the Deck's 800; under 860 px of height its
padding and gaps are tighter, 763 px. Checked in the page: wheel up 1 → 2.7× at eight players,
down back to 1.

## 16k. The settings in tabs, and the pause menu's Options (2026-11-16)

**Why**: with the Mouse wheel row the settings were ten rows in one column, and the pause menu,
which carried them under Resume, was 804 px tall on the Deck's 800 (a tighter padding below 860
px got it to 763). A player away to invite back adds a row of buttons beneath, so a dropped
player would have pushed it off the Deck's screen again. Asked whether to make tabs, I advised
tabs for the settings only, and a short pause menu of the match's own things that opens them;
the user agreed, the volumes in a tab too.

**Built**:

- **The settings in three tabs** (`settingsRows.ts`), the same for the menu's Options and the pause
  menu: **Display** (Language, Graphics, Motion), **Sound** (the two volumes, Style music) and
  **Controls** (Island zoom, Mouse wheel, Tower emblems, Controller). Tower emblems is about the
  cursor more than the controls, but a fourth tab for one row was not worth it. The pages share
  one grid cell, the others only unseen (the lobby's `.tab-panels`), so the panel keeps the tallest
  tab's height, 367 px at 1280×800, and Close does not move as the tabs change. A hidden page
  must stay a flex column, or it measures shorter without its gaps and the panel jumps.
- **The tab last shown opens again**, for the session: someone who keeps changing the volume lands
  on Sound. A tab is shown as soon as it is focused, so a controller walking along the tabs sees
  each without pressing it, and the tab shown is the window's main control (`data-main`), where a
  controller's focus starts — the first in reading order would otherwise reset it to Display.
- **The pause menu** is Resume, then Options, Looks and How to play in a row, Invite back, Leave
  match: 341 px tall. Options opens the menu's own window over it (`openOptions`, now returning
  its closing), which goes as the match resumes, as How to play does. Since the window is built
  fresh each time, the pause menu's refresh of its rows went, and with it `refreshSettingsRows`,
  `refreshVolumeSliders` and `syncChoices`; and the tighter padding for short screens.

Checked by screenshot at 1280×800, in German and English: each tab, the pause menu, Options
over it, Esc closing both, a language change keeping the panel open on its tab, the tab
remembered on reopening. Not checked: a real controller walking the tabs.

## 16l. Screen shake, a frame rate cap, mute in background, Reset to defaults (2026-11-16)

Asked which options a game usually has that Bollfort lacked, I listed some; the user chose four:

- **Screen shake** (Display): Off / Low / Full, half the reach at Low (`displaySettings.ts`).
  Motion: Reduced still stops it with every other movement; this is for someone who wants the
  rest of the motion. The trailer's `&shake=` stands over the setting where given.
- **Frame rate** (Display): Unlimited / 60 / 30, a match's frames only (the menus' are few and
  cheap), for a laptop's or the Deck's battery. A frame not yet due is skipped whole; the match
  keeps time by the clock, so the next plays the time missed. The next frame falls due an interval
  after the last was, so a 144 Hz screen averages the cap rather than 48 (`frameDue`). Measured in
  the page: 59 frames a second, then 30 under the 30 cap.
- **Mute in background** (Sound): Off by default, as the game was — online a match plays on behind
  another window. On, the master gain goes to nothing while the window is hidden or another has
  the focus, without touching the corner's mute (`Audio.setAway`, `app.ts`). Not tried live.
- **Reset to defaults**, under every tab, asking once more as Leave match does: every setting in
  the tabs as the game comes, but the language (reset into one they cannot read, a player could
  not find their way back) and the controller's buttons, which have their own Restore.

The three settings are made by one helper, `storedChoice`, rather than written out by hand as
each older setting is. Display is now five rows, so the panel is 471 px tall at 1280×800.

## 16m. The browser's tab: icon, title, a question before leaving a match (2026-11-16)

The browser version had no icon in its tab: nothing named one, so the browser asked for
`/favicon.ico`, which the server answers with the page itself (any unknown path is `index.html`).
Asked what else was easy for the browser, I listed four; the user chose three, and left out link
previews for shared room links, whose picture needs the server's own address.

- **The icon**: the red B the desktop app wears, `assets/store/shortcut_icon.ico` (16 to 256 px)
  and `.png` (512 px), named in `index.html`. The server sent the `.ico` as a binary blob, so it
  has its type now, `image/x-icon`.
- **The title** (`pageTitle.ts`): "Bollfort · Room CODE · 2/4" in an online room — the people at
  the table of its seats, for a host waiting in another tab — and "Bollfort · Paused" in a paused
  match; "Bollfort" otherwise. A local table has no code and says nothing more.
- **Asked before leaving**: while a person plays a match, not watching, knocked out or done, the
  browser asks before the tab is closed, reloaded or left by Back, which would end it, and online
  give up the seat. Never in the desktop and Steam apps (Electron in the user agent): there a page
  asking stops the window closing without a word. The game's own Leave match never reloads the
  page, so it is not asked twice.
- **A description and a theme colour** in `index.html`, for search results, link previews' words
  and the browser's bar.

Checked in pages: the titles on the menu, in a match, paused, and in a room on a server of its own
before and after a guest joined; the question asked as a match's tab closes and not on the menu.
Not tried in the desktop app.

## 16n. Style music: on or off (2026-11-17)

The user's rule, in place of the three choices of 2026-10-27 (always, half the time, never) and the
pause of `styleTrackPauseRounds` after a track had played: **on**, a style's own track plays at
every look that has one; **off**, the shared music only. And whatever the setting, **the music
changes at every change of look**: where the look starting is in the style whose own track just
played — building and combat in one style — the shared music plays instead, so the same track is
never heard across a change. No roll, no pause.

The rule is `lookTrack` (`styleMusic.ts`), pure and tested: the style, the look's shared music, the
track the last look played, and the setting. `MatchAudio` keeps the last look's track for the
next, and a look restyled from the pause menu chooses again against the track before it.
`styleTrackPauseRounds` is gone from the manifest and its schema. A choice saved before is read as
the nearest: always and half the time as on, never as off. The setting's texts say the rule in all
three languages.

## 16o. A style's track resumes within a match (2026-11-17)

The user's: a style chosen for one look played its opening bars every time that look came back,
every round. Now **a style's own track picks up where it was left** when its look returns, and
**every new match starts each one from the top**. Only the styles' tracks: the shared music is
drawn afresh from its variants and does not tire (the user's). Victory and defeat are shared cues
and start from the top as before.

`TrackPlaces` (`trackPlaces.ts`, tested) keeps each style track's position by file. `Audio.music`
notes where the outgoing track was as its crossfade begins — where it was last heard in full — and
sets a returning track's element to it before the file loads, which Chromium takes as the start
position (checked against an object URL as the engine plays them: set to 42.5 s, it read 44.0 s
after 1.5 s of play). `matchScreen` calls `audio.restartStyleTracks()` as each match's audio is set
up. Kept in memory only, never saved.

## 16p. A wall hit's chips in their owner's colour (2026-11-19)

A destroyed block's `owner` (`Debris`) is its player, from 0, or −1 for no one's — `matchScreen`
makes it from the island's number less one. Eight styles read it as from 1, as the board numbers
walls: Anime, Cartoon, Christmas, Mythology, Noir, Pirates, Sports and the Wild West threw the chips
of a wall hit and of a swept block in the **next player's colour**, and the first player's grey.
Anime's `lastHitBy`, which names the attacker in a castle's cut-in, was keyed one player off the
player its reader asks for. Each now reads the player as given; their helpers already took a
negative owner as no one's. Found building a supporter style, whose package had the same slip in
nine styles and is put right in its own repository.

## 16q. A filtered layer cut true by the wipe's scissor (2026-11-19)

The user saw a supporter style break up in every change of look to or from it, worst
with the island zoom on. Its fluid is a displacement filter over its board's layers, and a wipe is
cut by the GL scissor (13o), a box in the canvas's pixels. A filter first renders its layer into a
texture of its own, which WebGL draws flipped (Pixi's `RenderTargetSystem`: inverted for a target
not the root), so the box cut the wrong part of it and cleared a pooled texture only in part:
above the banner's line its fluid, tissue and walls were gone, its cells floating on the
backdrop, and under the zoom, which moves the layers' bounds every frame, it broke up.

For the wipe's two passes `Scene.render` now wraps the renderer's `renderTarget.bind`: before each
binding, the scissor is turned on for the canvas (`isRoot`) and off for anything else, so a filter's
offscreen pass is drawn and cleared whole and only its result on the canvas is cut. The binding is
put back after the passes. Masks were the other way, at the cost 13o measured; the scissor is kept
for every look. Seen in screenshots of another supporter style to it and back, watched and with the island
zoom starting in. Cyberpunk's bloom, filtered too, takes the same path.

## 16r. The Drone Tower, in the Rapid Cannon's place (2026-11-20)

The user's design, to replace the Rapid Cannon, the plainest tower (docs/SPECIAL_TOWERS.md §2.10,
§5 DR): a tower **no click fires**. A barrel for each cannon it cost, as the Rapid's, each launching
by itself whenever loaded, at least 250 ms after the last, at a wall drawn at random within 4 tiles
of its owner's **last shot** — the anchor, a player's (`droneAnchor`), kept from phase to phase,
none until the first shot, and then it holds fire, as it does with no wall in reach. Sending the
cursor was weighed and dropped: a new action, longer recordings, and every client told where a
rival aims; the last click is already in the log. Its missile flies as a cannon's shot from the
tower, and a Lullaby's sleep shuts it down for its length (the user's). Built in the sim
(`drone.ts`, `launchDrones` after each tick's actions), the anchor hashed only once a player has
one, so every older match hashes as before; protocol 37.

**Why it pays** (the user's point, measured): a bot fires at most one shot every `fireIntervalMs`
and a person as fast as they click, so guns stand loaded and unfired — 26% of the time at Level 5
and 36% at Level 3 in bot tables, 16–22% for people in the recordings. The drone fires beside that
limit. **Balance**, Level 5, 96 matches a pairing: at a cannon's flight it won 77 / 84 against no
tower, far too strong. **A wider radius made it stronger, not weaker** (2.5: 67 / 76; 6: 76 / 91):
a small circle runs out of walls and holds fire, and every wall scores, breach or none — the
radius sets how often it fires. The flight is the lever: **×1.6** gave 61 / 67, head to head 55,
and against every other tower at its cost a mean of 48 and 55 — inside the evened-out towers'
44–56, level with the Rapid Cannon (51 / 51), whose own 54 / 67 the same seeds reproduced. At
Level 3 it gains more, 68 / 74, as its worth predicts.

**Seen** (`render/drones.ts`): a drone per barrel circling the tower in the towers' layer, one shape
for every style, its frame dark and rotors in the owner's colour (all in that colour, it was lost on
its own ground); parked on the tower asleep, inert or out of combat; one shared missile from where
its drone was, smoke and flame behind, the styles drawing none (`withoutInstantShots`), the ring
where one lands drawn for its owner. The area round the anchor outlined for its owner in combat,
for the user's tests. The menu's preview has a cannon beside it fire the aiming shot. Heard: the
user's `tower_drone.mp3`.

**Decided** (the users played and approved it): it **takes the Rapid Cannon's place**. The Rapid
Cannon is out of the default ruleset (`RETIRED_KINDS`), so never offered or drawn; a choice of it
remembered by a table, a tournament's save or sent by a room's guest becomes the draw or none
(`botSpecial`, `seatTowers`, the room). Its rules stay for the recordings. Tower of Babel asks for
the nine played (`PLAYED_KINDS`). Rapid fire became **Look, no hands!** (`HANDS_FREE`, medium): a
drone missile opens a rival's sealed castle — in bot play in 8 of 8 matches at Level 5 with cost 3,
4 of 8 with cost 2; a count of missiles or walls was routine at cost 3 or out of reach at cost 2.

## 16s. The end screen's walls, accuracy and points; the push onto the winner from the zoom (2026-11-20)

The user's, after a match with the Drone Tower. **The standings' columns**: the most castles held
at once went (good players all held four), and the wall column, ambiguous, became two under one
heading — **walls destroyed** on opponents' islands and **walls lost** of one's own — each figure
broken down by player on hover, from the awards' own count (`MatchLog.brokeOf`; a team's walls
broken by a teammate count as neither). **Accuracy**, the share of shots fired by a click that
knocked down a wall (a wave or a Lightning chain once however many fell; a Drone Tower's missiles,
not aimed, left out), and **points** broken down on hover into ground, guns and walls, summed from
each resolution's result — together the score, which a whole match's test checks. Tooltips of
several lines (`data-tip-lines`). Seen at three, eight and in teams of two in German: the panel
holds them at its width.

**The wall count missed three towers**: it counted only shots landing, so a Lightning strike's, a
Laser beam's and a Subwoofer wave's walls were in neither the column nor the awards (Wrecker,
nemesis). They are counted as they fall now (`lightning_struck`, `laser_fired`, `wave_ended`).

**The push onto the winner** started from the whole map, so a player zoomed in on their island for
the last build saw the view snap out and push back in. It now starts from the camera as the match
ended (`winnerShot`'s `from`): the winners' middle glides from where that camera showed it to where
the whole map does as the zoom goes from it to `winnerZoom`, the same view at the end as ever, and
the same push as ever from the whole map — tested so: the first frame is the camera as it stood.

A dev fast-forward kept no summary — its events dropped, the end screen showed the points alone —
so `&snapshot=game_over` now notes them into a `MatchLog` the match screen takes up
(`LocalMatch.fastForwardLog`): the whole results screen without playing a match.

**The nemesis said "You's nemesis"**: the award put the victim's name into "{name}'s nemesis", and a
local match names the viewer's seat "You". The viewer as victim reads "Your nemesis" now, "{n}
blocks of your wall" (`awardCandidates`' `humanPlayer`).

**A static file was read to its end, however long it was by then**, behind a `Content-Length`
taken from its size as the request came: a file rewritten longer while being sent put its new tail
on the kept-alive connection after the response, and the next response on it failed to parse — the
server's ETag test, failing once in CI (2026-11-20). Exactly the bytes announced are read now.

## 16t. The drones by style (2026-11-20)

The user's: the Drone Tower's quadcopter (16r) looked wrong in most styles. **Each style draws its
own drone now** (`Theme.drone`, a `DroneLook`; `render/droneLooks.ts`, the Wild West's in its
folder), the user taking the first suggestion for every style but Sports: plain discs in Minimal
(kept simple, the user's), one pixel-art falcon for Medieval and Night (the same model, the user's:
the two differ only in the time of day), the quadcopter lit in neon in Cyberpunk and drawn as a
drawing in Blueprint, a carrier pigeon, a toy-brick quadcopter, a stained-glass butterfly, a spinning
bonbon, a bat in a halo, a paper crane, a spinning beer mat, a winged quaver, a beige office gadget
with a sticky note, a squid, ball lightning, a biplane, a robin, a moth fluttering off its course, a
camera drone in Sports (the user's), a gull in a bandana, a mascot familiar, a black-figure owl and,
in the Wild West, vultures. The missile stays one for every style (the user's).

Where they fly and park is shared as before; the drone of the look in front is drawn, as the
towers' colours are. A drone is three stamps a pose — a body in the style's colours, a mark in white
tinted the owner's colour (grey while inert), ink over both — so a robin stays brown with a breast
in its owner's colour; a beat of a few frames on the match's clock (still under Reduced motion);
facing its course, turned in quarter turns to keep pixel art square, mirrored for a drone in
profile, spinning or fluttering as the look says; a soft shadow while it flies, but where a style
has none to give. **Outlines at half the quadcopter's width** (`droneLine`): at a tile's fourteenth
they filled a pigeon's body to its middle, seen at once on the overview page, `?drones=preview` —
each style's drone enlarged in every pose, then a tower of three on its own island, parked and in
orbit, and one style live. Looking there also broadened the crane's, owl's and butterfly's wings,
swept the moth's back, and gave the squid four thick arms and two tentacles, its arms before a
pink block on the reef. A test draws every pose of every look at two tile sizes.

## 16u. The dependencies brought up to date (2026-11-21)

Every dependency moved to its latest release within its range, while Valve answers: Pixi 8.21 →
8.23, Vite 8.3.8, Vitest 5.1.1, `ws` 8.23, zod 4.6.7, eslint 10.15, prettier 3.10.1, tsx,
`typescript-eslint` 8.73, electron-builder 26.18.1 and the types. **Electron's pin moved within
44, 44.5.1 → 44.11.5**, for the one advisory that touched what ships: a high one, the mitigation for
compromised eMudhra intermediate certificates (`<44.9.1`). Electron 45 waits: 44 is supported until
47 is out, about early 2027. What `npm audit` still names is one moderate advisory of `minimatch`
inside electron-builder's build-time chain, which only `--force` clears, by another electron-builder
major — not worth it for a tool that only reads our own globs.

Left pinned, each for its reason: TypeScript at 5.9.3, since `typescript-eslint` 8.73 accepts
`<6.1` (TypeScript 7 is out of reach); Playwright at 1.63.0, for the browser cached here (12zh);
koffi at 3.3.7 and `steamworks.js` at 0.4.0, the versions proven on 480, not to be moved before
they can be tried there again.

**Pixi's change, measured**: every style's board, the 24 public and the 10 supporter ones, in a
build and a combat phase at two sizes (`?icons=boards&supporter=1`, 136 images), six runs before
and three after, a pixel counted only if it changed in every new run and in no old one (13zv's
method; three old runs against the other three, as a control, gave 16 pixels of noise). After the
update: 2 pixels, on a board whose control showed 8. The boards are unchanged. Pixi 8.23 bundles
the original `colord` in place of its fork, so the licences tool's text for the fork is gone with
it. `npm run check` passed (1,493 tests), and the desktop app on Electron 44.11.5 started and served
the game.

## 16v. The supporter styles reviewed; the final round's label in the skin's accent (2026-11-21)

While Valve answers, the ten supporter styles were reviewed without the users, in headless Chrome:
each in its menu, a build, cannon and combat phase, the final round's climax, eight players at the
Deck's 1280 × 800, the push onto the winner and the end screen — 80 screenshots, no page error or
console warning — and `&perf=1` in a watched eight-player combat, two runs each alternating with the
Wild West and Chocolate. All ten at 60 fps, rendering 1.3–2.5 ms a frame against the Wild West's
1.8 and Chocolate's 3.0, rebuilding 1,060–2,280 vertices a frame against 1,600 and 5,640; stutter
0–2 frames in 30 s, as the two. The figures per style are in each one's doc in `supporter/docs/`.

**What it found**: the big timer was the default light grey in all ten — every public style has its
own — and all but vanished on the light boards (Sky Islands' clouds, Subway's map, Petri Dish's
agar). Each now has one of its own, designed with the review (the user's: "they deserve it"). And
**the final round's label took the page's gold** (`--accent`) whatever the skin, faint on every
light bar: the Wild West's and Parchment's nearly invisible, Subway's, Petri Dish's and
Manuscript's faint. **It takes the skin's `--hud-accent` now**, in every style (the user's, over
fixing only the faint ones): the root's accent is that gold, so Minimal and Medieval are unchanged;
Cyberpunk's turned pink, the Wild West's red, Parchment's oxblood. Petri Dish's award titles a size
smaller on the end screen, its marker's hand being wide.

**The end screen's award titles fitted to their cards** (the user's, from the same review): in
German "Großgrundbesitz" ran past its card's edge in the looks with a wide heading face (Egypt,
Minimal, the Wild West), and "Erzfeind von Bot 3" wrapped in every look. A title now keeps to one
line and is shrunk just enough to fit (`fitText.ts`, its arithmetic tested): measured as the
summary is written — hidden while held back, but laid out — and again when the screen's size
changes (a `ResizeObserver` on the screen, not the window, since nothing tells the end screen a
match has gone), when the fonts have loaded and when the summary unfolds. **Measured again after
each shrink**: a letter spacing set in `em` on the heading reaches the title as fixed pixels, so
one pass left "Großgrundbesitz" 9 px too wide. Down to 11 px; a title too long even there, a long
name, wraps as before. Seen in German, Hessian and English at 1280 and 1000 px wide: the German
titles at 12–13.6 px, the English ones untouched at 16.

## 16w. Every style measured; the readout's own cost; Night's and Pixel's layers kept (2026-11-21, PLAN §11, PF1–PF2)

**Every style measured** (the user's question, whether Chocolate was the dearest): `&perf=1` in a
watched eight-player combat (round 3, seed 3, 1600 × 1000, headless Chrome with the GPU on, the
user's video sharing it, so the figures compare rather than stand alone), the dearest run twice.
Drawing a frame, effects and render: **Night 5.8–6.5 ms, Pixel 4.9–5.3, Sakura 4.4–4.7, Halloween
4.5–4.7, Chocolate 4.5**; Cyberpunk, Oktoberfest and Opera 3.5–3.8; the Wild West 2.4; Minimal 0.8;
the supporter styles 1.9–3.5. Every style at 60 fps; Sakura stutters 5–6 times in 30 s, its walls
drawn again whole at a hit (26 000–42 000 vertices; render 12 ms at the 99th percentile). Vertices
rebuilt are not the cost (as 14zo found): Sakura's shots, 4 000 a frame, measured 0.07 ms there.

**PF1, the readout's own cost.** `PerfMeter.beforeRender` walked the whole stage each frame for
the drawings changed, 68 ms a second of Night's frames (1.1 ms each) by a CPU profile, outside the
sections it times — so the section figures were sound, but the frames were slower than without
it, most in the styles of many nodes. **Built**: each `Graphics` adds itself to a set as its
drawing changes (`onViewUpdate`, hooked as the readout is switched on at the page's start, before
any match's drawings), and only those are looked at. The readout's whole cost in Night's profile:
4 ms a second. The figures checked against the walk's: the same drawings, the same vertices and
frames rebuilt within a run's noise (Sakura's sea-life drawing counted in 1 533 frames once, 1 731
the next, 1 755 and 1 785 on the walk).

**PF2, Night and Pixel.** A profile (bots on the page's thread under `&snapshot=`, alike for every
style) put Pixi's work per node first: `updateTransformAndChildren` 57 ms a second, the
render lists gathered again, children taken off and put back. A probe counting changes of
structure found **the walls' layer filled again whole at every hit** — 31 279 sprites in 120
frames, a frame in three of an eight-player barrage — the craters' at every new one, and the
effects', lights' and flock's every frame (the flock inside the territory's render group).
**Built**: `SteadyChildren` (`render/stamps.ts`), a container's children set again in order and
changed only where a fill differs from the last — the pools lend their sprites in order, so the
same sprites come back in the same places — used for those six layers. Re-adding children gone
from the profile (24 ms a second), `updateTransformAndChildren` 51 → 32, the page's thread idle
about 60 ms a second more. **Drawing a frame: Night 5.8–6.5 → 4.9–5.1 ms, Pixel 4.9–5.3 →
4.3–5.1**, three runs each. Looked at against the old code in five scenes each: alike.

**Tried and reverted**: spares kept at no opacity instead of hidden or taken off — the layers'
pooled sprites, the particles, the torchlight's discs — since hiding (`visible`) is a change of
structure in Pixi too, and the particles grown 32 at a time. The render was 0.6 ms a frame dearer
(Night 4.0–4.2 against 3.1–3.6): the unseen still go through the render, the discs under a bloom.
And not every frame's gathering can go: any `Graphics` redrawn in a group gathers it again (14ze).

**Dropped as not worth the effort for now** (the user's): the water's texture swapped on every water tile (some 10 000 at eight
players) every 140 ms, some 70 000 sprite updates a second (`updateRenderable`,
`packQuadAttributes`); drawing its eight frames whole would cost memory and redrawing whenever
the view moves (the island zoom), for a few tenths of a millisecond, unmeasured. The surf's
opacity set on each tile every frame stays: a parent's opacity changes each child in Pixi all the
same. PF3, the walls drawn again at a hit, and PF4 stay in PLAN §11 for later.

## 16x. The users' feedback of 2026-11-21: a hover text's scrollbar, three styles' contrast, the banners' lower line

**A favourite's heart in the looks' last column** opened its hover text centred and ran 9 px past
the grid, which scrolled sideways (reproduced in Chrome with its scrollbars shown, at every width
from 1000 to 1960 px). Two errors in `placeTip` (`app.ts`): the clipping box was measured with its
scrollbar, about 15 px wider than where it clips, and the text's width without its padding and
border, the `::after` being content-box (`* { box-sizing }` does not reach a pseudo-element).
Both corrected: 0 px over, English and German.

**Three supporter styles' contrast**: Carnivora's breached plant (green on moss), Petri dish's
breached nucleus (pale grey on pale pink) and Egypt's valid cannon square (green on its green
fields), each as the users chose from options (`supporter/docs/`).

**The banners' lower line** — the style's words under the call — was too small to read as it
passed. The options weighed: a larger font; the banner slower in the middle of the screen and
faster at its ends, the crossing's 4 s unchanged; or a longer `transitionBannerMs`, a rule that
would slow every phase change, so not taken. **Built, both of the first two** (the users'
choice): the line 0.85 → 1.15 rem and in the text's colour rather than the muted grey (news
1.1 → 1.25 rem), and the crossing eased, `effects.bannerMiddleSpeed` 0.6 (`crossing` in
`transition.ts`: speed 0.6 of the average in the middle, 1.4 at the ends), so the middle third
of the screen takes 46% of the crossing, 1.8 s, where it took 1.3. The client's only: the sim
still holds the phase for the same ticks, and the wipe, the sweep and the drains follow the
banner, so they keep its pace. This tempers 10's "constant speed, no dwell": it still never
stops. Looked at in all 34 styles' banners: no style sets the line's size but Manuscript, and
every one reads in its own colours.

## 16y. A style shown large, in play; the Fortified Tower explained and told apart (2026-11-21)

The users' feedback of 2026-11-21, its questions asked before building.

**The style preview.** A magnifier on every style's card in the gallery (`.zoom`, not on Random;
a click does not choose, as the heart does not) opens the style large over the gallery
(`styleShowcase.ts`), from the menu and the pause menu alike. Of a short bot match looping, staged
scenes, or the hover's island enlarged, the users chose **staged scenes**, and of four, two:
**the barrage and the "Rebuild" banner**, and **building and sealing**; the board, its banners and
its corner piece, no score bar nor timer; **the style's music** in place of what was playing,
which comes back on closing (the three styles without a track leave it be), and no sounds.
`styleShow.ts` plays them with no drawing: a real two-player map (seed 5, the stills' clear noon),
each player's castle nearest the middle chosen and three guns placed nearest the rival by the
rules' own actions, then a loop of about 17 s — each fires three at the middle of the other's
facing wall and one into the channel (`fire`, `resolveImpacts`); the banner crosses as the game's
does, eased; the breaches are laid again in pieces of one or two, the first player's each held as
the piece in hand first; both sealed, and the barrage again. The drawing is the
match screen's own: a `Scene` in the style's two looks, `BoardEffects` for the ground draining
under the banner and flooding back as each castle seals, the banner from `phaseBanner` (taken out
of `Hud.announce` for it). A style made for one look shows the gallery's choice in the other
(`looksFor`), though every style now serves both. Looked at in Medieval, Cyberpunk, Egypt, Anime
and the Wild West: no page error. A clock that began at tick 0 on a board set up to tick 450 held
the barrage's shots in the air for 15 s; the test now asks the banner within 7.

**The Fortified Tower** (docs/SPECIAL_TOWERS.md §2.11): its text says it plainly, "Indestructible
wall that fires as a cannon. The only tower you can place on walls: set it into your ring."
(German and Hessian alike); the tower menu's preview opens on the ring whole, holds the tower's
square over the wall and sets it down there by `placeCannon`, then fires; and Minimal draws it
with battlements round a smaller gun, where its gun had covered the 2×2 whole and looked an
ordinary cannon.

**Then, from the users' first look** (the same day): the preview takes **the whole window**, as a
match's board does, its name and Back floating over the top corners, fitted again as the window
changes, and **a click anywhere** on it goes back to the gallery; it had been a panel at most
1200 × 640. And **no fade between loops**: the repair lays
back exactly what the barrage took, so the sealed board goes straight into the next barrage on
the same board, combat again, nothing put back from a copy (tested over two loops in a row, six
blocks lost and laid back in each); a loop is about 15 s.

**And smoother** (the users': the banner stuttered in some styles, Electric among them). Measured
in headless Chrome with the GPU on, frame times from opening through two banners: the banners
themselves ran at 16.7 ms throughout; the stutter was elsewhere. **The gallery's card pictures**
were still being made under the preview, each a renderer of its own (shaders compiled, pixels read
back), 1.3 s of the first five: they now wait while a preview is open (`holdPreviews`), and the
slow frames fell from 30 to 4. **The banner's first layout**, made as it was needed, took 70 ms of
one frame in Minimal: it is made as the preview opens, hidden above the window, its height measured
then and as the window changes (the same in a match is PLAN PF5). **The opening's** first frames,
the style drawn and rendered for the first time (Electric 83, 33, 117 ms), no longer jump the
barrage: the show's clock waits until a frame comes in under 25 ms. And a paused match under a
preview no longer renders its unseen board. Electric, Minimal, Cyberpunk and Medieval after: no
frame over 16.8 ms in either banner, every slow frame within the first 350 ms, which the clock
waits out, but a dropped frame (33 ms) now and then outside the banners. Promoting the banner to
a layer of its own (`will-change`) changed nothing measurable: Chrome already composites it.

## 16z. The Fortified Tower kept: ten towers, Rock solid, the menu's strip, the team names (2026-11-22)

The users' tests of the Fortified Tower (docs/SPECIAL_TOWERS.md §2.11) went well, and it stays, a
tenth tower beside the nine — none replaced. Its trial status went with the decision:
`TRIAL_KINDS` is gone, and `COUNTED_KINDS` is every kind but the retired, ten.

**Tower of Babel** asks for the ten (its texts in all three languages say so); a player who bought
the nine before has one to go. Its icon had laid every emblem in `EMBLEMS` on a grid of three by
three, the retired Rapid Cannon's and the Fortified Tower's among them — eleven, the last two
below the frame's picture: it lays the ten counted in rows of three, four and three.

**Rock solid** (_Felsenfest_, _Felsefest_; `ROCK_SOLID`, medium, the 36th, after Bass drop): own
three Fortified Towers at once, each laid over at least two of its owner's wall blocks. The name was
proposed with another condition — rivals' shots striking the tower N times in one combat phase —
which the user turned down as asking the rivals to play badly, and gave this one. The board no
longer shows the wall a tower replaced, so `placeCannon` tells it: `wallsCovered` on the
`cannon_placed` event of a Fortified Tower (events are the page's own, never sent nor hashed: no
protocol change). The watcher keeps the seat's towers that qualified and counts those still
standing as each is placed, so a continue's wipe takes them from the count. The thresholds are
config (`towers` 3, `walls` 2) and `achievementProblems` refuses more towers than `maxOwned` or more
walls than the dearer footprint covers. Its icon: three Fortified Towers set into a wall.

**The tower menu**, laid out for ten choices (none and nine towers, two rows of five), showed the
Fortified Tower alone in a third row. Of three layouts — no tower moved out of the grid into a strip
above it, six columns, four columns — the user chose **the strip**: the ten towers in two rows of
five, and above them **No tower**, beside **Random** in a bot's menu, both as wide as the cards
together (`.picks`). Where the panel is narrow the cards go two to a row, five rows, rather than
three to a row with one alone. Looked at in a person's menu (English) and a bot's (German) at
1600 × 900 and a person's at 600 wide; clicks on no tower and on a tower each chosen.

**The tournament's team names.** Every tower already had its pool (`towerTeams`), but several
collided: Fortified's _Granite_ was also an ordinary team name, its _Masons_ the Architect's, its
_Keystones_ and _Monoliths_ near-twins of the Architect's _Keystone_ and the Allerdickste's
_Monolith_, and the Drone's _Hornets_ the retired Rapid's. Each pool is drawn from apart, so two
teams of one tournament could have gone by one name. The user asked for the names to be dealt
where they fit best, ordinary names that suit a tower moved to its pool and new generic ones in
their place: Granite, Bastion, Boulder, Citadel, Fortress and Stone to the Fortified Tower (with
Battlements, Garrison, Holdfast, Parapets; its clashing four and Boulders, Bastions dropped);
Hornet, Wasp and Radar to the Drone (as Hornets, Wasps, Radar); Thunder, Lightning and Bolt to the
Lightning Tower (Spark dropped beside its Sparks); Frost, Glacier, Iceberg, Tundra to the Frost
Cannon; Cannon and Caliber to Big Bertha; Titan, Giant, Mammoth to the Allerdickste; Prism to the
Laser; Lunar to the Lullaby; Echo and Sonic to the Subwoofer; the Rapid's Hornets became Ratatat.
Twenty-six new ordinary names keep that pool at 298. A test now holds every name to one pool,
singular and plural alike, which the schema's comment had promised and nothing checked.

**Bots and random towers** needed nothing: the bots' draws, a person's never-chosen tower and a
tournament's fixed towers all draw from `offeredVariants`, which has offered the Fortified Tower
since it was added. **The store page's** text (docs/STORE_PAGE.md) says ten towers and lists it.

## 16za. A professional finish, GL1: the "real game" pass (2026-11-22, PLAN §11 item 10)

While Valve answers, a review of screenshots of the menu, the lobby, the loading screen, a match
at two and eight players and the end screen gathered what still makes the game read as a web page
rather than a game, and what would make it feel alive. Triaged with the user into three packages
(PLAN §11 item 10): GL1, this one; GL2, animation and liveliness; GL3, two ideas to measure first.
The ideas declined in earlier reviews were left out of it.

**The menu without text fields.** The first screen had a Name field and a room code's field, which
made it read as a form. The name is now **asked once**, on a first visit, in a small window over
the menu — "What should we call you?", the field, Continue (Enter too) — and changed after in
Options, whose Display tab opened from the menu has it as its first row. Of three places offered —
Options alone, the lobby's seat card (which online needs a rename message: protocol 38), or asked
once and then Options — the user chose the last. `shouldAskName` (`namePrompt.ts`) asks nobody
twice, nobody who typed a name before, never under Steam, and never a browser driven by a script
(`navigator.webdriver`), since the screenshot, store-art and trailer tools drive the menu in a fresh
profile; `?askName=1` shows it anyway. The name's storage moved into `playerName.ts`, which loads no
page, so Options' rows can read it in node tests. **Join by code** moved into Find a game, under the
list, Enter joining, disabled with the same hover text where no server answers (the Steam bench's
`joinByCode` opens Find a game first). The menu is one column of ways in — Single match, Find a
game, the tournaments, How to play and Options, Quit — centred between the title and a **footer**:
the Credits, moved from under the title where it looked like leftover markup, and the build's
**version**. `vite.config.ts` stamps it from the release job's `BOLLFORT_VERSION`, or else
`git describe --tags --always --dirty`; `versionLabel` writes `v0.11.2` for a release and
`v0.11.2+10 · 1a53b02` between them, `-dirty` kept, so a tester can quote exactly what they ran.

**The browser's tells.** Nothing in the menus is selected by a drag or a double click, and no
picture dragged off (`user-select`, `-webkit-user-drag`), but what is typed, the Credits and a
crash's report. The browser's right-click menu (Back, Reload, Inspect) shows nowhere but those
either; the board's own was already the piece's turn. The name and code fields have no spellcheck
nor autocomplete. In the desktop app: Ctrl and the wheel no longer zoom the page (a listener in the
page, Electron only — a browser keeps its zoom), pinching is limited to 1:1, and **packaged** there
is no application menu, so Alt shows no File / Edit / View bar and with it go the keys for reload,
the developer tools and zoom; from the repository the menu stays, for the developer tools. The
game window's **size and place are remembered** — the Steam build's in `steam.json` beside its
fullscreen (written now by merging, which had replaced the file), the GitHub build's play window in
a `window.json` of its own so the switches' writing cannot drop it — and restored only while at
least 120 px of it lies on a screen still connected and it is at least 800 × 500
(`windowPlace.ts`, tested), else centred at 1400 × 900. Fullscreen by default under Steam, for the
Deck, was already so (STEAM.md §3.5).

**The corner in a match.** Sound, Full screen and Pause had sat over every look in the menus' dark
slate with words, which clashed most on Parchment's paper. In a match they are now icons in the
HUD skin's box, edge and ink, at 45% until the pointer is on the row or a controller's focus on a
button, their words as hover texts (which the menus, where the words show, leave out) and as
`aria-label`s. The connection's badge beside them keeps its full strength, since it must be seen
when it turns red. Looked at in Parchment at eight players, hovered and not.

**The end screen.** The HUD's bar, faded to 30% behind the summary, still read "Game over" and
showed half-covered scores round the panel: it fades out entirely now, and comes back with Show the
board, as before.

Looked at in screenshots: the name's window, the menu after it, Find a game with its code row,
Options with the name, a match's corner in Parchment, the end screen. New texts in all three
languages (`nameAsk.*`).

## 16zb. A professional finish, GL2: alive (2026-11-22, PLAN §11 item 10)

GL2 had proposed points rising from each island at a resolution, the scores counting up, the rows
sliding as ranks change, and on the end screen figures counting up, the graph's lines drawn in and
"You win". Looked for before building, **all of these were there**: the island banners count each
seat's gain (`kind: 'gain'`), the roster's scores count up over `tallyMs` and slide as places change
(`Hud.shownScore`, `placeEntries`), the phase call's ranking counts too, and the end screen counts
its points from nought, draws its lines in (`line-draw`), brings its awards in one by one and says
"You win" (`end.youWin`). The review had judged from still screenshots, which show none of it. Two
things were new and are built:

**The loading screen.** "Preparing the board" had been gold words on black, the barest screen in
the game. It is now translucent over the menu's sea (`#backdrop`, still there until the match
starts), darkened towards the edges as the menu's is, with the title above the words in the
look the match opens in — the build look, whole: two looks at rest would be cut through the middle,
which the menu's glide is written never to show, and a glide during the board's building would only
stutter (`SplitTitle.still`). The rotation's opening is drawn before the screen, so the title and
the board agree for Random too. At the board's first frame the screen fades off over 400 ms rather
than vanishing — an opacity's transition, run off the page's thread, through the first frame's
warming of the hidden look. Looked at with the page's frames held back, so the screen stayed: Pixel
and Parchment.

**The winner by the headline.** The winner's shape in their colour, 1.45 em, before the headline,
set down with a small overshooting bounce as the summary is revealed (none under Reduced motion):
each sharer's in a shared win, a team's by its first member's as its row shows it, none for a draw.
Looked at in Minimal and Parchment.

## 16zc. A professional finish, GL3: measured, and dropped (2026-11-22, PLAN §11 item 10)

Two ideas were to be built only if measurements allowed. Both measured on the production build
(`vite preview`, so nothing recorded), in headless Chrome with the GPU on (`--enable-gpu
--use-angle=gl --ignore-gpu-blocklist`, which used this machine's integrated AMD Radeon: the
kind of GPU the 60 fps bar is set on), at normal speed and with the CPU throttled 4× by the
DevTools protocol as a stand-in for a weaker machine.

**A who-plays-whom card at the opening**, if it cost no time. The opening's four seconds already
carry the camera on the player's own island with "You are here", the phase banner and the pull
out to the map, so the only free moment is the loading screen. From the menu, with the audio
cached as a player has it, "Preparing the board" stood (from its appearing to its fade starting):

| Look, players | Normal | CPU ÷4  |
| ------------- | ------ | ------- |
| Minimal, 2    | 98 ms  | 481 ms  |
| Minimal, 8    | 158 ms | 499 ms  |
| Pixel, 4      | 416 ms | 1667 ms |
| Pixel, 8      | 518 ms | 1916 ms |
| Night, 8      | 512 ms | 1903 ms |
| Sakura, 8     | 393 ms | 1474 ms |
| Cyberpunk, 8  | 253 ms | 891 ms  |

Too short to read a roster on; the card could only have had time by holding the match back, the
condition it was not to be built under. And the lobby has just shown the table. Dropped.

**The demo behind the menu**, if the menu still held its frames. The demo replaces the page, so it
was approximated: the menu's markup, its panels and their `backdrop-filter`, laid over a running
demo under a 45% dim, `Math.random` seeded so every run played the same table. Frame intervals by
`requestAnimationFrame` over 15 s (about 900 frames), two rounds:

| Variant         | Normal               | CPU ÷4                            |
| --------------- | -------------------- | --------------------------------- |
| Menu alone      | 60 fps, 0 over 25 ms | 60 fps, 0–1 over 25 ms            |
| Demo alone      | 60 fps, 0            | 59.6–59.9 fps, 1–5                |
| Demo under menu | 60 fps, 0            | 59.4–60 fps, 1–10, p99 33 ms once |

It held its frames — but a menu with a match and its bots always running behind it is never idle
(a bot's plan takes 15–50 ms), which costs battery on the Deck and laptops while someone reads
Options or waits in Find a game, and it would have meant restructuring the demo into a layer of
its own with its music and input reworked. Dropped (the user's), the demo kept as it is: after 30 s
idle or from its button.

Also declined for now (the user's): groups or filters in the looks' gallery, asked again since
12b now there are 24 styles, and a "What's new" window after an update. Item 10 is closed.

## 16zd. A PC game, not a browser game, PG1: the start, and the last tells (2026-11-22, PLAN §11 item 11)

After item 10, a second look for what still said "web page" in the first minute. Agreed with the
user: seven things in one package (PG1), and what PC players expect of a desktop game in a second
(PG2). The browser and the GitHub builds stay relevant beside Steam's.

**The title screen.** The loading screen before the first menu (ARCHIVE 14b) had been a small
dialog — "Bollfort" in the menus' heading face, "Loading sounds and music…", a bar — with the corner's
buttons already showing. It is now the title, large (the menu's title at 1.6 times), in the build
look the player has chosen (one drawn for Random), over the game's sea, a thin bar in the accent
under it and the words small beneath; the corner waits (`body.booting`), and the screen fades off
the menu over 450 ms. **In a browser that holds sound back** — the audio context made but left
suspended (`Audio.waitsForGesture`) — the screen waits once loaded: the bar gives way to a
pulsing "Click to start", a click anywhere goes on, and the page's own listener has resumed the
audio by then, so the menu's music begins with the menu. A controller's button goes on too, though
the browser counts no press as a gesture. Never in the desktop app's windows, which may play sound
unasked, nor on a route a link or script opens straight into a match, lobby, tournament, demo or
the store's art, nor in a scripted browser (`wantsClick`). Seen in a browser made to look
unscripted: the screen while loading, Click to start, then the first visit's name window over the
menu.

**The desktop windows shown once painted.** The Steam build's window and the GitHub build's game
window are made hidden and shown at their page's first paint (`ready-to-show`) — the title screen,
not an empty dark frame filled in after — or after 5 s whatever happens, so a page that fails
cannot leave the game with no window (`showWhenPainted` in `windowPlace.ts`, tested with a fake
window).

**Scrollbars** in the panels' colours: thin, the thumb the window's accent at 45%, the track clear
(`scrollbar-width`, `scrollbar-color` on every element, since the accent differs by window and
look), where the system's grey ones had stood in the gallery, the Credits and Find a game. Seen
with Playwright's `--hide-scrollbars` taken off, which headless Chrome otherwise passes.

**The game's own pointer.** The browser's link hand over every button (22 rules) and its "?" over
the end screen's headings (3) were a page's. The pointer is an arrow of our own everywhere, light
with a dark rim, turning gold over anything to click (`--game-cursor`, `--game-cursor-hover`, SVGs
in the stylesheet); text fields keep their caret, the board its crosshair.

**The HUD's native tooltips.** Five `title`s in the roster — the rank arrows, the lives, the away
tag and the names — had never shown at all: the HUD takes no pointer (`#hud`), so nothing in it can
be hovered. Gone; the arrows and the lives name themselves to a screen reader (`aria-label`), and
`hud.awayTitle` left the locales.

**The corner as icons everywhere.** Sound and Full screen in the menus are icons now, as in a match
since GL1, dressed in the window's look (its panel edge and accent), their words as hover texts and
`aria-label`s. **The Demo button is gone**: an attract mode comes on by itself, and the demo still
starts after 30 s at an idle menu, `?demo=1` at once; `demo.button` and its tip left the locales.

New text in all three languages: `loading.clickToStart`.

## 16ze. A PC game, not a browser game, PG2: what PC players expect (2026-11-22, PLAN §11 item 11)

**The GitHub build opens the game.** It had opened its server's small window first — status, the
addresses to give other players, Open to the internet, Share a link online, Play here — the game
behind Play here, which read as a server tool. Of three ways offered (the panel on request, its
contents as an in-game window, both windows with the game in front) the user chose **the game
first, the panel on request**: the app starts its server and opens the game's window on it as soon
as it runs; the menu has **Hosting** (a globe, GitHub build only, beside Quit) for the panel as it
was. The panel comes by itself when the server could not start, for the host to try another port.
Closing the game stops the server and ends the app; closing the panel beside the game closes only
the panel, and as the last window it ends the app, as before. A server moved to another port from
the panel loads the game afresh there. The panel's note says "The server runs as long as the game
is open." The game's window has a bridge of its own, `window.bollfortApp` (`appPreload.ts`): its
fullscreen, Quit and the panel — not the Steam build's `bollfortHost`, whose presence the page takes
for Steam. The page asks `windowHost()` for either. So the GitHub build gained what the Steam build
had: Quit in the menu, and Full screen switched at the window, where the page's own fullscreen had
been left by Esc, the game's pause. Its window remembers whether it was fullscreen, in
`window.json` beside its place; windowed by default. Started from the repository: the game's window
alone, titled Bollfort, Hosting in its menu.

**Window in Options.** A row on the Display tab in either desktop app, Fullscreen or Windowed,
under the language: PC players look for it there, beside the corner's button. The window's state
is the app's, asked as the panel opens and shown without switching anything.

**Errors as a window.** `showError`, called in 33 places — a crash, and ordinary failures such as
"Could not join" with no server answering — had replaced everything with a red box of raw text. It
is a window in the game's dress now, its edge a muted red: the heading, the message in plain words,
the program's own account folded under Details where there is one, a line that the report helps
if it keeps happening, **Copy report** (the heading, message and stack with the version, page,
browser and time; by the Clipboard API, or a selected field where the page is no secure context,
served by its address over the network) and **Back to menu**, which loads the page afresh at the
menu, since what failed may have left anything broken. An uncaught error and an unhandled rejection
are headed "Something went wrong" rather than in the program's words. Looked at: a join with no
server, and a thrown TypeError with its Details open.

New texts in all three languages: `menu.hosting`, its tip, `settings.window` and its two choices
and tip, `error.details`, `error.copyReport`, `error.reportHint`.

## 16zf. Who made it: the author and the play-testers credited (2026-11-22)

The game named its sounds' and typefaces' authors but not its own. The user's choices: their name,
Thomas Arnold, as on the Steam store page; the play-testers by their nicknames, Mausica and Xenon
for now, more to come; no line on the title screen. In one place, `config/src/credits.ts`
(`GAME_AUTHOR`, `PLAY_TESTERS`, `COPYRIGHT_YEAR` 2026, the first commit's year), read by:

- **the in-game Credits**, which open with the game's name, "A game by Thomas Arnold", the roles —
  Design and development, Play-testing — and "© 2026 Thomas Arnold. The code is under the MIT
  licence.", before the disclaimer and the files' credits (`credits.mit` gone into
  `credits.copyright`; in German _Spieldesign und Entwicklung_, _Spieltests_; in Hessian
  _Ausgedacht un gebaut_, _Ausprobiert_);
- **`CREDITS.md`**, the same at its head, written by `npm run credits`.

**There was no `LICENSE` file**: the README and the Credits said MIT, but the licence means
little without its text and a copyright line, and GitHub showed the project as unlicensed. It is
there now, MIT, "Copyright (c) 2026 Thomas Arnold", and the desktop app carries it beside it as
`LICENSE.txt` (electron-builder's `extraFiles`, with `THIRD_PARTY_LICENSES.md`), since MIT asks for
the notice in every copy. The app's `copyright` field is set, which Windows shows in the file's
properties. The README opens with "A game by Thomas Arnold, play-tested by Mausica and Xenon." and
its licence paragraph names the copyright. Looked at in English and German.

## 16zg. Desktop wallpapers from the store-art camera (2026-11-22)

The user wanted wallpapers at 2560 × 1440, some fading into their black desktop. The store art's
camera (`?storeArt=scene`) renders any window size, so nothing new was needed for the size; the
fade is `&fade=radial|frame|low|band`, a black gradient over the board and under the title, every
edge it names ending at #000 — the outermost pixels of each design checked at (0,0,0), since a
first oval of 62% × 66% left the sea showing at the edges (now `closest-side`).
`tools/storeart/src/wallpapers.ts` (`npm run wallpapers -w @bollfort/storeart`) makes nine
designs with a contact sheet; the user's favourite is `black-oval`, the Cyberpunk-over-Medieval
split in an oval with the title. `--all-splits` makes it for every ordered pair of styles, asked of
the page (`STYLE_IDS`, so always the menu's), `--supporter` with the ten supporter styles: 34 × 33
= 1122 pictures, about 11 s and 0.9 MB each, resumable, for the user's own use (the supporter
styles stay out of public builds) and run on their gaming PC. On Windows the browser is launched
without `--use-angle=gl`, Direct3D being ANGLE's own there.

## 16zh. The tournament screens polished, TS1 (2026-11-23, PLAN §11 item 13)

A review of the tournament's screens from screenshots of a demo tournament played through by
script (`?tournament=demo`, then `?tournament=resume&snapshot=game_over` a match at a time): the
league's and the bracket's windows still had the square grey box, monospaced text and browser's
Close from before the menus' panels (MS1); where the tournament stood was spread over a grey
settings line, a caption under the map and sentences on the Tournament tab; the table's columns
were spread across the panel with a paragraph of tie-breaks under it; the Tournament tab before
the first matchday was one sentence in an empty panel. Suggestions approved by the user, but the
setup's preview, presets, the winner's ceremony and a team's emblem, which are PLAN §11 item 13's
TS2–TS5. Their decisions: the lobby keeps opening on the Match tab; the title is "Bastion Cup"
(_Bastion-Pokal_), in the lobby and the open games alike; the bracket's boxes list their teams.

- **Above both tabs** (`TournamentTab.header`): the host's team's road (`tournamentRoad.ts`,
  `roadOf`) — the league's matchdays and the knockout's stages played, the next lit, those a
  winner goes on to dashed, a match won ticked, one lost carrying its place, a trophy at the end —
  and the stakes (`stakesOf`): the league's cut and the team's place, or where a win and a defeat
  lead, "1st place" and "any other place" in a match of more than two, a defeat in double
  elimination's winners' bracket to the losers' bracket.
- **The Tournament tab**: the last match as a card, its place a gold, silver or bronze medal,
  whom it was against and in the league the team's place and move; the table with a column of
  moves since the last matchday (`rankMoves`, from the save without its last step), the teams
  through tinted, the tie-breaks behind a hover text, and the moved rows sliding into place as
  they are shown (none under Reduced motion); the knockout as tiles, the teams in each bracket and
  the archnemesis, the other matches as cards; before the first matchday the day's fixtures; the
  windows' buttons with their names ("Full table", "Bracket"). The Match tab tags each team with its
  league place and points, or its knockout seed.
- **The windows** in How to play's frame (`openTournamentWindow`), a click beside them closing
  them: the league's matches as cards; the bracket's boxes listing their teams by place with their
  scores, the host's in gold and the archnemesis's in red, a champion's box after the last match,
  the rows as tall as each column's boxes need (one height for all, the largest match's, spaced a
  first round of pairs out to fit a final of four).
- **The match's summary** has a line under its headline, from what `finished` now returns:
  the league's place and move, through to the knockout, the next stage, into the losers' bracket,
  out, or won (`afterMatchLine`). The host's page only; a teammate's summary has none.
- **The resume list**: a bar of the steps played, "today, 14:59" and the like for the date, and a
  New tournament button where nothing is saved (`TournamentExits.create`).
- **The setup**: every setting that needed one has its meaning in a hover text, the name
  underlined with dots.

Texts in all three languages; seven gone with the sentences they made (`tournament.lastResult`,
`brackets`, `inWinners`, `inLosers`, `stillIn`, `archIn`, `archOut`). No protocol change: a
teammate's page draws all of it from the save the host sends. Looked at in English and German at
1400 × 900; tested in `tournamentRoad.test.ts` and the updated `tournamentScreens.test.ts`.

## 16zi. The winner's ceremony, TS4 (2026-11-23, PLAN §11 item 13)

A tournament won ended on a headline over a table of the team's matches. The user's decisions:
the ceremony on a menu screen, not on the final's board (the climaxes were made for build phases,
a teammate's page skips the final's summary, and it would tie the match screen to tournaments);
the final's teams on the podium, as the final placed them — two in double elimination, up to four
in single — since a "third place" is not defined in double elimination; the ending of a
tournament lost reworked in the same layout, quietly; no record of cups won, ever.

`tournamentCeremony.ts` (`endingMarkup`, moved from `tournamentView.ts`): won, the cup drawn in
SVG and engraved with its name and the day ("Bastion Cup", 23 November 2026), rising in with a
glint; "Champions!", "Bastion won the Bastion Cup.", the team's members; confetti in the look's
accent and three fixed colours, a fixed scatter falling twice and gone; the podium, its blocks
rising one after another, gold, silver and bronze; the tournament in figures (`figuresOf`):
matches won of played, points in all, the best match and its stage, the place in the league's
final table, and against the archnemesis the places ahead and behind, "put out by your team" where
it was, "never met" where not; the road (TS1's strip, every stop ticked, the trophy lit), the
bracket's button and Back to menu. Out: the same without the cup and confetti, the headline grey,
where the team went out and who won the cup. Nothing of it moves under Reduced motion.

**Who won, when the host's team is out**: the tournament stopped there, its later steps never
decided. `rollOut` (`packages/tournament`) rolls the rest on a copy of the save, from the seed's
streams as `settle` rolls the steps the host has no match in, so every page finds the same
champion; the save itself is untouched and goes as before. Its test covers every shape of
tournament, out at once and after a win. The ending's podium and its bracket window are the
rolled-out tournament's, the finished tree with its champion. No save format or protocol change.
German's heading for a tournament lost is now "Aus dem Turnier": "Ausgeschieden" stood over
"Ausgeschieden: Verliererrunde 2.". Five texts of the old table gone. Looked at in English and
German at 1400 × 900, from saves made by the tournament core and put in the page's storage.

## 16zj. The menus polished after the campaign's screens (2026-11-30)

The campaign's screens had been reworked that morning (CAMPAIGN §14.1, its polish of 2026-11-30):
choices as tiles of one size, the chosen shown by edge, tint and tick; a screen's state as pills by
its title; every state within a Steam Deck's 1280 × 800. The rest of the menus were looked over
against it and the findings triaged with the user. Declined: filling the new tournament's team
column, which is full at a team of four, and the lobby's empty seat column, which is room for
eight players — a panel should not change with the player count (the user's). Done:

- **Shared parts**: `menuParts.ts` (`tile`, `chip`, `rankPips`), moved out of the campaign's
  screens; `ICONS` gained the league table, the bracket and Close.
- **New tournament**: the length as three tiles, each its pips and what it comes to with the
  settings as they stand — matchdays, knockout rounds (fewer where the field's cap cuts them) and
  the matches to the title (`lengthFacts`) — in place of a segmented choice and a line under it.
  The rows a little closer; the panel's fixed height measured afresh at 688 to 744px, the tallest
  English's double elimination with its note, in 752.
- **A tournament between matches**: its settings as pills by the title (`settingsChips`) in place
  of a grey line at the foot and the stage line under the map; the road's stops joined as a path,
  the way come in the accent; the tabs segmented as How to play's and the Options' (underlined tabs
  had been a second kind); the other matches' teams with their level, the rest a line under them.
- **Lobby**: the rounds and lives as pills by the title — no longer offered, so read nowhere — and
  for a guest the teams, players and towers too, in place of its sentence. On the title's line,
  so the lobby keeps the height it was measured at.
- **Pause**: Resume across the panel, the windows in equal columns with their icons, Leave below a
  rule, every button one size — Leave's asking again had made it grow.
- **How to play's Campaign tab**: pictures in place of the page of words — the team and the six
  levels' path, continues (a level lost, the way back, a pip going out), upgrades (two cards, one
  picked) — 21 pages now; the threat's caption says "or outlast it". The page-of-words support
  went with it.
- **Small**: Find a game's ring with a refresh arrow in it (alone, still, it read as an empty radio
  button) and its empty states an icon in a disc over the words; the name window's Continue across
  the panel as the tutorial offer's buttons; the menu's "new" mark a pulsing dot, since an accent
  edge now means chosen; the home menu's unavailable buttons dashed; the gallery's waiting cards a
  blank picture, not a broken image's edge, and its All/None named Favourites; Credits' title a
  small label over the game's name; every window's Close with its icon, as every screen's Back
  has its arrow.

The locales had a block of the campaign's texts twice since the morning, the first copy shadowed
by the second; the first went. Three texts nothing shows went (`lobby.statement`,
`lobby.specialsStatement`, `tournament.road`) and the seven rules lines. Looked at in German and
English at 1400 × 900 and 1280 × 800.

## 16zk. Flourishes, AN1: in a match (2026-12-01, PLAN §11 item 15)

A survey of what already animates found most of what a polish pass would suggest already built
(as GL2 had, 16zb), and the user chose from what was missing: AN1 in a match, AN2 the menus, AN3 the
lobby and the campaign's screens. Declined: a slow replay of the deciding shot (there rarely is
one), a zoom and flash on heavy hits (combat must stay clear: no more shake nor zoom), and the
screen's edges pulsing in a build phase's last seconds. **Every new flourish is off at Graphics
Low and under Reduced motion; the existing effects stay at every level** (the user's) — one check,
`flourishes()` in `graphics.ts`.

They are drawn once over every style, in a shared layer (`render/flourishes.ts`): its board part
last under the camera, over the towers' marks; its screen part on the stage, over the board, for
what flies to the HUD. Tunables in `art.effects.flourishes`.

- **A cannon dropped in**: an ordinary gun falls three tiles under gravity as the style's own
  cannon icon (`Scene.cannonTexture`, rendered on the GPU at the camera's zoom and kept per look,
  never read back as the cursor's image is), its shadow growing, and squashes as it lands; the
  style's dust as it touches, its own gun drawn in its place as the squash ends. Until then the
  board as drawn leaves it out (`withoutFalling`, tested), so the style's gun never stands under
  the falling one. Towers set down as before (dropped too since, 16zn). Combat beginning or a
  rejoin's snapshot lands every gun still falling at once — not the intermission before combat,
  which the last gun placed opens in the same step, so it had never been seen to fall (fixed
  2026-12-02).
- **The points flying into the HUD**: at a resolution, sparks of each player's light colour from
  their ground, as just counted, into their score in the roster (the team's in a team match),
  launched over the first 60% of the tally; each landing makes the score jump.
- **The guns flying to the cursor**: as a cannon phase's icons first show by the cursor, the
  person's guns (up to six) fly from their sealed castles into them, as the style's gun, the row
  jumping as each lands. The person's only: nobody else has the icons.
- **The seal's ring**: a castle of the person's newly sealed while building sends out two rings in
  their colour and a four-pointed glint over it, as the fanfare plays.
- **A player out**: their guns (up to twelve) go up one after another as the style's own impacts,
  a shot's sound each, quieter, and smoke rises from their castles for five seconds; the island
  greys as before.

Looked at in headless Chrome with the GPU, by bursts of screenshots of watched and autopiloted
matches: the drop in Flat, the sparks in Pixel at four players, the guns in Flat, the elimination
in Pixel, the ring in Parchment. Frame time at eight players not yet measured with `&perf=1` on
the integrated GPU: the user's to try.

## 16zl. Flourishes, AN2: the menus (2026-12-01, PLAN §11 item 15)

The menus' flourishes are the stylesheet's, under a class of the page, `body.flourishes`
(`applyFlourishes`, kept as the Graphics and the Motion change), and never under the system's
reduced motion either; at Graphics Low and under Reduced motion the menus are as they were.

- **A window grows out from the button that opened it**: every window (`.menu.entering`) and every
  panel over one (Options, How to play, Find a game, the Credits, the looks' gallery, the tower
  menu) comes in from 40% of the way towards where the click was, scaled up from 82%, with a
  slight overshoot. `menuMotion.ts` keeps the click's place on the page's root for 900 ms
  (`--from-x`, `--from-y`), the button's middle for a controller's press (`clickOffset`,
  tested); a window opened later, by a server's answer, comes from the middle. No fill mode: a
  transform held after it would make the window a containing block for whatever in it is fixed.
- **The menu's first showing**: its rows and the looks' cards arrive one after another, 55 ms
  apart, as the title screen fades (`first`, once a page).
- **The buttons**: a light sweeps across the main button as the pointer comes onto it, and every
  button in the menus kicks as it is let go — in, a little past its size, and back.
- **The menu's sea**: two ships, drawn as pixel art from above, cross each way now and then (96 s
  and 128 s cycles), gulls glide over in pairs on long curves, their wings beating, and guns far
  off flash beyond the edges at uneven intervals, sometimes twice. All by transforms and opacity
  under the sea's darkening towards the edges, so they are faint; none under a match.

Looked at in headless Chrome: the menu's first showing, Options growing from its button, the
sweep, the sea with a ship and gulls, Single match into the table.

## 16zm. Flourishes, AN3: the lobby and the campaign's screens (2026-12-01, PLAN §11 item 15)

Under `body.flourishes` and the system's motion, as AN2's (16zl); none at Graphics Low or under
Reduced motion. Looked for first: the lobby's seats already slid in and glowed as somebody sat
down, the map's surf and castles breathed, and a cleared level already had its fireworks over the
board and a victory's emblem its own entrance; nothing else on these screens moved.

- **The map's islands rising**: a new map — another seed, count of players or teams — has its
  islands rise from the sea one after another on the lobby's canvas, 90 ms apart, each in 460 ms,
  from 35% of its size to a little past whole and back (`riseOf`, `riseScale`, tested); each
  island's castles, number, shape and surf come as it is risen. The lobby drawn again for anything
  else keeps the map standing.
- **A seat taken**: as a person sits down at an online table, their seat's number and shape are
  stamped onto the card, beside the glow it had. Not looked at: no server ran under the dev page.
- **The upgrades' cards**: dealt from below one after another as the window arrives, face down
  (a back drawn in the accent, the `::before`), and each turned face up; a choice makes its card
  shine and lift while the others fall back, for 520 ms before the next screen (`chooseWithShine`,
  in a co-op room before the choice is sent). Only as the window arrives (`.menu.entering`), so a
  co-op room drawn again at every change does not deal again.
- **The ship on the route**: a small ship, the menu's sea's, parked over the level to be played
  next on the campaign's route, sailing there from the level last cleared the first time the route
  is shown so (`sailRoute`, keyed by the campaign and its stage).
- **A level cleared**: its headline stamped down onto the summary, a light running across its
  letters, and rays turning and fading behind it.

Looked at in headless Chrome: the map rising at six players, two campaign levels played out by
`&snapshot=game_over` with the cleared level's summary, the route's ship, and the upgrade's cards
dealt, turned and one chosen. **Dropped** (the user's, 2026-12-01): a countdown as a match starts:
a match's opening already holds four seconds — the camera on the player's island, "You are here",
the phase's banner — and online the server starts the match's clock, which a countdown on the
page could only hold back by delaying the start itself.

## 16zn. Flourishes: the special towers dropped in (2026-12-02, PLAN §11 item 15)

The towers had been left out of AN1's drop, and felt left out (the user's). Of five suggestions the
user chose three, together: the same drop with its emblem, a heavier one, and the emblem stamped
on. Not chosen: an effect of each tower's own as it lands, and a sound of its own.

- **Heavier**: a tower falls six tiles rather than three, over 420 ms rather than 260, and
  squashes deeper (32% of its height rather than 22%) and longer. As it touches, a ring breaks out
  from its footprint in its owner's colour, half as far again for a 3x3, without the seal's glint.
- **Its badge stamped on**: the badge hung under it (`drawEmblem`, the towers' layer's own drawing)
  is held off that layer while it falls (`TowerMarks.holdBadge`); 120 ms after the squash it comes
  down from 2.4 times its size, is pressed to 0.88 with a flash of white, and settles, and the
  layer draws it from then on. A tower is bought at most once a round, so it can carry more than a
  gun.
- **The person's own shakes the screen**, by its cost: 0.34 of a hit's shake for each cannon it
  cost (`Scene.shake(strength)`, a stronger shake under way kept). Only theirs, as only their own
  walls' hits shake it; in the cannon phase, so combat stays as clear as AN1 left it.
- **The Fortified Tower is not seen to fall**: it is wall, laid over the wall it replaces. It
  stands at once, then has its ring, shake and stamp.

Tunables in `art.effects.flourishes` (`tower*`, `stamp*`). Looked at in headless Chrome with the
GPU, by bursts of screenshots in Flat: a Big Bertha and a Drone Tower dropped by bots, a Fortified
Tower by the autopilot.

## 16zo. What a climax may cover (2026-12-02)

Playing the campaign, the user found Wild West's high noon bars hiding their ground as a build
phase closed. A climax runs through the last seconds of every build phase, all of overtime and the
whole final round, and several styles draw it at the screen's edges, which in a versus match is
mostly open sea but in a campaign is land: a level's coast runs to the map's edge. Read style by
style, six hid part of the board: Wild West's bars (0.92 opaque, 7% of the height top and bottom),
Chocolate's melt (opaque, over the board's own top rows), Mythology's gods, Office's tubes,
Undersea's anglerfish and Halloween's eyes at the edges; Anime's focus lines only dimmed it (40%).
Undersea's darkening at the edges, first read as reaching 60%, is seven rings of 12% side by side,
a flat 12%, and was left as it was. The rest are tints, light, weather or corner pieces, and the
ten supporter styles already keep theirs to the margins beside the map, sized from them and left
out where there is none.

Of four ways offered the user chose the second: **a climax is as opaque as its style likes in the
margin beyond the board, and over the board no more than `art.effects.climaxOverBoard`, 0.3**
(`render/climaxCover.ts`, tested). Bands are split into the parts beyond the board and the part over
it (`fillCover`, plain rectangles, no mask); a shape is faded whole where its box reaches over the
board (`coverAlpha`), so a god leaning in fades rather than being cut; Anime's lines are split
where each leaves the board (`exitDistance`). Chocolate's melt now hangs from the screen's top,
solid in any margin above the board. Not chosen: leaving such decoration out wherever there is no
margin (the effects would vanish from the campaign's maps), and a letterbox for Wild West, the
camera easing out between its bars, which would have shrunk the board by 14% for a whole final
round.

`&climax=1` holds every climax at its height, and `tools/climax.sh` shoots each style's on a
campaign level's map into a contact sheet (`SUPPORTER=1`, `MODE=versus`); the sheet of all 34 was
looked at after the change.

## 16zp. The campaign's menus: New, Resume and the leaderboards (2026-12-02)

The campaign's one screen listed every campaign ever started under its new-campaign controls,
running and finished, three lines each, and grew with each. Discussed with the user first. The
tournaments' way was taken for consistency: the main menu's campaign row is **New campaign** and
**Resume campaign**, Resume greyed while none is running, then a **podium** for the leaderboards. A hub screen of its own was the user's first thought and was advised against:
it would add a click to the two things done most and make the campaign work unlike the tournaments.

- **Resume campaign**: the running ones, the one played last first, each with a mark of its players;
  a filter (All, Solo, Two, Three players) shown only where they differ, as a co-op campaign goes on
  only with its teammates. A campaign continued from it leads back to the menu as before.
- **The leaderboards**: one for each difficulty and number of players, as tabs in two rows (the
  user's: a co-op team's points are its members' together, so it never shares a board with a player
  alone); the best ten (`campaign.boardSize`) kept by points, the earlier first on equal points,
  **lost runs ranking as well** (the user's). Every place drawn, the empty dimmed, so the window keeps
  its size from tab to tab; the first three in gold, silver and bronze; each entry opens on its end,
  whose Back returns to the board. No Delete (the user's): a finished campaign below its board's last
  is deleted as it is written (`writeCampaign`, solo and co-op alike), and the old ones are sorted
  onto the boards as they first open (`tidyBoards`). A campaign's end says where it placed ("Place 3
  on the leaderboard", or not among the best ten) and leads on to its board, a co-op room's too.
- **The menu's grid**: the tournaments' and the campaign's buttons in one grid, so they line up
  (the user's, after the first look had the two rows' buttons at different places): New in the
  first column, Resume in the second, each as wide as its longest words, the podium in a narrow
  third that the tournament's Resume stretches across. The campaign's "?" for its rules was dropped
  (the user's): they are How to play's Campaign tab and the new campaign's screen. The panel widened
  from 30 to 32.5rem, as the grid needs 446 pixels in Hessian, its longest (measured); narrower than
  that, the words wrap rather than spill.
- Proposed and not taken: a best score on each difficulty's card, and automatic tidying of the
  running campaigns.

Looked at in headless Chrome in German with saves generated by the campaign package (three running,
fifteen finished across four boards): the menu, Resume and its filter, the boards full and empty, an
entry opened on its end and back; the menu's row measured in English and Hessian too. Twelve
finished on one board left ten. A campaign's end with its place is tested, not yet seen in play.

## 16zq. The campaign's training (2026-12-02, PLAN §11 item 14.8)

A guided level for players new to the campaign, after an analysis with the user of what the
campaign adds to versus play and what catches a new player out: shooting your own land, walling
soldiers in, a castle with no closed wall falling, leading shots at moving ships, transports and
frost ships, ice not being wall, and how a level ends. Designed, built, played by the user twice
and approved the same day; its design stays as its reference in `docs/CAMPAIGN_TUTORIAL.md`, as the
tutorial's does in `docs/TUTORIAL.md`.

- **Built as the tutorial is**: a real match through the real simulation, on rails, no clock
  running, notes holding the match and tasks never interrupted. Offered once on the first click of
  New campaign, and from a Training button beside How to play on the new campaign's screen.
- **A fleet script** (`campaign.script` in the level's ruleset, the user's choice over seeds and
  pools as they were): ships on set tiles and rounds, their runs, the battle's targets then splashes,
  each soldier's blow. Absent from every real level, its one state (`scriptFired`) hashed only where
  present, so no real level's hashes change.
- **The first build** (seed 67, four rounds, 89 s of play for a prompt player): a raider watched
  firing three shots before it could be sunk — a quick player had sunk it after two, leaving a hole
  the line of three dealt first could not fill — a transport whose soldiers took a castle in an open
  ring, one shot and the rest walled in inside its ring, a frost ship and its ice in a battle of its
  own, the last raiders in a fourth. Found on the way: the open ring's gap edges were swept as
  orphaned wall until a block was written inside each end; on seed 1 the soldiers, blocked, slid into
  the gap; a hold on the clock in the tick after the last gun was placed made every banner last a
  minute.
- **The user's play-through** found the raider's three shots a long wait, a whole battle for the
  frost ship too much, and the line of three let down outside its gap (the repair had taken any
  placement); and proposed the shape kept: **two rounds** on seed 103 — two raiders and a frost ship
  whose three shots land before any of the player's can (the fleet fires within 2.2 s, a shell lands
  after 1.6 s and more), both gaps closed in one build phase, two transports landing soldiers, one
  group walled in inside an old wall and the other left at a castle with no wall, that castle's fall
  watched close (2.6×) with no move open before its card, then the rest beaten with guns. Every
  placement now exactly the marked one. 51 s of play.
- **The threat bar** (the user's second look): never explained, so it is ringed and explained
  before anything is asked, and ringed again as the win is put down to it.
- Two of the gauge's levers set for the training only: the guns take nothing from the threat, and
  the line is one soldier's weight, so the level ends with the last enemy beaten.
- Shared with the tutorial now: its match for any director (`DirectedMatch`), its panel's words
  passed in, the match screen's camera on a tile at a zoom of its own; the bots' lead on a ship
  lifted out of `FleetAim` as `leadOnShip` for the training's help after three misses.
- Its achievement waits for the campaign's achievements, a work package not yet designed (built
  with them, 16zr).

## 16zr. The achievements across both modes (2026-12-02, STEAM_ACHIEVEMENTS.md AC6)

The 37 achievements were versus play's alone, and a campaign level counted for none. An analysis
with the user first: a third of the list (13 of 37) were the special towers', a feature off by
default in versus play — and the campaign's eight towers are eight of versus play's ten. So the
campaign was not given a copy of the list but shares it where it reads the same, and adds only
what versus play cannot give. 50 in all: 19 versus play's alone, 18 either mode's, 13 the
campaign's (STEAM_ACHIEVEMENTS.md §4.2–§4.3).

- **The user's choices**: the towers' achievements count in both modes; a campaign won on any
  difficulty, on Veteran or Legend, and on Legend; a co-op level cleared earned by every person in
  it (All hands on deck, a second online achievement beside Among friends); no others (a campaign
  without a continue, a level without a castle taken).
- **Detected as versus play's are**, in `AchievementWatcher`, from every page's own replay: what
  reads versus play only (`VERSUS_ONLY`) or the campaign only (`CAMPAIGN_ONLY`) is refused in the
  other mode, the campaign's training counts for nothing there (its Sea legs sent as it ends), and
  a campaign won is its final battle cleared. To count one strike's targets at sea, the sim now
  names what struck each ship hit, ship sunk and grunt killed (`by`, a `Strike`), and a grunt landed
  names its transport (`from`): events only, neither hashed nor sent, so no hash, recording or
  protocol changed.
- **Thresholds**: no person's campaign is recorded yet, so set from bot campaigns of Normal at
  Levels 3 and 6 (`--campaign all --achievements`, new): Kettled 6 grunts walled in by one piece (a
  fifth of levels), Broadside 8 ships in one combat phase (one level in eight for Level 3, nearly
  one in two for Level 6), Davy Jones's locker 300 ships (two or three campaigns). Return to sender
  came in 81–86 % of levels and was made easy; Thaw in 3 % of Level 3's, medium. To check against
  the users' recordings once a campaign is recorded.
- **Icons**: thirteen more, the campaign's on a field of sea, so they read as a set.

## 16zs. Everyone out: the points decide (2026-12-02, PLAN §1.7)

A versus match under Sudden death, Crazy tiles and Grunts ended with all eight players out, the
last two in round 9, and its headline said draw although the table ranked a clear leader (1685
points against 1287). Simultaneous elimination had been a draw whatever the scores since the
start (`elimination.simultaneousIsDraw`); with one life it stopped being rare.

- **The user's decision**: when every team is out, the best team score wins, a tie shared —
  however early each went out, since one out early has usually banked far less. Considering only
  the teams out in the last round was offered and declined.
- **Built** as `elimination.allOutOnPoints` (on in the default ruleset, off in the schema's
  default so older recordings replay as they ended) and a new end, `all_out` (hashed by the next
  code, so no older hash changed; protocol 53). The headline says "wins on points"; Sole
  survivor is not earned by it (it reads `elimination`), First win is; the Photo finish award
  counts every player; a tournament places such a match by score alone.

## 16zt. The testers' first mutators and campaign notes (2026-12-03, MUTATORS §4.2, §4.4, §5.2)

Five notes from the testers, triaged with the user before building.

- **Ship health pips at the top of the screen**: a ship on the top rows of the sea had its pips
  above the screen or under the HUD bar. They go as far below the hull as they would be above it
  when, and only when, above would cross `view.top` (`SeaMarks.drawHealth`).
- **The hazards before the build phase, not in it**: Earthquake, Ice age's ice and the Grunts'
  transports were dealt as the build phase opened, under the first piece. The user chose to deal
  them once the barrage's last shot is down, with the Architects' repair and after it (so no
  Architect thaws the new ice), over dealing them the moment combat's clock runs out while shells
  still fall. `dealHazards` runs once a round (`state.hazardsRound`, hashed and in the snapshot only
  under a hazard; protocol 54), every draw by seed and round as before, so only the moment moved. A
  bot begins its phase's plan only after them (`hazardsPending`), so it plans on the board it will
  build on, and `Bot.wallAtBuild`'s correction for a quake still to come went. No phase went
  otherwise than planned in the soaks below.
- **Earthquake as a share**: `hazards.quake.share` 0.2, rounded, at least one tile while any
  stands, in place of a fixed 4 tiles. People hold a median of 88 wall tiles at a build phase's end
  in recorded play, so a fifth is about four times the old quake in tiles. Thirty matches of three
  bots an arm (`--set hazards.quake=…` alone, since a `--mutators` mutator is merged over `--set`):

  | Arm             | L5 failed seals | L5 out of 90 | L5 wall | L2 failed seals | L2 out of 90 | L2 wall |
  | --------------- | --------------- | ------------ | ------- | --------------- | ------------ | ------- |
  | No quake        | 11.9 %          | 0            | 85      | 13.8 %          | 4            | 76      |
  | Fixed 4 (old)   | 12.7 %          | 0            | 73      | 15.3 %          | 9            | 60      |
  | A tenth         | 13.1 %          | 0            | 71      | 16.6 %          | 9            | 57      |
  | A fifth (built) | 13.5 %          | 1            | 64      | 17.0 %          | 8            | 48      |

  Far milder than four times: bots repair what falls, and the cost shows as thinner walls and
  fewer castles held (L5 1.83 → 1.64 a round, L2 1.10 → 0.89), not as rounds lost. The user chose a
  fifth; the users' play decides.

- **Crazy tiles' place drawn**: `build.wildPiece.slots` `[0, 9]`, the first piece to the tenth, drawn
  afresh each round from seed and round alone (`wildSlot`), the same for every player on that round;
  it was always the fourth. People lay a median of 15 pieces a phase and at least 10 in nine phases
  of ten.
- **The lobby's title line**: one pill a mutator wrapped it onto more lines and grew the panel.
  Several mutators are one pill now, "3 mutators", their names on hover, as the HUD's flask shows
  them; one is still its own pill.

## 16zu. A team member out alone (2026-12-03, PLAN §1.8)

Testing Sudden death in versus, the user found a whole team put out the moment any member failed
with the pool of lives empty — under Sudden death, a team's first failure. That was the rule since
teams were built, on the reasoning that the rest of a team a life short would very likely lose on
score anyway.

- **The user's decision**: a member failing with the pool empty goes out alone; the rest play on
  and may still win, a team win every member shares, the one out too. Everywhere, not only under
  Sudden death. The out member's island stays rubble that no shot harms and no teammate builds on;
  their banked points still count to the team's. A lopsided endgame is accepted: with lives it is
  rare and short, and Sudden death is a mutator.
- **Who gets the last lives**: where fewer are left than members failing in one round, the order
  is drawn from `streamFor(seed, 'lives')` forked by round — in every case, since seat order had
  quietly favoured the lower seat.
- **Built** as `elimination.teamOutTogether` (off in the default ruleset, on in the schema's
  default so older recordings replay as they ended; protocol 55). No new state and no hash
  changed. Everything that asks whether a team is out — the win check, the HUD and scores, a
  tournament's placing — already asked whether every member was. Two texts said otherwise: the
  watching strip ("You're out — your team plays on, watching") and an island's out banner, which
  names the member until the whole team is out.
- **Measured**: twenty 2v2 Level 5 matches under Sudden death; 11 were won by a team that had lost
  a member on the way, 7 of the 20 going to the round cap.

## 16zv. Mutators in a tournament (2026-12-03, MUTATORS §2)

Mutators had been left out of tournaments at first. The user asked for them, chosen as a
tournament is made and played in every match.

- **Cheap, since a match already takes them**: `MatchSettings` has carried `mutators` since
  protocol 49, and every tournament match takes its settings from `matchSettingsOf`. No sim,
  protocol or hash change.
- **Chosen** in the setup's Shape, beside the towers' switch, by the lobby's own window. **None in
  a new tournament** (the user's), whatever the last played, as a lobby starts; the form kept while
  the page is open keeps everything else.
- **Saved** as optional `mutators` in the tournament's settings, so one saved before plays none;
  checked as it is made as a lobby checks them. **A mutator the config no longer offers is
  dropped quietly** (the user's: none is ever expected to be dropped after release), and one
  excluded by a mutator kept before it too (`playableMutators`), so a long tournament is never
  stopped by it.
- **Reviewable in the lobby during a tournament** (the user's): the tournament's pills show the
  mutators — one by name, several as one pill — and on hover every one with what it does, a line
  each (the lobby's pill now does the same); and the rounds as a match plays them, Sprint's five
  over the tournament's ten. A teammate in an online tournament's room, who holds no save and had
  no pills at all, now reads the match's rules from the table: rounds, lives, towers, mutators.
- **Not** on the tournament's end screen (the user's), and a rolled match ignores them as it
  ignores the towers.

## 16zw. The texts editor (2026-12-03, tools/texts)

The user wanted to review every in-game text in all three languages at once, edit it, and have
it saved back correctly, sorted by where it is used.

- **A tool of the repository, never in a build**: `npm run texts` serves one page on
  `localhost:8090` (`tools/texts`, plain Node, no new package). It answers only requests
  addressed to `localhost` or `127.0.0.1` by name, and a save only as JSON, so a page elsewhere
  cannot write through it.
- **Every text there is**: the shared locale (`config/locale/`, grouped by key prefix, a readable
  title each in `sections.ts`, a new prefix shown as itself), the styles' own `texts.json`, and the
  supporter styles' in a group of their own where the package is checked out, saved back into
  its files (the user's).
- **Where each is used**: the code searched for each key named whole (`.ts`, `.js`, `.html`,
  tests left out), and for keys put together at runtime by a template's shape
  (`` `${style}.call.${phase}` ``) or a prefix joined with `+`. Ten keys are not found by name:
  the eight settings values `storedChoice.ts` builds from a prefix passed in elsewhere, and
  `menu.play` and `lobby.towerAria`, named only in tests as of this entry.
- **One Save for every pending edit, all or nothing** (the user's): refused whole if any edit
  breaks the locale test's rules (placeholders as English's, the disclaimer's two names) or
  empties a text, or if a file changed on disk since the page read it; Reload keeps the edits.
  Only values change: each file is written as `JSON.stringify(…, null, 2)` and a newline, which
  a test checks gives every file back byte for byte, so a saved edit is a one-line diff.
- **Filters** for the review: unsaved edits, changed since the last commit (one `git cat-file
--batch` a repository; a `git show` a file took 1.4 s), much longer than English (over 1.3
  times and 8 characters, where a screen may overflow; 103 rows at first), problems, and not
  found by name. Keys are neither added nor renamed here: that stays with the code.
- **Suggestions to review** (the user's, after a first review of every text proposed 256
  changes): `--suggestions FILE`, a list of `{ key, language, form?, current, suggested,
reason }`, puts each in as an unsaved edit, shown with the text it replaces, its reason and a
  button to undo it or use it again, and a filter for them; accepting is leaving it, and one Save
  writes the lot. A suggestion made against a text that has changed since is shown but not put
  in; one already saved is not shown; one undone stays undone through a Reload.
- **The first review** (2026-12-03): every text read for clear, concise and informal arcade
  wording, 256 changes over 140 keys, all accepted by the user. Rule texts rewritten as whole
  sentences; texts that said something else fixed (How to play's "Sonst", German's "Du teilst dir
  den Sieg", the Iron wall's detail, "led after", two upgrade cards where three are offered);
  Hessian aligned on zerick, Schbiel, gesche, Ferdisch, Burch, iwwer, Feldzuch, and freed of a
  Franconian and a Saxon word; Dicke Berta everywhere; the callouts' du made ihr. How to play's
  ten-word rule cut one ("No building on ice."). Left for later: German "…" spacing, the German
  firewall texts' "Domänen- Netzwerken" (a code change), English contractions, and `menu.play`
  and `lobby.towerAria`, named only in tests.
- **How to play's captions: twenty words, not ten** (the user's, 2026-12-03). Ten had been the
  user's rule from the first pages (11zl, "nobody reads a manual"), with no technical reason;
  it left out rules no picture shows, as flight time being the reload or an upgrade lasting the
  campaign. The test now holds every caption, the controller's and the wheel's too, to twenty
  words in every language (English alone was counted before), and the caption keeps three lines
  of room so the panel never changes height between pages: at 1280×800 and 1024×768, in English
  and German, the longest caption drafted (twenty words) took two lines and the panel 573 pixels.
  Most captions still want a dozen words; the extra is for what the picture cannot say.

## 16zx. The second trailer, rendered frame by frame (2026-12-03, docs/TRAILER.md)

The first trailer (15zn) was filmed live from a browser window: ffmpeg's `ddagrab` grabbing the
screen at 60 frames a second, the heavy moments filmed on a slowed page clock. On the gaming PC it
still showed small stutters, and slowing could not cure them: the browser drew to Sunshine's 60 Hz
virtual display and ffmpeg grabbed at its own 60 Hz, two clocks never in step, so a frame was now
and then grabbed twice or missed, and the cut's retiming by the grabs' wall-clock stamps added to it.

**Rendered frame by frame now** (the user's, 2026-12-03). An init script (`CLOCK` in
`tools/storeart/src/trailer.ts`, on `&trailerFrames=1`) makes the page's clock the recorder's:
`performance.now`, `Date.now`, the animation frames and every timer with a delay stand still until
`__trailer.step` moves them exactly a 60th of a second; the page's CSS animations and transitions
are held and moved on with it (`document.getAnimations()`), the phase banners among them. Each frame
is then taken by the DevTools protocol's screenshot and piped to ffmpeg. The bots think on the
page's thread (`&bots=thread`): in their worker they answer between steps, in real time, and a tick
waiting on them would hold the board a frame. The page's budgets (the bots' thinking, a look's
warming) find no time passing within a frame and finish their work in it, which costs the render
time and never a frame. Measured: every frame distinct in every clip, the eight-player pull-out
and the changes of look included, and 3,299 of the cut's 3,300; some ten frames a second at
2560 × 1440 on the RTX 3070, the whole set in about half an hour. Nothing is taken from the screen,
so no calibration, scaling or uncovered window, and the clips' `slow` is for live filming only.

**1440p**: the page laid out at 1920 × 1080 and drawn at a device pixel ratio of 4/3, the frames
2560 × 1440 (`TRAILER_SCALE`); the screenshot needs its clip's `scale` for that, as without it the
page's surface came at 1080p (a canvas of one-pixel stripes came out exact with it). `assemble`
writes the 1440p file for YouTube and the 1080p one for Steam, brought down from it.

**High graphics**: a fresh browser has no setting saved, and the game carries one over from the
two settings it replaced — Medium, the bloom off. The first trailer was filmed so; every clip now
sets High, and the browser asks for no reduced motion, which would drop the flourishes.

**The second cut**, on the same 55 seconds of music (the user's: its full 1:51 too long): the styles
in five shots rather than seven (Christmas and Mythology now in the campaign's), _Up to 8 players,
online or with bots_ before the second lift, and the campaign on it — the fleet, a ship sunk, grunts
put ashore, a frost ship's ice — under _Campaign: hold off the fleet_ and _Solo or co-op online_; no
menus nor upgrade cards, too still (the user's), and co-op not shown, as it looks as solo but for
the guest's cannons. _Special towers and 14 mutators_ together, both ways to spice up a match (the
user's: not with tournaments, which mutators do not belong to); three towers, the Subwoofer
dropped. The page counts each effect by kind (`data-effect-sunk`, `-landed`, `-smashed`, `-ice`
for a frost ship's ice, `tile_frozen` of owner −1) beside the last said, as a step can bring two.
Rendered deterministically, a clip whose moment never comes never will on the same seed: the laser
tower's on seed 7 (the person's seat losing, no laser bought) went to seed 3.

**The peak on the beat** (the user's, 2026-12-03). The music's beat measured by spectral flux (log
magnitudes of 2048-sample windows every 10 ms, their rises summed), with no Python on the PC, in a
throwaway Node script: 127.96 BPM by autocorrelation and a fitted grid, its first beat 0.032 s in,
the flux on the beats 468 against 348 on the off-beats, and every section's own best phase within
8 ms of the grid. The peak's half-second cuts had fallen 0.1–0.2 s before the beats and drifted
(0.55 s shots against a beat of 0.469). Now nine cuts on beats 92 to 100: the level jumps on 92
(43.17 s), eight shots of a beat each — the laser, past its earlier shot and still firing, added —
and the title on 100 (46.92 s), the section's strongest onset, the music dropping away on 101.
`BEAT` and `beats()` in the script time them; `assemble` trims in whole frames, so each cut lands on
its beat's own frame. Measured in the cut (`scdet`), three shots had come out three frames short,
running past the end of their clips (`after`), and every cut after them early, up to 0.15 s — so
the earlier cuts' peak had drifted more than their timings showed; their starts moved back, and
`assemble` now refuses a shot past its clip's end.

## 16zy. The looks' pictures, kept between visits (2026-12-03, `stylePreview.ts`)

The user found the looks' gallery slow to fill. Each card's picture was drawn by a renderer of its
own, one after another, and came in over 2.7 to 3.2 s for the 24 styles (Direct3D, as Chrome and
Electron use on Windows).

- **Where the time went**, a picture at a time: 13 ms making the renderer, 33 ms its first render
  (its shaders compiled for a new WebGL context), 13 ms the PNG, about 17 ms the theme and drawing.
  A render once the shaders exist is 1 to 5 ms.
- **A false lead**: headless Chrome on its OpenGL backend took about 225 ms to make each renderer,
  all of it waiting for the GPU process inside the first `gl.getExtension`. Making the renderer at
  the picture's size rather than the window's changed nothing there, and on Direct3D the whole
  renderer takes 12 ms. Reverted; measure the client's GPU work with `--use-angle=d3d11`.
- **One renderer for the queued pictures**: each style is swapped in with `replaceLooks`, as the
  hover preview (`galleryLive.ts`) does, and the renderer goes once the queue is empty, so no WebGL
  context outlives its pictures. 1.4 s for all 24. The twelve styles that hold still give
  byte-identical pictures to before; the twelve that move by the clock differ in 0 to 3% of their
  pixels, as two runs of the old code differ from each other.
- **Kept between visits, made behind the loading screen** (the user's choice, so the menu never
  makes one while it moves): `pictureStore.ts` keeps them in IndexedDB, never in the saves'
  `localStorage`, under the build's stamp, the graphics' level, the density and reduced motion;
  anything under another key is deleted as the store opens. All 48 (each style's look and corner
  piece) are 450 KB as PNGs at density 1 and 1.1 MB at 2. The loading screen makes them beside
  the sounds, its bar half each, and "Painting the styles' pictures…" once the sounds are done:
  3.2 s at the first start of a build, against 0.6 s before; every later start 0.66 s against
  0.63 s, and every card is there as the gallery opens.
- **Not kept**: on the dev server, whose stamp stays as the code under it changes (nor made at
  start there, which would add 3 s to every reload), and never a supporter style's, whose package
  changes without the stamp.

## 16zz. Bertha in every language, the Biggest Bertha in English (2026-12-04)

The texts had both "Berta" and "Bertha" for the impact towers: English "Big Bertha", German and
Hessian "Dicke Berta" since the first review of the texts (16zw), and English "Allerdickste
Bertha", a German word in the English game.

- **Bertha everywhere** (the user's): the historical gun was named after Bertha Krupp, and "Dicke
  Bertha" is the German spelling of it as much as "Berta" is the name's modern one. German and
  Hessian now say Dicke Bertha and Allerdickste Bertha, the achievements' sheet and the store page
  with them.
- **The Biggest Bertha** (the user's): the English name drops the German word, the plain step up
  from Big Bertha and the code's own `tower.biggest`. German keeps Allerdickste Bertha. Every
  English text, the Heavyweight achievement's description among them, the docs and the code's
  comments name it so; this archive's older entries keep the name of their day. The tower menu
  sorts its cards by name, so in English it now follows Big Bertha rather than leading the list;
  the cards stay wide enough for German's "Allerdickste" on one line.

## 17a. Ready for Steam: the cloud, the version, the default looks (2026-12-04)

From a review of what still separates the game from a professional Steam release (2026-12-04),
triaged with the user the same day. Agreed and built:

- **Steam Cloud** for the campaigns and tournaments (STEAM.md §9.4): each save mirrored as a file
  in `userData/cloud/` for Auto-Cloud, written with every save, read as the page starts — the
  folder followed, but merged on a machine's first start or after a failed write, so no save is
  lost to it. Settings stay per machine. Steamworks' Auto-Cloud entries wait for S4; the checklist
  gained its §8. Tested by unit tests only: the folder's sync by Steam needs the App ID.
- **1.0 on Steam with v1.0.0 on GitHub** (the user's): nothing to build, the tag stamps the
  footer's version (STEAM.md §9.3).
- **The default looks** are Medieval for building and Night for combat (the user's), from
  Minimal and Medieval: a new player's first match looks like the store's pictures. Players with
  a look chosen keep it. Night is among the dearest styles to draw (PLAN §11 item 9: 4.9–5.1 ms a
  frame at eight players against Minimal's 0.8), and the system requirements were measured on the
  old defaults (STORE_PAGE.md §5).
- **Dropped** (the user's): CA13's new sound cues for the campaign. Declined for now: joining a
  running match and a quick play, more languages, the main menu's scene, Steam Deck defaults, a
  feedback link. The bots' names followed (17b).

## 17b. The bots named BOT-something, and marked as bots (2026-12-04)

From the same review (17a): "Bot 2" to "Bot 8" read as a developer's placeholder, worst in the end
screen's headline, "Bot 3 wins on points". The user's condition: it must stay plain that a bot is
a bot, never a person of that name. Ranks by level (Recruit Bot, Gunner Bot) were weighed and
declined: most tables have every bot at one level, so the ranks would say nothing.

- **Names** (the user's, puns all beginning BOT): BOTram, BOTinsky, BOTolomew, BOTimmy, BOTrinity,
  BOTanya, BOTilda, BOTista, BOTwulf, BOThello, BOTicelli, BOTzmann, BOTuccini, BOTswain, BOTimus,
  BOTsy, BOTalie, BOTjangles, BOTrizia, BOTzilla, BOTelli, BOTollollo, BOTarzan, BOTamara,
  BOThomas (after the user), BOTasha, BOTavius, BOTricia, BOTina and BOTiffany, 30 in all. One list for every language, in `config/ai.default.json` (`names`).
  `botName` (`ai/src/names.ts`) deals them by the table's seed and the seat on a stream of its
  own, so the lobby shows the names the match will use, as it shows the map, a new map new names;
  the server's rooms and the page's local tables call the same function. A name a person at the
  table goes by is passed over for the seat's spare, eight further on in the shuffled pool, every
  other seat keeping its own. The tutorial's rival is BOTutorial. **Tournaments keep their own**
  pool of given names (the user's): every opponent there is a bot by design.
- **The badge**: a robot's head before a bot's name in the lobby's seat cards, the HUD's scores
  and the end screen's table (`botBadge.ts`), from the seat's `isBot`, never the name, so a
  person who calls themselves BOTram online carries none; not in the headline, whose name says it.
  A person dropped online and covered by a bot keeps no badge but the Away tag.
- **Capitals**: the award titles are set in capitals, which made "Erzfeind von BOTuccini"
  BOTUCCINI; a name in a title is marked to keep its letters (`titleMarkup`, `Award.named`).
- Checked in screenshots: the lobby at eight seats, the HUD at eight players at 1280 × 800 in
  German (BOTrinity whole), and the end screen.

## 17c. The pause switch (2026-12-04, protocol 56)

Since F2 (11p) anyone at a table could pause, without limit, which suited the test sessions and
not a public room, where one person could hold the others for good. The user's design: a match
of one person pauses as ever; every room's host has a switch, **Pausing**, off by default; on, a
pause is what it always was; off, Esc opens the menu for its player alone and the match goes on.
Decided with it: one person is counted **as the pause is asked for**, and the host's last setting
is **remembered** for their next room (`pausePrefs.ts`).

- **The server decides** (`Room.pausable`): a pause is taken with the switch on, or while one
  person is at the table — anyone connected, the host watching their bot among them, or dropped
  and still within the grace before their bot takes over, so leaving cannot make a pause possible
  a moment later. A resume is taken from anyone, always. The switch is the room's, not the rules':
  `pauses` in a host's `configure`, the room message and the games browser's listing; kept
  through rematches and every match of a tournament or a campaign; no ruleset or hash touched.
- **The menu** (`menuState.ts`, pure and tested; `pause.ts`): opening it asks for a pause where the
  page thinks it may (`pausableOnline` over the seats it sees); the server's word decides, and a
  refused pause leaves the menu open saying "The match goes on" — a guess wrong that way costs
  nothing. Closing it withdraws a pause asked for and not yet seen. Going on, the overlay's veil
  is lighter (22% against 55%) and still covers the board, which listens on the canvas alone, so
  no click or wheel reaches it; the pad and the island zoom wait while it is open. The corner's
  button reads Pause where opening pauses and Menu where it does not.
- **Tournaments have people too** (the user's correction): teammates join the host's tournament
  room, so its lobby has the switch, for the host only.
- **The Steam Deck** (the user's condition: no panel taller there): measured at 1280 × 800 in
  English, German and Hessian, each lobby with the pause's part and with it taken out in the
  same page. A row of its own was out — the single match's lobby is pinned at 743 of 750 px.
  Beside Special towers in one row, in halves, "Special towers" wrapped in English and the lobby
  scrolled (758 px); columns as wide as their words, on one line, left all five tables tried —
  two to eight players, teams of two and four, towers, the host's seat a bot — at 743 in all
  three languages. A tournament host's lobby already scrolled (766 of 750, before this); under its
  map the switch made it 796, so it sits in the map's corner where a single match's New map is,
  and the lobby stays 766. The co-op campaign room grew 39 px with the switch under its code, and
  none beside it. A guest's pill takes the single match's title row to two lines, within the
  lobby's fixed height (734 before and after); a tournament's teammate gets no pill, their row
  full already, and reads the pause from the menu itself.
- Checked over the real server with two pages: switch off, Ada's Esc opened "Menu — the match goes
  on" on hers alone and Bo's tab never said Paused; switch on, both paused and a second Esc
  resumed both.

## 17d. The upgrades measured again, and the cost-2 Big Bertha strengthened (2026-12-04, CAMPAIGN §10)

The campaign's balance sweeps run again for every upgrade and tower variant (`soaks/rebalance-1`,
132 cells, 13,200 level plays in 1 h 47 min on four workers): Normal's levels 4 and 5 with the
Level 4 and Level 6 bots, level 6 with the Level 6 and Level 8 bots, 100 seeds a cell. Level 6 with
the Level 4 bot, as before, cleared 1 % whatever it had, and measured nothing. The base and the stat
upgrades matched `candidates-1` cell for cell, so the campaign's changes since moved nothing the
bots play (an 8-seed trial first showed level 6 at 0 %: noise). The gains are in CAMPAIGN §10.

The user named five to balance: Big Bertha 2 (+4.7), the Lightning Tower 3 and 2 (+28.8, +21.2)
and the Laser Tower 3 and 2 (+27.3, +24.8). The last four strike on the instant and need no lead
on a moving ship, which is what the bots' aim, fitted to people's misses, costs every other gun;
Big Bertha 2 is a led shell with no more hits a tile than a cannon's. Proposed for the Laser,
whose pierce is at its floor: a longer reload (`flightFactor` 1.4 to 1.8), or the reload to the
farthest target hit, or a beam of limited length. For the Lightning, the user's: a miss chance of
0.5. Both still being weighed.

**Big Bertha 2** (the user's): her middle tile two hits, the rest one, by a new lever
`fleetCentreHits` (absent, it is `fleetHitsPerTile`), and the cost-3 one's flight of 0.85. Gain
+4.7 → **+9.5** (`soaks/rebalance-2`, 12 cells, 9 minutes, the base identical): among the stat
upgrades, still the weakest tower and below her cost-3 one. Kept; the card says so
(`campaign.towerWhat.berthaCentre`).

## 17e. A campaign level left counts as lost (2026-12-04, CAMPAIGN §9)

The user asked whether leaving a campaign level cost anything: it did not. The save was written
only between levels, so a player could leave any level going badly and play it again on the same
map, as often as they liked, which made Normal's two continues, Veteran's one and Legend's none
mean nothing to anyone willing to quit. Three ways were weighed: a continue charged for leaving,
saving inside the level (resumed where it was left, much more work and a different rule), or
leaving it be. The user chose the first.

- **The mark**: the save's `underway` (the rounds the level has reached) is written as the level
  starts and as each round does (`levelUnderway`, the match screen's new `round` exit), and
  cleared when the match ends the level (`recordLevel`). A save opened still marked is recorded as
  lost (`abandonLevel`, in `showCampaign`), however it was left — Leave, a closed window, a lost
  power. Left in the first round it is free, as a level lost there is; after, a continue, or the
  campaign's end with none left. Its points are not known and none are counted; its record is
  marked `left`, which the defeat screen's lead says.
- **Co-op**: the host's save is the only one, so it is the host's leaving that loses the level. A
  host's page whose link drops while the team plays on and clears the level still finds the level
  lost on reopening; rare enough to leave.
- **No new save version**: `underway` defaults to null, so the saves from before read as between
  levels.

## 17f. The co-op session's feedback (2026-12-05, CAMPAIGN §5.5, §13)

The users played five co-op levels in one room (2BRN8W) on the desktop app from the repository
(`npm run desktop:supporter`), which records into `~/.config/Bollfort/recordings`, not
`recordings/`. Ten points came back, triaged with the user; every proposal agreed, the ships' aim
after a measurement.

- **The victory or defeat music played on in the room's lobby**: the room's screen is drawn by
  `CampaignRoom.draw`, never by `drawLobby`, whose call for the menu's music fixed the same for
  versus rooms on 2026-10-12. It asks too now.
- **Guests un-readied by the host's upgrade**: the host's page sends the campaign again after
  every choice to keep its save in the room, and `setCampaign` cleared every ready flag. Only
  another level does now (difficulty, level, players, seed; the setup's carry holds the upgrades).
- **Find a game**: a campaign's room had read as a free-for-all, though its listing carried the
  difficulty and level since protocol 39. It is marked (a ship and "Campaign" in a chip, the
  difficulty, "Level n of m", the free seats), and a third filter chooses single matches or
  campaigns; mode and towers tell only single matches apart. Steam's lobby data carries the
  campaign too (`campaign`, `level`; a campaign's room may seat one).
- **The menu's corner piece** was clicked by several players, though it was only a decoration:
  gone, with its picture behind the loading screen, which halves the pictures made there.
- **The Icebreaker's hint**: "walls" for "pieces", and the half about the ice thawing dropped, in
  every language (the user's).
- **The upgrade choice in a room** is the solo's own screen, centred, with the room's Leave; the
  room after it, a seat's card saying "choosing an upgrade". It had taken the map's place.
- **The host leaving** had handed the room to the lowest seat by the versus rule, written for no
  campaign, and the new host's page went on writing the host's campaign into its own saves. A
  campaign's room now ends for everyone once the host has been away the versus lobby's hold (10 s),
  between levels or as a level ends with them still away, each page told the campaign is the
  host's to go on with.
- **A guest who left could not get back in**: the lobby held a seat 10 s, a held seat counted as
  taken so the room left Find a game, and the menu had no way back; a guest away when the host sent
  the next level lost the seat outright. A teammate's seat is now held until the host frees it
  (**Free the seat** on its card, which turns nobody away), on a summary and into the next level
  too, and the menu offers **Back to the room CODE** while one is held (`campaignSeat.ts`, the
  tab's session as the seat's token is). Under Steam the kept match covers a campaign's room
  between levels (`campaign` in `KeptMatch`, `seatHeld`), its button "Back to the campaign's
  room", without the restart's prompt, which speaks of a running match. Not yet tried on the Steam
  bench.
- **Boats on the open sea taken for the fleet**: in a campaign the styles' passing boats keep to
  no ocean (`vesselOcean`): Minimal's, Parchment's, Blueprint's, Cyberpunk's, Bricks', Glass's,
  Chocolate's, Halloween's, Sakura's, Opera's two, Electric's, Cartoon's, Noir's, the Pirates' two,
  Anime's, Mythology's, Medieval's and Night's, and in the supporter package Egypt's two,
  Manuscript's, Steampunk's two, Deep space's, Carnivora's and Subway's. Fish, birds, ducks, the
  blimp and the rest stay. The corner pieces were already hidden in a campaign.
- **The ships hit one castle**: the fleet's one best tile, its ties to scan order, sent most of
  the fire to the castle furthest left. Measured with bots at Level 6 on Normal, every level, four
  seeds, battles with two or more sealed castles: the most-hit castle took 72 % of the hits solo
  and 62 % for a pair, against an even 44 % and 36 %. The user chose distance from the firing ship
  (`fleet.aim.perTile`): at 0.5, 1 and 2 a tile it left 67–71 % and 58–62 %, the ships sailing to
  the castle nearest them. A cost for each hit this battle on the tile's nearest castle
  (`perCastleHit`) spread it: at 2, with 0.5 a tile, 51 % and 39 %; at 4, 50 % and 38 %; at 4
  alone, 48 % and 40 %. The user chose 0.5 and 2. Levels cleared in those runs, 24 each: 14 solo
  and 17 for a pair before, 16 and 18 after — within the noise, but the campaign sweep is to be run
  again with the next tuning. Both levers default to 0, so recorded levels replay.

## 17g. The co-op session's second feedback (2026-12-07, CAMPAIGN §5.1, §13, §14)

Five more points from the users' co-op play, triaged with the user, all built as proposed.

- **The graph's upgrade marks in the wrong colours**: they were coloured by player number from the
  HUD's palette, which is the last match's, not by the colour each person chose (protocol 45). A
  save's players now keep the colour they last played a level in (`colour`, optional, so the save's
  version stays 4), recorded by the host's page in a room and by the solo flow; the room's seats and
  the solo picker override it while shown (`pathColours`). The co-op tip, who took what, has a
  player a line (`data-tip-lines`).
- **"Every ship takes one hit more" went unseen** as a note under the fleet: a row of the fleet's
  own now, a shield with a plus, "Reinforced ships" and "+1 toughness" (the user's words, German
  "Verstärkte Schiffe: +1 Zähigkeit"), the old sentence its tip.
- **Only the host's leaderboard had the campaign**: a teammate's page now writes the campaign the
  room sends once it is finished, won or lost — never before, or it would be offered to resume,
  and only the host's page holds the run.
- **The leaderboard's Back from a finished campaign's end led to the menu**, solo and co-op: it
  returns to that end (`boardExits`), shown from the save in hand since one that did not place has
  been deleted; a co-op campaign's from the page's own copy, the room already left.
- **Grunts lost against many boards**: a ring under each, the same in every style, in the enemy's
  red over a dark edge, pulsing faintly (`art.campaign.grunt.ring`: 0.75 ± 0.2 every 1.6 s, steady
  under reduced motion). Stamped once per tile size in the fleet's layer, so it costs no drawing a
  frame; the Grunts mutator's grunts wear it too. The user to judge it in play.
