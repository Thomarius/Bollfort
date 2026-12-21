# Campaign mode — design and implementation plan

A mode for one to three people against an enemy fleet: ships that sail in and bombard the walls,
transports that land grunts, frost ships whose shots leave frozen ground. Levels on generated maps,
four difficulty settings, progress saved between levels, co-operative online play. Designed with
the user on 2026-11-25; nothing of it is built yet. Once built and tried, this design is retired
into the ARCHIVE as every other one is.

**This document is meant to be enough to build the mode from.** Every mechanism is described with
its starting numbers. Where something is still missing, the local reference notes
(`gameanalysis/NOTES.md`, on the developer's machine only, never published) hold the measured
behaviour this design was oriented on; consult them before inventing a number, and treat them as
orientation, not as a specification.

## 0. Decisions so far (the user's, 2026-11-25)

- **A mode of its own.** Nothing of it reaches versus play or tournaments: no ships, grunts, ice
  or campaign scoring there, and no change to any versus rule or hash.
- **Bollfort's own piece set** (all 22 pieces and the size schedule) is kept. The _repair deck_
  (§7.3) is held in reserve, for if rebuilding proves too hard with grunts and ice about.
- **Maps are generated**, from a seed, in a few shapes (§3), and **shared**: in co-op all players
  defend one map together.
- **Continues, not lives** (the user's, 2026-11-26): failing ends the level, and a continue plays it
  again from its start; their count a lever of the difficulty (§9). **A continue no longer makes
  the team stronger** (the user's, 2026-11-28): the arcade's catch-up is replaced by **upgrades**,
  each player's own choice between two after certain levels (§10).
- **Four difficulty settings**: Easy, Normal, Veteran and Legend (the user's, 2026-11-25, after the
  first campaign played; §9).
- **Progress is saved** between levels, as tournaments are (§12).
- **Co-op online from the start**, through rooms, like any match; one player locally too. **No
  bots** in campaign seats for now.
- **The choice of the next level must mean something or not be offered** (§10): the levels go
  straight on; the fronts once planned are dropped for upgrades (the user's, 2026-11-28).
- **Art**: Medieval and Night first (§14), then every other style its own (CA15, done 2026-11-27);
  the shared plain drawing remains for a style that brings none. **One ship design**, the three kinds told apart by size and by colours that are
  the same in every style. **Frost ships, not frost ships** (the user's, 2026-11-25): their shots
  leave the Frost Cannon's own ice blocks, drawn and refused as those are, only lasting build
  phases (§7). No new picture for it.

## 1. The game in one page

A **campaign** is six **levels**: five, then a **final battle**. A level is one match on its own
map: the players choose castles, rings go up, and then rounds run as in versus — cannons, combat,
build — while an enemy **fleet** attacks from the sea.

- In each **build phase** new ships arrive at the sea's edge, transports at the coast put **grunts**
  ashore, and grunts walk towards the castles, blocking pieces where they stand.
- In each **combat phase** every ship makes one long straight run and fires at the walls; grunts
  strike once each, smashing the wall or taking the unheld castle in front of them; the players
  shoot ships and grunts.
- A ship sinks after a number of hits (2, 3 or 5 by kind). A **frost ship's** shot leaves **ice**: nothing can be built there for the next two or three build phases.
- A level is **cleared** at the end of a combat phase once the fleet's remaining strength has
  fallen below the level's threshold, or once the level's round limit is reached (§8). The final
  battle cleared, the campaign is won.
- The team fails when it seals **no castle at all**: the level is lost, and a **continue** plays it
  again from its start; with none left the campaign is over (§9).
- After certain levels each player chooses an **upgrade**, one of two offered, kept for the rest of
  the campaign (§10).
- Points: ground and guns as in versus, plus hits, sinkings, grunts killed and a bonus per level
  (§11). The score runs across the whole campaign.

## 2. Structure: a campaign is a run of matches

**Each level is one match** — one `createMatch`, one seed, one ruleset, one recording. The
ruleset carries an optional, strict **`campaign` section** describing that level (§15.1): its map
shape, castles, fleet, grunts, ice, the difficulty's levers and what is carried in from earlier
levels. Its absence is versus play: every campaign code path is gated on `state.campaign`, and
every new state section is hashed only when present, so versus hashes and old recordings are
untouched.

Between levels a **campaign run** (client side, like `tournamentFlow`) shows the level's result,
saves, and builds the next level's ruleset from the campaign config, the difficulty and the
**carry-over**: score per player, rounds played in the campaign (a record only: no level's play
reads it), levels cleared, each player's upgrades and the continues used. A level left midway **counts as lost** (§9): the save
is marked as the level starts and as each round does, so a level left by any means — Leave, a
closed window, a lost power — is found lost when the campaign is next opened.

```
CAMPAIGN MENU -> new (difficulty, solo or co-op room) | resume (a save)
-> LEVEL INTRO (map preview, fleet, level number)
-> MATCH: castle_select -> cannon_place -> combat -> build -> ... (§4)
   -> cleared:  LEVEL SUMMARY -> save -> [UPGRADE, after some levels, §10] -> next level,
                or VICTORY after the final battle
   -> lost:     DEFEAT -> the level again (free after its first round, else a continue, §9),
                or the campaign's end with no continue left
```

## 3. Maps

### 3.1 Shape

One map per level, generated from the level's seed, **shared by all players** (§6). A map is a
rectangle of land and sea with **open sea along one or more edges**, because ships come from the
edge. Shapes (`campaign.map.shape`):

| Shape    | Sea                                  | Notes                                                               |
| -------- | ------------------------------------ | ------------------------------------------------------------------- |
| `coast`  | one edge (N, E, S or W)              | a mainland coast; the easiest to defend                             |
| `corner` | two adjacent edges                   | a headland                                                          |
| `strip`  | two opposite edges                   | a land strip in the middle, sea left and right (or above and below) |
| `island` | all four edges                       | an island, as in versus but larger; ships from every side           |
| `bay`    | one edge, cutting deep into the land | optional, later                                                     |

Lakes inland are allowed (they never connect to the sea and carry no ships). The coastline is
noisy as the versus islands' is. **Default level order** (v1, straight on): level 1 `coast`, 2
`corner`, 3 `strip`, 4 `coast` (another edge), 5 `corner` or `strip`, final battle `island` with a
lake in the middle and few castles. The edge(s) and details are drawn from the seed.

### 3.2 Size

The map's size is configured per player count (unlike versus, where it is measured), sized for
the fleet to have room: starting values 1 player **44 × 32** tiles, 2 players **56 × 36**, 3 players
**66 × 40**; land about 55–65% of the map for `coast`, less for `island`. A sea margin of at least
**4 tiles** along every sea edge, so ships have water to manoeuvre in.

### 3.3 Generation

`sim/src/campaign/terrain.ts`, `generateCampaignTerrain(seed, shape, players, config)`, drawn from
`streamFor(seed, 'campaign-terrain')`:

1. Start from the shape's mask: land everywhere except bands of sea along the sea edges, with a
   coastline moved by the existing noise field (`noiseFrequency`, `coastlineRoughness`), keeping
   the land one connected piece (largest component kept, as `tryGenerate` does).
2. Optionally cut a lake (the final battle's island has one; `campaign.map.lakes`).
3. **Check the sea**: every sea tile that ships may use must be connected to the sea edges; a
   pocket of sea not connected becomes a lake. The navigable sea must have room for a 2 × 2 ship
   along the whole coast (ships are 2 × 2, §5.1).
4. **Place castles** by farthest-point sampling as `placeCastles` does, each with room for its
   starting ring on solid land and at least `minDistanceFromShoreTiles` from the sea. Count by
   level and players (§3.4).
5. **Spawn points**: every sea tile on a sea edge with a 2 × 2 of water inward of it, in order
   along the edge (a cyclic list, §5.2).

`islandId` is 1 for all land (one shared island, §6), 0 for water. Retries on failure as versus
does (`generation.maxRetries`). A test holds that different seeds give different maps (the
"fits versus varies" gotcha) and that every shape generates at every player count.

### 3.4 Castles per level

| Level               | 1   | 2   | 3   | 4   | 5   | final |
| ------------------- | --- | --- | --- | --- | --- | ----- |
| Castles, one player | 6   | 5   | 5   | 4   | 3   | 2     |

**Plus `castlesPerExtraPlayer` (2) for every player beyond the first**, so every player always has
at least one castle to choose and a spare. Fewer castles each level is part of the difficulty: less
choice, fewer cannons.

## 4. The round

The phases are versus play's (`castle_select`, `cannon_place`, `combat`, `build`, the
intermissions and banners), with the same durations by default (`ruleset.phases`: castle 15 s,
cannons 25 s, combat 10 s, build 20 s, overtime 3 s). What the campaign adds, by phase:

| Phase                              | Fleet                                                               | Grunts                                 | Ice             |
| ---------------------------------- | ------------------------------------------------------------------- | -------------------------------------- | --------------- |
| `castle_select` (start of a level) | the first wave arrives (§5.2)                                       | —                                      | —               |
| `cannon_place`                     | ships choose targets (§5.5)                                         | stand                                  | blocks cannons  |
| intermission before combat         | —                                                                   | —                                      | **ages** (§7.2) |
| `combat`                           | ships make their run (§5.3) and fire (§5.4)                         | **smash wall** (§6.4)                  | —               |
| intermission after combat          | **level check** (§8)                                                | —                                      | —               |
| `build`                            | new ships arrive (§5.2); transports at the coast land grunts (§6.2) | **walk** (§6.3), reinforcements (§6.2) | blocks pieces   |
| resolution (end of build)          | —                                                                   | —                                      | —               |

The battle ends early, before its 10 s, when no player has a working cannon and the fleet has no
ship: there is nothing left to shoot (a campaign rule; versus combat always runs its time).

## 5. The fleet

All of it lives in the sim (`sim/src/campaign/fleet.ts`), driven from `step()` as `launchDrones`
and `advanceWaves` are: never transmitted, regenerated by every client from the seed and the
action log. RNG only from named streams: `campaign-spawn:${round}`, `campaign-run:${shipId}:${n}`,
and so on; ships are always processed in id order.

### 5.1 Ships

```ts
interface Ship {
  id: number; // from state.campaign.nextShipId
  kind: ShipKind; // 'raider' | 'transport' | 'frostship'
  x: number;
  y: number; // top-left tile of its 2x2 footprint, where it last stood
  hits: number; // taken so far
  heading: number; // 0..7, eighths of a turn, towards its target castle
  run: Run | null; // a straight run in progress
  shotId: number | null; // its one shot in flight, if any
  target: Tile | null; // assigned by the fleet's aim (§5.5)
}
interface Run {
  dx: number;
  dy: number;
  tiles: number;
  startTick: number;
  ticksPerTile: number;
}
```

**A ship covers 2 × 2 tiles of water.** Its position while sailing is interpolated from its run
in fixed point (exact integer arithmetic, `math.ts`), so every client places it identically and a
shot's hit test (§5.6) agrees everywhere. Ships never overlap: a run claims every tile it will
cross until it ends.

**The three kinds** (`campaign.fleet.kinds`), told apart at a glance in every style by **size and
sail colour**, never by a style's palette (§14.2):

| Kind           | Hits to sink | From level 4 | Weight (§8) | Fires | Special                                 |
| -------------- | ------------ | ------------ | ----------- | ----- | --------------------------------------- |
| **Raider**     | 2            | 3            | 7           | yes   | —                                       |
| **Transport**  | 3            | 4            | 18          | yes   | lands grunts (§6.2); waits at the coast |
| **Frost ship** | 5            | 6            | 20          | yes   | its shots leave ice (§7)                |

### 5.2 Arrival

- **The level's pool** (`campaign.fleet.pool[difficulty][level]`, counts per kind, §8.1) is the
  whole fleet the level will send. Frost ships are also **added to the pool** on a countdown (§8.2).
- **A wave** is drawn from the pool at the start of each build phase (and, for the first wave, as
  the level opens): its size is

  `wave = Σ players' cannons to place this round + level index + bonus`, where
  `bonus = r + max(0, r − 2)`, r the rounds played in this level,

  capped by what is left in the pool. **A level is as hard however the levels before it went**
  (the user's, 2026-11-28): the original counted the rounds of the whole game, so a player who
  struggled through levels 1 and 2 met level 3 with a first wave of 15 or more, the pool spent in
  two rounds; counted by level, its waves run 5, 6, 7, 9, … and the pool lasts some five rounds.
  The level's whole fleet, its pool, is unchanged. Each ship of the wave is drawn at random from the pool,
  weighted by the counts left of each kind. **More cannons bring more ships**: the fleet keeps up
  with the defenders.

- **Arrival during the build phase**, one ship per kind every **30 ticks** (1 s) while that kind's
  share of the wave lasts; the first wave arrives during the castle choice. A ship appears at a
  spawn point (§3.3): the fleet's spawn cursor steps on by **random(10), at least 3**, entries
  around the cyclic list, and takes the first free one from there. It fades in at the edge and
  turns its heading towards the nearest castle.
- **At most `maxAfloat` ships at once** (16 for one player, scaled for co-op as the pool, §8.1); a ship that
  cannot arrive waits in the wave until a place is free.
- Ships stay afloat from round to round until sunk.

### 5.3 Movement: one long run per battle

Ships move **only in combat**. As combat opens, every ship without a run plans one, in id order:

1. **Direction**: one of three preference lists, chosen with equal chance, in eighths of a turn
   relative to its heading: `[0, −1, +1, −2, +2]`, `[−1, 0, +1, +2, −2]`, `[+1, 0, −1, −2, +2]`.
   It takes the first direction whose next 2 × 2 is free water. Never backwards. None free: it
   waits this battle.
2. **Speed**: `s = min(random(level index + the fleet's rounds in this level), 3)`, those the rounds
   played in it plus `fleet.laterLevelRoundOffset` (4) on every level but level 1 (Veteran's first,
   level 2, too), so later levels' first ships are already fast (the user's, 2026-11-26); ticks per tile from
   `[64, 43, 32, 26]` (2.1 s down to 0.85 s a tile). In level 1's first round every ship is at the
   slowest; later they are faster, and from level 2 fast from the start.
3. **Length**: one tile, then as many more in the same direction as are free water and still fit
   `combat ticks left + 72` at that speed (6 tiles at the slowest at the battle's start, 15 at the
   fastest). It claims those tiles.

When a run ends before the battle does, the ship rests a whole number of seconds, 1 to 4 with
equal chance (`fleet.timing.restMs`), then plans the next one (the user's, 2026-11-28; the
reference's ship waits for its turn among sixteen, up to 4 s). A rest is forgotten as the next
battle opens, when every ship sets off at once. A ship never turns mid-run. Its heading is re-aimed at the nearest castle at each new run.

**The coast**: a **raider or frost ship** whose run ends next to land (an orthogonal neighbour of its
footprint is land) during combat is **recycled** at the next build phase: it is removed and goes
back into the wave, to arrive again at a spawn point. (Measured behaviour; it keeps ships off the
shore, where they would be easy prey.) A **transport** next to land stays there, unloading (§6.2);
once it has no grunts left to land it stays as well, a target.

### 5.4 Firing

- **One shot in flight per ship.** Ships fire only in combat.
- **The fleet's aim** (§5.5) hands its best target to **one ship every 22 ticks** (0.73 s), the next
  ship in id order whose shot is free and which is not mid-sail-start; that ship fires at once.
  (Measured: three ships fired 11 shots in a 10-second battle, seven fired 20.)
- A fleet shot flies as a cannon's (`shots.baseFlightMs` + per tile, distance from the ship's
  centre), scaled by `campaign.fleet.flightFactor` (1.0), and **lands exactly on its target** — no
  scatter.
- **What it does**: a team wall tile it hits is cleared (one tile; `lostWalls` as a cannon's).
  Castles and cannons are **not damaged** (versus play's rule; `campaign.fleet.damagesCannons` is a
  lever, off). A **frost ship's** shot also freezes the tile it lands on, wall or bare ground
  (§7). Water: a splash.

### 5.5 The fleet's aim

Run over every team wall tile when a target is due (the map is small; a full scan is cheap):

`score(tile) = base[n] + 5 × (orthogonal neighbours that are a castle or a cannon) − 12 × (orthogonal neighbours destroyed this round)`

with `n` the tile's orthogonal wall neighbours and `base = [−10, 0, 10, 15, 0]` for n = 0..4. So
ships go for **wall in the middle of a run** (two or three wall neighbours), where one hit opens a
breach, not stubs or the thick inside of a double wall, and **spread their damage** instead of
widening one hole. The **last 8 tiles aimed at are skipped**. Ties go to scan order (columns left to
right, rows top to bottom).

**Distance and the castles hit** (the co-op session, 2026-12-05, the user's): the score also loses
**0.5 a tile** between the tile and the ship firing (`perTile`, the ship chosen first, its target
after) and **2 for each hit this battle on the castle the tile is nearest** (`perCastleHit`). Ties
to scan order had sent most of the fire to the castle furthest left — 72 % of a battle's hits solo
where two or more castles were sealed, 62 % for a pair, against an even 44 % and 36 %; distance
alone left 70 % and 58 %, the ships sailing to the castle nearest them; both together 51 % and
39 % (bots at Level 6, Normal, every level, four seeds each). With no wall left, ships hold fire.

### 5.6 Hitting ships

- In campaign play `fire()` accepts **any tile**: the sea (for ships) and the team's own land (for
  grunts). An impact never damages a team wall (`damagesOwnWalls` stays false), so shooting a grunt
  next to the wall is safe.
- **A ship is hit** when the impact point lies inside its 2 × 2 footprint **grown by half a tile on
  every side**, the footprint taken at its interpolated position on the impact tick. One hit per
  shot; with two ships in reach the one with the lowest id.
- At `hits ≥ kind.hitsToSink` (+1 from level 4) it **sinks** (an event for the client: sinking
  animation, splash, points §11), its run's claimed tiles freed, its shot in flight still landing.
- Fleet shots never hit ships.

## 6. Co-op on one map, and grunts

### 6.1 Sharing the map

- **One team**, all players on it; one shared island (`islandId` 1), whose walls and territory
  belong to the team. Any player may place pieces anywhere on the team's free land
  (`teams.crossIslandBuild` everyone, `build.restrictToOwnIsland` irrelevant here).
- **Each player has a main castle** (crown), chosen in `castle_select` among the free castles
  (first come, ties by seat order; the auto-pick for a player who does not choose takes the free
  castle nearest the map's centre of land). Two players never hold the same castle.
- **Cannons** are each player's own (they fire them), placed anywhere in the team's territory.
  Inert outside territory, as in versus.
- **Holding castles** (the user's, 2026-11-26): at each resolution every sealed castle is assigned
  to a player: each player's main castle to them if sealed; every other sealed castle is **dealt one
  each in turn among all the players**, starting with the player with the fewest cannons (ties by
  seat). Cannon rewards per player as versus (`cannonReward`: the main castle's reward if theirs is
  sealed, the extra castle reward for each other castle dealt to them). **The team fails together**,
  and only when it holds no sealed castle at all (§9): a player holding none plays on, earning no
  cannons that round. No player is given a gun as a floor.
- **Pockets** (sealed ground without a castle) are territory while the team holds any sealed
  castle (versus rule, team-wide).
- Scores are each player's own and summed for the team (§11). The ground is shared equally among
  all the players while the team holds a castle.

**Implementation**: the sim's ownership model is one island per player. The campaign needs the
island to belong to the team and castles to a holder. Suggested: a `holder` on each castle
(player id or 0) used only when `state.campaign` is present; the island owned by seat 0 with the
others its teammates; enclosure computed for island 1 and handed out by `holder`. Every check that
reads "the player's island" (`placement.ts`, `cannonReward`, `enclosedCastlesByPlayer`,
`scoreRound`) needs a campaign branch. One player is the same code with one holder.

### 6.2 Grunts arriving

```ts
interface Grunt {
  id: number;
  x: number;
  y: number;
  facing: 0 | 1 | 2 | 3;
  nextStepTick: number;
  nextActTick: number;
}
```

A grunt stands on one land tile. It blocks pieces, cannons and other grunts; it does not block the
enclosure flood (it is not wall) and is not damaged by fleet shots.

- **The round's allowance** of grunts to land, set at each build phase: by rounds played in the
  level (§5.2), `[5, 6, 7, 8, 9, 10, 12, 13]` (the last for every round after), times
  `1 + 0.5 × (players − 1)` (§9 lever).
- **Landing**: in the build phase, each transport next to free land puts one grunt on a free land
  tile beside it every **56 ticks** (1.9 s) while the allowance lasts.
- **Reinforcement**: every **352 ticks** (11.7 s) per grunt on land, a new grunt appears on a
  random free tile beside it, from the same allowance. Small landings grow.
- **Removed**: by a player's shot landing on its tile (§11 points); by being **walled in** — a
  piece that seals ground, pockets too, clears every grunt on it at once, the points to whoever
  placed it (the user's, 2026-11-25: building round a landing is a way to fight it); and at a
  level's end. A ring raised by a castle choice clears the grunts inside its 8 × 8.

### 6.3 Grunts walking (build phase only)

Each grunt steps one tile every **48 ticks** (1.6 s), only in the build phase:

- **Goal**: the nearest castle by Manhattan distance (every castle still standing, held or not;
  a castle taken is gone, and they make for the next, §6.5); the direction one of four, the one
  nearest the straight line to it.
- **Free tile ahead** (land, no wall, grunt, cannon, castle, ice): step.
- **Blocked**: try 90° one way, then the other (counter-clockwise first); all three blocked: turn to
  face the goal and wait. Never backwards. Against a wall a grunt slides along it, re-aiming each
  step.
- **At a castle** (the tile ahead is the castle): it stops and faces it.

### 6.4 Grunts striking (combat only)

**One blow per grunt per battle**, never two, at a moment drawn for each grunt as the battle opens
(`grunts.timing.smashWindowMs`, 0.5 s to 9.5 s of the 10 s battle, from the stream
`campaign-smash:<grunt>:<round>`), so the grunts strike one by one rather than together, and a
player who shoots one early saves what it faced. The blow falls on the tile the grunt faces, as its
last step left it — a grunt never turns as a battle opens (the user's, 2026-11-26: turning every
grunt to its castle made them far too strong):

- **team wall**: cleared as a shot would clear it (no points to anyone);
- **a castle nobody held**: taken (§6.5);
- anything else: nothing.

A grunt that slid along a wall faces along it and strikes nothing; one that waits, blocked on three
sides, faces its castle and strikes whatever is in the way.

### 6.5 Taken castles

A grunt's blow on a castle that was **not held at the resolution before the battle** (not sealed:
`castle.enclosed`, which shots do not refresh) takes it (the user's, 2026-11-26):

- The castle is **gone for the rest of the level**: removed from the castles every rule reads, its
  tiles plain buildable land. It seals nothing, earns nothing, and nobody can choose it.
- A **main castle** taken stays lost: its player chooses no new one, their crown is gone, and they
  earn only what the other castles dealt to them bring (§6.1).
- The grunts make for the next castle still standing.
- It goes up as the Biggest Bertha's blast over the castle's middle, with its sound, and the
  callout "A castle has fallen!" (`castle_taken`).

A castle held at the resolution cannot be reached anyway: grunts never stand on sealed ground, and a
piece sealing ground round them kills them. So only castles left open — ones the team was expanding
to, ones nobody held, or a main castle the team survived without — can fall.

## 7. Ice, and the pieces

### 7.1 Ice

Frost ships are the design's frost ships read as frost (the user's, 2026-11-25): a frost ship's shot
freezes the tile it lands on — wall (the wall is cleared as by any shot) or bare ground; not water,
castles or cannons. **A frozen tile takes no piece, no cannon and no grunt.** It does not block the
enclosure flood (ice is not wall, so a ring with ice in it is open until rebuilt round the ice).

### 7.2 Lifetime

Ice **ages as each combat phase begins**:

- in a level's first **8 rounds**: a new patch lasts through the next **2** build phases;
- from its round 9 on: **3** build phases (by the level's own rounds, §5.2).

(`campaign.ice: { early: 2, late: 3, lateFromRound: 8 }`.) Measured: the ageing at the start of
each battle, never during a build phase, so a player always knows at a build phase's start what
will still be frozen at its end.

### 7.3 Implementation: the Frost Cannon's blocks, made to last

The frost mechanism (`sim/src/frost.ts`) as it is: a frozen tile is a `Freeze` with `buildsLeft`
(`sim/src/campaign/ice.ts`), frozen to the end of every build phase it has left, kept when a build
phase ends where a Frost Cannon's freeze goes, and counted down as each battle opens; refused by the
same `frozen` rejection. Cannon placement and grunt movement check it too (a Frost Cannon's freeze
blocks pieces only). Drawn by the same shared layer as a Frost Cannon's ice (`render/towerMarks.ts`),
the same in every style; a frost ship's freeze plays the Frost Cannon's sound and burst.

### 7.4 Pieces

Bollfort's catalogue and size schedule (`build.pieces`, `build.sizeSchedule`), dealt per player by
`pieceAt` as in versus. **Each level starts the piece schedule again** at `campaign.pieces.levelStartRound`
(3: mid-size pieces; a level's first ring is the game's, so the smallest pieces are not needed at
once); a continue rewinds that player's schedule to round 1 as in versus.

**The repair deck** (held in reserve, `campaign.pieces.repairDeck`, off): while a player holds no
sealed castle, their pieces come from a small band (sizes 1–3: single, domino, three in a line and
corner) — a deliberate help for patching a broken ring among grunts and ice. Further ideas from
the reference notes, if needed: no piece dealt twice in a row (except the single block); a fixed,
shuffled deck rebuilt when empty.

## 8. Levels: pools, waves, the end of a level

### 8.1 The pools

Ships per level, by difficulty, as counts **raider / transport / frost ship** for one player
(`campaign.fleet.pool`), scaled for co-op by `1 + coopFleetFactor × (players − 1)` per kind,
rounded — ×2 for two players, ×3 for three (2026-11-30, the user's; the level's threshold, the ships
afloat, each wave and the fleet's fire scale with it, CA12's co-op scaling below):

| Difficulty         | Level 1 | Level 2 | Level 3 | Level 4 | Level 5 | Final   |
| ------------------ | ------- | ------- | ------- | ------- | ------- | ------- |
| (easier, reserved) | 10/0/0  | 18/6/0  | 15/20/0 | 13/26/0 | 3/24/3  | 3/24/3  |
| **Normal**         | 10/0/0  | 16/8/0  | 12/22/0 | 8/30/0  | 2/25/10 | 2/25/10 |
| **Veteran**        | 10/0/0  | 15/10/0 | 10/25/0 | 6/30/6  | 2/32/14 | 2/32/14 |
| (harder, reserved) | 10/0/0  | 15/12/0 | 9/30/6  | 5/35/10 | 2/40/18 | 2/40/18 |

### 8.2 Frost ships on a countdown

On top of the pool: a countdown per level (`campaign.fleet.frostshipEvery[difficulty][level]`, in
rounds): Normal `[5, 4, 3, 2, 1, 1]`, Veteran `[3, 2, 1, 1, 1, 1]`, easier `[5, 3, 2, 2, 1, 1]`,
harder `[2, 2, 1, 1, 1, 1]`. It starts at the level's value + 2 and counts down each round; at 0 a
frost ship is added to the pool (and its weight to the threat) and it restarts at the level's value.
So frost ships come rarely early and every round late, whatever the pool says.

### 8.3 Threat and the end of a level

The fleet's **threat** = Σ weight × (ships of each kind still in the pool, in waves and afloat)

- 4 × grunts on land − 7 × the team's cannons. At the end of each combat phase (after the last
  shot lands):

* **Cleared** when `threat < threshold[level]` (`[20, 30, 60, 80, 80, 80]`, × the co-op pool
  factor), **or** when the rounds played in the level reach `maxRounds[level]`
  (`[4, 5, 14, 16, 18, 18]` battles; the user's, 2026-11-26): the level is survived. Ships still afloat sail off.
* Otherwise the round goes on to its build phase.

Every cannon counts against the threat, so a well-armed team finishes sooner; a level is never
endless. The match ends with `endedBy: 'level_cleared'` (`checkGameOver`'s campaign branch, which
must also stop the all-one-team ending of versus play).

## 9. Failing, continues, difficulty

(The user's, 2026-11-26, after playing: with lives spent inside a level a failure left the team on a
ruin, few guns and the fleet still afloat, with little chance to come back. Now a failure starts the
level over.)

- **Failing**: the team fails at a resolution when it holds **no sealed castle** (§6.1); the level
  ends at once, lost (`endedBy: 'level_lost'`). A level has no lives of its own (the team's pool of
  continues is 0 inside the match).
- **A continue** plays the lost level again **from its start, on the same map** (the level's seed
  does not change): nothing of the attempt is kept — no wall, ship, grunt or ice; the score back to
  the level's start. **It does nothing else** (the user's, 2026-11-28): no firepower, no cannons.
- **A free first round**: a level lost in its first round is played again at no cost — no continue
  spent (an unlucky opening).
- **Leaving a level counts as losing it** (the user's, 2026-12-04): left in its first round, free;
  after, a continue — or the campaign's end with none left. Before, a level left was simply played
  again, so a player could quit any level going badly and retry it without limit. The save carries
  `underway` (the rounds reached) from the level's start to its end; a save opened still carrying
  it is recorded as lost (`abandonLevel`), its points unknown and none counted, its record marked
  `left`. In a co-op room the host's save is the one marked: the host leaving loses the level.
- **Continues** per campaign (`continues`): **Easy without limit, Normal 2, Veteran 1, Legend
  none** (the user's, 2026-11-28; 4, 4 and none before). None are given back for a level cleared.
- **Campaign over**: a level lost after its first round with no continue left ends the campaign. Its
  save is kept as its **record**, listed apart under "Finished campaigns" and opened on its end: the
  total and every level's points.

**Firepower is gone** (the user's, 2026-11-28). Each continue used to raise the team's firepower —
faster shots, then a first hit on a ship counting double and treble, and two more opening cannons
on the level played again: the arcade's catch-up, which made a campaign easier the more it was
failed, so that a team that played well met the final battle weaker than one that did not. Its
three effects live on as upgrades, chosen (§10). The first difficulty map (§16, 2026-11-28) had
measured what it bought: little at firepower 1, much at 3 and 4 (the Level 2 bot on Normal's level
4, 0 % → 82 %). Old saves and recordings are not kept readable: the campaign was never released.

**Difficulty** is a table of levers (`campaign.difficulties`): the pool row, the frost ship
countdown, the continues, the grunt allowance factor, a score multiplier (Normal 1.0, Veteran
1.5), and the stages after which upgrades are offered (§10). **Veteran also starts at level 2**
with a bonus of 500 points, skipping level 1 (six levels remain: 2, 3, 4, 5, a second 5 and the
final battle). **Easy**: the easier pool, continues without limit, points × 0.75. **Legend**: the
harder pool, no continue, from level 2 with 500 points, points × 2 (Easy's and Legend's multipliers
starting guesses, the user's to tune). **Easy's fleet is to be made truly easier than Normal's**
(2026-11-28): the difficulty map found the two alike, Easy's one lever having been continues that
made the team stronger; without that, a weak player retrying a level at 5 % would retry forever.
Tuned once the stat upgrades are measured (CA16).

## 10. Between levels: upgrades

After the summary the next level's intro: its number, its map's shape in a small preview
(generated from the seed, so it is the real map), and the fleet expected (the pool's kinds and
counts as ship icons). **Fronts** (CA14, a choice between two modified pools) are **dropped** (the
user's, 2026-11-28): the upgrades are the choice between levels.

**Upgrades** (the user's design, 2026-11-28): a free improvement, kept to the campaign's end.

- **When** (the major cards; the minor ones come after every other level, §10.2): after a level
  is cleared at certain places in the run, by the order played
  (`difficulties.*.upgradesAfter`, stages counted from 0): **Easy after the 1st, 3rd and 5th
  level** (stages 0, 2, 4), **Normal and Veteran after the 2nd and 4th** (stages 1, 3), **Legend
  once, after the 3rd** (stage 2) — the user's, 2026-11-29, so that Easy is clearly easier than
  Normal (at first Easy and Normal had the same three, Veteran and Legend the same two). A level
  lost and played again offers nothing more: offers come with clearing.
- **Each player their own** (the user's: team upgrades would feel wrong). In co-op each person
  chooses on their own page; the room goes on once every player has chosen, as it waits for every
  seat to be here and ready anyway.
- **The offer**: **three cards** (`upgrades.offered`; two until 2026-12-01, when CA18 brought the
  upgrades to six, §10.1) from the upgrades that player has not taken — **each upgrade is taken
  once at most** and never offered again — **balanced across the campaign** (the user's,
  2026-11-29): each player's six upgrades (`upgrades.offeredKinds`) are put in an order drawn once
  from the campaign's seed and the player (`campaign-upgrade:<player>`), and the offers walk
  through it. The first offers A, B and C, the second D, E and F — so on Normal and Veteran every
  upgrade is offered once — and Easy's third three of the four not chosen; in general every
  upgrade is offered before any is offered again (`drawOffer`). **Legend's one offer always holds
  the Special tower** (`difficulties.*.alwaysOffered`, the user's, 2026-12-01: the most interesting
  card), beside two drawn. With one left it is the only card, taken by a click; with none, there is
  no offer. **Saved with the choice**, so leaving and resuming shows the same offer, never a new
  one.
- **Roughly alike in strength**: each must raise a level's chance of being cleared, by about as
  much as any other, with no pair or set of them far ahead (measured by bots, CA16).

**The stat upgrades** (CA16), firepower's three effects taken one at a time, each the player's own
— their own shots, their own guns:

| Upgrade      | What it does                                                                                 | Lever                                                      |
| ------------ | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Quick shells | The player's shots fly **40 %** faster, so ships move less before they land                  | `upgrades.shotSpeed` (1.4)                                 |
| Heavy shells | The first of the player's shots to strike a ship counts as **2 hits**: a raider sinks to one | `upgrades.firstHitExtra` (1)                               |
| Ready guns   | **2 cannons more** at each level's opening, and **1 more at every later placement**          | `upgrades.openingCannons` (2), `upgrades.roundCannons` (1) |

**Ready guns bring no more ships** (the user's, 2026-11-28): a wave grows by the cannons given
(§5.2), but never by an upgrade's, at the opening or later.

**How the three were chosen** (the user's, 2026-11-28/29, `soaks/upgrades-1` to `-3`): Normal's
levels 4, 5 and 6, the Level 4 and Level 6 bots, 100 seeds a cell, the same seeds in every cell;
cleared as a share of the tries past their first round, and each upgrade's gain over none averaged
over the six cells (about ±3 points):

| Upgrade tried                                       | Gain               |
| --------------------------------------------------- | ------------------ |
| Shots 25 % faster                                   | +11.7              |
| Shots 40 % faster — **taken**                       | +15.3              |
| Shots 50 % faster                                   | +18.5              |
| First hit counts 2 — **taken**                      | +17.2              |
| +2, +3, +4 opening cannons, counted in the wave     | +9.8, +10.0, +10.2 |
| +2, +3 opening cannons, not counted                 | +12.7, +12.2       |
| +1 at every placement, the opening's too            | +9.5               |
| +2 opening and +1 every later placement — **taken** | +14.0              |

The base, with no upgrade, cleared 35 / 65 % of level 4 (L4 / L6), 15 / 59 % of level 5, 3 / 21
% of level 6. More guns pay little whatever their number: what decides these levels is holding the
walls, and a gun outside a breached wall is inert (in round 6 of level 5, 2.4 of the Level 6 bot's
10.2 guns were active). The bots' misses do not grow with flight time as a person's do, so they
rate faster shots low; 40 % rather than 50 % for that reason, so that it is not the strongest card
in people's hands.

**Special tower** (CA17, built 2026-11-29): one card among the rest. Taken, it opens a **choice of
three special towers** of different kinds, drawn at random from the campaign's seed, the stage and
the player — one at cost 2, one at cost 3, the third at cost 2 or 3 by a coin flip
(`docs/SPECIAL_TOWERS.md` §2.1's variants, at versus play's levers but where the campaign sets its
own, `upgrades.tower.variants`, laid over them as a level's ruleset is made so that versus play's
balance is never touched) — saved as the cards are. The
tower chosen is that player's for the campaign (`carry.towers`); **no player takes the card twice**.
Unlike versus play, a tower may be bought **from each level's first round** (its opening cannon
placement), **one cannon cheaper there** (`upgrades.tower.discount`; two made a cost-2 tower free
and doubled Big Bertha's gain, the measurements below); otherwise versus play's rules: once a round,
three standing at most, inert outside sealed ground, scoring as the cannons it cost. **Ten
towers**: the Frost Cannon and the Lullaby Tower are never offered (`upgrades.tower.kinds`) — the
Lullaby disturbs a rival's guns in versus play but found no place against a fleet (the user's,
2026-11-29, below). The Ring of Fire and the Haunted Tower, versus play's trials, joined on
2026-12-11 (the user's), measured below.
A level's ruleset switches `specials` on where anyone brings a tower, and `createMatch` gives each
player the one their upgrades name. How each works against the fleet (the user's, 2026-11-28/29):

- **Big Bertha**: a hit for each tile of her cross whose middle lies on a ship (its footprint grown
  by half a tile, as every hit) — at most three on one ship, and two ships at once — and every
  grunt under it. Not capped (the user's: a full hit is hard to time). The cost-3 Bertha's tiles
  count two hits each (`fleetHitsPerTile`, the user's, 2026-11-29: the first sweep had her below
  the cost-2 one). The cost-2 Bertha's middle tile counts two hits, the rest one
  (`fleetCentreHits`), and she flies at 0.85 of a cannon's flight, as the cost-3 one does (the
  user's, 2026-12-04: she stood below every stat upgrade, below).
- **Biggest Bertha**: every ship any tile of her blast reaches sinks outright, its sink points
  to her owner, and every grunt in it dies. Her flight is 5 s in the campaign, versus play's 10 s
  (the user's, 2026-11-29): at 10 s she cost a level more often than she saved one in the first
  sweep, the ships long gone from where she was aimed.
- **Lightning Tower**: the tile clicked struck on the instant — the ship or grunt there — then its
  `jumps` jumps, each to a ship or grunt within `jumpRadius` of the last strike, drawn at random
  among those not struck by this bolt, a hit each. By its `missChance`, 0.3 in the campaign (the
  user's, 2026-11-29: with none it was the strongest upgrade, +22 and +25 points of levels cleared;
  0.4 put it at +15 and +18, and 0.3 kept, at +18 and +19, since it may be very good), or with none in reach, a jump strikes a tile at random there instead —
  whatever stands on it struck all the same — and the chain goes on from it, as versus play's does.
- **Laser Tower**: the beam pierces its first `pierce` ships and grunts on the line, a hit each, a
  ship once however many of its tiles the line crosses; the team's own walls it passes.
- **Subwoofer**: each lane ends at the first ship or grunt it meets, a hit; two lanes on one ship
  are two hits. The team's walls it passes.
- **Drone Tower**: its missiles go for ships and grunts within `radius` of its owner's last shot,
  drawn at random, never a ship one of its missiles already follows. A missile **homes** (the
  user's, 2026-11-29): it strikes its ship wherever it has sailed, if still afloat (`Shot.homing`);
  a grunt is struck on its tile. Its missiles fly at an ordinary shot's speed in the campaign
  (`flightFactor` 1, versus play's 1.6; the user's, 2026-11-29: at 1.6 it gained almost nothing).
  With no fresh target in reach a missile follows a ship one already follows, so long as those
  following it will not sink it (`hitsToSink`; the user's, 2026-11-29): the cost-3 drone's extra
  missiles otherwise waited, the few ships within its 4 tiles each followed already. A grunt is
  never shot at twice.
- **Architect**: after each battle, as in versus play, it rebuilds its owner's walls lost within its
  reach — in the campaign the walls ships' shots and grunts' blows broke, which are noted for it as
  players' shots are (`noteLostWall`) — thaws the ice in that reach, and kills the grunts there for
  its owner's points.
- **Fortified Tower**: as in versus play: stone, which no shot or blow clears. **The fleet aims at
  it as at wall** (the user's, 2026-12-01): its stone counts as a wall tile and as a wall
  neighbour in the fleet's aim (§5.5), and a shot landing on it is lost, as a grunt's blow on it is
  — so it draws fire from the rest of the ring, as it draws strikes in versus play. Before, the aim
  passed it by, and it was the weakest tower (+7.2 at cost 2, +4.2 at cost 3). Each of its tiles
  is aimed at once a battle (`fleet.aim.stoneOncePerBattle`, on), a shot on it counting it struck. Grunts already met it as wall: they slide along it and their blow on it
  falls on nothing. Its cost-3 variant, 3 × 3, may find no room in the opening ring beside the
  castle; then it waits for a later round.
- **Ring of Fire** (the user's, 2026-12-11): lit as in versus play, round the tile clicked, the
  fire running round both ways from the place nearest the tower. Every place of the ring is
  doomed: as the fire reaches it, a ship there takes **`fleetHitsPerTile` hits (2)**, no more than it
  needs to sink, and a grunt there dies, one hit — **`burns` hits in all (6 at cost 2, 8 at
  cost 3)**, a ring's count kept as it burns (`FireRing.hitsLeft`). A ship the ring runs through
  at several tiles is struck at each. The team's walls on it stand.
- **Haunted Tower** (the user's, 2026-12-11): its shot hits as a cannon's — cost 3's line of three
  a hit for each tile on a ship, as Big Bertha's cross — and **every shot leaves a ghost where it
  lands**, hit or miss, after the battle too. A ghost's clock counts **5 s of combat**
  (`fleetDelayMs`), running in combat only; when it runs out, the ghost spends **`fleetHits` (3 at
  cost 2, 4 at cost 3)** on the ships and grunts within **`fleetRadius` (5)** of its tile, the
  nearest first — a ship taking as many as it still needs to sink, a grunt one — until they are
  spent or none is left in reach, and is gone. With none in reach it starts its clock again: a
  ghost stays from battle to battle until it strikes, or the level ends (the user's). Its strikes
  are named `ghost` with the shot's id (`Strike`).

**The Lullaby Tower was tried and dropped** (the user's, 2026-11-29): its shot hit as a cannon's and
put the ships nearest to sleep, standing still and holding fire. Passing a sleeping ship's turn to
fire to the next ship, the fleet fired as often as ever (84 shots a level against 77 with no tower)
and it lost levels (−5.5 and −9.8 at cost 2 and 3); with the turn lost, +1.2 and −1.7; with 6 s of
sleep and a ship more lulled, +7.8 and +3.3, the cost-3 one still below the cost-2. The fleet fires
every 0.73 s, so a lullaby costs it a few shots of some eighty a level, and stops no grunt.

**The bots** buy their tower whenever the rules sell it so long as two guns stay (three in versus
play: in the campaign guns count for less than the walls, §10's sweeps), and aim an impact tower
where it does most (`FleetAim.towerTarget`): Big Bertha's tiles on ships, the Biggest Bertha's
ships and grunts as they will stand when she lands, a bolt's targets in reach of its jumps, a beam's
or a wave's targets on its line; a bolt and a beam need no lead, a wave a little. A Ring of Fire
is aimed beside its targets, never on them — every tile within its radius of a ship or grunt a
candidate centre, scored by the hits its ring would deal as they stand now, `burns` at most; a
Haunted Tower as a shot, its line's tiles beside it half each, and half its ghost's hits where
anything is in reach. The Drone Tower, the Architect and the Fortified Tower fire as any gun.

**How the towers were set** (the user's, 2026-11-29, `soaks/towers-1` to `-3`): as the stat
upgrades were, Normal's levels 4–6, the Level 4 and Level 6 bots, 100 seeds a cell, each tower's
gain over no upgrade in points of levels cleared (about ±3), at a discount of one cannon:

| Tower           | Cost 2 | Cost 3 | Measured with                                                 |
| --------------- | ------ | ------ | ------------------------------------------------------------- |
| Lightning Tower | +18.2  | +19.2  | a miss chance of 0.3 (none: +22.3, +25.2; 0.4: +15.2, +17.5)  |
| Laser Tower     | +19.3  | +18.3  | versus play's levers                                          |
| Architect       | +17.3  | +18.8  | versus play's levers                                          |
| Big Bertha      | +10.3  | +16.7  | two hits a tile at cost 3 (one: +6.5)                         |
| Biggest Bertha  | +14.3  | +12.0  | a 5 s flight (10 s: −2.5, −3.8)                               |
| Drone Tower     | +12.7  | +13.5  | missiles at a shot's speed, doubling up (neither: +3.0, +1.2) |
| Fortified Tower | +13.2  | +12.8  | versus play's levers                                          |
| Subwoofer       | +8.2   | +13.7  | versus play's levers                                          |

Against the stat upgrades' +14.0 to +17.2 they stood close, the Lightning and the Laser a little
above, the cost-2 Subwoofer and Big Bertha below; the cheap one of a pair is the weaker. A discount
of two at the opening, tried on four: Laser 2 +23.2, Architect 3 +21.3, Big Bertha 2 +20.5,
Subwoofer 3 +14.5 — a cost-2 tower free at the opening, too much (the user's: one for all).

**Measured again** (2026-12-01, `soaks/candidates-1`, the user's: for a fair comparison with
CA18's upgrades, §10.1): the same cells, on the bots' aim as fitted to people (CA12, 2026-11-30),
beside the base and every other upgrade on the same seeds. The towers now stand **above** the stat
upgrades (+6.3 to +9.8 there), +15.2 on average:

| Tower           | Cost 2 | Cost 3 |
| --------------- | ------ | ------ |
| Laser Tower     | +23.5  | +26.5  |
| Lightning Tower | +20.3  | +25.7  |
| Drone Tower     | +16.7  | +18.2  |
| Subwoofer       | +15.0  | +17.2  |
| Architect       | +13.2  | +13.0  |
| Biggest Bertha  | +11.5  | +13.5  |
| Big Bertha      | +4.5   | +13.6  |
| Fortified Tower | +7.2   | +4.2   |

The card is worth more than its average, since its taker picks the best of three. Accepted for
now (the user's, 2026-12-01).

**The Fortified Tower aimed at** (2026-12-01, `soaks/candidates-2`, `-2-once`; the base of
`candidates-1`, its seeds): the fleet's aim picking its stone as wall, of some 100 shots a level it
took 21 at cost 2 and 46 at cost 3 (10 of them on a tile struck already that battle), and gained
**+12.0 and +26.8** — the cost-3 one beside the Laser. With each tile aimed at once a battle
(`stoneOncePerBattle`), it took 15 and 33 and gained **+11.7 and +17.2**, in the towers' band and
the dearer above the cheaper: **switched on** (the user's, 2026-12-01).

**Measured again** (2026-12-04, `soaks/rebalance-1`, the user's, after the campaign's changes):
the same cells but level 6's Level 4 bot, which cleared it 1 % of the time with any upgrade or none,
replaced by a Level 8 bot (30 % with none); every upgrade's gain over none, averaged over the six:

| Upgrade                                | Gain               |
| -------------------------------------- | ------------------ |
| Lightning Tower 3, 2                   | +28.8, +21.2       |
| Laser Tower 3, 2                       | +27.3, +24.8       |
| Fortified Tower 3, 2                   | +20.7, +12.5       |
| Drone Tower 3, 2                       | +19.5, +17.5       |
| Subwoofer 3, 2                         | +18.3, +15.3       |
| Big Bertha 3, 2                        | +14.5, +4.7        |
| Biggest Bertha 3, 2                    | +13.8, +13.2       |
| Architect 3, 2                         | +13.3, +13.3       |
| Quick shells, Icebreaker, Heavy shells | +11.3, +10.8, +8.8 |
| Ready guns, Sea mines                  | +7.3, +7.2         |

The base and the stat upgrades came out as in `candidates-1`, cell for cell: the changes since moved
nothing the bots play. The instant towers, the Lightning and the Laser, lead, needing no lead on a
moving ship; the cost-2 Big Bertha, a slow shell needing one, stood below every stat upgrade. With
her middle tile two hits and a flight of 0.85 (`soaks/rebalance-2`, the base again identical) she
gained **+9.5** (20, 65, 15, 49, 22, 36 %), among the stat upgrades and below her cost-3 one:
**kept** (the user's, 2026-12-04). The Lightning and the Laser are still being weighed.

**Measured again** (2026-12-11, `soaks/campaign-trials`, the user's, for the Ring of Fire and the
Haunted Tower): the same cells and seeds. **The base had moved**: the ships' aim no longer sends
most of its fire at the castle furthest left (16f5d1de, 2026-12-05), and level 4 with the Level 4
bot was cleared 27 % of the time, not 15 % — so every upgrade was measured again (27, 83, 10, 49,
1, 10 % with none):

| Upgrade                                           | Gain                       |
| ------------------------------------------------- | -------------------------- |
| Lightning Tower 3, 2                              | +32.2, +23.5               |
| **Haunted Tower 3, 2** (chosen, below)            | **+29.5, +24.3**           |
| **Ring of Fire 3, 2** (chosen, below)             | **+28.3, +24.2**           |
| Drone Tower 3, 2                                  | +26.0, +21.5               |
| Laser Tower 3, 2                                  | +25.7, +25.5               |
| Fortified Tower 3, 2                              | +25.2, +15.8               |
| Subwoofer 3, 2                                    | +21.0, +17.3               |
| Biggest Bertha 3, 2                               | +19.2, +15.0               |
| Big Bertha 3, 2                                   | +18.3, +16.2               |
| Architect 3, 2                                    | +16.0, +15.5               |
| Quick shells, Sea mines, Heavy shells, Icebreaker | +14.3, +12.5, +12.0, +10.8 |
| Ready guns                                        | +6.2                       |

**The Ring of Fire** came in at +13.2 and +13.8 with a hit a tile and versus play's burns (4,
5.5) — the cost 3 no better than the cost 2, every ring spending its burns (4.3 hits a ring). Two
hits a tile (the user's) made +15.5 and +14.7 (`soaks/campaign-ring2`); with burns 6 and 8 as well,
**+28.3 and +24.2** (`soaks/campaign-ring-burns`): **kept** (the user's, 2026-12-11). A level with
it takes fewer rounds (6.8 against 8.3 at level 4, Level 4 bot).

**The Haunted Tower** came in at +4.2 and **−6.0** with a ghost of 1 and 2 hits within 3 tiles
that faded at the battle's end: of the ghosts left at level 5, 61 % faded before their 5 s came —
only a shot landing in a battle's first half could ever strike — and a fifth of the shots landed
after the battle and left none. Ghosts that **stay from battle to battle** and try again (the
user's) made +16.0 and +1.5 (`soaks/campaign-haunted`). For the cost 2, one lever at a time (all at
the base above): 2 hits +10.8, a 3 s clock +6.8, a radius of 5 +6.0, the hits on the 2 nearest
targets each +4.3; 2 hits within 5 +14.0, and with a 3 s clock too +14.8 (`soaks/campaign-h2-*`);
the cost 3 with 3 hits within 5, +21.7. The ghost's hits on the nearest target alone were wasted on
a nearly sunk ship or a grunt; **shared out, the nearest first, a ship taking only what it needs**
(the user's), **3 hits at cost 2 and 4 at cost 3 within 5 tiles** made **+24.3 and +29.5**
(`soaks/campaign-haunted-shared`): **kept** (the user's, 2026-12-11), both towers beside the
Laser and below the cost-3 Lightning.

### 10.1 CA18's upgrades: Sea mines and the Icebreaker

Four candidates were chosen by the user on 2026-11-30 from a brainstorm, the designs theirs —
Sea mines, the Spyglass (built as the Crow's nest), Crushing walls and the Repair kit — settled with
them, built and measured on 2026-12-01 (below). **Kept** (the user's, 2026-12-01): **Sea mines**,
and Crushing walls on ice alone as **the Icebreaker**; both join the offer, which grows to three
cards (§10). **Dropped**: the Crow's nest (useful, but much visual noise) and the Repair kit (too
situational, where the other upgrades help all the time or answer the hardest moments); their code
went. The Crow's nest's **health pips** stay, for everyone (§14.2). Each is the taking player's own,
as every upgrade is: their shots, their pieces.

- **Sea mines**: a shell of the player's from an ordinary gun (no tower's) that lands in open sea
  with no ship in its reach **stays there as a mine** (`campaign/mines.ts`). A mine strikes the
  first ship, lowest id, whose footprint grown by half a tile reaches it — a shell's reach, so a
  mine and a shell agree — checked every tick, oldest mine first, a ship arriving onto one
  included; the hit is the layer's, as their shell's: Heavy shells' first hit, the hit's and the
  sink's points. **One mine a tile** (the user's): a shell landing on a mined tile lays its mine on
  the first free sea neighbour, north, east, south, west, and with all four mined it is lost.
  **Mines last the level** (`upgrades.seaMines.battles` 0, the user's: one battle seemed too
  weak), cleared as a build phase opens once their battles are over. **At most 30 a player**
  (`upgrades.seaMines.maxPerPlayer`, the user's: a bound on what the styles draw), a new one
  clearing the player's oldest; measured again with it, +7.5 against +8.0 without (`candidates-2`,
  within the noise: of 62 laid a level, 40 struck). Everyone sees them, ringed in
  the layer's colour; the fleet takes no notice. In the state, hashed only where any lies, and in
  the snapshot (protocol 47). The card's hint tells a person to fire ahead of a ship.
  A bot with mines **lays them on purpose** (`ai.aim.laysMines`): a shot at a ship it would miss
  goes two tiles further along the ship's run than where it would meet it, so the ship sails onto
  it, rather than behind the ship as people's misses fall. Off, its misses become mines only by
  chance. **Drawn as the style's own cannonball** (the user's, 2026-12-01): each mine is handed to
  every style as a shot at rest — no owner, so no player's marks, halfway through a flight from its
  tile to its tile, so no arc — at 0.6 of a cannon's size (`drawScale`, which `shotScale` honours
  in every style) and bobbing 0.06 of a tile every 2.4 s on its own beat (`art.campaign.mine`; none
  with reduced motion), so no style needs drawing of its own; a thin ring in its layer's colour
  round it (`render/seaMarks.ts`) tells whose it is.
- **Icebreaker** (Crushing walls on ice alone, the user's: with grunts too strong): the player's
  pieces may go **on ice**, which thaws under them and takes the wall. Grunts still refuse a piece.
  A bot with it plans over ice (`coverage.ts`, `building.ts`).

What was tried and dropped, for the record:

- **Crow's nest**: its owner saw each ship's run to its end, the hits each still needed from their
  shells as pips, and for every ship within 6 tiles of the cursor where to click (`leadOnShip`, the
  bots' own lead, which stays in the sim for them). Estimated by bots leading far better with it
  (80 to 100 %, the user's guess at what people gain).
- **Crushing walls on grunts too**: a grunt under a piece died for the placer's points.
- **Repair kit**: while none of the player's guns worked (the user's, in place of the main castle's
  seal, clunky in co-op with castles grunts take), each piece dealt was a single, domino, three in a
  line or corner, from the player's own stream, fixed as dealt, the regular schedule resuming where
  it stopped. `campaign.pieces.repairDeck`, the switch for everyone (§7.4), stays in reserve: its
  use under some circumstances is still debated.

**How they measured** (2026-12-01, `soaks/candidates-1`): as CA16's were — Normal's levels 4–6,
the Level 4 and Level 6 bots, 100 seeds a cell, the same seeds in every cell, cleared as a share of
the tries past their first round — with the base and the stat upgrades run again beside them, since
the bots' aim at ships was fitted to people after CA16's sweeps (CA12, 2026-11-30):

| Level, bot | None | Quick shells | Heavy shells | Ready guns | Sea mines | Crow's nest | Crushing walls | Repair kit |
| ---------- | ---- | ------------ | ------------ | ---------- | --------- | ----------- | -------------- | ---------- |
| 4, Level 4 | 16 % | 23 %         | 24 %         | 18 %       | 33 %      | 41 %        | 74 %           | 21 %       |
| 4, Level 6 | 56 % | 68 %         | 63 %         | 62 %       | 71 %      | 74 %        | 91 %           | 82 %       |
| 5, Level 4 | 4 %  | 13 %         | 8 %          | 9 %        | 12 %      | 26 %        | 75 %           | 7 %        |
| 5, Level 6 | 35 % | 53 %         | 54 %         | 55 %       | 42 %      | 58 %        | 97 %           | 61 %       |
| 6, Level 4 | 1 %  | 3 %          | 1 %          | 0 %        | 2 %       | 5 %         | 52 %           | 0 %        |
| 6, Level 6 | 9 %  | 20 %         | 20 %         | 15 %       | 9 %       | 20 %        | 66 %           | 24 %       |
| **Gain**   |      | **+9.8**     | **+8.2**     | **+6.3**   | **+8.0**  | **+17.2**   | **+55.7**      | **+12.3**  |

The gain is the average over the six cells, in points of levels cleared (about ±3).

- **Sea mines**, +8.0 laid on purpose, **+5.7** with the bots' misses only
  (`soaks/candidates-1-passive`, `--ai-set aim.laysMines=false`): of some 40 to 90 mines a level,
  55 to 72 % strike a ship (46 to 68 % passive), and the bots' hits on ships rise by a sixth to a half — yet the levels
  are cleared little more often. Ships sink sooner, but walls decide these levels (§10's note on
  guns), and the fleet's shots come from the ships afloat, which mines thin only slowly.
- **Crow's nest**, +17.2 as estimated: the highest after Crushing walls, Level 4 most of all (+14 on
  level 5), as a bot that leads its shots right far more often. A guess at what people gain, not a
  measurement; dropped for its noise all the same.
- **Crushing walls**, **+55.7**: far ahead of everything, as expected (§10.1 above), 52 to 97 % of
  every cell cleared. A Level 4 bot crushes 37 to 48 grunts a level, more than it shoots and walls
  in together, and the grunts take fewer castles. Its halves alone (`crushing@grunts`,
  `crushing@ice`): **grunts only +44.8** (73, 92, 57, 88, 28, 52 %), **ice only +9.5** (19, 59, 17,
  67, 2, 14 %) — the grunts are nearly all of it; ice alone stands with the stat upgrades, and was
  kept as the Icebreaker.
- **Repair kit**, +12.3, all of it the Level 6 bot's (+22 on average against Level 4's +3): a bot
  that keeps its guns in sealed ground most of the time is dealt the kit only after a breach, and
  then patches it; Level 4, more often with no gun working, is presumably dealt the small pieces
  for whole build phases and builds too slowly with them (not counted: the level table had no
  column for the kit's pieces). Dropped as situational.

### 10.2 Minor upgrades

(The user's design, 2026-12-21.) A level that brought no upgrade felt unsatisfying, but more of the
major cards would break the balance — and the campaign is hard, so it may grow a little easier, not
much. So every level cleared that brings no major offer brings a **minor** one: small, simple
boosts that **add up**, the same card taken as often as it is chosen.

- **When** (`difficulties.*.minorUpgradesAfter`, never sharing a stage with `upgradesAfter`):
  **Easy after the 2nd and 4th level**, **Normal and Veteran after the 1st, 3rd and 5th**,
  **Legend after the 1st, 2nd, 4th and 5th** (the user's: Legend is extremely hard, a few minor
  ones do not change that, and it keeps its one major card). The final battle brings nothing.
- **The offer**: three cards of different kinds (`upgrades.minor.offered`), drawn from all of
  them (`upgrades.minor.kinds`) from the campaign's seed, the offer and the player
  (`campaign-minor:<index>:<player>`, `drawMinorOffer`), so a save resumed offers the same. Every
  kind stays on offer however often it was taken; no stack is capped (the user's: only where
  absolutely needed). Titled apart ("Choose a minor upgrade"); on the graph a smaller badge, a diamond rather
  than a star, with no label under it, its tip enough (the user's, 2026-12-21).
- **Each player their own**, as every upgrade. A player's `carry.upgrades` holds one entry a copy,
  in the order taken, major and minor alike, so the n-th card taken is the n-th offer's
  (`offerStages`, which the graph reads). The pills under an offer show a kind once, with its
  count.
- **Fully rigged** (the achievement) still asks for the six major cards (`MAJOR_UPGRADE_KINDS`);
  minor ones set no bit of `upgrades_taken`.

| Card           | One copy                                                                                                  | Lever, a copy                     |
| -------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Battered hulls | One ship of every wave arrives at **half its hits**, rounded down, its pips showing it                    | `minor.weakHull` (1)              |
| Sharpshooter   | As a battle opens, **one grunt on land is struck down**, drawn among them all; then it **rests a battle** | `minor.fewerGrunts` (1)           |
| Sturdy masonry | The fleet's **first shot each battle on the team's walls is lost**: no wall cleared, no ice left          | `minor.sturdyMasonry` (1)         |
| Fine powder    | The player's shots fly **10 % faster**, on top of Quick shells' 40 %                                      | `minor.steadyPowder` (0.1)        |
| Lookouts       | Each level's **first wave is one ship smaller**, the ship left in the pool for later                      | `minor.lookouts` (1)              |
| Spare gun      | **One cannon more** at each level's opening, not counted in the wave, counted against the threat          | `minor.spareGun` (1)              |
| Mason's chisel | The player's **first piece of every build phase is a single block**, their own queue alone                | `minor.chisel` (1), `chiselPiece` |

How each works, and why so (the user's, 2026-12-21):

Code and config name them by their working names: `weakHull`, `fewerGrunts`, `steadyPowder`.

- **Battered hulls**: each arrival from the wave is weak with the chance of those still owed among the
  ships still to come (`arrivesWeak`, stream `campaign-hull:<ship>`), so they fall anywhere in the
  wave and never more than owed; the count owed is `hullsLeft`, set as each wave is drawn. A ship
  is marked `weak` rather than given hits, which would have cancelled Heavy shells' first hit on
  it: it takes **half its kind's hits, rounded down** (`shipToughness`, never below one) — a
  transport of three at one, a frost ship of six at three (the user's, 2026-12-21). It began as
  one hit short, measured weak (below). A team's copies add up, and a team's waves grow with
  its players as its copies can.
- **Sharpshooter** (Fewer soldiers until named): the user's form, every grunt landing and one struck down as the battle opens
  with the puff of a grunt shot, so it is seen. **Any grunt, not only one about to strike** (the
  user's: that would be too strong; any grunt removed still helps against their growing numbers).
  Nobody's kill (`player` −1, `how` `culled`): no points, no achievement. **A copy that struck
  rests the next battle; one that found no grunt stays ready** and tries again (the user's,
  2026-12-21, after it measured far above the rest): `cullsResting`, the copies that struck as the
  last battle opened.
- **Sturdy masonry**: counted by `wardsLeft`, set as each battle opens; a shot on the team's wall
  while any is left is lost whole, a frost ship's ice too (the user's), with a puff of dust where
  it glanced off (`warded` on `fleet_landed`). A shot off the walls spends none. The rebuilding
  variant (a lost tile rebuilt after the battle) was dropped as harder to explain (the user's).
- **Fine powder** and **Spare gun** are Quick shells' and Ready guns' levers, added to
  (`shotSpeed`, `openingCannons`); a spare gun counts against the threat as every cannon does (the
  user's).
- **Lookouts**: the level's first wave less the team's copies, never below none.
- **Mason's chisel** (the user's rework of a small piece added to the bag): the player's first
  places of every build phase are the single block (`dealtPieceId`), a teammate's queue as it was —
  personal, since one for the team would be hard to balance in co-op. The queue is not shown, so
  the singles come first, where they are expected; the player has the phase's start to find the
  gap that needs one. One-cell pieces stop being dealt after the early rounds (§7.4: a level deals
  from the size schedule's third round, sizes 2–4, then 3–5), so a one-tile gap with no free
  neighbour could otherwise never be filled.

Weighed and set aside (the user's, 2026-12-21): **Thaw** (one ice tile thawed as a build phase
opens: nothing to thaw before level 3 on Normal, and redundant beside the Icebreaker), **Late
frost** (the frost ships' countdown a round longer: stacks oddly in co-op and needs much
explaining), **Shrapnel** (a shot on a grunt killing its neighbours: the Sharpshooter with extra
steps), **War chest** (more points: nobody cares), the Wide shot, the Spotter and the Mason
(redundant or not worth it), slower grunts, slower fleet fire and a thicker opening ring.

In the state, the snapshot and the hash only where anyone holds them (`minorCounters`; a ship's
`weak` only where true), so every level without them keeps its fingerprints (protocol 68): the
sweeps' base came out cell for cell as `soaks/campaign-trials`' did.

**How they measured** (2026-12-21, `soaks/minor-1`, `-2`): as the major cards were — Normal's
levels 4–6, the Level 4 and 6 bots (level 6: Level 6 and 8), 100 seeds a cell, the same seeds in
every cell — each at **three copies** (`weakHull@3`, `steadyPowder@0.3`: one copy is near the
noise of about ±3), and the strongest at one. The target was some +2 to +4 points a copy, three
copies below a stat upgrade (+6 to +14). Gains over none, in points of levels cleared:

| Card                            | One copy | Three copies | Note                                                                                                                        |
| ------------------------------- | -------- | ------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Battered hulls (half the hits)  | +5.5     | +7.5         | one hit short at first: +3.8 at three copies, too weak                                                                      |
| Sharpshooter (resting a battle) | +2.8     | +11.2        | striking every battle at first: **+5.7 and +19.0**, too strong                                                              |
| Sturdy masonry                  | +4.0     | +11.5        |                                                                                                                             |
| Fine powder                     |          | +12.7        |                                                                                                                             |
| Mason's chisel                  |          | +9.8         |                                                                                                                             |
| Spare gun                       |          | +8.0         |                                                                                                                             |
| Lookouts                        |          | +5.5         | 0 to +5 on most cells, but +34 on level 3 with the Level 4 bot: it eases the opening and nothing more, kept so (the user's) |

On level 3 with the Level 4 bot (40 % with none), every card at three copies gained +10 to +41 in the first sweep.
Stacked three deep all at once, the Level 6 bot sank 28 of 30 transports on level 4 and no grunt
landed: strength, not a fault, each alone letting them land as before.

## 11. Points

Per player, summed for the team, × the difficulty's multiplier:

- **Each round**, banked at the resolution while the team holds a castle: ground (1 per team
  territory tile, **shared equally** among all the players, rounded down) and guns (5 per own
  working gun after the resolution), a player holding no castle of their own included.
- **Hits**: 10 per hit on a ship; on sinking, 20 (raider), 40 (transport), 60 (frost ship), to the
  player whose shot sank it.
- **Grunts**: 10 each, shot or walled in.
- **Level cleared**: 250 × the level's number, to every player; the final battle 2000.
- No points for walls (there are no opponents' walls).

## 12. Saving progress

A save per campaign in localStorage, `bollfort.campaign.<id>`, as tournaments are
(`client/src/tournamentSaves.ts` as the model; the package `packages/campaign` holding the schema,
as `packages/tournament` does):

```ts
const CampaignSaveSchema = z.strictObject({
  version: z.literal(3),
  id: z.string(),
  createdAt: z.number(),
  playedAt: z.number(),
  difficulty: z.enum(['easier', 'normal', 'veteran', 'harder']),
  seed: z.number().int(), // the campaign's; each level's seed derives from it
  players: z
    .array(z.strictObject({ name: z.string() }))
    .min(1)
    .max(3),
  level: z.number().int(), // the next level to play, 0-based
  carry: z.strictObject({
    scores: z.array(z.number().int()),
    roundsPlayed: z.number().int(),
    continuesUsed: z.number().int(),
    upgrades: z.array(z.array(UpgradeKind)), // each player's, in the order taken (§10)
  }),
  offers: z.array(z.array(UpgradeKind).nullable()), // each player's offer not yet chosen from
  history: z.array(
    z.strictObject({
      level: z.number().int(),
      shape: z.string(),
      rounds: z.number().int(),
      points: z.array(z.number().int()),
      result: z.enum(['cleared', 'lost']),
    }),
  ),
  defeated: z.boolean(), // the last level was lost and is not yet played again
  finished: z.boolean(), // won, or over: kept as the campaign's record
});
```

- **Saved** after every level, cleared or lost, and when a campaign is started. Never mid-level: a
  level left is replayed from its start (`carry` is the level's start).
- `parseSave` tells another version from a damage, as the tournament's does.
- **The menu** (the user's, 2026-12-02): **New campaign** and **Resume campaign** under the
  tournaments' New and Resume, in one grid with them so they line up, Resume only while one is
  running; then a podium for the leaderboards. Its rules are How to play's Campaign tab and the new
  campaign's screen; the menu's "?" for them was dropped. `?campaign=menu`, `=resume` and `=board`
  open each.
- **Resume** lists the running campaigns, filtered by their number of players where they differ;
  a co-op save is the **host's**, resumed by the host opening a room with it; any people may take
  the seats (names in the save are labels).
- Level seeds: from the campaign's seed and the stage, `campaign-level:<stage>`, so a level played
  again after a defeat is the same map (the user's, 2026-11-26).
- A **finished** campaign — won, or out of continues — goes on a **leaderboard** (the user's,
  2026-12-02): one for each difficulty and number of players, a co-op team's points being its
  members' together; the best `campaign.boardSize` (10) of each are kept, by points, the earlier
  first on equal points, lost runs as well as won. One placing below that is deleted as it is
  written (`writeCampaign`), so there is no Delete for a finished campaign; those finished before
  there were boards are sorted onto them as the boards first open. A campaign's end says where it
  placed and leads on to its board; each entry opens on its end. On this computer only.

## 13. Online co-op

- **Rooms**: the `create` message gains `mode: 'campaign'` and the campaign's start (difficulty,
  players 1–3, or a save's carry-over and level). `RoomManager.create`, `Room` and `MatchRunner`
  get a campaign branch: **no bots** fill seats (a campaign room starts only with its seats taken,
  or the host lowers the count); the match is created from the level's ruleset; at the level's end
  the room stays open on the summary, and the host's **Next level** (or **Continue**) starts the next
  match in the same room with the carry-over the host's client sends (validated by schema and
  bounds: a co-op host cheating only cheats their own team).
- **Local**: one player runs it in `LocalMatch`, which needs a campaign path for the terrain
  (today it always uses `defaultTerrainConfig`) and no bot table.
- **A dropped player**: their seat stays theirs; while away their cannon phase is auto-finished
  (`autoFinishCannonPhase`), their guns stand silent, teammates may build for them. They may
  rejoin; a campaign never gives the seat to a bot.
- **A seat left between levels** (the co-op session, 2026-12-05, the user's): a teammate's seat is
  held for them until the host frees it (**Free the seat** on its card, which turns nobody away),
  in the room's lobby, on a level's summary and into the next level's lobby alike — no longer the
  versus lobby's ten seconds, after which the room, its seats all taken, had not been in Find a
  game and the menu had had no way back. The menu offers **Back to the room** while a teammate
  holds a seat (`campaignSeat.ts`; under Steam the kept match's button, `steam/backToMatch.ts`,
  without the prompt for a running match). **The host leaving ends the room** for everyone, after
  the versus lobby's hold for a blip: the campaign is the host's save, and a teammate made host
  had gone on writing it into their own saves. Mid-level the host's seat is held as anyone's, and
  the room ends as the level does if they are still away.
- **Colours** (the user's, 2026-11-29; protocol 45): each person chooses their colour, a slot of
  the players' palette with its shape (`art.players`, `art.playerShapes`), **where a level is set,
  solo or co-op alike** (the user's, 2026-11-30: it had been in the campaign menu for a solo run
  only) — a solo level's intro under "You", a co-op room's seats — **each seat's its own** (a colour
  another seat holds dimmed, hatched and named, and refused by the server; a person joining gets the
  lowest free). The last chosen
  is remembered on the computer (`bollfort.colour`) and asked for on coming into a room where it
  is free. In the level, **guns, shots and the HUD in each player's colour**; the team's walls,
  castles and ground in the **first player's**, on every screen — the shared island is drawn in
  the first player's slot by every style, and drawing it in each viewer's own colour would have
  meant separating the guns' colour from the island's in all of them (the user's choice).
- **Protocol**: `PROTOCOL_VERSION` 38 → 39; the snapshot gains an optional `campaign` object (fleet,
  grunts, ice, the level's counters), present only in campaign matches; `players` may be 1 when
  the ruleset has a campaign section (schema refine). **Recordings**: the header's ruleset carries
  the campaign section; bump `RECORDING_FORMAT` only if the header's shape changes; a recording
  replays one level.

## 14. What it looks like

### 14.1 Screens

- **Menu**: a **Campaign** button beside Play and the tournament's, opening the campaign screen:
  New campaign (difficulty as four cards, Solo or Co-op room),
  Resume (the saves: difficulty, level, score, date; Delete).
  **Polished for the team release** (the user's, 2026-11-30): the choices as tiles of one size
  whether chosen or not — the chosen shown by its edge, a tint and a tick, no longer by the main
  button's lettering, which made it grow — each difficulty with its rank in pips and its facts from
  the config (continues, upgrades, points, where it starts), each player count with its people.
  Upgrades and towers as cards in equal columns, each its icon, name and one short line; a tower's
  card its emblem and cost, and a "?" opening the tower menu's window for it (`towerInfo.ts`): the
  preview played by the rules, against walls, and the whole of what it does to the fleet.
  **The other screens in the same dress** (the user's, 2026-11-30): a level's intro and a co-op
  room as a title over pills (the map's shape, the difficulty, continues, score), the path, the
  upgrades as pills, then the map beside the fleet (each kind on a ship under its sail) and the
  seats, the way on at the foot — every state fitting a Steam Deck's 1280 × 800 without scrolling,
  the room's three seats and its "cleared" banner the tallest (742 px of 750). In a room an upgrade
  to choose is shown first on the solo's own screen, centred (the user's, 2026-12-05: it had taken
  the map's place), the room after it, its seats saying who is still choosing. A level lost, the campaign over and the campaign won share one
  layout: an emblem (a broken shield, a trophy), the title, a line, pills of what the run came to —
  won, the total large — and the campaign's path with each level's points.
- **The campaign's graph** (the user's, 2026-11-29; `client/campaignGraph.ts`, `campaignPath` in
  the package): at the top of every level's intro and of a co-op room, the whole run as a path —
  each level a small picture of its **real map** (the seed of its stage), a check mark and its
  points once cleared (its tries where more than one), the next one ringed in gold ("Next", or "Try
  again" after a loss), those ahead dimmed, the final battle apart; and between levels, wherever the
  difficulty's `upgradesAfter` puts an offer, a gold **upgrade badge**, replaced once chosen by
  each player's upgrade in their colour (an icon per card, the tower's own emblem for the Special
  tower card; a tooltip names them). Laid out from the config and the save alone, so it follows any
  change to the levels or to where upgrades come.
- **Level intro** (§10, with the continues left and the player's upgrades), **level summary** (points by
  source and player, and a **battle report** in place of any chart — the user's, 2026-11-30: the
  threat chart of 2026-11-29 only ever fell, so it told nothing — a tile each for every kind of ship
  that came, sunk of those that came on a meter, the soldiers beaten of those that landed, the
  castles they took, and the rounds played with why the level ended; Next level),
  shown after **the enemy's retreat** (the user's, 2026-11-29): a cleared level ended at once and
  unexplained, so now a banner says why — "The enemy flees in panic!" where the threat fell under
  the line, "The enemy gives up the siege!" where the rounds held out — while every ship sails off
  the map's nearest edge and every grunt walks to the nearest water and is gone, over
  `art.campaign.retreatMs` (4 s), before the end screen. Drawn only (`client/render/retreat.ts`):
  the match is over and its state still, so no rule, hash or message changes; under reduced
  motion they fade where they stand.
- **How to play's Campaign tab** opens with **the campaign's rules** (the user's, 2026-11-29),
  first in words; since 2026-11-30 in pictures as every other page, the page of words having been a
  wall of text (the user's): the team of one to three and the six levels' path to the final, then
  the fleet's pages, the threat's line "or outlast it", continues in place of lives, and the
  upgrades' two cards. The menu's Campaign button has a "?" beside it that opens it there. **upgrade** (after some levels: the
  offer's two cards, §10), **defeat** (Play the level again when
  lost in its first round; else Continue, with the continues left; or the campaign's
  end, its total and levels, once none is left), **victory** (the campaign's total, levels with their
  points; back to menu). Finished campaigns are listed apart in the menu, opened with View. In the menus' frame, as the
  tournament's screens are.
- **HUD in the match**: the level and round (no lives: a level has none, §9); the fleet's strength as a bar
  falling towards the level's threshold (a mark where it clears), with ship icons for the pool
  left by kind; each player's score; banners for "Ships approaching", "Transports landing",
  "Level cleared", "Frost ship sighted" (the first of a level), "A castle has fallen!", as phase
  banners are.

### 14.2 Ships: one design, three kinds

- **One drawing**: a hull seen from above at an angle, a deck, one or two masts with square sails
  and a pennant, a wake behind it while sailing, a small gun flash and smoke when it fires.
  Drawn once per tile size as a stamp (`StampBook`), turned to eight headings, so it costs nothing
  to place.
- **The kinds by size and sail colour, the same in every style** (`art.default.json`,
  `campaign.shipColours`, never a style's palette):
  - **Raider**: the base size (2 × 2 tiles), **white** sails;
  - **Transport**: 110% long and wider in the beam, **yellow** (ochre) sails, figures on deck;
  - **Frost ship**: 120%, **icy blue** sails, a cold glow at the bow.
  - The hull's own colour may follow the style; sails and pennant never do.
- **Hit**: a splinter burst and a smoke puff; damage marks on the sails by hits taken.
- **Health**: pips over each ship, one for each hit it still takes to sink, the same for every
  player and every difficulty (the user's, 2026-12-01, from the dropped Crow's nest, §10.1): a
  ship nearly gone shows at a glance, and so does the fleet's growing toughness through the
  campaign. A Heavy shell's first hit takes two at once. One layer over both looks
  (`render/seaMarks.ts`), the same in every style.
- **Sinking**: it lists, sinks, a ring of foam and debris.
- **Arriving**: fades in at the edge. **Recycled at the coast**: turns and fades out.

### 14.3 Grunts and ice

- **Grunt**: a small figure on one tile, four facings, a bob while walking, a raised club when
  smashing; one colour for all grunts in every style (dark red tunic), so a grunt reads as enemy
  anywhere. Medieval and Night: a soldier; other styles later.
- **Ice**: the Frost Cannon's own blocks (`towerMarks.ts`), nothing new (§7).

### 14.4 Styles

- **Medieval and Night first**: ships, grunts, fleet shots (the style's own cannonball), sinking
  and ice in both. Night shares Medieval's drawing with its lighting.
- **Every other style** (CA15, done): its own ships and grunts, a `FleetLook` (`render/fleets/`,
  the theme's optional `fleet`, as `drone` is), drawn by the shared layer (`render/campaignMarks.ts`)
  with its sinking, hits and wakes; the layer's plain drawing only for a style without one. The
  fleet's shots are every style's own cannonballs (`withFleetShots` in `scene.ts`).
- Cheap drawing (docs/RENDERING.md, Drawing a style cheaply): stamps for ships and grunts, particles for
  smoke, foam and embers, nothing redrawn that has not changed. Measure with `&perf=1` at three
  players on the largest map.

### 14.5 Sound

v1 reuses the existing, credited cues: a cannon's shot for a ship's, impacts and splashes, the
seal's fanfare; new cues (ship bell, grunts landing, freezing) later, each credited in
`config/audio.manifest.json` as every file must be.

## 15. Implementation

### 15.1 Configuration

- **`config/campaign.default.json`**, schema `packages/config/src/campaign.ts` (strict), added to
  `ConfigBundle` (`bundle.ts`, `defaults.ts`, `node.ts`): the campaign as a whole — difficulties,
  pools, countdowns, lives, maps per level, castles, scoring, the fleet's and grunts' timings.
- **`ruleset.campaign`** (strict, `.optional()`, `RulesetSchema`): the one level a match plays,
  built by `campaignRuleset(campaignConfig, difficulty, level, players, carry, front?)` from the
  config, so it travels in the snapshot and the recording's header. Its absence is versus.
- `RulesetSchema.players.min` 1 when a campaign section is present (a refine), else 2.
- `validateConfigBundle`: every level has a shape, castles ≥ players + 1 at every count, map sizes
  fit the shapes, pools and countdown tables cover every difficulty and level.

### 15.2 Simulation (`packages/sim/src/campaign/`)

| File         | Contents                                                                                                                                                           |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `terrain.ts` | `generateCampaignTerrain` (§3)                                                                                                                                     |
| `state.ts`   | `CampaignState`: pool, waves, ships, grunts, ice, spawn cursor, frost ship countdown, rounds in level, aim history, `nextShipId`, `nextGruntId`; its copy and hash |
| `fleet.ts`   | arrival (§5.2), runs (§5.3), aim and firing (§5.4–5.5), hits (§5.6), recycling                                                                                     |
| `grunts.ts`  | allowance, landing, reinforcement, walking, smashing (§6.2–6.4)                                                                                                    |
| `ice.ts`     | frozen tiles on frost's mechanism (§7)                                                                                                                             |
| `level.ts`   | waves, the frost ship countdown, threat, the end of a level (§8)                                                                                                   |
| `coop.ts`    | castle holders, failing, continues on a shared map (§6.1, §9)                                                                                                      |

- **Hooks**: `createMatch` (campaign terrain and state); `step()` after `resolveImpacts`:
  `advanceCampaign(state)`; `enterPhase`/`beginPendingPhase` (waves at build, runs at combat, ice
  ageing before combat); `resolveImpacts` (ship hits, grunt kills, ice on frost ship impacts);
  `resolveRound` (holders, failures, points); `checkGameOver` (level cleared or lost).
- **Shots from the fleet**: `Shot` gains an optional `ship` (the firing ship's id) with `owner` 0
  and no cannon; `strikable` accepts a fleet shot against a team wall. Versus code never makes one.
- **Determinism**: integer and fixed-point arithmetic only; RNG only by named streams; every list
  processed in id order; arrays replaced, not mutated where a rollout copies them (as `frozen`).
  **Hash**: `state.campaign` hashed only when present (`hashMatchState`, as `frozen` and `waves`),
  bumping `HASH_VERSION` only if the versus part changes (it must not).
- **Events** for the client: `ship_arrived`, `ship_fired`, `ship_hit`, `ship_sunk`,
  `ship_recycled`, `grunt_landed`, `grunt_killed`, `wall_smashed`, `fire_started`, `fire_out`,
  `level_cleared`, `level_lost`.
- **Tests**: `stateFromAscii` gains glyphs for a ship (`S`, top-left of its 2 × 2), a grunt (`g`)
  and ice (`f`); expectations as ASCII pictures for runs, aim, landing, walking and smashing. A
  campaign level replayed from its action log reproduces its hashes; a versus match's hashes are
  unchanged by the whole package (the existing determinism tests).

### 15.3 Other packages

- **`packages/campaign`**: the save schema, `campaignRuleset`, the level sequence, the upgrades' offers,
  the run's state machine (pure, testable, as `packages/tournament`).
- **Protocol**: §13. **Server**: §13. **Client**: §14, `campaignFlow.ts` (as `tournamentFlow.ts`),
  `campaignSaves.ts`, the screens, the HUD, the render layers.
- **AI**: none in campaign seats; `ai` must not break on campaign state (the rollout copies it or
  ignores it — no bot plays a campaign).
- **Analysis**: per-round statistics for campaign matches (ships arrived, sunk, recycled, shots,
  walls lost to ships and grunts, grunts landed and killed, ice tiles, failures), for balancing
  (CA12, §16).
- **Headless**: `--campaign N --difficulty D`, the versus bots with a gunner for the fleet (CA12,
  §16; the scripted defender first planned here was dropped for them).
- **Achievements**: built (2026-12-02, `docs/STEAM_ACHIEVEMENTS.md` §4.2–§4.3, AC6): eighteen of
  versus play's count in campaign levels too, the towers' read at sea, and thirteen are the
  campaign's own.
- **Locale**: every new text in `en`, `de` and `hes` (`locale.test.ts`).
- **Docs**: PLAN §11 a new item pointing here, §12's "singleplayer campaign" deferral removed;
  CLAUDE.md's Status and layout updated as packages land.

### 15.4 The code as it stands (surveyed 2026-11-25)

So a new session need not survey again; line numbers drift, the names do not.

**What stands in the way today**, all to be lifted for campaign rulesets only:

- **One player is refused**: `RulesetSchema.players.min` is `min(2)` (`config/src/ruleset.ts`),
  `createMatch` throws below `ruleset.players.min` (`sim/src/match.ts`), `SnapshotSchema.players`
  is `.min(2)` (`protocol/src/snapshot.ts`), and the protocol's `create` message takes 2–8 players.
- **One team ends the match**: `checkGameOver` (`match.ts`) ends it once one team or fewer is
  alive, so an all-human team would win at the first resolution.
- **Only players fire**: every shot needs a `cannonId` and a player `owner`; `fire()` refuses one's
  own and teammates' islands; `strikable`/`isOpponents` (`sim/src/shots.ts`) judge a wall by the
  shooter's player.
- **Rooms host only matches** (and tournament matches): the `create` message has no mode field.
- **`LocalMatch` always uses `defaultTerrainConfig`** (`client/src/localMatch.ts`).
- **One island per player**: player p owns island p + 1; placement, enclosure, rewards and scoring
  all read "the player's island" (§6.1's implementation note).

**The sim** (`packages/sim/src`):

- `MatchState` (`types.ts`): `seed`, `ruleset`, `terrainConfig`, `width`, `height`, `tick`, `round`,
  `phase`, `phaseEndTick`, `pendingPhase`, `overtime`, `players`, `teams` (`continuesRemaining`,
  `continuesAtStart`), the grids `terrain`, `islandId`, `structure`, `owner`, `territory` (all
  `Uint8Array`), `castles`, `cannons`, `shots`, `lostWalls`, `frozen`, `waves`, the id counters,
  `winners`, `draw`, `endedBy`, `events`. `Terrain` {Water, Land}; `Structure` {Empty, Wall,
  Castle, Cannon, Stone}; no rubble type (a cleared wall is Empty).
- Phases (`PHASES`): `lobby`, `castle_select`, `intermission`, `combat`, `build`, `cannon_place`,
  `game_over`; durations `ruleset.phases.*Ms` through `ticksFor`; `enterPhase`,
  `enterIntermission`, `beginPendingPhase` (the round counts up on entering combat),
  `advancePhase`; `step()` = tick++, `resolveImpacts`, `advanceWaves`, `launchDrones`,
  `advancePhase`. `tickRateHz` 30.
- Actions: `select_castle`, `fire`, `place_piece`, `place_cannon`; `applyAction` →
  `fire()` (`shots.ts`), `placePiece`/`canPlacePiece`/`cellsRefusal` (`placement.ts`, with the
  `isFrozen` refusal), `placeCannon`; the wire's `ActionSchema` in `protocol/src/messages.ts`.
- Shots: `newShot` (impact tick = base + per tile × distance, `flightTicks`), `resolveImpacts`
  (`strikeWall`, `shot_impact`, then `freezeTile` and the Lullaby's effect).
- Enclosure: `computeEnclosure`/`applyEnclosure` (`enclosure.ts`), a flood from the map border,
  8-connected, only wall-like tiles block.
- The round: `resolveRound` (`match.ts`): enclosure, failing (a campaign's team together, when it
  holds no castle; versus play's lives from the team pool, a continue's `wipeIsland`, starting
  cannons + bonus, `pieceRound = 0`), `cannonReward`, the sweep, `scoreRound`, `checkGameOver`;
  `autoFinishCannonPhase`.
- Hash: `hashMatchState` (`HASH_VERSION` 4); optional sections (`frozen`, lulled guns, `waves`,
  the drone's anchor) hashed only when non-empty — the pattern for `state.campaign`.
- RNG: `streamFor(seed, name)` (`rng.ts`). Pieces: `pieceAt(ruleset, seed, round, index)`
  (`pieces.ts`), the bands from `build.sizeSchedule`; each player dealt through `currentPieceId`
  (`placement.ts`) by `pieceRound` and `pieceIndex`.
- Frost (`frost.ts`): `Freeze {tile, share, throughOvertime, thawTick}`, `freezeTile` on impact,
  `startFreezes` as build opens, `thawExpired` each build tick, cleared at build's end; in the
  snapshot (`protocol/src/snapshot.ts`) and the bots' rollout copy (`ai/src/rollout.ts`). Drawn by
  `client/src/render/towerMarks.ts` (`drawIce`), the same in every style, one shared layer over
  both looks.
- Terrain (`terrain.ts`): `generateTerrain` → `tryGenerate` (noise, threshold to the target area,
  largest component, erosion, trim), `placeCastles` (farthest-point sampling, ring room on solid
  land), `planLayout`/`patternFor`; a 2-tile water border; no notion of sea edges.
- Autonomous controllers inside the sim, the model for the fleet: `launchDrones` (`drone.ts`) and
  `advanceWaves`, deterministic by named streams, never transmitted.
- Tests: co-located `*.test.ts` (vitest); `stateFromAscii(art, ruleset, islands?)`
  (`sim/src/testing.ts`; `.` water, `,` land, `#` wall, `@` castle, `*` cannon, island digits);
  helpers `beginMatch`, `withoutContinues`, `withoutRoundCap`, `fastRuleset`.

**Elsewhere**:

- Config: `RulesetSchema` (`config/src/ruleset.ts`, strict throughout, refines, retired keys); a
  new file joins `ConfigBundle` (`bundle.ts`), `defaults.ts`, `node.ts`; `validateConfigBundle`.
- Tournament saves, the model for campaign saves: `packages/tournament/src/save.ts`
  (`SAVE_VERSION`, `SaveSchema`, `parseSave`), stored by `client/src/tournamentSaves.ts`
  (`bollfort.tournament.` keys), resumed through `tournamentResume.ts` and `tournamentFlow.ts`
  (`playTournament`); no match state is saved.
- Server: `RoomManager.create` (`server/src/rooms.ts`), `Room` (`room.ts`: seats, `handle`,
  `start()` — bots fill seats, `dealSeats`, `applySettings`, `createMatch`, the recorder, the bots'
  slots, a `MatchRunner`), `MatchRunner.tick` (`matchRunner.ts`: bot turns, queued actions, `step`,
  a `commit` with a hash). `PROTOCOL_VERSION` 38 (`protocol/src/messages.ts`), `RECORDING_FORMAT` 4
  (`protocol/src/recording.ts`).
- Client: the menu (`menu.ts`, `showMenu`), query routing (`main.ts`), the style registry
  (`styles/registry.ts`, `StyleDefinition`, `Theme` in `render/theme.ts` with optional members such
  as `drone?` falling back to a shared look), `t()` (`i18n.ts`) with `config/locale/{en,de,hes}.json`
  and `localeProblems`, phase banners (`hud.ts` `PHASE_CALL`, `phaseBanner`; `banners.ts`). The
  tutorial (`client/src/tutorial/`) builds its own board and session: a precedent for a board that
  is not versus play's.
- Achievements: `matchCounts` (`client/src/steam/achievements.ts`) excludes the demo, watched
  matches and dev parameters; the tutorial is excluded in `runSession` (`matchScreen.ts`).
- Headless (`tools/headless/src/main.ts`): `--matches`, `--players`, `--seed`, `--set path=json`
  (schema-checked overrides), `--stats`, `--record`, `--map` (`renderAscii`), `--replay`.

### 15.5 Starting

Begin with CA1 in a fresh session: read this document, CLAUDE.md, PLAN §1 (the rules the campaign
builds on) and SPECIAL_TOWERS.md §2.7 (the frost blocks ice reuses). Ask the user anything this
document leaves open before coding, as every design question is asked. The reference notes are a
fallback for numbers, never a source of code or text.

## 16. Work packages

In order; each ends with `npm run check` passing and, where marked, the user's play.

**Progress.** **CA1 done** (2026-11-25). `config/campaign.default.json` holds the levels,
difficulties, pools, countdowns, lives, map sizes, ship kinds, threat, pieces and scoring; the
fleet's, grunts' and ice's timings join it in their packages. `ruleset.campaign` carries
the level's difficulty, index, shape (drawn from the seed by `campaignRuleset`), round limit,
lives, piece start round and carry, and grows the same way. A campaign ruleset may take one
player, has no versus round cap and no towers. The team's pool of continues is the carried lives,
scores start from the carry, and the first build deals the schedule's round 3. The level is
cleared in the intermission after the battle that reaches its round limit, and lost at a
resolution once nobody is left in it (`sim/src/campaign/level.ts`); `endedBy` gains
`level_cleared` and `level_lost`, hashed after versus play's codes. Until CA2 a solo level is
played on a one-island versus map, from a `players: 1` pattern added to the terrain config;
`?campaign=1&level=N&difficulty=` opens one. The protocol is unchanged (CA11 bumps it), and so
is the end screen ("You win" when cleared).

**CA2 done** (2026-11-25). `generateCampaignTerrain` (`sim/src/campaign/terrain.ts`) draws the
level's map at its configured size: a distance from the sea edges, the corner where two meet
rounded as versus play's boxes are, plus noise, cut at the sea level that gives the land its
share (`map.landFraction` by shape: coast 60%, corner and strip 50%, island 42%). The sea margin
is kept open, the largest piece of land kept, and the area checked before lakes are cut (with
the lake counted against it, the final battle's map needed up to 38 draws). The coastline's
noise is the campaign's own (`map.coastNoise`, ±7 tiles at frequency 0.06): versus play's ±3,
sized for a box a few tiles from the sea, left a campaign coast nearly straight. Lakes sit near
the land's middle, clear of every shore by their radius and three. Castles are placed by
versus play's farthest-point sampling (`placeCastles`, now given a count and a clearance from the
map's edge); spawn points run clockwise round the edge wherever a 2 × 2 ship fits in open sea,
and the sea is told from lakes by a flood from the edge (`seaOf`). `bay` throws until it is
built. Every level generates at 1–3 players for sixty seeds each, in one draw (2 ms a map).
`--map --campaign N [--players P] [--difficulty D]` prints one. The `players: 1` pattern in the
terrain config stays: seating asks `patternFor` even for one seat, until co-op seats (CA10).

**CA3 done** (2026-11-25). `state.campaign` (`sim/src/campaign/state.ts`) holds the pool, the
wave, the ships, the spawn cursor and the guns given; hashed after everything versus play
hashes, only in a campaign. `sim/src/campaign/fleet.ts`: the wave is drawn as the castles are
chosen and as each build phase opens, from the guns given that round (the opening count, then
each resolution's awards, as the reference adds them), the level's index and the rounds bonus;
one ship of each kind arrives a second; raiders and frost ships standing at the coast when a build
phase opens go back into the wave. As a battle opens every ship plans its run in id order —
re-aimed at the nearest castle, the heading's octant found exactly against 29/70 rather than by an
arctangent — and a run claims every footprint it crosses. Runs may outlast the battle by the
slack and finish in the intermission; no run is planned outside a battle. The level's section
gains `fleet` (the pool scaled for co-op, `maxAfloat`, `timing` in milliseconds: arrival 1000,
tiles 2100/1400/1050/850, slack 2400, the spawn step 3 to 9). "Rounds played" counts
resolutions, so level 1's first battle is at the slowest speed. Ships are drawn by a shared
stamped layer over every look (`render/campaignMarks.ts`: hull, deck, two square sails across the
beam, a wake while sailing, a fade in and out), in colours from `art.campaign` that no style
changes; the layer sits over the looks and under the towers' marks. `stateFromAscii` reads `S` as
a ship's 2 × 2 footprint on water. The snapshot does not carry the fleet yet (CA11).

**CA4 done** (2026-11-25). `sim/src/campaign/gunnery.ts`. **Fleet shots are not `state.shots`**
but `state.campaign.shots`: every style draws a player's shot in its owner's colour and versus
play's rules judge a shot by its shooter, and a ship's has neither, so it lives apart, drawn by the
campaign layer (a ball on an arc, its shadow under it) and landing through `landFleetShots`, which
calls each style's own `noteImpact` from `matchScreen`; `inFlight` waits for them too. The aim
(`fleetTarget`) scans columns left to right, scores by `fleet.aim`, skips the last eight aimed at
and spreads away from the tiles struck this battle (`struck`, the campaign's own list: the
Architects' `lostWalls` is kept only with towers on). A target goes to the next ship after the last
to fire with no shot in the air, every 733 ms (22 ticks); its flight is a cannon's from the ship's
middle. In a campaign `fire` takes any tile; a player's shot is tested against every ship's
footprint, grown half a tile, where it is on the impact tick (strictly inside, so a ship standing
still is hit on its own four tiles and a sailing one near where it is drawn). Hits score 10, a
sinking 20/40/60 by kind, at once and times the difficulty's multiplier (`ruleset.campaign.scoring`);
`hitsToSink` is the level's, one more from level 4. The client: splinters and smoke at a hit, a ship
listing and going under in a ring of foam when sunk (told from one recycled, which fades), a
cannon's sounds for the fleet's shots and a Bertha's landing for a sinking until the campaign has
cues. The level-end tests play without ships: an idle player's walls no longer last.

**CA5 done** (2026-11-25). `sim/src/campaign/grunts.ts`. Each grunt carries its own clocks (step
1600 ms, smash 6933, breed 11733) and each transport its landing clock (1866): the milliseconds
round to the reference's 48, 208, 352 and 56 ticks. The allowance is set as each build phase opens
(`grunts.allowance` by rounds played in the campaign, times `factor`: the difficulty's and 1 + 0.5
per extra player), and landing and breeding share it. A transport at rest lands on the first free
tile round its footprint, clockwise from above its top left; a grunt breeds onto a random free one
of its eight neighbours. Walking: the nearest castle by Manhattan distance to its middle, the axis
it is farther along (ties across), then straight, counter-clockwise, clockwise, else face it and
wait; a castle tile ahead stops it. Smashing clears the faced team wall into `struck`, so the
fleet's aim spreads away from it too. A grunt blocks pieces and guns (the rejection `grunt`); a
player's shot kills the grunts on its crater for 10 points each, and a piece that seals ground
clears every grunt on it for the same, to its placer (`clearWalledIn`, the user's addition after
trying CA5); a ring raised by a castle choice clears the grunts in its square. Drawn in the campaign layer: a red-tunicked figure facing its way,
slid and bobbed from tile to tile, its club swung as it smashes, a puff where it dies; a smashed
wall plays each style's own impact. `stateFromAscii` reads `m` as a grunt (the design's `g` is
already a gun). And the bots' rollout now copies `state.campaign` (`copyCampaign`): shared, the
dev fast-forward's autopilot landed some sixty grunts where the allowances allow eighteen.

**CA6 done** (2026-11-25), as **frost ships** (the user's: the fireships reinterpreted, the Frost
Cannon's ice reused with a slower decay, no new picture). The kind is `frostship`, its sails icy
blue, `frostshipEvery` the countdown's name. `sim/src/campaign/ice.ts`: a frost ship's shot landing
on land a piece could go on (the wall it cleared, or bare ground) adds a `Freeze` with `buildsLeft`
— 2, or 3 once the campaign has played `ice.lateFromRound` rounds — frozen to the end of every build
phase as a whole-phase freeze is, kept when the build phase ends (a Frost Cannon's freezes still
go), and counted down by `ageIce` as each battle opens. Ice also refuses a gun and stops a grunt.
`buildsLeft` is hashed only when present, so a Frost Cannon's freezes hash as before. The event is
`tile_frozen` with owner −1, so the Frost Cannon's burst and sound play and no achievement counts
it. A continue wiped the island's freezes with its walls until CA7 kept the map.

**CA7 done** (2026-11-25). The fleet's `threat` (`sim/src/campaign/level.ts`): the ships in the
pool, the wave and afloat by their weights (7/18/20), plus 4 a grunt, less 7 a gun of the team's.
The level is cleared in the intermission after a battle, its last shot down, once the threat is
below the level's threshold (scaled by the co-op pool factor) or its round limit is reached. The
frost ships' countdown (`fleet.frostshipEvery`, the difficulty's per level) starts at its value + 2
and counts down as each build phase opens, before the wave is drawn, adding a frost ship to the pool
at 0. A failure in a level's first round costs no life. A continue in a campaign keeps the map —
walls, ice, ships, grunts — and removes only the failing player's guns and shots (`removeGuns`;
versus play's `stripEliminated` would have made the team's walls ownerless); they choose a castle
again and the ring goes up round it, as before. Until the HUD's fleet bar (CA9) the round label
reads "round 2 / 8 · fleet 241 / 30": the level's rounds and the threat against its threshold
(`round.campaign`, in every locale). The end screen still says only "You win" or "Nobody wins"
(CA8); the battle's early end with nothing left to shoot is not built.

**CA8 done** (2026-11-25). `packages/campaign`: the save (`save.ts`, version 1, as §12 with
`stage` — the next level's place in the difficulty's `levelOrder` — and `defeated`, so a lost
level left unretried reopens on its defeat) and the run (`run.ts`: `newCampaign`, `levelSetup`,
`levelSeed` from the campaign's seed, the stage and the losses there, `recordLevel`, `retryLevel`;
pure, every function a new save). A cleared level adds its clear points (× the multiplier) to every
player, a life back up to the starting count, its rounds, and moves on; a lost one keeps the carry,
so a retry is the level from its start on a fresh map; Veteran's two retries spent, a loss ends
the campaign. `state.campaign` counts ships sunk by kind and grunts killed for the summary. The
client: `campaignSaves.ts` (`bollfort.campaign.` keys), `campaignScreens.ts` (pure markup: the
campaign menu with Normal and Veteran and the third setting greyed, the saved campaigns; a level's
intro with its real map drawn small, its shape and the fleet by kind; the summary, the defeat with
its retry, the victory) and `campaignFlow.ts` (the save written as a level ends, before its summary;
a level left is played again from its start). The main menu's Campaign button stands behind
`campaign.menuButton` (the user's, 2026-11-25: early work, one switch to take it out);
`?campaign=menu` opens the screen either way, and `&snapshot=game_over` plays each level out at once.
Campaign levels count for none of versus play's achievements (until AC6, 2026-12-02: those of
both modes, STEAM_ACHIEVEMENTS.md §4.2). Texts in every locale.

**After the first campaign played** (the user's, 2026-11-25; lost at level 5: "very fun and
playable", grunts and frost ships "very annoying, as they should"). Fixed, every change in the
campaign only:

- **Ships beside the shore at once**: 3% of spawn points stood beside land, where a sea band met a
  land edge of the map (162 of 4173 on level 3 over 40 seeds), and a transport arriving there in a
  build phase landed its grunts at once. Spawn points keep `map.spawnClearanceTiles` (3) of water
  from land.
- **Grunts barely smashed**: one wall in some two hundred grunts' battles, since a grunt held up by
  a wall slid along it and faced along it. As a battle opens every grunt turns to its castle (§6.4).
  With the ring rebuilt each round, 6 walls smashed where there was 1 — still few, since most
  grunts make for the nearest castle, often one nobody holds. Left so (the user's): they are still a
  great threat, and hard to keep in check.
- **The win came late**, after the pause and the "Rebuild" banner. Now the fleet's threat is asked
  the moment the battle's clock runs out, shots in the air or not (the user's design): beaten, the
  intermission leads to `game_over` — no new music, no banner, the battle's look kept — and the
  level is won on the tick its last shot lands. The round limit is asked as before.
- **The comeback** (the user's choice of two): a castle chosen in a campaign has its ring's square
  cleared of walls, grunts and ice first, a clean start; and each continue makes that player's shots
  fly 25% faster, at most twice (`campaign.comeback`, `state.campaign.boosts`).
- **The screen**: no island zoom and no corner piece in a campaign (one shared map, the ships to be
  seen); the round label reads the ships left to beat, not the threat's figure; the level's intro says
  when ships take a hit more.
- **Four difficulties**, Easy, Normal, Veteran and Legend, the reserved two offered (ids `easy` and
  `legend`, `easier` and `harder` before).

**CA9 built** (2026-11-25), for the user's look. A style may hand the campaign layer its own
drawing of the enemy (`FleetLook`, `render/fleetLooks.ts`, the theme's optional `fleet`, as
`drone` is); the rest keep the shared one. **Medieval and Night**: ships rasterised a pixel at a
time from their shape along the heading — hull, deck, two square sails across the beam, a pennant,
a transport's soldiers, a frost ship's cold bow, holes torn in the sails by the hits taken — once
straight and once diagonal, and turned only by quarter turns, so the pixels stay square at all
eight headings; placed on the style's pixel grid. Grunts are small pixel soldiers, kept simple
(the user's: there may be many), turned to their facing. Night tints both as it darkens its board
and hangs a lantern at each stern. Medieval's own cannonballs draw the fleet's shots, Night's
burning (`fleetShotsAsShots`). Sinking, hits and wakes are the shared layer's in every style. The
**fleet bar** beside the round (`fleetBar`, no figures, the user's): the fleet's threat against the
whole fleet the level began with, a mark at the threshold, green once below it. **Callouts** over
the board (`campaignCallouts.ts`, `Hud.callout`): "Ships approaching!" as a wave begins to arrive,
"Troops landing!" as a build phase's first grunt comes ashore, "A frost ship sighted!" for the
level's first; each once a phase. "Level cleared" is the end screen's.

**After the user's look at CA9** (2026-11-25): the level is won the moment nothing is left to fight
— no ship afloat, waiting or to come, no grunt ashore — once the last shot in the air is down, in
any phase (`fleetGone`, checked after each step); a level won in a battle or the pause after it
keeps the battle's look at its end (`campaign.wonInBattle`), where it had jumped to the build look
as the match ended — a jump caught in frames, and the likeliest of the brief flash the user saw
before the summary. The threat moved to the middle of the HUD's bar, wide, labelled "Threat ·
round 2 / 8" ("Bedrohung"), the round leaving the left; its gauge slides by its style rather than
its markup being rewritten.
And the time taken no longer changes the fleet: ships arrive one of each kind a second, so a castle
chosen at once had left level 1's first battle with one ship of three. As the castle choice ends,
and as a build phase does, every ship still waiting in the wave comes in at once, while there is
room afloat (`flushArrivals`).
An empty board — no ship afloat, no grunt ashore — wins the level at once also while ships are still
to come, if their threat is already below the threshold (the user's: ships left in the pool had
kept a beaten level going).
The "You win" that flashed as a level was won (the user's screenshot, in the desktop app): the end
screen wrote and measured its summary before holding it back, so the browser styled it shown and
the hold's transition faded it out again; it is now held first (`EndScreen.showEndScreen`).

**CA10 and CA11 built together** (2026-11-25, the user's: co-op is only tried through rooms). The
user's choices: a campaign's count of people is **fixed as it starts** (resuming a co-op save needs
that many, anyone in the seats); co-op starts from the **campaign screen** (Solo, Co-op: 2, Co-op: 3
beside the difficulties), its room listed in Find a game; **the host keeps the only save**.

- **The sim** (`sim/src/campaign/coop.ts`): every campaign player stands on island 1, so placement,
  guns and territory need no branch of their own; a gun fires on its owner's island's ground
  (`enclosure.ts` asks the player's island rather than `owner + 1`). `castleHolders` hands out
  the sealed castles at every enclosure, as §6.1 says — each player's main castle if sealed, then
  the nearest sealed one left to a player without, then the rest dealt one each, the fewest guns
  first — and `enclosedCastlesByPlayer` counts them, so a player holding none has failed. A castle
  nobody chose is nobody's, so one player is unchanged only once they have chosen. A pocket counts
  while anyone holds a castle; the ground's tiles are shared equally among the players holding one
  (`holdingsOf`). A teammate's main castle is refused (`castle_taken`) and never offered
  (`choosableCastles`); one not chosen in time is the free castle nearest the land's middle
  (`fallbackCastle`), at the start and after a continue.
- **Protocol 39**: `create` takes `mode: 'campaign'` and one to three players; the host's
  `campaign` message carries the level's setup (`CampaignSetupSchema`: difficulty, level, players,
  seed, carry, checked by bounds) and the save as JSON, or no level at a defeat or the end; the room
  answers with `campaign` in its `room` message and passes the save on as `campaignSave`, as a
  tournament's. The server builds the level's rules itself, from its own campaign config
  (`campaignRuleset`), so a page cannot send rules. The snapshot carries the fleet
  (`campaign`, everything of `state.campaign` but the terrain's sea and spawn points) and a frost
  ship's ice's `buildsLeft`, and takes one player where the ruleset allows it.
- **The room** (`server/src/room.ts`): seats are people's alone, in seat order (one island, nothing
  to deal); Start only with every seat a person's, here and ready; no bot ever, not even for a
  person who drops — their seat waits, their choices and guns made as the phase closes, as for
  anyone who does not choose. Once a level is over the host's next `campaign` brings the room back
  to its lobby with the next level, its map's seed the level's. Recorded as any server match.
  `roomCampaign.test.ts` plays a level between two pages, every hash agreeing, a page rejoining
  mid-level from the snapshot in step too.
- **The client**: the campaign menu's Solo and Co-op; a co-op save opens a room on the server the
  page came from (under Steam the host's app), and a notice where none answers
  (`campaign.noServer`). The room's screen (`campaignRoom.ts`, `campaignRoomMarkup`) is the next
  level's intro beside the team, the room's code and Play for the host, Ready for the others; the
  level just cleared shown over it; a defeat with its retry for the host; the end. The lobby
  (`lobbyFlow.ts`) hands a campaign's room to it, so a code, Find a game and Steam's joins reach
  it. The host's page records each level as it ends, the save's names the people's, and its
  Continue sends the room on. Banners sit over each player's main castle; the team tags, one
  corner for all, are not drawn; the outline of what to seal is a player's own castle.
- **Not done, for later**: walls, ground and castles are drawn in the first player's colour
  (every style colours them by island, and the island is the team's). Since done (2026-11-27,
  below): a person away no longer holds the cannon phase to its clock (§13); the statistics'
  walls and frost are the team's columns, said so (CA12).

**After the second playtest** (the user's, 2026-11-26; grunts "very strong", and a failure in a
level all but lost it). Every change in the campaign only, on protocol 40 and save version 2:

- **Grunts strike once a battle** (§6.4): each at a moment drawn for it in 0.5–9.5 s, never twice
  (`smashWindowMs` for `smashMs`); `nextActTick` is -1 between blows. The turn to the castle as a
  battle opens is gone: it had made them far too strong.
- **Taken castles** (§6.5): a grunt's blow on a castle not sealed at the resolution before removes
  it from `state.castles` and leaves its tiles plain land, so every rule that reads the castles
  skips it without a check of its own; the grunts make for the next. `castle_taken` carries the
  castle; the client plays the Biggest Bertha's blast, its sound and a callout, and the summary
  state counts `castlesTaken` (hashed).
- **Continues for lives** (§9): a level has no lives (its team's pool is 0), so a failure ends it
  as lost, the first round's too; the campaign (`run.ts`) decides what that costs: `freeRetry` when
  lost in its first round, else `continueLevel` spends a continue and raises the firepower, which
  the save carries (`carry.firepower`, `continued`). `levelSeed` no longer counts the losses: the
  same map again. `campaign.firepower` replaces the comeback and its per-player `boosts`; the
  level's ruleset carries its `shotSpeed`, `firstHitExtra` and `openingCannons`. A finished
  campaign is kept, listed under "Finished campaigns".
- **The levels' lengths and pace** (§5.2, §8.3): `maxRounds` is the most battles a level lasts,
  `[4, 5, 14, 16, 18, 18]` (was `[3, 8, 17, 19, 21, 21]`), and every level but level 1 is reckoned
  four rounds in by the fleet (`fleet.roundOffset`, from `laterLevelRoundOffset`): its ships' speed
  and its waves' round bonus. The round label still reads "Round 1 / 5" as a level opens.
- **The team fails together** (§6.1): `castleHolders` gives each main castle to its player and
  deals the rest among everyone, fewest guns first; `resolveRound` fails a campaign's team only
  when no player holds a castle, and the ground is shared among all (`shareGround`).

**CA15 done** (2026-11-27, approved by the user): every base style but Medieval and Night, which
keep their pixel fleet, brings a `FleetLook` of its own (`render/fleets/<style>.ts`, the Wild
West's in its folder; `BASE_FLEETS` in `render/fleets/index.ts`), drawn with one kit
(`render/fleets/kit.ts`: the kinds' measures, hull forms, a bellied sail, the hits' marks, the
transport's crew, the frost bow, a grunt's body in its tunic). The sails keep `art.campaign.sails`
and the grunts their tunic in every look, as §14.2 asks. A drawn look is turned to all eight
headings (a look in pixels still by quarter turns, its diagonal a sprite of its own). The fleet's
shots are every style's own cannonballs (the user's): the scene adds them to the players' shots it
hands the styles (`withFleetShots`), with no owner and no gun, so the shared ball is gone.
`?fleet=preview` shows every style's ships and grunts enlarged, and on a board of its own with two
shots in flight (`fleetPreview.ts`). The ten supporter styles bring theirs in the private package
(`supporter/src/<style>/fleet.ts`), seen there with `?supporter=1`.

**CA12 planned** (the user's, 2026-11-27), in two parts, the first before the users' session:

- **Statistics** (`packages/analysis`): campaign columns in the per-player, per-round table, zero
  in versus play — the team's, repeated on every player's row under a `team` prefix (ships arrived,
  recycled and afloat by kind, the threat, the fleet's shots and the walls they cleared, grunts
  landed and alive, walls smashed, castles taken, frost placed and still blocking), and the
  player's own (shots at sea, hits on ships, sinks by kind, grunts shot and walled in, castles
  held) — and a row per level played: difficulty, level, attempt, firepower, how it ended (the
  threat, the round limit, lost), rounds and points by source. A campaign's recording names its
  save and attempt in an optional `campaign` field of its header.
- **Bots playing it headless**: the versus bots, which already choose, build and place in a
  campaign seat, with a gunner for the fleet in place of §15.3's scripted defender. It leads a
  ship along its present run only, misses by a model per level, and puts **transports near the
  coast first**, the most dangerous ships (the user's). Solo only at first; co-op bots
  since 2026-11-29, to judge the co-op factors (**Co-op bots** below). Single levels (`--campaign N --difficulty D`, firepower
  settable) and whole campaigns through `run.ts`, continues and Veteran's order included; a
  bot's own seed changes with each attempt, since a continue replays the level's.
- **What the runs should show**: the campaign is meant to be very hard on every difficulty. A
  Level 5 bot might win Easy, 7 Normal, 8 or 9 Veteran, 10 Legend, all rarely; what must show is
  progress rising with the bot's level and falling with the difficulty. A level is cleared by the
  fleet's threat almost always, its round limit very rarely. No calibration against people: the
  campaign asks other skills of them (grunts, which ship first), and its numbers are never tuned
  on bots alone, their results taken as indication.

**CA12's statistics built** (2026-11-27): `StatRow` carries the campaign's columns
(`CampaignColumns`, `NO_CAMPAIGN` in versus play) and a level won in a battle or by its round
limit gets a row for that last battle; `levelRows` (`analysis/src/levels.ts`) sums a level, and
`--replay … --level-table FILE` writes them, the console listing each. The header's `campaign`
(`recordingTag` in `run.ts`) is written by the client and, from the host's save, by the room.

**CA12's bots built** (2026-11-27): `FleetAim` (`ai/src/fleetAim.ts`), the `Gunner`'s aim whenever
the match is a campaign's, ranks as the user did — a transport at the coast or bound for it, a
grunt facing the team's wall or an unheld castle before its blow, any other ship, any other grunt
— leads a ship along its present run, and leaves a ship its shots in the air will sink. Its misses
were at first `ownAccuracy` taken as the share of shots led right, a miss not led or led a tile
off; fitted to the user's play on 2026-11-30 (below, CA12's aim). `--campaign N` plays one level from a
fresh start (`--firepower`; the rounds before it as if each earlier level went to its limit, which
from level 3 on puts the grunts' allowance and the ice at their ceiling); `--campaign all` whole
campaigns through `run.ts`, a bot's stream drawn afresh for each try. `levelOutcome` moved from
the client into `run.ts`, shared. **Grunts in a solo plan**: a bot's rollout steps the real sim, so
in solo play it sees the grunts land and walk as they will; a Level 5's 13 planned phases of level
4, among 78 grunts, were played exactly as planned, none left. A teammate's pieces would turn them
in ways no plan sees, so co-op bots stay out.

**Co-op bots** (2026-11-29, the user's, to judge the co-op scaling factors): `--campaign N|all
--players 2|3` seats a team of bots, one per seat, all of a level. Phase by phase:

- **Castles**: only those still free are weighed (`choosableCastles`), each costed as the wall
  round it and the castles teammates already chose, so a second castle shares their wall.
- **Building, one plan for the team**: the team's first bot searches the build phase for all
  (`TeamBoard` on the table's `PlanningSlots`): every strategy rolled out with every member's
  builder in the copy (`RolloutRun.startTeam`), each laying its own pieces at its own pace in the
  order the bots take their turns, and scored for the team (`teamScoreOf`: everyone's points, the
  team's guns, failure only when the team holds no castle). Each member lays its own pieces of the
  chosen plan on their ticks; a piece that cannot come true takes every member off the plan, to its
  strategy's walls planned live. Only a team of bots alone: never with a person, whose pieces no
  plan foresees. Solo play is unchanged, hash for hash.
- **Guns** go near the castles each bot holds (`castleHolders`), else its main castle, so the
  team's guns spread along the coast rather than crowding one corner.
- **Aim**: a ship the team's shots in the air will sink, not only its own, is left be — the
  ideal of people calling targets to each other, good enough for balancing.

A Level 6 pair of the first runs planned 56 build phases over two Veteran campaigns, none left
mid-phase (bots planning alone, by mistake on two teams, left every one).

**The first sweep** (2026-11-27, ten whole campaigns per bot level and difficulty, balanced bots,
seeds 1–10): campaigns won, stages cleared of six (mean), continues spent (mean).

| Bot | Easy            | Normal         | Veteran        | Legend       |
| --- | --------------- | -------------- | -------------- | ------------ |
| L3  | 10/10, 6.0, 7.1 | 0/10, 3.9, 4.0 | 0/10, 2.2, 4.0 | 0/10, 1.1, — |
| L5  | 10/10, 6.0, 3.9 | 1/10, 4.8, 4.0 | 0/10, 3.9, 4.0 | 0/10, 1.4, — |
| L7  | 10/10, 6.0, 5.2 | 7/10, 5.6, 3.0 | 4/10, 4.9, 3.7 | 0/10, 2.1, — |
| L9  | 10/10, 6.0, 1.7 | 9/10, 5.9, 2.7 | 6/10, 5.6, 3.0 | 0/10, 2.4, — |
| L10 | 10/10, 6.0, 1.3 | 8/10, 5.8, 1.9 | 8/10, 5.8, 2.2 | 3/10, 3.7, — |

Progress rises with the bot's level and falls with the difficulty, as the user asked; Easy, with
continues unlimited, is always won in the end, its measure the continues spent. The wins are
far more than the user's "very low", but the bots hit **85–88 % of their shots at sea**, which is
very probably far above people: the sessions' recordings decide. Levels end by the threat
almost always (round limit 27 of 1513 levels, nearly all on level 2, about one try in eight there:
its 5 rounds). The levels lost most: 4 (45–64 %), 5 (49–57 %) and the final battle (58–71 %, but
25 % of Legend's four tries); level 4 lands the most grunts, 47–70 a try.

**Before the users' online session** (2026-11-27, the user's choices):

- **A person away** (§13): once the reconnect grace (`botTakeoverDelayMs`) is over, the room plays
  their castle choice and their guns at once, as the clock's fallback would have
  (`awayAction`, `sim/src/campaign/away.ts`), sent as the seat's own actions, so recorded and
  replayed as any; only their phase ends early, the others keep their time. Nothing else is played
  for them, and versus play's fallback is untouched.
- **A level's own end screen** (`campaignSummary` in `campaignEnd.ts`, in `EndScreen`'s frame): the level
  cleared or lost as its headline, what it means for the campaign under it (the score, the
  continues left, the free try, the campaign's end; `levelEndText`), each player's points by
  source — ground, guns, ships, soldiers, the clear bonus — and the team's in co-op, no awards,
  the ships sunk of those that came by kind, the soldiers beaten of those that landed, the castles
  taken, the level's points by round. Its main button leads straight on (`levelEndButton`): the
  next level's intro, the level again (free, or for a continue), or the campaign's end; the
  separate summary screen is gone. A co-op room's pages show the same, the host's Continue
  sending the room on as before. `MatchLog` now counts the arrivals (a ship recycled once), the
  grunts landed and each player's points for ships and soldiers.
- **How to play's Campaign tab** (CA13), the last of five: ships and leading them, which ship
  first and ice, soldiers, the threat's line, each caption ten words at most as every page's then (twenty since, ARCHIVE 16zw); the
  campaign screen's How to play button and a campaign level's pause open it.

**A level by its own rounds** (2026-11-28, the user's, after a level 3 whose first battle brought 15
ships against the original's 6–10): the original reckons its waves, grunt allowance and ice by the
rounds of the whole game, so a player slow through levels 1 and 2 was pressed hardest in level 3 —
an arcade's way of ending a credit, not this game's. All three now count the level's own rounds
(§5.2, §6.2, §7.2); the rounds before it left the level's ruleset (`carry.roundsPlayed`, kept in the
save as a record; protocol 41), and `--campaign N` no longer plays a level as if the earlier ones
went to their limits. The level's pool, its threat and its ships' head start in speed are unchanged.
The comparison with the original's code also found why it never showed more than ten ships in a
first battle: it lets a wave in one ship of each kind a second and stops at the castle choice's
end, the rest arriving in the next build phase; Bollfort's arrivals at the choice's end
(`flushArrivals`) stay, the user's choice.

**The difficulty map** (2026-11-28, the user's: each level's own chance rather than how far a whole
campaign got; `tools/headless/src/campaignSweep.ts`, the harness's `--continued`): bots of levels
2, 4, 6, 8 and 10, balanced, on every level of every difficulty from a fresh start, at firepower 0
to 4 (above 0 played as a continued level, its opening cannons too), 20 seeds a cell, the same
seeds everywhere; 11,000 levels in 65 minutes on four cores, after the waves by the level's own
rounds. The run ends by writing `sweep.html` beside its cells (`--html` again at any time): a
heatmap per difficulty and each bot's curve across the levels or the firepower. Cleared, as a share
of the tries past their first round; Normal (the others below it):

| Level | L2 FP0 → FP4 | L4 FP0 → FP4 | L6 FP0 → FP4 | L8 FP0 → FP4 | L10 FP0 → FP4 |
| ----- | ------------ | ------------ | ------------ | ------------ | ------------- |
| 1     | 100 → 100    | 100 → 100    | 100 → 100    | 100 → 100    | 100 → 100     |
| 2     | 100 → 95     | 100 → 100    | 100 → 100    | 100 → 100    | 100 → 100     |
| 3     | 40 → 90      | 75 → 100     | 100 → 100    | 100 → 100    | 100 → 100     |
| 4     | 0 → 82       | 25 → 85      | 60 → 100     | 90 → 100     | 95 → 100      |
| 5     | 0 → 20       | 35 → 60      | 60 → 90      | 80 → 100     | 95 → 100      |
| 6     | 0 → 10       | 0 → 55       | 35 → 90      | 35 → 85      | 65 → 95       |

What it shows: **levels 1 and 2 are a plateau** — every bot from Level 4 clears them at every
difficulty, level 1 in two rounds. **The steps are levels 3 → 4 and 5 → 6** (Level 6: 100, 60,
60, 35 on Normal), level 4 and 5 alike between them. **Easy plays almost as Normal** at every
level: its lever is the continues without limit, not the fleet. Veteran and Legend press levels 3,
4 and the final battle (Level 6 on the final: 15 % on both at firepower 0). **Firepower buys little
at first and much at the end**: one continue (firepower 1) moves most rows within the noise, the
third and fourth (a first hit counting double, then treble) lift the weak bots most — the Level 2 bot on
Normal's level 4 from 0 % to 82 %. The Level 2 bot does slightly worse on level 2 continued (100 → 84 % on
Normal at firepower 1), perhaps because the continue's two cannons bring two more ships in the
first wave. Twenty seeds a cell: ±11 points at 50 %. The bots' 85–88 % of shots at sea are very
probably above people's, so the shape is to be read, not the levels.

**CA12's aim, fitted to people** (2026-11-30, the user's five levels of Normal played
2026-11-29; `tools/headless/src/seaAim.ts` replays recordings and has bots replay the same levels —
seed, upgrades and tower from the header — counting ordinary cannon shells only): the user's shells
at sea hit **53 %** on levels 1–2, which had no tower, where the Level 6 bot's hit **89 %**; on
levels 3–5 their shells hit 12–45 %, since they were fired at ships the Laser had sunk already (per
laser shot person and bot hit alike, 1.37 ships). **How people miss**: 88 % of the user's misses at
a ship under way fell behind it, 1.75 tiles along its course on average — not led — while half the
bot's missed a tile off in any direction, which on a 2×2 ship mostly hit anyway: a bot never
leading right still hit 42 %. So a miss is now always a shot not led (`aim.fleetUnledShare` 1), which
alone hits 26 %, and a level leads right on a line of its own, apart from versus play's accuracy:
`aim.fleetAccuracyAtLevel1` 0.06 to `fleetAccuracyAtLevel10` 0.71, the spread the user chose
(Level 2 about 35 %, Level 10 about 70 %). Measured on the user's five levels, cannon shells at
sea: Level 2 38 % on levels 1–2 (43 % over all five), Level 6 50 % (52 %), Level 10 78 % (65 %).
Their shots at grunts (28 % of 43) were too few to fit apart.

**The difficulty map with the fitted aim** (solo, upgrades none, 20 seeds a cell; Normal, cleared):
the Level 6 bot 100, 100, 95, 45, 20, 10 % over the six levels, where it had 100, 100, 100, 60, 60,
35 before (older code, so not strictly a before and after); levels 4–6 are now hard for anyone
below Level 8. The maps are in `soaks/campaign-fitted-p1` and `-p2`, each with its `sweep.html`.

**CA12's co-op scaling** (2026-11-30, the user's). With the fitted aim a pair of bots stayed far
ahead of one: on Normal a Level 6 pair cleared level 5 95 % of the time against 20 % alone, the
final 75 % against 10 %, a Level 4 pair as a single Level 8. Its causes, measured on Normal's
level 5: the fleet fired on a fixed clock (13 shots a battle for one or two), the team fired 2.7×
the shots at 1.7× the ships, and grunts landed only ×1.1 — their allowance caps them, so more
transports land no more. Pool and grunts ×2 and the fleet's fire ×2 (`coopFireFactor`, as first
built) brought the final close (15 % against 10 %) but stretched level 5 from 6.6 rounds to 12.4:
the ships afloat were capped at 16 + 4 a player, so from round 3 the fleet came in only as fast as
ships were sunk, the pair's pool lasting to round 8 where one player's was empty in 5, and a wave's
level share and round bonus did not grow with the team. Since then **one factor scales the whole
fleet** for a team, `coopFleetFactor` (1: ×2 for two, ×3 for three): each kind's pool, the level's
threshold, the ships afloat (`maxAfloat` × it), each wave's level share and round bonus
(`fleet.waveScale` in the ruleset, 1 for a level recorded before it; protocol 46) and the fleet's
rate of fire. **The sea holds it**: with no cap, Level 10 bots and waves without end, the tightest
map in play (the coast of level 4) held 54–63 ships at once for two and 58–65 for three, against
caps of 32 and 48; level 1's coast holds fewer (26–38) but its pool is 10 a player. With the fleet
×2 and grunts as one player's, a level lasted as long for a pair as alone (Level 10 bots, Normal's
levels 3–5: 4.3 / 4.0, 5.5 / 5.3, 6.3 / 6.4 rounds) but the pair still cleared far more (Level 6:
100, 90, 35 % on levels 4–6, against 45, 20, 10 alone) — each of a pair met half the grunts one
player meets. So the grunts' allowance is ×2 for a pair again (`coopGruntFactor` 1), not yet swept:
the next sweep follows the next adjustments. The maps: `soaks/campaign-coop1-p2` (pool, grunts and
fire ×2, the cap and waves as before) and `-coop2-p2` (the fleet ×2, grunts as one player's).

**A rest between runs** (2026-11-28, the user's): read again, the reference's ship-move routine
takes one of its sixteen ship slots every quarter second, in turn, so a ship whose run ended waits
up to 4 s for its next; its heading is fixed when it arrives, and at most seven ships are under
sail at once. Of the three, only the wait is taken: a ship whose run ends in a battle rests 1 to
4 whole seconds, with equal chance (`fleet.timing.restMs`), before it plans the next, where it had
planned at once. The heading re-aimed at each run and every ship sailing stay as they are. A rest
is not carried into the next battle. Protocol 42.

**Open campaign work** (2026-11-27; PLAN §11 item 14 keeps the same list): the users' online
co-op session; CA12's tuning — the bots' misses at ships fitted to the session's recordings, a new
sweep, the difficulties' levers against the targets above, level 2's round limit looked at; the
grunts' strength judged again in play; CA13's rest — achievements proposed (new sound cues dropped, the user's, 2026-12-04); co-op's
colours (a design question first); the questions of §17. **Upgrades in place of firepower**
(2026-11-28, §9–§10): CA16 the stat upgrades, then CA17 the special towers, one by one; CA14's
fronts dropped.

**The plan for upgrades** (2026-11-28, the user's design and answers):

- **CA16, the stat upgrades** — config (`upgrades`, each difficulty's `upgradesAfter`, continues
  2 / 1), the ruleset's per-player upgrades in place of the team's firepower (shots' speed by their
  owner, a ship's first hit by the shooter's, opening cannons by player), the save (version 3: each
  player's upgrades and pending offer; `continued` and `firepower` gone), the run (offers drawn as a
  level is cleared, `chooseUpgrade`, continues that only replay), the solo upgrade screen, the
  co-op room's (protocol 43: a person's choice through the server, which names the player, to the
  host's page, which saves it), texts in every locale, the statistics' and level table's
  `upgrades` column, and the harness's `--upgrades` in place of `--firepower` / `--continued`.
  **Built and measured** (2026-11-28/29): the three set by the sweep, each alone, within about 3
  points of each other (§10's table). **Left**: the sweep again once the bots' misses are fitted
  to people's (CA12), sets of upgrades together among it; the users' play of the upgrade screens;
  then Easy's pools made easier than Normal's.
- **CA17, the special towers** — the Special tower card and its inner choice of three, buying from
  the first round 1 cheaper, then each tower made to work against ships and grunts as §10 lists,
  its bots' aim at the fleet, How to play and texts; cheapest first (Subwoofer, Fortified Tower,
  Drone Tower; then Big Bertha, Laser, Lightning; then Architect, Lullaby, Biggest Bertha),
  each measured against the stat upgrades as it joins the offer.
  **Built and measured** (2026-11-29): all nine built together, then tuned by three sweeps against
  the stat upgrades (§10's table), with campaign-only levers where needed; the Lullaby dropped, the
  opening's discount kept at one. **Left**: the users' play, and a drone's missile drawn following its ship.
- **CA18, candidate upgrades** (the user's, 2026-11-30; §10.1): Sea mines, the Crow's nest (the
  Spyglass renamed), Crushing walls and the Repair kit, built and measured (2026-12-01) against the
  stat upgrades and the towers, all again on the same seeds. **Kept and offered**: Sea mines and the
  Icebreaker (Crushing walls on ice alone), the offer grown to three cards, Legend's always holding
  the Special tower. **Dropped**: the Crow's nest, its health pips kept for everyone (§14.2), and
  the Repair kit. The towers' lead over the stat upgrades accepted for now (the user's). **Left**: the users'
  play.

| #    | Package                                                                                                                                                                                                                                     | Done when                                                              |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| CA1  | **Config and a one-player match**: `campaign.default.json` and schemas, `ruleset.campaign`, players 1, `createMatch` with campaign state, `checkGameOver`'s campaign branch, `LocalMatch` for one player, `?campaign=1&level=N&difficulty=` | a one-player match runs rounds without ending at once, on a versus map |
| CA2  | **Maps**: `generateCampaignTerrain`, all shapes, castles per level, spawn points; `--map --campaign` in headless                                                                                                                            | every shape at 1–3 players, varied by seed                             |
| CA3  | **Ships arrive and sail**: pool, waves, arrival, runs, recycling; plain fallback drawing                                                                                                                                                    | ships seen arriving and sailing                                        |
| CA4  | **Ships fire and sink**: aim, fleet shots, hits on ships, sinking, points                                                                                                                                                                   | a level playable against raiders                                       |
| CA5  | **Grunts**: landing, reinforcement, walking, smashing, kills                                                                                                                                                                                | transports' grunts block and smash                                     |
| CA6  | **Ice**: frost ships' frozen tiles on frost's mechanism, ageing                                                                                                                                                                             | frost ships' patches block for 2–3 builds                              |
| CA7  | **Levels**: threat, the frost ship countdown, level end, lives, failing, the free first try                                                                                                                                                 | **the user plays levels 1–3 solo**                                     |
| CA8  | **Campaign run and saves**: intro, summary, defeat, victory, saves, resume, retries, Veteran                                                                                                                                                | **the user plays a campaign solo**                                     |
| CA9  | **Medieval and Night art**: ships, grunts, ice, sinking, HUD fleet bar and icons                                                                                                                                                            | **the user's look**                                                    |
| CA10 | **Co-op**: castle holders, shared rewards, continues on a shared map, team scores                                                                                                                                                           | co-op tested locally with two pages                                    |
| CA11 | **Online rooms**: `mode: 'campaign'`, next level and retry in the room, protocol 39, recordings                                                                                                                                             | **an online co-op session with the users**                             |
| CA12 | **Balance**: statistics, headless runs (both built 2026-11-27), the four difficulties' levers tuned                                                                                                                                         | numbers set by measurement and play                                    |
| CA13 | **Polish**: sounds (dropped 2026-12-04), How to play's campaign section (done 2026-11-27), achievements proposed                                                                                                                            | —                                                                      |
| CA14 | ~~**Informed choice between fronts**~~ — **dropped** 2026-11-28 for upgrades (§10)                                                                                                                                                          | —                                                                      |
| CA15 | **Other styles' ships and grunts** — **done** 2026-11-27, the supporter styles' too, the fleet firing each style's own cannonballs                                                                                                          | per style, as time allows                                              |
| CA16 | **Stat upgrades** in place of firepower (§9–§10): per-player upgrades, offers, the upgrade screen solo and in rooms, the sweep by upgrade                                                                                                   | every upgrade lifts a hard level by about as much as the others        |
| CA17 | **Special towers as an upgrade** (§10): the card, the inner choice, each tower against the fleet with its bots' aim, one by one                                                                                                             | **the user's play**, each tower measured against the stat upgrades     |
| CA18 | **Candidate upgrades** (§10.1): Sea mines and the Icebreaker kept and offered, three cards — **built** 2026-12-01                                                                                                                           | the users' play                                                        |
| CA19 | **Minor upgrades** (§10.2): seven stacking cards after the levels that bring no major one — **built** 2026-12-21, measured by bots                                                                                                          | the users' play                                                        |

## 17. Open questions, to settle in play

- The repair deck (§7.4), if rebuilding among grunts and ice proves too hard — tried as an upgrade,
  the Repair kit (§10.1), and dropped; whether to switch it on for everyone under some
  circumstances is still debated.
- The co-op scaling (2026-11-30: the fleet ×2 for a pair, grunts ×2, castles +2 per extra player),
  to be swept again with the next adjustments, then judged in the users' co-op session.
