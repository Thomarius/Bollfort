# Bollfort — tools, commands and dev parameters

Moved out of `CLAUDE.md` on 2026-12-09 (ARCHIVE 17i), unchanged: every command the repository
offers, the client's dev query parameters, and how bots and recorded human play are measured.
`CLAUDE.md` keeps the everyday commands.

## Commands

```bash
npm install
npm start                           # build, then serve the game at http://localhost:8080
npm run check                       # format, lint, typecheck, test — must pass before committing
npm run credits                     # CREDITS.md, from the audio manifest's credits
npm run licences                    # THIRD_PARTY_LICENSES.md, from what the builds bundle
npm run texts [-- --suggestions FILE]   # English beside the languages chosen, edited and saved, at http://localhost:8090; suggested edits to review (ARCHIVE 16zw, docs/TRANSLATING.md)
npm run texts -- --status               # each translation: texts missing, outdated since English changed
npm run texts -- --mark LANG [--keys a,b]  # record LANG's texts as made from the English now
npm run supporter:check             # the private supporter package, where checked out (npm run check runs it)
npx tsx tools/steamworks/src/write.ts presence   # rich presence's files for Steamworks, from config/locale/
npx tsx tools/steamworks/src/write.ts achievements   # the achievements' entry sheet for Steamworks (assets/steam/achievements.md)
npm run soak                        # the weekend soak again (ARCHIVE 12h), resumable; --list, --trial, --summary
npm run build                       # client + server bundles, both needed by the image
npm run dev   -w @bollfort/client   # play offline at http://localhost:5173
npm start     -w @bollfort/server   # serves the built client at http://localhost:8080
npm start     -w @bollfort/headless -- --matches 8 --players 3 --level 5 --stats out.csv
npm start     -w @bollfort/headless -- --map --players 3 --seed 2   # print a map as ASCII
npm start     -w @bollfort/headless -- --map --campaign 6 --players 1 --seed 2   # a campaign level's map
npm start     -w @bollfort/headless -- --campaign all --difficulty normal --level 5,7 --matches 10   # whole campaigns by bots, solo (--players 2|3 a co-op team of bots, planning as one)
npm start     -w @bollfort/headless -- --campaign 4 --level 7 --upgrades shotSpeed+firstHit --level-table l.csv   # one campaign level by bots (a minor upgrade's copies as its value: weakHull@3)
npx tsx tools/headless/src/campaignSweep.ts --out soaks/x [--bots 2,4,6,8,10] [--levels 4,5,6] [--upgrades none,shotSpeed,...] [--matches 20] [--players 2]   # every level, difficulty and set of upgrades by bots, resumable; --summary, --html for the page
npx tsx tools/headless/src/seaAim.ts recordings/<id>.jsonl ... [--bots 2,6,10 --matches 3] [--set ai.aim.fleetAccuracyAtLevel1=0.1]   # shells at the fleet: hits, misses behind or ahead, people against bots on the same levels
npm start     -w @bollfort/headless -- --replay recordings/ --stats human.csv   # recorded human play
npm start     -w @bollfort/headless -- --replay recordings/ --level-table levels.csv   # campaign levels played, a row each
npm start     -w @bollfort/headless -- --replay recordings/ --achievements   # the Steam achievements each seat would have earned (with --campaign, bots' campaign levels)
npm start     -w @bollfort/headless -- --matches 4 --level 6 --record /tmp/rec   # bot matches as recordings
npm start     -w @bollfort/headless -- --matches 4 --mutators suddenDeath,sprint   # bot matches under mutators (docs/MUTATORS.md)
npx tsx tools/headless/src/royale.ts --players 32 --levels 3-8 [--games 4] [--grouping avoidRepeats] [--specials on] [--check-moves] [--handover] [--out p.csv] [--achievements]   # battle royales by bots (docs/BATTLE_ROYALE.md); --handover saves and restores at every hold, checked against the game unbroken; --achievements what each seat would earn (STEAM_ACHIEVEMENTS §4.4; every seat counted a person, so Among friends always)
npx tsx tools/headless/src/placements.ts [/tmp/rec]   # where each piece's cells ended, people or bots
npm start     -w @bollfort/headless -- --tournament --count 400 --league --double  # tournaments by rolls
npx tsx tools/headless/src/shotStats.ts recordings/   # every shot: accuracy, misses, guns' tempo, range
npx tsx tools/headless/src/shotStats.ts --bots 1,5,10 --matches 4 --players 4  # the same for bot tables
npx tsx tools/headless/src/towerSoak.ts --out soaks/x --pairs architect3:none --levels 3,5,8  # tower balance, resumable
npx tsx tools/headless/src/buildStats.ts recordings/ --alias You=Thomas  # castles, ground, guns firing, pieces, by round
npx tsx tools/headless/src/botReplay.ts recordings/<id>.jsonl --watch 2 --rounds 4-7  # a local match again, live bots
tools/screenshots.sh /tmp/shots [scene...|--texts]   # client in fixed states, against the dev server; GAME_LANG=de, PSEUDO=long|cjk, SIZE=1280,800 for every scene; JOBS=4 browsers at once, one run at a time
tools/climax.sh /tmp/climax [style...]   # every style's climax held on a campaign map, and a sheet; SUPPORTER=1, MODE=versus
npm start     -w @bollfort/storeart -- /tmp/art [asset...]   # Steam's store art candidates and a contact sheet; `final` the chosen set
npm run shots -w @bollfort/storeart -- /tmp/shots [shot...]   # Steam's screenshot candidates, a player's view, and a contact sheet
npm run trailer -w @bollfort/storeart -- calibrate|record [clip...]|captions|assemble   # the trailer, rendered frame by frame at 1440p (docs/TRAILER.md; TRAILER_FILM=live films the screen); TRAILER_SHAKE=0.5 is Steam's
TRAILER_SET=loops npm run trailer -w @bollfort/storeart -- record   # the store description's scenes (TRAILER_LANG=de for the banners')
sh tools/storeart/loops.sh          # the store description's loops, cut from those scenes into assets/store/description/
npm run wallpapers -w @bollfort/storeart -- /tmp/wp [design...] [--all-splits --supporter]   # desktop wallpapers, 2560x1440 (ARCHIVE 16zg)
npm run icons -w @bollfort/storeart -- /tmp/icons [castle|ring|letter|keep|bare...]   # app icon candidates in every style, at 184 and 32 px
npx tsx tools/storeart/src/sysreq.ts NAME [--fullscreen] [--affinity 0x5] [--round 8]   # the packaged app's memory, processor and frames, eight bots (Windows, Linux)
npx tsx tools/steambench/src/bench.ts [join public private match lag outage reversed restart]   # multiplayer over Steam against the VM (STEAM.md 3.4)
npm start     -w @bollfort/desktop  # the desktop app, after npm run build
npm run package -w @bollfort/desktop # its portable file for this system, into packages/desktop/release/
```

`npm run check` takes a few minutes, mostly bot matches. Run it in the background and
wait rather than assuming it hung.

Client dev query parameters: `?autostart=1&players=3&seed=7` (a random seed without it),
`&snapshot=build` to jump to a phase (`&round=N` for one deep in a match, `&idle=1` to
leave your seat undriven on the way, so you are soon knocked out), `&speed=10`,
`&perf=1` for the frame-time readout (ARCHIVE 12n: a fixed 30 s window, Copy for the figures),
`&bots=thread` to keep a local match's bots off their worker (ARCHIVE 13k),
`&style=flat|pixel|night|cyberpunk|blueprint|parchment|bricks|glass|chocolate|halloween|sakura|oktoberfest|opera|office|undersea|electric|cartoon|christmas|noir|sports|pirates|anime|mythology|wildwest` for both looks (a one-look style sets only its own)
(`&buildStyle=`, `&combatStyle=` for one), `&watch=1&level=8` to observe a bot match (`&personality=offensive` fixes every bot's),
`?campaign=menu` a new campaign's screen (`&snapshot=game_over` plays each level out at once; `=resume` the running ones, `=board` the leaderboards), `?campaign=1&level=N&difficulty=easy|normal|veteran|legend` a campaign level alone (`&upgrades=shotSpeed,firstHit` its upgrades, a minor one named again for each copy, `weakHull,weakHull`; `&tower=laser2` its tower), `?demo=1` the demo at once (`&speed=10` to cycle its matches), `?tutorial=1` the tutorial at once, `?campaignTraining=1` the campaign's training (`&campaignTrainingOffer=1` its offer again on New campaign, `docs/CAMPAIGN_TUTORIAL.md`)
(`?tutorialOffer=1` the first start's offer of it again, `docs/TUTORIAL.md`),
`&climax=1` every style's climax held at its height,
`&rounds=12` for the round cap, `&mutators=suddenDeath,sprint` for mutators (`docs/MUTATORS.md`), `&specials=1` for special towers (`&tower=bertha3`, a tower at its cost, the person's),
`&teams=2` for teams of two in seat order, `&storeArt=scene` the board alone with the title over it (`&title=`, `&titleWidth=`, `&shade=1|band`, `&split=0.5` a change of look held still; `?storeArt=logo` the title alone, transparent), `&autopilot=1` a bot plays the person's seat, shown as a person plays it (the ghost, the reticle), `&clean=1` without the corner's buttons, `&labels=0` no words on the screen but a phase banner's (`&timer=0` without the big countdown too), `&reticle=0` no aiming cursor nor towers' emblems, `&shake=0.5` the screen's shake at a strength (`0` none), `&cameraZoom=1.9&cameraOn=you|duel` the camera held close in play, `?icons=sheet` every style's cannon icon side by side, `?icons=mutators` the mutators' marks, `?icons=app&kind=castle|ring|letter|keep|bare` the app's icon candidates
(`?icons=boards` each style's board, for checking a refactor pixel for pixel), `?gaps=preview`
the corner gaps' ping in every style, `?shots=preview` every style's cannon and Bertha shots in flight, `?drones=preview` every style's Drone Tower drones, enlarged and on its board, parked and in orbit, `?fleet=preview` every style's campaign ships and grunts, enlarged and on its board, `&lang=de` (or `hes`) for a
language (not saved), `&pseudo=long` every text accented and a third longer, `&pseudo=cjk` as Chinese characters without spaces, the page declared Japanese (`pseudo.ts`: what translations will do to a screen before they exist, and English that never went through `t` stands out unaccented), `?askName=1` the first visit's name window again, `?supporter=1` the supporter styles where the private package is checked out
(not saved). `?tournament=new` and `?tournament=resume` open the tournament screens,
`?tournament=demo&seed=N` a tournament of teams of two between matches (saved as `t-demo`), and
`&snapshot=game_over` plays a tournament's match out at once, its result counted. `?host=8` opens
the lobby at eight seats — a room if a server answers, a local table if not —
`?join=CODE` joins one, `&name=Bo` sets the name, `&seed=N` the map, `&private=1` keeps
the room unlisted (every room is public otherwise). The menu's Play, its Find a game window
and Join reach the same lobby, which sets the map, players, teams and bot levels; the
rounds and lives are the config's, no longer offered in a lobby or a new tournament (2026-10-28).

## Measuring the bots

`npm start -w @bollfort/headless -- --stats FILE` writes a row per player per round,
sampled at the resolution that ends each build phase — castles sealed, cannons owned and
active, cannon room, pockets, wall tiles, pieces placed against the pieces the level had
time for; each row names the seat's `level` and `personality`.
A summary goes to the console. `--level 8,5,2` sets each seat
separately (old tiers: recruit 2, gunner 5, marshal 8, baron 8 offensive),
`--personality offensive` (trait values joined by `-`, one per seat by comma) fixes
personalities and `dealt` deals them from the seed as a match does — soaks are balanced
unless asked, so they measure what they say — and `--max-rounds N|none` overrides the cap. Rows also carry points banked and,
for diagnosing failed rounds, `repairAtBuild`, `repairLeft` and `repairStuck`: what the
tightest seal needed as the phase opened, what was still missing at its end, and how much
of that no piece in the bag could fill. Prefer this to watching; watching is for forming
the hypothesis.

**Human play is recorded** into `recordings/` (git-ignored): every match the server runs,
and every local match a page served by it plays, one `<id>.jsonl` each — header, the
actions of each tick, end (`protocol/src/recording.ts`). A dev-server page has nowhere to
send them and records nothing, as does `&snapshot=`. When a match ends the server writes
its statistics beside it, `<id>.stats.csv`, the same table a bot soak's `--stats` writes,
a person's seat labelled `human`. `--replay` does the same for any recordings by hand — an
abandoned match, or new columns over old sessions — and says whether each replay was
exact. One switch turns all of it off: `recordings.enabled` in `config/server.default.json`.
**A packaged desktop app never records** (`record: !app.isPackaged`, STEAM.md package R), the
GitHub builds and the Steam build alike: test sessions are recorded on `npm start`.
The statistics code is `packages/analysis`, shared by the server and the harness. A
recording replays exactly only against the code that made it, since the rules travel in
its header but the simulation does not — so the server stamps each header with its commit
(`-dirty` if the tree had changes), and `--replay` names it.
