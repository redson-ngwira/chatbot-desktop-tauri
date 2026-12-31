import type { ModelInfo, Session } from '../../shared/types';
import { modelLabel } from '../../shared/lib/api';

export function catalogModels(session: Session | null): ModelInfo[] {
  const catalog = new Map(session?.modelCatalog?.map((model) => [model.id, model]));
  return (session?.models ?? []).map(
    (id) =>
      catalog.get(id) ?? {
        id,
        label: modelLabel(id),
        provider: '',
        vision: false,
        pdf: false,
        webSearch: false,
        configured: !!session?.configured,
      },
  );
}

export function modelGroups(models: ModelInfo[], search: string) {
  const terms = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const groups = new Map<string, { label: string; models: ModelInfo[] }>();
  for (const model of models) {
    const capabilities = [
      model.vision && 'images vision',
      model.audio && 'audio sound',
      model.video && 'video',
      model.pdf && 'pdf documents',
      model.tools && 'tools',
      model.webSearch && 'web search',
    ]
      .filter(Boolean)
      .join(' ');
    const text = [
      model.label,
      model.id,
      model.providerLabel,
      model.provider,
      model.description,
      capabilities,
    ]
      .join(' ')
      .toLocaleLowerCase();
    if (!terms.every((term) => text.includes(term))) continue;
    const group = groups.get(model.provider) ?? {
      label: model.providerLabel || model.provider || 'Models',
      models: [],
    };
    group.models.push(model);
    groups.set(model.provider, group);
  }
  return [...groups.entries()];
}

export function tokenCount(tokens: number): string {
  return tokens >= 1_000_000
    ? `${+(tokens / 1_000_000).toFixed(1)}M`
    : tokens >= 1000
      ? `${+(tokens / 1000).toFixed(1)}K`
      : String(tokens);
}
