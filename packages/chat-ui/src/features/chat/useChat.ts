import { replaceChatLocation } from '../../shared/lib/chatLocation';
import { recordToolActivity } from './activityTrace';
import { detailStore, openDetail, type DetailFile } from './details/store';
import { canPreviewDocument } from '../library/filePresentation';
import { parseCommand } from './composer/commands/parser';
import { parseImageGeneration } from '../../shared/lib/imageGeneration';
import { flushPendingInteractions } from './presentation/pendingInteractions';
import { projectChanged } from '../projects/state';
import { clientFetch, hasServerFeature } from '../../shared/lib/client';
import { workspace } from '../../shared/graphql/workspace';
import { useCallback, useEffect, useRef, useState } from 'react';
import { APIError, post, readEvents } from '../../shared/lib/api';
import { defaultModel } from '../../shared/lib/models';
import type {
  Attachment,
  Chat,
  Conversation,
  CreationMode,
  Message,
  Session,
  StreamStart,
  SkillUse,
} from '../../shared/types';
interface Options {
  pluginIds?: string[];
  disablePlugins?: boolean;
  onPluginSelection?: (ids: string[], paused: boolean) => void;
  selectedSkills: SkillUse[];
  onSkills: (skills: SkillUse[]) => void;
  projectID?: string;
  onProject: (id: string) => void;
  preferredModel?: string;
  session: Session | null;
  model: string;
  setModel: (value: string) => void;
  mode: CreationMode;
  webSearch: boolean;
  searchHistory?: boolean;
  disableMemory: boolean;
  disableSkills?: boolean;
  notify: (message: string) => void;
  refreshChats: () => Promise<void>;
  onNavigate: () => void;
  onFollow: () => void;
  onAuth: () => void;
  onSessionExpired: () => Promise<void>;
  onSettings: () => void;
}
export function useChat({
  selectedSkills,
  pluginIds = [],
  disablePlugins = false,
  onPluginSelection,
  onSkills,
  projectID,
  onProject,
  preferredModel,
  session,
  model,
  setModel,
  mode,
  webSearch,
  searchHistory = false,
  disableMemory,
  disableSkills = false,
  notify,
  refreshChats,
  onNavigate,
  onFollow,
  onAuth,
  onSessionExpired,
  onSettings,
}: Options) {
  const [current, setCurrent] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [streamError, setStreamError] = useState('');
  const [trimmed, setTrimmed] = useState(false);
  const stream = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const currentRef = useRef<Conversation | null>(null);
  const loadSequence = useRef(0);
  const loading = useRef<{id: string; controller: AbortController; result: Promise<Chat>} | null>(null);
  useEffect(() => () => {
    ++loadSequence.current;
    loading.current?.controller.abort();
    loading.current = null;
  }, [session?.user?.id]);
  currentRef.current = current;
  const openChat = useCallback(
    async (id: string, onLoaded?: (chat: Chat) => void) => {
      if (busyRef.current) return;
      const sequence = ++loadSequence.current;
      setLoadingChat(true);
      setStreamError('');
      onNavigate();
      try {
        if (loading.current?.id !== id) {
          loading.current?.controller.abort();
          const controller = new AbortController();
          loading.current = { id, controller, result: workspace.conversation(id, controller.signal) };
        }
        const chat = await loading.current.result;
        if (sequence !== loadSequence.current) return;
        // A visit is an explicit mutation, never a side effect of a GraphQL read.
        void workspace.recordOpened(id).catch(() => {
          /* Opening a chat still works if visit tracking fails. */
        });
        setCurrent(chat.conversation);
        onProject(chat.conversation.projectId ?? '');
        onSkills(
          [...chat.messages].reverse().find((m) => m.role === 'assistant')?.meta?.skills ?? [],
        );
        setMessages(
          chat.messages.map((m) => (m.status === 'streaming' ? { ...m, status: 'stopped' } : m)),
        );
        setModel(chat.conversation.model);
        const pluginMeta = [...chat.messages].reverse().find((m) => m.role === 'assistant')?.meta;
        onPluginSelection?.(pluginMeta?.pluginIds ?? [], pluginMeta?.pluginsPaused ?? false);
        setDraft('');
        setFiles([]);
        setTrimmed(!!pluginMeta?.contextTrimmed);
        replaceChatLocation(id);
        onFollow();
        onLoaded?.(chat);
      } catch (e) {
        if (sequence === loadSequence.current && (e as Error).name !== 'AbortError')
          notify((e as Error).message);
      } finally {
        if (sequence === loadSequence.current) {
          loading.current = null;
          setLoadingChat(false);
        }
      }
    },
    [notify, setModel, onNavigate, onFollow, onProject, onSkills, onPluginSelection],
  );
  const newChat = useCallback(() => {
    if (busyRef.current) return;
    ++loadSequence.current;
    loading.current?.controller.abort();
    loading.current = null;
    setLoadingChat(false);
    setCurrent(null);
    onProject('');
    onSkills([]);
    setMessages([]);
    setDraft('');
    setFiles([]);
    setStreamError('');
    setTrimmed(false);
    onNavigate();
    setModel(defaultModel(session, preferredModel));
    replaceChatLocation();
    setTimeout(() => window.dispatchEvent(new Event('chat:focus')), 30);
  }, [session, preferredModel, setModel, onNavigate, onProject, onSkills]);
  useEffect(() => () => stream.current?.abort(), []);
  async function send(
    retry = false,
    options: {
      chat?: Conversation;
      freshProject?: string;
      content?: string;
      model?: string;
      attachments?: Attachment[];
      mode?: CreationMode;
      voice?: boolean;
      skills?: SkillUse[];
      plugins?: string[];
      pluginsPaused?: boolean;
    } = {},
  ) {
    if (!options.freshProject && (options.chat ?? currentRef.current)?.archived) {
      notify('Restore this archived conversation before sending another message.');
      return;
    }
    const outgoing = options.content ?? draft;
    if (!retry && !options.voice && parseCommand(outgoing) && !hasServerFeature('slash-commands')) {
      notify(
        'Direct skill commands need the updated API. Choose the skill from the / menu and send your request without the prefix.',
      );
      return;
    }
    const outgoingFiles = options.attachments ?? files;
    const outgoingMode = options.mode ?? (retry ? messages.at(-1)?.meta?.mode || 'chat' : mode);
    if (outgoingMode === 'image' && pluginIds.length) {
      notify('Remove selected plugins before generating an image.');
      return;
    }
    if (outgoingMode === 'image' && (options.skills ?? selectedSkills).length) {
      notify(
        'Remove selected skills before generating an image. Skills apply to chat and document responses.',
      );
      return;
    }
    let completed: Message | undefined;
    const chosenModel = options.model ?? model;
    if (busyRef.current || loadingChat || (!retry && !outgoing.trim() && !outgoingFiles.length))
      return;
    if (!session) return;
    if (!session.user) {
      onAuth();
      return;
    }
    if (!session.configured) {
      onSettings();
      return;
    }
    const canSearch =
      session.modelCatalog?.find((item) => item.id === chosenModel)?.webSearch ??
      Boolean(session.capabilities?.webSearch);
    if (new TextEncoder().encode(outgoing).length > 32000) {
      notify('Keep your message under 32 KB.');
      return;
    }
    busyRef.current = true;
    if (!(await flushPendingInteractions())) {
      busyRef.current = false;
      notify(
        'Save your pending interactions or reopen the conversation before sending a follow-up.',
      );
      return;
    }
    setBusy(true);
    setStreamError('');
    onFollow();
    const controller = new AbortController();
    stream.current = controller;
    let chat = options.freshProject ? null : (options.chat ?? currentRef.current);
    const targetProject = options.freshProject ?? projectID;
    let assistantId = '';
    const pendingID = `pending-${crypto.randomUUID()}`;
    const pendingIDs = new Set([pendingID + '-user', pendingID + '-assistant']);
    let accumulated = '';
    let frame: number | undefined;
    const cancelFrame = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
    };
    const flush = () => {
      frame = undefined;
      if (!assistantId || completed) return;
      const content = accumulated;
      const id = assistantId;
      setMessages(list => {
        const index = list.findIndex(message => message.id === id);
        if (index < 0 || list[index].content === content) return list;
        const next = list.slice();
        next[index] = { ...list[index], content };
        return next;
      });
    };
    try {
      if (!retry) {
        const now = Date.now();
        setMessages((previous) => [
          ...previous,
          {
            id: pendingID + '-user',
            role: 'user',
            content: outgoing,
            attachments: outgoingFiles,
            status: 'complete',
            model: chosenModel,
            createdAt: now,
          },
          {
            id: pendingID + '-assistant',
            role: 'assistant',
            content: '',
            attachments: [],
            status: 'streaming',
            model: chosenModel,
            createdAt: now + 1,
            meta: { mode: outgoingMode },
          },
        ]);
      }
      if (!chat) {
        chat = await workspace.create(chosenModel, controller.signal, targetProject);
        setCurrent(chat);
        replaceChatLocation(chat.id);
      }
      const response = await clientFetch(`/api/conversations/${chat.id}/messages`, {
        ...post({
          content: retry ? '' : outgoing,
          model: chosenModel,
          attachments: retry ? [] : outgoingFiles,
          mode: outgoingMode,
          retry,
          voice: !!options.voice,
          disableMemory: disableMemory || !!targetProject,
          ...(hasServerFeature('skill-runtime') ? { disableSkills } : {}),
          ...(hasServerFeature('plugins')
            ? {
                pluginIds: options.voice
                  ? []
                  : (options.plugins ??
                    (retry ? messages.at(-1)?.meta?.pluginIds : undefined) ??
                    pluginIds),
                disablePlugins:
                  !!options.voice ||
                  (options.pluginsPaused ??
                    (retry ? messages.at(-1)?.meta?.pluginsPaused : undefined) ??
                    disablePlugins),
              }
            : {}),
          searchHistory: searchHistory && !disableMemory && !targetProject,
          ...(hasServerFeature('image-discovery')
            ? {
                imageSearch:
                  outgoingMode === 'chat' &&
                  !options.voice &&
                  session.modelCatalog?.find((item) => item.id === chosenModel)?.tools !== false,
              }
            : {}),
          renderUI:
            outgoingMode === 'chat' &&
            !options.voice &&
            session.modelCatalog?.find((m) => m.id === chosenModel)?.tools !== false,
          skillIds: (options.skills ?? selectedSkills).map((s) => s.id),
          webSearch: !options.freshProject && outgoingMode !== 'image' && canSearch && webSearch,
        }),
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        signal: controller.signal,
      });
      if (!response.ok) {
        const body = await response
          .json()
          .catch(() => ({ error: 'The server could not start a response. Try again shortly.' }));
        if (body.code === 'context_limit') setTrimmed(true);
        throw new APIError(body.error || 'Could not start the response.', response.status);
      }
      await readEvents(response, (event, payload) => {
        if (event === 'start') {
          const data = payload as StreamStart;
          assistantId = data.assistant.id;
          if (!retry && parseCommand(outgoing))
            onSkills((data.assistant.meta?.skills ?? []).filter((skill) => !skill.automatic));
          setCurrent(data.conversation);
          setTrimmed(data.contextTrimmed);
          setMessages((list) => {
            const saved = list.filter((message) => !pendingIDs.has(message.id));
            const base = retry && saved.at(-1)?.role === 'assistant' ? saved.slice(0, -1) : saved;
            return [...base, ...(data.user ? [data.user] : []), data.assistant];
          });
          if (!retry) {
            setDraft('');
            setFiles([]);
          }
        }
        if (event === 'conversation') {
          const value = payload as Conversation;
          setCurrent((previous) => (previous?.id === value.id ? value : previous));
        }
        if (event === 'images' && Array.isArray(payload)) {
          setMessages((list) =>
            list.map((message) =>
              message.id === assistantId
                ? {
                    ...message,
                    meta: {
                      ...message.meta,
                      images: payload as NonNullable<Message['meta']>['images'],
                    },
                  }
                : message,
            ),
          );
        }
        if (event === 'image_generation') {
          const imageGeneration = parseImageGeneration(payload);
          setMessages((list) =>
            list.map((m) =>
              m.id === assistantId ? { ...m, meta: { ...m.meta, imageGeneration } } : m,
            ),
          );
        }
        if (event === 'activity') {
          const activity = payload as {
            searchStatus?: string;
            searchQuery?: string;
            searchProvider?: string;
            toolName?: string;
            toolStatus?: string;
            code?: string;
            language?: string;
          };
          setMessages((list) =>
            list.map((m) =>
              m.id === assistantId ? { ...m, meta: {
                ...m.meta,
                ...activity,
                liveActivity: recordToolActivity(m.meta?.liveActivity, activity.toolName, activity.toolStatus, activity),
              } } : m,
            ),
          );
        }
        if (event === 'delta') {
          const first = !accumulated;
          accumulated += (payload as { text: string }).text;
          if (first) flush();
          else if (frame === undefined) frame = requestAnimationFrame(flush);
        }
        if (event === 'error') {
          const failure = payload as { error: string; code?: string };
          setStreamError(failure.error);
          if (failure.code === 'context_limit') setTrimmed(true);
        }
        if (event === 'done') {
          cancelFrame();
          const message = payload as Message;
          completed = message;
          setMessages((list) => list.map((m) => (m.id === message.id ? message : m)));
          if (message.status === 'complete' && !detailStore.snapshot() &&
              window.matchMedia('(min-width: 1101px)').matches) {
            const files = (message.attachments ?? []).filter((file): file is DetailFile =>
              !!file.id && canPreviewDocument(file),
            );
            const website = files.find((file) => file.mime === 'application/zip' || /\.html?$/i.test(file.name));
            if (website) openDetail({ kind: 'document', file: website, files });
          }
        }
      });
    } catch (e) {
      if (!assistantId)
        setMessages((list) => list.filter((message) => !pendingIDs.has(message.id)));
      cancelFrame();
      flush();
      const error = e as Error;
      if (error.name === 'AbortError') {
        setMessages((list) =>
          list.map((m) =>
            m.id === assistantId ? { ...m, content: accumulated, status: 'stopped' } : m,
          ),
        );
      } else {
        setStreamError(error.message || 'The connection failed. Please try again.');
        setMessages((list) =>
          list.map((m) =>
            m.id === assistantId ? { ...m, content: accumulated, status: 'error' } : m,
          ),
        );
        if (e instanceof APIError && e.status === 401) void onSessionExpired();
      }
    } finally {
      cancelFrame();
      stream.current = null;
      busyRef.current = false;
      setBusy(false);
      void refreshChats();
      if (session?.user && chat?.projectId)
        projectChanged({ userId: session.user.id, projectId: chat.projectId });
    }
    return completed;
  }
  async function branch(message: Message, content?: string) {
    if (busyRef.current || !current) return;
    const sourceIndex = messages.findIndex((item) => item.id === message.id);
    const branchSkills = (
      message.role === 'assistant'
        ? (message.meta?.skills ?? [])
        : (messages[sourceIndex + 1]?.meta?.skills ?? selectedSkills)
    ).filter((skill) => !skill.automatic);
    const branchMeta =
      message.role === 'assistant' ? message.meta : messages[sourceIndex + 1]?.meta;
    const branchPlugins = branchMeta?.pluginIds ?? pluginIds;
    const branchPaused = branchMeta?.pluginsPaused ?? disablePlugins;
    const chat = await workspace.fork(current.id, message.id, content);
    onSkills(branchSkills);
    onPluginSelection?.(branchPlugins, branchPaused);
    setCurrent(chat.conversation);
    onProject(chat.conversation.projectId ?? '');
    currentRef.current = chat.conversation;
    setMessages(chat.messages);
    setModel(chat.conversation.model);
    setDraft('');
    setFiles([]);
    setStreamError('');
    onNavigate();
    replaceChatLocation(chat.conversation.id);
    onFollow();
    void refreshChats();
    if (session?.user && chat.conversation.projectId)
      projectChanged({ userId: session.user.id, projectId: chat.conversation.projectId });
    if (content !== undefined)
      await send(true, {
        chat: chat.conversation,
        model: chat.conversation.model,
        skills: branchSkills,
        plugins: branchPlugins,
        pluginsPaused: branchPaused,
      });
    else {
      notify('New branch created. Your original conversation is saved.');
      window.dispatchEvent(new Event('chat:focus'));
    }
  }
  const stop = useCallback(() => stream.current?.abort(), []);
  return {
    current,
    setCurrent,
    messages,
    setMessages,
    draft,
    setDraft,
    files,
    setFiles,
    busy,
    loadingChat,
    streamError,
    setStreamError,
    trimmed,
    openChat,
    newChat,
    send,
    branch,
    stop,
  };
}
