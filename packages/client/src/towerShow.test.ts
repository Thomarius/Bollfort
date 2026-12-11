import { defaultRuleset, offeredVariants, type TowerVariant } from '@bollfort/config';
import { Structure, type MatchEvent } from '@bollfort/sim';
import { describe, expect, it } from 'vitest';

import { TowerShow } from './towerShow.js';

/** The show's events over this long, at 60 frames a second. */
function play(variant: TowerVariant | null, ms: number): { show: TowerShow; events: MatchEvent[] } {
  const show = new TowerShow(variant);
  const events: MatchEvent[] = [];
  for (let t = 0; t < ms; t += 1000 / 60) events.push(...show.advance(1000 / 60).events);
  return { show, events };
}

const impacts = (events: readonly MatchEvent[]) => events.filter((e) => e.kind === 'shot_impact');
/** Shots fired, a Subwoofer's waves among them. */
const fired = (events: readonly MatchEvent[]) =>
  events.filter((e) => e.kind === 'shot_fired' || e.kind === 'wave_sent');

describe('the tower menu’s preview, played by the rules', () => {
  it('fires an ordinary cannon for none, clearing one wall', () => {
    const { events } = play(null, 3500);
    const first = impacts(events)[0];
    expect(first?.kind === 'shot_impact' && first.destroyed).toHaveLength(1);
  });

  it('clears Big Bertha’s cross, the cheaper one’s shell landing later', () => {
    const landed = (variant: TowerVariant): number => {
      const { events } = play(variant, 4000);
      const first = impacts(events)[0];
      expect(first?.kind === 'shot_impact' && first.destroyed).toHaveLength(3);
      return first!.tick;
    };
    expect(landed('bertha2')).toBeGreaterThan(landed('bertha3'));
  });

  it('aims a Drone Tower by the cannon beside it, then launches a volley round that shot', () => {
    for (const variant of ['drone2', 'drone3'] as const) {
      const { show, events } = play(variant, 3000);
      const shots = fired(events).flatMap((e) => (e.kind === 'shot_fired' ? [e.shot] : []));
      // The cannon's click first, then one missile a barrel and no more, each a wall within
      // the area round the click — and never the wall the cannon's own shot is flying to.
      expect(shots[0]?.kind).toBe('cannon');
      const missiles = shots.slice(1);
      expect(missiles.map((s) => s.kind)).toEqual(
        Array(variant === 'drone2' ? 2 : 3).fill('drone'),
      );
      const [ax, ay] = [shots[0]!.toX, shots[0]!.toY];
      for (const m of missiles) {
        expect(Math.hypot(m.toX - ax, m.toY - ay)).toBeLessThanOrEqual(4);
        expect(`${m.toX},${m.toY}`).not.toBe(`${ax},${ay}`);
      }
      expect(show.state.players[0]?.droneAnchor).toBe(ay * show.state.width + ax);
    }
  });

  it('sets a Fortified Tower down over the ring’s wall, which then stands its hits', () => {
    for (const variant of ['fortified2', 'fortified3'] as const) {
      const show = new TowerShow(variant);
      const { state } = show;
      const wallAt = (x: number, y: number): number | undefined =>
        state.structure[y * state.width + x];
      // The ring whole and no tower, then the tower held over it, then set down on its wall.
      expect(wallAt(10, 4)).toBe(Structure.Wall);
      expect(state.cannons.some((c) => c.kind === 'fortified')).toBe(false);
      expect(show.placing).toBeNull();
      const events: MatchEvent[] = [];
      let held = false;
      for (let t = 0; t < 6000; t += 1000 / 60) {
        events.push(...show.advance(1000 / 60).events);
        held ||= show.placing !== null;
      }
      expect(held).toBe(true);
      const placed = events.find((e) => e.kind === 'cannon_placed');
      expect(placed?.kind === 'cannon_placed' && placed.cannonKind).toBe('fortified');
      expect(wallAt(10, 4)).toBe(Structure.Stone);
      // The rival's shots at it land and clear nothing.
      const onIt = impacts(events).filter((e) => e.kind === 'shot_impact' && e.x === 10);
      expect(onIt.length).toBeGreaterThan(0);
      for (const hit of onIt) expect(hit.kind === 'shot_impact' && hit.destroyed).toEqual([]);
    }
  });

  it('lifts the Fortified Tower again for the next loop, the wall back under it', () => {
    const show = new TowerShow('fortified2');
    let reset = false;
    for (let t = 0; t < 20_000 && !reset; t += 1000 / 60) reset = show.advance(1000 / 60).reset;
    expect(reset).toBe(true);
    const { state } = show;
    expect(state.cannons.some((c) => c.kind === 'fortified')).toBe(false);
    expect(state.structure[4 * state.width + 10]).toBe(Structure.Wall);
  });

  it('rebuilds what the Architect reaches, wider at cost 3, and not the far corner', () => {
    const rebuilt = (variant: TowerVariant): number[] => {
      const { events } = play(variant, 9000);
      const repair = events.find((e) => e.kind === 'walls_repaired');
      return repair?.kind === 'walls_repaired' ? [...repair.tiles].sort((a, b) => a - b) : [];
    };
    const width = new TowerShow('architect2').state.width;
    const at = (x: number, y: number) => y * width + x;
    expect(rebuilt('architect2')).toEqual([at(10, 4), at(10, 6)]);
    expect(rebuilt('architect3')).toEqual([at(9, 2), at(10, 4), at(10, 6)].sort((a, b) => a - b));
  });

  it('strikes the Lightning Tower’s chain at once, a strike more at cost 3', () => {
    const chain = (variant: TowerVariant): number => {
      const { events } = play(variant, 2000);
      const strike = events.find((e) => e.kind === 'lightning_struck');
      if (strike?.kind !== 'lightning_struck') throw new Error('no strike');
      // Struck on the tick it fired; nothing of it lands later.
      expect(strike.tick).toBe(fired(events)[0]!.tick);
      expect(impacts(events)).toEqual([]);
      return strike.path.length;
    };
    expect(chain('lightning2')).toBe(3);
    expect(chain('lightning3')).toBe(4);
  });

  it('burns the Laser Tower’s beam along the rival’s wall at once, a third at cost 3 by its chance', () => {
    const pierced = (variant: TowerVariant): number => {
      const { events } = play(variant, 2000);
      const beam = events.find((e) => e.kind === 'laser_fired');
      if (beam?.kind !== 'laser_fired') throw new Error('no beam');
      // Burnt on the tick it fired; nothing of it lands later.
      expect(beam.tick).toBe(fired(events)[0]!.tick);
      expect(impacts(events)).toEqual([]);
      return beam.destroyed.length;
    };
    expect(pierced('laser2')).toBe(2);
    expect(pierced('laser3')).toBe(3);
  });

  it('lands the Frost Cannon’s shot as a cannon’s, and freezes the tile it hit', () => {
    for (const variant of ['frost2', 'frost3'] as const) {
      const { show, events } = play(variant, 3500);
      const first = impacts(events)[0];
      if (first?.kind !== 'shot_impact') throw new Error('no shot');
      expect(first.destroyed).toHaveLength(1);
      const frozen = events.find((e) => e.kind === 'tile_frozen');
      expect(frozen?.kind === 'tile_frozen' && frozen.tile).toBe(first.destroyed[0]);
      expect(show.state.frozen).toHaveLength(1);
    }
  });

  it('lands the Lullaby Tower’s shot as a cannon’s, and puts the rival’s cannons to sleep', () => {
    for (const variant of ['lullaby2', 'lullaby3'] as const) {
      const { show, events } = play(variant, 3500);
      const first = impacts(events)[0];
      if (first?.kind !== 'shot_impact') throw new Error('no shot');
      expect(first.destroyed).toHaveLength(1);
      // Both of the rival's cannons, a lullaby each, asleep at once.
      const slept = events.filter((e) => e.kind === 'gun_slept');
      expect(slept).toHaveLength(2);
      for (const e of slept) {
        if (e.kind !== 'gun_slept') continue;
        expect(e.ms).toBe(3000);
        expect(show.state.cannons.find((c) => c.id === e.cannonId)?.owner).toBe(1);
      }
    }
  });

  it('lands the Biggest Bertha’s shell after ten seconds, cost 3’s clearing more', () => {
    const cleared = (variant: TowerVariant): number => {
      const { events } = play(variant, 12_000);
      const shot = fired(events)[0];
      const first = impacts(events)[0];
      if (shot?.kind !== 'shot_fired' || first?.kind !== 'shot_impact') throw new Error('no shot');
      expect(first.tick - shot.tick).toBe(10 * new TowerShow(variant).state.ruleset.tickRateHz);
      return first.destroyed.length;
    };
    expect(cleared('biggest3')).toBeGreaterThan(cleared('biggest2'));
  });

  it('sends the Subwoofer’s wave as wide as its cost, the second through the gap to the far wall', () => {
    for (const variant of ['subwoofer2', 'subwoofer3'] as const) {
      const { events } = play(variant, 5000);
      // The first loop's: two clicks at the rival's wall, the second once reloaded.
      expect(events.filter((e) => e.kind === 'wave_sent').length).toBeGreaterThanOrEqual(2);
      // Its lanes side by side: the rival's west wall at column 17, then the east one at 25.
      const columns = events.flatMap((e) =>
        e.kind === 'wave_ended' && e.destroyed !== null ? [e.x] : [],
      );
      const width = variant === 'subwoofer2' ? 2 : 3;
      expect(columns.slice(0, 2 * width)).toEqual([
        ...Array(width).fill(17),
        ...Array(width).fill(25),
      ]);
    }
  });

  it('lights the Ring of Fire beside the rival’s corner, burning its walls as the fire runs', () => {
    for (const [variant, least] of [
      ['firering2', 4],
      ['firering3', 5],
    ] as const) {
      const { events } = play(variant, 3000);
      const lit = events.find((e) => e.kind === 'ring_lit');
      expect(lit?.kind === 'ring_lit' && [lit.ring.x, lit.ring.y]).toEqual([19, 4]);
      // Six of the rival's walls on the ring, more than either burns: every burn takes one.
      const burnt = events.filter((e) => e.kind === 'ring_burnt' && e.destroyed);
      expect(burnt.length).toBeGreaterThanOrEqual(least);
      expect(burnt.length).toBeLessThanOrEqual(6);
    }
  });

  it('haunts the wall it hits, and the ghost strikes it again once it is rebuilt', () => {
    for (const [variant, shot, strike] of [
      ['haunted2', 1, 3],
      ['haunted3', 3, 5],
    ] as const) {
      const { events } = play(variant, 4000);
      const impact = events.find((e) => e.kind === 'shot_impact');
      expect(impact?.kind === 'shot_impact' && impact.destroyed.length).toBeLessThanOrEqual(shot);
      const haunted = events.find((e) => e.kind === 'ghost_haunted');
      expect(haunted).toBeDefined();
      // Struck again, on the rebuilt wall, the area of its cost.
      const struck = events.find((e) => e.kind === 'ghost_struck');
      expect(struck?.kind === 'ghost_struck' && struck.tiles.length).toBe(strike);
      expect(struck?.kind === 'ghost_struck' && struck.destroyed.length).toBeGreaterThan(0);
    }
  });

  it('loops: the walls come back and it plays again', () => {
    for (const variant of [null, ...offeredVariants(defaultRuleset.specials)]) {
      const show = new TowerShow(variant);
      const walls = show.state.structure.filter((s) => s === Structure.Wall).length;
      let resets = 0;
      let shots = 0;
      // The Biggest Bertha's shell is ten seconds in the air, so hers is the longest loop.
      for (let t = 0; t < 30_000; t += 50) {
        const frame = show.advance(50);
        if (frame.reset) {
          resets++;
          expect(show.state.structure.filter((s) => s === Structure.Wall).length).toBe(walls);
        }
        shots += fired(frame.events).length;
      }
      expect(resets).toBeGreaterThanOrEqual(2);
      expect(shots).toBeGreaterThan(resets);
    }
  });
});
