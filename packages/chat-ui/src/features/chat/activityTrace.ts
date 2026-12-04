import type { ResponseWork } from '../../shared/types';

type Step = NonNullable<ResponseWork['steps']>[number];

export function recordToolActivity(previous: Step[] = [], tool?: string, status?: string): Step[] {
  if (!tool || !status) return previous;
  let match = -1;
  if (status !== 'running') {
    for (let index = previous.length - 1; index >= 0; index--) {
      if (previous[index].tool === tool && previous[index].status === 'running') {
        match = index;
        break;
      }
    }
  }
  if (match < 0) {
    if (previous.at(-1)?.tool === tool && previous.at(-1)?.status === status) return previous;
    return [...previous.slice(-99), { tool, status, durationMs: 0 }];
  }
  return previous.map((step, index) => index === match ? { ...step, status } : step);
}
