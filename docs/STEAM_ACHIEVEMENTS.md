# Bollfort's Steam achievements — the design and its packages

A design of its own beside [`STEAM.md`](./STEAM.md) until built, then retired into the ARCHIVE.
Begun 2026-11-12 while S4 waits on Valve; everything but the last package can be built and
tested before the App ID is ours. How the list was reached — the draft of 62, each judged against
the recordings, the user's review — is ARCHIVE 15zz.

## 1. What Steam achievements are

- **Set up in Steamworks, per app**: an API name (what the code calls), a display name and a
  description per language, two icons (achieved in colour, unachieved usually grey; 256 × 256
  recommended, 64 × 64 the least) and a hidden flag. The partner site imports and exports the list
  as CSV and takes icons in bulk.
- **Stats**: integers kept per player by Steam. An achievement may name a stat and a range, and
  Steam shows its progress; the game may pop it up at milestones (`IndicateAchievementProgress`).
- **Unlocking**: `SetAchievement`, then `StoreStats`; Steam's toast in its overlay (not drawn on the
  Linux desktop, STEAM.md §3.3). Kept through an offline session; with Steam not running, nothing
  unlocks.
- **Our binding**: `steamworks.js` 0.4.0 has `achievement.activate / isActivated / clear` and
  `stats.getInt / setInt / store / resetAll`, but not `IndicateAchievementProgress`, which `koffi`
  can call as it calls the lobby list (`steamLobbyFinder.ts`).
- **Limits**: 100 achievements at first. Until the app reaches Valve's threshold for Profile
  Features it is "Profile Features Limited" — achievements unlock but count for nothing on
  profiles; free games often stay so. These achievements are for our players' enjoyment, and
  farming them is no concern of ours.
- **Permanent once published**: an API name cannot change once players hold it. Trim before
  launch, not after.

Sources: Steamworks' [Achievements](https://partner.steamgames.com/doc/features/achievements),
[its guide](https://partner.steamgames.com/doc/features/achievements/ach_guide),
[Stats](https://partner.steamgames.com/doc/features/achievements/stats_guide),
[ISteamUserStats](https://partner.steamgames.com/doc/api/ISteamUserStats).

## 2. The decisions (the user's, 2026-11-12)

- **57 achievements**, the list of §4 and §4.4: the 35 chosen, Rock solid for the Fortified Tower,
  kept as the tenth tower (2026-11-22), Basic training for the tutorial (2026-11-22,
  docs/TUTORIAL.md §6), the campaign's thirteen (2026-12-02, §4.3), and Up in flames and Boo!
  for the Ring of Fire and the Haunted Tower, kept as the eleventh and twelfth (2026-12-11), and the
  battle royale's five (2026-12-14).
- **Both modes in one list, balanced rather than doubled** (the user's, 2026-12-02): what reads
  the same in the campaign counts there too (§4.2) — among them the ten towers' own, since the
  campaign's ten towers are ten of versus play's twelve — and the campaign adds only what versus
  play cannot give. 19 versus play's alone, 20 either mode's, 13 the campaign's.
- **Bot matches count**, with no level floor unless an achievement names one; floors are Level 5
  or Level 8, never Level 10.
- **Grind in reason**: a stat asks for some 10–20 matches of ordinary play, never 100 or more.
- **Special towers are a core feature**: each of the twelve has its own achievement.
- **No hidden achievements, none about the looks** (styles are subjective and hard to track).
- **Online achievements few**: Among friends, and All hands on deck for a co-op campaign level
  cleared (2026-12-02); every other one reachable alone.
- **No name the same as an end-screen award's**, in either language (Wrecker / Abrissbirne,
  Landlord / Großgrundbesitz, Castle collector / Burgensammlung, Iron wall / Eiserne Mauer,
  Comeback / Aufholjagd, Front-runner / Spitzenreiter, Photo finish / Fotofinish, Last stand /
  Letztes Gefecht, Phoenix / Phönix, Late bloomer / Spätzünder, Artillerist / Artillerie, Steady /
  Beständig, _X_'s nemesis / Erzfeind von _X_, Mason / Maurermeister). Puns where they suit.
- **Thresholds from the recordings, no soaks.**
- **The battle royale's five** (the user's, 2026-12-14, §4.4): Make the cut, Final five, Last
  castle standing, Side by side and Survival of the fittest, chosen from a draft of ten. A place
  counts only in a game begun by **16** players or more — not 32, so a player whose machine cannot
  host 32 can still earn them alone.

## 3. The rules every achievement follows

1. **Where**: only in the Steam build, with Steam running (`SteamInfo.ready`). The browser, the
   GitHub builds and a dev server unlock nothing.
2. **Which matches count**: any match the player sits in, local or online, any table size, teams
   or none, special towers on or off, and any campaign level of a campaign played from its
   screens. **Never**: the demo, a watched match (`&watch=1`), a tournament's quick rolls, the dev
   parameters (`&snapshot`, `&speed`, `&autopilot`, `&round`, and a campaign level opened alone:
   `?campaign=1`, `&level`, `&upgrades`, `&tower`), the tutorial and the campaign's training (each
   only its own), nor a seat while a bot plays it for an absent person — a feat must be the
   person's own moves, and a result needs the person seated at the end.
3. **A level floor** means every **opponent** bot is at that level or above; an opponent who is a
   person always passes; teammates do not matter.
4. **A win** is the player's team winning, alone; a draw is no win. "You" in a team match means
   the player's own seat unless it says "your team". In the campaign a feat is the seat's own (a
   ship sunk is the sinker's), a level cleared or a campaign won the team's: every person seated
   at its end earns it, a co-op guest as the host. A campaign is won when its final battle is
   cleared, whoever sat at the levels before.
5. **Detected on the player's own page** from the simulation every page replays exactly — the
   events of `MatchEvent` and the state at each resolution. Nothing new on the wire, nothing
   trusted from anyone else, nothing in the sim changed; pure functions with tests, as
   `awards.ts` is.
6. **Thresholds in config** behind a schema (no rule hardcoded).

## 4. The 57

Difficulty: **E** most players within their first few matches; **M** a skilled player in a fair
share of matches, a casual one now and then; **H** a skilled player's goal; **stat** across
matches, with a progress bar. Of the 52 below 20 E, 18 M, 7 H, 5 stats; with the battle royale's five
(§4.4), 21 E, 19 M, 9 H, 6 stats. The mode is **V** versus play's alone,
**C** the campaign's, **both** either's (§4.2).

"Recordings" is what the recordings of 2026-09-28 to 2026-10-23 show: from the detector itself
(AC2, `--replay recordings/ --achievements`) over the 20 that replay exactly — Thomas 19
seat-matches (his "You" and "Du" counted as his), about a Level 5–6 player, and Mausica 9, about
Level 2–3: the share of matches in which each met the condition — or else from ARCHIVE 15zz's
first measurement over all 34, or what the towers' rules say where they were not recorded.

| #   | English              | German                     | API                 | Condition                                                                                                                       | Diff | Mode | Recordings                                                                        |
| --- | -------------------- | -------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---- | ---- | --------------------------------------------------------------------------------- |
| 1   | Breaking ground      | Erster Spatenstich         | `FIRST_MATCH`       | Finish a match or a campaign level                                                                                              | E    | both | —                                                                                 |
| 2   | King of the castle   | Burgherr                   | `FIRST_WIN`         | Win a match                                                                                                                     | E    | V    | Thomas won 74%, Mausica 67%                                                       |
| 3   | Pocket money         | Taschengeld                | `POCKET`            | Hold a pocket — sealed ground with no castle — at a resolution                                                                  | E    | both | Thomas 86%, Mausica 79%                                                           |
| 4   | Just in time         | Auf den letzten Drücker    | `JUST_IN_TIME`      | With no castle sealed, seal one with a piece laid in the overtime                                                               | E    | both | Thomas 53%, Mausica 56%                                                           |
| 5   | Knock knock          | Klopf, klopf               | `FIRST_BREACH`      | A shot of yours opens a rival's sealed castle: sealed before it, open after                                                     | E    | V    | Thomas 79%, Mausica 100%                                                          |
| 6   | Read the manual      | Wer lesen kann …           | `READ_THE_MANUAL`   | Open every page of How to play                                                                                                  | E    | both | —                                                                                 |
| 7   | Four of a kind       | Alle viere                 | `FULL_ESTATE`       | Hold all four castles of your island sealed at a resolution                                                                     | M    | V    | Thomas 47%, Mausica 22%                                                           |
| 8   | Land grab            | Landnahme                  | `LAND_GRAB`         | Hold **150** tiles of territory at a resolution                                                                                 | M    | V    | Thomas 58%, Mausica 11%                                                           |
| 9   | Kingdom come         | Königreich                 | `EMPIRE`            | Hold **220** tiles at a resolution                                                                                              | H    | V    | Thomas 11% (2 of 19), Mausica none                                                |
| 10  | Seal of approval     | Gütesiegel                 | `SEAL_OF_APPROVAL`  | Castles sealed at resolutions, **200** in all                                                                                   | stat | both | a match: Thomas 20, Mausica 12 — about 10 and 17 matches                          |
| 11  | Bring the house down | Kein Stein auf dem anderen | `BIG_BARRAGE`       | Destroy **40** walls in one combat phase                                                                                        | M    | V    | Thomas 68%, Mausica none (best 27)                                                |
| 12  | Lights out           | Licht aus                  | `LIGHTS_OUT`        | A rival spends a life after a combat phase in which you destroyed more of their wall than anyone                                | E    | V    | Thomas 73%, Mausica 64%                                                           |
| 13  | Demolition crew      | Fachbetrieb für Rückbau    | `DEMOLITION_CREW`   | Walls destroyed, **2,500** in all                                                                                               | stat | V    | a match: Thomas 234, Mausica 135 — about 11 and 19 matches                        |
| 14  | Seasoned             | Gut gewürzt                | `SEASONED`          | Win a match (Level 5 floor)                                                                                                     | M    | V    | Thomas won all 5 of his free-for-alls against Level 5                             |
| 15  | Warlord              | Feldherr                   | `WARLORD`           | Win a match (Level 8 floor)                                                                                                     | H    | V    | not recorded                                                                      |
| 16  | Untouchable          | Unantastbar                | `UNTOUCHABLE`       | Finish a whole match never spending a life                                                                                      | H    | V    | no person in 29 full matches; Level 3–4 bots 27%, Level 5 6%                      |
| 17  | Sole survivor        | Allein auf weiter Flur     | `SOLE_SURVIVOR`     | Win by knocking everyone out, before the round cap                                                                              | H    | V    | 2 of 20 matches ended so, both won by bots                                        |
| 18  | Good neighbour       | Gute Nachbarschaft         | `GOOD_NEIGHBOUR`    | A teammate's castle is sealed at a resolution with your blocks in its wall                                                      | E    | both | Thomas 5 of his 19 matches, Mausica 1 of 9                                        |
| 19  | In good company      | In guter Gesellschaft      | `IN_GOOD_COMPANY`   | Win a team match                                                                                                                | E    | V    | Thomas's teams won 9 of 13                                                        |
| 20  | Season ticket        | Dauerkarte                 | `SEASON_TICKET`     | Play a tournament to its end                                                                                                    | E    | V    | not recorded; some 5–8 matches                                                    |
| 21  | Champion             | Pokalheld                  | `CHAMPION`          | Win a tournament                                                                                                                | M    | V    | not recorded                                                                      |
| 22  | Invincible           | Ungeschlagen               | `INVINCIBLE`        | Win a tournament without losing a match                                                                                         | H    | V    | at Thomas's 74% a match, about one tournament in six                              |
| 23  | Special delivery     | Sonderlieferung            | `SPECIAL_DELIVERY`  | Buy a special tower                                                                                                             | E    | both | —                                                                                 |
| 24  | Tower of Babel       | Turmbau zu Babel           | `ALL_TOWERS`        | Buy each of the twelve towers at least once                                                                                     | stat | both | one kind a match: twelve matches with towers on                                   |
| 25  | Big bang             | Urknall                    | `BIG_BANG`          | One Big Bertha shot destroys **4** walls; in the campaign deals **4** hits to ships and grunts                                  | M    | both | rules: the `plus5` crater takes 3 of a plain wall, 4–5 at a corner or a thick one |
| 26  | Heavyweight          | Schwergewicht              | `HEAVYWEIGHT`       | The Biggest Bertha's one shell destroys **10** walls; in the campaign sinks **2** ships                                         | M    | both | a Level 5 bot's best: 10 at cost 2                                                |
| 27  | Zoning laws          | Bebauungsplan              | `ARCHITECT_ZONING`  | Own three Architects at once, no tile within reach of two of them                                                               | M    | both | the user's design: placement, three rounds of buying                              |
| 28  | Look, no hands!      | Freihändig                 | `HANDS_FREE`        | A missile from your Drone Tower opens a rival's sealed castle (2026-11-20, in Rapid fire's place); in the campaign sinks a ship | M    | both | bots: Level 5 cost 3 in 8 of 8 matches, cost 2 4 of 8; Levels 3 and 8 half        |
| 29  | Chain reaction       | Kettenreaktion             | `CHAIN_REACTION`    | One Lightning strike destroys **3** walls; in the campaign strikes **3** ships and grunts                                       | M    | both | a Level 5 bot's best: 4 at cost 3; cost 2 strikes 3 at most                       |
| 30  | Straight through     | Voller Durchblick          | `STRAIGHT_THROUGH`  | One Laser beam clears **3** walls; in the campaign pierces **3** ships and grunts                                               | M    | both | rules: cost 3 only, the third wall half the time                                  |
| 31  | Cold shoulder        | Kalte Schulter             | `COLD_SHOULDER`     | A rival spends a life in a build phase with a tile of theirs your Frost Cannon froze                                            | M    | V    | soaks: a freeze cost a round in some 5% of rounds (SPECIAL_TOWERS.md §5 FR)       |
| 32  | Sweet dreams         | Schlaf, Kindlein, schlaf   | `SWEET_DREAMS`      | One Lullaby shot puts **3** guns to sleep                                                                                       | E    | V    | Thomas did it in his one Lullaby match                                            |
| 33  | Bass drop            | Mit Wumms                  | `BASS_DROP`         | One Subwoofer wave clears **3** walls; in the campaign strikes **3** ships and grunts                                           | E    | both | rules: three lanes at cost 3, each clearing the first wall it meets               |
| 34  | Rock solid           | Felsenfest                 | `ROCK_SOLID`        | Own **3** Fortified Towers at once, each laid over at least **2** of your own wall blocks (2026-11-22)                          | M    | both | the user's design: placement, three rounds of buying; not recorded                |
| 35  | Up in flames         | In Flammen aufgegangen     | `UP_IN_FLAMES`      | One Ring of Fire burns **4** walls; in the campaign sinks **2** ships (2026-12-11)                                              | E    | both | bots, Level 5: every match with the ring, either cost; campaign 90 %, 100 %       |
| 36  | Boo!                 | Buh!                       | `BOO`               | A ghost of your Haunted Tower opens a rival's sealed castle; in the campaign one ghost's strike sinks **2** ships (2026-12-11)  | M    | both | bots, Level 5: cost 2 84 %, cost 3 50 % of matches; campaign 35 %, 65 %           |
| 37  | Towering victory     | Turmhoch überlegen         | `TOWERING_VICTORY`  | Win a match, or clear a campaign level, in which you bought **3** towers                                                        | M    | both | Thomas bought 3 and won in his one tower match                                    |
| 38  | Among friends        | Unter Freunden             | `AMONG_FRIENDS`     | Finish an online match or campaign level with another person at the table                                                       | E    | both | 17 of 34 recordings are rooms                                                     |
| 39  | Basic training       | Grundausbildung            | `TUTORIAL`          | Finish the tutorial (docs/TUTORIAL.md), never counted from any other match                                                      | E    | V    | —                                                                                 |
| 40  | Sea legs             | Seefest                    | `CAMPAIGN_TRAINING` | Finish the campaign's training (docs/CAMPAIGN_TUTORIAL.md), never counted from any other match                                  | E    | C    | —                                                                                 |
| 41  | Hold the shore       | Die Küste gehalten         | `LEVEL_CLEARED`     | Clear a campaign level                                                                                                          | E    | C    | bots, a level: L3 46 %, L6 67 % (co-op 54 %, 92 %)                                |
| 42  | Victory at sea       | Sieg zur See               | `CAMPAIGN_WON`      | Win a campaign: its final battle cleared, any difficulty                                                                        | M    | C    | bots, whole campaigns: L3 0 of 12, L6 4 of 12 (co-op 1 and 5 of 6)                |
| 43  | Old salt             | Alter Seebär               | `CAMPAIGN_VETERAN`  | Win a campaign on Veteran or Legend                                                                                             | H    | C    | —                                                                                 |
| 44  | Legendary            | Legendär                   | `CAMPAIGN_LEGEND`   | Win a campaign on Legend                                                                                                        | H    | C    | —                                                                                 |
| 45  | All hands on deck    | Alle Mann an Deck          | `ALL_HANDS`         | Clear a campaign level with another person at the table: every person seated earns it                                           | E    | C    | bots in co-op: as Hold the shore, 54 % and 92 %                                   |
| 46  | Thaw                 | Tauwetter                  | `FROST_SUNK`        | Your strike sinks a frost ship                                                                                                  | M    | C    | bots, a level: L3 3 %, L6 34 % (frost ships come late)                            |
| 47  | Return to sender     | Zurück an den Absender     | `RETURN_TO_SENDER`  | Your strike sinks a transport before it puts a grunt ashore                                                                     | E    | C    | bots, a level: 81–86 %                                                            |
| 48  | Kettled              | Eingekesselt               | `KETTLED`           | Wall in **6** grunts with one piece                                                                                             | M    | C    | bots, a level: L3 19 %, L6 21 % (co-op 31 %, 25 %)                                |
| 49  | Broadside            | Breitseite                 | `BROADSIDE`         | Sink **8** ships in one combat phase                                                                                            | M    | C    | bots, a level: L3 12 %, L6 45 % (co-op 22 %, 46 %)                                |
| 50  | Mind the mine        | Vorsicht, Mine!            | `MIND_THE_MINE`     | A sea mine of yours sinks a ship                                                                                                | E    | C    | bots, a level: 10 % and 24 %, most of all with Sea mines                          |
| 51  | Davy Jones's locker  | Ab auf den Meeresgrund     | `DAVY_JONES`        | Ships sunk, **300** in all                                                                                                      | stat | C    | bots, a level: L3 15, L6 24 — some 13–20 levels                                   |
| 52  | Fully rigged         | Voll getakelt              | `FULLY_RIGGED`      | Take each of the six upgrade cards at least once                                                                                | stat | C    | two or three an ordinary campaign: three or four campaigns                        |

**Zoning laws** (27): the reach is the Architect's own (`inRepairReach`, 2.2 at cost 2 and 2.6 at
cost 3, from the footprint's centre); "no tile within reach of two" is checked on the board as the
third is placed, and while all three stand.

**Rock solid** (34): a Fortified Tower counts when it was laid over at least two of its owner's
wall blocks — the board no longer shows them once it stands, so the placement says how many
(`wallsCovered` on `cannon_placed`) — and while it stands; a continue wipes it with the island.
Earned as the third such tower is placed. The user's condition (2026-11-22): rivals shooting at
the tower, first proposed, would have asked them to play badly.

**Up in flames and Boo!** (35, 36; the user's, 2026-12-11, when the Ring of Fire and the Haunted
Tower were kept): a ring's walls are those it burns (`ring_burnt`), a Fortified Tower's stone hit
for nothing not one; a ghost's breach is Knock knock's, read as Look, no hands! reads a missile's.
The walls rings and ghosts take count for every achievement a shot's walls do — before, they
counted for none, not even Demolition crew. Up in flames is easy, the user's: Level 5 bots burnt
four walls with one ring in every match they had it, at either cost, and only the cost-3 ring can
burn more (5.5); with it, five or six walls and three ships made 100 % and 30 %, and the cost 2 never.

### 4.1 The stats

Integers kept by Steam: `castles_sealed` (10), `walls_destroyed` (13), and `towers_bought` with
`towers_bought_count` (24, a bitmask by tower kind and its count — the count is the progress
Steam shows, the mask makes each tower count once). The count is of the twelve towers played
(`COUNTED_KINDS`): the Rapid Cannon, retired for the Drone Tower (2026-11-20), keeps its bit in the
mask, which no match sets any more, and counts for nothing; the Fortified Tower, kept after its
trial (2026-11-22), counts as any. Steam is the store of truth: nothing is kept beside it,
so a match played with Steam not running counts for nothing.

The campaign's (2026-12-02): `ships_sunk` (51), and `upgrades_taken` with `upgrades_taken_count`
(52, a bitmask by `UPGRADE_KINDS` and its count, as the towers'). An upgrade counts once the
player plays a level with it: the detector reads it from the level's ruleset (`carry.upgrades`),
so nothing on the campaign's screens reports it, and an upgrade taken after a campaign's last
offer still counts at the next level played. `castles_sealed` counts campaign levels too;
`walls_destroyed` does not (there are no rivals' walls, and Demolition crew is versus play's).

### 4.2 Either mode's (2026-12-02, the user's)

The twenty marked **both** count in versus play and in any campaign level, under one API name
and one description naming both readings. Reading versus play's conditions in the campaign:

- **Breaking ground**: a campaign level played to its end, cleared or lost.
- **Pocket money, Just in time, Seal of approval**: the seat's own resolution, as in versus play;
  in co-op its castles are those `castleHolders` dealt it (CAMPAIGN §6.1).
- **Good neighbour**: on the team's one island, a block the seat laid, still standing, bordering
  the sealed ground of a castle a teammate holds at the resolution.
- **Among friends**: an online match or campaign level with another person at the table.
- **Special delivery, Tower of Babel, Zoning laws, Rock solid**: towers bought as in versus play;
  in the campaign only those the Special tower card brings, so Tower of Babel needs versus play for
  the Frost Cannon and the Lullaby, which the campaign never offers.
- **Towering victory**: in the campaign a level cleared with three towers bought in it.
- **The towers' strikes at sea**: what one strike does to the fleet — Big bang's **hits** (a hit
  on a ship by its cross, each grunt killed a hit; a ship's hits counted as they rise, so a ship
  hit before counts only what this shell added), Heavyweight's **ships** sunk by one shell, Chain
  reaction's, Straight through's and Bass drop's **targets** (ships and grunts struck, each once)
  — and Look, no hands!'s ship sunk by a drone's missile, Up in flames's **ships** sunk by one
  ring and Boo!'s by one ghost's strike. The sim names what struck every ship
  hit, ship sunk and grunt killed (`by`, a `Strike` on those events: a shot by its kind and id, a
  wave by its id, a ring by its id, a ghost by its shot's id, a mine, an Architect, a piece),
  never hashed nor sent; the numbers are each
  tower's own versus thresholds, checked against its levers by `achievementProblems`.

### 4.3 The campaign's (2026-12-02, the user's)

Thirteen, after the analysis of 2026-12-02 (the list above was a third towers, and a campaign
copy of everything would have doubled it): the training, progression by difficulty — any, Veteran
or Legend, and nothing for Easy alone beyond Victory at sea — co-op, the fleet's kinds and the
two upgrades' feats that are new, and two stats. Not made: a leaderboard's place (the boards are on
this computer only, so the first finished campaign is first), a campaign without a continue
(Legend has none), nor a level without a castle taken.

- **All hands on deck** (the user's): every person at a co-op level cleared, guest or host.
- **Victory at sea, Old salt, Legendary**: the final battle (`level` 5) cleared, by the level's
  `difficulty` in its ruleset; whoever sits at it earns them.
- **Return to sender**: a transport that put no grunt ashore. A grunt landed names its transport
  (`from` on `grunt_landed`; one brought beside another names none).
- **Kettled**: grunts killed walled in on one tick by the seat's piece (one piece a tick each).
- **Broadside**: ships the seat sank between a combat phase's opening and the next build phase's,
  its shots landing after the clock included, as Bring the house down counts.
- **Mind the mine, Look, no hands!**: a ship sunk by the seat's mine or drone, the sinking hit
  theirs.

**Thresholds** — no person's campaign level is among the recordings yet, so they are set from bot
campaigns of Normal by the Level 3 and Level 6 bots, the users' own levels (`--campaign all --achievements`, which reports
each seat-level's achievements and the counts below), to be checked against the users' recordings
once there are some (`--replay recordings/ --achievements`). Twelve whole campaigns by each solo
and six by a pair of each, 67 to 85 seat-levels a cell (2026-12-02):

| Share of seat-levels reaching at least n | 2       | 4     | 5     | 6     | 8     |
| ---------------------------------------- | ------- | ----- | ----- | ----- | ----- |
| Grunts walled in by one piece, L3 / L6   | 40/42   | 25/31 | 19/25 | 19/21 | 12/16 |
| the same in co-op                        | 53/45   | 41/36 | 35/32 | 31/25 | 26/21 |
| Ships sunk in one combat phase, L3 / L6  | 97/100  | 76/86 | 57/76 | 40/73 | 12/45 |
| the same in co-op                        | 100/100 | 74/92 | 62/84 | 46/76 | 22/46 |

**Kettled at 6**: a fifth of levels, so a few times a campaign for either. **Broadside at 8**:
five or more was most levels even for Level 3; eight is a level in eight for Level 3 and nearly
one in two for Level 6, a medium. **Davy Jones at 300**: 15 and 24 ships a seat-level, some 13 to
20 levels, two or three campaigns — §2's grind. Return to sender was earned in 81–86 % of levels,
so easy, and Thaw in 3 % of Level 3's (frost ships come in the last levels, which Level 3 rarely
reaches), so medium. Of the towers at sea, Chain reaction came in co-op only (8 %), Straight
through and Bass drop not at all: a bot took those towers too seldom to say.

### 4.4 The battle royale's (2026-12-14, the user's; AC7)

Five of the mode's own, mode **R**, on a field of dusk as the campaign's are on the sea. Chosen from
a draft of ten (the user's): not taken were Carry on (a Duos win after one's partner went out —
nearly every Duos win so far, BATTLE_ROYALE §8.5), By a whisker, From the brink, Wire to wire and a
stat of rivals sent out.

| #   | English                 | German                   | API                   | Condition                                                                         | Diff | Mode |
| --- | ----------------------- | ------------------------ | --------------------- | --------------------------------------------------------------------------------- | ---- | ---- |
| 53  | Make the cut            | Weiterkommen             | `ROYALE_CUT`          | Still in after the first cut (in Duos, your team)                                 | E    | R    |
| 54  | Final five              | Unter den letzten Fünf   | `ROYALE_FINAL_FIVE`   | Among the last **5** players left (in Duos, your team among the last **3** teams) | M    | R    |
| 55  | Last castle standing    | Letzte Bastion           | `ROYALE_WIN`          | Win a battle royale in Solo                                                       | H    | R    |
| 56  | Side by side            | Seite an Seite           | `ROYALE_SIDE_BY_SIDE` | Win a battle royale in Duos with both partners still in                           | H    | R    |
| 57  | Survival of the fittest | Das Gesetz des Stärkeren | `ROYALE_OUTLASTED`    | Players outlasted, **150** in all                                                 | stat | R    |

- **Sixteen players or more** (`minEntrants` 16, the user's): the first four count only in a game
  begun by at least sixteen players, people and bots — in Duos eight teams. Not 32: a host whose
  machine cannot run 32 must still earn them alone. The stat needs no floor, since a small game
  gives few players to outlast.
- **Players outlasted** (`players_outlasted`): every player who went out in a round before the one
  you went out in; still in at the end, every player out — in Solo every other entrant. In Duos
  counted by players, your partner among them should they go out first; counted once your team is
  out or the game won. 150 (the user's; 300 was drafted): an average place outlasts about 15 of 32
  and 7 of 16, so some ten games of 32 or twenty of 16, §2's grind.
- **Side by side** is hard by design: in BRT1 every winning duo, nine of nine, had lost a member.
- **The standings are trusted** (the user's, 2026-12-14): a place, the cut and a win are the
  coordinator's, not any one board's sim, so the first four read the standings the page hears
  (`RoyaleClient.history`, as the end screen does) — the one exception to §3's rule 5.
- **No level floor, and every one earnable against bots alone** (the user's, 2026-12-14).
- **Versus play's achievements count on a battle royale's boards** (the user's, 2026-12-14): the
  detector watches each board the page plays — the own (or duo's) board and each battlefield — for
  the person's seat. Counting there as on any versus board: Breaking ground (a battle royale played
  until one goes out or it ends), Pocket money, Just in time, Knock knock, Four of a kind, Land grab,
  Kingdom come, Seal of approval, Bring the house down, Demolition crew, the twelve towers', Towering
  victory (three towers bought in a battle royale won), Among friends (an online battle royale with
  another person in it), Sweet dreams, and in Duos Good neighbour. **Lights out** is read as a
  rival **going out**, failed or cut, after a combat phase in which you destroyed more of their
  wall than anyone, there being no lives to spend; **Cold shoulder** as a rival failing to seal
  after the battle in which your Frost Cannon froze a tile of theirs. Both are read from the
  standings, the rival going out on a board of their own. Not counting, since the mode has their own or cannot give them: King of the
  castle, Seasoned, Warlord, Untouchable, Sole survivor, In good company and the tournaments'.
- **Thresholds**, battle royales not being recorded, from the harness's bots (`royale.ts --out`,
  2026-12-14): forty games of 16 bots of Levels 3–6 in Solo, forty in Duos, twenty of 32 bots of
  Levels 3–8. The share of a level's seat-games earning each, Level 3 / Level 6 (Mausica's level,
  Thomas's), and players outlasted a game:

  | Seat-games                | Cut     | Final five | Win    | Side by side | Outlasted |
  | ------------------------- | ------- | ---------- | ------ | ------------ | --------- |
  | Solo, 16 (L3–6)           | 32 / 97 | 6 / 45     | 1 / 7  | —            | 2.2 / 8.9 |
  | Solo, 32 (L3–8)           | 14 / 98 | 2 / 14     | 2 / 2  | —            | 1.7 / 17  |
  | Duos, 16 (L3–6, bot pair) | 51 / 92 | 15 / 57    | 5 / 16 | 2 / 6        | 3.7 / 8.2 |

  So Make the cut is easy for Level 6 at once and for Level 3 within a few games; Final five a
  medium; the two wins hard. In Duos a person's partner is a bot at the top of the range, which
  these bot pairs were not, so a weaker person does better there than Level 3 here. Survival of
  the fittest at 150 is some 17 games of 16 or 9 of 32 for Level 6, and many more for Level 3,
  who goes out early (the user's number, kept).

- **Built** (AC7, 2026-12-14): `RoyaleAchievementWatcher` (`analysis/src/royaleAchievements.ts`)
  keeps an `AchievementWatcher` per board for the person's seat on it and reads the standings in
  effect; Rock solid's towers are kept by their place on the island (`overWall`, shared), since a
  move numbers guns afresh. The page's `RoyaleClient` tells it every step of every board it plays
  (`onStep`, the waiting board's as it is played ahead) and the standings as they change
  (`onStandings`); `RoyaleAchievements` in `steam/achievements.ts` sends what is earned and settles
  the stats once the person's team is out or the game won. The stat `players_outlasted` is new
  for AC5 to enter. Their icons stand on a field of dusk (`ROYALE_ONLY`). Checked whole by the harness
  (`royale.ts --achievements`, every seat watched as the page would): in a game of sixteen of
  Levels 3–6, Level 6's seats earned Make the cut, Lights out and versus play's feats, one of them
  the win; Level 3's Knock knock and, two in five, the cut.

## 5. The icons (decided 2026-11-12, the user's)

A picture of its own for every achievement, in one frame for all: the rim tells the difficulty —
bronze E, silver M, gold H, steel segmented like a progress bar for a stat — and the picture is
built from the game's own marks where one fits (the towers' emblems, the menus' trophy, the
awards' icons) or drawn new, filled and heavy so it reads at 64 px. Not drawn in the looks (§2).
SVG in `packages/client/src/achievementIcons.ts`, rendered by `?icons=achievements`, which makes
each locked grey icon from its coloured one; `npm run achievements -w @bollfort/storeart` writes
the PNGs at 256 px by API name and a contact sheet at 256, 64 and 32 px.

## 6. The packages

| Package | What                                                                                   | Needs our App ID          |
| ------- | -------------------------------------------------------------------------------------- | ------------------------- |
| **AC1** | The draft, judged against the recordings, reviewed: the 35 (done, 2026-11-12, 15zz)    | no                        |
| **AC2** | The definitions and their detection, pure and tested (done, 2026-11-12, 16a)           | no                        |
| **AC3** | The client and the desktop app's bridge to Steam (done, 2026-11-12, 16c)               | no (480 for the plumbing) |
| **AC4** | The texts in English, German and Hessian; the icons (done, 2026-11-12, 16b)            | no                        |
| **AC5** | Steamworks: the achievements, stats, icons and texts entered; tried on the beta branch | yes                       |
| **AC6** | The campaign's: both modes in one list, thirteen new (done, 2026-12-02, §4.2–§4.3)     | no                        |
| **AC7** | The battle royale's five (§4.4): detection, texts in every language, icons (done)      | no                        |

- **AC2 — Definitions and detection — done** (ARCHIVE 16a). `config/achievements.json`, every
  achievement by its API name with its thresholds, behind a schema that names each key
  (`AchievementsConfigSchema`, `ACHIEVEMENT_IDS` in `packages/config`), and `achievementProblems`,
  which refuses what the ruleset makes impossible. The detector is `AchievementWatcher` in
  `packages/analysis/src/achievements.ts`, for one seat (`{ seat, levels }`, a person's level
  null) and what it already holds: fed `observe(state, events, present)` after every step, it
  gives what was earned (`drain()`) and the match's stats (`stats`). Beside it
  `statAchievements` over Steam's totals, `towersBoughtCount` for the towers' progress, and
  `tournamentAchievements` over a tournament's result. Read the manual is AC3's. Tested on ASCII
  boards and made-up events (`achievements.test.ts`); `--replay recordings/ --achievements` in
  the harness reports what each seat of the recordings would have earned.
- **AC3 — The client and the bridge — done** (ARCHIVE 16c, 2026-11-12), tried on 480 with
  `BOLLFORT_ACHIEVEMENTS=spacewar`: unlocks and stats reach Steam; `activate` stores by itself, so
  Steam's popup shows as an achievement is earned. As designed: The client feeds the detector as the match plays (§3's
  gates in one pure function) and handles what it alone sees — How to play's pages, a tournament's
  end. The desktop app's preload offers the page `achieve(id)`, `addStat(name, by)` and
  `markStat(mask, bit)`; `steamMain.ts` carries them out with `steamworks.js` and `koffi` for
  `IndicateAchievementProgress` at a stat's quarters, `store` once at a match's end (Steam
  rate-limits it). The plumbing tried on 480 against Spacewar's own achievements behind a dev
  switch — _to confirm_ which 480 still has.
- **AC4 — Texts and icons — done** (ARCHIVE 16b). `achievement.<id>.name` and `.desc` in
  `config/locale/` for all three languages, a description's numbers as placeholders named by its
  thresholds' keys (`achievements.test.ts`); the 35 icons and their locked twins (§5) in
  `assets/steam/achievements/`. The localisation writer moved to AC5.
- **AC5 — Steamworks.** With the App ID: stats and achievements entered, icons and texts uploaded,
  published, tried on the beta branch — [`STEAM_CHECKLIST.md`](./STEAM_CHECKLIST.md) §7. Whether a
  stat-linked achievement unlocks by itself at its maximum is confirmed here (the client calls
  `activate` as well either way). **Its files are ready** (2026-12-02): the entry sheet
  `assets/steam/achievements.md` — every stat and achievement in order, the English texts with
  their numbers filled in, the progress bars' stats and ranges, the icons' files, the German texts
  in a table of their own — written from the config by `write.ts achievements`, a test failing when
  it is stale; and `write.ts achievement-texts --from EXPORT --out FILE`, which takes the
  localisation file Steamworks exports once the achievements are entered, recognises its tokens by
  their English names, and writes English and German under them (the export's shape to be checked
  at the first upload).

- **AC6 — The campaign's — done** (2026-12-02, ARCHIVE 16zr). §4.2 and §4.3; the detector reads a
  campaign level (`VERSUS_ONLY`, `CAMPAIGN_ONLY` in `analysis/src/achievements.ts`), the client
  watches campaign levels as matches (`matchScreen.ts`) and sends Sea legs as the training ends
  (`trainingFinished`); three stats more for AC5 to enter; thirteen icons on a field of sea, in
  `assets/steam/achievements/` with Basic training's, missing there until now: all 50.

Order: AC2 and AC4 in either order, then AC3; AC5 after S4's App ID. No protocol, sim or
recording format change is expected; needing one would be a sign the design has gone wrong.
