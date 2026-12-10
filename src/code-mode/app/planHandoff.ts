import { agentPlanGet } from '../bridge/ports/plan.ts';
import { planBuildPrompt, type PlanBuildKind, type PlanBuildSource } from '../chat/planBuild.ts';

/** A Build uses the saved revision of the selected plan card. */
export async function resolvePlanHandoff(plan: PlanBuildSource, kind: PlanBuildKind): Promise<string> {
  const saved = plan.documentId ? await agentPlanGet({ sessionId: plan.documentId }) : null;
  const current = saved ? { title: saved.title, summary: saved.markdown } : plan;
  if (!current.summary.trim() && plan.documentId) throw new Error('This plan is empty.');
  const prompt = planBuildPrompt(current, kind);
  if (new TextEncoder().encode(prompt).byteLength > 64_000) {
    throw new Error('This plan exceeds the Agent message limit. Shorten it in the plan editor before building.');
  }
  return prompt;
}
