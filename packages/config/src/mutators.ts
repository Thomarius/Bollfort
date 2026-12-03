import { z } from 'zod';

import { MutatorIdSchema, RulesetSchema, type MutatorId, type Ruleset } from './ruleset.js';

/**
 * Mutators (docs/MUTATORS.md): optional rule variations for versus play, chosen at the table.
 * Each is a named partial ruleset, merged over the rules after the table's settings, so a
 * mutator names the values it changes and nothing in the simulation knows of mutators at all.
 * The mechanics a few of them bring are ruleset fields of their own that default to off.
 */

/**
 * A partial ruleset: any nesting of objects, arrays and values. Checked not here but where it
 * matters, once merged: the result is parsed by the ruleset's strict schema, so a misspelt key
 * is an error, never a silent default (`validateMutators`, run with the config bundle's).
 */
type Overlay = { [key: string]: unknown };
const OverlaySchema: z.ZodType<Overlay> = z.record(z.string(), z.unknown());

export const MutatorSchema = z.strictObject({
  ruleset: OverlaySchema,
  /** Mutators that cannot be played with this one, both ways round: one names the other. */
  excludes: z.array(MutatorIdSchema).default([]),
});
export type Mutator = z.infer<typeof MutatorSchema>;

/** Every mutator, by id; their order is the order they are merged and listed in. */
export const MutatorsConfigSchema = z.record(MutatorIdSchema, MutatorSchema);
export type MutatorsConfig = z.infer<typeof MutatorsConfigSchema>;

function isPlainObject(value: unknown): value is Overlay {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** An overlay merged into a value: objects key by key, anything else — arrays too — replaced. */
function merged(base: unknown, overlay: unknown): unknown {
  if (!isPlainObject(base) || !isPlainObject(overlay)) return overlay;
  const out: Overlay = { ...base };
  for (const [key, value] of Object.entries(overlay)) out[key] = merged(base[key], value);
  return out;
}

/** Whether two mutators cannot be played together, whichever of them names the other. */
export function mutatorsExclude(config: MutatorsConfig, a: MutatorId, b: MutatorId): boolean {
  return (config[a]?.excludes.includes(b) ?? false) || (config[b]?.excludes.includes(a) ?? false);
}

/**
 * Why a table's choice of mutators cannot be played, or null when it can: an id the config
 * does not know, one chosen twice, or a pair that excludes each other.
 */
export function mutatorsProblem(config: MutatorsConfig, ids: readonly string[]): string | null {
  for (const [i, id] of ids.entries()) {
    if (config[id] === undefined) return `unknown mutator "${id}"`;
    if (ids.indexOf(id) !== i) return `mutator "${id}" chosen twice`;
    for (const other of ids.slice(i + 1)) {
      if (mutatorsExclude(config, id, other)) return `"${id}" cannot be played with "${other}"`;
    }
  }
  return null;
}

/**
 * A saved choice with whatever can no longer be played dropped, quietly: an id the config no
 * longer knows, one chosen twice, one excluded by a mutator kept before it. For a choice saved
 * long ago — a tournament's — so a mutator retired or renamed never stops it (the user's,
 * 2026-12-03).
 */
export function playableMutators(config: MutatorsConfig, ids: readonly string[]): MutatorId[] {
  const kept: MutatorId[] = [];
  for (const id of ids) {
    if (config[id] === undefined || kept.includes(id)) continue;
    if (kept.some((other) => mutatorsExclude(config, id, other))) continue;
    kept.push(id);
  }
  return kept;
}

/**
 * The rules with mutators applied, in the config's order whatever the order they were chosen
 * in, so one choice always makes one ruleset; their ids go into the ruleset's `mutators`, which
 * only names them, for the screens and the recording. Re-validated, as `applySettings` is.
 * Throws on a choice `mutatorsProblem` refuses.
 */
export function applyMutators(
  ruleset: Ruleset,
  ids: readonly string[],
  config: MutatorsConfig,
): Ruleset {
  const problem = mutatorsProblem(config, ids);
  if (problem !== null) throw new Error(problem);
  if (ids.length === 0) return ruleset;
  const chosen = Object.keys(config).filter((id) => ids.includes(id));
  let out: unknown = ruleset;
  for (const id of chosen) out = merged(out, (config[id] as Mutator).ruleset);
  return RulesetSchema.parse({ ...(out as Overlay), mutators: chosen });
}

/**
 * Every allowed combination of the config's mutators: each subset with no excluded pair. A
 * few thousand at most, for the test that merges every one of them.
 */
export function mutatorCombinations(config: MutatorsConfig): MutatorId[][] {
  const ids = Object.keys(config);
  const out: MutatorId[][] = [[]];
  for (const id of ids) {
    const grown = out
      .filter((combo) => combo.every((other) => !mutatorsExclude(config, id, other)))
      .map((combo) => [...combo, id]);
    out.push(...grown);
  }
  return out;
}

/** Problems with the mutators against the rules they change; empty means valid. */
export function validateMutators(config: MutatorsConfig, ruleset: Ruleset): string[] {
  const problems: string[] = [];
  for (const [id, mutator] of Object.entries(config)) {
    for (const other of mutator.excludes) {
      if (config[other] === undefined)
        problems.push(`mutators: "${id}" excludes unknown "${other}".`);
      if (other === id) problems.push(`mutators: "${id}" excludes itself.`);
    }
    const parsed = RulesetSchema.safeParse(merged(ruleset, mutator.ruleset));
    if (!parsed.success) {
      problems.push(`mutators: "${id}" makes rules the schema refuses: ${parsed.error.message}`);
    }
  }
  return problems;
}
