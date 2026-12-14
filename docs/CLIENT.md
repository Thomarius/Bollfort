# Bollfort — the client as built

Moved out of PLAN.md §7 on 2026-12-09 (ARCHIVE 17i), unchanged: what every style, the HUD,
the menus and the match's presentation look like and why. PLAN.md keeps the rules every style
must follow; [`RENDERING.md`](./RENDERING.md) how to draw one cheaply; ARCHIVE how each was
reached. Where this file and the code disagree, the code is right — fix this file.

Twenty-four visual styles — Minimal (`flat`), Medieval (`pixel`: named Pixel art until the other
styles made the name mean nothing), Night, Cyberpunk, Blueprint, Parchment, Toy bricks
(`bricks`), Stained glass (`glass`), Chocolate (`chocolate`), Halloween (`halloween`), Sakura (`sakura`), Oktoberfest (`oktoberfest`), Opera (`opera`), Office (`office`), Under the sea (`undersea`), Electric (`electric`), Cartoon (`cartoon`), Christmas (`christmas`), Noir (`noir`), Stadium (`sports`), Pirates (`pirates`), Anime (`anime`), Mythos (`mythology`) and Wild West (`wildwest`) — behind one `Theme` interface: the scene owns the camera, the layer stacks,
dirty tracking and input mapping; a theme owns only what things look like. Adding a style
is a name in `ArtStyleSchema`, the looks it is made for in `STYLE_LOOKS`, a `Theme`, a
case in `createTheme`, a menu title in `titles.ts` and a banner class in `hud.ts`; the
types refuse a style missing any of them. **The climax** (`climaxLevel` in `corner.ts`), when
a style turns up its own weather or music — Chocolate's drips, Noir's storm, Opera's finale: overtime,
the final round, and the last `effects.climaxBuildSeconds` (5) of every build phase, as the corner
pieces hurry, eased in over a second there (ARCHIVE 14g; 0 keeps it to the first two). The
overtime border and the final round's dusk and embers keep to overtime and the final round. All
sprites are generated at boot from `art.default.json` plus the match seed — nothing binary
is committed except audio.

**Night is torchlit** (`art.night`): two torches flank the gate of every sealed castle
with a warm pool of light on the ground round them, doused with a puff of smoke by a
breach and lit again by sealing, so lit reads as sealed across the map; muzzle flashes
light the ground round a gun, shots glow as burning shot, and a smouldering breach
glows. A sealed castle's keep windows and the arrow slits in its towers and curtain burn
warm, dark once breached — lit means sealed — and braziers burn on the outer corners of
each island's sealed rings, three at most and spread round them, alight with the torches of
the castle they guard (`braziersPerIsland`). Shots are burning balls that shed embers over a
faint smoke. The light on the ground is drawn in the territory layer, under the walls, so it
never colours them. On the sea, a path of moonlight shimmers down the deeper band of
open ocean, a lighthouse — a tower banded red and white on its rock, a tile wide and two
high, its lamp room lit — stands off the outward corner of every island with a warm beam
turning over the water, brightest by the lamp and soft at its edges (a wedge drawn once and
only turned, `beamAlpha`), and fireflies wink over the land.

**Life on the pixel style's land** (`art.pixel`): laid into the terrain once from the
seed, under everything built, a dirt track wanders a few tiles south from each castle's
gate and each island has a couple of fields in strips, tilled earth and a crop by turns,
kept two tiles in from the sea and clear of the trees. By day two or three sheep graze each
island's open land, ambling and grazing, and run from a shot landing near; a mason with his
hod walks off from each piece laid in the build, eight at most. Sheep and masons go in the
territory layer, under the walls, and keep off walls, guns, castles and sealed ground, so
neither can hide anything that counts.

**The pixel style's day and weather** (`pixel/atmosphere.ts`, `art.pixel`): the light
follows the round, morning gold at the first, plain at noon, sunset at the last, as a
tint on the ground and sea under the walls, so no player's colour moves, and the shadows
follow it (`shadowCast`): long and leaning west in the morning, short at noon, longest
and leaning east at sunset. Walls and castles on a south coast lie mirrored faintly in
the sea below, rippling, a sealed castle's warm with torchlight at Night. Each match has
weather drawn from its seed: clear, overcast (more clouds, darker, a grey cast), snow
(overcast, with flakes drifting down and white lying on the tops of walls and castles),
rain
(streaks and rings on the sea, as well) or fog (pale banks drifting where the clouds'
shadows would). In rain, distant thunder now and then flickers faintly over the whole
board (`thunderEveryMs`, `thunderAlpha`): weather, never a flash at one spot, which is
what an impact is. Cyberpunk has thin rain of its own, and a wall hit's flash splits into
its colours for a moment.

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

**Each style has colours of its own** (`stylePalettes`): any palette entries, and the
player ramps and team families whole, laid over the shared ones by `artForStyle`, which is
what every theme is handed. What a style leaves out it shares, and a style may be an
existing theme under new colours — **Night** is the pixel theme under its own palette. **A style may restyle a
player's colour but not move its hue** more than `MAX_STYLE_HUE_SHIFT`, since the looks
swap mid-match; the schema refuses it, and ramps that drop, reorder or rename players. The
HUD, menu and lobby keep the shared colours. Each look fills the window behind the board
with its own sea, so a wipe splits the margins as it splits the board.

Audio is driven by simulation events, so what a player hears is what the server actually
did. Missing files are silent by design, which is what lets the game ship before the audio
does. **A missing file cannot be told from its HTTP status** — the static handler answers
an unknown path with `index.html` and a 200 — so absence is detected by failure to decode,
and a corrupt file is silent rather than noisy.

**Every audio file is credited** in the manifest — title where known, author, licence,
source, what was changed — by its own path or by its folder's (a key ending in `/`: the
sound effects are all CC0, which asks for no attribution, so `sfx/` is one line rather than
thirty). The menu's Credits and `CREDITS.md` are both made from it (`npm run credits`); a
test fails when the file is stale, and `npm run check` fails on any file without a credit.

**The HUD is dressed in the look on screen** (`HUD_SKIN` in `hud.ts`, a record over every
style): a flat bar under a hard gold rule for Minimal, near black under a glowing cyan
rule with the phase in magenta neon for Cyberpunk, a gridded title block ruled double for
Blueprint, a strip of paper lettered in ink for Parchment, a blue baseplate under a yellow rule for Toy bricks, and the dark bar with gold for
Medieval and Night. The cannon count takes it too; the piece box and the line of hints
at the bottom were removed after the test sessions, since nobody had time to look down
there, and the summary is opaque with its grey lifted, for contrast. It is a
set of CSS variables on `#hud`; the HUD takes the arriving look's as a banner starts,
since the bar is at the top and above the line is always the new look. The bar is exactly
`HUD_BAR_PX` tall, its rule inside, so a solid skin never overhangs the board.

**The skin reaches past the bar** (11.19, ARCHIVE 11zz): it is set on the page, so the
banner layer and the overlays take the look on screen too. The ready count at the cursor,
the end screen, the pause menu and the "You're out" strip are in the skin's box, edge, ink
and lettering, kept opaque where Medieval's and Night's box is see-through. **The big
timer** is drawn as each style draws — carved stone for Medieval and Night, flat for
Minimal, a neon outline, a draughtsman's outline, sepia italic, a yellow brick, gold glass
in its lead, piped icing — and **the island banners, team letters, "You are here" and the
stamps** are dressed alike: Parchment's banners a forked ribbon and its stamps pressed in
red ink, Toy bricks a studded plate, Stained glass a pane in its lead, Chocolate a bonbon
in gold foil, Cyberpunk glowing, Blueprint ruled double. The owner's colour stays on every
island banner's border. **The finish** is each style's own (`FinishLook` in `theme.ts`):
the rockets and the hoist are shared, so the timing is one, but the bursts are streaks in
Medieval and Night, neon in Cyberpunk, a draughtsman's crosses in Blueprint, ink blots in
Parchment, tumbling bricks, glass shards, candy sprinkles, in Halloween bats and little
ghosts flying up, in Sakura a chrysanthemum's bowed streaks among cherry petals, in
Oktoberfest pretzels and gingerbread hearts, in Opera roses and flowers thrown at a
curtain call, in Office sticky notes and paper clips from party poppers and in Under the sea
bubbles and little fish, in Electric forked lightning, in Cartoon stars and in Christmas snowflakes, and the
winners' flag a swallowtail, a flickering hologram on a light-beam, a pennant in plan, a
square flag of bricks, a leaded banner, a pennant on a candy-cane pole, a tattered pennant
on a crooked branch, a tall war banner (_nobori_) hung from an arm, the Bavarian lozenges
on a maypole, a pennant bearing a golden lyre, a necktie on an aluminium pole, a pennant under a bronze
trident, a bolt-cut pennant on a copper lightning rod, a pennant on a pole held up by a white glove, or a Christmas stocking on a gold pole. Minimal keeps the plain ones.

**Each banner is drawn in the look it brings** (`BANNER_CLASS` in `hud.ts`, a record
over every style): flat gold for Minimal, a neon strip that flickers on for Cyberpunk, a
title block of deeper blue paper ruled double for Blueprint, an inked ribbon with forked
ends for Parchment, a long yellow brick with a row of studs for Toy bricks, and the dark
band with gold for Medieval and Night.

**Two looks, swapped by the banners, as in the original** (`transition.ts`). Each player
chooses a style for building and one for combat (`art.styles`: Medieval, `pixel`, for
building and Night for combat by default since 2026-12-04, the user's; Minimal and Medieval before). Combat is drawn in the combat look, everything else in the build look, and the
banners either side of combat change one for the other as they cross the board — above
the banner's middle already the new look, below it still the old. The banner after the
build phase carries the sweep instead: the sim sweeps at the resolution, and the client
keeps drawing the swept blocks until the banner's line passes their row, when each
crumbles. The banner's position is a pure function of the sim clock, so the wipe is
always exactly beneath it. Both themes live for the whole match in separate layer stacks
under masked roots; the hidden one is only marked stale, and redrawn as a wipe reveals
it. The same style for both looks is one theme, and a banner then changes nothing.

**Anything in the client that depends on the clock cannot be verified headlessly.** A
watched match is still on round 0 after two minutes of virtual time, because the render
loop is barely driven; headless Chrome catches a crash on load and nothing else. The
pattern that works is to pull the decision out into a pure function and test that —
`bannersFor` in `banners.ts`, `lobbyMarkup` in `lobby.ts`, the score text in `scores.ts`.

**The ranking between rounds** (`ranking` in `scores.ts`, drawn by the HUD): the banner after
a resolution carries an entry a player — a team in a team match — with its place, shape
and name, sliding in one after another, its score counting up from the round before's,
the round's gain beside it, and a green or red arrow for a place won or lost; in the
banner's own ink, inside its crossing, adding no time.

**Choosing the looks** (`looks.ts`, ARCHIVE 12b) scales to many styles: in the menu each
look is a card — its picture, its name and a Change chip — and a click on it opens **the
gallery** (the arrows stepping in place are gone, 2026-10-28) — every style's picture as a card, a switch at the
top saying whether a click chooses the building or the combat look, each card badged with
the look it is chosen for. The styles are in alphabetical order by name, so a new one finds
its place, and **Random** comes last, a die for its picture: **a new style at every
banner that brings its look** (`LookRotation`, ARCHIVE 12q), repeating none until every
style has been shown — both looks random share one cycle of all twenty-four, one random cycles
through all but the other look's — and never the style the banner takes away, nor the one a
look last had across a cycle's end. Each next look is made a step a frame, hidden, in the
intermission after the build phase (`Scene.prepare`), and goes on screen once the look it
replaces is out of sight.
**A hovered card plays** (`galleryLive.ts`, ARCHIVE 12m): the style itself runs over its
still on the same island — the sea, the flags, and a shot from the gun every couple of
seconds, at the wall and into the sea by turns — through one renderer for the whole
gallery, its style swapped as the pointer moves; drawing only while a card is hovered, and
not at all under reduced motion. The pause menu has **Looks**, the same gallery, Random
included, which changes the looks mid-match (`Scene.replaceLooks`), starts a rotation from
the next resolution, and saves the choice as the menu's. A picture made for the
gallery over a running match must not release what every renderer shares
(`destroy(true)`): it took the match's pooled batches with it. One gallery for both looks
is the first try; two separate ones if players find it confusing (decided with the user).

**A picture of each chosen look** stands beside its choice in the menu (`stylePreview.ts`):
one fixed island — a sealed ring with guns round the crowned main castle, a second castle
outside it — drawn by the style's own theme through a real `Scene` on a canvas of its own,
once per style, kept as an image and the renderer thrown away. Built after the title's
first sweep, so it cannot stutter it.

**Around a match** (11.18): "Preparing the board" stands over the screen while a match's
looks are built, painted before that work starts. Paused, the overlay is the match's menu —
Resume, Options (the menu's own window, its settings in three tabs, ARCHIVE 16k), Looks, How to
play, Invite back for a player away, and Leave match, which asks once more. A player knocked out sees "You're out — watching" with Back to menu. The menu's Options and
the pause menu carry two volume sliders, music and sounds, over the manifest's mix (the corner
switch stays the mute), and a bot seat in the lobby shows its level as ten pips. At the end
the summary names up to **three awards** (`awards.ts`) — from Wrecker, Landlord, Castle
collector, Iron wall, Comeback, Front-runner, Photo finish, Last stand, Phoenix, Late
bloomer, Artillerist, Steady, a named Nemesis and Mason — drawn from the match's seed so
every screen shows the same, each to a different player while one is left without; and
**Rematch**, the host's online (protocol 15), brings everyone still connected back to the
lobby in their old seats with the table as it was and a new map; locally it reopens the
table.

**How to play** (`howToPlay.ts`), from a button under Play, marked until first opened,
and from the pause menu: pages in six sections, a tab each (ARCHIVE 14zq; the battle royale's
only while its menu button is on), each
page a looping picture and a caption of twenty words or fewer (ten until 2026-12-03, ARCHIVE 16zw). **Basics**: the round, the mouse,
scoring against losing a life; **Building**: choosing a castle, sealing it, turning corners;
**Combat**: guns only on sealed ground, a gun for every sealed castle and the crown's two,
giving up the cannons left (ARCHIVE 17k), firing; **Extras**: teams, special towers, the tower
switch, tournaments; then the campaign's and the battle royale's own. Drawn in Minimal's
colours; the boards are real ones judged by `computeEnclosure`, and a test holds every
picture to the rule it shows. The tabs, Back and Next through every page, a dot a page of the
section shown, and Close; the pause menu opens it at the section of the phase being played,
and it closes as the match resumes. Still at each page's key moment under reduced motion.

**The menu and lobby** are dressed in the game's own art (`titles.ts`, `decor.ts`): **every style has
a title of its own**, the same 5x7 letters in its look — stone threaded with gold for
Medieval, flat blocks in the players' colours for Minimal, moonlit stone with a halo
and stars for Night, a neon sign that flickers on for Cyberpunk. **The menu shows both
chosen looks at once** (`SplitTitle`): the build look's title above a banner's gold line
and the combat look's below, the letters coinciding, since `titleLayout` sizes every
title so they stand in one place whatever room its glow needs. The line sweeps across as
the menu opens, as either choice changes, and every `menu.titleSweepEveryMs` — a round in
miniature, each banner bringing the arriving look above it as on the board: down out of
the word, a combat banner across it, a build banner back to the middle. **A random half
takes the rotation's next style while it is out of sight** (`titleTurn`): the combat half
once the line has left the word, the build half once the combat banner has crossed. Still under
reduced motion; one title and no line when both looks are one style. Behind the panel the pixel
sea drifts. The lobby shows the map the table will play (`preview.ts`), alive — surf
breathing along its coasts a little out of step tile to tile, the castles breathing
together (`surfAt`, `castleBreath`, `art.menu`), still under reduced motion — each island in the colour its seat will play and numbered
for it, the viewer's own ringed — beside seat cards that carry the same number and
colour, a level per bot seat, and columns per team. A newcomer's card flashes as they
sit down.

**The end of a round and of a match** (V6). Points banked at a resolution count up in the
island's banner, total and all, while a glow sweeps the island's territory outward from
its castles, both over `effects.tallyMs`. A lost life takes the island's wall down outward
from its middle over `effects.lifeCrumbleMs` instead of clearing it in a frame (the
cannons, removed from the state outright, still go at once). Once the match is over,
fireworks burst over the winners' islands in their colours for as long as the screen
stays up, a swallowtail banner in their colour is hoisted on a tall pole over each of
their castles (`WinnerBanners`, `winnerBannerRiseMs`), and **the summary** (`endScreen.ts`, its log `summary.ts`) comes up over them after
`summary.delayMs`, narrow and opaque (see-through, its grey figures could not be read). It gives each player —
each team, in a team match — the wall they destroyed, the most castles held at once and
the lives left (none once out), with every score charted round by round, the viewer's
line heaviest. It is kept from the
events as they arrive, so a client that joined part-way charts from where it came in,
and one that saw no resolution shows the standings alone.

**Every mode's end, one set of parts** (2026-12-11, ARCHIVE 17j). A match's summary over the
board is one frame (`EndScreen`: the hold, Show the board, the buttons, the count-up) around a
mode's content, each a pure function kept with its mode: `versusSummary.ts` (a tournament's
matches too), `campaignSummary` in `campaignEnd.ts`, `royale/resultsMarkup.ts`. A run's end is a
page in one layout (`endingPageMarkup`): the campaign's victory and defeat, the tournament's
ceremony with its cup as the emblem. Both draw on `endParts.ts`: one podium in the look's own
surfaces and accent (the battle royale's three, the tournament's final), one figure tile (a
campaign level's report, a tournament's figures at its end and on its tab), one context pill
under a headline, the confetti for a won campaign or tournament, the tables' rank and name cells
and the charts' frame. What differs stays with the mode: the tables' columns, the charts, the
roads.

**Territory holds through combat, as in the original, and is drawn as the board stands
everywhere else.** The client recomputes the enclosure for display whenever structures
change — not the sim's own, which is refreshed at placements and resolutions but not
when shots land, and which left a castle breached in combat shaded into the build phase,
where it read as the sea counting as wall. But a breach counts for nothing until then,
so **the combat look shows the enclosure as combat began** (`holdsCombatEnclosure`),
through combat and the landing of its last shots: territory and everything that says
"sealed" — flags, Cyberpunk's cores, Night's torches, Parchment's seals, Blueprint's
keeps — stay up while the walls come down. The build look always shows the board as it
stands, so the "Rebuild" banner reveals what was lost as it crosses; with one style for
both looks the switch comes as building begins.

**Combat aids** (`drawFireReticle`, `drawAimLine`, shared by every style). **The reload
is at the cursor**, where the eye is while aiming: with no gun ready, a ring round the
cursor fills as the next gun's shot flies — the one landing first (`nextReload`), since
flight time is the reload — and at the ready crosshair's radius, so as it closes it
becomes that ring. Rings round each of the player's guns came first and were dropped
after the test sessions: nobody aiming had time to look at their own island. While aiming, a dotted arc runs from the gun a click would fire —
chosen by `findReadyCannon`, the rule `fire` uses — to the cursor, lifted as the shot
will be, with a ring round that gun; only where a click would fire.

**Before the match.** The lobby's map is drawn in the chosen build look's colours, its
seat numbers and ring in the shared ink. The castles a player may choose breathe in the
accent (`drawSelectable`), and every choice, anyone's, sets off rings in the chooser's
colour from the castle (`drawChoices`); hovering one shows faintly the ring it would
get, from the sim's own `startingRingTiles`. **The ring is laid, not stamped**
(`ringLaying.ts`, ARCHIVE 17r): the sim builds it whole as the castle is chosen, at the opening
and after a continue, and the board as drawn lays it round from the gate (the bottom side's
middle) both ways, closing on the top side, in `effects.ringLaySteps` batches over
`ringLayMs`, each landing as a placed piece does in the style on screen. Its ground, flag and
crown's colour come only as it closes, the ground flooding from the castle. At every Graphics
level and under Reduced motion, since it is rare. A gun placed on the island, combat, the
build phase or a rejoin's snapshot lays what is left at once. From then on **a crown stands on each
player's main castle** (`drawMainCastles`) — in the owner's colour while it is sealed,
stone grey and cracked once breached, as the look's own sealed castles say: one shared mark rather than the original's second tower drawn in seven
styles. Two settings in the menu's Options and the pause menu, both taken at once (2026-10-24, ARCHIVE
14s, in place of Effects and Sharpness): **Graphics**, High, Medium or Low (`graphics.ts`) — High
the glow of Night, Cyberpunk and Electric bloomed by a real blur filter at half resolution
(`render/bloom.ts`), put on and taken off the looks already made; Medium, the default, without
it; Low the board drawn at one pixel a pixel, the browser scaling it up, which on a screen of
density 1 is Medium. And **Motion**, Full or Reduced (`motion.ts`), a matter of comfort rather
than of the machine: reduced does what the system's reduced-motion setting does — no flicker, no
beat, no slide, no title sweep, no rain — and also stops the board's shake; either one reduces.

**The roster** is kept across frames rather than rebuilt, so its entries can move:
free-for-all is in standing, best first, and a change of places slides; scores count up
as they bank, over `effects.tallyMs`, as the island banners do; a team match keeps team
order. **It shows only points and lives** (11.15): castles and guns went, since the
board shows both, and each entry is a card — the player's colour down its edge, the name
small over a large score and large pips, the last life red and glowing, "out" in their
place for a player knocked out. A team heads its members' names with its letter, score
and pooled lives, one pip and a count once the pool is too large for pips. One layout at
every count: eight entries fit at 1024 pixels wide with room to spare, names are cut
short to their card, and nothing is ever drawn past the edge. **The figures are as large as
the bar allows** (2026-10-03, testers found them small): sized by the width each entry
gets (`--entries`), up to what the 64-pixel bar holds, a name over a score — large at three
players, as large as fits at eight. **The team tags** over the islands ("Team A") are large
for the same reason, on the top corner of each island farther from the big timer, kept on
screen and below the bar. **A shape per player** (`shapes.ts`, `art.playerShapes`), beside the colour, so eight
players and colour-blind ones tell islands apart: circle, square, triangle, diamond, star,
plus, hexagon, inverted triangle — by player in free-for-all, by team in a team match,
where teammates share one as they share a hue. On the roster's figures, the island
banners, the "You are here" marker, the lobby's seat cards and map, the summary's table
and the ends of its chart's lines; **never on the board**, which it would clutter. Drawn
from one set of paths as SVG and on the lobby's canvas, not from a font, whose ▲ and ★
differ on every system. **The clock's end is heard, then seen**: the countdown ticks
over the last five seconds of a phase, louder each time (`clock.ts`), and the big timer
beats and turns red over the last three. In overtime there is no clock at all — it
stops at 0 and goes, and the red border carries the overtime; a second countdown from 3
read as the build phase starting over.

**Feedback a player builds by.** While nothing of yours is sealed, your castles are
outlined (`hints.ts`), and over the countdown's last five seconds a red frame flashes
round them on every tick (`countdownBeat`). **The sealing preview** (`sealPreview.ts`) washes and outlines the
ground the piece in hand would seal, by the sim's own enclosure with the piece stood in as
wall. A menu setting, off by default, until the test sessions found it helpful: always on
since 2026-10-01, and the switch is gone.
The held piece casts a soft shadow and swings as it turns (`GhostMotion`); a placed gun
settles as a piece does; a knocked-out island's castles burn and then smoke for the rest
of the match (`RuinSmoke`), and in Medieval and Night fly their flags at half-mast. Wall
shot away throws chunks that bounce once and lie as rubble while the breach smoulders, and
Blueprint smudges where the block was erased and sketches over a piece before inking it. The gap itself used to be marked too, and was removed after the
first human play: the marks were hard to tell from the piece ghost and from laid wall, and
read as the only way to repair it when any closing shape will do. Points float up from
each island as they are banked. **The time left** runs as a bar under the HUD and, in
large faint figures, in open water near the middle of the map (`timerSpot.ts`: the
largest all-water square close to the centre, 3x3 to 5x5, found once per match). **The
aiming cursor** says whether a click will fire — a bright crosshair when a gun is ready,
a small grey ring struck through when none is — with the number ready beside it; it
appears as "Fire!" is announced, though a click does nothing until the phase opens. When
placing cannons the same badge counts the guns still to place. The points an island
banked hold over it with the new total and the guns the round earned for the whole intermission
(`hud.pointsBannerMs`). A lost life lands as a banner over the island, red on the last; a
knockout stamps the island and greys it for the rest of the match.

**The build phase, felt** (`seal.ts`, `art.effects`). Sealing is drawn as ground being
taken: whenever the board's enclosure gains territory — a breach closed, a castle chosen,
a loop widened — the new ground floods outward from the castle, or from the edge of what
was already held, with a bright front running ahead of the paving. **Ground lost runs out the same way in
reverse** (`drainsFrom`): as the "Rebuild" banner reveals the board as it stands, what a
player held when combat began and holds no longer is washed dark red, and the wash drains
out through the breach at `drainTilesPerSecond` — each island as the banner's line
reaches it, or as building begins when one style draws both looks. Every sealed castle
hoists a flag, in both styles, from the foot of its pole. A placed piece settles onto its
tiles from slightly large and bright, and in pixel style kicks up dust from its outer
edges. In pixel style the piece in hand is drawn as the wall it would make, joined to
itself and to the wall standing, and outlined in valid or invalid ink round its outside.
Overtime rings the board in a pulsing red border. All shared effects are drawn alike in
both styles where they carry information.

**Combat, in pixel style.** Barrels turn to their target, recoil and flash; destroyed
wall throws debris in its owner's colour; shots are dark iron balls trailing powder smoke;
the board shakes, but only when a shot breaks your own wall. Sandbags ring each gun's pit
on the side facing away from its island's middle, and a pile of three balls lies in the
corner across from them, one gone with each shot of the barrage and full again the next
round; a silenced gun has none and its sandbags grey with it. The flat style stays plain,
as the one to debug against.

**The pixel style is the cinematic one**, since it is the default combat look. Light falls
from the north: a wall block with nothing to its south shows a dark front face under a
light lip, and walls, castles and guns cast a shadow onto the ground south of them. Sealed
ground is paved in the owner's colour rather than tinted. Castles are a curtain wall
round a paved court, a round tower at each corner and a keep under a hipped roof, its
windows and slits lit while the castle is sealed and its chimney smoking, a slow wisp that
a breach stops — the wisps in the air rise on, no new one follows; the main castle has a
larger keep under a gilded roof with a finial, gold laid over the tinted sprite, so the
sprite itself says which castle counts, the shared crown at its foot unchanged; guns stand in a stone pit on a wooden carriage
that turns and runs back with the barrel, the wood untinted and the iron in the owner's
colour. The coast is a beach of its own sprite, tinted only faintly so it reads as sand,
rounded where the land turns outward and filled in where it turns in (`coast.ts`) — never
across a diagonal join, which the sea passes. The sea darkens with distance from land,
surf breathes along the coasts, its tiles come in variants so it shows no grid, glints
wink on it and crests drift on open water, and clouds' shadows pass over the board
(`art.pixel`; none at Night, glints and crests none under reduced motion). A shot on land leaves a scorch mark that
fades over `fx.craterRounds`; the blocks either side of a breach crack for the rest of the
round. An eliminated player's wall is rubble, and an inert gun slumps its barrel and
smoulders instead of being struck through.

**Combat, felt.** In pixel style a shot grows toward the top of its arc as its shadow
shrinks and fades; what it hits decides how it lands — a plume and rings in the sea, a
blast and dust on open ground, a blast on a wall that leaves the breach smouldering with
dark smoke and embers for `fx.smoulderMs` — and each gun puffs smoke from its muzzle as it
fires. In every style the mark where one of your own shots will land pulses ever faster
as it nears — **only your own**: nobody sees where anyone else's will come down, their
own wall included, though every ball in flight shows (11.14); and a breached
castle's flag is lowered, struck in a darker shade, rather than vanishing.

**Cyberpunk** (`cyberpunk.ts`), for either look. The board as a circuit at night: **brightness means structure and colour ownership**. Walls are a neon line round
the outside of each run's top in the owner's colour, over a body with each block's cell
faint in it, so a thick wall still shows the block a shot takes. **Walls stand up as the
pixel style's do, to the same height** (`frontFacePx`), so the two agree as the banner
swaps them: a block with nothing to its south shows a darker front face with a strip of
light, and the owner's colour spills onto the ground in front, where a shadow would vanish
on a board this dark. Land is a dark grid tinted faintly by owner; the sea is near black,
crossed by seeded circuit traces kept clear of the coast and fading toward it, with pulses
running along them, and along the outer coasts — never in a channel shots cross — stands a
city of low blocks on the water, their faces with lit windows, a holographic advert
flickering over one or two. **Castles are server towers**: a podium with its face, a tower
stepped back on it with its own face and shadow, vents in the podium's roof, two antenna
masts off the back, clear of the flag, a vertical sign hung down the front corner with
glyphs that are no real characters, and a reactor ring in the tower's roof. Lit means
sealed: the sign's glyphs and the ring, turning slowly in a breathing glow, light in the
owner's colour, and the masts' tips blink; a breach puts them out in a sputter, and they
fly a hologram flag, projected from the ring, that flickers on and flickers out as it is
lowered. A main castle is an arcology, a third tier and a third mast, all taller. **Guns
are hex turrets** on the plain square: a hexagonal mount whose side shows, chevrons on
its flanks, twin rails with a breech block, and a coil of three bands across the rails
that charges between shots — flight time is the reload, so a gun's shot in the air is how
far — lighting band by band; silenced, the mount grey and unlit under a red offline
scanline, the rails short and grey. **Sealed ground is a lit floor of hexes** in the
owner's light colour over a wash of their colour, still, edged with a dashed neon line a
little inside its border, so it reads at a glance and the walls, square and rimmed, stand
apart from it. Shots are plasma tracers with a point on the ground below; an impact is a
flash, a ring and a moment of glitch; a breach shorts out in arcs that die away; guns
throw sparks instead of smoke and flicker as they lose or regain power; as a phase's
banner arrives a band across the board tears into slices split magenta and cyan for a
moment, none while motion is reduced. Glow is a wider shape on an additive layer under
each bright line, not a bloom filter. Its player
ramps are neon restylings of the shared ones, the same hues with each team family's
order of lightness kept, so teammates still tell apart.

While building, the piece in hand is drawn as the wall it will make — joined to the
wall standing, faces and all, outlined in the valid ink — and where it does not fit as a
hollow red outline: a wall in red would be the crimson player's own colour, so the
difference is in form, not hue. A gun being placed is its lit ring, struck through where
it cannot go. A placed piece throws sparks off its outer edges.

**Blueprint** (`blueprint.ts`), for either look: an architect's plan in ink on blue
paper. A drafting grid over the whole sheet, heavier every few tiles; the sea hatched as
a plan marks water, the coast a bold white contour, **contour lines** surveyed on the land
(`landContourTiles`), and a **graphic scale** over the title block. Walls are outlined and
hatched inside, as walls are on a plan, and stand up to the pixel style's height; **castles
are a keep drawn as a plan**: its walls cut through at their thickness, hatched until it is
sealed and then filled solid, round corner towers, a door in the south wall with its swing, a
stair with its arrow, a main castle's outline doubled, a pennant flying while sealed, and a
**tag** lettered over it ("KEEP B-2", "BURG B-2") where tiles are large enough
(`tagMinTilePx`); **guns are emplacements in plan**, an octagonal platform with the mount's
ring, an arrowhead barrel on a dash-dot centreline and a dashed arc of its swing, a silenced
one dashed and crossed out. Sealed ground is cross-hatched in the owner's ink inside a
dashed boundary, and as a ring seals **a drafting compass** swings an arc once round it
(`compassMs`). Shots are a projectile symbol riding a dashed trajectory; a block shot away
is ringed by a **red revision cloud with its delta tag** for as long as the pixel breach
would smoulder. The piece in hand is dashed, as proposed
construction is — hatched where it fits, crossed out where it does not. Player colours
are the shared hues washed toward white, so they read on blue.

**Parchment** (`parchment.ts`), for either look, and the one light style: an old map in
ink and watercolour. Generated paper grain, a few stains and darkened edges; a sea
washed a faded grey-green against the warm paper of the land, **a coast drawn by hand** —
the tile grid's staircase rounded off and wavering as a pen follows a shore (`inkline.ts`),
stippled along its sea side, the shallows and the engraver's contour drawn the same way —
wave strokes on the open sea, **rhumb lines** radiating from a compass rose in the sea's
bottom-right corner, clear of the HUD and the big timer (`roseSpot`), and **each island named**
in italic script across the foot of its land (`islandNames`, shuffled by the seed). Walls are
inked stone, coursed, their faces cross-hatched, casting a shadow on the paper; **castles are a
chart's vignettes**, two round towers with conical roofs either side of a crenellated curtain
and its arched gate, a pennant flying, and a main castle a walled town, a keep and its spire
behind the curtain; **guns are engraved cannon** from above, a banded bronze barrel flared at
the muzzle on a carriage with two spoked wheels, turning with the aim, a silenced one faded and
struck through with one stroke. Sealed
ground is an uneven watercolour wash pooling at its edge, inside a dotted border, and a
sealed castle bears **a wax seal in its owner's colour**, pressed on as it seals and
cracking in two when it is breached. Shots are ink dots on a dotted course and leave ink
blots, flicked splashes about them, that fade over `fx.craterRounds`. Its colours are ink dark enough to read on
paper, `uiInk` included, which the shared helpers draw their warnings in.

**Toy bricks** (`bricks.ts`, `art.bricks`), for either look: the board built of studded
plastic bricks on baseplates, green under the land and blue under the sea. The sea's plates
join in a darker seam every eight tiles, a lighter plate of shallow water runs one tile out
from every coast, and its studs, every other tile and faint so the sea stays calm, are round
— both baseplates' studs a pattern drawn once for the tile size (`FillPattern`), since
circles of a few pixels came out as diamonds. Walls are bricks in the owner's colour, each
carrying a stud in its lighter shade, with seams between them so a shot visibly takes one,
standing up to the pixel style's height; sealed ground is smooth tiles laid over the studs,
each bevelled, its shade shifted a little from its neighbours', and now and then one printed
with a grille or an arrow in the owner's colour. Castles are towers built of bricks: a broad
lower storey coursed in bricks with an arched dark doorway, a ledge carrying studs, a narrower
upper storey with a clear window brick, and a row of 1x1 crenellation bricks along the top,
each with its stud; a main castle wider and taller above, with a round turret brick at each
end of the ledge. A hinged flag panel flies over a sealed castle, swinging out as it is
hoisted and hanging off its hinge as a breach lowers it, and studs pop off a castle as it
seals. Guns are toy cannon on a grey plate filling their square: a grey bracket brick on two
black wheel plates, a round barrel brick in the owner's colour with a plate at its muzzle,
turning and kicking; silenced, the plate dark and the barrel lowered, short and dark. A piece
clicks down with a flash off its studs, a hit knocks bricks loose to tumble and bounce, the
sweep pops them off, and shots are round bricks lobbed over their shadows. Brick boats cross
the outer sea and brick gulls wheel over it. Its scenery is built of bricks too — stacked
round plates for trees, stepped plates for pines, round plates for bushes and one in two a red
or yellow flower, a grey sloped brick for a boulder — its banner a long yellow brick with a
row of studs, its HUD a blue baseplate under a yellow rule, its title the word in bricks, each
letter a player's colour. It uses the shared player colours: bright and clean already. Named
toy bricks and never after any maker's trademark.

**Stained glass** (`glass.ts`, `art.glass`), for either look: the board as a church window.
Land and sea are cut into irregular panes a few tiles each (`panes.ts`: the tiles round a
jittered grid of points, never across the coast), each its own shade, held in near-black
lead, with a heavier came along every coast and light falling through as a sheen in each
pane's corner; one pane a tile, tried first, read as a mosaic. The glass is hand-blown —
faint streaks and seed bubbles from the seed, a pattern laid into every pane (`FillPattern`)
— and painted in a pale grisaille, two wave crests on each sea pane and a leaf's veins on each
land pane. **The light moves**: a slow, wide shaft of warm light sweeps across the window, a
gradient drawn once and only carried across, added over the land and sealed ground but under
the walls, so no owner's colour changes; and a few panes, chosen from the seed, shimmer.
Sealed ground lights the same panes in the owner's colour. Walls are jewels of the owner's
glass leaded one by one — a cabochon with a bevel and a sheen on its dome — so a shot visibly
takes one, standing to the pixel style's height. Castles are rose windows, a ring of stone
tracery pierced by trefoils round petals of the owner's glass, the gold centre lit and glowing
only while sealed and a petal cracked in lead by a breach; a main castle's rose has more
petals and a gilt rim. Guns are lancets — a pointed arch leaded into three panes of the
owner's glass — on the plain square, with a barrel of amber glass edged in lead; silenced,
the glass clouds grey. Shots are glowing beads; a hit throws shards and a piece set down
catches a glint. Bushes are fleurs-de-lis. A leaded glass ship, a leaping fish and now and
then a pair of painted doves on the outer sea, a title of leaded panes, a banner of jewel
panes, a HUD of lead under a strip of coloured glass. Its palette is a sapphire sea, emerald
land and warm gold; the player colours are the shared ones.

**Chocolate** (`chocolate.ts`, `art.chocolate`), for either look, the one whose material
moves: a sweet-shop land on a river of milk chocolate, kept light so it is never near Night
or Cyberpunk. The river flows — swirls ride one current east across the whole map, redrawn
each frame in the terrain layer, its shallows rounded round the coast — and pours over a
chocolate fall between banks of meringue in the corner Parchment gives its compass rose.
Land is mint sugar grass with tufts and glints of sugar, edged in biscuit crumb. Walls are a
bar of chocolate: each block a scored square under a glossy coating in the owner's colour,
standing to the pixel style's height, its face the bar cut through — coating, a layer of
filling, chocolate — and here and there a drip of coating down it; a shine slides across a
player's walls now and then, each on their own beat. Castles are a two-tier cake iced in the
owner's colour with a fountain's gold basin on top, and **sealed is the chocolate flowing**:
it fills the basin and glazes the cake, dripping over both tiers, started by sealing and
stopped by a breach as a flag is hoisted and lowered (`FlagHoist`); a breached cake shows
bare icing and an empty bowl. Guns are cupcakes in a pleated case of the owner's colour
with a candy-cane barrel, puffing cocoa as they fire, the frosting slumped and the cane
drooping when silenced. Shots are bonbons in foil of the owner's colour, their twisted ends
spinning. A hit snaps the square off, flipping, with crumbs, and leaves bite marks on its
neighbours for the rest of the round; in the river a slow crown of drops and a lazy ring; on
open ground a splat that fades over `fx.craterRounds`. The sweep melts its blocks into a
puddle; a player who is out has their wall turn grey-white with sugar bloom. Sealed ground is
iced in a pastel of the owner's colour, edged with piped dollops and sprinkled. The piece in
hand is an empty mould, cracked where it does not fit; a piece set down is poured from above
and wobbles as it sets. In a snowy match (the pixel style's weather from the seed) sprinkles
fall and lie on the wall tops; at the climax dark chocolate melts down
from the top of the board. Scenery is lollipops, soft meringue swirls, candy floss and
cookies; on the outer river a paddle-boat, marshmallows bobbing on the current and a
whirlpool under a glass pipe's mouth. Its banner is a bar opened out of gold foil, its HUD a
bar of milk chocolate scored into squares under a gold rule, its title the word piped in
chocolate with drips. The player colours are the shared ones. Named after the material,
never the film it was inspired by.

**Halloween** (`halloween.ts`, `art.halloween`), for either look: a haunted land round a
bog, cute-spooky — more ghosts and pumpkins than bones, no gore (the user's brief). Night
is dark and torchlit; Halloween is purple dusk, murky green and pumpkin orange, and its
idea is a board **haunted**: things appear, drift and vanish. The sea is a bog, lighter
near the shore, bubbles rising and popping in it; the land dusky purple dead grass strewn
with autumn leaves, edged in mud and roots; ground fog drifts over everything in soft
banks, and a full moon hangs in the corner Parchment gives its compass rose, bats wheeling
across it. Walls are crypt stone with a cast of the owner's colour, **the mortar glowing
with spirit-light** in the owner's light, a crack or a cobweb here and there, standing to
the shared height. Castles are crooked haunted houses with the roof in the owner's colour,
and **sealed is the house lit up**: the porch jack-o'-lantern grinning, the windows
glowing, smoke from the chimney — lit and put out by `FlagHoist`. Guns are cauldrons of the
owner's potion, aimed by a ladle, bubbling while live, cold when silenced; shots are
spectral fireballs trailing wisps. **A hit on a wall sets a little ghost free**, rising and
fading; the bog splashes slime; open ground keeps a scorch with embers. The sweep sinks its
blocks into the ground like graves; a player who is out has grey stone thick with webs.
Sealed ground is tinted and warded by candles along its edge, flickering. The piece in hand
is a spectral wall, its outline wavering, cracked where it does not fit; set down, it
materialises out of mist. In the witching hour — the climax — pairs of
eyes open in the dark at the screen's edges and blink. Weather from the seed: fog doubles
the fog, snow falls as autumn leaves. Scenery is dead trees, pumpkins (never lit: only a
sealed house's grins), toadstools, headstones and now and then a small skull; on the outer
sea a ghost ship, a flock of bats and a will-o'-wisp. Its banner is a tattered purple
cloth lettered in glowing orange, its HUD dark purple under a glowing orange rule with a
cobweb in the corner, its timer pumpkin-glow figures, its island banners coffin plaques,
its title the word carved in lit pumpkin. The player colours are the shared ones.

**Sakura** (`sakura.ts`, `art.sakura`), for either look: an Edo castle town by the sea as a
woodblock print, in the manner of Hokusai and Hiroshige — flat colour in bold ink outline,
colour fading across the sea as a printer wipes the block. Named for the blossom, never the
country. The sea is Prussian blue, paling toward the coast, under the waves' fish-scale
pattern (_seigaiha_), crests rising, curling over and breaking in claws of foam on the open
water (`ukiyo.ts`, shared with its sea life); the land flat pale green edged with surf and
sand; **Mount Fuji** stands in the corner Parchment gives its compass rose, snow down its
gullies and a band of mist across its foot. Walls are a Japanese castle's: **a tiled cap in
the owner's colour**, a seam at every block, over white plaster on fitted stone, standing to
the shared height. Castles are keeps (_tenshu_), two storeys under roofs in the owner's
colour with up-turned eaves and gold on the ridge, and **sealed is a carp streamer
(_koinobori_) in the owner's colour** hoisted up the pole beside the keep, swimming on the
wind, brought down hanging limp by a breach (`FlagHoist`). **Sealed ground is raked gravel**
(`rakeLines`): lines following its edge, one ring a tile in, raked round the keeps as round
the stones of a garden. Guns are bronze on a black lacquered stand, rimmed in gold and
banded in the owner's colour, smoke curling from the muzzle; a silenced one droops under a
cloth thrown over it. Shots trail one tapering brush stroke; **a hit on a wall throws roof
tiles and a curled cloud**, the prints' swirl, which is also its smoke and the puff of a
piece pressed down; a shot on land leaves a splash of ink; the sweep scatters blocks into
petals; a player who is out has walls weathered grey with moss on them. The piece in hand is
outlined in one brush stroke, and where it does not fit the stroke breaks up dry and frayed.
**Cherry petals drift over everything**, and at the climax **the season
turns**: they fall as maple leaves. Weather from the seed: fog is drifting bands of mist,
rain Hiroshige's slanting streaks, snow falls and whitens the caps. Scenery is cherry trees,
gnarled pines, bamboo and garden rocks, one in three a stone lantern — no torii or red
lanterns, which would read as the crimson player; on the outer sea a boat under a square
sail, a line of cranes and now and then a great wave rolling across. Its banner is a scroll
of paper between two wooden rods, lettered in ink with the news in vermilion; its HUD black
lacquer under a gold rule with a hemp-leaf pattern (_asanoha_) fading in at the right; its
timer brushed figures; its island banners wooden votive plaques (_ema_) and its stamps a
vermilion seal; its title the word brushed on a scroll and signed with a red seal.
Vermilion is kept off the board. The player colours are the shared ones.

**Oktoberfest** (`oktoberfest.ts`, `art.oktoberfest`, `wiesn.ts`), for either look: the beer
festival, and a friendly joke at its expense — the user's brief, "we are German, we deserve a
good joke about this fair". **The sea is beer**: golden lager in the shallows, amber out deep,
bubbles rising through it and a head of foam round every coast. **Walls are stacked beer
crates** in the owner's colour, four crown caps showing in each, a handle slot in the side;
a player who is out is left with grey crates of **empties**. Castles are beer tents, their
roofs striped in the owner's colour and white, and **sealed is the giant Maß on the ridge
full to the brim, foam and all** (`FlagHoist`): a breach drinks it dry. **Sealed ground is
the Bavarian lozenges** in white and the owner's colour, each tile's top and bottom quarter
so the diamonds run on across tiles. Guns are kegs on a brewer's dray, hooped in the owner's
colour, the brass tap their muzzle, and **they fire pretzels**, spinning, a ring of the
owner's colour round each; a silenced keg rolls onto its side and drips into a puddle. A hit
on a wall throws foam, bottles and crown caps; a shot on land spills a puddle of beer; the
sweep returns a crate for its **deposit**, a coin flipping up where it stood; a crate set
down clinks. At the climax **the band plays**: notes rise from every
sealed tent. A **Ferris wheel** turns in the corner Parchment gives its compass rose, its
rim lit and its gondolas hanging level. Scenery is beer-garden chestnut trees, tables with
their benches — so a copse of them is a beer garden — gingerbread hearts dropped on their
ribbons, a Maß knocked over, and one boulder in three **a reveller asleep in the grass**,
snoring; no pretzel lies about, since pretzels fly. On the outer sea a Maß floats past, a
reveller drifts by asleep on a lilo, and a Weißwurst swims in circles. It rains, as it does
at the Wiesn, and now and then snows. Its banner is a long gingerbread piped in icing, its
HUD the dark wood of a beer-tent bench over a band of lozenges, its timer figures beer with
a head of foam, its island banners gingerbread hearts and its stamps a beer mat; its title
the word in gingerbread, piped and dotted with sugar. The player colours are the shared
ones.

**Opera** (`opera.ts`, `art.opera`, `music.ts`), for either look: a night at the opera,
built of music itself — every other style is built of a material, this one of the score.
The sea is midnight blue, and **its waves are staves**: five gold lines swelling across the
water, broken off short of every coast, notes riding them as the melody runs on. Every
coast is the gilded edge of a stage with **its footlights lit**, the land a polished stage
floor. **Walls are piano keys** in the owner's colour, the black keys across the seams in a
keyboard's true pattern — none between E and F, or B and C — along a row at the keys' back
and down a column at their left, so a wall reads as a keyboard whichever way it runs.
Castles are opera houses — steps, a colonnade, a gilded cornice, a dome in the owner's
colour with a golden lyre on top — and **sealed is the house playing** (`FlagHoist`): its
windows lit and notes rising from its dome; a breach stops the music, and a rest hangs
where the notes were as the light goes down. **Sealed ground is a page of the score**,
ruled in staves of the owner's colour on one lattice, bar lines across them and a melody
written in from the seed. Guns are **brass horns** coiled on a stand in the owner's colour,
the bell turned to the target and notes bursting from it as they fire; a silenced horn is
**muted**, a mute stuffed in its bell. Shots are notes in the owner's colour, rocking as
they fly. A hit on a wall knocks a key out with **a sour note**, crooked and cracked; a shot
at sea spreads rings of sound, on land an ink blot; the sweep runs off in **a glissando**; a
piece set down lands as **a chord**; the piece in hand is sketched in pencil and crossed out
where it does not fit. **A conductor** stands on his podium in the corner Parchment gives
its compass rose, his baton beating time in four, quicker over a phase's last seconds and
in overtime. In **the finale** — the climax — the staves swell and
quicken and **two spotlights** sweep the board. Scenery is golden harps, music stands with
their chairs — a copse of them a section of the orchestra — singers of the choir in black
robes, mouths open, metronomes, and one boulder in three a grand piano with its lid up; on
the outer sea swans glide in circles, a gondolier sings his way across, and now and then
the Flying Dutchman's dark ship passes. Its banner is **the stage curtain**, red velvet in
deep folds with a gold fringe, lettered in gold italic; its HUD a black lacquered piano lid
with a keyboard for its rule; its timer gold italic figures; its island banners gilded
cartouches and its stamps a torn ticket; its title the word in noteheads on a five-line
staff behind a treble clef. The player colours are the shared ones.

**Office** (`office.ts`, `art.office`), for either look: an open-plan office at war with
itself, every department taking it deadly seriously — the user's idea, "weird and funny",
and silly by their choice. **The sea is the carpet**, charcoal tiles of two by two laid in
alternating directions so it shows a faint checker, flecked, an old stain here and there;
the land each department's pale linoleum, edged in aluminium skirting. **Walls are cubicle
partitions**: fabric panels in the owner's colour, flecked, an aluminium cap along the top, a
seam between panels and a kick plate at each face's foot, a memo pinned on now and then,
standing to the shared height; a player who is out has theirs under grey dust sheets.
Castles are **corner offices** seen across the desk — an executive chair in the owner's
colour, monitor, angled lamp, mug, phone and a nameplate — and **sealed is the office
working** (`FlagHoist`): the screen on with a bar chart climbing, the lamp lighting the desk,
the coffee steaming; a breach puts **a sad face** on the screen as it goes dark. **Sealed
ground is booked**: the owner's carpet tiles over the linoleum inside a border of floor tape
striped in the owner's colour and white — the owner's colour rather than yellow, which would
read as the amber player's. Guns are **photocopiers on the five-star base of an office
chair**, banded in the owner's colour, turning to their target, kicking back and flashing the
scan light as they fire; **a silenced one has "out of order" taped on**, crossed in red. Shots
are **paper planes** in the owner's colour, nose along their course. A hit on a wall throws
sheets fluttering down, paper clips and a bit of the panel; a plane on the carpet lies there
crumpled; on the linoleum it leaves **a coffee ring** that fades over `fx.craterRounds`. The
sweep **shreds** its panels; a piece set down **unfolds out of its flat-pack**; the piece in
hand is **a selection with marching ants**, a "not allowed" sign over it where it does not
fit. **A water cooler** stands in the corner Parchment gives its compass rose, glugging a
bubble now and then, two colleagues gossiping beside it under a balloon of "…". In **the
deadline** — the climax — the fluorescent tubes at the screen's edges
flicker and **every desk's phone rings**. Weather from the seed: snow is shredded paper from
the vents, rain the ceiling leaking into grey pails, fog the haze of burnt popcorn. Scenery is
potted ficus, open-plan desks with their computers — a copse of them a cluster — snake plants
and a cactus on a filing cabinet, and for boulders an abandoned swivel chair, archive boxes or,
one in three, a printer with a sheet jammed in it; on the outer carpet robot vacuums wander,
a stray paper plane glides across and now and then **a colleague races past on an office
chair, spinning**. Its banner is **continuous printer paper**, green bars and feed holes,
typed; its HUD the grey front of a filing cabinet under a rule of yellow and black floor tape;
its timer a desk clock's liquid crystal; its island banners **name stickers**; its stamps a
red rubber stamp; its title the word on sticky notes, a letter to each; and its finish sticky
notes and paper clips from the poppers, the winners' flag **a necktie** on an aluminium pole.
Named for the place, never after a programme or a product. The player colours are the shared
ones.

**Under the sea** (`undersea.ts`, `art.undersea`, `reef.ts`), for either look: the board on the
seabed, a colourful reef — the user's idea and choices, ARCHIVE 12u. **Each island is a sunlit
reef plateau** of pale sand, rippled by the current, and **the sea round it is the deep**:
turquoise at the plateau's edge, darkening tile by tile to ink, the drop-off curving round the
coast, the plateau's lip a rocky edge. **Light ripples over the sand** — caustics, two sets of
wavy lines drawn once and only slid, each its own way, through a mask of the land — **shafts of
light** slant down from the surface over everything, drifting and breathing, and **marine snow**
drifts down always. Walls are **coral** in the owner's colour, a brain coral's grooves winding
over each block and polyps dotted along them, a crevice between blocks so a shot visibly takes
one, the face its pitted rocky foot, standing to the shared height; a player who is out has
theirs **bleached** white. Castles are **shell palaces**, a conch standing on its end, whorl on
whorl to its spire, the bands and spire in the owner's colour, arched windows and a door; and
**sealed is the giant clam at the door open on a glowing pearl** (`FlagHoist`), a bubble rising
from it now and then; a breach shuts it. **Sealed ground is a meadow of seagrass** in the
owner's colour, blades leaning with the current, an anemone here and there, its edge in the
owner's light. Guns are **pufferfish** on a nest of rock, turned to their target, **puffing up
round** with every spine out as they fire and spitting bubbles after the shot; **a silenced one
hangs deflated and limp**, turned aside, a slow bubble rising. Shots are **sea urchins** in the
owner's colour, spinning, a trail of bubbles behind. A hit on a wall breaks off coral chips that
sink and settle, and **the little fish living in it dart away**; a shot into the deep sends up a
ring and a column of bubbles; on the sand a cloud of silt billows up and leaves a dimple that
fades over `fx.craterRounds`. The sweep crumbles its lumps to sand; a piece set down settles with
a puff of sand; the piece in hand is **outlined in a string of bubbles**, which have burst into
little stars of spray where it does not fit. **A shipwreck** lies in the corner Parchment gives
its compass rose, its bow rising from a mound of sand, portholes along it, weed hanging and a
bubble now and then — and **an octopus draped over the bow**, its arms swaying, blinking, which
blanches pale and dark by turns and curls its arms quicker while the clock presses. As **the
deep comes up** — the climax — the light dims, the water darkens toward the
screen's edges, **anglerfish lures** glow and bob there over the fish barely seen below, and
now and then **a whale's shadow** passes over the whole board. Weather from the seed: snow is
thick marine snow, rain the surface far above pocked by it, rings spreading faintly and the
shafts flickering, fog a plankton bloom greening the water. Scenery is kelp with its floats,
tube sponges, starfish, scallop shells, rocks crusted with barnacles, pale anemones, and one
boulder in three an anchor or a bottle with a message in it — **no coral**, which is the wall,
and no urchin, which is a shot; on the outer deep schools of silver fish wheel and turn as one,
jellyfish drift pulsing, and now and then a sea turtle or a manta ray glides across, hidden
behind the wreck. Its banner is a plank of bleached driftwood with barnacles at its ends; its
HUD a submarine's riveted hull under a riveted brass rule; its timer figures of bubbles; its
island banners scallop shells and its stamps a label tied on with rope; its title the word in
bubbles, and its finish bubbles and little fish in the winners' colours, the winners' flag a
pennant under a bronze **trident**. Named for the place, never the film the phrase is also a
song of: no mermaid, no singing crab. The player colours are the shared ones; the octopus is
taupe and the light white, so nothing on the board is a player's colour.

**Electric** (`electric.ts`, `art.electric`, `spark.ts`), for either look: **a storm laboratory**
— the user's own love of electricity, lightning and thunderstorms, and their choices, ARCHIVE
12v. Where Cyberpunk is digital neon, this is the analogue force and the apparatus that tamed it:
brass, copper, porcelain and glass on dark rock in a slate sea, under a thunderstorm. **White
lightning is the storm's; lightning in a player's colour means it is theirs, and live.** The sea
is near black, lighter where it breaks on the rock, whitecaps leaning on the wind; the land dark
slate, flagged and cracked, surf white along it. Walls are **a Faraday cage**: a mesh in the
owner's light over the owner's dark, each block framed thin in the owner's colour, the faces
barred in copper, standing to the shared height; now and then **current crackles along a
player's walls**, block to block; a player who is out has theirs green with verdigris. Castles
are **plasma globes** on brass pedestals banded in the owner's colour, and **sealed is the globe
lit** (`FlagHoist`), filaments dancing from the electrode to the glass in the owner's light, a
halo round it; a breach makes it sputter out; a player's who is out is cracked. **Sealed ground
is a charged floor**: deck plates washed in the owner's colour, a grid in the owner's light
between them with a stud where four plates meet, and **pulses of current running along every
other grid line**, each its own way (stamps, so they cost a placing each). Guns are **Tesla
towers** built in levels, after the C&C towers the user likes without copying them: a squat drum
of riveted plates in the owner's colour, a band of vents lit from inside, a brass collar, a rod
through three copper rings smaller as they rise, and a steel sphere on top; **firing, an arc
leaps from the sphere** toward the target, and a live tower throws a little crackle now and
then; **a silenced one is grounded**, vents dark, rings and sphere dull, a cable hanging slack
from it, smoking. Shots are **ball lightning** in the owner's colour,
tendrils licking off it. **A hit on a wall chains through the cage** to the blocks beside it,
sparks flying and smoke rising; on the rock a strike leaves a dark Lichtenberg burn that fades
over `fx.craterRounds` — soot, never the owner's glow, so it is not taken for sealed ground; in
the sea a ball fizzes out with a ring, sparks skating and steam. Every strike flashes white
where it lands, the one flash at a spot there is. The sweep shorts its blocks out with a pop; a
piece set down is **welded in** with a flash and sparks; the piece in hand is **a live wire**,
pulses of current gliding round it calmly, and where it does not fit **a short circuit**, the
wire broken and arcs jumping the gaps, changing shape a few times a second rather than every
frame — faster, the user found it hectic and unnerving. **A Jacob's ladder** stands in the corner Parchment gives its compass
rose, the arc climbing between its rods and snapping at the top, quicker while the clock
presses. **The storm overhead**: now and then a bolt forks down onto the outer sea in three
strokes, the sky flickering faintly over the whole screen with it — **only on outer sea at
least five tiles off the land**, so neither the bolt nor a branch crosses an island, where a
flash at a spot is an impact; none under reduced motion. As **the storm breaks** — overtime and
the final round — the bolts come far more often and the rain thickens. Weather from the seed:
rain slants on the wind, overcast is a drizzle, "snow" is hail bouncing, fog an ionised mist with
St. Elmo's fire on the towers, and a clear match has only heat lightning's flicker until the storm
breaks. Scenery is trees split and charred by lightning, telegraph poles with porcelain
insulators, fulgurites, lightning rods on stones, slate, and one boulder in three a Wimshurst
machine on its crate; on the outer sea electric eels leap, crackling as they arc out and strike
the water, a ship crosses with St. Elmo's fire on its masts, and a gull is blown past, all hidden
behind the ladder. Its banner is a marble switchboard, a brass knife switch at each end; its HUD
black bakelite over a copper bus bar riveted in brass; its timer **Nixie tubes**; its island
banners navy enamel plates and its stamps a scorched fuse label; its title the word written in
arcs between copper electrodes, flickering on; and its finish forked lightning in the winners'
colours, the winners' flag a bolt-cut pennant on a copper lightning rod, sparking at its point.
Under "Glowing" the arcs' halos are bloomed, at half resolution as Cyberpunk's are. The player
colours are the shared ones; the storm's lightning is white with a cool halo, and nothing else
on the board is a player's colour.

**Cartoon** (`cartoon.ts`, `art.cartoon`, `toon.ts`), for either look: **a 1930s rubber-hose
cartoon reel** — the user's idea, after the old cartoons and the games drawn like them, and their
choices, ARCHIVE 12zb. **Black ink on paper white, and the only colour a player's**: whatever
has colour is someone's. Named for the era's conventions alone — pie-cut eyes, white
four-fingered gloves, hose limbs, squash and stretch — and no character of any studio's.
**Everything alive moves on one beat** (`beatMs`, quicker while the clock presses,
`hurriedBeatMs`) **and in steps**, twelve drawings a second (`framesPerSecond`), "on twos", as
the cartoons did: a figure hops between beats and lands squashed. The sea is grey, lighter
along the coast, white wave crests bobbing on it, half up as half go down; the land paper white,
inked round thick, its shadow cast on the sea. Walls are **cartoon bricks** in the owner's
colour, two courses a block, the face a shade darker, a white shine on each, inked round; a
player's who is out, and rubble, grey. **Sealed ground is a dance floor**, the owner's colour
and white checkered. **Castles live**, figures stamped for each owner and mood: sealed, one
grins and dances — hops, sways, its gloved arms swapping each beat, a pennant flying and now and
then a note rising from it; unsealed it frets, brows up, arms hanging; **breached it panics**
for 2.4 s, eyes wide, sweating, arms flung up, shaking — the hoist's lowering, 550 ms, was
over before it read; a player's who is out stands grey and X-eyed, stars circling. Its face is
high on the keep, since a main castle's crown sits on its middle. Guns are **cannons with
faces**, the muzzle the mouth, on a carriage with a spoked wheel, facing their target: a live
one bounces on its wheels; firing, it squashes back, stretches out and settles, eyes screwed
shut, a puff of smoke from its muzzle; **a silenced one sleeps**, barrel drooping, Zs rising —
in a build phase a gun outside sealed ground visibly dozes until its wall is closed. Shots are
**black bombs**, turning as they fly, the fuse sparking a star in the owner's colour. A hit is a
white starburst — the one flash at a spot there is — bricks flying in the owner's colour, dust
and stars circling the hole; on the ground a crater fading over `fx.craterRounds`; in the sea a
splash. The sweep pops a block in a puff; a piece set down lands with dust puffing out under it.
**The piece in hand is carried in two white gloves**, bobbing on the beat; where it does not fit
it turns grey and shakes, and a glove wags a finger — in form, since red is a player's. **An
alarm clock on legs** dances in the corner, its hands ticking round a step each beat, and rings
wildly at the climax, hammer hammering, mouth wide. **The film**:
grain new at each step, a faint flicker, a hair now and then and scratches running down it, all
none under reduced motion, and a vignette drawn once on a small canvas and stretched over the
window (a Pixi radial gradient lost its stops' alpha). Weather from the seed: rain in short
slanting dashes of ink, snow in white flakes inked round, fog pale banks. Scenery is puffy trees
on bendy trunks, one in four with a face, toadstools, daisies with faces, tufts of grass, rocks
and haystacks, and **all of it moves on the beat from its foot**, neighbours a little out of step
(stamps, placed again at each step, the shadows left still): trees lean and squash, daisies and
grass sway further, toadstools and haystacks bounce, rocks only breathe — nothing round and black, which is a bomb; on the outer sea a fish
hops out grinning, a whale surfaces to spout and a rowing boat crosses, its oars pulling on
twos, hidden behind the clock. Its banner is a title card, grey rays bursting from its middle,
a white double rule along it, lettered fat and white, inked; its HUD a strip of film with its
sprocket holes; its timer fat white figures inked thick; its island banners white lozenges and
its stamps a black title card in a double rule, in italics, as "The End" was; under it the final
round's dusk is the film darkening and its embers white dust. Its title is the word in fat white
letters, bouncing by turns, the O looking out with pie-cut eyes; its finish stars in the
winners' colours, the winners' flag a pennant with a white star on a black pole held up by a
white glove. The player colours are the shared ones; nothing else on the board has colour.

**Christmas** (`christmas.ts`, `art.christmas`, `yule.ts`), for either look: **Christmas Eve on
snowy islands in a midnight sea** — the user's idea, its design left to us, ARCHIVE 12zc. Snow
always falls, drifting; **a blizzard**, thick, fast and slanting on the wind, in snowy weather and
at the climax. The sea is midnight blue, lighter where it laps the
ice, starlight glinting in it; the land snow, soft blue drifts and frost glints on it, an ice shelf
along the coast. Walls are **presents** wrapped in the owner's colour, a dot of their light in two
corners, white ribbon tied round each and a bow on one in three, dark seams between the boxes —
without them the ribbons ran on into a grid — and snow lying on the tops open to the sky; a
player's who is out, and rubble, plain cardboard. **Sealed ground is the owner's tartan** laid on
the snow: their colour washed over it, broad bands of their dark shade across and down every other
tile, a thin line of their light by each tile's edge. **Castles are Christmas trees** standing in a
present in the owner's colour, three tiers of fir with snow on each, a gold garland and baubles in
the owner's colours, and **sealed is the tree lit** (`FlagHoist`): warm-white fairy lights
twinkling to new brightnesses every `twinkleMs`, the star shining, each halo in an added layer; a
breach makes them sputter out; a player's who is out has a bare brown tree. **Guns are snowmen** in
the owner's scarf and hat-band, facing their target: firing, one leans into the throw, its arm
high with a snowball; **a silenced one has half melted**, slumped into a puddle, its hat over its
eyes. Trees and snowmen are stamped in one, nearest last, so a snowman north of a tree no longer
hides its top. Shots are **snowballs** trailing sparkles in the owner's colour. A hit is a white
puff of snow — the one flash at a spot — and on a wall the present bursts into scraps of wrapping
in the owner's colour and curls of ribbon; on open ground a dent in the snow fading over
`fx.craterRounds`; in the sea a splash with chips of ice. The piece in hand is **a present being
wrapped**, a bow on it; where it does not fit, grey, its edge broken into dashes, no bow. **A snow
globe** stands in the corner, a cottage with a lit window and a fir inside, its snow settling
slowly; at the climax it is shaken, rocking, its snow whirling. Scenery is snowy firs and spruces,
wooden sleds, lanterns glowing warm, igloos and snow-capped rocks — no snowman, which is a gun, and
nothing boxed, which is a wall; on the outer sea **Santa's sleigh** flies across now and then, four
reindeer and a trail of gold sparkles, its driver in a wine darker than any player's red, and ice
floes drift by with a seal or a polar bear on each, hidden behind the globe. Its banner is green
velvet edged in gold, snow along its top and fairy lights strung along its foot; its HUD the same
velvet over a string of fairy lights; its timer frosted figures rimmed in ice blue; its island
banners gift tags on a gold string and its stamps a red ribbon edged in gold. Its title is the word
as a fir garland, snow on the letters, fairy lights strung along them and a gold star on the B; its
finish snowflakes in the winners' colours, the winners' flag a Christmas stocking hung from a gold
pole with a star at its top. The player colours are the shared ones; the lights are warm white,
gold is the garlands' and the stars', and nothing else on the board is a player's colour.

**Noir** (`noir.ts`, `art.noir`), for either look: **a 1940s crime city at night drawn as a
hard-boiled graphic novel** — the user's wish for a cel-shaded look, refined with them into film
noir, ARCHIVE 12zn; the war over walls a turf war between gangs, and no game or film it was
inspired by named. **Cel-shaded**: two hard tones and a thick ink line, no gradients, the shadows
**hatched** — the hatching, the cross-hatching and the cobbles are patterns drawn once on small
canvases and laid into shapes as fills (`FillPattern`, in screen space), a few vertices a shape.
Black, white and grey; **the players' colours the only colour, as neon**. **The light carries
the meaning**: the streets are wet cobbles hatched over; **sealed ground is turf in a street
lamp's light** — lit cobbles, no hatching, the owner's colour faint in it, edged hard. Castles are
**speakeasies**, a neon sign in the owner's colour over the door, each with a street lamp at its
corner: sealed, the sign glows, door and windows lit warm, the lamp's halo on; **a breach makes
sign and lamp sputter out** and letters a sound word over the club; a player's who is out has
theirs closed — grey, boarded, a sign hanging from one nail, the lamp broken. Walls are **brick**
in the owner's colour, coursed in thin ink, the face hatched, a cross-hatched shadow cast below.
Guns are **rooftop guns** behind sandbags and a shield in the owner's colour: a live one's
**searchlight sweeps the night** (`searchlightSweepMs`); firing, it kicks back in a white muzzle
flash; **a silenced one stands in the dark**, cross-hatched, its barrel down. Shells trail speed
lines. **A hit is a cel-shaded blast** in three hard tones of white and grey, inked, bricks flying
in the owner's colour, smoke in outlined puffs, a crater on the ground; **a share of wall hits
(`wordChance`) and every breach letter a sound word**, in the reader's language (`noir.words`:
BLAM!, KRAK! — BUMM!, KRACH!). The words were once held for an impact frame, the screen flashed
white with speed lines; the testers found the flashes too much and liked the words, so the frame
went and the words came oftener, 0.15 of wall hits to 0.4 (2026-10-09). Weather from
the seed: **rain** in slanting strokes by default, fog banks in a foggy match, a dry night with
the drains steaming in a clear one; **the final round a thunderstorm**, heavier rain and lightning
struck twice (`lightningEveryMs`), its dusk a darkening rather than orange. The sea black harbour
water, the city's lamps broken in it, foam inked along stone quays with bollards; scenery dead
lamp posts, water towers, crates, a bin with a cat, parked forties cars and hydrants — nothing
lit, since a lamp burning is a sealed club's; a harbour tug crosses the outer sea, its wheelhouse
lit, smoke from its funnel. **A detective stands in the corner** under a lamp, trench coat and
fedora in silhouette, turning his head now and then, faster at the climax. Its banner is **a plain
strip of ink ruled in white**, lettered in white capitals inked thick, its lines in caption boxes
(the shadow of venetian blinds it was first, slats across the whole screen, too busy for the
testers, 2026-10-09); its HUD black comic panels with white gutters; its title blocky capitals lit
white above a grey band, a hatched shadow cast; its finish ink drops and a necktie for a flag.

**Stadium** (`sports.ts`, `sports/figures.ts`, `sports/stands.ts`, `art.sports`; ARCHIVE 14d,
designed with the user through two rounds of sketches), for either look: **a stadium**. Each island a pitch,
its turf mown in stripes, a red running track at its coast between chalk lines; the sea **the
stands**, a crowd seated in rows of navy seats, a pattern drawn once on a canvas for the tile and
laid in as a fill in screen space, with a concrete concourse where it meets the pitches. **The
guns are sportsmen** of ten ball sports — soccer, basketball, tennis, baseball, American
football, golf, volleyball, badminton, ice hockey and handball — a sport to a gun by its id and the
seed (`sportOf`), pictograms on one skeleton, each sport a table of joint angles: drawn in ink with
the jersey white and stamped tinted the owner's colour, the ball a stamp of its own. Ready is the
moment before the strike, the ball apart from the figure; firing, a release and a
follow-through, **the ball leaving from where it was** (the sim's path plus the offset to it,
shrinking to nothing by the landing); reloading, the same figure without its ball, which grows
back into it as the shot lands; silenced, sat on a bench, its ball beside it. Mirrored to face
the target, never turned. The cannon icon is the round's sport (`iconSport`, `Theme.iconKey`).
Walls are **padded barriers** in the owner's colour, a white stripe along the face; castles
**trophies** on plinths of it, shining while sealed, a glint crossing them, tarnished and tipped
once the player is out; sealed ground fresh-mown turf, lit, washed in the owner's colour. A shot
lands with its ball bouncing off and a puff of chalk, padding flying; into the stands it is caught,
arms shooting up. A castle sealed stands the crowd up in **a wave** running both ways from it (the
same crowd drawn on its feet, laid over the seated one in a band). A blimp crosses the outer
stands; a scoreboard stands in the corner, the phase's seconds in amber lamps, red and flashing
when the clock presses; at the climax the floodlights and camera flashes. Its banner and HUD an
LED scoreboard, the banner's call with the stadium's words under it ("Kick-off!", "Half-time!",
`BANNER_FLAVOUR`); its title jersey lettering; its finish confetti and a supporters' scarf.

**Pirates** (`pirates.ts`, `jolly.ts`, `art.pirates`; ARCHIVE 14q, its elements chosen by the
user), for either look: **a pirates' cove in bright Caribbean daylight** — not a treasure map,
which Parchment already is. The ocean deep blue under a swell of short arcs, lighter over the
slope, turquoise over the reef's shallows, foam on the beach; each island white sand round jungle.
Walls are **a log stockade**, three sharpened stakes to a tile stained with the owner's colour, a
rope of their light colour lashed along the face. Castles are **timber forts** under a roof in
the owner's colour, and **sealed is the Jolly Roger in the owner's colour flying from the fort's
pole** (`FlagHoist`), its windows lit; struck by a breach. **The guns are ship's cannon** on
painted truck carriages, mirrored to face the target, kicking back as they fire; **a gun ready to
fire has its parrot on it**, in the owner's colour under a black tricorn — a shot scares it up,
it circles over the gun until the gun is loaded again, then lands (`parrotFlight`); **a silenced
gun has a wooden plug in its muzzle** and no parrot (never asleep: sleep is the Lullaby Tower's).
Shots are **chain shot**, whirling; a hit throws splinters in the stockade's stain and now and
then a doubloon (`coinOdds`); a miss in the sea a column of spray. Sealed ground is sand swept
pale under the owner's wash, raked in furrows so it is never the shallows, **tiki torches at its
corners** (`torchSpots`). Ghost crabs amble sideways over open sand and run from shots, never on
sealed ground or anything built. Scenery is palms, huts, barrels, a half-buried chest,
cannonballs, an X and a skull; on the outer sea a sloop under a black flag, a rowboat, a bottle
with a message, dolphins and gulls. **A galleon rides at anchor in the corner**, rolling, its
lookout sweeping his spyglass, quicker when hurried. **At the climax the Kraken rises**: a squall
darkens the board and drives rain across, and slate arms come up out of the outer ocean round the
screen's sides, curling and swaying. Its banner a torn sail lettered in black, the call's words
under it ("Fire at will!", `BANNER_FLAVOUR`); its HUD a deck of planks under a rope rule; its timer
carved driftwood; its island banners wooden signs; its title nailed-up planks; its finish
doubloons and jewels, and the Jolly Roger on a mast.

**Anime** (`anime.ts`, `anime/`, `animeBanner.ts`, `art.anime`; ARCHIVE 14w, designed with the
user), for either look: **the match as an anime season on a summer's day**. The sea cel-painted,
lighter along the coasts, a white line of surf, glints popping; the shadows of tall clouds drift
over everything. **The guns are chibi heroes of eight clans** — martial artists, mages, maids,
school geniuses, soldiers, swordmasters, mecha pilots, idols — **a clan to a team** (`clanOrder`
from the seed), **their hair in the owner's colour**, two hairstyles a clan by the gun's id:
charging, an aura of flame growing as the shot flies; ready, the clan's pose and a glint;
firing, a shout and speed lines; silenced, a sweat drop and "…"; lulled, the snot bubble; out,
grey with spiral eyes; each clan its own shot. Walls cel-shaded stone in the owner's colour;
sealed ground manga screentone (a `FillPattern` a player); castles schools with clock towers on
**a magic circle that turns while sealed**, the clan's emblems on it, shattering at a breach. At
a breach, a Bertha's shell or a knockout **a small cut-in** — the attacker shouting, the one hit
shocked, split on a diagonal — slides in over open sea, never over anything in play
(`cutInSpot`). A mascot lounges on a water tank in the corner, startled when the clock presses;
a ferry and gulls on the outer sea; at the climax a sunset and focus lines from the screen's
edges. Its banners **episode cards**: the episode over your hero's portrait, its face the
moment's (`heroExpression`); its HUD white with screentone and pink; its finish inked stars.

**Mythos** (`mythology.ts`, `mythology/`, `art.mythology`; ARCHIVE 14x, designed with the user),
for either look: **the board as a black-figure vase** — black glaze on the clay, details incised.
The wine-dark sea with incised waves; walls **the meander** in the owner's colour; sealed ground
**a mosaic**; castles **temples** whose altar fire burns while sealed; **onager catapults** for
guns, one design, a shield in the owner's colour on the frame, the arm swinging back over the top
as the shot flies; stones and pots of burning oil; potsherds and cracked glaze at a hit. Sisyphus
in a tondo in the corner; the bearded gods leaning out of clouds at the climax; triremes and
dolphins; a frieze banner; laurel leaves to finish.

**Wild West** (`wildwest.ts`, `wildwest/`, `art.wildwest`; ARCHIVE 14y, designed with the user),
for either look: **mesas over a canyon floor at high noon**, no sea — cliffs of red rock in bands
under every south edge, the floor greyer, pebbled, shadowed. Adobe walls whitewashed in the
owner's colour; staked claims for sealed ground; frontier buildings with **windpumps turning while
sealed**; **mortar barrels** for guns, one design, hoops in the owner's colour, lobbing dynamite;
tumbleweeds rolling over open ground and the floor; a stagecoach and vultures; a locomotive in the
corner; high noon's widescreen bars at the climax; a wanted-poster banner; nuggets to finish.

The thirteen shape-drawn styles share `walls.ts`: the wall geometry (tops, faces, rim), and
hatching laid on one lattice so neighbouring tiles hatch as one fill.

**The style pass's last touches** (S8, S9; ARCHIVE 13b). **Sakura's walls are roofed** as its
keeps are: a dark ridge capped in light along the wall's run, round corners and tees, rows of
round tiles down to each eave, a hip where two eaves meet, dark tile-ends along every eave and a
gold shachihoko where a run ends, a wall two thick one broad roof; its **guns are bronze
barrels**, banded, on red-brown lacquered carriages bound in gold, the owner's crest a lozenge on
the front (a disc reads as a shot), a silenced gun a pale hemp cloth tied over barrel and bed.
**Opera's walls are a keyboard**: two narrow keys a block in a case of the owner's colour, an
ivory front edge, glossy black keys in groups of two and three counted along the run, the keys
breathing the owner's light so a wall never reads as the sealed score's cream. **Office's walls
are woven-fabric partitions** (a weave `FillPattern` over the owner's colour) under a bold
aluminium cap, aluminium strips between panels, now and then a photo, a calendar page or cream
sticky notes pinned on — never in a player's colour. **Halloween's walls are crypt stone** laid
irregularly, two or three stones a block, joints dark, the owner's spirit-light glowing in the
mortar round each block's edge, rarely a carved skull or ivy. **Under the sea's pufferfish rest
in reef nests** of sandstone cast with the owner's dark, strata and a worn hollow, barnacles
crusting the rocks. **Chocolate's walls are bar segments**, each scored with a raised inner
square, drips hashed one or two to a block; its shallows run smooth along the coast to a cream
rim; its fall pours in three glossy streams into a cream-rimmed pool; gummy bears and gingerbread
houses stand among the lollipops. **Oktoberfest's pretzels are salted in the owner's colour**
inside a ring of it, and a hit crate throws bottles in it. **Christmas at small tiles** keeps one
ribbon cross a present and fainter tartan, so walls never merge with sealed ground. **Electric's
rain thins over land.** **Noir's HUD is a comic page**: each player a dark panel in heavy ink
with white gutters, the phase and the big timer caption boxes in ink, the timer turning white
on black, never red, in its last seconds. **Toy bricks' score bar** sets each player's shape on
a light stud tile, so the blue player's reads on blue. **Stained glass's trees** are leaded
crowns of four leaf panes over a short trunk.

**Sharpness** (`sharpness.ts`, 2026-10-09; since 2026-10-24 Graphics' Low, ARCHIVE 14s): beside the Effects, in the menu and the pause menu,
Sharp draws the board at the screen's density (at most 2) and Fast at 1, the browser scaling it
up — a screen of density 2 has four times the pixels to fill, which on an integrated graphics
chip holds the frame rate down more than the drawing does. Taken at once mid-match: the window is
resized at the new resolution. **The music starts as the page opens** where the browser lets the
site play sound unasked — a permission given it, or the desktop app's own window
(`autoplayPolicy`) — and otherwise at the first click, as before; cues are never queued in a
context still waiting for one.

**Scenery on open land** (`scenery.ts`, `art.scenery`), in every style: copses of trees and
pines with bushes at their edges, and a few lone trees, bushes and boulders, placed from
the seed alone so every look puts them on the same tiles — only a step in from the coast,
and not on or beside a castle. Each style draws its own: trees in Medieval and Night, a
landscape plan's scalloped canopies in Blueprint, inked trees in Parchment, dim nodes in
Cyberpunk, lollipops, meringue, candy floss and cookies in Chocolate, dead trees, pumpkins,
toadstools and headstones in Halloween, cherry trees, pines, bamboo, garden rocks and stone
lanterns in Sakura, chestnut trees, beer-garden tables, gingerbread hearts, dropped Maß
mugs and sleeping revellers in Oktoberfest, harps, music stands, choir singers, metronomes
and grand pianos in Opera, potted plants, open-plan desks, cacti on filing cabinets, swivel chairs, archive boxes and
jammed printers in Office, kelp, tube sponges, starfish, scallop shells, barnacled rocks,
anemones, anchors and bottles in Under the sea, split trees, telegraph poles, fulgurites,
lightning rods and Wimshurst machines in Electric, swaying trees, toadstools, daisies with
faces, haystacks and rocks in Cartoon, firs, sleds, lanterns, igloos and snowy rocks in
Christmas, a faint dot in Minimal. **It must never read as wall**, nor as a gun or a
shot: Blueprint's trees were first a circle with a cross, a gun's survey mark in small,
and Medieval's boulders a round grey rock, a cannonball's double. A tile once built on or
sealed is cleared for the rest of the match, so nothing grows back through a breach; a
piece landing on scenery knocks it flat with a puff, told to the looks on screen only.
**Every style keeps life on the outer ocean** — outside the box round all the land,
where no shot ever flies, in neutral colours so nothing passing reads as a player's, and
none of it under reduced motion. Moved by one module (`ocean.ts`: things crossing a row,
circling, or surfacing for a while), drawn by each style (`pixel/ocean.ts`,
`seaLife.ts`): in Medieval and Night a boat under sail, gulls wheeling and fish jumping;
in Parchment an engraved ship and a sea serpent's coils, kept off the compass rose; in
Blueprint a ship drawn in plan on a dashed course; in Cyberpunk drones circling with a
searchlight on the water and a hover-craft trailing light; in Toy bricks a boat of bricks,
a rubber duck and a shark's fin; in Chocolate a paddle-boat, marshmallows and a whirlpool
under a glass pipe, kept off the chocolate fall; in Halloween a ghost ship, a flock of bats
and a will-o'-wisp; in Sakura a boat under a square sail, a line of cranes and a great wave,
hidden behind Mount Fuji as they pass it; in Oktoberfest a floating Maß, a reveller asleep
on a lilo and a Weißwurst swimming circles, hidden behind the Ferris wheel; in Opera swans, a singing gondolier and the Flying
Dutchman, hidden behind the conductor; in Office robot vacuums, a stray paper plane and a
colleague racing past on an office chair; in Under the sea schools of fish, jellyfish, a sea
turtle and a manta ray, hidden behind the wreck; in Electric electric eels leaping, a ship with
St. Elmo's fire on its masts and a gull blown past; in Cartoon a fish hopping, a whale spouting and
a rowing boat; in Christmas Santa's sleigh and ice floes with seals and polar bears; in Minimal a plain boat's silhouette. Anything tall keeps
to rows whose top is clear of the HUD bar.

**A piece in the corner, in every style** (`corner.ts`, PLAN 11.24, ARCHIVE 12t): in the
sea's bottom-right corner, the one the HUD leaves alone and clear of the big timer (`roseSpot`,
`cornerSpot`), each style stands something of its own — Parchment's compass rose, Chocolate's
chocolate fall, Halloween's moon and bats, Sakura's Mount Fuji, Oktoberfest's Ferris wheel,
Opera's conductor, Office's water cooler and its gossips, Under the sea's shipwreck with an
octopus draped over its bow (ARCHIVE 12u), Electric's Jacob's ladder (ARCHIVE 12v), Cartoon's alarm clock on legs (ARCHIVE 12zb), Christmas's snow globe (ARCHIVE 12zc); Minimal's signal buoy, bobbing, its
gold light blinking; Medieval's windmill on a rocky islet, sails turning, quicker in rain, in
the day's light and mirrored in the sea; Night's fishing boat at anchor, its lanterns swaying
and lighting the water, flaring in the final round; Cyberpunk's holographic billboard, a
wireframe cube turning on a panel of light, glitching as walls are hit, a warning in its place
in overtime; Blueprint's title block — BOLLFORT, sheet N of the rounds, the scale and a north
arrow — inked anew each round and stamped "FINAL" in red for the last, lettered in the
reader's language; Toy bricks' crane on a barge, its jib swinging and a brick lowered and
lifted, a hazard light strobing white in overtime; and Stained glass's hourglass, its sand
running with the phase's clock, turned over as each phase begins. Most hurry while the clock
presses (`pressing`). Neutral colours, never a player's: a crane's yellow would be the amber
player's. The style's sea life passes behind it. Each costs well under a millisecond a frame.

**The match's moments** (`camera.ts`, `art.camera`). The match opens
close on the viewer's own island, marked **"You are here"** until they choose a castle —
seats are shuffled onto islands, so nobody knows which is theirs until told — and pulls
out to the whole map before the castle choice opens. At game over the camera pushes
slowly onto the winners' islands, about where they stand, since the middle of the screen
is the summary's. **The camera moves of itself only while nothing is playable**, as a pure function
of the sim clock (the opening) or of time since the end, and stands still under reduced
motion — the one exception the **island zoom** (ARCHIVE 16j), a move the player asks for in the
build and cannon phases, a cut under reduced motion; the scene maps clicks and HTML overlays through it all the same, and the wipe's
masks sit outside it, since the banner's line is in screen space. **The last round is
marked**: its banner is headed "Final round" with "Fire!" under it, a stamp lands across
the board as it opens, the round counter says so, and a faint dusk holds at the screen's
edges, embers drifting up them (`finalEmberCount`) — in every style, beside Medieval's own sunset — never over the board's middle,
so no colour moves. The summary's filmstrip, the board at every resolution, was removed
after the test sessions: it did not look good and added nothing.

**Languages** (ARCHIVE 12g; more to come, PLAN §11 item 19): English, German and Hessian. Every
text a player reads is in `config/locale/<language>.json` — flat keys, whole sentences with
named placeholders, plurals as their forms — read in one place (`localeFiles.ts`, which the
desktop window and its quit dialog import too) and shown by `i18n.ts` (`t`, `ordinal`,
`formatNumber`, `listOf`, by the language's own `Intl` rules). What the game knows of a
language beyond its texts is its row in `LANGUAGE_TABLE` (`packages/config/src/languages.ts`):
its own name for the chooser, its `Intl` tag (dates too), the page's `lang`, and Steam's word
for it, which picks the language on the first start under Steam and names the Steamworks
files. A style's own texts are checked for every language of the table (`LocalesSchema`). A
language is added by its file, its row and the line reading it; a test fails on a file without
a row. The Options choose it with a picker (`data-ui="pick"` in `choices.ts`): the language in
use on one button, every language in a grid in a window over the Options, for a list too long
for a row of buttons. The texts are at `@bollfort/config/locales`, not in the configuration's
index, so the workers never carry them. Every language must have
exactly English's keys and placeholders, or `locale.test.ts` fails; a text a language lacks
shows in English. **A text is a key until it is shown**: tables held at module level keep
keys, so a change of language reaches them. The language is chosen in the menu's Options and the pause
menu, saved as `bollfort.language`, the browser's own on a first visit, and `&lang=` for
screenshots; the HUD follows at the next frame, panels built once listen for the change. It
is the page's own: nothing translated travels, and players at one table may each read their
own. The desktop window speaks the system's language. Names in a match's state ("Bot 3")
stay as the match began, since they travel; `CREDITS.md`, the README, the docs, logs and
recordings stay English.

**Looking at it.** `tools/screenshots.sh` captures fixed states against the dev server —
in real time through Playwright, which renders fine where virtual time does not — using
`&snapshot`, `&round`, `&idle` and a wait. Anything lasting under a second (debris, the
shake) still has to be seen by a person.
