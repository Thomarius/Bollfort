# Mutators

Optional rule variations for versus play, chosen by the host at the table, designed with the user
on 2026-12-02. Each is small: a few values of the ruleset, or one small mechanic. Any combination
may be played together, but for the one pair excluded in §3. **M1 and M2 built** (2026-12-02: the
frame, the eight values mutators, Golden round, Earthquake, Stiff pieces); M3–M4 not yet (§7). Retired into the ARCHIVE once all are.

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

`hazards.ice: { patches, patchSize, buildPhases } | null` (3 patches of 1–3 tiles, lasting 2
build phases, to start). As each build phase opens, the patches are drawn once in the island's own
coordinates (`streamFor(seed, 'ice')` forked by round) and stamped onto every island through the
pattern's translation and mirroring (`terrain.ts`), so **every island gets the same ice**. A tile
is frozen only where it is land with no structure and no ice already, so the patches differ where
the islands' walls do.

The changes to the simulation:

- `match.ts` ages the ice only in a campaign (`ageIce`, line 738) and clears every freeze when a
  phase ends in versus (line 851): both gates become "is there lasting ice".
- `freezeFromFleet` takes its duration from the campaign's rules; a shared `freezeLasting(state,
tile, builds)` is split out for both callers.
- Every style already draws a freeze (the Frost Cannon's), and placements and bots already meet
  frozen tiles.

### 5.2 Crazy tiles

`build.wildPiece: { slot, pieces: [{ name, weight }] } | null`. Position `slot` (3, the fourth
piece) of every round's queue is drawn from the wild pieces instead of the bag, by `pieceAt`, from
the same draw seed. It is never part of the size bands, so the size schedule is untouched.

**Skipped when it fits nowhere** (the user's, 2026-12-02): there is no discarding a piece, so a wild
piece that fits nowhere would end its holder's build phase. When it becomes the player's current
piece, and after every placement on that player's island while they hold it (a teammate may be
building there), the simulation checks for any legal placement on their island; finding none, the
queue moves on to the next piece and an event `piece_skipped` tells the client. A check is one
scan of the island per rotation, done rarely.

The shapes, 6–9 cells, odd but buildable with; to be chosen with the user:

```
crazy_c7   crazy_h7   crazy_stair8   crazy_ring8   crazy_s9    crazy_y6
###        #.#        #...           ###         ##...       ....#
#..        ###        ##..           #.#         .#...       #####
###        #.#        .##.           ###         .###.
                      ..##                       ...#.
                                                 ...##
```

They join `BASE_SHAPES` in `sim/pieces.ts`. Before building: check the piece preview, the ghost
and every style's corner piece cope with a piece wider than 3x3, and time the bots' placement
search on a 9-cell piece (its cost grows with the cells and rotations; the planning budget is
tight, CLAUDE.md's gotchas).

## 6. Grunts (a separate stage)

Built after everything above, as the most work (the user's, 2026-12-02). Kept short here; it gets
its own design pass before building.

- **A camp on every island**: an indestructible 2x2 structure on the land tile farthest from every
  castle, found in the island's own coordinates so it stands at the same place on each.
- **Every k rounds** (2 to start), as the build phase opens, n grunts (2 to start) come out beside
  it. They behave as the campaign's do (CAMPAIGN §6.3–§6.4): they walk towards the nearest castle
  while the walls are rebuilt, blocking pieces and guns where they stand, and strike once in a
  battle, smashing the wall they face. Taking an unheld castle is left out of versus at first.
- **Killed by any shot landing on one, and by walling them in** (the user's, 2026-12-02). Players
  may fire at their own island; a shot there harms none of their own structures, as a campaign
  shot at the team's own land already does (`strikable`). Whether a teammate's island stays
  refused is open.
- **The work**: grunts live in `CampaignState` and are driven behind `state.campaign !== null`,
  reading `ruleset.campaign.grunts`. They move into a slice of state and a ruleset field of their
  own, shared by the campaign and versus, hashed where they are today. The campaign keeps its
  behaviour and its rules; only the hash's layout may move, which old campaign recordings
  survive, since a recording replays only against the code that made it anyway.
- **Bots**: their pieces are refused where a grunt stands and their rollouts copy the grunts, so
  they build legally. They need to learn to aim at grunts on their own island, as the campaign's
  bots aim at ships (`FleetAim`).
- **Open**: does the camp count as land for territory? Does lifting the own-island refusal apply
  to every match (it was a guard against wasted clicks), or under Grunts only?

## 7. Order of work

1. **M1, the frame — built 2026-12-02**: the config, the schema, the merge in `applySettings`, `MatchSettings`'
   field and the protocol bump, the lobby's checklist and chips, the end screen, the texts, the
   combination test — and the eight values mutators with it, since they are only config.
2. **M2 — built 2026-12-02**: Golden round, Earthquake, Stiff pieces (protocol 50).
3. **M3**: Ice age, Crazy tiles (the shapes chosen with the user first).
4. **M4**: Grunts, after its own design pass.

Each stage is played by the users before the next is built.
