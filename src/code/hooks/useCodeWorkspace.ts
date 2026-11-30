import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { callAPI } from '../../runtime';
import { runTool } from '../api';
import type { ChangeView, FileEntry, Turn } from '../types';

const MAX_ROUNDS = 12;

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function useCodeWorkspace() {
  const [root, setRoot] = useState('');
  const [directory, setDirectory] = useState('');
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [file, setFile] = useState('');
  const [content, setContent] = useState('');
  const [query, setQuery] = useState('');
  const [searchResult, setSearchResult] = useState('');
  const [changes, setChanges] = useState<ChangeView[]>([]);
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState('');
  const [messages, setMessages] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refreshChanges = useCallback(() => {
    void invoke<ChangeView[]>('code_changes').then(setChanges).catch((e: Error) => setError(e.message));
  }, []);

  const refreshEntries = useCallback((path: string) => {
    void invoke<FileEntry[]>('code_list_files', { path })
      .then(setEntries)
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    void invoke<string | null>('code_root')
      .then((value) => {
        setRoot(value ?? '');
        if (value) refreshEntries('');
      })
      .catch((e: Error) => setError(e.message));
    refreshChanges();
    void callAPI<{ models?: string[]; modelCatalog?: { id: string; tools?: boolean }[] }>('/session')
      .then((session) => {
        const usable = (session.models ?? []).filter(
          (id) => session.modelCatalog?.find((item) => item.id === id)?.tools !== false,
        );
        setModels(usable);
        if (usable.length) setModel(usable[0]);
      })
      .catch((e: Error) => setError(e.message));
  }, [refreshChanges, refreshEntries]);

  async function openFolder() {
    try {
      setRoot(await invoke<string>('code_open_folder'));
      setDirectory('');
      setFile('');
      setContent('');
      setMessages([]);
      refreshEntries('');
      refreshChanges();
      setError('');
    } catch (e) {
      setError(message(e));
    }
  }

  async function openFile(path: string) {
    try {
      setFile(path);
      setContent(await invoke<string>('code_read_file', { path, startLine: 1, lineCount: 200 }));
      setError('');
    } catch (e) {
      setError(message(e));
    }
  }

  async function search() {
    try {
      setSearchResult(await invoke<string>('code_search_files', { path: directory, query }));
      setError('');
    } catch (e) {
      setError(message(e));
    }
  }

  async function review(id: string, approve: boolean) {
    try {
      await invoke('code_review', { id, approve });
      refreshChanges();
      refreshEntries(directory);
      if (file) await openFile(file);
      setError('');
    } catch (e) {
      setError(message(e));
    }
  }

  async function undo(id: string) {
    try {
      await invoke('code_undo', { id });
      refreshChanges();
      refreshEntries(directory);
      if (file) await openFile(file);
      setError('');
    } catch (e) {
      setError(message(e));
    }
  }

  async function sendTask() {
    const prompt = draft.trim();
    if (!prompt || !model || busy) return;
    setBusy(true);
    let transcript: Turn[] = [...messages, { role: 'user', content: prompt, calls: [], toolId: '' }];
    setMessages(transcript);
    setDraft('');
    try {
      for (let round = 0; round < MAX_ROUNDS; round += 1) {
        const result = await callAPI<{ message: Turn }>('/agent/turn', {
          method: 'POST',
          headers: { 'X-Redchats-Local-Checks': '' },
          body: JSON.stringify({ model, messages: transcript }),
        });
        const reply = result.message;
        transcript = [...transcript, reply];
        setMessages(transcript);
        if (!reply.calls?.length) break;
        for (const call of reply.calls) {
          const outcome = await runTool(call);
          transcript = [
            ...transcript,
            { role: 'tool', content: outcome.text, toolId: call.id, failed: outcome.failed },
          ];
          setMessages(transcript);
        }
        refreshChanges();
      }
      setError('');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return {
    root,
    directory,
    setDirectory,
    entries,
    file,
    content,
    query,
    setQuery,
    searchResult,
    changes,
    models,
    model,
    setModel,
    messages,
    draft,
    setDraft,
    busy,
    error,
    openFolder,
    openFile,
    search,
    review,
    undo,
    sendTask,
    refreshEntries,
  };
}
