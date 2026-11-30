import { api, post } from '../../shared/lib/api';
import type { SupportInput, SupportReport } from './types';
export const supportAPI = {
  reports: (signal?: AbortSignal) => api<SupportReport[]>('/account/reports', { signal }),
  save: (input: SupportInput) => api<SupportReport>('/account/reports', post(input)),
  remove: (id: string) => api('/account/reports/' + encodeURIComponent(id), { method: 'DELETE' }),
};
