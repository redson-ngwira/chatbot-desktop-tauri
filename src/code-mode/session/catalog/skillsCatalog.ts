// Skills catalogue consumer (P8-7; PLAN F17, ref-13 patterns 3/4):
// renders the one model-facing catalogue from Rust registry summaries
// `{name, description, path}` (descriptions already capped host-side;
// bodies are re-read per load, never cached here). Policy-as-data
// gates the implicit rendering (listed != loadable): only
// allowImplicitInvocation && modelInvocable entries render; the rest
// are named omissions, never silently dropped. Budget discipline is
// omission-before-truncation (producer side): whole broader-scope
// entries (bundled, then user, then project) drop before any
// description truncates, and every omission is named. Retirement is
// loud: removed/non-invocable skills become explicit
// `retiredSkills[]` entries folded into the existing run snapshot —
// no new store. The catalogue digest folds into the instruction-chain
// digest via `foldSkillsIntoChainDigest` (guidance.ts chain seam).

import type {
  RetiredSkill,
  SkillSummary,
} from '../../bridge/shapes/extensions.ts';
import { utf8Bytes } from '../window/measure.ts';
import {
  serialiseStable,
  sha256Hex,
  truncateBytes,
} from '../loop/policy/guidance.ts';

/** Model-facing catalogue byte cap (summaries only, never bodies). */
export const SKILLS_CATALOGUE_MAX_BYTES = 4_096;

/** Scope precedence: project is most specific, bundled broadest. */
const SCOPE_RANK: Record<SkillSummary['scope'], number> = {
  bundled: 0,
  user: 1,
  project: 2,
};

export type SkillsOmissionReason = 'policy' | 'budget';

export interface SkillsOmission {
  name: string;
  scope: SkillSummary['scope'];
  reason: SkillsOmissionReason;
}

export interface SkillsCatalogueRender {
  /** Model-facing catalogue text (summaries only). */
  text: string;
  included: SkillSummary[];
  omitted: SkillsOmission[];
  /** True only when a single remaining description had to truncate. */
  truncated: boolean;
  bytes: number;
}

function renderLine(skill: SkillSummary): string {
  return `- ${skill.name} (${skill.scope}, ${skill.path}): ${skill.description}`;
}

/**
 * Select + render within `maxBytes`. Policy-excluded entries are
 * named first; then whole broader entries drop (bundled -> user ->
 * project, last-listed first within a scope) before the lone
 * remaining description is truncated as a last resort.
 */
export function renderSkillsCatalogue(
  skills: readonly SkillSummary[],
  maxBytes: number = SKILLS_CATALOGUE_MAX_BYTES,
): SkillsCatalogueRender {
  const omitted: SkillsOmission[] = [];
  const candidates: SkillSummary[] = [];
  for (const skill of skills) {
    if (skill.policy.allowImplicitInvocation && skill.policy.modelInvocable) {
      candidates.push(skill);
    } else {
      omitted.push({ name: skill.name, scope: skill.scope, reason: 'policy' });
    }
  }
  const included = [...candidates];
  const totalBytes = (): number =>
    included.reduce((sum, s) => sum + utf8Bytes(renderLine(s)) + 1, 0);
  while (included.length > 1 && totalBytes() > maxBytes) {
    // Drop the least-specific entry (lowest scope rank; last within it).
    let dropAt = 0;
    for (let i = 1; i < included.length; i += 1) {
      if (SCOPE_RANK[included[i].scope] <= SCOPE_RANK[included[dropAt].scope]) dropAt = i;
    }
    const [dropped] = included.splice(dropAt, 1);
    omitted.push({ name: dropped.name, scope: dropped.scope, reason: 'budget' });
  }
  let truncated = false;
  let lines = included.map(renderLine);
  let text = lines.join('\n');
  if (included.length === 1 && utf8Bytes(text) > maxBytes) {
    const decoder = new TextDecoder();
    text = decoder.decode(truncateBytes(text, maxBytes));
    truncated = true;
    lines = [text];
  }
  return { text, included, omitted, truncated, bytes: utf8Bytes(text) };
}

/** Retire-loudly diff (pattern 4): vanished names + fully locked names. */
export function retireLoudly(
  previous: readonly SkillSummary[],
  current: readonly SkillSummary[],
): RetiredSkill[] {
  const byName = new Map(current.map((s) => [s.name, s]));
  const out: RetiredSkill[] = [];
  for (const prev of previous) {
    const cur = byName.get(prev.name);
    if (cur === undefined) {
      out.push({ name: prev.name, path: prev.path, reason: 'removed' });
    } else if (!cur.policy.modelInvocable && !cur.policy.userInvocable) {
      out.push({ name: cur.name, path: cur.path, reason: 'non-invocable' });
    }
  }
  return out;
}

/**
 * Digest over the full registry snapshot (summaries incl. policy, in
 * producer order, stable-serialised). Changes on any membership,
 * description, path or policy change; bodies never enter it.
 */
export async function skillsCatalogueDigest(
  skills: readonly SkillSummary[],
): Promise<string> {
  return sha256Hex(serialiseStable([...skills]));
}

/** Fold the skills digest into the instruction-chain digest seam. */
export async function foldSkillsIntoChainDigest(
  instructionChainDigest: string | null,
  skillsDigest: string,
): Promise<string> {
  return sha256Hex(`instructions:${instructionChainDigest ?? ''}|skills:${skillsDigest}`);
}
