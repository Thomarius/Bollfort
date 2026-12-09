// S3's Steam build as the app under test (STEAM.md §7.3, S3.5), in the shape the scenarios were
// written for with the S1 spike (`AppUnderTest`). It has no control window: it is driven through
// its game page — `window.bollfortHost` and the page's own buttons — and read from its `start.log`.
import { PROTOCOL_VERSION } from '@bollfort/protocol';
import { chromium, type Browser, type Page } from 'playwright';

import { within, type AppState, type AppUnderTest } from './app.js';
import { sleep, type Machine } from './machines.js';

/** The build's log, rewritten at each start: in the app's data folder on Linux. */
const LOG = '~/.config/Bollfort/start.log';

/** What `bollfortHost.steamStats()` gives, with the lobby. */
interface Stats {
  sentPackets: number;
  sendFailures: number;
  largestPacket: number;
  guestLinksDialled: number;
  rtt: number | null;
  rttMax: number | null;
  rttSum: number;
  rttCount: number;
  lobby: string | null;
}

/**
 * A function passed to the page goes as text: tsx's `__name` helper is not there (2026-11-09).
 * Steam's state, the traffic, the room's code shown and whether a match is on screen.
 */
const READ = `(async () => {
  const host = window.bollfortHost;
  if (host === undefined) return null;
  const [steam, stats] = await Promise.all([host.steam(), host.steamStats()]);
  const code = document.querySelector('#room-code');
  return {
    steam,
    stats,
    room: code === null ? null : code.textContent.trim(),
    inMatch: document.querySelector('canvas') !== null && document.querySelector('.menu') === null,
  };
})()`;

interface Reading {
  steam: { ready: boolean; name: string | null; steamId: string | null; error: string | null };
  stats: Stats | null;
  room: string | null;
  inMatch: boolean;
}

export class SteamApp implements AppUnderTest {
  private browser: Browser | null = null;
  private page: Page | null = null;
  /** Links dialled when a match was first seen: past it, each is a rejoin. */
  private dialledAtMatch: number | null = null;

  constructor(
    readonly machine: Machine,
    readonly label: string,
  ) {}

  async start(args: readonly string[]): Promise<void> {
    await this.machine.stop();
    this.dialledAtMatch = null;
    this.machine.start(args);
    for (let i = 0; i < 60 && this.browser === null; i++) {
      try {
        this.browser = await chromium.connectOverCDP(`http://127.0.0.1:${this.machine.cdpPort}`);
      } catch {
        await sleep(1000);
      }
    }
    if (this.browser === null) throw new Error(`${this.label}: DevTools never answered`);
    const page = await this.game(60_000);
    if (page === null) throw new Error(`${this.label}: no game page`);
    await page.waitForFunction('window.bollfortHost !== undefined', null, { timeout: 30_000 });
    // Steam up, and its P2P: asked of the bridge, not the menu, which an invite leaves at once.
    const st = await this.state(30_000);
    if (st === null || st.name === null)
      throw new Error(`${this.label}: Steam not initialised: ${st?.initError ?? 'no answer'}`);
  }

  private pages(): Page[] {
    return this.browser?.contexts().flatMap((c) => c.pages()) ?? [];
  }

  private async read(): Promise<Reading | null> {
    const page = this.page;
    if (page === null) return null;
    return within(page.evaluate(READ) as Promise<Reading | null>, 3000, null);
  }

  async state(ms = 10_000): Promise<AppState | null> {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const r = await this.read();
      if (r !== null && r.stats !== null) {
        const s = r.stats;
        if (r.inMatch && this.dialledAtMatch === null) this.dialledAtMatch = s.guestLinksDialled;
        return {
          name: r.steam.name,
          steamId: r.steam.steamId,
          role: 'none',
          lobby: s.lobby,
          room: r.room,
          rtt: s.rtt,
          rttMax: s.rttMax,
          rttMean: s.rttCount === 0 ? null : Math.round(s.rttSum / s.rttCount),
          rttSum: s.rttSum,
          rttCount: s.rttCount,
          // Silences are logged ("the host answers again"), not counted.
          stalls: 0,
          longestStallMs: 0,
          sentPackets: s.sentPackets,
          sendFailures: s.sendFailures,
          largestPacket: s.largestPacket,
          socketsOpened: s.guestLinksDialled,
          socketsOpenedInMatch:
            this.dialledAtMatch === null ? 0 : s.guestLinksDialled - this.dialledAtMatch,
          logFile: LOG,
          initError: r.steam.error,
        };
      }
      await sleep(250);
    }
    return null;
  }

  async call(name: string, ...args: unknown[]): Promise<unknown> {
    const page = this.page;
    if (page === null) throw new Error(`${this.label}: no game page`);
    if (name === 'list') {
      // Filtered as Find a game asks (`lobbyFilter`): ours, on this protocol, not under way.
      const filter = JSON.stringify({ bollfort: String(PROTOCOL_VERSION), running: '0' });
      const lobbies = (await page.evaluate(`window.bollfortHost.lobbyList(${filter})`)) as {
        lobby: string;
      }[];
      return lobbies.map((l) => ({ id: l.lobby }));
    }
    if (name === 'join') {
      // As an invite while the game runs on the menu: the page joins the lobby's owner's game.
      const url = new URL(page.url());
      url.searchParams.set('steamLobby', String(args[0]));
      await page.goto(url.toString());
      return null;
    }
    throw new Error(`${this.label}: the Steam build has no ${name}`);
  }

  /** Play, with the lobby's type chosen under it; the lobby's ID once it is made. */
  async host(type: 'friends' | 'public' | 'private'): Promise<string> {
    const page = this.page;
    if (page === null) throw new Error(`${this.label}: no game page`);
    const kind = type === 'private' ? 'invite' : type;
    await page.waitForSelector('#lobby-kind', { state: 'attached', timeout: 30_000 });
    await page.evaluate(`(() => {
      const select = document.querySelector('#lobby-kind');
      select.value = '${kind}';
      select.dispatchEvent(new Event('change'));
    })()`);
    await page.click('#play');
    await page.waitForSelector('#begin', { timeout: 60_000 });
    for (let i = 0; i < 120; i++) {
      const st = await this.state();
      if (st !== null && st.lobby !== null && st.room !== null) return st.lobby;
      await sleep(500);
    }
    throw new Error(`${this.label}: no Steam lobby made`);
  }

  /** The host's Steam code, as its room shows it. */
  async code(): Promise<string | null> {
    return (await this.state())?.room ?? null;
  }

  /** Joins by a code typed into Find a game, as a player does (the menu's field until GL1). */
  async joinByCode(code: string): Promise<void> {
    const page = this.page;
    if (page === null) throw new Error(`${this.label}: no game page`);
    await page.waitForSelector('#find-game', { timeout: 30_000 });
    await this.answerFirstStart();
    await page.click('#find-game');
    await page.fill('#code', code);
    await page.click('#join');
  }

  /**
   * A battle royale's lobby from the menu, as a player opens one (BATTLE_ROYALE §11.8): the lobby's
   * type chosen under Play, the menu's Battle royale, Solo, and the table set; its Steam code.
   */
  async hostRoyale(
    type: 'friends' | 'public' | 'private',
    players: number,
    levels: { min: number; max: number },
  ): Promise<string> {
    const page = this.page;
    if (page === null) throw new Error(`${this.label}: no game page`);
    const kind = type === 'private' ? 'invite' : type;
    await page.waitForSelector('#lobby-kind', { state: 'attached', timeout: 30_000 });
    await this.answerFirstStart();
    await page.evaluate(`(() => {
      const select = document.querySelector('#lobby-kind');
      select.value = '${kind}';
      select.dispatchEvent(new Event('change'));
    })()`);
    await page.click('#battle-royale');
    await page.click('[data-mode="solo"]');
    await page.waitForSelector('.royale-lobby .room-code b', { timeout: 60_000 });
    // Each change answered by the room before the next: the lobby is drawn again from its answer.
    const set = async (id: string, value: number): Promise<void> => {
      await page.waitForSelector(`#${id}`, { state: 'attached', timeout: 10_000 });
      await page.evaluate(`(() => {
        const select = document.querySelector('#${id}');
        select.value = '${value}';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await page.waitForFunction(`document.querySelector('#${id}')?.value === '${value}'`, null, {
        timeout: 10_000,
      });
    };
    await set('royale-players', players);
    await set('royale-levels-min', levels.min);
    await set('royale-levels-max', levels.max);
    for (let i = 0; i < 60; i++) {
      const code = await this.royaleCode();
      const st = await this.state();
      if (code !== null && /^[A-Z2-9]{7}$/.test(code) && st?.lobby !== null) return code;
      await sleep(500);
    }
    throw new Error(`${this.label}: no Steam code in the battle royale's lobby`);
  }

  /**
   * The first start's windows over the menu answered, as a person would: the name kept as it is,
   * the tutorial's offer declined. A profile that never answered them has them in front of every
   * button (2026-12-09, the first battle royale run: the menu's click intercepted).
   */
  async answerFirstStart(): Promise<void> {
    const page = this.page;
    if (page === null) return;
    for (let i = 0; i < 4; i++) {
      await sleep(500);
      const which = (await within(
        page.evaluate(`(() => {
          const w = document.querySelector('.name-ask');
          if (w === null) return null;
          return w.querySelector('.not-now') !== null ? 'offer' : 'name';
        })()`) as Promise<string | null>,
        3000,
        null,
      )) as string | null;
      if (which === null) return;
      await page.click(which === 'offer' ? '.name-ask .not-now' : '.name-ask .primary');
    }
  }

  /** The code a battle royale's lobby shows: under Steam, the host's Steam code. */
  async royaleCode(): Promise<string | null> {
    const page = this.page;
    if (page === null) return null;
    return within(
      page.evaluate(
        `document.querySelector('.royale-lobby .room-code b')?.textContent.trim() ?? null`,
      ) as Promise<string | null>,
      3000,
      null,
    );
  }

  /** The battle royales Find a game lists under its Battle royale filter (`lobbyFilter('royale')`). */
  async royaleLobbies(): Promise<string[]> {
    const page = this.page;
    if (page === null) return [];
    const filter = JSON.stringify({
      bollfort: String(PROTOCOL_VERSION),
      running: '0',
      game: 'royale',
    });
    const lobbies = (await page.evaluate(`window.bollfortHost.lobbyList(${filter})`)) as {
      lobby: string;
    }[];
    return lobbies.map((l) => l.lobby);
  }

  /**
   * Started again with a match kept (S3.6): the prompt offering to rejoin it, once the host has
   * said it still runs — clicked if `accept`; false if it never shows.
   */
  async rejoinOffered(ms = 30_000, accept = true): Promise<boolean> {
    const page = this.page;
    if (page === null) return false;
    const shown = await within(
      page.waitForSelector('.steam-join-asked [data-join]', { timeout: ms }).then(() => true),
      ms + 5000,
      false,
    );
    if (shown && accept) await page.click('.steam-join-asked [data-join]');
    return shown;
  }

  /**
   * The host's Invite back (S3.6): the pause menu opened, the first player away invited, the
   * match resumed. The Steam ID invited, or null if no button showed.
   */
  async inviteBack(ms = 30_000): Promise<string | null> {
    const page = this.page;
    if (page === null) return null;
    await page.click('#pause');
    const button = '.pause-overlay .invites [data-invite]:not([disabled])';
    const shown = await within(
      page.waitForSelector(button, { timeout: ms }).then(() => true),
      ms + 5000,
      false,
    );
    const id = shown ? await page.getAttribute(button, 'data-invite') : null;
    if (shown) await page.click(button);
    await page.click('.pause-overlay .resume');
    return id;
  }

  /**
   * An invite accepted, as Steam's friends list or the overlay does: Steam told to join the
   * lobby, which it hands to the running game (`GameLobbyJoinRequested`, with the inviter).
   */
  acceptInvite(lobby: string, inviter: string): void {
    this.machine.sh(
      `DISPLAY=\${DISPLAY:-:0} setsid -f steam 'steam://joinlobby/480/${lobby}/${inviter}' > /dev/null 2>&1 < /dev/null`,
    );
  }

  /** As though Steam had handed the game an invite from `inviter`: the page loaded for it. */
  async inviteByPage(lobby: string, inviter: string): Promise<void> {
    const page = this.page;
    if (page === null) throw new Error(`${this.label}: no game page`);
    const url = new URL(page.url());
    url.searchParams.set('steamLobby', lobby);
    url.searchParams.set('steamFrom', inviter);
    await page.goto(url.toString());
  }

  async game(ms = 60_000): Promise<Page | null> {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const page = this.pages().find((p) => /^http:\/\/127\.0\.0\.1:\d+\//.test(p.url()));
      if (page !== undefined) {
        this.page = page;
        return page;
      }
      await sleep(250);
    }
    return null;
  }

  lines(): string[] {
    try {
      return (
        this.machine
          .sh(`cat ${LOG} 2>/dev/null || true`)
          .split('\n')
          // The newline ending the file is no line: counted, it made the next line written skipped
          // by a `from` taken before it (the outage's "answers again", 2026-11-09).
          .filter((l) => l !== '')
      );
    } catch {
      return [];
    }
  }

  async waitLog(re: RegExp, ms: number, from = 0): Promise<RegExpMatchArray | null> {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      for (const line of this.lines().slice(from)) {
        const m = line.match(re);
        if (m !== null) return m;
      }
      await sleep(500);
    }
    return null;
  }

  async stop(): Promise<void> {
    await within(this.browser?.close() ?? Promise.resolve(), 5000, undefined);
    this.browser = null;
    this.page = null;
    await this.machine.stop();
  }
}
