# The campaign's training

A guided level for players new to the campaign, designed with the user on 2026-12-02 and built the
same day; condensed the same day after the user's play-through (§7), and approved by the user
with its texts after a second (2026-12-02). It teaches what the campaign
adds to versus play and nothing of what the tutorial (`docs/TUTORIAL.md`) already teaches: placing
and firing cannons, building, turning, sealing and the corner rule are taken as known. Kept as the
training's reference, as `docs/TUTORIAL.md` is the tutorial's; how it was reached is in ARCHIVE 16zq.

## 1. The idea

**One scripted campaign level, on rails, of two rounds**, built as the tutorial is: a real match
through the real simulation, so nothing it teaches is untrue; every task has one outcome, any other
move is refused before it reaches the rules; **no clock runs**; notes hold the match still until
Continue, and a task is never interrupted by a note; no button is named in the words. Solo only, no
difficulty, Medieval for building and Night for combat whatever the menu has chosen. It takes 51 s
of play for someone who does each task the moment it is set and aims as a bot does (measured in the
test's play-through), some 25 s of it the phases' banners, plus eleven notes to read and six tasks:
two to four minutes, more for a player still learning to lead a ship.

**What it teaches**, in the order a new player is caught out by it (the analysis of 2026-12-02):

1. **Your own land may be shot**, and a shot never harms your walls — versus play refuses it.
2. **Walling grunts in kills them** — the strongest answer to them, which nobody finds by chance.
3. **A castle not walled in can be taken** by grunts, gone for the level — **and the level is not
   lost for it** (the user's, 2026-12-02): the team fails only when no castle at all is sealed.
4. **Ships move only in battle, in straight runs**: lead your shots; the dots are the hits left.
5. **Transports land grunts; frost ships leave ice**, and take five hits.
6. **Ice is not wall**: no piece goes on it, and a ring with ice in it is open — build round it.
7. **How a level ends**: the threat bar under its line, or the rounds outlasted. The bar is pointed
   at and explained before anything is asked, and the win put down to it (the user's, 2026-12-02:
   it had never been explained).

Only told, in the closing notes: the round limit, continues, and the upgrades between levels. Not
told at all: co-op's holding of castles, the points in detail, each upgrade and tower — their own
screens explain them (the cards' "?", the campaign's path and its badges). On screen the grunts are
"soldiers", as everywhere in the game.

**Its shape** (the user's, 2026-12-02): the two ways to beat soldiers side by side in one build
phase — one group walled in, the other left at a castle with no wall — and that castle's fall in
the next battle, watched close, before the player beats what is left with their guns.

## 2. Where it is offered

- **Once, on the first click of the main menu's New campaign** (the user's, 2026-12-02): a window
  "First time in the campaign?" with _Play the training_ and _Not now_, before the new campaign's
  screen (`training/offer.ts`); answered either way, it is not offered again, and never to someone
  who has played the training, nor in a browser driven by a script — as the tutorial's offer, under
  keys of its own (`bollfort.campaignTrainingOffered`, `bollfort.campaignTrainingDone`). _Not now_
  goes on to the new campaign's screen.
- **A Training button on the new campaign's screen, beside How to play**, marked as new until the
  training has been played to its end, as the menu's Tutorial button is.
- At its end, **New campaign** (that screen) or **Main menu**.
- `?campaignTraining=1` opens it at once (`&perf=1` holds the match as `bollfortTraining`, for a
  script driving it); `?campaignTrainingOffer=1` offers it again on New campaign's click.

## 3. The board

**Seed 103, one player, a coast along the south** (`training/layout.ts`, every place held to the
map by `director.test.ts`), three castles:

- **Your main castle** (23, 4) in the middle of the north, crowned, its ring whole, three guns in
  it. The two raiders break two blocks of its west side, (20, 3) and (20, 4); the frost ship freezes
  the middle of its south side, (24, 8).
- **The old ring's castle** (4, 12) on the coast in the west, in a ring written in **open on its sea
  side**: three blocks of its south side left out (3–5, 16), water right below them for a
  transport, and **a block inside each end of the gap** (2, 15) and (6, 15) — without them the
  blocks beside the gap had one neighbour each, a sweep of orphaned wall took them, the gap grew to
  five and the soldiers walked out (seed 67, the first build).
- **The lone castle** (38, 14) on the coast in the east, **no wall at all**, a shore below it where
  the second transport lies, the castle the nearest to it.

Found by trying 600 seeds for three castles so placed. Set up as the game would wherever a rule
allows (the castle chosen, the guns placed as actions, the ships brought by the script); written in
only where no rule could (the old ring and its two blocks). It opens as round 1's battle does.

## 4. The script

| Round | Phase   | Step        | Kind | Heading — what it says                                                                                                                                                 | Done when                               |
| ----- | ------- | ----------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| 1     | Combat  | `welcome`   | note | The campaign — no rival here: a fleet attacks from the sea; hold out level after level, alone or with two friends                                                      |                                         |
|       |         | `fleet`     | note | The fleet — two raiders and a frost ship, whose shots leave ice; the dots over a ship are the hits it still takes                                                      |                                         |
|       |         | `threat`    | note | The Threat bar, ringed — how strong the enemy still is; every ship and soldier adds, every one beaten takes away; the white mark is the line: below it the enemy flees |                                         |
|       |         | `sink`      | task | Sink the ships (count) — hint: ships move only in a battle, straight; aim ahead; a frost ship takes five hits                                                          | All three sunk                          |
|       | Build   | `repair`    | task | Repair your wall — the raiders' gap (marked), the line of two                                                                                                          | Both blocks in                          |
|       |         | `ice`       | task | Build around the ice — nothing is built on ice, and ice is no wall (marked), the line of three                                                                         | Your castle sealed                      |
|       |         | (ashore)    |      | (no card: the soldiers come ashore from two transports)                                                                                                                | All in, the old ring's at its castle    |
|       |         | `landing`   | note | Soldiers ashore! — they march to the nearest castle; some at a castle with no wall, the others inside an old wall                                                      |                                         |
|       |         | `wallIn`    | task | Wall them in — close the old wall's gap (marked), the line of three                                                                                                    | The piece placed: two soldiers gone     |
|       |         | `walledIn`  | note | Walled in! — the soldiers inside are gone, and that castle is yours now; the others stand at the castle with no wall                                                   |                                         |
| 2     | Cannons | `cannons`   | task | Place your cannons (count)                                                                                                                                             | All placed                              |
|       | Combat  | (siege)     |      | (no card, no move open: the camera close on the lone castle, 2.6×; a soldier's blow takes it)                                                                          | Taken, and 1.5 s looked at              |
|       |         | `fallen`    | note | A castle has fallen — each soldier strikes once a battle; a castle without a closed wall falls, gone for the level                                                     |                                         |
|       |         | `clear`     | task | Beat the enemy (count) — hint: you may fire at your own land; every enemy beaten lowers the Threat bar                                                                 | The last enemy beaten: the level clears |
|       | End     | (retreat)   |      | (no card: "The enemy flees in panic!", the game's own retreat, fireworks)                                                                                              | The retreat played out                  |
|       |         | `won`       | note | Victory!, the Threat bar ringed again — every enemy beaten took it below its line, and the enemy fled: how a level is won                                              |                                         |
|       |         | `outlast`   | note | Or hold out — every level also ends after a set number of rounds                                                                                                       |                                         |
|       |         | `continues` | note | Hold one castle — none walled in at a round's end and the level is lost; played again for a continue                                                                   |                                         |
|       |         | `upgrades`  | note | Upgrades — after some levels you choose one, kept for the whole campaign                                                                                               |                                         |
|       |         | `done`      |      | _Training complete_: **New campaign** or **Main menu**                                                                                                                 |                                         |

Between the steps of a phase and the next (`between`), the phase is let run to its end: a battle at
once, a build phase at once and without its overtime, none having run out.

Notes:

- **The ships' shots land before any of yours can** (the user's, 2026-12-02): the fleet's guns take
  turns by ship, one every 0.73 s, so all three scripted shots are fired within 2.2 s of the battle's
  start, and a shot in the air lands even if its ship sinks; the player's first shell lands after
  1.6 s and more, and no ship sinks to one. So the player fires at once, with no watching; a test
  holds that the gaps are made however soon they fire.
- **Every placement is exact** (the user's play-through, 2026-12-02: the line of three could be laid
  outside its gap, leaving more pieces to close it): a piece is let through only on the marked
  placement, its tiles exactly those — the line of two in the raiders' gap, a line of three round the
  ice (outside the ring, or inside where no gun stands), a line of three in the old wall's gap. A
  test lists every placement the rules would take and the rails let by, at each task.
- **The soldiers are given time**: the wall-in is asked only once every soldier is ashore and the
  old ring's stand at their castle, clear of the gap; a test waits thirty seconds more and none
  steps into it.
- **The castle's fall is the scene not to miss** (the user's): no card and no move while it comes,
  the camera close; the card explaining it once it has been seen; only then is the player let fire.
- **The threat bar** is ringed in the HUD's accent and pulses (`body.training-threat`, its own
  rule in `style.css`) while the `threat` and `won` cards speak of it; a test holds that the level
  ends with the threat under the line, as the `won` card says.
- **A help for leading**: after three misses its lead is marked — the tile to click for the ship as
  it sails now, the bots' own (`leadOnShip` in `packages/ai`, lifted out of `FleetAim` for it).
- **The gauge** is the level's own, with two of its levers set for the training
  (`trainingRuleset`): **the guns take nothing from the threat** (`threat.perCannon` 0) — at 7 a gun
  a few guns put the fleet under any line at once — and **the line is one soldier's weight** (4), so
  only the last enemy beaten takes the fleet under it and the level ends as a real one does, with the
  retreat and its banner. The round limit is six, never reached.
- **The fleet never falls silent** (the tutorial's rule, the user's): once its scripted shots are
  down the ships fire into the water just off the coast, breaking nothing.

## 5. How it is built

- **A sim change: a fleet script** (the user's choice over seeds and pools as they are,
  2026-12-02) — an optional `campaign.script` in the level's ruleset (`CampaignLevelSchema`),
  present in the training only, as `build.pieceScript` is in the tutorial only. With it absent every
  campaign path is as it was; the one state it adds, `scriptFired`, is hashed only where present, so
  no real level's hashes change. It replaces the fleet's chance where a lesson needs a certainty:
  - **Ships**: each its kind, its round and its tile, arriving all at once as that round's build
    phase opens (round 0, as the castles are chosen), in place of the wave and the spawn cursor — a
    transport may come right beside the shore, which spawn points never allow; ids in the script's
    order. Its runs in turn, back and forth, each its direction, tiles and speed, and its rest
    between, in place of `planRun`, whose length reads the battle's time left — which the director
    holds 60 s ahead while a task is open.
  - **Shots**: each battle's targets in order, whichever ship's turn it is, in place of the fleet's
    aim; then the splashes in turn.
  - **Grunts**: each one's blow at a set moment of every battle, or none (`smashMs`), in place of
    `campaign-smash`: the two transports land one soldier each in turn, the old ring's ids 0 and 2,
    the lone castle's 1 and 3, which stand facing it; 1 takes it 1.5 s into round 2's battle, 3's blow
    falls on its empty ground. How many land is the ruleset's own `grunts.allowance` (four, then
    none), so none are bred after.
  - The **pool** is the script's ships not yet arrived, so the threat counts them as a real pool.
- **The training's ruleset** (`trainingRuleset`): level 1's on Normal (`campaignRuleset`), solo, a
  coast with three castles, the script, the line of two and two lines of three dealt first
  (`build.pieceScript`, the tutorial's lever), no special towers, and the gauge's two levers above.
- **The director** (`client/src/training/director.ts`), pure and played through in a test, as the
  tutorial's: the steps, notes holding the match, the clocks held while a task is open — never an
  intermission's: the last gun placed ends its phase inside the action, and a hold on the next tick
  made each banner last a minute — which moves are let through, what is marked, the lead's help, the
  camera (close on the lone castle, at a zoom of its own), the card and its hint. The tutorial's
  match (`DirectedMatch` in `tutorial/session.ts`, now for any director), panel (its words passed
  in, `PanelTexts`) and `TutorialHooks` in the match screen (whose camera may now be a tile and a
  zoom) are shared.
- **Tests**: `training/director.test.ts` — the board; every ship, run and splash on open water and
  the ice's ways round on land; the whole training played through to the level cleared, every step
  in order, all five ships sunk, the lone castle taken, four soldiers beaten and the old ring's
  castle held; the ships' three shots landed though the player fires at once; every placement let
  through exactly the marked one; the soldiers never in the gap through thirty seconds, and only the
  old ring's walled in; the fall shown close with no move open before its card; the lead marked
  after the misses; the match held under a note; under three minutes of play.
  `sim/campaign/script.test.ts` — the script's arrivals, runs, targets and blows. Played through in
  a browser by a script, every step, and looked at.

## 6. Achievement and recordings

- **An achievement for finishing it** (the user's, 2026-12-02): designed together with the
  campaign's other achievements, an open work package not yet designed (PLAN §11 item 14, CA13's
  rest); none is sent until then.
- **Never recorded**, no save, no leaderboard, counted for no other achievement: a lesson, as the
  tutorial is.

## 7. History

**The first build** (2026-12-02, seed 67): four rounds — a raider watched firing three shots and
then sunk, a transport landing soldiers at a castle in an open ring which they took in round 2, one
of them shot and the rest walled in inside its ring, a frost ship and its ice in round 3, the last
raiders in round 4. 89 s of play. **The user's play-through** found the raider's shots a long wait
with nothing to do, a whole battle for the frost ship too much, and the line of three let down
outside its gap (the repair took any placement); and proposed this condensed shape: three ships in
the first battle, both gaps closed in one build phase, the two ways to beat soldiers side by side,
the fall watched close, and the rest beaten with guns, no target held back.

**Approved** with its texts after the user's second play-through (2026-12-02), which added the
threat bar's two cards.
