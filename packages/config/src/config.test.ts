import { describe, expect, it } from 'vitest';

import {
  type AudioManifest,
  ArtConfigSchema,
  AudioManifestSchema,
  audioCredits,
  creditFor,
  artForStyle,
  hueOf,
  MUSIC_CUES,
  RulesetSchema,
  SFX_CUES,
  ServerConfigSchema,
  TerrainConfigSchema,
  assertValidConfigBundle,
  defaultArtConfig,
  defaultAudioManifest,
  defaultConfigBundle,
  defaultRuleset,
  defaultServerConfig,
  defaultTerrainConfig,
  applySettings,
  defaultTeams,
  teamsBalanced,
  withStyleSounds,
  validPlayerCounts,
  defaultSettings,
  mergeSettings,
  validateConfigBundle,
  applyMutators,
  defaultMutators,
  mutatorCombinations,
  mutatorsProblem,
  type MutatorsConfig,
  defaultRoyale,
  validateRoyale,
} from './index.js';

describe('shipped config files', () => {
  it('all parse against their schemas', () => {
    expect(defaultRuleset.tickRateHz).toBe(30);
    // One for each count — one player's for a campaign until its own maps (CAMPAIGN CA2) —
    // and the ring and the grid for three and four teams of two.
    expect(defaultTerrainConfig.patterns).toHaveLength(10);
    expect(defaultArtConfig.players.length).toBeGreaterThanOrEqual(defaultRuleset.players.max);
    expect(defaultServerConfig.port).toBe(8080);
  });

  it('encode the agreed design decisions', () => {
    // The one self-correcting force in the game.
    expect(defaultRuleset.cannons.inertWhenNotEnclosed).toBe(true);
    // 1 castle -> 2 cannons, each further castle -> +1.
    expect(defaultRuleset.cannons.firstCastleReward).toBe(2);
    expect(defaultRuleset.cannons.perAdditionalCastleReward).toBe(1);
    // Not shared, because a continue rewinds one player's piece schedule to round one
    // and theirs alone. The schema refuses the two together, so this is the consequence
    // of resetPieceScheduleOnContinue rather than a free choice.
    expect(defaultRuleset.elimination.resetPieceScheduleOnContinue).toBe(true);
    expect(defaultRuleset.build.sharedPieceSequence).toBe(false);
    // Two lives beyond the first, as in the original.
    expect(defaultRuleset.elimination.continues).toBe(2);
    expect(defaultRuleset.build.restrictToOwnIsland).toBe(true);
  });

  it('pass cross-file validation', () => {
    expect(validateConfigBundle(defaultConfigBundle)).toEqual([]);
  });

  it('offer the battle royale in the menu while the users test it', () => {
    // Experimental (docs/BATTLE_ROYALE.md): the user's switch, off from 2026-12-06, on from
    // 2026-12-07 for the users' play (BR8), whether it stays on for the next release to be
    // decided then — by changing this test with it.
    expect(defaultRoyale.menuButton).toBe(true);
  });

  it('keep every team name to one pool, and no plural of another pool’s', () => {
    // Each pool is drawn from apart (`roster.ts`), so a name in two could name two teams of a
    // tournament alike; a plural beside its singular reads as the same team.
    const { names } = defaultConfigBundle.tournament;
    const owner = new Map<string, string>();
    for (const [pool, list] of [['teams', names.teams], ...Object.entries(names.towerTeams)] as [
      string,
      readonly string[],
    ][]) {
      for (const name of list) {
        const key = name.toLowerCase().replace(/e?s$/, '');
        expect(owner.get(key) ?? pool, `${name} in ${pool}`).toBe(pool);
        owner.set(key, pool);
      }
    }
  });
});

describe('schema strictness', () => {
  it('rejects unknown keys rather than silently ignoring them', () => {
    const withTypo = { ...defaultRuleset, tickRateHZ: 60 };
    expect(RulesetSchema.safeParse(withTypo).success).toBe(false);
  });

  it('rejects a malformed colour', () => {
    const bad = {
      ...defaultArtConfig,
      palette: { ...defaultArtConfig.palette, waterDeep: 'blue' },
    };
    expect(ArtConfigSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects a player range that cannot be satisfied', () => {
    const bad = { ...defaultRuleset, players: { min: 4, max: 2 } };
    expect(RulesetSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects an island larger than the map', () => {
    const bad = {
      ...defaultTerrainConfig,
      island: { ...defaultTerrainConfig.island, targetAreaTiles: 999_999 },
    };
    expect(TerrainConfigSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects a team layout that does not seat every island once', () => {
    const ring = { players: 6, teamSize: 2, kind: 'ring' };
    const layouts = (teams: number[][]) => ({
      ...defaultTerrainConfig,
      patterns: [
        ...defaultTerrainConfig.patterns,
        { ...ring, players: 4, teamLayouts: [{ weight: 1, teams }] },
      ],
    });
    expect(
      TerrainConfigSchema.safeParse(
        layouts([
          [0, 1],
          [2, 3],
        ]),
      ).success,
    ).toBe(true);
    expect(
      TerrainConfigSchema.safeParse(
        layouts([
          [0, 1],
          [1, 3],
        ]),
      ).success,
    ).toBe(false);
    expect(TerrainConfigSchema.safeParse(layouts([[0, 1, 2], [3]])).success).toBe(false);
    const sizeless = {
      ...defaultTerrainConfig,
      patterns: [
        {
          players: 4,
          kind: 'ring',
          teamLayouts: [
            {
              weight: 1,
              teams: [
                [0, 1],
                [2, 3],
              ],
            },
          ],
        },
      ],
    };
    expect(TerrainConfigSchema.safeParse(sizeless).success).toBe(false);
  });

  it('rejects an out-of-range port', () => {
    expect(ServerConfigSchema.safeParse({ ...defaultServerConfig, port: 0 }).success).toBe(false);
  });
});

describe('audio manifest', () => {
  it('covers every cue the code can trigger', () => {
    for (const cue of SFX_CUES) expect(defaultAudioManifest.sfx[cue]).toBeDefined();
    for (const cue of MUSIC_CUES) expect(defaultAudioManifest.music[cue]).toBeDefined();
  });

  it('rejects a cue name the code does not know about', () => {
    const bad = {
      ...defaultAudioManifest,
      sfx: { ...defaultAudioManifest.sfx, dragon_roar: { file: 'x.ogg', volume: 1 } },
    };
    expect(AudioManifestSchema.safeParse(bad).success).toBe(false);
  });

  it('reports a missing cue through bundle validation', () => {
    const { cannon_fire: _dropped, ...sfx } = defaultAudioManifest.sfx;
    const problems = validateConfigBundle({
      ...defaultConfigBundle,
      audio: { ...defaultAudioManifest, sfx: sfx as AudioManifest['sfx'] },
    });
    expect(problems).toContain('audio: missing sfx cue "cannon_fire".');
  });

  const credit = {
    title: 'Click',
    author: 'Someone',
    licence: 'CC0' as const,
    source: 'https://opengameart.org/content/click',
  };

  it('reports a credit for a file no cue loads', () => {
    // shot_impact has nine variants; a tenth is a typo, and the file it meant goes uncredited.
    const problems = validateConfigBundle({
      ...defaultConfigBundle,
      audio: { ...defaultAudioManifest, credits: { 'sfx/shot_impact.10.wav': credit } },
    } as typeof defaultConfigBundle);
    expect(problems).toContain('audio: a credit for "sfx/shot_impact.10.wav", which no cue loads.');
  });

  it('reports a folder credit that covers no file a cue loads', () => {
    const problems = validateConfigBundle({
      ...defaultConfigBundle,
      audio: { ...defaultAudioManifest, credits: { 'voices/': credit, 'sfx/': credit } },
    } as typeof defaultConfigBundle);
    expect(problems).toContain('audio: a credit for "voices/", which no cue loads.');
    expect(problems).not.toContain('audio: a credit for "sfx/", which no cue loads.');
  });

  it('lets a folder credit cover its files, giving way to a file of its own', () => {
    const own = { ...credit, title: 'Own' };
    const audio = {
      ...defaultAudioManifest,
      credits: { 'sfx/': credit, 'sfx/cannon_fire.2.ogg': own },
    } as AudioManifest;
    expect(creditFor(audio, 'sfx/select.wav')).toBe(credit);
    expect(creditFor(audio, 'sfx/cannon_fire.2.ogg')).toBe(own);
    expect(creditFor(audio, 'music/music_menu.mp3')).toBeNull();
    const { sfx } = audioCredits(audio);
    // One line for the folder where its first file stands, and the file with its own.
    expect(sfx.map((line) => line.path)).toEqual(['sfx/', 'sfx/cannon_fire.2.ogg']);
  });

  it("adds a style's own sounds with their credits, loaded and listed among the sounds", () => {
    const own = { ...credit, title: 'Bell' };
    const audio = withStyleSounds(defaultAudioManifest, [
      {
        style: 'opera',
        sound: 'countdown',
        entry: { file: 'sfx/styles/bell.mp3', volume: 0.5 },
        credit: own,
      },
    ]);
    expect(audio.styleSounds.opera?.countdown?.file).toBe('sfx/styles/bell.mp3');
    expect(creditFor(audio, 'sfx/styles/bell.mp3')).toBe(own);
    expect(audioCredits(audio).sfx.map((line) => line.path)).toContain('sfx/styles/bell.mp3');
    expect(validateConfigBundle({ ...defaultConfigBundle, audio })).toEqual([]);
    expect(() =>
      withStyleSounds(audio, [
        { style: 'opera', sound: 'countdown', entry: { file: 'sfx/x.mp3', volume: 1 }, credit },
      ]),
    ).toThrow();
  });

  it('takes only the licences it can link, and a source that is an address', () => {
    const withCredit = (c: object) =>
      AudioManifestSchema.safeParse({ ...defaultAudioManifest, credits: { 'sfx/select.wav': c } })
        .success;
    expect(withCredit(credit)).toBe(true);
    expect(withCredit({ ...credit, licence: 'free' })).toBe(false);
    expect(withCredit({ ...credit, source: 'opengameart' })).toBe(false);
  });
});

describe('cross-file validation', () => {
  it('catches an island that would fill its generation box', () => {
    // The box is a frame to draw in and it needs slack: an island that nearly fills it
    // has its coastline pinned by the frame rather than by the noise, and every seed
    // then produces the same map. That generates perfectly and looks fine in a single
    // screenshot, which is exactly why it is worth a startup error.
    const island = defaultTerrainConfig.island;
    const problems = validateConfigBundle({
      ...defaultConfigBundle,
      terrain: {
        ...defaultTerrainConfig,
        island: { ...island, targetAreaTiles: island.boxWidth * island.boxHeight - 1 },
      },
    });
    expect(problems.some((p) => p.includes('no room to vary between seeds'))).toBe(true);
  });

  it('catches a player count with nowhere to put the islands', () => {
    const problems = validateConfigBundle({
      ...defaultConfigBundle,
      terrain: {
        ...defaultTerrainConfig,
        patterns: defaultTerrainConfig.patterns.filter((pattern) => pattern.players !== 3),
      },
    });
    expect(problems).toContain('terrain: no island pattern for 3 players.');
  });

  it('catches a count served only for teams, or served twice', () => {
    const [six] = defaultTerrainConfig.patterns.filter((p) => p.players === 6 && !p.teamSize);
    const problems = validateConfigBundle({
      ...defaultConfigBundle,
      terrain: {
        ...defaultTerrainConfig,
        patterns: [
          ...defaultTerrainConfig.patterns.filter((p) => p.players !== 6 || p.teamSize),
          ...defaultTerrainConfig.patterns.filter((p) => p.players === 8),
        ],
      },
    });
    expect(six).toBeDefined();
    expect(problems).toContain('terrain: no island pattern for 6 players.');
    expect(problems).toContain('terrain: two island patterns for 8 players in teams of 2.');
  });

  it('catches too few player palettes for the allowed player count', () => {
    const problems = validateConfigBundle({
      ...defaultConfigBundle,
      art: { ...defaultArtConfig, players: defaultArtConfig.players.slice(0, 2) },
    });
    expect(problems.some((p) => p.startsWith('art:'))).toBe(true);
  });

  it('catches too few player shapes for the allowed player count', () => {
    const problems = validateConfigBundle({
      ...defaultConfigBundle,
      art: { ...defaultArtConfig, playerShapes: defaultArtConfig.playerShapes.slice(0, 2) },
    });
    expect(problems.some((p) => p.includes('player shapes'))).toBe(true);
  });

  it('refuses a shape listed twice', () => {
    const shapes = ['circle', 'circle', ...defaultArtConfig.playerShapes.slice(2)];
    const result = ArtConfigSchema.safeParse({ ...defaultArtConfig, playerShapes: shapes });
    expect(result.success).toBe(false);
  });

  it('catches a starting wall ring too large for the island', () => {
    const problems = validateConfigBundle({
      ...defaultConfigBundle,
      terrain: {
        ...defaultTerrainConfig,
        startingWall: { ringRadiusTiles: 40 },
      },
    });
    expect(problems.some((p) => p.includes('starting wall ring'))).toBe(true);
  });

  it('throws with every problem listed at once', () => {
    expect(() =>
      assertValidConfigBundle({
        ...defaultConfigBundle,
        art: { ...defaultArtConfig, players: [] as never },
        terrain: { ...defaultTerrainConfig, startingWall: { ringRadiusTiles: 40 } },
      }),
    ).toThrow(/Invalid configuration/);
  });
});

describe('lobby settings', () => {
  const bounds = {
    maxRounds: { min: 5, max: 20 },
    teamSize: { min: 1, max: 4 },
    continues: { min: 0, max: 4 },
  };
  const ffa = (maxRounds: number) => ({ maxRounds, teamSize: 1, continues: 2, specials: false });

  it('opens on the ruleset cap, pulled inside the bounds, as free-for-all', () => {
    const rules = (maxRounds: number | null) => ({
      ...defaultRuleset,
      scoring: { ...defaultRuleset.scoring, maxRounds },
    });
    expect(defaultSettings(rules(10), bounds)).toEqual(ffa(10));
    expect(defaultSettings(rules(99), bounds)).toEqual(ffa(20));
    // Uncapped is a testing setup; a room cannot offer it, so it opens at the longest.
    expect(defaultSettings(rules(null), bounds)).toEqual(ffa(20));
  });

  it('refuses a change outside the bounds rather than clamping it', () => {
    expect(mergeSettings(ffa(10), { maxRounds: 7 }, bounds)).toEqual(ffa(7));
    expect(mergeSettings(ffa(10), { maxRounds: 21 }, bounds)).toBeNull();
    expect(mergeSettings(ffa(10), { maxRounds: 4 }, bounds)).toBeNull();
    expect(mergeSettings(ffa(10), { teamSize: 2 }, bounds)).toEqual({
      maxRounds: 10,
      teamSize: 2,
      continues: 2,
      specials: false,
    });
    expect(mergeSettings(ffa(10), { teamSize: 5 }, bounds)).toBeNull();
    expect(mergeSettings(ffa(10), { continues: 4 }, bounds)).toEqual({ ...ffa(10), continues: 4 });
    expect(mergeSettings(ffa(10), { continues: 5 }, bounds)).toBeNull();
  });

  it('applies over the ruleset and re-validates the result', () => {
    expect(applySettings(defaultRuleset, ffa(7), defaultMutators).scoring.maxRounds).toBe(7);
    expect(
      applySettings(defaultRuleset, { ...ffa(7), continues: 0 }, defaultMutators).elimination
        .continues,
    ).toBe(0);
    expect(() => applySettings(defaultRuleset, ffa(0), defaultMutators)).toThrow();
  });

  it('opens with special towers as the ruleset has them, and switches them in the rules', () => {
    expect(defaultSettings(defaultRuleset, bounds).specials).toBe(false);
    expect(
      applySettings(defaultRuleset, { ...ffa(7), specials: true }, defaultMutators).specials
        .enabled,
    ).toBe(true);
    expect(applySettings(defaultRuleset, ffa(7), defaultMutators).specials.enabled).toBe(false);
  });

  it('checks the mutators chosen when the mutators are given', () => {
    const mutators = { ...ffa(10), mutators: ['suddenDeath'] };
    expect(mergeSettings(ffa(10), { mutators: ['suddenDeath'] }, bounds, defaultMutators)).toEqual(
      mutators,
    );
    expect(mergeSettings(ffa(10), { mutators: ['nonsense'] }, bounds, defaultMutators)).toBeNull();
    expect(
      mergeSettings(ffa(10), { mutators: ['purist', 'easyPatching'] }, bounds, defaultMutators),
    ).toBeNull();
  });

  it('lets Sudden death and Sprint override the lives and rounds the settings carry', () => {
    const rules = applySettings(
      defaultRuleset,
      { ...ffa(10), continues: 2, mutators: ['sprint', 'suddenDeath'] },
      defaultMutators,
    );
    expect(rules.scoring.maxRounds).toBe(5);
    expect(rules.elimination.continues).toBe(0);
    // Named in the config's order, whatever the order they were chosen in.
    expect(rules.mutators).toEqual(['suddenDeath', 'sprint']);
    expect(applySettings(defaultRuleset, ffa(10), defaultMutators).mutators).toEqual([]);
  });

  it('allows only player counts that make at least two equal teams', () => {
    const players = { min: 2, max: 8 };
    expect(validPlayerCounts(1, players)).toEqual([2, 3, 4, 5, 6, 7, 8]);
    expect(validPlayerCounts(2, players)).toEqual([4, 6, 8]);
    expect(validPlayerCounts(3, players)).toEqual([6]);
    expect(validPlayerCounts(4, players)).toEqual([8]);
  });

  it('seats teams in order, and knows a balanced assignment from an unbalanced one', () => {
    expect(defaultTeams(4, 2)).toEqual([0, 0, 1, 1]);
    expect(defaultTeams(3, 1)).toEqual([0, 1, 2]);
    expect(teamsBalanced([0, 1, 1, 0], 2)).toBe(true);
    expect(teamsBalanced([0, 0, 0, 1], 2)).toBe(false);
    expect(teamsBalanced([0, 0], 2)).toBe(false); // one team is not a match
    expect(teamsBalanced([0, 2, 0, 2], 2)).toBe(false); // teams are numbered from 0
  });

  it("insists the bounds include the ruleset's own cap", () => {
    const problems = validateConfigBundle({
      ...defaultConfigBundle,
      server: {
        ...defaultServerConfig,
        lobbySettings: {
          maxRounds: { min: 12, max: 20 },
          teamSize: { min: 1, max: 4 },
          continues: { min: 0, max: 4 },
        },
      },
    });
    expect(problems.some((p) => p.includes('lobbySettings.maxRounds'))).toBe(true);
  });
});

describe('style palettes', () => {
  const players = defaultArtConfig.players;
  const withStyle = (own: object) => ({ ...defaultArtConfig, stylePalettes: { pixel: own } });

  it('leaves a style with no colours of its own exactly on the shared art', () => {
    expect(artForStyle(defaultArtConfig, 'pixel')).toBe(defaultArtConfig);
  });

  it("lays a style's entries over the shared palette and keeps the rest", () => {
    const art = ArtConfigSchema.parse(withStyle({ palette: { waterMid: '#000010' } }));
    const pixel = artForStyle(art, 'pixel');
    expect(pixel.palette.waterMid).toBe('#000010');
    expect(pixel.palette.sand).toBe(defaultArtConfig.palette.sand);
    expect(artForStyle(art, 'flat').palette.waterMid).toBe(defaultArtConfig.palette.waterMid);
  });

  it('reads hues, and knows a grey has none', () => {
    expect(hueOf('#ff0000')).toBe(0);
    expect(hueOf('#00ff00')).toBe(120);
    expect(hueOf('#0000ff')).toBe(240);
    expect(hueOf('#808080')).toBeNull();
  });

  it('accepts restyled ramps that keep every hue', () => {
    // Crimson brightened to neon, across the 0-degree seam: 352 to 348.
    const neon = players.map((p, i) => (i === 0 ? { ...p, base: '#ff2a55' } : p));
    expect(ArtConfigSchema.safeParse(withStyle({ players: neon })).success).toBe(true);
  });

  it("refuses a ramp that changes a player's hue, since the looks swap mid-match", () => {
    const magenta = players.map((p, i) => (i === 0 ? { ...p, base: '#c828af' } : p));
    const result = ArtConfigSchema.safeParse(withStyle({ players: magenta }));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toMatch(/crimson.*hue/);
  });

  it('refuses ramps that drop, reorder or rename players', () => {
    expect(ArtConfigSchema.safeParse(withStyle({ players: players.slice(1) })).success).toBe(false);
    const swapped = [players[1], players[0], ...players.slice(2)];
    expect(ArtConfigSchema.safeParse(withStyle({ players: swapped })).success).toBe(false);
    const families = defaultArtConfig.teamFamilies.slice(1);
    expect(ArtConfigSchema.safeParse(withStyle({ teamFamilies: families })).success).toBe(false);
  });

  it('refuses a palette entry no style knows', () => {
    expect(
      ArtConfigSchema.safeParse(withStyle({ palette: { waterMidd: '#000000' } })).success,
    ).toBe(false);
  });
});

describe('mutators', () => {
  it('make rules the schema accepts in every allowed combination', () => {
    const combos = mutatorCombinations(defaultMutators);
    // Every subset of the mutators but those holding an excluded pair, counted by brute force.
    const ids = Object.keys(defaultMutators);
    let allowed = 0;
    for (let mask = 0; mask < 2 ** ids.length; mask++) {
      const subset = ids.filter((_, i) => (mask & (1 << i)) !== 0);
      if (mutatorsProblem(defaultMutators, subset) === null) allowed++;
    }
    expect(combos.length).toBe(allowed);
    for (const combo of combos) {
      const rules = applyMutators(defaultRuleset, combo, defaultMutators);
      expect(rules.mutators).toEqual(ids.filter((id) => combo.includes(id)));
    }
  });

  it('leave the rules alone when none is chosen', () => {
    expect(applyMutators(defaultRuleset, [], defaultMutators)).toBe(defaultRuleset);
  });

  it('merge objects key by key and replace arrays whole', () => {
    const rules = applyMutators(defaultRuleset, ['purist', 'rushHour'], defaultMutators);
    expect(rules.build.sizeSchedule).toEqual([{ fromRound: 1, sizes: [4] }]);
    expect(rules.build.pieces).toEqual(defaultRuleset.build.pieces);
    expect(rules.phases.buildMs).toBe(10000);
    expect(rules.phases.combatMs).toBe(defaultRuleset.phases.combatMs);
  });

  it('refuses unknown ids, a repeat and an excluded pair', () => {
    expect(mutatorsProblem(defaultMutators, ['suddenDeath', 'sprint'])).toBeNull();
    expect(mutatorsProblem(defaultMutators, ['nope'])).toMatch(/unknown/);
    expect(mutatorsProblem(defaultMutators, ['sprint', 'sprint'])).toMatch(/twice/);
    // Named by one of the pair, refused either way round.
    expect(mutatorsProblem(defaultMutators, ['purist', 'easyPatching'])).toMatch(/cannot/);
    expect(() => applyMutators(defaultRuleset, ['nope'], defaultMutators)).toThrow();
  });

  it('are checked against the ruleset with the bundle', () => {
    const misspelt: MutatorsConfig = {
      typo: { ruleset: { phases: { buildMS: 10000 } }, excludes: [] },
      lonely: { ruleset: {}, excludes: ['nobody'] },
    };
    const problems = validateConfigBundle({ ...defaultConfigBundle, mutators: misspelt });
    expect(problems.some((p) => p.includes('"typo"'))).toBe(true);
    expect(problems.some((p) => p.includes('unknown "nobody"'))).toBe(true);
  });
});

describe('battle royale config', () => {
  it('asks a grid for every count of islands a board may hold', () => {
    const grids = defaultRoyale.grids.filter((g) => g.players !== 3);
    expect(validateRoyale({ ...defaultRoyale, grids })).toEqual([
      'royale: 0 grids for 3 islands, where one is needed.',
    ]);
  });

  it('refuses a grid wider than its islands, or past the most on a battlefield', () => {
    const grids = [...defaultRoyale.grids.filter((g) => g.players !== 2), { players: 2, cols: 3 }];
    expect(validateRoyale({ ...defaultRoyale, grids })).toEqual([
      'royale: the grid for 2 islands has more columns than islands.',
    ]);
    expect(validateRoyale({ ...defaultRoyale, battlefieldMax: 6 })).toEqual([
      'royale: a grid for 7 islands, above battlefieldMax.',
      'royale: a grid for 8 islands, above battlefieldMax.',
      'royale: a duo grid for 8 islands, above battlefieldMax.',
    ]);
  });

  it('asks the duos a grid for every count of pairs, never splitting one across rows', () => {
    const grids = defaultRoyale.duos.grids.filter((g) => g.players !== 6);
    expect(validateRoyale({ ...defaultRoyale, duos: { grids } })).toEqual([
      'royale: 0 duo grids for 6 islands, where one is needed.',
    ]);
    const odd = [...grids, { players: 6, cols: 3 }, { players: 5, cols: 2 }];
    expect(validateRoyale({ ...defaultRoyale, duos: { grids: odd } })).toEqual([
      'royale: the duo grid for 6 islands splits a pair across rows.',
      'royale: a duo grid for 5 islands, not a count of pairs.',
    ]);
    expect(validateRoyale({ ...defaultRoyale, battlefieldMax: 4 })).toContain(
      'royale: battlefieldMax below 6 leaves duos a battlefield of one team.',
    );
  });
});
