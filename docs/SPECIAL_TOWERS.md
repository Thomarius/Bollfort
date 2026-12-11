# Special towers — design and plan

A match may let each player bring one **special tower**: a cannon with an ability of its own,
bought in the cannon phase by giving up two or three ordinary cannons. Each tower makes for a
different way to play — more damage, sturdier walls, a faster tempo — at the price of guns, and
of the points those guns would have scored. This file is the design as discussed with the user
(2026-10-11, its open questions settled 2026-10-14, every tower at two costs 2026-10-16) and the
plan to build it in work packages. **ST1–ST3, ST3b, ST5 and ST6 are built**, with the users'
first feedback, the tower menu and its preview (ARCHIVE 13zm, 13zn); ST4's first balance is
measured (13zk, the Architect's circle 13zl). The users' play-testing, ST8, closed with no
issues found (2026-10-17, ARCHIVE 13zp), and ST7 put the towers into How to play and the
screenshot scenes (13zr). ST4 is closed, its remaining soaks dropped, the towers off by default
for good and the bots' buying rule kept (the user's, ARCHIVE 13zw). The ninth and last tower, the
Subwoofer (§2.9, the user's design, 2026-10-30), is built, balanced and play-tested by the user
with the evened-out towers (ARCHIVE 15t); nothing is open — the team soaks and the test without
the cap of three dropped (ARCHIVE 15u, 14zm); the towers' own sounds, TS, are
in (ARCHIVE 13zx). The sixth tower, the Laser Tower (§2.6, 2026-10-21), is built, balanced and
played by the user; the seventh and eighth, the Frost Cannon (§2.7) and the Lullaby Tower (§2.8),
built, balanced and played by the user (2026-10-23). **The Drone Tower** (§2.10, the user's
design, 2026-11-20) is built, balanced and play-tested, and **replaces the Rapid Cannon** (§5 DR,
ARCHIVE 16r). **The Fortified Tower** (§2.11, the user's design, 2026-11-21) was tried, and kept
as the tenth (2026-11-22): ten towers. **The Ring of Fire** (§2.12) and **the Haunted Tower**
(§2.13), the user's designs, were tried and kept the same day (2026-12-11): twelve. The Rapid Cannon is retired — not offered, never drawn,
asked for by no achievement — its rules kept for the recordings that played it. Open: whether the drone's
area outline stays, the user testing it further. Like PLAN.md it says what is configurable and why and leaves the
values to `config/*.json`; when a package is done its summary moves to ARCHIVE.md and this file
keeps only what is open.

---

## 1. What was decided

- **All towers available from the start.** No experience points or unlocks for now: Bollfort is
  played among friends of very different skill, and unlocks earned by playing would give the
  stronger player more options as well as more skill. Unlocks may come back later as variety,
  never as power.
- **An on/off switch** for special towers among the match settings, beside lives and rounds:
  classic matches stay possible, and a test session can compare both. **Off by default**, for
  good (the user's, 2026-10-17, ARCHIVE 13zw): the towers are a wacky addition, not the base game. A tournament's setup has the same switch (§3.3).
- **Each player brings one tower for the match**, each their own, **or none** — "No tower" was
  taken out on 2026-10-21 (buying is always optional, so a tower brought need never be bought) and
  put back on 2026-10-25 (the user's). A person's choice is remembered in their preferences; never
  chosen, theirs is drawn at random for the visit. **A bot's is drawn at random** from the seed and
  its seat, never none, and shown in the lobby, as the map is — unless **the host chooses it**
  (2026-10-25, the user's): any tower at either cost, or none; Random takes the draw again. Only
  the host chooses, a bot's choice stays with its seat as its level does, into a rematch, and a
  tournament's bots always bring their draws.
- **Bought in the cannon phase only** — the one phase without hurry — by exchanging ordinary
  cannon placements. **At most one special tower a round**, **at most three standing on the
  island**, and **never in the opening placement** after a castle is chosen (the match's start, or
  after a continue). A continue wipes the island, its towers with it, and so frees the count.
  Buying is always optional.
- **Placement is switched with the right mouse button**, unused in the cannon phase today: normal
  cannon or the special tower. Mouse only, as every action.
- **Firing uses the left button only** (the user's design, 2026-10-14): a ready special tower
  whose shot does something on impact is always first in line, the nearest of them if several are
  ready. Its readiness is shown by its emblem beside the aiming cursor and a glow on it (§2.2).
- **A tower scores as the cannons it cost** (`gunPoints`, `gunsWorth`; the user's balance after
  ST3, 2026-10-14): a variant of cost 3 as three guns firing, one of cost 2 as two. At
  first it counted as one gun, which made a tower of cost 3 cost two guns' points every round it
  stood — and Bertha won 3 of 12 in a first look. For the gun cap it still counts as one.
- **The graphics are each style's own cannon with an emblem** for the tower's kind — one shared
  mark in every style, as the main castle's crown is — and generic, palette-tinted effects for
  its shots. Custom tower art for a few styles stays possible later, never promised for all
  nineteen.
- **The first version brings three towers**: **Big Bertha** (offence), **Architect** (defence),
  **Rapid Cannon** (more guns in less room). Each is deterministic without new randomness, simple
  in the rules, and gives the bots a clear placement rule. More follow by the user's designs. The fourth, the
  **Lightning Tower** (offence by chain strikes, §2.4), came on 2026-10-17, the user's design.
- **The sixth, the Laser Tower** (a beam through the first walls on its line, §2.6), came on
  2026-10-21, the user's design; the seventh, the **Frost Cannon** (a shot that freezes the tile it
  hits against building, §2.7), the same day — a risky one, the user's on purpose; and the
  eighth, the **Lullaby Tower** (a shot that lulls the enemy guns nearest it to sleep, §2.8).
- **Every tower comes at two costs, 2 and 3 cannons** (the user's, 2026-10-16): a player chooses
  the tower and the cost that suits them — a variant (§2.3). The cost-3 variant is the stronger
  tower, since it is bought only in rounds its owner holds a second castle. Never a cost of 1. A
  variant that cannot be balanced may be left out in config, so a tower can come at one cost.
  Every later tower is designed with both costs in mind, each by its own lever.
- **The balance goal** (the user's, loosened 2026-10-16 — the towers are a fun, wacky addition,
  not a tournament standard): each variant wins **50–70%** against an equal player using none, and
  a tower's two variants **40–60%** head to head. **From the Lightning Tower on** (the user's,
  2026-10-17), a new tower is balanced at Level 5 only: its two variants against each other and
  each against an equal bot with no tower.
- **Dropped**: the Magma Thrower (a burning tile blocking placement can make a ring unsealable —
  a forced lost life, the most frustrating loss there is) and the Spotter (where opponents' shots
  will land gives no real advantage). **Shelved**: the Keep (a tower counting as a castle; very
  hard to balance).

---

## 2. The rules

### 2.1 Choosing and buying

- With special towers switched on, every seat — person or bot — has a **chosen tower** for the
  whole match (its loadout); the rules still take none, which an old page or recording may send. People choose in the lobby; bots' are drawn from the seed when
  the table is set (§3.5).
- In a cannon phase that is not the player's opening one (`owesCastleChoice` was false when the
  phase began), a player holding at least the tower's **cost** in cannons to place, with fewer
  than `maxOwned` towers on their island, may place their tower instead of that many cannons, once
  a round. It is placed like a cannon: on free land inside their own sealed territory
  (`canPlaceCannon`'s rules, which already keep every gun on its owner's island — a teammate's
  island takes walls, never guns), with the tower's own footprint — 2×2 like a cannon, or 3×3
  where the tower's balance wants placement to be harder.
- **The cost meets the reward**: a sealed main castle earns 2 cannons and every other sealed
  castle 1 (`ruleset.cannons`), and cannons unplaced at the phase's end are lost — nothing is
  saved towards a tower. So a variant of cost 2 is open to anyone holding their main castle, and
  one of cost 3 only to a player holding a second castle as well. That is meant (the user's
  design, 2026-10-14, every tower at both costs 2026-10-16): the stronger variant carries a risk,
  and the cost is a real decision — a defensive or slower player who rarely walls a second castle
  may rather choose cost 2. Two things tilt it, for the soaks to weigh: how often a player holds
  two castles differs by level, so a pair even at one level may not be at another; and with the
  cap of three a cost-2 player reaches it sooner and gives up 6 cannons for it against 9, so
  match length counts a little.
- **The right mouse button switches the ghost** between an ordinary cannon and the tower; the
  ghost shows the tower's footprint, emblem and cost, and turns invalid where it cannot stand,
  or when the player cannot afford it, has placed one this round, owns the most allowed, or is in
  an opening placement.

### 2.2 Living and firing

- A tower is a cannon in every other way: it stays where it stands, it goes **inert outside
  sealed ground** like any gun (so an investment outside a safe wall is a real risk — wanted:
  it rewards the big, safe enclosure people build), it is never destroyed, it scores as **the cannons
  it cost** at each resolution, and a continue wipes it with everything else.
- **Towers of two sorts.** A tower whose shot does something on impact — Big Bertha, the Lightning
  Tower, the Biggest Bertha, the Laser Tower — is an **impact tower**. A tower that fires ordinary shots — the
  Architect, the Rapid Cannon, however quick its reload — is not: it changes nothing about where
  to aim, and fires as any gun.
- **Every shot is a left click**, and the sim chooses the gun (`findReadyCannon`): the nearest
  ready impact tower if any is ready, otherwise the nearest ready gun of the rest, as today. So
  the player decides where a Bertha's shot lands by when they click, not which button.
- **The towers' emblems beside the cursor** (the user's, 2026-10-30): below and right of the
  reticle, each impact tower's emblem on a dark disc filling from the bottom in amber as it
  reloads, lit amber whole while it is ready, greyed asleep — the one ready soonest, or all of
  them, as the player sets **Tower emblems** in Options and the pause menu (Next by default). A
  tower that will not be ready before the barrage ends, the Biggest Bertha once fired, shows
  none. They replaced a second reload ring inside the guns' one, which every test mixed up with
  it. While an impact tower is ready **the aiming cursor glows** too — one glow for every kind at
  first, each kind's own animation later (the Lightning Tower's crackle, the Berthas' flames, the
  Lullaby's Zs, the Frost Cannon's snowflakes and the Subwoofer's rings and band, 2026-10-30), so
  only the Laser's line keeps the glow. Neither shows for a player with no impact tower.
- Passive abilities (the Architect's repair) need no firing.

### 2.3 The first three towers

Every number below is kept in config, as ST4's first soaks left them (ARCHIVE 13zk and 13zl, the
starting values in brackets). Each tower has a variant at cost 2 and one at cost 3 (§1), told
apart by levers of their own — the thing that defines the tower stays the same in both.

| Tower        | Cost 2                | Cost 3                     | What stays                     |
| ------------ | --------------------- | -------------------------- | ------------------------------ |
| Big Bertha   | flight factor 1 (1.5) | flight factor 0.85 (1)     | the `plus5` crater             |
| Architect    | reach 2.2, 16 tiles   | reach 2.6, 24 tiles        | an ordinary gun in combat      |
| Rapid Cannon | 2 barrels, flight 1   | 3 barrels, flight 1.15 (1) | each barrel an ordinary cannon |

**Big Bertha** — offence.

- Cost 3 or 2, footprint 2×2 (3×3 a lever if it proves too strong). An impact tower.
- Its shot clears a larger crater: `plus5` (the tile and its four neighbours), the pattern that
  already exists for ordinary shots (`craterPattern`), against an opponent's walls only, as
  every crater. Points per wall cleared as ever, so it also scores more.
- Its value is the breach, not the tiles: one shot opens a wall up to three thick, where
  ordinary guns need shots in line. Three ordinary guns take three tiles a flight; a Bertha's
  cross takes about three of a single wall and more of a thick one.
- Its flight is a factor on `flightTicks`. At cost 2 the crater stays — it is what she is — and
  the user's idea was a longer flight (2026-10-16), 1.5 to start against 1 at cost 3: a combat
  phase of 10 s holds 4–5 flights of an ordinary gun, so each step of the factor is about one
  breach a phase more or less. The soaks put both quicker (ARCHIVE 13zk): at full accuracy a
  Bertha of cost 3 at a gun's flight did about what her three cannons would, and gained nothing
  above Level 3 — so 0.85 at cost 3 and 1 at cost 2. A cooldown after landing instead was considered and kept in reserve, should the
  slow shell feel wrong in play: it would be a new rule, and break "flight time is the reload"
  for one tower.
- A 9-tile crater (`square9`) would break most rings with one shot: not at first.

**Architect** — defence.

- Cost 2 or 3, footprint 2×2. Less offence, more security: it fires ordinary shots like a cannon.
- **At the end of each combat phase**, before the banner, it **rebuilds the walls its owner lost
  to shots in that combat** within its reach on its own island: a circle, a tile's centre within
  the repair radius of the footprint's centre (`inRepairReach`) — 2.2 at cost 2, the 4×4 round its
  footprint, and 2.6 at cost 3, 24 tiles. It was a square at first, 1 and 2 tiles out from the
  footprint (2 and 3 to start, far too strong at Levels 3–5), and a square moves only in whole
  rings, 16 tiles to 36, so cost 3 was given a slower gun; the user disliked that debuff, and the
  circle's finer steps replaced it (ARCHIVE 13zl). Then the repair is on the board through the
  intermission, where the player sees it and the bots plan their build on a snapshot that already
  holds it (ARCHIVE 13zf).
- Only where the tile is free, and only if the Architect is active — as of the last resolution,
  the same rule that lets a gun fire, since shots landing do not refresh the enclosure. The
  repaired walls are the island's own again. The attacker keeps the points for them: the shot
  did land.
- Levers: the radius by cost, a real number (round a 2×2: 2.2 → 16 tiles, 2.6 → 24, 3 → 32). It
  repairs only walls lost to shots, never walls swept as orphans. And its gun's reload: **at cost
  2 a flight factor of 2**, the gun firing about half as often (the user's, 2026-10-30, §5 BS) —
  as good as the dearer one against no tower, it had been the strongest of the cost-2 towers; a
  smaller reach without the ring's corners, which are what a breach takes, and a cap on walls
  rebuilt, a rule not seen, were weighed and dropped.

**Rapid Cannon** — more guns in less room (redesigned by the user, 2026-10-16). **Retired
2026-11-20** for the Drone Tower (§2.10, §5 DR): no longer offered, its rules kept for the
recordings that played it.

- Cost 2 or 3, footprint 2×2. Not an impact tower: it fires with the ordinary guns.
- **As many cannons stacked on one footprint as it cost**: a barrel for each, each with its own
  shot in flight and so its own reload — exactly 2 or 3 ordinary cannons, standing where one does
  (`Cannon.shotIds`, `barrelsOf`). Simple to use, and its advantage is room: a tight
  wall is the one with nowhere to put a gun (the minimum-cut problem), and a Rapid 3 puts three
  there. Its risk is the same concentration: inert ground silences every barrel at once.
- If room is not advantage enough, its lever is a slightly **shorter** flight for its barrels —
  a factor a little under 1, such as 0.9 (a longer one would be a slower reload, a penalty). The
  soaks found Rapid 2 on target as it is and Rapid 3 a little strong, its barrels now at 1.15.
- Replaces the first design, one barrel with a flight factor of 0.4: at cost 3 it would have
  needed about 0.27, some 450 ms, where the bots' `readyDelayMs` (up to 500 ms) and a person's
  clicking set the pace rather than the flight, so more speed stops paying.

### 2.4 The Lightning Tower

The user's design (2026-10-17), the old sketch "Chain Lightning" made precise. An impact tower:
whenever it is ready it fires first, as Big Bertha does.

- **It strikes on the instant.** No shell flies: the tile clicked is struck on the tick the tower
  fires, and from there the bolt **jumps** — to a wall at random within its reach of the last
  tile struck, any live opponent's (so where islands lie close it leaps the channel to a second
  opponent), never the player's own or a teammate's, never a tile struck before. Every strike
  clears one tile, as an ordinary shot does, and scores as one; an Architect rebuilds what it
  takes like any shot's.
- **No wall in reach**, or a jump that misses by the variant's miss chance: the jump strikes a
  tile at random in reach, and the chain goes on from that tile all the same (the user's).
- **Its reload is an ordinary shot's flight** from the tower to the tile clicked, though nothing
  flies (times its `flightFactor`, 1 to start): the shot stays "in the air" that long, landing
  nothing, so every reload rule and the cursor's ring hold as for any gun.
- **Levers by cost**: `jumps` — 2 at cost 2, 3 at cost 3 (so up to 3 and 4 strikes), the main one;
  `missChance` — the user prefers more jumps that may miss to fewer that do not, and the soaks put
  it at 0.6 at both costs (§5 LT), **0.67 at cost 3** since (2026-10-30, §5 BS: the strongest of
  the cost-3 towers); `jumpRadius`, 4 tiles, a circle from the last strike's centre.
- **Chance from the seed**: a stream of its own for every shot (`streamFor(seed, lightning:id)`),
  so every client draws the same chain.
- **Seen and heard**: a lightning-bolt emblem; on the cursor while it is ready, a crackle of short
  bolts round the reticle (no reach circle — the chain stays a surprise, the user's); its strike a
  jagged bolt from the tower through every tile struck, jumping from one to the next, a flash at
  each; heard once a strike (`lightning_strike`, `tower_lightning.mp3`), never for the jumps.
- **Bots** aim it at the block of an opponent's weakest wall with the most of their wall within
  its reach, by the misses of their level, and buy and site it as an ordinary gun goes.

### 2.5 The Biggest Bertha

The user's design (2026-10-17): an absolutely massive cannon, one enormous shell a combat phase,
so the one shot has to count. Big Bertha made bigger and slower, an impact tower that fires first
whenever it is ready, as she does (the user's: no button of its own).

- **One shell a combat phase.** Its flight is fixed, **10 seconds** near or far (`flightMs`), and
  the flight is the reload: as long as the combat phase, so it fires once in each. Fired late, it
  lands in the intermission, which waits for the last shot down — accepted (the user's: nobody
  holds their first shot for long).
- **Its crater a circle**: every tile whose centre is within `craterRadius` of the tile aimed at
  — **2** at cost 2 (13 tiles, 5 across), **2.5** at cost 3 (21, 5 across and fuller), set by the
  soaks (§5 BB) once the bots aimed it as people do; it was 4.5 and 5.5 (69 and 97 tiles), which
  in people's hands took a whole castle's ring a shot (2026-10-19, ARCHIVE 14h). A fractional
  radius moves it a few tiles at a time, as the Architect's reach does. Only opponents' walls, as every shot.
- **A tower like the rest**: 2×2, at both costs, under the cap of three (the user's).
- **Seen and heard**: a lit bomb for its emblem; while it is ready, its circle outlined under the
  cursor and a ring of flames as wide; a blast over every tile it clears, longer than Bertha's;
  fired with a cannon's sound, landing with its own (`tower_biggest_impact`,
  `tower_biggestbertha.mp3`). No warning for the target (the user's): you see only your own
  shots.
- **Bots** aim it as Big Bertha, where its crater takes the most of an opponent's weakest wall,
  and buy and site it as an ordinary gun goes.

### 2.6 The Laser Tower

The user's design (2026-10-21): a beam that burns through walls in a line. An impact tower:
whenever it is ready it fires first, as Big Bertha does.

- **The click sets only the direction.** The beam runs from the tower's centre through the
  centre of the tile clicked and on to the map's edge, and clears **the first walls on its line**
  — `pierce` of them — however far they are: any live opponent's, so it crosses a channel to a
  second opponent (the user's); its owner's own walls, a teammate's and an eliminated player's
  rubble it passes over, uncounted. A click on one's own island or a teammate's is refused, as
  for every shot (the user's), so a beam is aimed at or past its target.
- **It strikes on the instant**, as the Lightning Tower does: the walls fall on the tick it fires,
  each scoring as one, and an Architect rebuilds them as any shot's.
- **Its reload is an ordinary shot's flight to the first wall it clears**, times `flightFactor`
  (1 to start), not to the tile clicked — the user's: clicked by the tower's own shore in the
  enemy's direction, the beam would otherwise reload in no time. Clearing nothing, it reloads by
  the flight to the tile clicked. The shot stays in the air that long and lands nothing, so every
  reload rule and the cursor's ring hold.
- **The line is exact**: every tile the ray passes through, walked in doubled coordinates
  (`traceLaser`). A ray through a tile's corner steps diagonally, touching neither side tile; a
  sealing wall is 4-connected, so a corner it holds is always one of the two tiles the ray does
  enter, and no beam slips through a wall. A 2×2 tower's centre is a tile corner, so its beam
  meets such corners often.
- **Its lever by cost is `pierce`**, the walls it clears — **2 at cost 2, 2.5 at cost 3**, set by
  the soaks (§5 LZ; 3 and 4 to start, far too strong). A fraction is the chance of one more (the
  user's: 3.5 clears 3, and a fourth half the time),
  drawn from a stream of its own for every shot (`streamFor(seed, laser:id)`), drawn whole lever
  or not, so every client draws the same.
- **Seen and heard**: a lens with its beam for its emblem; while it is ready, a faint line from
  the tower through the cursor to the board's edge (the user's), a glow in the player's colour
  round a white core, as their beam is (the users', red at first), and not the walls it would clear — that is for the player to read; its beam drawn out from the
  tower in its owner's colour round a white core, held and faded, each wall flashing as it burns;
  heard once a beam (`laser_fire`, the user's `tower_laser.mp3`).
- **Bots** aim it at the block of the chosen opponent's wall whose beam, traced as the rules will
  fire it, clears most — the weakest wall's blocks counting three, any other rival's one, for the
  walls it is sure to clear — so a beam along a thin wall, or through it to the ring behind,
  wins; and buy and site it as an ordinary gun goes.

### 2.7 The Frost Cannon

The user's design (2026-10-21), meant as a risky tower: a shot like a cannon's, but the tile it
hits cannot be built on in the next build phase. A precise hit can make a castle's ring
unsealable — the very risk the Magma Thrower was dropped for (§1), taken on deliberately this
time, and measured rather than assumed (§5 FR). An impact tower: whenever it is ready it fires
first.

- **It lands as an ordinary shot** — a cannon's flight, its reload — and clears the wall it hits
  as a cannon does, one tile, scoring as one. Its area is never to grow (the user's): one tile is
  dangerous enough.
- **The tile it hits is frozen**, wall or bare ground alike (the user's: the simplest rule), for
  the **first `freezeShare` of the next build phase** — nothing may be laid on it (`frozen`, a
  refusal of its own). A whole phase's freeze lasts through the overtime only where
  `throughOvertime` says so; less than a whole phase thaws at that share of the phase's 20
  seconds. The cannon phase after is never frozen: every freeze ends with the build phase. A sea
  tile it hits is not frozen, the sea taking no piece anyway; a tile frozen twice keeps the longer
  freeze.
- **Counters**: an Architect thaws every frozen tile of its owner's island in its reach as the
  barrage ends, as it rebuilds the walls (the user's); and a continue wipes the island's freezes
  with the rest of it — the island starts afresh (the user's). No cap on freezes (the user's).
- **The levers by cost**: **60% of the phase at cost 2; the whole phase at cost 3, the overtime
  too** — set by the soaks (§5 FR; until the clock ran out at first, through the overtime since
  2026-10-30, the user's: cleaner, and about as strong). **Its reload a flight factor of 0.85**
  at both costs (2026-10-30, §5 BS: the weakest of the towers at both costs).
  Dropped as levers, by the user: a wider area, freezing only some shots a phase, and a cap a
  victim — hard to explain or to grasp.
- **Determinism**: the freezes are a list in the match (`frozen`), each a tile, its share, whether
  it lasts through the overtime and its thaw tick, given as the build phase opens
  (`startFreezes`); hashed only while there are any, so a match without them hashes as it always
  did, and copied by a rollout, which opens that phase too.
- **Seen and heard**: a snowflake for its emblem; while it is ready, a ring of frost round the
  cursor and snowflakes drifting round it (the user's, 2026-10-30); each frozen tile a block of ice over the board
  in every style, the whole tile, a dark rim outside a white one and a shadow, so it reads on any
  ground and colour, a glint running across it now and then; solid to the end, cracks spreading
  across it as its thaw nears, then shattering (the users': shrinking read as passable); a red
  cross on any frozen cell under the piece in hand; a burst of frost where the shot lands. It lands
  with a cannon's impact, the user's `tower_frost.mp3` over it (`frost_impact`).
- **Bots**: aim it as Bertha, at the chosen opponent's weakest wall (its crater one tile); and in
  building treat a frozen tile of their own island as one no piece covers, so their seal routes
  round it, until it thaws (`markUncoverable`, `coverable`).
- **The risk measured**: the statistics' `frozenAtBuild` (tiles of the island frozen as the phase
  opened) and `repairFrozen` (of the cells the tightest seal still lacked on the last tick, those
  frozen) — rounds a freeze may have cost.

### 2.8 The Lullaby Tower

The user's design (2026-10-21, reworked 2026-10-22): a tower that sings enemy guns to sleep for a
while — a direct and passing answer to guns, above all to special towers. An impact tower:
whenever it is ready it fires first (the user's).

- **It shoots as a cannon does** — a cannon's flight and reload, the wall it hits cleared, one tile,
  scoring as one — and sings besides (the user's): **the `targets` viable enemy guns nearest the
  tile hit**, within `sleepRadius` of it (to the nearest tile of a gun's footprint), are **lulled
  once each** — 2 guns at cost 2, 3 at cost 3 (`lullTargets`). Viable: active, awake, and of a kind
  not `immune` — the Biggest Bertha never sleeps (the user's); the Architect, which fires as a
  cannon in combat, is lulled as one (`asCannons`, the user's, 2026-10-23), its repair after combat
  untouched.
- **A gun lulled as often as its threshold falls asleep**: a cannon at once, a special tower after
  `towerLulls` lullabies (2) — so a hit among cannons silences several, and a tower takes two
  (the user's design, the threshold by cost at first, `null`). Asleep, a gun fires nothing for
  `sleepMs`, **its reload paused**: it may fire again `sleepMs` after the moment it would have —
  now if it was loaded, else as its first shot in the air lands — so a sleep costs its gun that
  long whenever it falls. Its shot in the air lands; an Architect still rebuilds; a gun asleep still
  scores. A Rapid Cannon sleeps as one gun.
- **Only in combat, nothing carried over**: a shot landing in the intermission lulls nothing, and
  every gun wakes, its lullabies forgotten, as the combat phase ends.
- **The levers by cost**: `targets` (2, 3), `sleepRadius` (8; null for anywhere), `sleepMs` (3
  seconds both), `towerLulls` (2), `immune`. Set by the soaks (§5 LB).
- **The first design**, one gun a shot — the nearest within 1.5 tiles, asleep for 2 or 3 seconds —
  was too weak: bots stand their towers off the walls, so its sleep fell on a tower in 7% of shots;
  4 and 6 seconds changed little (ARCHIVE 14m).
- **Determinism**: a gun asleep carries `asleepUntil`, a gun lulled short of its sleep `lulled`;
  both hashed only while any gun has one, so a match without them hashes as before; carried in the
  snapshot.
- **Seen and heard**: a crescent moon for its emblem; a gun asleep dimmed, a rising stack of Zs over
  it, one for each second left, the last fading as it wakes (the user's); a tower lulled short of
  its sleep a row of pips, those lullabies taken filled; dark round white to read on any ground.
  The reload rings pass a sleeping gun over. While it is ready, under the cursor its reach a soft
  lavender circle and Zs circling the cursor (the user's, after their play-test). The user's
  `tower_lullaby.mp3` over the cannon's impact, once a shot that puts any gun to sleep
  (`lullaby`).
- **Bots** always aim at a block of the opponent's wall, the weakest wall's counting three and any
  other one, and two more where the lullaby reaches as many viable guns as it may (the user's);
  a bot's own gun asleep is not ready to it. The statistics' `sleepDealt`: seconds of sleep a
  player's shots put on rival guns a round; `shotStats.ts` counts the guns slept by kind.

### 2.9 The Subwoofer

The user's design (2026-10-30), the ninth and last tower, reworked the same day: a wave several
walls wide. An impact tower: whenever it is ready it fires first, as Big Bertha does. The name the
user's, weighed against Shockwave, Tsunami and the Jericho Horn.

- **The click sets only the direction**, as the Laser Tower's does, at any angle: the wave runs
  from the tower's centre through the tile clicked and on to the map's edge.
- **`waveWidth` lanes side by side, a tile apart** — **2 at cost 2, 3 at cost 3** — centred on the
  line aimed, shifted across the rows where the line runs mostly along a row, across the columns
  otherwise, so every lane is an exact ray (`waveRays`, the Laser's walk, `walkRay`). Each lane
  clears **the first wall it reaches** that its owner may (`strikable`): any live opponent's,
  across a channel too; its own, a teammate's and the rubble of the eliminated it passes over. So
  a wave opens a gap as wide as itself in one wall, where the Laser goes deep through several.
- **It travels**, `waveTilesPerSecond` (20) along the line's longer axis, exact without a square
  root, a wall falling as the front passes the middle of its tile. A lane whose wall another shot
  cleared first runs on to the next, or off the map. A wave still travelling as combat ends lands
  in the intermission, which waits for it as for any shot.
- **Its reload is an ordinary shot's flight to the nearest wall a lane would clear** as it fires,
  times `flightFactor` — to the tile clicked if none — as the Laser's is; the shot stays in the air
  that long, landing nothing (`strikesOnFiring`).
- **Its levers by cost**: the width, 2 and 3, and the flight factor — 1 at cost 2, **1.15 at cost
  3**, set by the soaks (§5 SW, §5 BS).
- **Determinism**: no chance at all. The waves in flight are a list in the match (`waves`), each
  lane a ray in doubled coordinates and whether it is done, hashed only while there are any, so a
  match without them hashes as before; carried in the snapshot.
- **Seen and heard**: a loudspeaker for its emblem; while it is ready, the band its wave will sweep,
  from the tower through the cursor to the board's edge, as wide as its lanes (a line a lane at
  first, as the Laser's, which did not read as a wave — the user's, 2026-10-30), and rings of sound
  pulsing out from the cursor; a wave as arcs bowed forward down each lane
  in its owner's colour round a white core, a blast where a lane clears a wall; the user's
  `tower_subwoofer.mp3` as it fires, once a tick however many fire and not again within half a
  second — it is a second and a half long (the user's: it must not get messy).
- **Bots** aim it at the block of the chosen opponent's wall where its lanes' first walls, traced
  as the rules will send them (`waveTargets`), take most — the weakest wall's counting three, any
  other rival's one — and buy and site it as an ordinary gun goes.
- **The first design**, built and soaked first: no click fired it — every `cooldownMs` of a combat
  phase, its first wave a cooldown in, a wave in one of the four cardinal directions towards the
  nearest enemy wall, two lanes wide and then four. The cooldown did not move it; four lanes
  balanced it at two players; but against the other towers it was the weakest at both costs (§5
  SW, BS), and the user chose to aim it instead.

### 2.10 The Drone Tower (a trial)

The user's design (2026-11-20), meant to replace the Rapid Cannon, the plainest tower, if it
proves itself; else a tenth, or dropped (§5 DR). Convenience for chaos: it fires **by itself**,
never by a click, at a wall chosen at random near where its owner is shooting. A drone circles the
tower and each shot is a small missile from it.

- **A third sort of tower**, neither an impact tower nor an ordinary gun: a click never fires it
  (`findReadyCannon` passes it over), and the sim fires it on its own whenever a barrel is loaded
  and it has a target.
- **Barrels as the Rapid Cannon's**: one a cannon it cost, 2 or 3, each with its own shot in
  flight and so its own reload (`shotIds`, `barrelsOf`) — its cost, not a lever of its own. Between two launches of one tower at
  least `launchGapMs` (250 to start), so a full tower ripples rather than firing at once; through
  a phase the barrels spread out on their own.
- **Its anchor is its owner's last shot** (option B, the user's, 2026-11-20): the tile of the last
  `fire` the rules accepted from that player, by any gun. The cursor is never known to the sim,
  and sending it would be a new action, a longer recording and every client told where a rival
  aims; the last click is already in the log, and a player clicks often enough that it follows
  their aim. **Kept from phase to phase** (the user's), and through a continue; none until the
  player's first shot of the match, and while there is none it holds fire. The menu's text must
  say it plainly: your own shots aim it.
- **Its target**, chosen as a barrel launches: at random among the walls within `radius` (**4** to
  start, the user's, 2026-11-20: 2.5 seemed too small; a circle from the anchor tile's centre, as the Architect's reach) that its owner may
  strike (`strikable`: a live opponent's, never its own, a teammate's or rubble), less the tiles
  its owner's shots are already flying to. **None, it holds fire** (the user's) and tries again
  next tick. The draw from `streamFor(seed, 'drone:' + shot id)`, as the Lightning Tower's.
- **It flies as a cannon's shot from the tower**, `flightTicks` times `flightFactor` (**1.6**
  at both costs, set by the soaks, §5 DR; 1 at first, far too strong), whatever the drone's drawn place; the flight is the reload. A shot beaten to its tile
  lands on nothing, as any.
- **A gun in every other way**: inert outside sealed ground, scoring as the cannons it cost, under
  the cap of three, 2×2. **Asleep, it is shut down** for the sleep's whole length (the user's,
  2026-11-20): a Lullaby lulls it as any tower, asleep at the second lullaby (`towerLulls`), its
  reload paused as every gun's, and no barrel launches before it wakes.
- **Levers by cost** (`ruleset.specials.drone`): `flightFactor`, `radius` (wider is more chaos
  and less worth) and `launchGapMs`; the barrels are its cost.
- **Determinism**: the anchor is a player's (`PlayerState.droneAnchor`, a tile or null), hashed
  only while a Drone Tower stands, as the Subwoofer's waves are, so every older match hashes as
  before; the kind and its variants appended to the hash's codes; carried in the snapshot. The
  sim fires its drones in seat order after the tick's actions, so a click and a launch on one tick
  see the new anchor.
- **Why it should pay, for bots and people alike** (the user's point, measured 2026-11-20 with
  `shotStats.ts`): a bot fires at most one shot every `fireIntervalMs` (420 ms at Level 1, 210 at
  5), a person as fast as they click, while a gun reloads in 1.6 s and 45 ms a tile, some 2.8 s.
  So a Level 5 bot serves about thirteen guns and a Level 1 bot about seven, and a gun beyond that
  adds nothing. Active guns stood loaded and unfired **26% of the time at Level 5 and 36% at
  Level 3** in bot tables (four matches of two each); in the recordings, **16–22% for people**
  and 13–24% for the bots they played. A drone's barrels fire beside that limit, not within it.
  The first Subwoofer, also unaimed, was the weakest tower — but its walls were the nearest on two
  fixed rows, where the drone's follow the owner's aim (§2.9).
- **Seen and heard** (DR3, the user's choices, 2026-11-20; `render/drones.ts`): a drone from above
  for its emblem, four rotors on crossed arms. **A drone per barrel**, 2 or 3, circling the tower
  in the towers' layer over every style — its frame dark and its rotors in the owner's colour,
  since a drone all in that colour was lost on its own ground; parked on the tower's corners while
  asleep, inert or out of combat. **Each style's own drone** since 2026-11-20 (the user's: the
  quadcopter looked wrong in most styles; `Theme.drone`, `render/droneLooks.ts`, a style in a
  folder of its own bringing its own): plain discs in Minimal, one pixel falcon for Medieval
  and Night, a bat, a paper crane, a beer mat, a camera drone in Sports, vultures in the Wild West
  and so on, each a body in the style's colours, a mark taking the owner's and ink over both, with
  a beat of a few frames; every one parked and flying on `?drones=preview`. **One shared missile** (per-style ones only
  if the tower is kept): from where its drone was as it launched to the tile, on a low arc, a
  smoke trail and a flame behind; the styles never draw these shots (`withoutInstantShots`), so the
  ring where one will land is drawn there for its owner, as for every shot. Everything moves by
  the match's clock, so a pause holds it still. **The area** outlined faintly round the anchor for
  its owner in combat, in their colour (`drawDroneArea`), whether the game keeps it to decide.
  Its launch, the user's `tower_drone.mp3` (`drone_launch`), in place of a cannon's; it lands as
  any shot. **The tower menu** two rows of six for the eleven choices; its **preview** a cannon
  beside the tower firing at the rival's wall, which sets the area, then one volley into it; How
  to play's tower round takes it in.
- **Bots** need no aim: their own shots anchor it, and they shoot the weakest wall. The `Gunner`
  must not count its barrels as guns ready to fire, or it would spend its turns on clicks that
  fire none. Bought and sited as an ordinary gun goes; for `minGuns` its barrels count, as the
  Rapid Cannon's do.

---

### 2.11 The Fortified Tower

The user's design (2026-11-21), to learn whether the concept works at all: it may be kept, replace
a tower, or be dropped (§5 CS). **Wall that cannot be destroyed.** First called the Cornerstone in
the soaks (`soaks/cornerstone-*`); named **Fortified Tower**, _Wehrturm_, _Wehrtorm_ (the user's,
2026-11-21), `fortified` in the code. **Kept as the tenth tower** (the user's, 2026-11-22, after
their tests): offered and drawn as any, counted by Tower of Babel, and with an achievement of its
own, Rock solid (`ROCK_SOLID`: three standing at once, each laid over two of its owner's wall
blocks). Its trial status, `TRIAL_KINDS`, is gone with it. Its team names in tournaments are
the fortress's (`towerTeams.fortified`). The tower menu shows the ten in two rows of five, with
no tower in a strip above them beside a bot's Random.

- **Wall for everything but damage** (the user's): its footprint is `Structure.Stone`, which
  `isWallLike` counts with wall — the escape flood, the sweep (a wall beside it keeps it as a
  neighbour), the build phase's ground taken. Nothing clears it (`strikable` asks for wall alone):
  a shot or a crater lands on it for nothing.
- **It takes one hit of a strike, whatever its size** (the user's, 2026-11-21; only an
  opponent's, `opposingStone` — its owner's own and a teammate's are passed, and an eliminated
  player's guns are cleared away, Fortified Towers with them):
  - a **drone** or a **bolt's jump** may draw it as one wall among the walls, not tile by tile
    (`strikeCandidates`); a drone not while one of its owner's missiles flies to any of its
    tiles, a bolt not again once it struck it;
  - a **Laser** beam spends one of its hits on it, on the first of its tiles it meets, passes the
    rest free and goes on to the walls beyond with any left; its reload the flight to its first
    hit, Fortified Tower or wall (`LaserBeam.hits`);
  - a **Subwoofer** wave's first lane to arrive is taken there and ends; the wave's other lanes
    pass through it (`Wave.absorbed`, ties by lane), and the bots' preview of a wave plays the
    same out (`waveTargets`). `absorbed` is hashed and carried only once a lane has been taken,
    so every older match hashes as before.
- **Placed in the cannon phase**, every tile its owner's empty sealed ground or a wall of their own
  island, which it replaces at once; never a tile beyond the ring (the user's: bulging outward
  would seal new ground); touching their sealed ground. Laid over wall it can only add to what
  blocks the flood, so it never unseals anything. The enclosure is solved again as it is placed.
- **Active while it touches its owner's sealed ground**, orthogonally; inert otherwise, as any gun
  outside sealed ground. Its tiles are wall and never score as ground; it scores as the cannons
  it cost while active, as every tower.
- **Levers by cost**: the footprint, 2×2 at cost 2 and 3×3 at cost 3 (a 2×3 would need turning,
  a protocol change, left until the concept stands), and **`fires`**: an ordinary cannon's shot
  from its centre, `flightFactor` its reload, not an impact tower. Not firing it is never chosen
  by a click, never lulled, and the bots count it as no gun. **Firing, at both costs** (the
  user's, 2026-11-21), and **`barrels`**, each with its own flight as the Rapid Cannon's: **a
  2×2 of one barrel at flight 0.9 for cost 2, a 3×3 of two at 1.1 for cost 3** (the user's, after
  the soaks of §5 CS: no reload as quick as 0.5, the 3×3 to stand out, and its result against no
  tower, 80, not minded).
- **The cap of three stands for it**: a ring of nothing but Fortified Towers needs four junctions,
  where two towers meet at a corner, and three rectangles give at most three; four could pinwheel
  round a castle and seal it for good.
- **Bots**: their seals run through it free (`passable`), their breaches never through it
  (`weakestWall`), and their shots never aim at it — their misses, which land beside the wall aimed
  at, may land on it as on any ground (the user's: no rule of the tower's there). They site it over a
  corner of their wall first — 9 points a corner, a tile where the wall turns, wall on exactly
  one side across and one along — then over the most of their own wall, the weakest wall counting
  three, then over the least sealed ground (`siteFortified`).
- **Seen** (the user's, 2026-11-21): a block of its style's wall with a gun on top, two on the
  3×3, and its emblem, a keep under three merlons, below it. No style knows it:
  `render/fortified.ts` hands every style a board where its tiles are wall and the tower is that
  many ordinary 1×1 guns, each barrel's shot given to its own gun (the first with none in the air;
  the sim does not say which barrel fired) and leaving from it, so each gun aims, recoils and
  reloads apart. **Every gun is drawn full size** (the user's, after `?fortified=preview`: the
  styles that drew them so looked best): its plate at the 1×1 footprint, so the wall shows round
  it, the gun itself at an ordinary cannon's span (`gunSpan`), the 3×3's two overlapping a little.
  Minimal's gun is its square, which had covered the 2×2 whole and looked an ordinary cannon (the
  users' feedback, 2026-11-21): there the tower is drawn with **battlements** round its rim,
  merlons in the wall's colour and crenels a shade darker, its gun smaller inside them
  (`flat.fortifiedRim` 0.28, `flat.fortifiedGunSpan` 1.3 tiles; the display tells a style which
  tower a gun stands on, `towerUnder`). Its shot sounds as a cannon's. The tower menu's eleventh
  card stands alone in a third row, centred, for now; its preview opens on the ring whole, holds
  the tower's square over its wall, **sets it down on the wall** by the rules' own `placeCannon`
  (the users': the only tower placed on walls, to be seen), then fires its guns — the 3×3's two
  together — and has the rival's shots land on it for nothing. Its text, the same (2026-11-21):
  "Indestructible wall that fires as a cannon. The only tower you can place on walls: set it into
  your ring." How to play's tower round takes it in.

### 2.12 The Ring of Fire

The user's design (2026-12-11), on trial: built into the rules and the bots and measured before
anything of it is built into the game (§5 RF). `firering` in the code — "ring" alone is the
starting ring everywhere else. An impact tower: whenever it is ready it fires first.

- **The shot spares the tile clicked and sets a ring of fire round it**: every tile whose centre
  lies within half a tile of `radius` from the clicked tile's centre, compared as squared distances
  in doubled units, so exactly (`ringOffsets`). At radius 2 that is 12 tiles, a ring five across;
  at 2.5, 20 tiles, two thick on the diagonals. Such a band is 8-connected all the way round, which
  is all it takes: a sealing wall is 4-connected, so it cannot cross a diagonal step of the ring
  without standing on one of its tiles — the ring is never slipped through, as the Laser's line
  never is (§2.6), and `fireRing.test.ts` checks it for every radius from 1 to 5.
- **What it may burn**: any live opponent's wall on the ring, across a channel too; its owner's
  own, a teammate's and the rubble of the eliminated it passes over, as every strike does
  (`strikeCandidates`). An opponent's **Fortified Tower** on the ring is one wall among them however
  many of its tiles lie on it: drawn, it takes the burn for nothing and the fire passes (§2.11).
- **At most `burns` walls**, drawn at random among those on the ring **as it is lit** (the user's,
  2026-12-11), all of them where there are no more; a fraction is the chance of one more, as the
  Laser's `pierce`, drawn for every ring from its own stream (`streamFor(seed, firering:id)`). A
  drawn wall another shot clears before the fire arrives is a burn lost. Each wall burnt scores as
  one shot's.
- **The fire runs round the ring** (the user's, 2026-12-11), lit at the ring's tile nearest the
  tower (the first in the ring's order on a tie, as a 2×2 tower's centre is a tile's corner), both
  ways at `fireTilesPerSecond` ring tiles a second, until it meets itself on the far side; each
  drawn wall burns as the fire reaches it. The rings burning are a list in the match
  (`fireRings`), hashed and carried in the snapshot only while there are any, so a match without
  them hashes as before; the intermission waits for a ring as for a wave.
- **Its reload is an ordinary shot's flight to the tile clicked**, times `flightFactor`; the shot
  stays in the air that long and lands nothing (`strikesOnFiring`). **Half as fast as every other
  gun** (the user's, 2026-12-11): `flightFactor` 2 at both costs — the only tower so slow, its big
  effect earned by a big reload.
- **The levers, chosen** (the user's, 2026-12-11, after the soaks of §5 RF): `radius` **2** at both
  costs, since the radius is what the tower is; `burns` **4 at cost 2, 5.5 at cost 3** (a sixth
  burn half the time), the lever by cost; `fireTilesPerSecond` 12, the ring's six steps each way
  run in half a second.
- **Bots** try every centre within reach of the chosen opponent's wall — castles sealed or not —
  and light the ring as the rules will (`ringCandidates`): scored by the walls it will burn, all on
  the ring or where it holds more than it burns that many times the share of candidates they are,
  and only then by how many are the weakest wall's. Walls their own rings are still headed for
  count nothing. They buy and site it as an ordinary gun goes.
- **Offered while on trial** (the user's, 2026-12-11, for their own play): in the default ruleset
  at the chosen levers, so the menu, the bots' draws and a person's random tower offer it, as the
  Fortified Tower's trial was; asked for by no achievement (`TRIAL_KINDS`). **Kept** (the user's,
  2026-12-11): counted by Tower of Babel, and its own achievement, **Up in flames** (`UP_IN_FLAMES`:
  four walls burnt by one ring, in the campaign two ships sunk; docs/STEAM_ACHIEVEMENTS.md). Measured first with it
  left out, the soaks setting it (`--set specials.firering=…`, which may add a key the file leaves
  out). The tower menu shows it as an eleventh card wherever its layout puts one — the layout to be
  decided with a twelfth tower (the user's). How to play's tower round takes it in.
- **Seen** (RF3, 2026-12-11): while it is ready, the ring it would light outlined under the cursor
  in amber, the tile aimed at left out, small flames dancing on each of its tiles — its own sign,
  so the cursor's generic glow stays the Laser's alone. A ring burning: its tiles a faint glow, the
  fuse, until the fire comes, then flames standing on each, tall at the front and lower behind it,
  running round both ways from where it was lit to meet on the far side, a fraction of a tick on so
  it glides; then they die down over 0.65 s (`TowerMarks.drawRings`, read from the match, as the
  waves are). Each wall it burns bursts as a shot's landing does, debris and the screen's shake
  for one's own. The tower menu's preview lights it inside the rival's ring by its north-west corner
  (`BESIDE_CORNER`), six walls on the ring. **Its emblem a ring of eight small flames** (the user's,
  2026-12-11), each standing upright on the ring as fire rises: pointing outward, they read as a
  sun at a badge's size. **Heard** as it lights, in place of a cannon's shot: one of six whooshes
  drawn at random (`fire_ring`, the user's: yodguard's "Fire Magic" 1–6 from Pixabay, trimmed from
  eight seconds to the second or so heard, `sfx/tower_firering.mp3` and `.2`–`.6`).
- **In the campaign** (the user's, 2026-12-11; `docs/CAMPAIGN.md` §10): every place of the ring
  is doomed, and as the fire reaches it a ship there takes two hits (`fleetHitsPerTile`), no more
  than it needs, a grunt there dies — `burns` hits in all, 6 and 8 there (`FireRing.hitsLeft`).

### 2.13 The Haunted Tower

The user's design (2026-12-11), on trial as the Ring of Fire was: the rules and the bots built and
measured first (§5 HT), the client after. **Your shots leave ghosts**: next round each ghost
strikes again where its wall stood, at the same moment of the combat. `haunted` in the code. An
impact tower: whenever it is ready it fires first.

- **It fires an ordinary shot**: a cannon's flight, times `flightFactor` (1, the user's), its
  reload; it lands and clears the wall it hits as a cannon's does, one tile, scoring as one — or,
  a lever (`shot: line`, §5 HT), that and the two beside it one way or the other, drawn as it lands.
- **The wall its shot hits is haunted** (`hauntWalls`), if the shot cleared it: a ghost on that
  tile — only that one, so a shot leaves one ghost at most — with the moment
  into the battle its shot landed — ticks from the battle's start, 1 to the battle's length
  (`battleMoment`). A shot landing in the intermission after the battle takes the last moment, so
  its ghost strikes as the next battle ends (the user's). A shot that clears nothing haunts
  nothing.
- **In the next battle the ghost strikes its tile at that moment**, and the tiles beside it with
  it — and again in each battle after while it has strikes left, the lever by cost, `strikes`, one
  area a battle: **`line`**, the two beside it left and right or above and below, **drawn as it
  strikes** (the user's: so the victim knows the tile alone), from the seed and the ghost
  (`streamFor(seed, haunted:round:tile)`); **`cross`**, all four. **Chosen** (the user's,
  2026-12-11, after the soaks of §5 HT): **cost 2 a one-tile shot and one `line` strike; cost 3 a
  `line` shot and one `cross` strike**. Only tiles
  of the ghost's own island: the strike moves with the island and reaches nothing of a
  neighbour's. It clears whatever wall of the island's player stands there then, rebuilt or new;
  a Fortified Tower there takes the hit for nothing, one hit for the whole strike, as from the Ring
  of Fire (the user's). Each wall it clears scores as a shot's for the tower's owner, **wherever
  they are** (the user's; a battle royale's below). After its last strike the ghost is
  gone; until then it stays, seen as before.
- **Ghosts belong to the island, not the tower** (the user's): they strike though the tower is
  inert or gone and its owner out of the game. Only a **continue**, wiping the island, drops them —
  it starts afresh, as with the Frost Cannon's freezes — and an elimination, which leaves the
  island as rubble nothing clears. **The Architect** removes no ghost, but rebuilds what one
  clears as any shot's loss, after the battle.
- **Seen by everyone through the build phase** (the user's), as frozen tiles are — the tile alone,
  not what the strike will take with it (the user's): the victim may build round it, and that
  planning is the tower's effect.
- **Determinism**: the ghosts are a list in the match (`ghosts`) — tile, owner, cost, round,
  moment — hashed and carried in the snapshot only while there are any (protocol 67), and shared by
  a rollout's copy, since they are replaced and never changed in place. A ghost strikes in combat
  before the phase may end (`strikeGhosts`), so the last moment's on the battle's last tick.
- **In a battle royale** a ghost moves with its island (`carryOut`, `buildBoard`), its owner named
  as the game's player (`ownerGame`), so that a ghost carried home, where its owner is not, finds
  them again on the next battlefield. **It always scores** (the user's, 2026-12-11; at first only
  on its owner's board): where its owner is on another battlefield, the coordinator keeps the
  walls it took (`Royale.credits`, in a host's save too) and adds them to the owner's count as
  they are next carried (`Royale.carry`). Every battlefield fights on one clock, so a ghost
  strikes, in combat, before its owner's own battle is down and they go home, where their build
  phase's resolution scores it — no message of its own, no protocol change.
- **Bots**: aim it as Bertha is aimed, where the ghost's strike takes the most wall — every block
  of the chosen rival's wall a candidate, the weakest wall's blocks counting three and the rest
  one, a `line` ghost's neighbours half each (`hauntedTarget`); this battle's walls, a guess at the
  next one's. In building, every tile a ghost on their own island may strike — its tile and the
  four beside it — costs a seal `HAUNTED_EXTRA` (2) blocks more in the cut (`SealGraph`), a cost
  and not a ban (the user's), so a side of the wall with three of them steps a row out where that
  is cheap; a plan's cost stays the blocks it lays. Covering the ghost's tile alone would not do:
  stepping a straight wall round one tile keeps the two beside it in the strike.
- **Offered while on trial** (the user's, 2026-12-11), as the Ring of Fire: in the default ruleset
  at the chosen levers, asked for by no achievement (`TRIAL_KINDS`). **Kept** (the user's,
  2026-12-11): counted by Tower of Babel, and its own achievement, **Boo!** (`BOO`: a ghost opens a
  rival's sealed castle, in the campaign one ghost's strike sinks two ships). With it the tower menu has
  twelve cards, **three rows of four** (the user's, 2026-12-11; two rows of five before, the Ring
  of Fire alone in a third). How to play's tower round takes it in (cost 3).
- **Seen** (2026-12-11): every haunted tile a faint ghost hovering over it, bobbing on a beat of
  its own, seen by everyone in every phase until it has struck its last (`drawHauntings`); as one
  strikes, a pale flash over every tile it struck and the ghost rising from its own, stretching
  and fading, each wall it took bursting as a shot's, the screen's shake for one's own
  (`noteGhostStrike`). **Its emblem a ghost holding up a lantern** (the user's): a round head
  over a ragged hem, the lantern hanging from its arm by the handle. The tower menu's preview fires
  it at the rival's wall facing it, leaves its ghost over the gap, rebuilds the wall under it as a
  build phase would, and has it strike in the next battle (`TowerShow.nextBattle`). **Heard** as a
  ghost strikes: a moan (`ghost_strike`, the user's `sfx/tower_haunted.mp3`); its shot sounds as a
  cannon's.
- **In the campaign** (the user's, 2026-12-11; `docs/CAMPAIGN.md` §10), with no rival's island to
  haunt: every shot leaves a ghost where it lands, hit or miss, whenever it lands; after 5 s of
  combat (`fleetDelayMs`) it spends its hits (`fleetHits`, 3 and 4) on the ships and grunts within
  `fleetRadius` (5), the nearest first, a ship taking what it needs; with none in reach it tries
  again 5 s later, from battle to battle until the level ends. There a ghost's `delay` is the ticks
  of combat left on its clock, and `shotId` names its strike (both hashed only when set, so versus
  play's hashes stand). Its strike rises at its target.

### 2.14 In the campaign

The campaign offers the towers as an upgrade, the Special tower card (`docs/CAMPAIGN.md` §10, CA17,
2026-11-29): every tower but the Frost Cannon and the Lullaby Tower, at its versus variants, bought from a level's first
round at a discount, each made to work against ships and grunts — Big Bertha's tiles as hits, the
Biggest Bertha sinking outright, bolts that jump between ships, beams and waves through ships,
homing drones, an Architect that mends what ships broke and clears grunts, a ring of fire that
burns the ships it runs through, ghosts that strike the ships near them later (the last two from
2026-12-11).
Where a lever needs another value against ships, the campaign sets its own (`upgrades.tower.variants`
in `config/campaign.default.json`); the rules and levers of this document stay versus play's.

## 3. Where it lives

### 3.1 Simulation (`packages/sim`)

Built in ST1, the two costs in ST3b (2026-10-16); the rules are in `sim/src/specials.ts`.

- `Cannon` and `Shot` gain `kind: CannonKind` — `'cannon' | 'bertha' | 'architect' | 'rapid' | 'lightning'` —
  and `cost`, 1 for an ordinary cannon, a tower's 2 or 3; a cannon's `w`, `h` its variant's
  footprint. Every lever is read by kind and cost (`footprintOf`, `flightFactorOf`, `craterOf`,
  `repairRadiusOf`). A gun's shots in flight are `shotIds`, ready while it has a barrel free
  (`isLoaded`, `barrelsOf`: one, a Rapid Cannon's its cost). Whether a kind is an impact tower is
  a property of the kind in code (`isImpactTower`), not configuration.
- `PlayerState` gains `special` (the loadout, a variant such as `bertha3`, from the match's
  options; null unless towers are played and the ruleset offers that variant), `specialsBought` (this cannon phase's, against `perRound`, zeroed as combat begins) and
  `openingPlacement` (set at the match's start and at a continue, cleared as combat begins — the
  castle chosen during the phase no longer tells an opening from an ordinary one).
- `MatchState.lostWalls`: the wall tiles shots cleared since the last barrage ended, noted only
  while towers are played, emptied by the repair. Everything new is in the state hash, version 4
  (`HASH_VERSION`), and so recordings are format 4; formats 1 and 2 replay against their own.
  Version and format 3, the towers at one cost, were never released and are refused. The
  snapshot carries it all.
- **Actions**: `place_cannon` gains an optional `special: true` — the player's tower rather than a
  cannon; absent, a cannon, so old recordings and clients read the same. `fire` is unchanged.
  New rejections: `special_off`, `no_special`, `special_at_opening`, `special_this_round`,
  `special_cap`, `special_too_dear`, each with its text in every locale.
- `placeCannon` charges the cost against `cannonsToPlace`; `findReadyCannon` puts the nearest
  ready impact tower first (§2.2); `flightTicks` takes a factor, exact at 1; `resolveImpacts`
  takes the crater of the gun that fired (`craterOf`); the intermission before a build phase,
  once no shot is in the air, runs the Architects' repairs in seat order (`repairWalls`, a
  `walls_repaired` event); `holdingsOf` counts a tower as the guns it cost (`gunsWorth`).
- **Determinism** holds without new randomness for the first three. The Lightning Tower's chain
  takes its chance from `streamFor(seed, 'lightning:' + shot id)` (`sim/src/lightning.ts`), as
  any later tower must, never `Math.random`. Its kind and variants were appended to the state
  hash's codes, so hash version 4 and recording format 4 stand and v0.9.7's recordings replay as
  they were; a ruleset without the tower (`specials.lightning` absent) offers none.
- Tests as ASCII pictures (`stateFromAscii` gains `B`, `A`, `R` and `L` at cost 3, `b`, `a`, `r` and `l` at
  2; `withSpecials`), in `specials.test.ts`: a Bertha's crater on an opponent's wall and not on a
  teammate's; a ready Bertha chosen before a nearer ready cannon, the nearest of two ready
  Berthas, a cannon when the Bertha is loading; the cheaper Bertha's longer flight; the
  Architect's repair inside its radius and not outside, nor when inert, nor over a placed block,
  its radius by cost, and round rather than square; a Rapid Cannon firing as its cost in cannons, each barrel freed by its
  own shot; a cheaper variant's cost charged; a variant not offered given as none; a tower
  scoring its cost in guns; the cap freed by a continue; every rejection.

### 3.2 Configuration (`packages/config`, `config/*.json`)

- `ruleset.specials`, strict like everything: `perRound` (1), `maxOwned` (3; to be tried without
  a limit in a later test), and per kind its variants by cost, `"2"` and `"3"`, each with its
  `footprint`, `flightFactor` and own levers — Bertha's `crater`, the Architect's
  `repairRadius` (from the footprint's centre, a circle). A variant left out is not offered (`offeredVariants`); a kind needs one at
  least. A loadout is a `TowerVariant` (`TOWER_VARIANTS`, `variantKind`, `variantCost`). An
  unknown key is an error. Whether towers are on at all is the settings' switch.
- `MatchSettings` gains `specials: boolean`, opening as the ruleset's `specials.enabled` (off), and
  `applySettings` writes it into the ruleset (ST2).
- A seat's loadout travels with the seat (as a bot's level and personality do), not in the
  ruleset: `dealSeats` gives each player their `special` — a person's choice, a bot's the host's
  choice (`TableSeat.botTower`, a `BotTower`: a variant, null for none, or `drawn`) or its draw by
  seat from the seed among the offered variants (`drawnSpecial`, `ai/src/seating.ts`), which
  every page works out itself. Read a table's list with `botTowerOf`, never `?? 'drawn'`, which
  takes a bot set to none for one left to its draw.

### 3.3 Protocol, rooms and recordings

Built in ST2, the costs in ST3b.

- **Protocol 27** (26 before the Lightning Tower, 25 before the two costs): the settings' switch (`configure`'s `settings.specials`, the host's), a person's
  own tower (the `special` message, anyone's, before the start) and each seat's in the room's
  `seats`, each a variant; bots' draws are not sent, being derivable. The action field and the
  snapshot's new state came with ST1, guns' costs and shots in flight with ST3b. A v0.9.6 page
  cannot join a room of this one. **Protocol 32** (2026-10-25): the bots' towers by seat, the
  host's to set (`configure`'s `botTowers`) and the room's to tell (`room`'s `botTowers`), `drawn`
  for a bot left to its draw.
- **Recording format 4**: each player's `special` in the header, a variant, absent meaning none,
  so a replay builds the same match (`matchOptionsOf`); `--replay` reads it so.
- **Server** (`room.ts`): a seat keeps its person's choice; the start deals the towers with the
  seats; a seat a bot plays — the host's, watching — brings the tower the host set for that seat's
  bot, its draw until they do. The host's move swaps the bots' towers with their levels. Nothing else changes,
  actions being actions.
- **Local matches**: `LocalMatch` and `Setup` take the person's tower by seat (`specials`) and the
  bots' as the host set them (`botTowers`); the
  bot worker's mirror is created from the same options, so it needs nothing new.
- **Tournaments**: `TournamentSettings.specials`, optional — a save from before plays without —
  for every match of it (`matchSettingsOf`). When on, the field's bot teams draw towers as any
  bot does; the quick rolls between other teams ignore towers, since they roll over level
  ratings.

### 3.4 Client (`packages/client`)

Built in ST5 and ST6 together (2026-10-14), so people can play with towers; the costs in ST3b.

- **Lobby** (`lobby.ts`, `lobbyFlow.ts`): the host's switch, **Special towers** On/Off, beside lives
  and rounds, remembered for the next table, a room created and a tournament's setup alike
  (`bollfort.specials`, off until first set; 2026-10-23); a guest reads it in the table's statement. While on, a person's own seat has a button
  showing their choice — its emblem, name and a pip a cannon it costs — remembered for the next
  table (`towers.ts`, `bollfort.tower`), and never chosen, drawn at random once a visit, not saved
  (as is one saved before the costs, a bare kind that names no variant), and sent to a room as it
  opens; anyone else's seat shows their choice, as the button is drawn but not to be pressed
  ("Brings", the user's, 2026-10-23; it had been a line of text). Each bot's seat shows its tower
  the same way, the draw marked with a die — for the host a button opening the menu for that bot,
  with Random above the cards (2026-10-25). The same in a tournament's lobby, its bots' towers
  never to be chosen, and a switch in the tournament's setup.
- **The tower menu** (`towerMenu.ts`, `towerChoice.ts`; the user's, 2026-10-16), opened by that
  button, where one list of every variant had stopped scaling: No tower first, then a card for
  each tower, by name alphabetically in the language shown (`menuTowers`; the user's,
  2026-10-21; none gone that day and back on 2026-10-25), two rows of five — ten choices with the
  tower still to come; a bot's menu has Random above them, its draw's card marked dashed, not
  chosen — its emblem and name (a line on its role, offence or defence, went: the user's, 2026-10-17) — a switch for the chosen tower's
  cost, a cost the rules do not offer greyed, a card's click keeping the cost chosen, tower and cost
  independent — the last cost chosen when none was (`bollfort.towerCost`), else the cheapest; a
  cost remembered by tower had switched back as its card was clicked, which confused the users
  (2026-10-17); what the variant does by its own numbers
  (`towerWhat`: the Architect's reach, the Rapid's barrels, Bertha's shell against a cannon's —
  as fast at cost 2, faster at cost 3) and when it is affordable (cost 3 only with a second castle held). A click chooses at once and is sent, Done
  only closes; it closes itself when the lobby goes, a match begins or towers are switched off.
  Its **preview** (`towerShow.ts`, `towerPreview.ts`) plays the chosen variant by the rules
  themselves on two small islands — the sim's `fire`, `resolveImpacts` and `repairWalls` on a loop:
  Bertha's cross (cost 2's shell visibly slower), the Rapid's barrels
  in turn, a rival's barrage on the Architect and the walls in its reach coming back, its circle
  outlined — in the player's combat look, a style drawn from their favourites where it is Random;
  under reduced motion a still of the moment that shows it.
- **Controls** (`controls.ts`): in the cannon phase the right button switches the ghost between a
  cannon and the tower (`placingTower`), only while the rules sell it and a gun still fits
  (`maySwitchTower`), a cue either way; back to a cannon once bought. Each cannon placement
  **opens with the tower chosen** where it may be bought then (the user's, 2026-11-29: usually the
  right choice), the right button taking a cannon instead. Combat is unchanged: the
  left button fires, a ready Bertha first.
- **Beside the cursor** in the cannon phase (play-testing, 2026-10-16; `towerIcons.ts`,
  `BoardLabels.showPlaceIcons`): a row of icons, a cannon each still to place, where a number had
  read as the combat's count of guns ready. With the tower chosen its emblem leads the row and
  the cannons it costs leave it (4 cannons and a Bertha 3: the tower and one). None left, or no
  room for one (`placeableCannons` — the sim keeps the count until combat), a grey cannon struck
  through. Under it, while the right button would switch, its hint: a mouse with the right button
  lit, a turning arrow, and what a click switches to. The bar's count of cannons went.
- **HUD** (`hud.ts`, `towerLine`): a line in a cannon phase — the tower on offer and its price,
  the ghost switched to it, or why not now (the opening, bought this round, the most allowed, too
  dear); nothing once no gun fits. In combat the cursor says it (`drawFireReticle`): an amber glow
  while an impact tower is ready, an inner amber ring filling toward the next while they load
  (`impactReadiness`). Big Bertha brings her own (`nextTowerShot`, the gun the sim would fire):
  while she is ready her cross is outlined under the cursor, the tiles her shot would clear, and
  flames rise round the reticle in place of the glow.
- **The Architect's reach** (play-testing, 2026-10-16): the player's own Architects' circles
  outlined faintly in their colour round the island's tiles they cover, grey for one inert, in the
  cannon and build phases only — everyone's would clutter the busy styles (the user's); and the
  ghost's while placing one.
- **Emblems** (`render/towerMarks.ts`): one layer over both looks, under the camera, as the crown
  is one mark in every style — no style's own drawing changed. A dark round badge at the gun's
  foot with the emblem in the owner's light colour from the look in front: a shell for Bertha, a
  hammer for the Architect, two chevrons for the Rapid Cannon; grey while inert; under the badge
  a pip for each cannon it cost. Bare shapes in
  the owner's colour read as their outline alone at 16-pixel tiles and vanished on their own
  ground; the badge reads in every style. Keyed, so drawn again only when a tower changes. The
  ghost shows the emblem too.
- **Effects**, in the same layer, drawn only while one plays: Bertha's blast (the crater's cross
  flashing amber and a ring spreading past it), the Architect's walls shimmering back in the
  owner's colour as combat ends. The Rapid Cannon's flatter arc went with its quick flight (ST3b):
  its barrels fly as any cannon's.
- **Sound** (TS, the user's, ARCHIVE 13zx): every gun fires with a cannon's sound, Big Bertha and
  the Rapid Cannon too; Bertha's shell lands with her own (`tower_impact`, `tower_bertha.mp3`); the
  Lightning Tower is heard once a strike (`lightning_strike`, `tower_lightning.mp3`); and each of
  the player's own Architects that rebuilt a wall knocks twice (`walls_repaired`,
  `tower_architect.mp3`), every knock 0.3 s after the last — a rival's unheard. The three files are
  CC0 from OpenGameArt, under the `sfx/` folder's credit.
- **Dev**: `?autostart=1&specials=1&tower=bertha3` plays a match with towers, the person's tower
  as asked.
- **How to play** (ST7, ARCHIVE 13zr): two pages after the guns' — cannons drawing together into a
  tower, the three in turn at both costs, and the right button switching the ghost between a gun
  and the tower with the cursor's hint; what each tower does is the menu's to tell. The screenshot
  scenes `towers-cannons` and `towers-combat`. Seen in headless Chrome: the
  lobby, the ghost and the HUD line, emblems in Minimal and Parchment, the glow, a blast; the
  icons, the hint, the reaches in Minimal and Noir, Bertha's cross and flames.

### 3.5 Bots (`packages/ai`)

Built in ST3.

- **Loadout**: drawn per seat from the seed (`drawnSpecial`), among the offered variants only
  (never none), so every page can show it in the lobby. By personality or set by the host may come later.
- **Buying** (`Siting.buysTower`): as the first placement of any cannon phase the rules sell it
  in, so long as the bot keeps `ai.planning.minGuns` guns — a tower counted by its barrels (one, a
  Rapid Cannon its cost), the cannons it costs not; the build planning's `gunsReady` counts
  barrels likewise. Kept as it is (the user's, 2026-10-17, ARCHIVE 13zw): with it every tower
  won 57–79% at Levels 5 and 8, and a better rule would mostly make the towers stronger; the planning's `wallValue` values a tower's
  points through `holdingsOf`, as the resolution does.
- **Placing** (`Siting.site`): only in the ground round a sealed castle, never in a pocket
  (`castleGround`). Big Bertha and the Rapid Cannon as an ordinary cannon goes — never pinning a
  wall, then room, then nearest the enemy; the Architect never pinning, then the most of its own
  wall within its repair radius, its weakest wall (`weakestWall` of its own island) counting
  three times, then room.
- **Firing** (`Gunner`): a ready impact tower fires next whatever is aimed at, so while one is
  ready the bot aims for it — at the chosen opponent's weakest wall, the centre where the crater
  takes most of it (`craterTarget`), subject to the same misses by level (`ai.aim`). The stream
  draws nothing new without a ready tower, so a classic table plays as before.
- The worker, the thread driver and the harness need nothing new: a bot's actions are actions.

### 3.6 Measuring

- The harness: `--specials on|off` and each seat's tower, repeating (`--special bertha3,none`;
  `random` draws as a match does), named in the seat's label, so wins read by tower;
  `shotStats.ts` keys a tower's shots by its variant.
- The statistics rows (`RoundStats`): `special`, `towersOwned`, `wallsRepaired`. `buildStats.ts`
  keys a group by its tower where the match played them and shows towers owned and walls rebuilt
  by stage; `shotStats.ts` shots landed and walls cleared by the kind of gun that fired.
- First look (four matches, Level 5, a Bertha against an Architect): each bought two or three
  towers by round 4; a Bertha's shot took 2.5 walls, a cannon's 0.8; the Architects rebuilt 9–13
  walls a round. The recordings replayed exactly.

---

## 5. Work packages

In order. Each ends with `npm run check` passing and the user's go-ahead to commit. ST1–ST3,
ST3b, ST5 and ST6 are built; their plans are in ARCHIVE 13zo, what was measured and changed after
them in 13zk–13zn; ST8 closed in 13zp, ST7 in 13zr.

### ST4 — Balance

**Closed** (the user's, 2026-10-17, ARCHIVE 13zw), after the first rounds (13zk, 13zl) and the
control tower (13zt): the remaining soaks — Bertha 3 at Level 8 again, the level ladder with towers
on and off, four-player tables — dropped for now; the bots' buying rule kept; the towers off by
default for good. To measure again, resumable (a chunk whose outcomes exist is skipped), then
`--summary`:

```bash
npx tsx tools/headless/src/towerSoak.ts --out DIR --pairs architect3:none,bertha3:none \
  --levels 3,5,8 [--set specials.architect.3.repairRadius=3]
```

### LT — The Lightning Tower's balance

Built 2026-10-17 (§2.4). Measured at Level 5 only (§1): Lightning 2 and Lightning 3 each against no
tower, and head to head, 96 matches a pairing (ARCHIVE 13zs), then at Level 8 as a check (the
user's). Lightning 2 / Lightning 3 against none, then Lightning 3's share head to head:

| miss chance | Level 5          | Level 8          |
| ----------- | ---------------- | ---------------- |
| 0           | 82 / 90 / 64     |                  |
| 0.5         | 73 / 80 / 54     | 68 / 77 / 47     |
| **0.6**     | **67 / 69 / 53** | **57 / 64 / 55** |
| 0.7         | 66 / 63 / 46     | 56 / 61 / 46     |

Kept: the jumps as designed and a miss chance of **0.6** at both costs (the user's) — every figure
inside the goal, and the dearer variant the stronger again, which 0.7 had turned round. Level 5
sits near the goal's upper edge; 0.7 is the cautious fallback should play find it too strong.

### BB — The Biggest Bertha's balance

Built 2026-10-17 (§2.5). Measured at Level 5 only (§1): each variant against no tower and the two
head to head, 96 matches a pairing (±5), the crater's radius the lever (ARCHIVE 13zz). Cost 2 /
cost 3 against none, then 3 against 2:

| radius (cost 2 / 3) | against none | head to head |
| ------------------- | ------------ | ------------ |
| 3 / 4               | 45 / 42      | 50           |
| 5 / 6               | 69 / 71      | 65           |
| 4.5 / 5             | 63 / 49      | 40           |
| **4.5 / 5.5**       | **63 / 63**  | **52**       |

Kept then: 4.5 and 5.5. A wall is a thin line, so a wider circle takes only a few more of its
blocks, and one shell a phase is worth less than the cannons it costs until the crater is wide;
the dearer variant needs a radius one larger to make up for its third cannon.

**Re-balanced 2026-10-19** (ARCHIVE 14h): the testers found it very strong, and their shots took
14.8 blocks each where the bots' took 9.0 — the bots hugged the weakest wall with a crater wider
than a castle's ring, and shot their own guns into the crater while the shell flew. Aimed as people
aim it (16.4 blocks a shot), the old radii won almost everything, so the soak was run again:

| radius (cost 2 / 3) | against none | head to head |
| ------------------- | ------------ | ------------ |
| 4.5 / 5.5           | 94 / 97      | 55           |
| 3.5 / 4             | 78 / 88      | 50           |
| 3 / 3.5             | 76 / 80      | 52           |
| 2.5 / 3             | 70 / 77      | 51           |
| **2 / 2.5**         | **63 / 64**  | **48**       |

Kept: 2 and 2.5 — 13 and 21 tiles, both 5 across, the old balance's shares again.

### LZ — The Laser Tower's balance

Built 2026-10-21 (§2.6). Measured at Level 5 only (§1): each variant against no tower and the two
head to head, 96 matches a pairing (±5), `pierce` the lever (ARCHIVE 14k). Cost 2 / cost 3 against
none, then 3 against 2:

| pierce (cost 2 / 3) | against none | head to head |
| ------------------- | ------------ | ------------ |
| 3 / 4               | 77 / 84      | 52           |
| 2 / 3               | 66 / 75      | 56           |
| 1.5 / 2.5           | 52 / 67      | 59           |
| **2 / 2.5**         | **66 / 67**  | **56**       |

Kept: 2 and 2.5 — every figure inside the goal, the two costs alike against no tower and the
dearer a little the stronger. Bots with the starting values cleared 2.67 and 3.33 walls a beam
against a cannon's 0.75: a line through a wall finds nearly as many as it may take.

### FR — The Frost Cannon's balance

Built 2026-10-21 (§2.7). Measured at Level 5 only (§1): each variant against no tower and the two
head to head, 96 matches a pairing (±5), the share of the build phase frozen the lever (ARCHIVE
14l). Cost 2 / cost 3 against none, then 3 against 2:

| freeze (cost 2 / 3)          | against none | head to head |
| ---------------------------- | ------------ | ------------ |
| 50% / 100%, overtime too     | 58 / 74      | 64           |
| 50% / 75%                    | 58 / 57      | 46           |
| **60% / 100%, not overtime** | **59 / 70**  | **56**       |

Kept: 60% and the whole phase until the clock runs out (the user's) — every figure inside the
goal, the dearer the stronger. The overtime's 3 seconds took Frost 3 from 74 to 70 against no
tower on the same seeds, a hint within the noise: it is when the ring's last piece goes in.

The risk, 24 matches a setting at the starting values, the rival's rounds: failed 12.3% against
no tower, 12.5% against Frost 2 (never a frozen tile left on the last tick), 13.3% against Frost
3, 12 of whose 32 failed rounds had a frozen tile in the seal still missing — some 5% of rounds.
About 5.5 tiles of an island frozen a build phase; the bots building round them. A freeze rarely
forces a lost life: the whole phase's wins came from its victims holding less ground.

### LB — The Lullaby Tower's balance

Built 2026-10-21, reworked 2026-10-22 (§2.8). Measured at Level 5, 96 matches a pairing (±5).
Against no tower only for comparison (the user's: not a game anyone plays with towers on); the
goal against the Rapid Cannon "on par", and against impact towers ahead of the cost-3 ones and on
par with the cost-2 ones (the user's).

The first design, one gun the nearest within 1.5 tiles: 2 / 3 seconds gave 52 / 43 against none;
4 / 6 seconds 42 / 52, and against the cost-3 impact towers 26–35 — its sleep fell on a tower in
7% of shots. The area of effect (2 / 3 guns lulled, 3 seconds), cost 2 / cost 3 against none,
3 against 2, then 2 against Rapid 2 and 3 against Rapid 3:

| range, change              | against none | head to head | against Rapid |
| -------------------------- | ------------ | ------------ | ------------- |
| anywhere                   | 72 / 80      | 57           | 55 / 44       |
| 5                          | 56 / 58      | 50           | 45 / 30       |
| 5, towers need 2 lulls     | 56 / 58      | 47           | 45 / 38       |
| 5, towers first            | 56 / 58      | 53           | 49 / 40       |
| 5, lulls kept              | 56 / 58      | 54           | 47 / 41       |
| 5, towers first and kept   | 56 / 58      | 46           | 52 / 35       |
| 8                          | 57 / 71      | 52           | 53 / 43       |
| **8, towers need 2 lulls** | **57 / 71**  | **51**       | **53 / 49**   |
| 8, towers first            | 57 / 71      | 65           | 56 / 44       |
| 8, lulls kept              | 57 / 71      | 57           | 46 / 36       |
| 8, towers first and kept   | 57 / 71      | 51           | 63 / 41       |

Against no tower the radius alone decides — no change touches a match without towers. Kept: range
8, towers asleep after 2 lullabies (the user's). Towers first was mixed and lulls kept no gain
anywhere; both dropped. Then against the impact towers: Lullaby 2 against Bertha 2, Laser 2 and
Lightning 2 48 / 52 / 52 — on par, as meant; Lullaby 3 against Bertha 3, Laser 3 and Lightning 3
43 / 51 / 43, and the Biggest Bertha, immune, 48 — on par or a little behind, short of the
lead meant against cost 3.

### SW — The Subwoofer's balance

Built 2026-10-30 (§2.9). Measured at Level 5 only (§1): each variant against no tower and the two
head to head, 96 matches a pairing (±5), the cooldown the lever (`soaks/subwoofer-2026-10-30*`).
Waves a 10-second barrage in brackets; cost 2 / cost 3 against none, then 3 against 2:

| cooldown (cost 2 / 3)        | against none | head to head |
| ---------------------------- | ------------ | ------------ |
| 4 s / 3 s (2 / 3), the start | 45 / 43      | 38           |
| 3 s / 2.4 s (3 / 4)          | 48 / 42      | 42           |
| 3 s / 1.9 s (3 / 5)          | 48 / 48      | 47           |
| 2.4 s / 1.9 s (4 / 5)        | 50 / 48      | 42           |
| 1.4 s / 1 s (7 / 10)         | 48 / 41      | 36           |

**The cooldown does not move it**: from 2 waves to 7 the cheaper variant stays at 45–50%, and the
dearer one never wins more than the cheaper. A wave clears nearly two walls (1.84–1.93 in bot play),
so it is not idle; but its walls are the nearest on two fixed rows, not where a breach costs the
rival a castle, and a gap in a known place is patched in the next build phase. Replayed, at the
start 92–94% of the possible waves were sent and 93–95% of lanes hit a wall; at 4 / 5 waves 75–78%
and 82–85%, clearing 25–40% more walls without winning more — targets run short only as waves grow
frequent, so not the main issue (2026-10-30).

**Wider instead** (the user's, 2026-10-30): `waveWidth` 4, a lane more either side of the tower,
each clearing a wall, at 4 s / 3 s. And at four players (`towerSoak.ts --players 4`, 192 matches,
±3–4): the variant in one seat against three with no tower, each seat in turn, a fair share 25%:

| setting               | against none, 2 players | head to head | against none, 4 players |
| --------------------- | ----------------------- | ------------ | ----------------------- |
| 2 wide, 4 s / 3 s     | 45 / 43                 | 38           | 27 / 40                 |
| **4 wide**, 4 s / 3 s | **49 / 55**             | **46**       | **46 / 54**             |

Four wide is what moves it: inside the goal at two players, the dearer the stronger. At four players
it wins far more than its share, more rivals in its lines; no other tower has been measured at four,
so whether that is out of line is not known yet. **Kept: 4 wide** (the user's, 2026-10-30).
**The reference** (2026-10-30): the Laser Tower at four players, the same tables (it fires along
lines too, and is balanced at two to 66 / 67): **38 / 55** against a fair 25, where the Subwoofer
won 46 / 54. At cost 3 the two are alike; at cost 2 the Subwoofer stands 8 points above, within
about one and a half standard errors. So four players lift a balanced tower to twice its share
too, and the Subwoofer is not out of line: kept as it is, the cooldown not touched.

```bash
npx tsx tools/headless/src/towerSoak.ts --out soaks/laser-p4 --players 4 \
  --pairs laser2:none,laser3:none --levels 5 --matches 192
```

### BS — The balance session (2026-10-30)

Every tower now built, all of them measured on one commit (3c4dbe3), Level 5, two-player tables,
96 matches a pairing (±5), the same seeds throughout (`soaks/balance-2026-10-30-*`). The team runs
(2v2 against none, and tower against tower with a cost-2 and a cost-3 member a team) were planned,
never run, and dropped (the user's, 2026-10-30, ARCHIVE 15u): the soak tool has no team mode.

**Each variant against no tower** (cost 2 / cost 3; the goal 50–70):

| tower          | cost 2 | cost 3 |
| -------------- | ------ | ------ |
| Big Bertha     | 71     | 58     |
| Architect      | 69     | 69     |
| Rapid Cannon   | 54     | 67     |
| Lightning      | 67     | 69     |
| Biggest Bertha | 63     | 64     |
| Laser          | 66     | 67     |
| Frost          | 59     | 70     |
| Lullaby        | 57     | 71     |
| Subwoofer      | 49     | 55     |

All inside the goal or at its edge (Bertha 2 at 71, the Subwoofer 2 at 49), as their own soaks
left them: nothing has drifted.

**Each variant against every other at its cost**, its mean share of the eight pairings (fewest –
most):

| cost 2         | mean | range | cost 3         | mean | range |
| -------------- | ---- | ----- | -------------- | ---- | ----- |
| Architect      | 61   | 47–67 | Lightning      | 64   | 57–76 |
| Lullaby        | 54   | 48–65 | Big Bertha     | 55   | 39–65 |
| Lightning      | 54   | 42–61 | Rapid Cannon   | 51   | 42–58 |
| Big Bertha     | 53   | 39–64 | Lullaby        | 51   | 43–58 |
| Laser          | 51   | 38–61 | Biggest Bertha | 51   | 37–61 |
| Biggest Bertha | 47   | 34–63 | Laser          | 50   | 34–60 |
| Rapid Cannon   | 45   | 33–53 | Architect      | 47   | 34–53 |
| Frost          | 44   | 35–58 | Subwoofer      | 42   | 24–64 |
| Subwoofer      | 41   | 35–47 | Frost          | 41   | 33–48 |

Against no tower every variant is fine; against each other the spread is wider than the goal's
40–60 at both ends: the **Architect at cost 2** (61, and 69 against none at either cost — its
cheap variant as good as its dear one) and the **Lightning Tower at cost 3** (64, 76 against the
Subwoofer 3) on top; the **Subwoofer** (41 / 42) and the **Frost Cannon** (44 / 41) at the bottom
at both costs.

**Evened out** (the user's: no obvious outliers): Architect 2's gun a flight factor of 2, firing
about half as often; Lightning 3's miss chance 0.67; the Frost Cannon's reload a flight factor of
0.85 at both costs, and cost 3's freeze through the overtime; and the Subwoofer reworked as a gun
aimed as the Laser is, a wave 2 or 3 lanes wide (§2.9), cost 3's flight factor 1.15 after a first
soak at 1 put it on top (60). Each changed variant measured again, against no tower and against
every other at its cost, on the same seeds, the pairings neither side of which changed kept:

| cost 2         | mean | was | cost 3         | mean | was |
| -------------- | ---- | --- | -------------- | ---- | --- |
| Lightning      | 56   | 54  | Lightning      | 55   | 64  |
| Laser          | 53   | 51  | Big Bertha     | 53   | 55  |
| Architect      | 52   | 61  | Laser          | 51   | 50  |
| Big Bertha     | 51   | 53  | Rapid Cannon   | 50   | 51  |
| Lullaby        | 51   | 54  | Biggest Bertha | 50   | 51  |
| Subwoofer      | 49   | 41  | Lullaby        | 49   | 51  |
| Frost          | 48   | 44  | Frost          | 49   | 41  |
| Rapid Cannon   | 46   | 45  | Subwoofer      | 48   | 42  |
| Biggest Bertha | 44   | 47  | Architect      | 46   | 47  |

Every tower now averages 44–56 against the others at its cost. Against no tower the changed ones:
Architect 2 64 (69 before), Lightning 3 74 (69), Frost 2 58 (59), Frost 3 74 (70), the Subwoofer
61 / 67 — Lightning 3 and Frost 3 at the goal's edge, within the noise of their old figures.

### DR — The Drone Tower (a trial, 2026-11-20)

The user's three steps: design (§2.10), then build and measure, then decide whether it stays, and
how. Each step's work is ended by the user's go-ahead.

1. **DR1, the rules**: the kind `drone` and its variants in the sim and config, the anchor, the
   automatic launch, the targets; tests as ASCII pictures in `drone.test.ts` (the anchor set by a
   shot and kept into the next phase, none before the first shot, the radius, a teammate's wall
   and rubble passed over, the tiles of its owner's own shots left out, holding fire with no wall
   in reach, the gap between launches, a click never firing it, inert and lulled as any gun, a
   replay exact). The Gunner passes its barrels over.
2. **DR2, the balance**, at Level 5 as every tower since the Lightning Tower (§1): each variant
   against no tower and the two head to head, 96 matches a pairing, then against every other
   tower at its cost on the seeds of §5 BS — beside the Rapid Cannon most of all, which it would
   replace. Since its worth is the guns a player cannot fire in time, which Level 3 leaves more of
   (36% against 26%), a look at Level 3 as well.

   **Measured** (2026-11-20, `soaks/drone-*`, the drone's own commit, the seeds of §5 BS; the
   Rapid Cannon on the same reproduced its 54 / 67 exactly). Level 5, 96 matches a pairing,
   ±4–5; cost 2 / cost 3 against no tower:

   | levers                         | against none |
   | ------------------------------ | ------------ |
   | radius 2.5, flight 1           | 67 / 76      |
   | **radius 4**, flight 1         | 77 / 84      |
   | radius 6, flight 1             | 76 / 91      |
   | radius 4, flight 1.3           | 74 / 74      |
   | **radius 4, flight 1.6, kept** | **61 / 67**  |

   **The radius works backwards**: a wider circle is stronger, not weaker. A small one runs out of
   walls and holds fire; a wide one always has a target, and every wall destroyed scores, breach
   or none — so the radius sets how often it fires, not how well it aims. The flight, which is
   the reload, is the lever; the radius stays the user's 4. Head to head at 1.6, cost 3 won 55
   (58 at flight 1). Against every other tower at its cost (fewest–most):

   | rival          | drone 2 | drone 3 |
   | -------------- | ------- | ------- |
   | Architect      | 50      | 61      |
   | Big Bertha     | 43      | 61      |
   | Biggest Bertha | 48      | 51      |
   | Frost          | 50      | 52      |
   | Laser          | 49      | 61      |
   | Lightning      | 41      | 40      |
   | Lullaby        | 47      | 56      |
   | Rapid Cannon   | 51      | 51      |
   | Subwoofer      | 55      | 61      |
   | **mean**       | **48**  | **55**  |

   Inside the evened-out towers' 44–56 at both costs (§5 BS), and level with the Rapid Cannon,
   which it would replace. At Level 3 it gains more, as its worth predicts: 68 / 74 against no
   tower, where the Rapid Cannon wins 58 / 55.

3. **DR3, enough client to play it**: the emblem, the drone and its missiles, the menu's text in
   every locale (that one's own shots aim it), the preview, the sound once the user has one. Then
   the user's play.
4. **DR4, the decision — done** (the users tested and approved it, 2026-11-20): **the Drone
   Tower takes the Rapid Cannon's place.** The Rapid Cannon is out of the default ruleset
   (`specials.rapid` optional, `RETIRED_KINDS`), so the menu, the bots' draws and a person's
   random tower never offer it; a choice of it remembered by a table, a tournament's save or a
   room's guest is taken as the draw, or none. Its rules stay, for the recordings. The menu keeps
   its two rows of five. Tower of Babel asked for the nine played (`COUNTED_KINDS`; ten since the
   Fortified Tower was kept, §2.11), a bought Rapid
   Cannon's bit in Steam's mask counting for nothing. Rapid fire is replaced by **Look, no hands!**
   (`HANDS_FREE`, medium): a Drone Tower's missile opens a rival's sealed castle — in bot play in
   8 of 8 matches at Level 5 with cost 3, 4 of 8 with cost 2, half at Levels 3 and 8; a count of
   missiles or walls was routine at cost 3 (9 a phase, its most, in most phases) or out of reach
   at cost 2. The area outline is kept while the user tests it further.

### CS — The Fortified Tower (a trial, 2026-11-21)

**Measured** (2026-11-21, `soaks/cornerstone-*`, the seeds of §5 BS), 96 matches a pairing, ±5:

| variant                         | against none, L5 | against none, L3 | 3 against 2 |
| ------------------------------- | ---------------- | ---------------- | ----------- |
| not firing, 2×2 / 3×3           | 44 / 43          | 55 / 48          | 53          |
| not firing, 3×3 at cost 2       | 43               |                  |             |
| **firing**, 2×2 / 3×3, flight 1 | **57 / 60**      |                  | 49          |

**The wall works, but is worth less than the guns it costs.** Per round at Level 5 (48 matches
each, `--stats`), rounds ending with no castle sealed fell from 10.4–11.2% to 6.5–6.9% at cost 3,
and from 10.8–11.9% to 8.8–9.6% at cost 2. Not firing, its owner fired a third fewer shots (21
against 31 at cost 3), and the rival kept that much more ground (102 points of ground a round
against 85); firing, the shots and the ground came back level and the variant won. A 3×3 at cost
2 did no better than a 2×2: more wall kept, more ground given up under it. At Level 3, where bots
lose more rounds, the passive tower gained (55 / 48) but did not clearly pay.

**The user chose the firing tower at both costs** (2026-11-21), with the strikes it takes counted
once a tower (§2.11) and the bots siting it on corners first. Measured again on the same seeds,
against no tower, cost 3 against cost 2, and against every played tower at its cost (its mean of
the nine pairings, ±2; the evened-out towers 44–56, §5 BS):

| cost 2 / cost 3, flight     | against none | 3 against 2 | mean against the towers (range) |
| --------------------------- | ------------ | ----------- | ------------------------------- |
| 2×2 1 / 3×3 1               | 69 / 69      | 46          | 45 (32–53) / 39 (28–47)         |
| 2×2 0.9 / 3×3 0.8           | 56 / 56      | 46          | 48 (39–59) / 41 (31–50)         |
| — / **2×2** 0.8             | — / 63       | 54          | — / 37 (21–47)                  |
| — / 3×3 0.65                | — / 66       | 55          | — / 43 (34–52)                  |
| **2×2 0.9 / 3×3 0.5, kept** | **56 / 67**  | **56**      | **48 (39–59) / 45 (35–61)**     |

**Against none, one pairing of 96 is ±10 either way**: the same variant in the same run took 42 in
one seat order and 71 in the other, and the runs above at reload 1 drew high (69) and at 0.9 / 0.8
low (56) — which looked as if a faster reload lost against none. Played again on fresh seeds
(2000), 384 matches a pairing, ±2–3: **58 / 66 at reload 1, 60 / 69 at the kept 0.9 / 0.5**. A faster
reload gains a little against none: a Level 5 bot clicks at most every 210 ms and has more loaded
guns than clicks much of a phase, so a quicker gun adds shots only now and then. Single pairings
are read as ±10; the means of nine, ±2, and runs of hundreds settle differences of a few points.

The 3×3 is what cost 3 is worth: at the same reload a 2×2 at cost 3 did worse (37 against 41).
The reload moved it slowly, two to four points a step. At 0.5 cost 3 fires twice as often as a
gun and sits at the band's lower edge. Against each tower at the kept levers:

| rival          | cost 2 | cost 3 |
| -------------- | ------ | ------ |
| Architect      | 46     | 61     |
| Big Bertha     | 50     | 46     |
| Biggest Bertha | 54     | 40     |
| Drone          | 39     | 35     |
| Frost          | 59     | 40     |
| Laser          | 46     | 53     |
| Lightning      | 39     | 48     |
| Lullaby        | 45     | 50     |
| Subwoofer      | 50     | 36     |

**Two barrels rather than a fast reload** (the user's, 2026-11-21: reloads as quick as 0.5 are
not liked; cost 3 as a Rapid Cannon 2, two guns on the tower). A lever `barrels`, each barrel
with its own flight as the Rapid's, both at the cost-2 tower's 0.9; against none 384 matches on
the seeds 2000 (±2), the rest as above:

| cost 3, barrels, flight | against none | 3 against 2 | mean against the towers (range) |
| ----------------------- | ------------ | ----------- | ------------------------------- |
| 3×3, 1, 0.5 (kept)      | 69           | 56          | 45 (35–61)                      |
| 3×3, 2, 0.9             | 78           | 59          | 56 (51–73)                      |
| 2×2, 2, 0.9             | 75           | 59          | 51 (43–58)                      |
| 3×3, 2, 1               | 77           | 63          | 52 (46–63)                      |
| 3×3, 2, 1.1             | 80           | 59          | 51 (43–58)                      |

The user prefers the 3×3, which stands out. Against the towers its reload works as expected
(56, 52, 51 at 0.9, 1, 1.1); against none it does nothing (78, 77, 80, ±2). So the second barrel
itself, not the rate, wins against none — likely (not measured) two shots ready together as each
phase opens, for a Level 5 bot short of clicks rather than guns, the reason a faster single barrel
gained only three points there.

Built into the client and the default ruleset for the user's own play (2026-11-21, §2.11), and
kept as the tenth tower after it (2026-11-22), with its own achievement.

### RF — The Ring of Fire (a trial, 2026-12-11)

The user's steps: the rules in the sim with ASCII tests (`fireRing.test.ts`), the bots' aim, then
the soaks — both radii, 2 and 2.5, at Level 5 first (each variant against no tower and the two head
to head, 96 matches a pairing), then the usual set against every other tower at its cost on the
seeds of §5 BS. The client (the ring under the cursor, the fire, the emblem) only after, by the
user's go-ahead.

**RF1 and RF2 built, the balance chosen** (2026-12-11, §2.12): radius 2, flight 2, burns 4 / 5.5,
the user's, with no further soaks. The soaks against the other towers ran against three at each
cost — the strongest, one in the middle and the weakest — rather than all nine (the user's).
**RF3, the client, built** (2026-12-11, §2.12): offered in the default ruleset for the user's play.
The history: A first look, four matches at Level 5, cost 3 against
cost 2 at radius 2: a ring burnt 2.12 walls at cost 2 (at most 3) and 2.65 at cost 3 (at most 5),
a cannon's shot 0.79. The recordings replayed exactly.

**Measured** (2026-12-11, `soaks/firering-r2`, `soaks/firering-r2.5`, the uncommitted work on
1930792f, seeds 1000), Level 5, 96 matches a pairing (±4–5; one pairing reads as ±10, §5 CS),
`burns` 3 / 5, flight 1, 12 tiles a second; walls a ring from 8 recorded matches each (a cannon's
shot 0.78):

| radius | cost 2 / cost 3 against none | 3 against 2 | walls a ring, cost 2 / 3 |
| ------ | ---------------------------- | ----------- | ------------------------ |
| 2      | 75 / 79                      | 53          | 2.00 / 2.69              |
| 2.5    | 60 / 93                      | 60          | 2.30 / 3.18              |

Then at radius 2, the user's choice (2026-12-11), the two levers apart, the same seeds
(`soaks/firering-r2-b2-3`, `soaks/firering-r2-f1.3`):

| burns, flight       | cost 2 / cost 3 against none | 3 against 2 |
| ------------------- | ---------------------------- | ----------- |
| 3 / 5, 1 (as above) | 75 / 79                      | 53          |
| 2 / 3, 1            | 70 / 72                      | 65          |
| 3 / 5, 1.3          | 63 / 77                      | 46          |

Fewer burns brought both down a few points but left them at the goal's edge, and cost 3 too far
above cost 2 head to head. The slower reload brought cost 2 inside the goal (63) and kept the two
even head to head (46), while cost 3 stays above it (77) — read against the head to head, within
the ±10 of a single pairing.

**Half as fast as every other gun** (the user's, 2026-12-11): no tower yet reloads at twice a
gun's flight, and this one is to earn its big effect with a big reload — `flightFactor` 2, then
`burns` tuned from 3 / 5. At radius 2 (`soaks/firering-r2-f2-b3-5`, seeds 1000, 96 matches; then
`-s2000`, seeds 2000, 384 matches a pairing, ±3):

| burns, flight | matches | cost 2 / cost 3 against none | 3 against 2 | walls a ring, cost 2 / 3 |
| ------------- | ------- | ---------------------------- | ----------- | ------------------------ |
| 3 / 5, 2      | 96      | 58 / 65                      | 54          |                          |
| 3 / 5, 2      | 384     | **58 / 55**                  | **47**      | 2.40 / 3.15              |
| 3 / 6, 2      | 384     | — / **63**                   |             |                          |

**Inside the goal at both costs, at the first try**: half as many rings, each burning a little more
than at flight 1 (the walls stand longer between them), and the two variants even. Cost 3 is not
the stronger, as a dearer variant is meant to be (§1), but within the noise of it. At `burns` 6
(the user's, `soaks/firering-r2-f2-b3-6-s2000`, against no tower only) cost 3 won 63 (±2), eight
points up and five above cost 2's 58: the dearer the stronger, inside the goal.

At 3 / 6, cost 3 against cost 2 won **55** (±3, 384 matches, seeds 2000). Then against three towers
at each cost rather than all nine (the user's, 2026-12-11: the strongest, the weakest and one in
the middle by the means of §5 BS, DR and CS), 96 matches a pairing on the seeds of §5 BS
(`soaks/firering-r2-f2-b3-6-rivals`; the others average 44–56):

| cost 2 rival             | share  | cost 3 rival              | share  |
| ------------------------ | ------ | ------------------------- | ------ |
| Lightning (strongest)    | 33     | Lightning (strongest)     | 32     |
| Big Bertha (middle)      | 41     | Biggest Bertha (middle)   | 44     |
| Biggest Bertha (weakest) | 48     | Fortified Tower (weakest) | 35     |
| **mean**                 | **41** |                           | **37** |

**Fair against no tower and between its costs, weak against the other towers**: below their band at
both costs, and losing even to the weakest. Each share is ±10 on its own, the means of three about
±6.

**The bots' aim was most of it** (the user's question, 2026-12-11): the ring was aimed as a ring only
while the opponent had a weakest wall, and `weakestWall` is empty once every castle is open — early
in most barrages. Then it took an ordinary shot's target, a wall, and the ring was centred on it. In
8 recorded matches at 3 / 6, 77–81% of rings had no weakest wall to aim at and 76% were centred on
a wall; a ring holding its full burns 69% at cost 2 and 23% at cost 3, where a full ring was on
offer somewhere 97–99% of the time. And where the weakest wall was there, two of its blocks (at
three) outscored six other walls. **Changed** (`ringTarget`): every centre within reach of the
opponent's wall, castles sealed or not, scored by the walls the ring will burn and only then by
the weakest wall's among them. Rings full 89% / 54%, centred on a wall 30–34%, walls a ring
2.40 / 3.15 → 2.76 / 4.36. Measured again (`soaks/firering-aim2-*`):

| at 3 / 6, flight 2  | against none | 3 against 2 | against Lightning / middle / weakest (mean) |
| ------------------- | ------------ | ----------- | ------------------------------------------- |
| cost 2, the old aim | 58           | 55          | 33 / 41 / 48 (41)                           |
| cost 2, the new aim | 56           | 70          | 27 / 29 / 46 (34)                           |
| cost 3, the old aim | 63           |             | 32 / 44 / 35 (37)                           |
| cost 3, the new aim | **75**       |             | 53 / 66 / 59 (**59**)                       |

The better aim made cost 3 strong — above the goal against none and against cost 2, above the
others' band against the towers — and left cost 2 where it was: its rings were mostly full already.

**4 / 5** (the user's, 2026-12-11; `soaks/firering-aim2-b4-5-*`), flight 2, radius 2, the new aim:

| variant     | against none (384) | 3 against 2 (384) | against Lightning / middle / weakest (mean) |
| ----------- | ------------------ | ----------------- | ------------------------------------------- |
| cost 2, 4   | **64**             |                   | 49 / 51 / 52 (**51**)                       |
| cost 3, 5   | **65**             | **48**            | 52 / 49 / 50 (**50**)                       |
| cost 3, 5.5 | 70                 | 53                | 51 / 58 / 55 (55)                           |

**Inside the goal everywhere**: 64 / 65 against none (50–70), 48 head to head (40–60), and a mean of
51 / 50 against the strongest, a middle and the weakest tower at each cost, in the middle of the
others' 44–56. Cost 3 is no stronger than cost 2, as at 3 / 5 — within the goal, not the dearer
the stronger (§1). At 5.5 (the user's, `soaks/firering-aim2-b4-5.5-*`; a sixth burn half the
time) cost 3 is the stronger — 53 against cost 2, 55 against the towers — but against none at the
goal's very edge, 70.

**Above the goal at cost 3 at both radii** (50–70 against none), and at cost 2 at radius 2;
inside it head to head. For reference, the Laser's 2 / 2.5 walls pierced won 66 / 67 and Big
Bertha's 2.5 walls a shot about 58–71 (§5 BS). A ring burns more walls than either, at an ordinary
gun's reload. The levers to bring it down are `burns` and `flightFactor`; which, and the radius, are
the user's to choose before the next soaks. The harness's recordings of tables with towers do not
parse as they are written: the bots' tower placements carry their siting's `pinned` and `clear`
into the action (`Siting.site`), which the recording's schema refuses; stripped, they replay
exactly. Older than this trial, and left for now.

```bash
R='"footprint":[2,2],"flightFactor":1,"fireTilesPerSecond":12'
npx tsx tools/headless/src/towerSoak.ts --out soaks/firering-r2 --levels 5 --matches 96 \
  --pairs firering2:none,firering3:none,firering3:firering2 \
  --set "specials.firering={\"2\":{$R,\"radius\":2,\"burns\":3},\"3\":{$R,\"radius\":2,\"burns\":5}}"
```

### HT — The Haunted Tower (a trial, 2026-12-11)

The user's steps, as the Ring of Fire's: the rules with ASCII tests (`ghosts.test.ts`, the carry in
`move.test.ts`), the bots' aim and their seal round a ghost (`hauntedSeal.test.ts`), the soaks at
Level 5, then the client. Recordings of bot matches with the tower replay exactly (stripped of the
bots' `pinned` and `clear`, §5 RF). In two matches a ghost's strike took 1.25 walls at cost 2 and
1.35 at cost 3 (one cross), a cannon's shot 0.8: a ghost mostly strikes where the wall was shot
away and its victim has built round it since.

**Measured** (2026-12-11, `soaks/haunted-a`, `soaks/haunted-3main`, `-3a`, `-3b`, uncommitted on
fab307b0, seeds 1000), Level 5, 96 matches a pairing (±5), flight 1 at both costs, cost 2 a single
shot and one `line` strike:

| cost 3                                        | against none | against cost 2 |
| --------------------------------------------- | ------------ | -------------- |
| single shot, `cross` once                     | 51           | 48             |
| single shot, `line` then `cross` (the user's) | 55           | 52             |
| a: single shot, `line` then `line`            | 54           | 57             |
| b: `line` shot, `cross` once                  | 64           | 54             |

**HT3, the client, built** (2026-12-11, §2.13), the tower offered for the user's play.

Cost 2 against none: 67. One strike of a cross was no stronger than cost 2's line; a second strike
lifted cost 3 a little, by either area; a line shot lifted it most, the three walls it clears now
counting more than a ghost's strike next battle, which its victim sees coming. **Chosen: b**, and
cost 2 as it is (the user's, 2026-12-11).

**Against the other towers** (the user's, 2026-12-11: the strongest, one in the middle and the
weakest at each cost, as for the Ring of Fire; `soaks/haunted-rivals`, seeds 1000, 96 matches a
pairing, each ±10 on its own, the means about ±6; the others average 44–56):

| cost 2 rival             | share  | cost 3 rival              | share  |
| ------------------------ | ------ | ------------------------- | ------ |
| Lightning (strongest)    | 38     | Lightning (strongest)     | 42     |
| Big Bertha (middle)      | 41     | Biggest Bertha (middle)   | 57     |
| Biggest Bertha (weakest) | 51     | Fortified Tower (weakest) | 49     |
| **mean**                 | **43** |                           | **49** |

```bash
H='"footprint":[2,2],"flightFactor":1'
npx tsx tools/headless/src/towerSoak.ts --out soaks/haunted-3b --levels 5 --matches 96 \
  --pairs haunted3:none,haunted3:haunted2 \
  --set "specials.haunted={\"2\":{$H,\"shot\":\"single\",\"strikes\":[\"line\"]},\"3\":{$H,\"shot\":\"line\",\"strikes\":[\"cross\"]}}"
```

### After ST8 — the decisions

ST8, the testers' matches with towers on, closed with no issues found (2026-10-17, ARCHIVE 13zp).
Left from it, each the user's to decide: the next tower, and a test without the cap of three
towers on an island (`maxOwned`, null for none). The next tower was the user's own, the Laser
Tower (§2.6, 2026-10-21), played by the user with two fixes (ARCHIVE 14k). Later towers come by
the user's own designs, the list of candidates removed (2026-10-21). The test without the cap is
dropped (the user's, 2026-10-27, ARCHIVE 14zm): three on an island stays. Open: one tower left to
build, the last — which one the users are still deciding, and its design will come from them.

---

## 6. Balance

- **The goal** (loosened 2026-10-16): each variant wins **50–70%** against an equal player using
  none, and a tower's two variants **40–60%** head to head. Not strict: the towers are for fun.
- **Measured** in two-player tables of equal bots, seats alternating, 96 matches each at Levels 3,
  5 and 8, on the same seeds throughout: each variant against none, each tower's two variants head
  to head, and none against none as the control — about 2,900 matches for a first round, then only
  the variants whose levers changed. Head to head is what tells the two variants alike: at 96
  matches a win rate is good to about ±10 points, and the difference of two rates each measured
  against none to about ±14. Pairs rather than three-player tables, because bots choose whom to
  shoot by nearness. Four-player tables, one variant against three without, as a later check.
  Time a first batch before planning the rest.
- **The levers**, coarse to fine: the footprint (2×2 or 3×3), each variant's own values (crater,
  flight factors, repair radius, the Rapid's barrels' flight). The balance is to how the bots use
  the towers, and their buying rule is ST3's first, kept (§3.5).
- **A tower that does nothing** is the control for the trade itself (ARCHIVE 13zt): Big Bertha
  with an ordinary crater and flight (`--set 'specials.bertha.2.crater="single"' --set
specials.bertha.2.flightFactor=1`, the same for cost 3) against no tower.
- **Watch**: failed rounds (an Architect may make turtles — ARCHIVE 10s found a turtle very hard to
  kill), match length, how often Bertha is affordable at all (it needs two castles sealed) and by
  whom, and the people's yardsticks (`shotStats.ts`, `buildStats.ts`).
- **Both costs for every tower** (2026-10-16) replaced a cost a tower (3, 2, 2). If a variant
  cannot be brought to the goal, it is left out in config and its tower comes at one cost.

---

## 7. Decisions before ST1

All settled with the user on 2026-10-14: firing by the left button with impact towers first
(§2.2); the Architect's repair at combat's end; three towers on the island, a continue freeing the
count; the cap of `cannons.maxTotal` counting a tower as one (it is unset by default); bots'
towers drawn at random, never none, shown in the lobby; a tournament switch; a tower as one gun
for the points (since changed: as its cost, §1); the costs 3, 2 and 2, with nothing saved towards a tower; the flight factors 1.0
for Big Bertha and 0.4 for the Rapid Cannon. Nothing is open before ST1.

---

## 8. Risks

- **Bots must use towers well**, or the feature is a person's advantage only and the balance goal
  cannot be measured. ST3 comes before the client for that reason.
- **Turtles**: a defensive tower may make a player very hard to put out, and matches long. Watch
  match length and eliminations in ST4.
- **Readability**: an emblem must read at a tile's size in every style, including the busy ones
  (Opera, Sakura, Noir). ST6 checks it by screenshots; so too the second ring and the glow.
- **Old recordings** replay unchanged: ordinary cannons and absent fields mean what they meant.
