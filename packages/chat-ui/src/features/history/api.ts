import { workspace } from '../../shared/graphql/workspace';
import { publishHistoryChange } from './events';
import type { HistoryInput } from './types';
export const historyAPI = {
  stats: (signal?: AbortSignal) => workspace.historyStats(signal),
  async manage(input: HistoryInput) {
    const result = await workspace.manageHistory(input);
    publishHistoryChange({ ...input, ...result });
    return result;
  },
};
