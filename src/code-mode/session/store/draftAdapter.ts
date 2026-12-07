// Draft-survival storage (session spec S2-23; conversation C-42):
// per-task draft text with mentions and attachment refs survives
// reload/restart under the same scope-key discipline as histories.
// Coalesced writes during typing, strict flush on task switch,
// cleared only on successful send or explicit discard. Drafts are
// never model-visible until sent, and unknown/legacy records load
// with an absent draft (no write on read). Attachments persist as
// upload-id refs only — blob URLs are refused, never stored.

import type { AttachmentManifest } from '../record/schema.ts';
import type { HistoriesBackend, ScopeRef } from './indexedAdapter.ts';
import { historiesScopeKey } from './indexedAdapter.ts';

export type { ScopeRef };

export interface DraftMention {
  id: string;
  label: string;
  [key: string]: unknown;
}

export interface DraftAttachment {
  uploadId: string;
  mime: string;
  name?: string;
  manifest?: AttachmentManifest;
  [key: string]: unknown;
}

export interface TaskDraft {
  text: string;
  mentions?: DraftMention[];
  attachments?: DraftAttachment[];
  updatedAtMs?: number;
}

interface StoredDraft {
  taskId: string;
  text: string;
  mentions?: DraftMention[];
  attachments?: DraftAttachment[];
  updatedAtMs?: number;
}

export function draftScopeKey(
  ref: ScopeRef,
  taskId: string,
): string {
  return `${historiesScopeKey(ref.accountId, ref.root)}::draft::${encodeURIComponent(taskId)}`;
}

function validateDraft(draft: TaskDraft): void {
  if (typeof draft.text !== 'string') {
    throw new TypeError('draft text must be a string');
  }
  for (const mention of draft.mentions ?? []) {
    if (
      typeof mention?.id !== 'string' ||
      mention.id === '' ||
      typeof mention.label !== 'string'
    ) {
      throw new TypeError('draft mentions need id and label strings');
    }
  }
  for (const attachment of draft.attachments ?? []) {
    if (
      typeof attachment?.uploadId !== 'string' ||
      attachment.uploadId === '' ||
      attachment.uploadId.startsWith('blob:')
    ) {
      throw new TypeError(
        'draft attachments need a persisted upload id (never a blob URL)',
      );
    }
    if (typeof attachment.mime !== 'string' || attachment.mime === '') {
      throw new TypeError('draft attachments need a mime string');
    }
  }
}

interface PendingDraft {
  stored: StoredDraft;
  resolvers: (() => void)[];
  rejecters: ((error: Error) => void)[];
}

export interface DraftAdapter {
  loadDraft(ref: ScopeRef, taskId: string): Promise<TaskDraft | null>;
  saveDraft(
    ref: ScopeRef,
    taskId: string,
    draft: TaskDraft,
    opts?: { tier?: 'strict' | 'coalesced'; nowMs?: number },
  ): Promise<void>;
  flushDraft(ref: ScopeRef, taskId: string): Promise<void>;
  clearDraft(ref: ScopeRef, taskId: string): Promise<void>;
  draftKey(ref: ScopeRef, taskId: string): string;
}

export function createDraftAdapter(
  backend: HistoriesBackend,
): DraftAdapter {
  const pending = new Map<string, PendingDraft>();
  const scheduled = new Set<string>();

  async function writePending(key: string): Promise<void> {
    const entry = pending.get(key);
    if (entry === undefined) return;
    pending.delete(key);
    try {
      await backend.put(key, entry.stored);
      for (const resolve of entry.resolvers) resolve();
    } catch (error) {
      // Stay pending for a later flush; surface through the promise.
      pending.set(key, entry);
      const failure =
        error instanceof Error ? error : new Error('draft write failed');
      for (const reject of entry.rejecters) reject(failure);
    }
  }

  return {
    draftKey: (ref, taskId) => draftScopeKey(ref, taskId),

    async loadDraft(ref: ScopeRef, taskId: string): Promise<TaskDraft | null> {
      const raw = await backend.get(draftScopeKey(ref, taskId));
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        return null;
      }
      const stored = raw as StoredDraft;
      if (typeof stored.text !== 'string') return null;
      const draft: TaskDraft = { text: stored.text };
      if (Array.isArray(stored.mentions)) draft.mentions = stored.mentions;
      if (Array.isArray(stored.attachments)) {
        draft.attachments = stored.attachments;
      }
      if (typeof stored.updatedAtMs === 'number') {
        draft.updatedAtMs = stored.updatedAtMs;
      }
      return draft;
    },

    async saveDraft(
      ref: ScopeRef,
      taskId: string,
      draft: TaskDraft,
      opts: { tier?: 'strict' | 'coalesced'; nowMs?: number } = {},
    ): Promise<void> {
      validateDraft(draft);
      const key = draftScopeKey(ref, taskId);
      const stored: StoredDraft = {
        taskId,
        text: draft.text,
        updatedAtMs: draft.updatedAtMs ?? opts.nowMs ?? Date.now(),
      };
      if (draft.mentions !== undefined) stored.mentions = draft.mentions;
      if (draft.attachments !== undefined) {
        stored.attachments = draft.attachments;
      }
      if (opts.tier === 'strict') {
        const superseded = pending.get(key);
        if (superseded !== undefined) {
          pending.delete(key);
          for (const resolve of superseded.resolvers) resolve();
        }
        await backend.put(key, stored);
        return;
      }
      return new Promise<void>((resolve, reject) => {
        const existing = pending.get(key);
        if (existing !== undefined) {
          existing.stored = stored;
          existing.resolvers.push(resolve);
          existing.rejecters.push(reject);
        } else {
          pending.set(key, { stored, resolvers: [resolve], rejecters: [reject] });
        }
        if (!scheduled.has(key)) {
          scheduled.add(key);
          queueMicrotask(() => {
            scheduled.delete(key);
            void writePending(key);
          });
        }
      });
    },

    async flushDraft(ref: ScopeRef, taskId: string): Promise<void> {
      await writePending(draftScopeKey(ref, taskId));
    },

    async clearDraft(ref: ScopeRef, taskId: string): Promise<void> {
      const key = draftScopeKey(ref, taskId);
      const entry = pending.get(key);
      if (entry !== undefined) {
        pending.delete(key);
        for (const resolve of entry.resolvers) resolve();
      }
      await backend.delete(key);
    },
  };
}
