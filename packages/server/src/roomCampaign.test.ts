import { defaultConfigBundle } from '@bollfort/config';
import { levelSetup, newCampaign } from '@bollfort/campaign';
import {
  SnapshotSchema,
  applySnapshot,
  type CampaignSetup,
  type RecordingLine,
  type ServerMessage,
} from '@bollfort/protocol';
import { applyAction, createMatch, hashMatchState, step, type MatchState } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { Room, type Connection } from './room.js';

/** A page in the room: what it is told, and its own copy of the match, stepped by the commits. */
class Page implements Connection {
  readonly received: ServerMessage[] = [];
  playerId = -1;
  match: MatchState | null = null;
  /** The ticks whose hash the server sent, and whether this page's copy agreed. */
  readonly hashes: boolean[] = [];
  /** The tick each phase opened on, as this page stepped into it. */
  readonly opened: { phase: MatchState['phase']; tick: number }[] = [];
  constructor(readonly id: string) {}
  send(message: ServerMessage): void {
    // Through the wire's own schema, as a page parses every message.
    if (message.type === 'snapshot') SnapshotSchema.parse(message.snapshot);
    this.received.push(message);
    if (message.type === 'welcome') this.playerId = message.playerId;
    if (message.type === 'snapshot') {
      const s = message.snapshot;
      const match = createMatch({
        seed: s.seed,
        ruleset: s.ruleset,
        terrainConfig: s.terrain,
        players: s.players.map((p) => ({ name: p.name, isBot: p.isBot, team: p.team })),
      });
      applySnapshot(match, s);
      this.match = match;
    }
    if (message.type === 'commit' && this.match !== null) {
      for (const action of message.actions) applyAction(this.match, action);
      const before = this.match.phase;
      step(this.match);
      if (this.match.phase !== before) {
        this.opened.push({ phase: this.match.phase, tick: this.match.tick });
      }
      this.match.events = [];
      if (message.hash !== undefined) this.hashes.push(hashMatchState(this.match) === message.hash);
    }
  }
  close(): void {}
  latest<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }> {
    const message = this.received.filter((m) => m.type === type).at(-1);
    if (message === undefined) throw new Error(`no ${type} message`);
    return message as Extract<ServerMessage, { type: T }>;
  }
}

const config = defaultConfigBundle;

function room(players = 2, record?: (line: RecordingLine) => void): Room {
  return new Room({
    ...(record === undefined ? {} : { record }),
    code: 'CAMP42',
    playerCount: players,
    ruleset: config.ruleset,
    terrain: config.terrain,
    server: config.server,
    ai: config.ai,
    seed: 3,
    campaign: config.campaign,
  });
}

/** Level 1 of a new Normal campaign for these people, as the host's page sends it. */
function firstLevel(names: string[]): { setup: CampaignSetup; save: string } {
  const save = newCampaign(config.campaign, {
    id: 'c-test',
    now: '2026-11-25T12:00:00.000Z',
    difficulty: 'normal',
    names,
    seed: 99,
  });
  return { setup: levelSetup(config.campaign, save), save: JSON.stringify(save) };
}

function run(r: Room, ticks: number): void {
  const tickMs = 1000 / config.ruleset.tickRateHz;
  for (let i = 0; i < ticks && !r.finished; i++) r.update(tickMs);
}

/** A host and a guest at a two-person campaign's table, its first level sent, the guest ready. */
function seated(): { r: Room; host: Page; guest: Page } {
  const r = room();
  const host = new Page('h');
  const guest = new Page('g');
  r.join(host, 'Thomas');
  r.join(guest, 'Mausi');
  const { setup, save } = firstLevel(['Thomas', 'Mausi']);
  r.handle(host, { type: 'campaign', level: setup, save });
  r.handle(guest, { type: 'ready', ready: true });
  return { r, host, guest };
}

describe("a campaign's room (CAMPAIGN §13)", () => {
  it('records the level under its campaign, the save and the try (CA12)', () => {
    const lines: RecordingLine[] = [];
    const r = room(2, (line) => lines.push(line));
    const host = new Page('h');
    const guest = new Page('g');
    r.join(host, 'Thomas');
    r.join(guest, 'Mausi');
    const { setup, save } = firstLevel(['Thomas', 'Mausi']);
    r.handle(host, { type: 'campaign', level: setup, save });
    r.handle(guest, { type: 'ready', ready: true });
    r.handle(host, { type: 'start' });
    const header = lines[0];
    expect(header?.kind).toBe('header');
    expect(header?.kind === 'header' ? header.campaign : null).toEqual({
      id: 'c-test',
      stage: 0,
      attempt: 1,
    });
  });

  it('tells everyone the level and passes on the host’s save', () => {
    const { host, guest } = seated();
    expect(guest.latest('room').campaign?.level?.level).toBe(0);
    expect(guest.latest('room').campaign?.level?.players).toBe(2);
    expect(guest.latest('campaignSave').save).toContain('c-test');
    expect(host.latest('room').teams).toEqual([0, 0]);
  });

  it('keeps everyone ready when the host sends the same level again, a choice saved', () => {
    const { r, host, guest } = seated();
    const { setup, save } = firstLevel(['Thomas', 'Mausi']);
    const ready = (): boolean | undefined =>
      host.latest('room').seats.find((s) => s.playerId === guest.playerId)?.ready;
    // An upgrade chosen changes what the level carries, never which level it is (2026-12-05).
    const chosen = { ...setup, carry: { ...setup.carry, upgrades: [['firstHit' as const], []] } };
    r.handle(host, { type: 'campaign', level: chosen, save });
    expect(ready()).toBe(true);
    r.handle(host, { type: 'campaign', level: { ...setup, level: 1, seed: setup.seed + 1 }, save });
    expect(ready()).toBe(false);
  });

  it('names the player choosing an upgrade, between levels only (CAMPAIGN §10)', () => {
    const { r, host, guest } = seated();
    r.handle(guest, { type: 'upgrade', upgrade: 'firstHit' });
    expect(host.latest('upgradeChosen')).toEqual({
      type: 'upgradeChosen',
      player: 1,
      upgrade: 'firstHit',
    });
    r.handle(host, { type: 'upgrade', upgrade: 'shotSpeed' });
    expect(guest.latest('upgradeChosen').player).toBe(0);
    // Not while a level is being played.
    r.handle(host, { type: 'start' });
    const before = host.received.length;
    r.handle(guest, { type: 'upgrade', upgrade: 'openingCannons' });
    expect(host.received.slice(before).some((m) => m.type === 'upgradeChosen')).toBe(false);
  });

  it('gives each seat its own colour, and lets a person choose one nobody holds', () => {
    const { r, host, guest } = seated();
    const colours = (): (number | undefined)[] => host.latest('room').seats.map((s) => s.colour);
    expect(colours()).toEqual([0, 1]);
    // Another seat's colour is refused; a free one is theirs, seen by everyone.
    r.handle(guest, { type: 'colour', colour: 0 });
    expect(colours()).toEqual([0, 1]);
    r.handle(guest, { type: 'colour', colour: 5 });
    expect(colours()).toEqual([0, 5]);
    expect(guest.latest('room').seats.map((s) => s.colour)).toEqual([0, 5]);
    // Not while a level is played.
    r.handle(host, { type: 'start' });
    r.handle(host, { type: 'colour', colour: 3 });
    expect(colours()).toEqual([0, 5]);
  });

  it('never starts with a seat empty, and never fills one with a bot', () => {
    const r = room();
    const host = new Page('h');
    r.join(host, 'Thomas');
    const { setup, save } = firstLevel(['Thomas', 'Mausi']);
    r.handle(host, { type: 'campaign', level: setup, save });
    r.handle(host, { type: 'start' });
    expect(r.started).toBe(false);
  });

  it('turns away a level for another count of people, and a guest’s', () => {
    const r = room();
    const host = new Page('h');
    const guest = new Page('g');
    r.join(host, 'Thomas');
    r.join(guest, 'Mausi');
    const solo = firstLevel(['Thomas']);
    r.handle(host, { type: 'campaign', level: solo.setup, save: solo.save });
    expect(host.latest('room').campaign?.level).toBeNull();
    const pair = firstLevel(['Thomas', 'Mausi']);
    r.handle(guest, { type: 'campaign', level: pair.setup, save: pair.save });
    expect(host.latest('room').campaign?.level).toBeNull();
  });

  it('plays the level on one island, every page in step with the server', () => {
    const { r, host, guest } = seated();
    r.handle(host, { type: 'start' });
    expect(r.started).toBe(true);
    const snapshot = guest.latest('snapshot').snapshot;
    expect(snapshot.ruleset.campaign?.level).toBe(0);
    expect(snapshot.campaign).toBeDefined();
    expect(guest.match?.players.map((p) => p.islandId)).toEqual([1, 1]);
    // Each chooses a castle once the choice opens; the guest asks for the host's first.
    for (let i = 0; i < 600 && host.match?.phase !== 'castle_select'; i++) run(r, 1);
    expect(host.match?.phase).toBe('castle_select');
    const [first, second] = host.match!.castles;
    r.handle(host, {
      type: 'action',
      action: { kind: 'select_castle', player: 0, castleId: first!.id },
    });
    run(r, 1);
    r.handle(guest, {
      type: 'action',
      action: { kind: 'select_castle', player: 1, castleId: first!.id },
    });
    run(r, 1);
    expect(guest.latest('rejected').reason).toBe('castle_taken');
    r.handle(guest, {
      type: 'action',
      action: { kind: 'select_castle', player: 1, castleId: second!.id },
    });
    run(r, 1);
    const players = guest.match!.players;
    expect(players.map((p) => p.startingCastleId)).toEqual([first!.id, second!.id]);
    // On into the battles, the fleet arriving: every hash the server sent agreed.
    run(r, 3000);
    expect(guest.match!.campaign!.ships.length + guest.match!.campaign!.nextShipId).toBeGreaterThan(
      0,
    );
    expect(guest.hashes.length).toBeGreaterThan(50);
    expect(guest.hashes.every(Boolean)).toBe(true);
    expect(host.hashes.every(Boolean)).toBe(true);
  });

  it('gives a person who drops no bot: their castle and guns chosen at once, they take it back', () => {
    const { r, host, guest } = seated();
    r.handle(host, { type: 'start' });
    r.leave(guest);
    // Well past the bots' takeover in a match of versus play.
    run(r, 1200);
    const commits = host.received.filter((m) => m.type === 'commit');
    const actions = commits.flatMap((m) => m.actions);
    const away = actions.filter((a) => a.player === 1);
    // Their castle and guns as the clock's fallback would make them (CAMPAIGN §13): nothing more,
    // no piece laid and no shot fired for them.
    expect(away.length).toBeGreaterThan(1);
    expect(away.every((a) => a.kind === 'select_castle' || a.kind === 'place_cannon')).toBe(true);
    // Made at once, the grace past, not as the clock ran out: within a few ticks of the choice and
    // the cannon phase opening (the host, choosing nothing, holds each open to its end).
    const tickOf = (kind: string): number =>
      commits.find((m) => m.actions.some((a) => a.player === 1 && a.kind === kind))!.tick;
    const opened = (phase: string): number => host.opened.find((o) => o.phase === phase)!.tick;
    expect(tickOf('select_castle') - opened('castle_select')).toBeLessThan(5);
    expect(tickOf('place_cannon') - opened('cannon_place')).toBeLessThan(5);
    const back = new Page('g2');
    const token = guest.latest('welcome').token;
    expect(r.join(back, 'Mausi', token)).toBe(1);
    expect(back.match?.players.length).toBe(2);
    // From the snapshot taken mid-level, fleet and all, in step with the server.
    run(r, 1500);
    expect(back.hashes.length).toBeGreaterThan(20);
    expect(back.hashes.every(Boolean)).toBe(true);
  });

  it('goes back to its lobby for the next level the host sends once a level is over', () => {
    const { r, host, guest } = seated();
    r.handle(host, { type: 'start' });
    run(r, 10);
    // The level's end, however it came.
    const state = (r as unknown as { match: { state: MatchState } }).match.state;
    state.phase = 'game_over';
    expect(r.finished).toBe(true);
    r.handle(host, { type: 'rematch' });
    expect(r.finished).toBe(true);
    const next = { ...firstLevel(['Thomas', 'Mausi']).setup, level: 1, seed: 1234 };
    r.handle(host, { type: 'campaign', level: next, save: '{"next":1}' });
    expect(r.started).toBe(false);
    expect(guest.latest('room').campaign?.level?.level).toBe(1);
    expect(guest.latest('room').seed).toBe(1234);
    expect(guest.latest('campaignSave').save).toBe('{"next":1}');
    // The campaign over: no level, only the save.
    r.handle(host, { type: 'campaign', level: null, save: '{"done":1}' });
    expect(guest.latest('room').campaign?.level).toBeNull();
    expect(guest.latest('campaignSave').save).toBe('{"done":1}');
  });

  describe('a seat left between levels (co-op session, 2026-12-05)', () => {
    const hold = config.server.reconnect.lobbyHoldMs;
    const people = (page: Page): number => page.latest('room').seats.length;

    it('keeps a teammate’s seat theirs to come back to, however long they are away', () => {
      const { r, host, guest } = seated();
      const token = guest.latest('welcome').token;
      r.leave(guest);
      r.update(hold * 30);
      expect(people(host)).toBe(2);
      expect(r.listing()).toBeNull();
      const back = new Page('g2');
      expect(r.join(back, 'Mausi', token)).toBe(1);
      expect(host.latest('room').seats.every((s) => s.connected)).toBe(true);
    });

    it('lets the host free it, for someone else and for them alike', () => {
      const { r, host, guest } = seated();
      const token = guest.latest('welcome').token;
      r.leave(guest);
      r.handle(host, { type: 'remove', seat: 1 });
      expect(people(host)).toBe(1);
      expect(r.listing()).not.toBeNull();
      // Not turned away, as a removal would.
      expect(r.refuses(undefined, token)).toBe(false);
      expect(r.join(new Page('g2'), 'Mausi', token)).toBe(1);
    });

    it('keeps a teammate away as a level ends their seat for the next', () => {
      const { r, host, guest } = seated();
      r.handle(host, { type: 'start' });
      run(r, 10);
      r.leave(guest);
      const state = (r as unknown as { match: { state: MatchState } }).match.state;
      state.phase = 'game_over';
      const next = { ...firstLevel(['Thomas', 'Mausi']).setup, level: 1, seed: 1234 };
      r.handle(host, { type: 'campaign', level: next, save: '{"next":1}' });
      r.update(hold * 3);
      expect(people(host)).toBe(2);
      expect(host.latest('room').seats.find((s) => s.playerId === 1)?.connected).toBe(false);
    });

    it('ends the room once the host has been gone a blip’s hold: the campaign is theirs', () => {
      const { r, host, guest } = seated();
      r.leave(host);
      r.update(hold / 2);
      expect(r.ended).toBe(false);
      r.update(hold);
      expect(r.ended).toBe(true);
      expect(guest.latest('error').code).toBe('host_left');
    });

    it('takes the host back within the hold, and ends it for one gone as their level ends', () => {
      const { r, host, guest } = seated();
      const token = host.latest('welcome').token;
      r.leave(host);
      r.update(hold / 2);
      const back = new Page('h2');
      expect(r.join(back, 'Thomas', token)).toBe(0);
      r.update(hold * 2);
      expect(r.ended).toBe(false);
      back.received.length = 0;
      r.handle(back, { type: 'start' });
      run(r, 10);
      r.leave(back);
      const state = (r as unknown as { match: { state: MatchState } }).match.state;
      state.phase = 'game_over';
      r.update(hold / 2);
      expect(r.ended).toBe(false);
      r.update(hold);
      expect(r.ended).toBe(true);
      expect(guest.latest('error').code).toBe('host_left');
    });
  });
});
