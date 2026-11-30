import { workspace } from '../../shared/graphql/workspace';
import { api, post } from '../../shared/lib/api';
import { clientFetch } from '../../shared/lib/client';
import type { AccountPreferences, AccountSession } from './types';
export const accountAPI = {
  preferences: (signal?: AbortSignal) => workspace.accountPreferences(signal),
  savePreferences: (input: AccountPreferences) => workspace.saveAccountPreferences(input),
  stats: (signal?: AbortSignal) => workspace.accountStats(signal),
  sessions: (signal?: AbortSignal) => api<AccountSession[]>('/account/sessions', { signal }),
  revoke: (id: string) => api('/account/sessions/' + encodeURIComponent(id), { method: 'DELETE' }),
  password: (currentPassword: string, newPassword: string) =>
    api('/account/password', post({ currentPassword, newPassword })),
  delete: (password: string, confirmation: string) =>
    api('/account', { method: 'DELETE', body: JSON.stringify({ password, confirmation }) }),
  async export(signal?: AbortSignal) {
    const response = await clientFetch('/api/account/export', {
      credentials: 'same-origin',
      signal,
    });
    if (!response.ok) {
      const value = await response.json().catch(() => ({}));
      throw Error(value.error || 'Your export could not be prepared. Try again.');
    }
    return response.blob();
  },
};
