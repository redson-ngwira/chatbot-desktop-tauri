// Pure prompt construction for the PlanCard Build buttons. Build must be a
// real data-source send, not a local `building` flag; this module only
// decides *what* text is sent for each of the three menu actions.

export type PlanBuildKind = 'build' | 'local' | 'parallel';

export interface PlanBuildSource {
  title: string;
  summary: string;
  documentId?: string;
}

export const PLAN_BUILD_LABELS: Record<PlanBuildKind, string> = {
  build: 'Build',
  local: 'Build Locally',
  parallel: 'Build in Parallel',
};

/** Match the card's display logic: a fixture titled "Created Plan" stores
 * the real title in `summary`, so the prompt must use that as its title. */
export function planBuildSource(message: PlanBuildSource & { id?: string }): PlanBuildSource {
  return /^created plan$/i.test(message.title.trim())
    ? { title: message.summary.trim(), summary: '' }
    : { title: message.title, summary: message.summary,
        ...(message.id?.startsWith('plan-doc-') ? { documentId: message.id } : {}) };
}

const DIRECTIVE: Record<PlanBuildKind, string> = {
  build: 'Build this plan',
  local: 'Build this plan locally',
  parallel: 'Build this plan in parallel',
};

/**
 * A single, testable prompt: directive + plan title, with the editable
 * plan summary appended when present. No fake tool result is implied.
 */
export function planBuildPrompt(plan: PlanBuildSource, kind: PlanBuildKind): string {
  const title = plan.title.trim() || 'Untitled plan';
  const directive = `${DIRECTIVE[kind]}: ${title}`;
  const summary = plan.summary.trim();
  return summary === '' ? directive : `${directive}\n\n${summary}`;
}
