import { agentPlanGet } from '../bridge/ports/plan.ts';
import { planBuildPrompt, type PlanBuildKind, type PlanBuildSource } from '../chat/planBuild.ts';
import { parsePlanTodos } from '../panes/planTodos.ts';
import type { CodeSendOptions } from './sendTarget.ts';

export interface ResolvedPlanHandoff {
  prompt: string;
  planBuild: NonNullable<CodeSendOptions['planBuild']>;
}

/** A Build uses the saved revision of the selected plan card: the
 * prompt for the model plus the host plan-build context (document
 * id + parsed to-dos) that drives the Build progress segment and
 * the `todo_write` tool. */
export async function resolvePlanHandoff(
  plan: PlanBuildSource,
  kind: PlanBuildKind,
): Promise<ResolvedPlanHandoff> {
  const saved = plan.documentId ? await agentPlanGet({ sessionId: plan.documentId }) : null;
  const current = saved ? { title: saved.title, summary: saved.markdown } : plan;
  if (!current.summary.trim() && plan.documentId) throw new Error('This plan is empty.');
  const prompt = planBuildPrompt(current, kind);
  if (new TextEncoder().encode(prompt).byteLength > 64_000) {
    throw new Error('This plan exceeds the Agent message limit. Shorten it in the plan editor before building.');
  }
  const todos = parsePlanTodos(current.summary).todos
    .map((todo) => ({ text: todo.text, status: todo.status }));
  return {
    prompt,
    planBuild: {
      ...(plan.documentId ? { documentId: plan.documentId } : {}),
      kind,
      title: current.title,
      todos,
    },
  };
}
