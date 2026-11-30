import { api } from '../../shared/lib/api';
import type { User } from '../../shared/types';
import type { ProfileOverview } from './types';
export const profileAPI = {
  overview: (signal?: AbortSignal) => api<ProfileOverview>('/account/overview', { signal }),
  saveName: (name: string) =>
    api<User>('/account/profile', { method: 'PATCH', body: JSON.stringify({ name }) }),
};
