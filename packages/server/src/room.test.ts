import { defaultConfigBundle } from '@bollfort/config';
import { applySnapshot, type ServerMessage } from '@bollfort/protocol';
import { applyAction, createMatch, hashMatchState, step, type MatchState } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { Room, type Connection } from './room.js';
import { RoomManager } from './rooms.js';

/**
 * A client with no socket: it receives the server's messages directly and keeps its
 * own simulation, exactly as the browser client does.
 */
class TestClient implements Connection {
  readonly received: ServerMessage[] = [];
  state: MatchState | null = null;
  playerId = -1;
  token = '';
  /** Highest tick this client has been told about; it may advance to tick + 1. */
  confirmed = -1;
  desyncs: number[] = [];

  constructor(readonly id: string) {}

  send(message: ServerMessage): void {
    this.received.push(message);
    switch (message.type) {
      case 'welcome':
        this.playerId = message.playerId;
        this.token = message.token;
        return;
      case 'snapshot': {
        // Terrain and the piece sequence are regenerated from the seed; only what
        // cannot be derived comes over the wire.
        const base = createMatch({
          seed: message.snapshot.seed,
          ruleset: message.snapshot.ruleset,
          terrainConfig: message.snapshot.terrain,
          players: message.snapshot.players.map((p) => ({ name: p.name, isBot: p.isBot })),
        });
        applySnapshot(base, message.snapshot);
        this.state = base;
        this.confirmed = message.snapshot.tick - 1;
        return;
      }
      case 'commit': {
        const state = this.state;
        if (!state) return;
        while (state.tick < message.tick) step(state);
        for (const action of message.actions) applyAction(state, action);
        step(state);
        this.confirmed = message.tick;
        if (message.hash !== undefined && hashMatchState(state) !== message.hash) {
          this.desyncs.push(message.tick);
        }
        return;
      }
      default:
        return;
    }
  }

  /** Why the room closed this link, each time it did. */
  readonly closedWith: string[] = [];

  close(reason: string): void {
    this.closedWith.push(reason);
  }
}

function room(playerCount: number, seed = 1): Room {
  return new Room({
    code: 'TEST42',
    playerCount,
    ruleset: defaultConfigBundle.ruleset,
    terrain: defaultConfigBundle.terrain,
    server: defaultConfigBundle.server,
    ai: defaultConfigBundle.ai,
    seed,
  });
}

/** Runs the room forward in whole ticks. */
function run(r: Room, ticks: number): void {
  const tickMs = 1000 / defaultConfigBundle.ruleset.tickRateHz;
  for (let i = 0; i < ticks; i++) r.update(tickMs);
}

describe('room membership', () => {
  it('seats players in order and names a host', () => {
    const r = room(3);
    const a = new TestClient('a');
    const b = new TestClient('b');
    expect(r.join(a, 'Ada')).toBe(0);
    expect(r.join(b, 'Bo')).toBe(1);
    expect(a.playerId).toBe(0);
    expect(b.playerId).toBe(1);

    const roster = b.received.filter((m) => m.type === 'room').at(-1);
    expect(roster?.type === 'room' && roster.hostId).toBe(0);
    expect(roster?.type === 'room' && roster.seats).toHaveLength(2);
  });

  it('fills the empty seats with bots when the match starts', () => {
    const r = room(4);
    const a = new TestClient('a');
    r.join(a, 'Ada');
    r.start();

    const snapshot = a.received.find((m) => m.type === 'snapshot');
    expect(snapshot?.type === 'snapshot' && snapshot.snapshot.players).toHaveLength(4);
    expect(
      snapshot?.type === 'snapshot' && snapshot.snapshot.players.filter((p) => p.isBot),
    ).toHaveLength(3);
  });

  it('seats a full table of eight, which is the most the rules allow', () => {
    // The cap was raised from four and the online path was never exercised at it: the
    // protocol validated 2-8 on both sides long before a room was asked to hold eight.
    const r = room(8);
    const clients = Array.from({ length: 8 }, (_, i) => new TestClient(`c${i}`));
    clients.forEach((c, i) => expect(r.join(c, `P${i}`)).toBe(i));
    expect(new Set(clients.map((c) => c.playerId)).size).toBe(8);

    const roster = clients[7]?.received.filter((m) => m.type === 'room').at(-1);
    expect(roster?.type === 'room' && roster.seats).toHaveLength(8);
    expect(roster?.type === 'room' && roster.playerCount).toBe(8);

    // And the table is full: a ninth has nowhere to sit.
    expect(r.join(new TestClient('spare'), 'Spare')).toBeNull();
  });

  it('runs an eight-player match with every client in step', () => {
    const r = room(8, 5);
    const clients = Array.from({ length: 8 }, (_, i) => new TestClient(`c${i}`));
    for (const [i, c] of clients.entries()) r.join(c, `P${i}`);
    r.start();

    const snapshot = clients[0]?.received.find((m) => m.type === 'snapshot');
    expect(snapshot?.type === 'snapshot' && snapshot.snapshot.players).toHaveLength(8);

    run(r, 600);
    for (const client of clients) {
      expect({ id: client.id, desyncs: client.desyncs }).toEqual({ id: client.id, desyncs: [] });
      expect(client.state).not.toBeNull();
    }
  });

  it('fills eight seats with bots when only one player shows up', () => {
    const r = room(8);
    const a = new TestClient('a');
    r.join(a, 'Ada');
    r.start();

    const snapshot = a.received.find((m) => m.type === 'snapshot');
    expect(
      snapshot?.type === 'snapshot' && snapshot.snapshot.players.filter((p) => p.isBot),
    ).toHaveLength(7);
  });

  it('refuses new players once a match is under way', () => {
    const r = room(3);
    r.join(new TestClient('a'), 'Ada');
    r.start();
    expect(r.join(new TestClient('late'), 'Late')).toBeNull();
  });
});

describe('authority', () => {
  it('attributes an action to the seat that sent it, not the seat it claims', () => {
    // Otherwise a client could act for another player just by writing a different id.
    const r = room(2);
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(a, 'Ada');
    r.join(b, 'Bo');
    r.start();
    // Past the opening announcement and into castle selection, or the action would
    // be refused for the phase before the island is ever checked.
    run(r, 200);
    expect(a.state?.phase).toBe('castle_select');

    const state = a.state;
    expect(state).not.toBeNull();
    // Ada claims to be the other player, choosing that player's castle. Which player
    // each is was shuffled at the start, so both come from what the room told them.
    const other = 1 - a.playerId;
    const theirCastle = state!.castles.find((c) => c.islandId === other + 1)!;
    r.handle(a, {
      type: 'action',
      action: { kind: 'select_castle', player: other, castleId: theirCastle.id },
    });
    run(r, 2);

    const rejected = a.received.filter((m) => m.type === 'rejected');
    expect(rejected.length).toBeGreaterThan(0);
    expect(rejected.at(-1)?.type === 'rejected' && rejected.at(-1)).toMatchObject({
      reason: 'wrong_island',
    });
  });

  it('tells a client why its action was refused', () => {
    const r = room(2);
    const a = new TestClient('a');
    r.join(a, 'Ada');
    r.join(new TestClient('b'), 'Bo');
    r.start();
    run(r, 40);

    r.handle(a, { type: 'action', action: { kind: 'fire', player: 0, x: 5, y: 5 } });
    run(r, 2);
    const rejected = a.received.filter((m) => m.type === 'rejected').at(-1);
    expect(rejected?.type === 'rejected' && rejected.reason).toBe('wrong_phase');
  });
});

describe('replicated simulation', () => {
  it('keeps every client bit-identical to the server for a whole match', () => {
    // The server never sends board state during play, only the actions it applied and
    // the tick they landed on. That is only sound because the simulation is
    // deterministic, so the periodic hash is the check that it still is.
    const r = room(3, 7);
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(a, 'Ada');
    r.join(b, 'Bo');
    r.start();

    run(r, 4000);

    for (const client of [a, b]) {
      expect(client.state).not.toBeNull();
      expect(client.desyncs).toEqual([]);
    }
    const hashes = a.received.filter((m) => m.type === 'commit' && m.hash !== undefined);
    expect(hashes.length).toBeGreaterThan(50);
    expect(hashMatchState(a.state!)).toBe(hashMatchState(b.state!));
  });

  it('never sends the terrain, which the client regenerates from the seed', () => {
    const r = room(2);
    const a = new TestClient('a');
    r.join(a, 'Ada');
    r.start();

    const snapshot = a.received.find((m) => m.type === 'snapshot');
    expect(snapshot?.type === 'snapshot' && 'terrainLayer' in snapshot.snapshot).toBe(false);
    // The client's regenerated island map has to match what the server is playing on.
    expect(a.state!.islandId.some((v) => v > 0)).toBe(true);
    expect(a.state!.castles.length).toBeGreaterThan(0);
  });
});

describe('bot difficulty', () => {
  function lastRoom(client: TestClient) {
    const message = client.received.filter((m) => m.type === 'room').at(-1);
    if (message?.type !== 'room') throw new Error('no room message');
    return message;
  }

  it('reports a seat for every place at the table, bots included', () => {
    const r = room(4);
    const a = new TestClient('a');
    r.join(a, 'Ada');

    const roster = lastRoom(a);
    expect(roster.playerCount).toBe(4);
    expect(roster.seats).toHaveLength(1);
    // Three seats nobody has taken, each with a bot waiting behind it.
    expect(roster.bots).toHaveLength(4);
  });

  it('lets the host set the skill of each bot', () => {
    const r = room(3);
    const host = new TestClient('host');
    r.join(host, 'Ada');

    r.handle(host, { type: 'configure', bots: [2, 8, 8] });
    expect(lastRoom(host).bots).toEqual([2, 8, 8]);
  });

  it('ignores a guest trying to set them', () => {
    const r = room(3);
    const host = new TestClient('host');
    const guest = new TestClient('guest');
    r.join(host, 'Ada');
    r.join(guest, 'Bo');
    const before = lastRoom(guest).bots;

    r.handle(guest, { type: 'configure', bots: [8, 8, 8] });
    expect(lastRoom(guest).bots).toEqual(before);
  });

  it('ignores a change once the match is under way', () => {
    const r = room(3);
    const host = new TestClient('host');
    r.join(host, 'Ada');
    r.start();
    const before = lastRoom(host).bots;

    r.handle(host, { type: 'configure', bots: [8, 8, 8] });
    expect(lastRoom(host).bots).toEqual(before);
  });

  it('lets the host set the round limit, and plays the match on it', () => {
    const r = room(3);
    const host = new TestClient('host');
    r.join(host, 'Ada');
    const { min, max } = defaultConfigBundle.server.lobbySettings.maxRounds;
    expect(lastRoom(host).settingBounds.maxRounds).toEqual({ min, max });

    r.handle(host, { type: 'configure', settings: { maxRounds: min } });
    expect(lastRoom(host).settings.maxRounds).toBe(min);
    // Setting one thing leaves the other alone.
    expect(lastRoom(host).bots).toHaveLength(3);

    r.start();
    run(r, 5);
    // It travels in the snapshot's ruleset, so every client runs on it.
    expect(host.state!.ruleset.scoring.maxRounds).toBe(min);
  });

  it('refuses a round limit outside the bounds, and a guest setting one at all', () => {
    const r = room(3);
    const host = new TestClient('host');
    const guest = new TestClient('guest');
    r.join(host, 'Ada');
    r.join(guest, 'Bo');
    const before = lastRoom(host).settings.maxRounds;
    const { min, max } = defaultConfigBundle.server.lobbySettings.maxRounds;

    r.handle(host, { type: 'configure', settings: { maxRounds: max + 1 } });
    r.handle(host, { type: 'configure', settings: { maxRounds: min - 1 } });
    r.handle(guest, { type: 'configure', settings: { maxRounds: min } });
    expect(lastRoom(host).settings.maxRounds).toBe(before);
  });

  it('locks the round limit once the match is under way', () => {
    const r = room(3);
    const host = new TestClient('host');
    r.join(host, 'Ada');
    r.start();
    const before = lastRoom(host).settings.maxRounds;
    const { min } = defaultConfigBundle.server.lobbySettings.maxRounds;
    r.handle(host, { type: 'configure', settings: { maxRounds: min } });
    expect(lastRoom(host).settings.maxRounds).toBe(before);
  });

  it('starts a match that plays on with the configured bots', () => {
    const r = room(3);
    const host = new TestClient('host');
    r.join(host, 'Ada');
    r.handle(host, { type: 'configure', bots: [2, 2, 2] });
    r.start();
    run(r, 600);

    // Bots took their seats and got on with it.
    expect(host.state).not.toBeNull();
    expect(host.state!.players.filter((p) => p.startingCastleId !== null).length).toBeGreaterThan(
      1,
    );
    expect(host.desyncs).toEqual([]);
  });
});

/** The latest room broadcast a client has received. */
function latestRoom(client: TestClient) {
  const message = client.received.filter((m) => m.type === 'room').at(-1);
  if (message?.type !== 'room') throw new Error('no room message');
  return message;
}

describe('teams at the table', () => {
  it('takes a team size, moves to a player count it allows, and seats teams in order', () => {
    const r = room(3);
    const host = new TestClient('host');
    r.join(host, 'Ada');
    r.handle(host, { type: 'configure', settings: { teamSize: 2 } });
    const shown = latestRoom(host);
    // Three cannot make two equal teams of two; four is the smallest that can.
    expect(shown.settings.teamSize).toBe(2);
    expect(shown.playerCount).toBe(4);
    expect(shown.teams).toEqual([0, 0, 1, 1]);
    expect(shown.bots).toHaveLength(4);
  });

  it('lets the host move seats between teams, but only into equal teams', () => {
    const r = room(4);
    const host = new TestClient('host');
    r.join(host, 'Ada');
    r.handle(host, { type: 'configure', settings: { teamSize: 2 } });
    r.handle(host, { type: 'configure', teams: [0, 1, 0, 1] });
    expect(latestRoom(host).teams).toEqual([0, 1, 0, 1]);
    r.handle(host, { type: 'configure', teams: [0, 0, 0, 1] });
    expect(latestRoom(host).teams).toEqual([0, 1, 0, 1]);
    // And a player count the team size does not allow is refused.
    r.handle(host, { type: 'configure', playerCount: 5 });
    expect(latestRoom(host).playerCount).toBe(4);
  });

  it('ignores a guest reshaping the table', () => {
    const r = room(4);
    const host = new TestClient('host');
    const guest = new TestClient('guest');
    r.join(host, 'Ada');
    r.join(guest, 'Bo');
    r.handle(guest, { type: 'configure', settings: { teamSize: 2 }, playerCount: 6 });
    expect(latestRoom(host).settings.teamSize).toBe(1);
    expect(latestRoom(host).playerCount).toBe(4);
  });

  it('shuffles seats onto islands at the start, tells everyone who they are, and keeps teams', () => {
    const r = room(4, 11);
    const clients = ['a', 'b'].map((id) => new TestClient(id));
    r.join(clients[0]!, 'Ada');
    r.join(clients[1]!, 'Bo');
    r.handle(clients[0]!, { type: 'configure', settings: { teamSize: 2 } });
    // Ada and Bo together, against two bots.
    r.handle(clients[0]!, { type: 'configure', teams: [0, 0, 1, 1] });
    r.start();
    run(r, 60);

    const state = clients[0]!.state!;
    const ada = state.players[clients[0]!.playerId]!;
    const bo = state.players[clients[1]!.playerId]!;
    expect(ada.name).toBe('Ada');
    expect(bo.name).toBe('Bo');
    expect(ada.team).toBe(bo.team);
    expect(state.players.filter((p) => p.team === ada.team)).toHaveLength(2);
    for (const client of clients) expect(client.desyncs).toEqual([]);
  });

  it('puts seats on different islands for different matches', () => {
    // Over a handful of rooms, the first seat is not always player 0.
    const firsts = [1, 2, 3, 4, 5, 6].map((seed) => {
      const r = room(4, seed);
      const host = new TestClient('host');
      r.join(host, 'Ada');
      r.start();
      return host.playerId;
    });
    expect(new Set(firsts).size).toBeGreaterThan(1);
  });
});

describe('disconnect and reconnect', () => {
  it('hands a dropped seat to a bot so the match does not stall', () => {
    const r = room(2, 3);
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(a, 'Ada');
    r.join(b, 'Bo');
    r.start();
    run(r, 30);

    r.leave(b);
    run(r, 400);

    // The match kept running, and the abandoned seat was played.
    expect(a.state!.tick).toBeGreaterThan(400);
    expect(a.state!.players[1]!.startingCastleId).not.toBeNull();
  });

  it('gives a returning player their seat back, with the current board', () => {
    const r = room(2, 5);
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(a, 'Ada');
    r.join(b, 'Bo');
    r.start();
    run(r, 200);
    const token = b.token;
    // Whichever player the start made them: islands are shuffled among the seats.
    const player = b.playerId;

    r.leave(b);
    run(r, 200);

    const returning = new TestClient('b2');
    expect(r.join(returning, 'Bo', token)).toBe(player);
    expect(returning.state).not.toBeNull();
    expect(returning.state!.tick).toBeGreaterThan(300);

    // And it catches up with the server exactly, not approximately.
    run(r, 200);
    expect(returning.desyncs).toEqual([]);
    expect(hashMatchState(returning.state!)).toBe(hashMatchState(a.state!));
  });
});

describe('the host leaving a room on their own app (the Steam build)', () => {
  const hosted = (): { manager: RoomManager; r: Room; a: TestClient; b: TestClient } => {
    const manager = new RoomManager(defaultConfigBundle, 7, undefined, undefined, true);
    const r = manager.create(3)!;
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(a, 'Ada');
    r.join(b, 'Bo');
    return { manager, r, a, b };
  };
  const told = (client: TestClient): string[] =>
    client.received.flatMap((m) => (m.type === 'error' ? [m.code] : []));

  it('ends the match for everyone: guests told, their links closed, the room gone', () => {
    const { manager, r, a, b } = hosted();
    r.start();
    run(r, 30);
    r.leave(a);
    expect(told(b)).toEqual(['host_left']);
    expect(b.closedWith).toHaveLength(1);
    expect(r.ended).toBe(true);
    expect(manager.get(r.code)).toBeUndefined();
    manager.update(50);
    expect(manager.size).toBe(0);
    // The guest's link closing after does nothing more.
    r.leave(b);
    expect(told(b)).toEqual(['host_left']);
  });

  it('ends a lobby too, and a guest leaving ends nothing', () => {
    const { manager, r, a, b } = hosted();
    const c = new TestClient('c');
    r.join(c, 'Cy');
    r.leave(c);
    expect(r.ended).toBe(false);
    r.leave(a);
    expect(told(b)).toEqual(['host_left']);
    expect(manager.listOpen()).toEqual([]);
  });

  it('ends every room as the host’s app closes', () => {
    const { manager, r, b } = hosted();
    r.start();
    manager.endAll('host_left');
    expect(told(b)).toEqual(['host_left']);
    expect(manager.size).toBe(0);
  });

  it('tells everyone the server has closed as it stops, a server of its own too', () => {
    const manager = new RoomManager(defaultConfigBundle, 7);
    const r = manager.create(2)!;
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(a, 'Ada');
    r.join(b, 'Bo');
    r.start();
    manager.endAll('server_closed');
    expect(told(a)).toEqual(['server_closed']);
    expect(told(b)).toEqual(['server_closed']);
    expect(b.closedWith).toHaveLength(1);
    expect(manager.size).toBe(0);
  });

  it('is not so on a server of its own: the host’s seat goes to a bot', () => {
    const manager = new RoomManager(defaultConfigBundle, 7);
    const r = manager.create(2)!;
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(a, 'Ada');
    r.join(b, 'Bo');
    r.start();
    run(r, 30);
    r.leave(a);
    run(r, 300);
    expect(r.ended).toBe(false);
    expect(told(b)).toEqual([]);
    expect(b.state!.tick).toBeGreaterThan(300);
  });
});

describe('pause', () => {
  /** Two people in a running match, a few ticks in; the host's pause switch on unless asked. */
  function running(switchedOn = true): { r: Room; a: TestClient; b: TestClient } {
    const r = room(2, 7);
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(a, 'Ada');
    r.join(b, 'Bo');
    if (switchedOn) r.handle(a, { type: 'configure', pauses: true });
    r.start();
    run(r, 60);
    return { r, a, b };
  }
  const pauses = (c: TestClient) => c.received.filter((m) => m.type === 'paused');
  const lastRoom = (c: TestClient) => c.received.filter((m) => m.type === 'room').at(-1);
  /** The ticks before a dropped person's bot takes their seat, and a few more. */
  const graceTicks =
    Math.ceil(
      (defaultConfigBundle.server.reconnect.botTakeoverDelayMs *
        defaultConfigBundle.ruleset.tickRateHz) /
        1000,
    ) + 5;

  it('is off at a new table, the host alone may switch it, and the room says so', () => {
    // A seat free, so the games browser lists it.
    const r = room(3, 7);
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(a, 'Ada');
    r.join(b, 'Bo');
    expect(lastRoom(b)).toMatchObject({ pauses: false });
    r.handle(b, { type: 'configure', pauses: true });
    expect(lastRoom(b)).toMatchObject({ pauses: false });
    r.handle(a, { type: 'configure', pauses: true });
    expect(lastRoom(b)).toMatchObject({ pauses: true });
    expect(r.listing()).toMatchObject({ pauses: true });
  });

  it('switched off, refuses a pause from two people, and the match goes on', () => {
    const { r, a, b } = running(false);
    const tick = a.state!.tick;
    r.handle(a, { type: 'pause', paused: true });
    r.handle(b, { type: 'pause', paused: true });
    expect(r.paused).toBe(false);
    expect(pauses(a)).toEqual([]);
    run(r, 30);
    expect(a.state!.tick).toBe(tick + 30);
  });

  it('switched off, pauses for one person — counted as the pause is asked for', () => {
    const { r, a, b } = running(false);
    // Bo drops: within the grace he still counts, so leaving makes no pause possible at once.
    r.leave(b);
    r.handle(a, { type: 'pause', paused: true });
    expect(r.paused).toBe(false);
    // His bot has his seat now: Ada is alone, and may pause.
    run(r, graceTicks);
    r.handle(a, { type: 'pause', paused: true });
    expect(r.paused).toBe(true);
    // Bo back mid-pause may resume it, as anyone may.
    const back = new TestClient('b2');
    r.join(back, 'Bo', b.token);
    r.handle(back, { type: 'pause', paused: false });
    expect(r.paused).toBe(false);
    // Two again: no new pause.
    r.handle(a, { type: 'pause', paused: true });
    expect(r.paused).toBe(false);
  });

  it('switched off, still pauses a match of one person and bots', () => {
    const r = room(3, 7);
    const a = new TestClient('a');
    r.join(a, 'Ada');
    r.start();
    run(r, 30);
    r.handle(a, { type: 'pause', paused: true });
    expect(r.paused).toBe(true);
  });

  it('takes the switch at a tournament’s table, whose table is otherwise fixed', () => {
    const r = room(2, 7);
    const a = new TestClient('a');
    r.join(a, 'Ada');
    const lobby = lastRoom(a);
    if (lobby?.type !== 'room') throw new Error('no room');
    r.handle(a, {
      type: 'tournament',
      table: {
        seats: [
          { name: 'Ada', level: null, personality: null, team: 0, open: false },
          { name: 'Rex', level: 3, personality: null, team: 1, open: false },
        ],
        teamNames: ['Ada', 'Rex'],
        settings: lobby.settings,
        seed: 3,
        tournament: { id: 't', step: 0 },
        stage: '',
      },
      save: '{}',
    });
    expect(lastRoom(a)).toMatchObject({ tournament: { seed: 3 } });
    r.handle(a, { type: 'configure', pauses: true });
    expect(lastRoom(a)).toMatchObject({ pauses: true });
  });

  it('stops the match for everyone, and lets anyone resume it', () => {
    const { r, a, b } = running();
    const tick = a.state!.tick;
    r.handle(b, { type: 'pause', paused: true });
    expect(r.paused).toBe(true);
    // Everyone is told, and told who.
    expect(pauses(a).at(-1)).toEqual({ type: 'paused', paused: true, by: b.playerId });
    run(r, 300);
    // No ticks while paused: bots, clocks and all wait.
    expect(a.state!.tick).toBe(tick);

    r.handle(a, { type: 'pause', paused: false });
    expect(r.paused).toBe(false);
    expect(pauses(b).at(-1)).toEqual({ type: 'paused', paused: false, by: a.playerId });
    run(r, 30);
    expect(a.state!.tick).toBe(tick + 30);
    expect(a.desyncs).toEqual([]);
    expect(hashMatchState(a.state!)).toBe(hashMatchState(b.state!));
  });

  it('drops moves sent while paused, rather than landing them on resuming', () => {
    const { r, a } = running();
    for (let i = 0; i < 2000 && a.state!.phase !== 'castle_select'; i++) run(r, 1);
    const islandId = a.state!.players[a.playerId]!.islandId;
    const castle = a.state!.castles.find((c) => c.islandId === islandId)!;
    const choose = (): void =>
      r.handle(a, {
        type: 'action',
        action: { kind: 'select_castle', player: a.playerId, castleId: castle.id },
      });
    // Ada is connected, so no bot plays her seat: anything of hers is the move she sent.
    const hers = (): unknown[] => {
      const committed = a.received.filter((m) => m.type === 'commit').at(-1);
      if (committed?.type !== 'commit') throw new Error('no commit');
      return committed.actions.filter((action) => action.player === a.playerId);
    };

    r.handle(a, { type: 'pause', paused: true });
    choose();
    r.handle(a, { type: 'pause', paused: false });
    run(r, 1);
    expect(hers()).toEqual([]);
    // The same move, not paused, lands — so the pause is what dropped it.
    choose();
    run(r, 1);
    expect(hers()).toHaveLength(1);
  });

  it('ignores a pause before the start, and a second pause while paused', () => {
    const r = room(2, 7);
    const a = new TestClient('a');
    r.join(a, 'Ada');
    r.handle(a, { type: 'pause', paused: true });
    expect(r.paused).toBe(false);

    const { r: live, a: ada, b: bo } = running();
    live.handle(ada, { type: 'pause', paused: true });
    live.handle(bo, { type: 'pause', paused: true });
    expect(pauses(bo)).toHaveLength(1);
  });

  it('tells a player returning mid-pause that the match is paused', () => {
    const { r, a, b } = running();
    const token = b.token;
    r.leave(b);
    r.handle(a, { type: 'pause', paused: true });
    const returning = new TestClient('b2');
    r.join(returning, 'Bo', token);
    expect(pauses(returning)).toEqual([{ type: 'paused', paused: true, by: a.playerId }]);
  });
});

describe('room manager', () => {
  it('issues codes from an unambiguous alphabet', () => {
    const manager = new RoomManager(defaultConfigBundle, 99);
    const { codeAlphabet, codeLength } = defaultConfigBundle.server.rooms;
    for (let i = 0; i < 40; i++) {
      const created = manager.create(2);
      expect(created).not.toBeNull();
      expect(created!.code).toHaveLength(codeLength);
      for (const ch of created!.code) expect(codeAlphabet).toContain(ch);
    }
  });

  it('issues a different code each time, and finds rooms by it', () => {
    const manager = new RoomManager(defaultConfigBundle, 1);
    const codes = new Set<string>();
    for (let i = 0; i < 50; i++) codes.add(manager.create(2)!.code);
    expect(codes.size).toBe(50);
    for (const code of codes) expect(manager.get(code)).toBeDefined();
    expect(manager.get('NOSUCH')).toBeUndefined();
  });

  it('retires a room nobody is left in', () => {
    const manager = new RoomManager(defaultConfigBundle, 2);
    const created = manager.create(2)!;
    const a = new TestClient('a');
    created.join(a, 'Ada');
    expect(manager.size).toBe(1);

    created.leave(a);
    manager.update(defaultConfigBundle.server.rooms.emptyRoomTtlMs + 1000);
    expect(manager.size).toBe(0);
  });
});

describe('a seat under Steam', () => {
  it('gives a seat back by Steam ID alone, as to an app started again (STEAM.md §7.3)', () => {
    const STEAM_BO = '76561198000000002';
    const r = room(3, 5);
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(a, 'Ada', undefined, undefined, '76561198000000001');
    r.join(b, 'Bo', undefined, undefined, STEAM_BO);
    r.start();
    run(r, 200);
    const player = b.playerId;

    // No token, and the old link not yet heard to go: the new one takes the seat over.
    const again = new TestClient('b2');
    expect(r.join(again, 'Bo', undefined, undefined, STEAM_BO)).toBe(player);
    expect(b.closedWith).toHaveLength(1);
    expect(again.state!.tick).toBeGreaterThanOrEqual(200);
    // The old link going after changes nothing for the new one.
    r.leave(b);
    run(r, 100);
    expect(again.desyncs).toEqual([]);
    expect(hashMatchState(again.state!)).toBe(hashMatchState(a.state!));
    const seats = (
      again.received.filter((m) => m.type === 'room').at(-1) as Extract<
        ServerMessage,
        { type: 'room' }
      >
    ).seats;
    expect(seats.find((s) => s.playerId === player)).toMatchObject({
      connected: true,
      steamId: STEAM_BO,
    });

    // Someone else, by Steam ID, gets no seat in a match under way.
    expect(r.join(new TestClient('c'), 'Cy', undefined, undefined, '76561198000000003')).toBeNull();
  });
});

describe('a lobby seat dropped', () => {
  const HOLD = defaultConfigBundle.server.reconnect.lobbyHoldMs;
  const lastRoom = (client: TestClient): Extract<ServerMessage, { type: 'room' }> =>
    client.received.filter((m) => m.type === 'room').at(-1) as Extract<
      ServerMessage,
      { type: 'room' }
    >;

  it('is held for its person a while, back in the seat the host gave them (S3.6)', () => {
    const r = room(4);
    const ada = new TestClient('a');
    const bo = new TestClient('b');
    r.join(ada, 'Ada');
    r.join(bo, 'Bo', undefined, undefined, '76561198000000002');
    r.handle(ada, { type: 'configure', move: { from: 1, to: 3 } });
    r.leave(bo);
    expect(lastRoom(ada).seats.find((s) => s.name === 'Bo')).toMatchObject({
      playerId: 3,
      connected: false,
    });
    // Nobody else takes it meanwhile: a newcomer gets the next free seat.
    const cy = new TestClient('c');
    expect(r.join(cy, 'Cy')).toBe(1);
    r.update(HOLD - 100);
    // Back by Steam ID, as a restarted app would be, or by the token, as a page.
    expect(r.join(new TestClient('b2'), 'Bo', undefined, undefined, '76561198000000002')).toBe(3);
    r.update(HOLD);
    expect(lastRoom(ada).seats.find((s) => s.name === 'Bo')).toMatchObject({
      playerId: 3,
      connected: true,
    });
  });

  it('is free for anyone once the hold runs out', () => {
    const r = room(2);
    const ada = new TestClient('a');
    const bo = new TestClient('b');
    r.join(ada, 'Ada');
    r.join(bo, 'Bo');
    r.leave(bo);
    expect(r.join(new TestClient('c'), 'Cy')).toBeNull(); // still Bo's
    r.update(HOLD);
    expect(lastRoom(ada).seats.map((s) => s.name)).toEqual(['Ada']);
    expect(r.join(new TestClient('c2'), 'Cy')).toBe(1);
    // Bo's token is a stranger's now: no seat left for him.
    expect(r.join(new TestClient('b2'), 'Bo', bo.token)).toBeNull();
  });

  it('does not hold up the start, and goes to a bot at it', () => {
    const r = room(3);
    const ada = new TestClient('a');
    const bo = new TestClient('b');
    r.join(ada, 'Ada');
    r.join(bo, 'Bo');
    r.leave(bo); // never said ready
    expect(r.everyoneReady).toBe(true);
    r.handle(ada, { type: 'start' });
    expect(r.started).toBe(true);
    const seats = lastRoom(ada).seats;
    expect(seats.filter((s) => s.isBot)).toHaveLength(2);
    expect(seats.some((s) => s.name === 'Bo')).toBe(false);
  });
});

describe('where a Steam player stands', () => {
  it('says whether they hold a seat, and the match’s round, for the host’s answer', () => {
    const r = room(2, 5);
    const ada = new TestClient('a');
    const bo = new TestClient('b');
    r.join(ada, 'Ada', undefined, undefined, '76561198000000001');
    r.join(bo, 'Bo', undefined, undefined, '76561198000000002');
    expect(r.standing('76561198000000002')).toEqual({
      seated: true,
      started: false,
      finished: false,
      round: 0,
      maxRounds: null,
    });
    r.start();
    run(r, 30);
    r.leave(bo);
    expect(r.standing('76561198000000002')).toMatchObject({ seated: true, started: true });
    expect(r.standing('76561198000000002').maxRounds).toBe(ada.state!.ruleset.scoring.maxRounds);
    expect(r.standing('76561198000000003').seated).toBe(false);
  });
});

describe('the host removing a guest', () => {
  /** The host Ada and two guests, Bo and Cy, at a lobby of four. */
  function table(): { r: Room; ada: TestClient; bo: TestClient; cy: TestClient } {
    const r = room(4);
    const ada = new TestClient('a');
    const bo = new TestClient('b');
    const cy = new TestClient('c');
    r.join(ada, 'Ada', undefined, 'browser-ada');
    r.join(bo, 'Bo', undefined, 'browser-bo');
    r.join(cy, 'Cy', undefined, 'browser-cy');
    return { r, ada, bo, cy };
  }
  const lastRoom = (client: TestClient): Extract<ServerMessage, { type: 'room' }> | undefined =>
    client.received.filter((m) => m.type === 'room').at(-1) as
      Extract<ServerMessage, { type: 'room' }> | undefined;

  it('sends the guest back, gives the seat to a bot and refuses them for the room’s life', () => {
    const { r, ada, bo, cy } = table();
    const boToken = bo.token;
    r.handle(ada, { type: 'remove', seat: bo.playerId });

    expect(bo.received.at(-1)).toEqual({ type: 'removed' });
    expect(lastRoom(cy)?.seats.map((s) => s.name)).toEqual(['Ada', 'Cy']);
    // By the browser's ID, which a new tab keeps, and by the seat's token, which a page
    // without an ID would present; nobody else.
    expect(r.refuses('browser-bo')).toBe(true);
    expect(r.refuses(undefined, boToken)).toBe(true);
    expect(r.refuses('browser-cy', cy.token)).toBe(false);
    // Still so after a match and a rematch.
    r.start();
    r.rematch();
    expect(r.refuses('browser-bo')).toBe(true);
  });

  it('refuses a removed guest by their Steam ID too', () => {
    const r = room(4);
    const ada = new TestClient('a');
    const bo = new TestClient('b');
    r.join(ada, 'Ada', undefined, undefined, '76561198000000001');
    r.join(bo, 'Bo', undefined, undefined, '76561198000000002');
    r.handle(ada, { type: 'remove', seat: bo.playerId });
    expect(r.refuses(undefined, undefined, '76561198000000002')).toBe(true);
    expect(r.refuses(undefined, undefined, '76561198000000001')).toBe(false);
  });

  it('is the host’s alone, in the lobby only, and never of themselves', () => {
    const { r, ada, bo, cy } = table();
    r.handle(bo, { type: 'remove', seat: cy.playerId });
    r.handle(ada, { type: 'remove', seat: ada.playerId });
    r.handle(ada, { type: 'remove', seat: 3 }); // a bot's seat: nobody to remove
    expect(lastRoom(ada)?.seats).toHaveLength(3);
    expect(r.refuses('browser-cy')).toBe(false);

    r.start();
    r.handle(ada, { type: 'remove', seat: cy.playerId });
    expect(cy.received.some((m) => m.type === 'removed')).toBe(false);
    expect(r.refuses('browser-cy')).toBe(false);
  });
});

describe('the open games browser', () => {
  it('lists a public room being set, with who is hosting and the seats taken', () => {
    const manager = new RoomManager(defaultConfigBundle, 3);
    const open = manager.create(3)!;
    open.join(new TestClient('a'), 'Ada');
    expect(manager.listOpen()).toEqual([
      {
        code: open.code,
        host: 'Ada',
        people: 1,
        playerCount: 3,
        teamSize: 1,
        towers: false,
        mutators: [],
        // The pause switch, off until the host turns it on (protocol 56).
        pauses: false,
        tournament: null,
      },
    ]);
  });

  it('lists the mutators a table plays, and refuses ones the config does not offer', () => {
    const manager = new RoomManager(defaultConfigBundle, 3);
    const open = manager.create(3)!;
    const host = new TestClient('a');
    open.join(host, 'Ada');
    open.handle(host, { type: 'configure', settings: { mutators: ['sprint', 'suddenDeath'] } });
    expect(manager.listOpen()[0]?.mutators).toEqual(['sprint', 'suddenDeath']);
    open.handle(host, { type: 'configure', settings: { mutators: ['purist', 'easyPatching'] } });
    expect(manager.listOpen()[0]?.mutators).toEqual(['sprint', 'suddenDeath']);
  });

  it('says whether the table plays special towers', () => {
    const manager = new RoomManager(defaultConfigBundle, 3);
    const open = manager.create(3)!;
    const host = new TestClient('a');
    open.join(host, 'Ada');
    open.handle(host, { type: 'configure', settings: { specials: true } });
    expect(manager.listOpen()[0]?.towers).toBe(true);
  });

  it('leaves out private rooms, full ones, running ones and empty ones', () => {
    const manager = new RoomManager(defaultConfigBundle, 4);
    manager.create(2, false)!.join(new TestClient('a'), 'Ada'); // private
    const full = manager.create(2)!;
    full.join(new TestClient('b'), 'Bo');
    full.join(new TestClient('b2'), 'Bea');
    const running = manager.create(3)!;
    running.join(new TestClient('c'), 'Cy');
    running.start();
    manager.create(2); // nobody in it yet
    expect(manager.listOpen()).toEqual([]);
  });

  it('leaves out a room the moment its host has left, though their seat is still held', () => {
    const manager = new RoomManager(defaultConfigBundle, 3);
    const alone = manager.create(3)!;
    const ada = new TestClient('a');
    alone.join(ada, 'Ada');
    const left = manager.create(3)!;
    const bo = new TestClient('b');
    left.join(bo, 'Bo');
    left.join(new TestClient('c'), 'Cy');
    expect(manager.listOpen()).toHaveLength(2);
    alone.leave(ada);
    left.leave(bo);
    expect(manager.listOpen()).toEqual([]);
    // Back within the hold, they are listed again.
    alone.join(new TestClient('a2'), 'Ada', ada.token);
    expect(manager.listOpen().map((l) => l.code)).toEqual([alone.code]);
  });
});

describe('the map, chosen while the table is set', () => {
  const lastRoom = (c: TestClient) => {
    const m = c.received.filter((x) => x.type === 'room').at(-1);
    if (m?.type !== 'room') throw new Error('no room message');
    return m;
  };
  const snapshotOf = (c: TestClient) => {
    const m = c.received.find((x) => x.type === 'snapshot');
    if (m?.type !== 'snapshot') throw new Error('no snapshot');
    return m.snapshot;
  };

  it('tells the table its seed before the start, and plays exactly that map', () => {
    const r = room(3, 5);
    const a = new TestClient('a');
    r.join(a, 'Ada');
    const seed = lastRoom(a).seed;
    r.start();
    expect(snapshotOf(a).seed).toBe(seed);
  });

  it('draws a different map for a different room', () => {
    const seeds = [1, 2, 3].map((n) => {
      const r = room(3, n);
      const a = new TestClient('a');
      r.join(a, 'Ada');
      return lastRoom(a).seed;
    });
    expect(new Set(seeds).size).toBe(3);
  });

  it('lets the host set the seed, and nobody else', () => {
    const r = room(3);
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(a, 'Ada');
    r.join(b, 'Bo');
    r.handle(b, { type: 'configure', seed: 777 });
    expect(lastRoom(a).seed).not.toBe(777);
    r.handle(a, { type: 'configure', seed: 777 });
    expect(lastRoom(b).seed).toBe(777);
    r.start();
    expect(snapshotOf(b).seed).toBe(777);
  });
});

describe('a host who watches', () => {
  it('puts a bot in the host seat, which plays it while the host looks on', () => {
    const r = room(3);
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(a, 'Ada');
    r.join(b, 'Bo');
    r.handle(a, { type: 'configure', hostBot: 8 });
    const roster = a.received.filter((m) => m.type === 'room').at(-1);
    expect(roster?.type === 'room' && roster.hostBot).toBe(8);
    r.start();

    const snapshot = a.received.find((m) => m.type === 'snapshot');
    if (snapshot?.type !== 'snapshot') throw new Error('no snapshot');
    // The host's player is a bot now; Bo's is still a person.
    expect(snapshot.snapshot.players[a.playerId]?.isBot).toBe(true);
    expect(snapshot.snapshot.players[b.playerId]?.isBot).toBe(false);

    // Whatever the host sends as their own seat is ignored: the bot has it.
    run(r, 1);
    r.handle(a, { type: 'action', action: { kind: 'select_castle', player: 0, castleId: 0 } });
    run(r, 1);
    expect(a.received.some((m) => m.type === 'rejected')).toBe(false);
    // And the bot really plays it: the host's player chooses a castle on its own.
    run(r, 400);
    expect(a.state?.players[a.playerId]?.startingCastleId).not.toBeNull();
    expect(a.desyncs).toEqual([]);
  });

  it('keeps a returning host watching rather than handing the seat back', () => {
    const r = room(2);
    const a = new TestClient('a');
    r.join(a, 'Ada');
    r.handle(a, { type: 'configure', hostBot: 5 });
    r.start();
    const back = new TestClient('a2');
    r.join(back, 'Ada', a.token);
    const snapshot = back.received.find((m) => m.type === 'snapshot');
    if (snapshot?.type !== 'snapshot') throw new Error('no snapshot');
    // Still the bot's, as the table is told.
    const roster = back.received.filter((m) => m.type === 'room').at(-1);
    const seat =
      roster?.type === 'room' ? roster.seats.find((s) => s.playerId === back.playerId) : undefined;
    expect(seat?.isBot).toBe(true);
    expect(seat?.connected).toBe(true);
  });
});

describe('seating, chosen by the host', () => {
  const lastRoom = (c: TestClient) => {
    const m = c.received.filter((x) => x.type === 'room').at(-1);
    if (m?.type !== 'room') throw new Error('no room message');
    return m;
  };
  const seatOf = (c: TestClient, name: string) =>
    lastRoom(c).seats.find((s) => s.name === name)?.playerId;

  it('swaps two people, and tells each their new seat', () => {
    const r = room(4);
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(a, 'Ada');
    r.join(b, 'Bo');
    r.handle(a, { type: 'configure', move: { from: 1, to: 0 } });
    expect(seatOf(a, 'Bo')).toBe(0);
    expect(seatOf(a, 'Ada')).toBe(1);
    expect(a.playerId).toBe(1);
    expect(b.playerId).toBe(0);
    // Ada is still the host, in her new seat.
    expect(lastRoom(b).hostId).toBe(1);
  });

  it('moves a person onto a bot, which takes their old seat and keeps its skill', () => {
    const r = room(4);
    const a = new TestClient('a');
    r.join(a, 'Ada');
    r.handle(a, { type: 'configure', bots: [5, 5, 5, 8] });
    r.handle(a, { type: 'configure', move: { from: 0, to: 3 } });
    expect(seatOf(a, 'Ada')).toBe(3);
    expect(lastRoom(a).bots[0]).toBe(8);
    expect(lastRoom(a).hostId).toBe(3);
  });

  it('refuses a move from anyone but the host, or from an empty seat', () => {
    const r = room(4);
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(a, 'Ada');
    r.join(b, 'Bo');
    r.handle(b, { type: 'configure', move: { from: 1, to: 3 } });
    expect(seatOf(a, 'Bo')).toBe(1);
    r.handle(a, { type: 'configure', move: { from: 2, to: 3 } });
    expect(
      lastRoom(a)
        .seats.map((s) => s.playerId)
        .sort(),
    ).toEqual([0, 1]);
  });

  it('seats a newcomer in the lowest free seat, and leaves people put when one goes', () => {
    const r = room(4);
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(a, 'Ada');
    r.join(b, 'Bo');
    r.handle(a, { type: 'configure', move: { from: 0, to: 2 } });
    const c = new TestClient('c');
    expect(r.join(c, 'Cy')).toBe(0);
    r.leave(b);
    expect(seatOf(a, 'Ada')).toBe(2);
    expect(seatOf(a, 'Cy')).toBe(0);
  });

  it('hands the host to the lowest seat when the host leaves before the start', () => {
    const r = room(4);
    const a = new TestClient('a');
    const b = new TestClient('b');
    const c = new TestClient('c');
    r.join(a, 'Ada');
    r.join(b, 'Bo');
    r.join(c, 'Cy');
    r.leave(a);
    // Held for Ada a while first, in case she is only gone for a moment (S3.6).
    expect(lastRoom(b).hostId).toBe(0);
    r.update(defaultConfigBundle.server.reconnect.lobbyHoldMs);
    expect(lastRoom(b).hostId).toBe(1);
  });

  it('brings people in from seats a shrinking table no longer has', () => {
    const r = room(4);
    const a = new TestClient('a');
    r.join(a, 'Ada');
    r.handle(a, { type: 'configure', move: { from: 0, to: 3 } });
    r.handle(a, { type: 'configure', playerCount: 2 });
    expect(seatOf(a, 'Ada')).toBe(0);
    expect(a.playerId).toBe(0);
    expect(lastRoom(a).hostId).toBe(0);
  });

  it("starts people in the seats they were given, on those seats' teams", () => {
    const r = room(4, 3);
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(a, 'Ada');
    r.join(b, 'Bo');
    r.handle(a, { type: 'configure', settings: { teamSize: 2, maxRounds: 10 } });
    // Teams of two in seat order: seats 0-1 are Team A, 2-3 Team B. Bo moves to seat 3.
    r.handle(a, { type: 'configure', move: { from: 1, to: 3 } });
    r.start();
    const snapshot = a.received.find((m) => m.type === 'snapshot');
    if (snapshot?.type !== 'snapshot') throw new Error('no snapshot');
    const players = snapshot.snapshot.players;
    expect(players[a.playerId]?.name).toBe('Ada');
    expect(players[b.playerId]?.name).toBe('Bo');
    expect(a.state?.players[a.playerId]?.team).toBe(0);
    expect(a.state?.players[b.playerId]?.team).toBe(1);
    // Two people and two bots, all seated.
    expect(players.filter((p) => p.isBot)).toHaveLength(2);
  });
});

describe('ready', () => {
  const latest = (client: TestClient) => {
    const room = client.received.filter((m) => m.type === 'room').at(-1);
    if (room?.type !== 'room') throw new Error('no room');
    return room;
  };

  it('starts only once every guest is ready, the host and the bots never asked', () => {
    const r = room(4, 1);
    const host = new TestClient('h');
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(host, 'Ada');
    r.join(a, 'Bo');
    r.join(b, 'Cy');
    r.handle(host, { type: 'start' });
    expect(r.started).toBe(false);
    r.handle(a, { type: 'ready', ready: true });
    r.handle(b, { type: 'ready', ready: true });
    // Ready, then not after all: still refused.
    r.handle(b, { type: 'ready', ready: false });
    expect(latest(host).seats.map((s) => [s.name, s.ready])).toEqual([
      ['Ada', false],
      ['Bo', true],
      ['Cy', false],
    ]);
    r.handle(host, { type: 'start' });
    expect(r.started).toBe(false);
    r.handle(b, { type: 'ready', ready: true });
    // A setting changed keeps everyone ready.
    r.handle(host, { type: 'configure', settings: { maxRounds: 10 } });
    r.handle(host, { type: 'start' });
    expect(r.started).toBe(true);
  });

  it('asks again of whoever the host moves, and of nobody else', () => {
    const r = room(4, 1);
    const host = new TestClient('h');
    const a = new TestClient('a');
    const b = new TestClient('b');
    r.join(host, 'Ada');
    r.join(a, 'Bo');
    r.join(b, 'Cy');
    r.handle(a, { type: 'ready', ready: true });
    r.handle(b, { type: 'ready', ready: true });
    r.handle(host, { type: 'configure', move: { from: 1, to: 3 } });
    expect(latest(host).seats.map((s) => [s.name, s.ready])).toEqual([
      ['Ada', false],
      ['Bo', false],
      ['Cy', true],
    ]);
    // A guest who leaves no longer holds the table up.
    r.leave(a);
    r.handle(host, { type: 'start' });
    expect(r.started).toBe(true);
  });
});

describe('a rematch', () => {
  it('brings everyone back to the lobby as it was, with a new map, at the host’s word', () => {
    const r = room(3, 5);
    const host = new TestClient('h');
    const guest = new TestClient('g');
    r.join(host, 'Ada');
    r.join(guest, 'Bo');
    // The host watches a bot play their seat; the guest does nothing, and is soon out.
    r.handle(host, {
      type: 'configure',
      hostBot: 5,
      bots: [5, 5, 3],
      botTowers: ['drawn', 'drawn', 'laser3'],
      pauses: true,
    });
    const seedBefore = host.received.filter((m) => m.type === 'room').at(-1);
    r.start();
    expect(r.started).toBe(true);
    for (let i = 0; i < 400 && !r.finished; i++) run(r, 300);
    expect(r.finished).toBe(true);

    // Only the host may call it, and only once the match is over.
    r.handle(guest, { type: 'rematch' });
    expect(r.started).toBe(true);
    r.handle(host, { type: 'rematch' });
    expect(r.started).toBe(false);

    // Both told their lobby seats again, the bots gone, the table and its levels kept.
    expect(host.playerId).toBe(0);
    expect(guest.playerId).toBe(1);
    const lobby = guest.received.filter((m) => m.type === 'room').at(-1);
    if (lobby?.type !== 'room' || seedBefore?.type !== 'room') throw new Error('no room');
    expect(lobby.started).toBe(false);
    expect(lobby.hostId).toBe(0);
    expect(lobby.seats.map((s) => [s.playerId, s.name, s.isBot])).toEqual([
      [0, 'Ada', false],
      [1, 'Bo', false],
    ]);
    expect(lobby.bots).toEqual([5, 5, 3]);
    expect(lobby.botTowers).toEqual(['drawn', 'drawn', 'laser3']);
    expect(lobby.hostBot).toBe(5);
    // The pause switch is the room's, and outlasts its matches.
    expect(lobby.pauses).toBe(true);
    expect(lobby.seed).not.toBe(seedBefore.seed);

    // And a new match starts from it, as the first did, once the guest is ready again.
    expect(lobby.seats.find((s) => s.name === 'Bo')?.ready).toBe(false);
    r.handle(host, { type: 'start' });
    expect(r.started).toBe(false);
    r.handle(guest, { type: 'ready', ready: true });
    r.handle(host, { type: 'start' });
    expect(r.started).toBe(true);
    expect(guest.received.filter((m) => m.type === 'snapshot')).toHaveLength(2);
  }, 60_000);
});

describe('special towers in a room', () => {
  function lastRoom(client: TestClient) {
    const message = client.received.filter((m) => m.type === 'room').at(-1);
    if (message?.type !== 'room') throw new Error('no room message');
    return message;
  }

  it("takes each person's own tower before the start, and plays the match with them", () => {
    const r = room(3, 4);
    const host = new TestClient('host');
    const guest = new TestClient('guest');
    r.join(host, 'Ada');
    r.join(guest, 'Bo');
    r.handle(host, { type: 'configure', settings: { specials: true } });
    r.handle(host, { type: 'special', special: 'bertha3' });
    // A retired tower is taken as none (the Rapid Cannon, 2026-11-20): no lobby can describe it.
    r.handle(guest, { type: 'special', special: 'rapid2' });
    expect(lastRoom(guest).seats.map((s) => s.special)).toEqual(['bertha3', null]);
    r.handle(guest, { type: 'special', special: 'drone2' });
    expect(lastRoom(guest).settings.specials).toBe(true);
    expect(lastRoom(guest).seats.map((s) => s.special)).toEqual(['bertha3', 'drone2']);

    r.start();
    run(r, 5);
    const state = host.state!;
    expect(state.ruleset.specials.enabled).toBe(true);
    expect(state.players[host.playerId]!.special).toBe('bertha3');
    expect(state.players[guest.playerId]!.special).toBe('drone2');
    const bot = state.players.find((p) => p.isBot)!;
    expect(bot.special).not.toBeNull();

    // Locked once the match is under way.
    r.handle(host, { type: 'special', special: null });
    expect(lastRoom(host).seats.find((s) => s.name === 'Ada')!.special).toBe('bertha3');
  });

  it("takes the host's towers for the bots, none among them, and keeps them with their seats", () => {
    const r = room(4, 4);
    const host = new TestClient('host');
    const guest = new TestClient('guest');
    r.join(host, 'Ada');
    r.join(guest, 'Bo');
    r.handle(host, { type: 'configure', settings: { specials: true } });
    r.handle(host, { type: 'special', special: null });
    // Only the host sets them.
    r.handle(guest, { type: 'configure', botTowers: [null, null, null, null] });
    expect(lastRoom(guest).botTowers).toEqual(['drawn', 'drawn', 'drawn', 'drawn']);
    r.handle(host, { type: 'configure', botTowers: ['drawn', 'drawn', null, 'frost3'] });
    expect(lastRoom(guest).botTowers).toEqual(['drawn', 'drawn', null, 'frost3']);
    // A bot moved by the host's move keeps its tower, as it keeps its level.
    r.handle(host, { type: 'configure', move: { from: 0, to: 3 } });
    expect(lastRoom(guest).botTowers).toEqual(['frost3', 'drawn', null, 'drawn']);

    r.start();
    run(r, 5);
    const state = host.state!;
    expect(state.players[host.playerId]!.special).toBeNull();
    const bots = state.players.filter((p) => p.isBot).map((p) => p.special);
    expect(bots).toHaveLength(2);
    expect(bots).toContain(null);
    expect(bots).toContain('frost3');
  });

  it('plays no towers unless the host switches them on, whatever was chosen', () => {
    const r = room(2, 4);
    const host = new TestClient('host');
    r.join(host, 'Ada');
    r.handle(host, { type: 'special', special: 'bertha3' });
    r.start();
    run(r, 5);
    expect(host.state!.ruleset.specials.enabled).toBe(false);
    expect(host.state!.players.map((p) => p.special)).toEqual([null, null]);
  });
});
