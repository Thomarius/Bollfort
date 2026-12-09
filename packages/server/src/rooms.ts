import { CAMPAIGN_MAX_PLAYERS, type ConfigBundle } from '@bollfort/config';
import { Rng } from '@bollfort/sim';

import {
  RoyaleRoomSaveSchema,
  type ClientMessage,
  type RecordingLine,
  type RoomListing,
  type RoyaleProgress,
} from '@bollfort/protocol';

import { Room, type Connection, type RoomEnd, type RoomStanding } from './room.js';
import type { BotTransport } from './royaleBots/driver.js';
import { RoyaleRoom } from './royaleRoom.js';

/**
 * What the gateway and the manager ask of a room, whichever its kind: a versus, tournament or
 * campaign table (`Room`), or a battle royale's (`RoyaleRoom`, docs/BATTLE_ROYALE.md §4).
 */
export interface GameRoom {
  readonly code: string;
  readonly started: boolean;
  readonly ended: boolean;
  readonly empty: boolean;
  readonly idleMs: number;
  join(
    connection: Connection,
    name: string,
    token?: string,
    browserId?: string,
    steamId?: string,
  ): number | null;
  leave(connection: Connection): void;
  handle(connection: Connection, message: ClientMessage): void;
  refuses(browserId?: string, token?: string, steamId?: string): boolean;
  end(why: RoomEnd): void;
  listing(): RoomListing | null;
  update(elapsedMs: number): void;
  refreshLobby(): void;
  standing(steamId: string): RoomStanding;
}

/**
 * Owns the live rooms and hands out their codes.
 *
 * Codes are drawn from an alphabet with no ambiguous glyphs, because the entire
 * onboarding story is one player reading a code to another.
 */
export class RoomManager {
  private readonly rooms = new Map<string, GameRoom>();
  private readonly rng: Rng;

  constructor(
    private readonly config: ConfigBundle,
    seed = Date.now() >>> 0,
    /** A fresh writer for each room's match recording, or nothing to record. */
    private readonly recorder?: () => (line: RecordingLine) => void,
    /** The server's public address while its port is open to the internet, or null. */
    private readonly publicUrl: () => string | null = () => null,
    /** Every room ends as its host leaves it: the Steam build's, the host's own app (`Room`). */
    private readonly endsWithHost = false,
    /** A battle royale's bots' workers for a game of so many players, where the host has any. */
    private readonly royaleBotWorkers?: (players: number) => BotTransport[],
    /**
     * A battle royale is handed over to a successor's app as its host goes out (BATTLE_ROYALE §11):
     * the Steam build's, once its app can take a save from its page (BRH4).
     */
    private readonly royaleHandsOver = false,
    /** Where a battle royale tells its hand-over's steps: the server's log. */
    private readonly royaleLog?: (message: string) => void,
    /**
     * The most players a battle royale's host may set, where a player's own machine hosts it
     * (`hostPlayerLimit`); the config's `maxPlayers` where not given.
     */
    private readonly royaleMaxPlayers?: number,
  ) {
    this.rng = new Rng(seed);
  }

  get size(): number {
    return this.rooms.size;
  }

  /** A live room; one ended with its host is gone for anyone asking. */
  get(code: string): GameRoom | undefined {
    const room = this.rooms.get(code.toUpperCase());
    return room?.ended === true ? undefined : room;
  }

  /** Ends every room, everyone in them told why: the host's app or the server closing. */
  endAll(why: RoomEnd): void {
    for (const room of this.rooms.values()) room.end(why);
    this.rooms.clear();
  }

  /** Open rooms anyone may join from the games browser, oldest first. */
  listOpen(): RoomListing[] {
    return [...this.rooms.values()].flatMap((room) => (room.ended ? [] : (room.listing() ?? [])));
  }

  /** A room, or null when the server is full or the count of players is not the mode's. */
  create(playerCount: number, isPublic = true, mode: 'campaign' | null = null): Room | null {
    if (this.rooms.size >= this.config.server.rooms.maxConcurrent) return null;
    const campaign = mode === 'campaign';
    // A campaign takes one to three people (CAMPAIGN §13); versus play its ruleset's range.
    const { min, max } = campaign
      ? { min: 1, max: CAMPAIGN_MAX_PLAYERS }
      : this.config.ruleset.players;
    if (playerCount < min || playerCount > max) return null;
    const room = new Room({
      code: this.newCode(),
      playerCount,
      public: isPublic,
      ruleset: this.config.ruleset,
      terrain: this.config.terrain,
      server: this.config.server,
      ai: this.config.ai,
      mutators: this.config.mutators,
      seed: this.rng.nextU32(),
      publicUrl: this.publicUrl,
      endsWithHost: this.endsWithHost,
      ...(campaign ? { campaign: this.config.campaign } : {}),
      ...(this.recorder === undefined ? {} : { record: this.recorder() }),
    });
    this.rooms.set(room.code, room);
    return room;
  }

  /**
   * A battle royale's room (docs/BATTLE_ROYALE.md §4), or null when the server is full. Its table
   * is set by its host (`royaleConfigure`) within the config's `royale.room`.
   */
  createRoyale(isPublic = true, duos = false): RoyaleRoom | null {
    if (this.rooms.size >= this.config.server.rooms.maxConcurrent) return null;
    const room = new RoyaleRoom({
      code: this.newCode(),
      public: isPublic,
      duos,
      ruleset: this.config.ruleset,
      terrain: this.config.terrain,
      server: this.config.server,
      ai: this.config.ai,
      royale: this.config.royale,
      seed: this.rng.nextU32(),
      ...(this.royaleBotWorkers === undefined ? {} : { botWorkers: this.royaleBotWorkers }),
      handsOver: this.royaleHandsOver,
      ...(this.royaleLog === undefined ? {} : { log: this.royaleLog }),
      ...(this.royaleMaxPlayers === undefined ? {} : { maxPlayers: this.royaleMaxPlayers }),
    });
    this.rooms.set(room.code, room);
    return room;
  }

  /**
   * A battle royale handed over to this app (BATTLE_ROYALE §11.5, BRH3): its room made again from
   * the save its page was sent, as JSON, under its own code, waiting for its people. Refused — the
   * old room then resuming — for a save that does not parse or restore, a code a live room here
   * already has, or a full server. A room here that handed the same game away before is replaced.
   */
  adoptRoyale(json: string): { room: RoyaleRoom } | { error: string } {
    if (this.rooms.size >= this.config.server.rooms.maxConcurrent)
      return { error: 'server is full' };
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      return { error: 'the save is not JSON' };
    }
    const save = RoyaleRoomSaveSchema.safeParse(parsed);
    if (!save.success) return { error: 'not a battle royale save' };
    const code = save.data.code.toUpperCase();
    const existing = this.rooms.get(code);
    if (existing !== undefined && !existing.ended) {
      if (!(existing instanceof RoyaleRoom && existing.moved)) {
        return { error: 'a room with that code runs here' };
      }
      existing.release();
    }
    let room: RoyaleRoom;
    try {
      room = RoyaleRoom.fromSave(save.data, {
        server: this.config.server,
        ai: this.config.ai,
        ...(this.royaleBotWorkers === undefined ? {} : { botWorkers: this.royaleBotWorkers }),
        handsOver: this.royaleHandsOver,
        ...(this.royaleLog === undefined ? {} : { log: this.royaleLog }),
      });
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
    this.rooms.set(code, room);
    return { room };
  }

  /** People connected to battle royales under way, which outlive their hosts (`RoyaleRoom`). */
  playingRoyale(): number {
    let people = 0;
    for (const room of this.rooms.values()) if (room instanceof RoyaleRoom) people += room.playing;
    return people;
  }

  /** A battle royale's progress by its code, for its host's menu (BRH1); not running for any other. */
  royaleProgress(code: string): RoyaleProgress {
    const room = this.get(code);
    return room instanceof RoyaleRoom ? room.progress : { running: false, round: 0, stillIn: 0 };
  }

  /** Tells every lobby again, when what they show from outside the room has changed. */
  refreshLobbies(): void {
    for (const room of this.rooms.values()) room.refreshLobby();
  }

  /** Advances every room and retires the ones nobody is left in. */
  update(elapsedMs: number): void {
    for (const [code, room] of this.rooms) {
      if (room.ended) {
        this.rooms.delete(code);
        continue;
      }
      room.update(elapsedMs);
      const ttl = room.started
        ? this.config.server.rooms.abandonedMatchTtlMs
        : this.config.server.rooms.emptyRoomTtlMs;
      if (room.empty && room.idleMs > ttl) {
        // A battle royale's bots' threads would otherwise run on for a room nobody holds.
        if (room instanceof RoyaleRoom) room.release();
        this.rooms.delete(code);
      }
    }
  }

  private newCode(): string {
    const { codeLength, codeAlphabet } = this.config.server.rooms;
    for (let attempt = 0; attempt < 64; attempt++) {
      let code = '';
      for (let i = 0; i < codeLength; i++) {
        code += codeAlphabet[this.rng.nextInt(codeAlphabet.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('could not find an unused room code');
  }
}
