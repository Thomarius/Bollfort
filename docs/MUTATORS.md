# Mutators

Optional rule variations for versus play, chosen by the host at the table, designed with the user
on 2026-12-02. Each is small: a few values of the ruleset, or one small mechanic. Any combination
may be played together, but for the one pair excluded in §3. **All built** (M1–M4, 2026-12-02:
the frame, the eight values mutators, Golden round, Earthquake, Stiff pieces, Ice age, Crazy tiles,
Grunts); the users' play of them next. Retired into the ARCHIVE once all are.

**Special towers are not a mutator** (the user's, 2026-12-02): they have grown into a major part
of the game and keep their own switch (`settings.specials`), which may yet become on by default.
Every mutator combines with them.

## 1. The selection

| Id              | Name           | What it does                                                              | Kind     |
| --------------- | -------------- | ------------------------------------------------------------------------- | -------- |
| `suddenDeath`   | Sudden death   | One life: `elimination.continues` 0                                       | values   |
| `rushHour`      | Rush hour      | Build time halved: `phases.buildMs` 10000                                 | values   |
| `looseCannons`  | Loose cannons  | Guns fire unsealed: `cannons.inertWhenNotEnclosed` false                  | values   |
| `sloppyMasonry` | Sloppy masonry | Diagonal joins seal: `enclosure.connectivity` 4                           | values   |
| `arsenal`       | Arsenal        | 5 starting cannons, not 3: `cannons.startingCount` 5                      | values   |
| `easyPatching`  | Easy patching  | One-cell pieces dealt all match: 1 in every `sizeSchedule` band           | values   |
| `purist`        | Purist         | Only four-cell pieces: `sizeSchedule` `[{ fromRound: 1, sizes: [4] }]`    | values   |
| `sprint`        | Sprint         | Five rounds: `scoring.maxRounds` 5                                        | values   |
| `goldenRound`   | Golden round   | The last round's points count double                                      | mechanic |
| `earthquake`    | Earthquake     | Each build phase opens with N wall tiles per island crumbling             | mechanic |
| `stiffPieces`   | Stiff pieces   | Each piece is dealt in a random orientation and cannot be turned          | mechanic |
| `iceAge`        | Ice age        | Patches of ice on every island, as the campaign's frost ships leave       | mechanic |
| `crazyTiles`    | Crazy tiles    | One very large, odd piece in every round's queue                          | mechanic |
| `grunts`        | Grunts         | A camp on each island sends grunts against its walls (§6, separate stage) | mechanic |

The numbers are first guesses, set by playing, not by soaks: a mutator is a variation for fun, not
a balanced ruleset, and CLAUDE.md's "change no rule without a very good reason" guards the base
game, which no mutator touches.

## 2. How it works

**A mutator is a named partial ruleset**, in `config/mutators.default.json` behind a strict schema:

```json
{
  "suddenDeath": { "ruleset": { "elimination": { "continues": 0 } } },
  "easyPatching": {
    "ruleset": { "build": { "sizeSchedule": [{ "fromRound": 1, "sizes": [1, 2, 3] }, "…"] } },
    "excludes": ["purist"]
  },
  "earthquake": { "ruleset": { "hazards": { "quake": { "tiles": 4 } } } }
}
```

- An overlay is merged deeply into the ruleset; an array (a `sizeSchedule`) is replaced whole.
  The result is parsed by `RulesetSchema` again, so no overlay can produce rules the schema refuses.
- **Applied after the table's settings**, in `applySettings` (`config/src/settings.ts`), in the
  order of the config's keys, so a combination's ruleset never depends on the order they were
  ticked. Sudden death and Sprint override the rounds and lives the settings carry.
- **The mechanics are new ruleset fields that default to off** in the schema, as the towers'
  `enabled` and `skipAfterMisses` do, so every old recording replays and the default ruleset's
  hashes do not move. With no mutator chosen a match is the base game exactly.
- **Nothing new travels**: the merged ruleset is in the snapshot and the recording's header, as
  every ruleset is. A recording of a mutated match replays exactly. The ruleset's `mutators`
  names them (`applyMutators` sets it; empty by default), which is how the HUD, the end screen
  and a recording know which were played — the values above it are all the simulation reads.
- **The table carries `mutators: MutatorId[]`** in `MatchSettings`, optional so tables and
  tournaments saved before read as they were (protocol 49). `mergeSettings` refuses ids the config
  does not know and an excluded pair when given the mutators, as the room and `?mutators=` give
  them. The mutators' config is in the bundle (`bundle.mutators`); a `Room` takes it as an option,
  the shipped one when absent. The games browser lists a room's mutators by name.
- **Achievements count** under every mutator (the user's, 2026-12-02). Several get easier under
  one (§2.1).
- **Tournaments offer none**, at first: a tournament's save carries no mutators.
- **Headless**: `--mutators suddenDeath,sprint`; a dev page: `&mutators=suddenDeath,sprint`.

### 2.1 Achievements a mutator makes easier

Read against `docs/STEAM_ACHIEVEMENTS.md` §4 on 2026-12-02, for the user to decide whether to
leave them so: **Untouchable** (no life spent over a whole match) under Sprint's five rounds;
**Sole survivor** (everyone knocked out before the cap) under Sudden death; **Four of a kind**,
**Land grab** and **Kingdom come** (castles and ground held) under Sloppy masonry; **Bring the
house down** (40 walls in one combat) under Arsenal and Loose cannons.

### On screen

- **The lobby**: the host's Mutators button beside the towers' switch, naming the one chosen or
  counting them, opens a window (`client/src/mutators.ts`): a row a mutator, its name and line, a
  click turning it on or off at once, one excluded by a chosen one greyed with the reason. Mouse
  only, as everything is; not remembered between tables. The table's pills show the chosen ones
  to every seat, what each does on hover, and the rounds and lives as the match will play them.
- **In the match**: a flask after the round label, counted when several, their names on hover —
  the HUD bar's one thing that takes the pointer. Golden round's banner (§4.1) to come.
- **The end screen** shows their pills under the headline.
- Texts in every locale file (English, German, Hessian), or `locale.test.ts` fails.

## 3. Compatibility

**Only Easy patching and Purist exclude each other**: both write the size schedule, and Purist has
no one-cell piece by definition. Every other pair is allowed, harsh ones included (Sudden death
with Earthquake, Stiff pieces with Crazy tiles). Crazy tiles' piece comes from its own slot, not
from the size bands (§5.2), so it goes with both Easy patching and Purist.

`config.test.ts` merges **every allowed combination** — 13 mutators and one exclusion give some
6000, cheap to parse — and checks each against the schema. One headless bot match per mutator,
and one with all of them on (Easy patching not Purist), checks that nothing throws, that the match
ends, and that its recording replays exactly.

## 4. The values mutators and the small mechanics

The eight values mutators need no code beyond §2. Notes for the bots, who play legally under all of
them but not always well (the user's: bots are kept in mind, perfect play is not the priority):

- **Sloppy masonry**: the bots' minimum cut assumes the 8-connected escape flood, so they build a
  wall a little thicker than needed. It still seals.
- **Loose cannons**: the bots' guns are placed and their walls valued as if unsealed guns were
  inert; they waste nothing, but do not exploit it.

### 4.1 Golden round

`scoring.lastRoundFactor` (default 1; 2 under the mutator): the points banked at the resolution of
round `maxRounds` are multiplied by it — ground, guns and damage — in `scoreRound`, so the round's
results carry the multiplied points and every screen showing them shows the doubling. A match
ended earlier by elimination has no golden round. The final round's banner and stamp say Golden
round, "Every point counts ×2" over its Fire! (`finalRoundTitle`, `announcementLines`). Bots
ignore it.

### 4.2 Earthquake

`hazards.quake: { tiles: N } | null` (N 4 to start). As each build phase opens, before the
enclosure's refresh, each island not eliminated loses N of its own wall tiles, chosen from
`streamFor(seed, 'quake')` forked by round and island, in tile order. Only `Structure.Wall` —
never a gun, a tower or a castle; the Fortified Tower is a tower. Fewer than N wall tiles, all of
them go. No sweep of its own: wall a quake strands stays until the resolution's sweep, as wall a
shot strands does.

An event `walls_quaked` with the tiles (`sim/src/quake.ts`); the client plays each style's shot
impact on them, shakes the screen once if any was the person's (`&shake=` and reduced motion
respected), and a rumble of at most six quiet impacts. Bots repair as they repair a barrage. The
phase's plan made in the intermission (`ai.planning`) is rolled out on a copy of the match, which
steps the quake with it, so the plan already knows the damage; but the bot's check that the board
went as planned counted its wall before the quake, and every plan was dropped at its first piece
(59 phases of 60 in two matches) until the count took the quake's tiles off (`Bot.wallAtBuild`).

### 4.3 Stiff pieces

`build.fixedOrientation: boolean`. Each piece is dealt in an orientation drawn beside it: a
function of seed, round and queue index like `pieceAt`, with its own mixing, so it is the same for
every player and no state is added. `place_piece` with any other rotation is refused
(`wrong_orientation`; `dealtRotation` in `sim/src/pieces.ts`, `currentRotation` in
`placement.ts`). The client's ghost shows the piece as dealt, and the right button and the wheel do
nothing in the build phase, without a sound (there is no piece preview to put a lock on). The bots'
placement search (`ai/src/building.ts`, the rotation loops) tries only the dealt rotation; at Level
5 they played whole matches under it with no plan gone otherwise.

A known limit: the islands are mirrored copies, and a chiral piece in a fixed orientation is not
quite the same piece on a mirrored island. The base game has this too, softened by turning;
dealing each island the mirrored orientation would need per-island pieces, so it is not done.

## 5. The larger mechanics

### 5.1 Ice age

The campaign's ice (`sim/campaign/ice.ts`, CAMPAIGN §7) reused: frozen land takes no piece and no
gun, is not wall, and lasts a number of build phases, counted down as each battle opens.

`hazards.ice: { patches, patchSize, buildPhases } | null` (3 patches of up to 3 tiles, lasting 2
build phases). As each build phase opens, before the freezes are started, the patches are drawn
once on island 1's land in its own coordinates (`streamFor(seed, 'ice')` forked by round, each
patch grown a tile at a time) and stamped onto every live island (`sim/src/iceAge.ts`), so **every
island gets the same ice**. The match keeps no island placements, so each island's frame is found
from the land itself: its box laid over island 1's every way it may be mirrored, the one that
matches taken. A tile freezes only where the land is free and not frozen already, so the patches
differ where the islands' walls do. One event, `ice_formed`, with every tile: each style's frost on
each, and one frost sound.

The changes to the simulation, none of which changes a match without lasting ice:

- `match.ts` ages lasting ice as each battle opens in every match (`ageIce`, which does nothing
  without any), and as a build phase ends keeps lasting ice in every match, where versus play
  cleared every freeze.
- A gun is refused on lasting ice in every match (`canPlaceCannon`), where only a campaign asked.
- Every style already draws a freeze (the Frost Cannon's), and placements and bots already meet
  frozen tiles: at Level 5, whole matches with no plan gone otherwise.

### 5.2 Crazy tiles

`build.wildPiece: { slot, pieces: [{ name, weight }] } | null`. Position `slot` (3, the fourth
piece) of every round's queue is drawn from the wild pieces instead of the bag, by `pieceAt`, from
the same coordinates mixed apart from the bag's draw (`isWildSlot`). It is never part of the size
bands, so it goes with Easy patching and Purist.

**Passed over when it fits nowhere** (the user's, 2026-12-02): there is no discarding a piece, so a
wild piece that fits nowhere would end its holder's build phase. As a build phase opens and after
every placement, each player holding a wild piece is checked for any legal placement where they may
build, in the rotations the rules allow (`fitsAnywhere`, `passUnplaceable` in `placement.ts`);
finding none, the queue moves on to the next piece and an event `piece_skipped` brings the person a
callout. Only a player holding a wild piece is scanned, so it costs nothing the rest of the time.

**The shapes are the user's** (2026-12-02), eight cells each, appended to the catalogue after the
base shapes so every old piece keeps its id (`WILD_SHAPES` in `sim/pieces.ts`, drawn from pictures):

```
bar_8   c_8   stair_8   corner_8   h_8    ring_8   pyramid_8
####    ###   ##        ###        #  #   ###        #
####    #      ##       ###        ####   # #       ###
        #       ##      ##         #  #   ###      ## ##
        ###      ##
```

The ghost draws any piece's cells, and there is no piece preview; the bots search them as any piece
(their placement keys allow eight cells' offsets), at no cost a tick worth measuring: Level 5's
p99.9 was 13.5 ms with them, 15.6 ms without.

## 6. Grunts (M4, designed and built 2026-12-02)

Designed with the user on 2026-12-02. **No fixed camp** (the user's): a spawn point that never
moves is walled round once and the threat is gone. Instead the grunts come by sea, somewhere new
each time.

### 6.1 The landing

- **Every second round, a landing**: as the build phase of rounds 2, 4, 6, … opens, each live
  island gets a transport. A **growing wave** (the user's): 1 grunt at the first landing, one more
  at each after — 1, 2, 3, 4, 5 over a ten-round match (`hazards.grunts: { everyRounds: 2, first:
1, growth: 1, timing }`).
- **Where**: a coast tile drawn from the seed for that landing, in the island's own coordinates,
  and stamped onto every island through its frame (as Ice age's ice, `iceAge.ts`'s frames, §5.1),
  so **every island is landed on at the same spot**, and a different one each time. Drawn among
  island 1's land tiles with sea beside them; the landing point is the land tile, and the ship
  stands on the water beside it.
- **The ship** is the campaign's transport, each style's own drawing, there for the landing's build
  phase only: it appears as the phase opens, puts its grunts ashore one by one (the campaign's
  `landMs` apart) on the free tiles round its landing point, nearest first, and is gone as the
  phase ends. Not a target and not in the way: it is the sim's landing point drawn as a ship, not a
  campaign ship. Where every tile round the point is taken (wall built there), the grunts left wait
  aboard and land as tiles free up; whatever has not landed by the phase's end is lost.
- **No breeding** (the user's): the wave is all there is.

### 6.2 The grunts

As the campaign's (CAMPAIGN §6.3–§6.4), but each keeps to its island:

- In the build phase they walk towards **the nearest castle of the island they are on**, blocking
  pieces and guns where they stand.
- In each battle each strikes once, at a moment drawn for it, the wall tile it faces. **No taking
  castles** in versus.
- They stay from round to round until killed; a player's continue (the island wiped) and their
  elimination take their island's grunts away.

### 6.3 Killing them

- **By any shot landing on one**, and by being **walled in** (sealed ground clears them, the
  campaign's `clearWalledIn`). No points for either (the user's).
- **Every player may fire at their own island, in every match** (the user's, 2026-12-02): the
  refusal (`own_island`) was a guard against wasted clicks, and goes for good. A shot there harms
  none of their own structures (`strikable` already refuses them) and scores nothing, so outside
  Grunts it only costs the gun its reload. A teammate's island likewise, harmlessly, so a team can
  clear each other's grunts (to confirm with the user).

### 6.4 As built

- **State**: not moved out of the campaign after all. The grunts' code (`campaign/grunts.ts`) works
  on whichever holds the match's grunts — a campaign's fleet, or the mutator's raid,
  `state.raid` (`sim/src/raid.ts`: the grunts, the next id, this phase's landings) — so the
  campaign's state, its hash and its behaviour are untouched; the raid is hashed only where it
  exists, so every other match hashes as before. The timing is the campaign's in a campaign and
  `hazards.grunts.timing` otherwise; a castle is never taken, a kill scores nothing and nothing is
  counted outside a campaign. The raid travels in the snapshot (protocol 52) and in a bot's
  rollout copy.
- **Landings** (`openRaid`, `landRaid`, `closeRaid`): the spot drawn among island 1's coast tiles
  and carried to each island by `islandFrames.ts` (Ice age's frames, moved there); a grunt landed
  every `landMs` on the free tile nearest the point within `landingRadius` (2), nearest first;
  the ship gone at the phase's end with whatever was aboard. A continue or an elimination takes
  the island's grunts with it.
- **Walking to the island's own castles**: `towardsCastle` reads only the castles of the island
  the grunt stands on outside a campaign.
- **The client**: `CampaignMarks` draws `raidShips(state)` — each landing as a transport on the
  water beside its point, bow to the shore — and the raid's grunts, as a campaign's, in every style.
- **Fire at any island, in every match**: `fire` and the client's `mayTarget` lose both refusals;
  `own_island` and `teammate_island` stay in `Rejection` for old recordings.
- **Bots**: half their shots, while grunts stand on their island, go to the one nearest a castle
  that no shot of theirs is already falling on (`Gunner.gruntToShoot`); outside the mutator they
  draw nothing new, so every other match plays as before. Their pieces are refused where a grunt
  stands and their rollouts copy the raid: no plan went otherwise in Level 5 matches.
- **Measured** (two Level 5 matches of three bots): 45 grunts landed a match (1 to 5 a landing, on
  three islands), 22 and 30 killed — walled in 12 and 10, shot 10 and 20 — and 15 still standing at
  the end; but **only one wall smashed in the two matches**. A grunt sliding along a wall faces
  along it and strikes nothing (the campaign's rule, kept since turning them to the castle made
  them far too strong there). Weak as they are; for the users' play to judge, and to strengthen
  if wanted.

## 7. Order of work

1. **M1, the frame — built 2026-12-02**: the config, the schema, the merge in `applySettings`, `MatchSettings`'
   field and the protocol bump, the lobby's checklist and chips, the end screen, the texts, the
   combination test — and the eight values mutators with it, since they are only config.
2. **M2 — built 2026-12-02**: Golden round, Earthquake, Stiff pieces (protocol 50).
3. **M3 — built 2026-12-02**: Ice age, Crazy tiles (protocol 51).
4. **M4 — built 2026-12-02**: Grunts (§6, protocol 52).

Each stage is played by the users before the next is built.
