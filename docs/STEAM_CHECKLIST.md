# The Steam checklist

Run before every Steam build goes to testers or out (STEAM.md §9.3), on the beta branch, with two
Steam accounts on two machines — one of them the host — and a third account or a phone's Steam
app for the friends list where a step asks. Tick each line; note what failed under the line, with
the build's commit. The first part is the spike's (S1, STEAM.md §3.3), run once on App ID 480.

## 0. The spike (S1, once)

Its code was on the branch `s1-steam-spike` (`spike/steam/`), its steps by hand in its
`spike/steam/README.md`; the branch was deleted once S3 passed the bench (2026-11-09, its last
commit `185c2ae02705`), with the steps' copies on `main`. Each answer went into STEAM.md §3.3. Everything one account can show
was checked by `spike/steam/auto.mjs` on both machines (Windows and Linux, 2026-11-07, all
passed), so only the tests by hand are left:

- [x] **The overlay on Linux**, the spike started from Steam's library as a non-Steam game, with
      `--no-sandbox` alone as its launch options (2026-11-07): **it does not draw** on the Linux
      desktop (STEAM.md §3.3). Where the Linux machine invites, try the spike's invite button
      (a dialog may open in Steam's own window) and else Steam's friends list (right-click a
      friend → Invite to game); the spike's README says so at each step.
- [ ] **The overlay on a Steam Deck** in Game Mode, if one is at hand: Shift+Tab's equivalent
      (the Steam button) and the invite dialog over the game.
- [ ] **The old P2P carries a match**: eight seats, people and bots, a whole match with no hash
      mismatch at the 30-tick hash rate, each machine hosting once; note the latency and anything
      that stalls, and how a 10 s and a 30 s outage on the guest recover.
- [x] **An invite with the game running** arrives as `GameLobbyJoinRequested` and seats the guest;
      **Join Game** from the friends list does the same (2026-11-09, STEAM.md §3.3 Q5).
- [x] **An invite with the game closed**: what Steam does on 480 (it starts Spacewar, not ours —
      the real test needs our App ID): Spacewar, as expected (2026-11-09, STEAM.md §3.3 Q5).
- [x] **A Public lobby seen from the other account** in `getLobbies()`, and joined (the bench's
      `public`, STEAM.md §3.4).
- [x] **An Invite-only lobby** joined by invite (2026-11-09, STEAM.md §3.3 Q5).
- [x] **A guest can invite**, not only the lobby's owner (needs a third account): yes, the
      third account seated (2026-11-09, STEAM.md §3.3 Q4).
- [x] **A controller under Steam Input**: the pad's name in the page, and the game played with it
      — works great on the Steam build under Steam, nothing set (the user, 2026-11-12).
- [ ] **Steam's gamepad keyboard** in Big Picture (`ShowGamepadTextInput`, STEAM.md §11).

## 1. Hosting and joining

For each lobby type — **Public**, **Friends** (the default), **Invite only**:

- [ ] The host opens a lobby of the type; the lobby shows it.
- [ ] A friend is invited from the overlay; the invite arrives and the friend lands in the lobby.
- [ ] Public: the lobby is listed in Find a game on the other machine; Friends: only for friends;
      Invite only: listed nowhere.

Joining:

- [ ] From an invite with the game **closed**: Steam starts it and it goes straight to the lobby.
- [ ] From an invite with the game **running**, in the menu and in another window of the game;
      and while the invited player is **in a match of their own**: asked first whether to leave it.
- [ ] **Nobody new joins a running match**: an invite or Join to a lobby whose match has started
      seats nobody, told the match is under way; no Join in the friends list during a match, and
      the match not in Find a game (STEAM.md S3.6).
- [ ] From the **friends list** (Join Game), and from **Find a game**.
- [ ] Names and avatars are the players' Steam ones, in the lobby and in the match.

## 2. The host's rights and leaving

- [ ] The host **removes** a guest: the guest goes back to the menu, told why.
- [ ] The removed guest tries to **rejoin** the same lobby — by invite, the friends list and the
      browser — and is refused each time.
- [ ] The **host quits** mid-match: every guest is told, and nobody is left on a dead board.
- [ ] A **guest drops** mid-match (network cut, or the game killed) and **comes back**: the seat
      is played by a bot meanwhile, and the guest rejoins it with the board right — by the
      restart's prompt, Back to the match, the host's code, and the host's **Invite back** in the
      pause menu, accepted with the game running and with it closed (S3.6).
- [ ] A guest drops **in the lobby** and comes back within 10 s: the same seat; after, it is free.

## 3. Play

- [ ] **Eight seats** with bots filling the empty ones, a whole match, every phase.
- [ ] **A tournament** across several matches, a friend in the host's team, saved and resumed.
- [ ] **The overlay** over a running match: it opens, the match goes on behind it, nothing hangs.
- [ ] **Special towers** switched on: a match with towers bought by people and bots.
- [ ] **Sound and music** play, in a match and in the menus.

## 4. Without Steam, and the controls

- [ ] **Steam not running** (Steam closed, the game started directly): the game opens, plays
      locally — bots, tournaments — and says online play needs Steam. No crash.
- [ ] **A controller** through every window — the menu, Options, How to play, the lobby, a
      tournament's screens, the pause menu, the end screen — and a whole match, with no mouse.
- [ ] The **on-screen keyboard** for a name and a room's code, from the controller.
- [ ] The **mouse** alone still plays everything, and Esc pauses.

## 5. The Deck, if one is at hand

- [ ] Starts from the Deck's library in Game Mode, with no launcher window.
- [ ] Every text readable at 1280 × 800; the controls show the Deck's glyphs.
- [ ] A match against bots from start to end; suspend and resume mid-match.

## 6. The build itself

- [ ] **No `steam_appid.txt`** in either depot.
- [ ] The **icon** shows in Steam's library, on the taskbar or dock, and on the window.
- [ ] The build is the **commit** meant: the one the Steam job packaged, noted with the results.
- [ ] **No recordings** are written by the packaged build.

## 7. Achievements (STEAM_ACHIEVEMENTS.md AC5)

Once, as they are entered, from `assets/steam/achievements.md` (written by `write.ts achievements`):

- [ ] The **seven stats** entered as the sheet lists them, INT, increment only, set by the client.
- [ ] The **50 achievements** in the sheet's order, API names exactly, none hidden, the five stats'
      achievements linked to their stat and range; both icons each from
      `assets/steam/achievements/`.
- [ ] The **German texts**: the localisation file exported, `write.ts achievement-texts --from` it,
      uploaded; Steam's page shows the German names. If the export's shape differs from the
      writer's, fix the writer, not the file.
- [ ] Published, then tried on the beta branch with `BOLLFORT_ACHIEVEMENTS` unset (our App ID):

Every build after:

- [ ] **A versus match** against bots driven from the menu: Breaking ground pops up in the overlay,
      and the stats rise (`castles_sealed` in Steam's stats for the account).
- [ ] **A campaign level** from New campaign: Hold the shore on clearing it, and `ships_sunk` rises.
- [ ] **A co-op campaign level** on two accounts: All hands on deck on both.
- [ ] A stat's achievement shows its **progress** at a quarter (Steam's toast), and unlocks at its
      count.
- [ ] **Steam not running**: nothing breaks, nothing unlocks.

## 8. Steam Cloud (STEAM.md §9.4)

Once, as it is entered: the quota, and the Auto-Cloud root and its Linux override, as §9.4 says.

Every build after, with one account on both machines:

- [ ] A **campaign** begun on the first machine, a level cleared, the game quit: on the second
      it is under Resume campaign at the same level.
- [ ] A **tournament** begun on the second, a match played, quit: on the first it is resumed.
- [ ] A save **deleted** on one machine is gone on the other after its next start.
- [ ] Saves made **before** Steam Cloud (an old build first) are still there after the update,
      and reach the other machine.
- [ ] `%APPDATA%\Bollfort\cloud` (Windows), `~/.config/Bollfort/cloud` (Linux) holds one
      `.json` a save and nothing else.
