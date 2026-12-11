import {
  defaultConfigBundle,
  type CampaignLevelRules,
  type TowerVariant,
  type UpgradeKind,
} from '@bollfort/config';
import {
  campaignRuleset,
  chooseTower,
  chooseUpgrade,
  continueLevel,
  levelOutcome,
  levelUnderway,
  levelSetup,
  parseCampaignSave,
  recordLevel,
  type CampaignSave,
} from '@bollfort/campaign';
import type { CampaignSetup, Seat, ServerMessage } from '@bollfort/protocol';

import { app, audio } from './app.js';
import { browserId } from './browserId.js';
import { enhanceChoices } from './choices.js';
import { preferredPauses, savePauses } from './pausePrefs.js';
import { drawCampaignGraph, drawMapPreview } from './campaignMap.js';
import { saveColour, storedColour } from './colourChoice.js';
import { wireTowerInfo } from './towerInfo.js';
import { endingBoard, writeCampaign } from './campaignSaves.js';
import {
  campaignMusic,
  campaignRoomMarkup,
  campaignStartBlocked,
  roomColours,
  levelEndText,
  type CampaignRoomView,
} from './campaignScreens.js';
import { chooseWithShine } from './campaignMotion.js';
import type { MatchExits } from './matchScreen.js';
import { ServerConnection } from './net/connection.js';

/**
 * A co-op campaign's room (docs/CAMPAIGN.md §13, CA11): the host's page opens it with their saved
 * campaign and sends it each level; the room plays the level among the people at its table, and the
 * host's page records the result in its save — the only save (the user's, 2026-11-25) — and sends
 * the next. The teammates' pages show what the host's sends. The room's plumbing (joining, Steam,
 * a dropped link) is the lobby's (`lobbyFlow.ts`), which hands a campaign's room to this.
 */

const config = defaultConfigBundle.campaign;

/** How long the host's page waits for a server to open the room. */
const SERVER_WAIT_MS = 2000;

/** What a campaign's room needs of the lobby that runs it. */
export interface CampaignRoomLink {
  send: ServerConnection['send'];
  /** Leaves the room for the menu. */
  /** Out of the room, to the menu or to `then`. */
  leave(then?: () => void): void;
  /** The lobby's own wiring of what the room's screen shares with it: the code's Copy. */
  wireCopies(code: string, invite: string | null): void;
}

/** A campaign's room's own state, beside the lobby's: the host's save and the level set. */
export class CampaignRoom {
  save: CampaignSave | null = null;
  level: CampaignSetup | null = null;
  /** The level before was cleared here, and its record goes over the next one's intro. */
  justCleared = false;
  /** The room's link and whether this page is the host's, as last drawn. */
  private link: CampaignRoomLink | null = null;
  private host = false;
  /** Whether this page has asked the room for its remembered colour yet (protocol 45). */
  private colourAsked = false;
  /** Each player's colour as the room's seats last had them, recorded in the save at a level's end. */
  private colours: readonly number[] = [];

  /** Takes in a message the room sent; whether the screen should be drawn again. */
  heard(message: ServerMessage): boolean {
    // A person's upgrade, chosen on their page: the host's page, keeper of the save, takes it in
    // against that player's offer and sends the campaign on (CAMPAIGN §10).
    if (message.type === 'upgradeChosen' || message.type === 'towerChosen') {
      const save = this.save;
      if (!this.host || this.link === null || save === null) return false;
      const now = new Date().toISOString();
      const after =
        message.type === 'upgradeChosen'
          ? chooseUpgrade(config, save, message.player, message.upgrade, now)
          : chooseTower(save, message.player, message.tower, now);
      if (after === save) return false;
      writeCampaign(after);
      this.save = after;
      sendLevel(this.link, after);
      return true;
    }
    if (message.type === 'room' && message.campaign !== undefined) {
      this.level = message.campaign.level;
      return true;
    }
    if (message.type === 'campaignSave') {
      this.save = readSave(message.save);
      // A teammate's page keeps the campaign once it is finished, won or lost, for its own
      // leaderboard and its end to open again (co-op session, 2026-12-05: only the host's had it).
      // Never before, or it would be offered to resume, and only the host's page holds the run.
      // On the host's page the save is its own, already written.
      if (!this.host && this.save?.finished === true) writeCampaign(this.save);
      return true;
    }
    return false;
  }

  /** The room's screen: the next level's intro and seats, or the defeat, or the end. */
  draw(
    seats: readonly Seat[],
    playerCount: number,
    hostId: number,
    humanPlayer: number,
    code: string,
    invite: string | null,
    link: CampaignRoomLink,
    pauses: boolean,
  ): void {
    this.link = link;
    this.host = humanPlayer === hostId;
    this.colours = roomColours(seats);
    // Back from a level, the room's screen is drawn here, never by the lobby's `drawLobby`, and
    // the level's victory or defeat music played on in it (co-op session, 2026-12-05). The track
    // already up, this does nothing, so every redraw may ask.
    audio.music(campaignMusic(config, this.save));
    const rules =
      this.level === null
        ? null
        : (campaignRuleset(config, defaultConfigBundle.ruleset, this.level)
            .campaign as CampaignLevelRules);
    const view: CampaignRoomView = {
      save: this.save,
      level: this.level,
      shape: rules?.shape ?? null,
      seats,
      playerCount,
      hostId,
      humanPlayer,
      code,
      invite,
      justCleared: this.justCleared,
      ...(this.save?.finished === true ? { board: endingBoard(this.save) } : {}),
      pauses,
    };
    const sails = Object.values(defaultConfigBundle.art.campaign.sails);
    app!.innerHTML = campaignRoomMarkup(config, view, sails);
    if (rules !== null && this.level !== null) drawMapPreview(rules, this.level.seed);
    if (this.save !== null) drawCampaignGraph(app!, config, this.save);
    link.wireCopies(code, invite);
    // The host's pause switch, as a single match's lobby has it, remembered for their next room.
    enhanceChoices(app!);
    const switched = app!.querySelector<HTMLSelectElement>('#pauses');
    switched?.addEventListener('change', () => {
      audio.play('select');
      savePauses(switched.value === 'on');
      link.send({ type: 'configure', pauses: switched.value === 'on' });
    });
    const on = (id: string, go: () => void): void =>
      app!.querySelector(`#${id}`)?.addEventListener('click', () => {
        audio.play('select');
        go();
      });
    on('start-level', () => {
      if (campaignStartBlocked(view) === null) link.send({ type: 'start' });
    });
    for (const button of app!.querySelectorAll<HTMLButtonElement>('button.free-seat')) {
      button.addEventListener('click', () => {
        audio.play('select');
        link.send({ type: 'remove', seat: Number(button.dataset.seat) });
      });
    }
    for (const button of app!.querySelectorAll<HTMLButtonElement>('button.upgrade')) {
      button.addEventListener('click', () => {
        audio.play('select');
        const upgrade = button.dataset.upgrade as UpgradeKind;
        chooseWithShine(button, () => link.send({ type: 'upgrade', upgrade }));
      });
    }
    wireTowerInfo(app!, () => audio.play('select'));
    for (const button of app!.querySelectorAll<HTMLButtonElement>('button.tower-choice')) {
      button.addEventListener('click', () => {
        audio.play('select');
        const tower = button.dataset.tower as TowerVariant;
        chooseWithShine(button, () => link.send({ type: 'towerChoice', tower }));
      });
    }
    for (const button of app!.querySelectorAll<HTMLButtonElement>('button.colour-choice')) {
      button.addEventListener('click', () => {
        audio.play('select');
        const colour = Number(button.dataset.colour ?? 0);
        saveColour(colour);
        link.send({ type: 'colour', colour });
      });
    }
    // The colour remembered here, asked for once on coming in, where no other seat holds it.
    const me = seats.find((s) => s.playerId === humanPlayer);
    if (!this.colourAsked && me !== undefined) {
      this.colourAsked = true;
      const wanted = storedColour();
      const held = seats.some((s) => s !== me && (s.colour ?? s.playerId) === wanted);
      if (me.colour !== wanted && !held) link.send({ type: 'colour', colour: wanted });
    }
    on('ready', () => {
      const me = seats.find((s) => s.playerId === humanPlayer);
      link.send({ type: 'ready', ready: me?.ready !== true });
    });
    on('retry-level', () => {
      const save = this.save;
      if (save === null) return;
      const retried = continueLevel(save, new Date().toISOString());
      writeCampaign(retried);
      this.justCleared = false;
      sendLevel(link, retried);
    });
    on('leave', () => link.leave());
    on('back', () => link.leave());
    // On to the campaign's leaderboard, out of the room. Loaded as it is wanted: the campaign's
    // screens lead into this room, and this would otherwise lead back into them.
    on('to-board', () => {
      const save = this.save;
      link.leave(() => {
        void import('./campaignFlow.js').then(({ boardExits, openCampaignBoard }) => {
          const menu = {
            menu: () => void import('./menu.js').then(({ showMenu }) => showMenu()),
          };
          // Its Back to the campaign's end, shown from this page's own copy, the room left.
          openCampaignBoard(
            save === null ? menu : boardExits(save, menu),
            save === null
              ? undefined
              : { difficulty: save.difficulty, players: save.players.length },
          );
        });
      });
    });
  }

  /**
   * The level's match's ways out: on the host's page the result recorded and saved as the level
   * ends, and its Continue sending the room on — the next level, the defeat, or the end;
   * on a teammate's, the wait for the host.
   */
  exits(host: boolean, link: CampaignRoomLink): MatchExits {
    // The host's save marked as the level starts and each round, so the host leaving it — or the
    // room failing under it — counts it as lost when the campaign is next opened (CAMPAIGN §9).
    const mark = (round: number): void => {
      if (!host || this.save === null) return;
      const reached = levelUnderway(this.save, round, new Date().toISOString());
      if (reached !== this.save) writeCampaign(reached);
      this.save = reached;
    };
    mark(0);
    const before = this.save;
    let after: CampaignSave | null = null;
    return {
      round: mark,
      finished: (state) => {
        if (host && before !== null) {
          after = {
            ...recordLevel(config, before, levelOutcome(state), new Date().toISOString()),
            // The labels in the save, the names and colours the people played under.
            players: state.players.map((p, k) => {
              const colour = this.colours[k];
              return colour === undefined ? { name: p.name } : { name: p.name, colour };
            }),
          };
          writeCampaign(after);
        }
        this.justCleared = state.endedBy === 'level_cleared';
        // Every page tells the level's end alike, the result reckoned from the campaign each was
        // sent; only the host's is saved.
        if (before === null) return '';
        const result = after ?? recordLevel(config, before, levelOutcome(state), '');
        return levelEndText(config, before, result, this.justCleared);
      },
      leaveConfirm: 'campaign.leaveConfirm',
      ...(host
        ? {
            next: {
              label: 'campaign.continue',
              go: () => {
                if (after !== null) sendLevel(link, after);
              },
            },
          }
        : { waitLabel: 'campaign.waitHost' }),
      back: () => link.leave(),
    };
  }
}

/** The room set for where the campaign stands: its next level, or none at a defeat or its end. */
function sendLevel(link: CampaignRoomLink, save: CampaignSave): void {
  const level = save.finished || save.defeated ? null : levelSetup(config, save);
  link.send({ type: 'campaign', level, save: JSON.stringify(save) });
}

function readSave(json: string): CampaignSave | null {
  try {
    const parsed = parseCampaignSave(JSON.parse(json));
    return parsed.ok ? parsed.save : null;
  } catch {
    return null;
  }
}

/**
 * Opens a co-op room for a saved campaign, on the server this page came from, and sends it the
 * campaign where it stands. Null when no server answered: co-op is played through rooms only.
 */
export async function openCampaignConnection(
  save: CampaignSave,
  name: string,
  isPublic: boolean,
): Promise<{
  connection: ServerConnection;
  welcome: Extract<ServerMessage, { type: 'welcome' }>;
} | null> {
  const connection = new ServerConnection(ServerConnection.defaultUrl());
  connection.browserId = browserId();
  const answered = new Promise<ServerMessage | null>((resolve) => {
    connection.onMessage((message) => {
      if (message.type === 'welcome' || message.type === 'error') resolve(message);
    });
    setTimeout(() => resolve(null), SERVER_WAIT_MS);
  });
  connection.connect().catch(() => undefined);
  connection.createRoom(name, save.players.length, isPublic, true);
  const first = await answered;
  if (first?.type !== 'welcome') {
    connection.close();
    return null;
  }
  sendLevel(
    { send: (m) => connection.send(m), leave: () => undefined, wireCopies: () => undefined },
    save,
  );
  // The pause switch as this host last set it; the room opens with it off.
  if (preferredPauses()) connection.send({ type: 'configure', pauses: true });
  return { connection, welcome: first };
}
