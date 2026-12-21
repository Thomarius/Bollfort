import {
  BotTowerSchema,
  CAMPAIGN_MAX_PLAYERS,
  CampaignDifficultySchema,
  LevelSchema,
  MatchSettingsSchema,
  MutatorIdSchema,
  PersonalitySchema,
  ROYALE_MAX_PLAYERS,
  RoyaleConfigSchema,
  SettingBoundsSchema,
  TowerVariantSchema,
  UpgradeKindSchema,
} from '@bollfort/config';
import { z } from 'zod';

import { SnapshotSchema } from './snapshot.js';

/**
 * Bumped on any breaking change to the message set; mismatched clients are rejected. 27: the
 * Lightning Tower, a variant and a ruleset key a v0.9.7 page does not know (2026-10-17). 28:
 * the Biggest Bertha, the same again for v0.9.9 (2026-10-17). 29: the Laser Tower, the
 * same for v0.9.11 (2026-10-21). 30: the Frost Cannon, its variants, its ruleset key and the
 * snapshot's freezes (2026-10-21). 31: the Lullaby Tower, the same and a gun's sleep (2026-10-21).
 * 32: the bots' towers, set by the host in the lobby (2026-10-25). 33: a tournament's bots'
 * towers, fixed for its whole length and sent with its table (2026-10-28). 34: the Subwoofer,
 * its variants, its ruleset key and the snapshot's waves (2026-10-30). 35: the host's Remove, a
 * browser's ID on joining, and the games browser's listing with towers and without rounds
 * (STEAM.md K and B, 2026-11-03). 36: a seat's Steam ID, for its avatar (STEAM.md §7.3, S3).
 * 37: the Drone Tower, its variants, its ruleset key and a player's anchor (2026-11-20). 38: the
 * Fortified Tower on trial, its variants, its ruleset key, a gun's barrels and a wave's absorbed
 * lanes (2026-11-21). 39: campaign rooms — a level's setup and the host's save, the
 * snapshot's fleet, one player in a campaign (docs/CAMPAIGN.md §13, 2026-11-25). 40: a campaign
 * level's continues and firepower in its setup, the grunts' taken castles in the snapshot
 * (2026-11-26). 41: a campaign level's waves, grunts and ice by its own rounds, the rounds played
 * before it gone from its ruleset (2026-11-28). 42: a ship's rest between runs in a battle, its
 * ruleset key and the ship's rest in the snapshot (2026-11-28). 43: each player's upgrades in
 * place of the team's firepower in a level's setup and ruleset, a person's choice of upgrade and
 * its word to the room (docs/CAMPAIGN.md §10, 2026-11-28). 44: the special towers in a campaign —
 * each player's tower in a level's setup, a person's choice of tower, a drone's missile following
 * its ship in the snapshot (CAMPAIGN §10, CA17, 2026-11-29). 45: a seat's colour in a campaign's
 * room, and a person's choice of it (2026-11-29). 46: a campaign fleet's waves scaled for a team
 * (`fleet.waveScale`, 2026-11-30). 47: CA18's upgrades, Sea mines and the Icebreaker — their kinds,
 * each player's in a level's ruleset, the mines in the snapshot (CAMPAIGN §10.1, 2026-12-01). 48: `skip_cannons`, the cannons left given up after
 * refused placements (`cannons.skipAfterMisses`, an experiment, 2026-12-02). 49: mutators — a
 * table's choice in its settings and its listing, their names in the ruleset (docs/MUTATORS.md,
 * 2026-12-02). 50: the mutators' mechanics in the ruleset — Golden round's
 * `scoring.lastRoundFactor`, Earthquake's `hazards`, Stubborn pieces' `build.fixedOrientation`
 * (docs/MUTATORS.md M2, 2026-12-02). 51: Crazy tiles' `build.wildPiece` and Ice age's
 * `hazards.ice` in the ruleset (docs/MUTATORS.md M3, 2026-12-02). 52: the Grunts mutator —
 * `hazards.grunts`, the snapshot's raid — and fire at any island, your own and a teammate's too
 * (docs/MUTATORS.md §6, 2026-12-02). 54: the mutators' hazards dealt once a barrage's last shot
 * is down, `hazardsRound` in the snapshot; Earthquake's `hazards.quake.share` and Crazy tiles'
 * `build.wildPiece.slots`, a place drawn each round (the testers', 2026-12-03). 55: a member
 * failing with the team's pool empty goes out alone, `elimination.teamOutTogether` in the
 * ruleset (the user's, 2026-12-03). 56: the table's pause switch — `pauses` in a host's
 * `configure`, the room and its listing; with it off, a match of two people or more is not
 * paused (the user's, 2026-12-04). 57: battle royale rooms — `create`'s `royale` mode, the host's
 * `royaleConfigure`, and the room's `royaleRoom`, `royale`, `board` and `standings`
 * (docs/BATTLE_ROYALE.md §4, BR4, 2026-12-06). 58: the next battle's battlefields in a battle
 * royale's `standings`, decided as the round before is resolved, for a page to make its next
 * board's looks in good time (BATTLE_ROYALE §6.2, BR6, 2026-12-06). 59: a battle royale's
 * lobby — its archnemesis, set by the host and named in the game's `royale`, and its rooms in the
 * games browser's listing, more than eight players (BR6, 2026-12-07). 60: a battle royale's page
 * saying it is ready for its next battlefield, `royaleReady`, the battle begun once all are (BR7,
 * 2026-12-07). 61: a battle royale's spectating, `follow` — a person who is out sent the board of
 * a player still in, and that board's commits (BATTLE_ROYALE §8, 2026-12-07). 62: a battle
 * royale's duos (BATTLE_ROYALE §8) — `create`'s `duos`, a lobby seat's `team`, `royaleTeam`, and
 * the mode in the room, its listing and the game's players' teams (BRT2, 2026-12-07). 63: a duos
 * person's bot partner, named and its tower chosen by them — `royalePartner`, a lobby seat's
 * `partner` (the users' test, 2026-12-08). 64: a battle royale's standings between build and
 * cannon phase (BATTLE_ROYALE §9, BRL2, 2026-12-08) — the coordinator's `royale_release` in a
 * commit, never from a page (`PlayerActionSchema`), a held board's `royaleHeld` in the snapshot,
 * and the standings' `release`, the tick the outs take effect. 65: a battle royale's room handed
 * over to a successor's app as its host goes out (BATTLE_ROYALE §11.5, BRH3) — the save to the
 * successor's page in `royaleHandover`'s parts, its `handoverReady`, and `royaleMoved` to every page.
 * 66: the Ring of Fire on trial (docs/SPECIAL_TOWERS.md §2.12, 2026-12-11) — its kind and variants,
 * and the snapshot's `fireRings`. 67: the Haunted Tower on trial (§2.13, 2026-12-11) — its kind and
 * variants, and the snapshot's `ghosts`.
 * 68: the campaign's minor upgrades (CAMPAIGN §10.2, 2026-12-21) — their kinds, a level's rules for
 * them, and the snapshot's weak ships, `hullsLeft` and `wardsLeft`.
 */
export const PROTOCOL_VERSION = 68;

/**
 * A player's intent, as a page sends it. The server overwrites `player` with the sender's own
 * seat before doing anything with it, so a client cannot act on another's behalf.
 */
const PLAYER_ACTIONS = [
  z.strictObject({
    kind: z.literal('select_castle'),
    player: z.number().int().nonnegative(),
    castleId: z.number().int().nonnegative(),
  }),
  z.strictObject({
    kind: z.literal('fire'),
    player: z.number().int().nonnegative(),
    x: z.number().int(),
    y: z.number().int(),
  }),
  z.strictObject({
    kind: z.literal('place_piece'),
    player: z.number().int().nonnegative(),
    x: z.number().int(),
    y: z.number().int(),
    rotation: z.number().int(),
  }),
  z.strictObject({
    kind: z.literal('place_cannon'),
    player: z.number().int().nonnegative(),
    x: z.number().int(),
    y: z.number().int(),
    /** The player's special tower rather than an ordinary cannon; absent means a cannon. */
    special: z.literal(true).optional(),
  }),
  z.strictObject({
    kind: z.literal('skip_cannons'),
    player: z.number().int().nonnegative(),
  }),
] as const;

/** What a page may send: never the coordinator's own, which no message from a page parses as. */
export const PlayerActionSchema = z.discriminatedUnion('kind', PLAYER_ACTIONS);

/**
 * Every action a board may be given, as a commit and a recording carry them: a player's, or a
 * battle royale's coordinator's release of a held board (protocol 64, docs/BATTLE_ROYALE.md §9.3),
 * which the room applies itself and a page never sends.
 */
export const ActionSchema = z.discriminatedUnion('kind', [
  ...PLAYER_ACTIONS,
  z.strictObject({
    kind: z.literal('royale_release'),
    player: z.number().int().nonnegative(),
    phaseEndTick: z.number().int().nonnegative(),
  }),
]);

/**
 * A browser's own random ID, kept in its storage and sent with every create and join: how a room
 * knows a guest its host removed when they come back in a new tab (STEAM.md §5). Outside Steam
 * a deterrent, not security — clearing the browser's data gets round it.
 */
export const BrowserIdSchema = z.string().min(8).max(64);

/** A Steam ID: its 64 bits as decimal digits. */
export const SteamIdSchema = z.string().regex(/^\d{1,20}$/);

export const SeatSchema = z.strictObject({
  playerId: z.number().int().nonnegative(),
  name: z.string(),
  isBot: z.boolean(),
  connected: z.boolean(),
  ready: z.boolean(),
  /**
   * The special tower the person in this seat chose, at its cost, or null for none; a bot's
   * seat brings the one drawn for it from the seed (`drawnSpecial`), which every page works
   * out itself.
   */
  special: TowerVariantSchema.nullable(),
  /**
   * The colour the person in this seat chose in a campaign's room, as a slot of the players'
   * palette (`art.players`), its shape with it; each seat's its own (protocol 45). Absent outside
   * a campaign's room, where a seat's colour is its player's.
   */
  colour: z.number().int().min(0).max(7).optional(),
  /**
   * A battle royale's duos lobby (protocol 62): the team this person sits in, counted from 0 to
   * half the players less one; a team with one person in it is given a bot. Absent elsewhere.
   */
  team: z.number().int().nonnegative().optional(),
  /**
   * In a battle royale's duos lobby (protocol 63): the bot partner this person brings while alone
   * in their team, named by them, its tower theirs to choose — Random, `drawn`, until chosen.
   */
  partner: z.strictObject({ name: z.string(), tower: BotTowerSchema }).optional(),
  /**
   * The Steam ID of the person in this seat under the Steam build, for their avatar: the
   * server's, taken from the link they came by (STEAM.md §7.3), never what a page claims.
   * Null or absent outside Steam and for bots.
   */
  steamId: SteamIdSchema.nullable().optional(),
});
export type Seat = z.infer<typeof SeatSchema>;

/**
 * A tournament's match as its host sends it to the room (ARCHIVE 12zj): every
 * seat as the tournament has it, and which of them a person may take — the host's team's.
 * The tournament lives on the host's computer; the room only plays the match it is given.
 */
export const TournamentTableSchema = z.strictObject({
  seats: z
    .array(
      z.strictObject({
        name: z.string().min(1).max(24),
        /** Null for the host's own seat; otherwise the level of the seat's bot. */
        level: LevelSchema.nullable(),
        personality: PersonalitySchema.nullable(),
        /** The seat's team, by its place in the match. */
        team: z.number().int().nonnegative(),
        /** A person may take this seat in place of its bot. */
        open: z.boolean(),
        /**
         * The tower the seat's bot brings, fixed for the whole tournament (protocol 33, the
         * user's, 2026-10-28), or null for none; absent for the host's seat.
         */
        tower: TowerVariantSchema.nullable().optional(),
      }),
    )
    .min(2)
    .max(8),
  /** Each team's name, by its place in the match. */
  teamNames: z.array(z.string().min(1).max(32)).max(8),
  settings: MatchSettingsSchema,
  seed: z.number().int().nonnegative().max(0xffffffff),
  tournament: z.strictObject({
    id: z.string().min(1).max(64),
    step: z.number().int().nonnegative(),
  }),
  /** Where the tournament stands, in the host's words, for the teammates' lobby. */
  stage: z.string().max(160),
});
export type TournamentTable = z.infer<typeof TournamentTableSchema>;

/**
 * A campaign level as the host sends it to the room (docs/CAMPAIGN.md §13): what
 * `campaignRuleset` builds the level's rules from, which the server does itself from its own
 * campaign config. The carry is the host's to send, checked by schema and bounds only: a co-op
 * host cheating only cheats their own team.
 */
export const CampaignSetupSchema = z
  .strictObject({
    difficulty: CampaignDifficultySchema,
    level: z.number().int().nonnegative().max(15),
    players: z.number().int().min(1).max(CAMPAIGN_MAX_PLAYERS),
    seed: z.number().int().nonnegative().max(0xffffffff),
    carry: z.strictObject({
      scores: z.array(z.number().int().min(-1e8).max(1e8)).max(CAMPAIGN_MAX_PLAYERS),
      roundsPlayed: z.number().int().nonnegative().max(9999),
      upgrades: z.array(z.array(UpgradeKindSchema).max(16)).max(CAMPAIGN_MAX_PLAYERS),
      towers: z.array(TowerVariantSchema.nullable()).max(CAMPAIGN_MAX_PLAYERS),
    }),
  })
  .refine((setup) => setup.carry.scores.length === setup.players, {
    message: 'a score for each player',
    path: ['carry', 'scores'],
  })
  .refine((setup) => setup.carry.upgrades.length === setup.players, {
    message: 'upgrades for each player',
    path: ['carry', 'upgrades'],
  })
  .refine((setup) => setup.carry.towers.length === setup.players, {
    message: 'a tower or none for each player',
    path: ['carry', 'towers'],
  });
export type CampaignSetup = z.infer<typeof CampaignSetupSchema>;

export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('create'),
    protocol: z.number().int(),
    name: z.string().min(1).max(24),
    /** 2 to 8; 1 to 3 for a campaign's room. */
    players: z.number().int().min(1).max(8),
    /**
     * Listed in the open games browser, the default; a private room is joined by its
     * code alone. Chosen once, as the room is made.
     */
    public: z.boolean().optional(),
    browserId: BrowserIdSchema.optional(),
    /**
     * A campaign's room (protocol 39): its seats are people's alone, never bots', and it plays
     * the campaign levels its host sends. A battle royale's (protocol 57, BATTLE_ROYALE §4): its
     * table set by `royaleConfigure`, `players` not read.
     */
    mode: z.enum(['campaign', 'royale']).optional(),
    /**
     * A battle royale's teams of two (protocol 62, BATTLE_ROYALE §8): chosen as the room is made
     * and fixed for its life. Read only in the `royale` mode.
     */
    duos: z.boolean().optional(),
  }),
  z.strictObject({
    type: z.literal('join'),
    protocol: z.number().int(),
    name: z.string().min(1).max(24),
    code: z.string().min(4).max(12),
    /** Presenting a token reclaims a seat instead of taking a new one. */
    token: z.string().optional(),
    browserId: BrowserIdSchema.optional(),
  }),
  z.strictObject({ type: z.literal('ready'), ready: z.boolean() }),
  /**
   * Anyone, before the match starts: the special tower they bring at its cost, or null for none —
   * each person their own (docs/SPECIAL_TOWERS.md). Read only if the match plays towers.
   */
  z.strictObject({ type: z.literal('special'), special: TowerVariantSchema.nullable() }),
  /**
   * Anyone in a campaign's room, between levels: the colour they want, a slot of the players'
   * palette; refused while another seat has it (protocol 45).
   */
  z.strictObject({ type: z.literal('colour'), colour: z.number().int().min(0).max(7) }),
  /**
   * Host only, before the match starts: the skill of the bots filling the empty
   * seats, indexed by seat, and any match settings to change. Entries for seats a
   * person holds are ignored, and so is a setting outside the server's bounds.
   */
  z.strictObject({
    type: z.literal('configure'),
    bots: z.array(LevelSchema).optional(),
    /** The tower each seat's bot brings, by seat, as `bots` sets their levels. */
    botTowers: z.array(BotTowerSchema).max(8).optional(),
    settings: MatchSettingsSchema.partial().optional(),
    /** Seats at the table; refused unless the team size allows it and everyone fits. */
    playerCount: z.number().int().min(2).max(8).optional(),
    /** Each seat's team, by seat; taken only if it makes equal teams. */
    teams: z.array(z.number().int().nonnegative()).max(8).optional(),
    /** The map: every island, castle and seat's island follow from it. */
    seed: z.number().int().nonnegative().max(0xffffffff).optional(),
    /** A bot to play the host's own seat, or null for the host to play it. */
    hostBot: LevelSchema.nullable().optional(),
    /**
     * Whether a match of two people or more may be paused (the user's, 2026-12-04). Taken at
     * any table, a tournament's and a campaign's too, since it is the room's and not the rules'.
     */
    pauses: z.boolean().optional(),
    /**
     * Moves the person in seat `from` to seat `to`, swapping places with whoever is
     * there — another person, or a bot, which keeps its skill. Teams belong to seats, so
     * this is how the host puts people on the same team or on opposing ones.
     */
    move: z
      .strictObject({
        from: z.number().int().nonnegative().max(7),
        to: z.number().int().nonnegative().max(7),
      })
      .optional(),
  }),
  /**
   * The host of a battle royale's room, before it starts (protocol 57): its players, people and
   * bots, within the server's `royale.room` limits; the range each bot's level is drawn from; and
   * whether special towers are played. Anything outside the limits is ignored.
   */
  z.strictObject({
    type: z.literal('royaleConfigure'),
    players: z.number().int().min(2).max(ROYALE_MAX_PLAYERS).optional(),
    levels: z.strictObject({ min: LevelSchema, max: LevelSchema }).optional(),
    specials: z.boolean().optional(),
    /**
     * One bot a level above the range's top under this name, as a tournament's archnemesis
     * (protocol 59); null for none.
     */
    archnemesis: z.string().trim().min(1).max(16).nullable().optional(),
  }),
  /**
   * A battle royale's page, on its own board before a battle: ready for its next battlefield, its
   * looks made, in the round given (protocol 60). The room forms the battlefields once every
   * person still in has said so, or has waited long enough (`royale.battle.readyWaitMs`).
   */
  /**
   * A person in a battle royale's duos lobby choosing their team (protocol 62): this one, with a
   * place free beside them, or null for a team of their own. Refused once begun.
   */
  /**
   * A person in a battle royale's duos lobby naming the bot partner they bring while alone, and
   * choosing its tower (protocol 63), as a tournament's host sets a teammate. Refused once begun.
   */
  z.strictObject({
    type: z.literal('royalePartner'),
    name: z.string().trim().min(1).max(16),
    tower: BotTowerSchema,
  }),
  z.strictObject({
    type: z.literal('royaleTeam'),
    team: z.number().int().nonnegative().max(ROYALE_MAX_PLAYERS).nullable(),
  }),
  z.strictObject({
    type: z.literal('royaleReady'),
    round: z.number().int().nonnegative(),
  }),
  /**
   * A battle royale's person who is out, spectating (protocol 61): sent the board of this player of
   * the game, still in, as it stands, then its commits and every board the player is moved onto.
   */
  z.strictObject({
    type: z.literal('follow'),
    player: z.number().int().nonnegative(),
  }),
  /**
   * A battle royale's successor's page (protocol 65, BATTLE_ROYALE §11.5): its app runs the game
   * from the save it was sent (`royaleHandover`), or `ok` false, it could not — the old room then
   * resumes at once rather than after `royale.handover.answerMs`.
   */
  z.strictObject({ type: z.literal('handoverReady'), ok: z.boolean() }),
  z.strictObject({ type: z.literal('start') }),
  /**
   * Host only, in the lobby: the person in `seat` is sent back to the menu, their seat a bot's
   * again, and may not join this room again (STEAM.md §5).
   */
  z.strictObject({ type: z.literal('remove'), seat: z.number().int().nonnegative().max(7) }),
  /**
   * The host, once a match is over, brings everyone still at the table back to its lobby
   * as it was, with a new map (PLAN 11.18 Y6).
   */
  z.strictObject({ type: z.literal('rematch') }),
  /**
   * The host, before a match or once one is over: the room plays this tournament's match
   * next, and goes back to its lobby to wait for it. Nothing about it can be changed in the
   * room but who of the people sits in which of the open seats. `save` is the host's
   * tournament as it stands, as JSON, passed on untouched for the teammates' pages to show
   * its standings and bracket: the one message allowed past `maxMessageBytes`, up to
   * `maxTournamentBytes`.
   */
  z.strictObject({
    type: z.literal('tournament'),
    table: TournamentTableSchema,
    save: z.string(),
  }),
  /**
   * The host, once their tournament is over — won, or their team out — as the room closes:
   * there is no next match to send, so the finished tournament goes alone, for the
   * teammates' pages to show its end. Without it they waited on the last match's summary
   * for a host who had gone (the tournament tests, 2026-10-09). Up to `maxTournamentBytes`.
   */
  z.strictObject({ type: z.literal('tournamentEnd'), save: z.string() }),
  /**
   * The host of a campaign's room, before a level or once one is over: the room plays this level
   * next and goes back to its lobby to wait for it — or, with `level` null, the campaign is over
   * and only the save goes on. `save` is the host's campaign as it stands, as JSON, passed on
   * untouched for the teammates' pages to show (the host keeps the only save, the user's,
   * 2026-11-25). Up to `maxTournamentBytes`, as a tournament's.
   */
  z.strictObject({
    type: z.literal('campaign'),
    level: CampaignSetupSchema.nullable(),
    save: z.string(),
  }),
  /**
   * A campaign room's person, between levels: the upgrade they choose from their offer
   * (docs/CAMPAIGN.md §10). The server names the player and passes it to the room as
   * `upgradeChosen`; the host's page, which keeps the save, takes it in and sends the campaign on.
   */
  z.strictObject({ type: z.literal('upgrade'), upgrade: UpgradeKindSchema }),
  /** The same for the tower a person chooses after the Special tower card (protocol 44). */
  z.strictObject({ type: z.literal('towerChoice'), tower: TowerVariantSchema }),
  z.strictObject({ type: z.literal('action'), action: PlayerActionSchema }),
  /**
   * A pause or a resume. Anyone may resume; a pause is taken from anyone while the room's
   * `pauses` is on, or while one person is at the table, and refused otherwise.
   */
  z.strictObject({ type: z.literal('pause'), paused: z.boolean() }),
  z.strictObject({ type: z.literal('ping'), t: z.number() }),
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

export const ServerMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('welcome'),
    protocol: z.number().int(),
    code: z.string(),
    playerId: z.number().int().nonnegative(),
    /** Presented on reconnect to reclaim this seat. */
    token: z.string(),
    hostId: z.number().int().nonnegative(),
  }),
  z.strictObject({
    type: z.literal('room'),
    code: z.string(),
    seats: z.array(SeatSchema),
    /** Total seats at the table; any beyond the joined players are filled by bots. */
    playerCount: z.number().int().min(1).max(8),
    /** Skill level of the bot in each seat, so everyone can see what they are about to face. */
    bots: z.array(LevelSchema),
    /**
     * The tower the bot in each seat brings, as the host set it — `drawn`, its draw from the
     * seed, which every page works out itself (`drawnSpecial`). Read only where towers are played.
     */
    botTowers: z.array(BotTowerSchema),
    /** The match settings as they stand, and what the host may set them to. */
    settings: MatchSettingsSchema,
    settingBounds: SettingBoundsSchema,
    /** Each seat's team, by seat. */
    teams: z.array(z.number().int().nonnegative()),
    /**
     * The match seed, drawn when the room is created rather than at the start, so the
     * lobby can show the map that will be played — and which island each seat gets.
     */
    seed: z.number().int().nonnegative(),
    /** The bot playing the host's seat while the host watches, or null. */
    hostBot: LevelSchema.nullable(),
    /**
     * The host's pause switch: on, anyone may pause, as before; off, a match of two people or
     * more goes on while somebody has its menu open (protocol 56).
     */
    pauses: z.boolean(),
    /** The player counts the rules allow at all, before the team size narrows them. */
    playerLimits: z.strictObject({ min: z.number().int(), max: z.number().int() }),
    hostId: z.number().int().nonnegative(),
    started: z.boolean(),
    /**
     * The server's address on the internet while its port is open there (PLAN 11.21), or
     * null: the lobby offers it as an invitation, with the room's code.
     */
    internet: z.string().nullable(),
    /** The tournament's match the room is set for, or null for a room of its own choosing. */
    tournament: TournamentTableSchema.nullable(),
    /**
     * A campaign's room (protocol 39): the level it is set for, or null while its host has sent
     * none yet — or once the campaign is over. Absent from every other room.
     */
    campaign: z.strictObject({ level: CampaignSetupSchema.nullable() }).optional(),
  }),
  z.strictObject({ type: z.literal('snapshot'), snapshot: SnapshotSchema }),
  /**
   * The actions applied at one tick, after which the tick was stepped. Receiving
   * commit T means the client may safely advance its own simulation to T + 1: the
   * server never assigns an action to a tick it has already stepped past.
   */
  z.strictObject({
    type: z.literal('commit'),
    tick: z.number().int().nonnegative(),
    actions: z.array(ActionSchema),
    /** Periodic state fingerprint; a mismatch means the client has desynced. */
    hash: z.string().optional(),
  }),
  /**
   * The match stopped or started again. While paused the server steps no ticks, so no
   * commits come; `by` is the player who asked, for the overlay to name.
   */
  z.strictObject({
    type: z.literal('paused'),
    paused: z.boolean(),
    by: z.number().int().nonnegative(),
  }),
  z.strictObject({
    type: z.literal('rejected'),
    action: ActionSchema,
    reason: z.string(),
  }),
  z.strictObject({
    type: z.literal('pong'),
    t: z.number(),
    serverTick: z.number().int().nonnegative(),
  }),
  /**
   * The host's tournament as it stands, as JSON (TOURNAMENT §1.7): sent with each match's
   * table, and to whoever joins, so a teammate's lobby shows what the host's does.
   */
  z.strictObject({ type: z.literal('tournamentSave'), save: z.string() }),
  /** The host's campaign as it stands, as JSON, as `tournamentSave` is a tournament's. */
  z.strictObject({ type: z.literal('campaignSave'), save: z.string() }),
  /** A person in a campaign's room chose an upgrade: `player` theirs, as the server knows it. */
  z.strictObject({
    type: z.literal('upgradeChosen'),
    player: z.number().int().nonnegative().max(7),
    upgrade: UpgradeKindSchema,
  }),
  /** A person in a campaign's room chose their tower (protocol 44). */
  z.strictObject({
    type: z.literal('towerChosen'),
    player: z.number().int().nonnegative().max(7),
    tower: TowerVariantSchema,
  }),
  /**
   * A battle royale's lobby (protocol 57), as `room` is a versus table's: the people seated, by
   * seat, the table's size with the bots that fill it, their levels' range, the towers' switch.
   */
  z.strictObject({
    type: z.literal('royaleRoom'),
    code: z.string(),
    /** Teams of two, each seat's in its `team` (protocol 62). */
    duos: z.boolean(),
    seats: z.array(SeatSchema),
    players: z.number().int().min(2).max(ROYALE_MAX_PLAYERS),
    levels: z.strictObject({ min: LevelSchema, max: LevelSchema }),
    specials: z.boolean(),
    /** The archnemesis's name, or null for none (protocol 59). */
    archnemesis: z.string().nullable(),
    playerLimits: z.strictObject({ min: z.number().int(), max: z.number().int() }),
    hostId: z.number().int().nonnegative(),
    started: z.boolean(),
  }),
  /**
   * A battle royale as it begins, and to whoever comes back to it: what every page needs to lay
   * out its boards — the seed (the island and each player's mirroring), the mode's config (the
   * grids), and the players by their number in the game, `you` the receiver's. Each board's rules
   * travel in its snapshot.
   */
  z.strictObject({
    type: z.literal('royale'),
    seed: z.number().int().nonnegative(),
    royale: RoyaleConfigSchema,
    players: z
      .array(
        z.strictObject({
          name: z.string(),
          isBot: z.boolean(),
          /** In duos, the player's team, its id in the game (protocol 62); absent in Solo. */
          team: z.number().int().nonnegative().optional(),
        }),
      )
      .min(2)
      .max(ROYALE_MAX_PLAYERS),
    you: z.number().int().nonnegative(),
    /** The archnemesis, by the game's player number, or null (protocol 59). */
    nemesis: z.number().int().nonnegative().nullable(),
  }),
  /**
   * The board a player of a battle royale is now on (BATTLE_ROYALE §3): their own island between
   * battles, or a battlefield. `members` are the game's players in the board's seats, by the
   * board's player number, from which a page lays out its terrain (`royaleBoard`); the commits that
   * follow are this board's, until the next. One message for all its members.
   */
  z.strictObject({
    type: z.literal('board'),
    board: z.number().int().nonnegative(),
    kind: z.enum(['home', 'battlefield']),
    members: z.array(z.number().int().nonnegative()).min(1).max(8),
    snapshot: SnapshotSchema,
  }),
  /**
   * A battle royale's standings (protocol 57): sent as the game begins, after every round's
   * resolutions, at its end, and to whoever comes back. By the game's player number.
   */
  z.strictObject({
    type: z.literal('standings'),
    round: z.number().int().nonnegative(),
    players: z.array(
      z.strictObject({
        score: z.number().int(),
        lastPoints: z.number().int(),
        out: z
          .strictObject({
            round: z.number().int().nonnegative(),
            by: z.enum(['failed', 'cut']),
          })
          .nullable(),
        place: z.number().int().positive().nullable(),
      }),
    ),
    winner: z.number().int().nonnegative().nullable(),
    /**
     * The next battle's battlefields, each the game's players by seat, as decided at the
     * resolution before it (protocol 58); null once the game is over.
     */
    next: z.array(z.array(z.number().int().nonnegative()).min(1).max(8)).nullable(),
    /**
     * The tick the last resolution's outs take effect and the boards are released, from that
     * resolution until then; null between (protocol 64, BATTLE_ROYALE §9.3). The leaderboard is
     * shown until it, the out card after it.
     */
    release: z.number().int().nonnegative().nullable(),
  }),
  /**
   * A battle royale's room handed over (protocol 65, BATTLE_ROYALE §11.5): to the successor's page,
   * the game as a `RoyaleRoomSave`'s JSON in `parts` pieces, sent in order, `part` counted from 0 —
   * whole, the page passes it to its app, which runs the game from it and answers `handoverReady`.
   */
  z.strictObject({
    type: z.literal('royaleHandover'),
    part: z.number().int().nonnegative(),
    parts: z.number().int().positive(),
    data: z.string(),
  }),
  /**
   * A battle royale's room moved to its new host (protocol 65, §11.5): every page reconnects to the
   * app of this Steam ID, joining the same code with its token as a rejoin does — told apart from
   * one by having been told this. Also the answer of a moved room to anyone joining it after.
   */
  z.strictObject({ type: z.literal('royaleMoved'), code: z.string(), host: SteamIdSchema }),
  /** To a guest the host has removed: back to the menu, and no rejoining this room. */
  z.strictObject({ type: z.literal('removed') }),
  z.strictObject({ type: z.literal('error'), code: z.string(), message: z.string() }),
]);
export type ServerMessage = z.infer<typeof ServerMessageSchema>;

/**
 * One open room as the games browser lists it: public, not started, a seat free. Served
 * over plain HTTP at `/api/rooms`, since the menu has no socket open.
 */
export const RoomListingSchema = z.strictObject({
  code: z.string(),
  host: z.string(),
  /** People seated; the rest of `playerCount` are bots until somebody takes them. */
  people: z.number().int().nonnegative(),
  /** Up to eight at a table; a battle royale's more (protocol 59). */
  playerCount: z.number().int().min(1).max(ROYALE_MAX_PLAYERS),
  teamSize: z.number().int().min(1),
  /** Special towers played at this table. */
  towers: z.boolean(),
  /** The mutators chosen at this table (docs/MUTATORS.md, protocol 49). */
  mutators: z.array(MutatorIdSchema).optional(),
  /** The table's pause switch (protocol 56). */
  pauses: z.boolean().optional(),
  /** The tournament team whose room it is, or null for a match of its own. */
  tournament: z.string().nullable(),
  /** A campaign's room: its difficulty and the level it is set for (protocol 39). */
  campaign: z
    .strictObject({ difficulty: CampaignDifficultySchema, level: z.number().int().nullable() })
    .optional(),
  /** A battle royale's room: its bots' levels' range, and its archnemesis (protocol 59). */
  royale: z
    .strictObject({
      levels: z.strictObject({ min: LevelSchema, max: LevelSchema }),
      archnemesis: z.boolean(),
      /** Teams of two (protocol 62). */
      duos: z.boolean().optional(),
    })
    .optional(),
});
export type RoomListing = z.infer<typeof RoomListingSchema>;

export const RoomListSchema = z.strictObject({
  protocol: z.number().int(),
  rooms: z.array(RoomListingSchema),
});
export type RoomList = z.infer<typeof RoomListSchema>;

/**
 * A battle royale under way, as its host's menu asks after it once the host has left it
 * (`/api/royale?code=`, BATTLE_ROYALE §11.6): its round and the players still in, bots too.
 * `running` false once it is over, or for a room that is no battle royale under way.
 */
export const RoyaleProgressSchema = z.strictObject({
  running: z.boolean(),
  round: z.number().int().min(0),
  stillIn: z.number().int().min(0),
});
export type RoyaleProgress = z.infer<typeof RoyaleProgressSchema>;

export function encode(message: ServerMessage | ClientMessage): string {
  return JSON.stringify(message);
}

/** Parses an untrusted frame. Returns null rather than throwing on anything malformed. */
export function decodeClientMessage(raw: string): ClientMessage | null {
  try {
    const parsed = ClientMessageSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function decodeServerMessage(raw: string): ServerMessage | null {
  try {
    const parsed = ServerMessageSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
