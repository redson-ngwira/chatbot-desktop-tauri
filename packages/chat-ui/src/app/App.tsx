import { removeAppMentions } from '../features/chat/composer/commands/appMentions';
import { useChatNavigation } from './navigation/useChatNavigation';
import LibraryScreen from './LibraryScreen';
import { usePlugins } from '../features/plugins/state';
import { usablePlugin } from '../features/plugins/connectionStatus';
import SelectedPlugins from '../features/plugins/SelectedPlugins';
import ComposerAppsMenu from '../features/chat/composer/ComposerAppsMenu';
import ComposerSkillsMenu from '../features/chat/composer/ComposerSkillsMenu';
import PluginActions from '../features/plugins/PluginActions';
import '../features/plugins/plugins.css';
import '../features/chat/work-side-chat.css';
import { useWorkspaceRoute } from './navigation/useWorkspaceRoute';
import { deviceSpeech, deviceVoice } from '../features/voice/device';
import SpeechPlayer from '../features/voice/SpeechPlayer';
import { stopPlayback } from '../features/voice/playback';
import { closeActiveVoice } from '../features/voice/session';
import { useVoiceOptions } from '../features/voice/useVoiceOptions';
import { authResultMessages } from '../features/auth/options';
import GoogleProfileSetup from '../features/auth/GoogleProfileSetup';
import DetailPanelHost from '../features/chat/details/DetailPanelHost';
import { dismissDetail } from '../features/chat/details/store';
import type { Kind } from '../features/library/types';
import { useLibraryActions } from '../features/library/useLibraryActions';
import { useSkills, type SkillSummary } from '../features/skills/state';
import SkillSelection from '../features/skills/SkillSelection';
import { skillDraftEvent, type SkillDraftReview } from '../features/skills/SkillDraftCard';
import { useProjects } from '../features/projects/state';
import { useProjectSync } from '../features/projects/useProjectSync';
import ProjectContextBanner from '../features/projects/ProjectContextBanner';
import ArchivedNotice from '../features/history/ArchivedNotice';
import { useHistorySync } from '../features/history/useHistorySync';
import { useConversationActions } from '../features/conversations/useConversationActions';
import { useSession } from '../features/auth/useSession';
import ConversationView from '../features/chat/ConversationView';
import { exportConversation } from '../features/chat/exportConversation';
import Findbar from '../features/chat/Findbar';
import WorkspaceDialogs from './WorkspaceDialogs';
import type { Dialog } from './WorkspaceDialogs';
import type { AccountDestination } from '../features/account/types';
import type { SettingsPage } from '../features/settings/types';
import type { HelpPage } from '../features/help/types';
import type { SearchHit } from '../features/search/useConversationSearch';
import { useChat } from '../features/chat/useChat';
import { useContextHandoff } from '../features/chat/useContextHandoff';
import { useWorkRun } from '../features/chat/useWorkRun';
import WorkRecovery from '../features/chat/submission/WorkRecovery';
import WorkRunStatus from '../features/chat/WorkRunStatus';
import { draftWorkFromReply } from '../features/chat/workHandoff';
import { hasServerFeature, isNativeClient } from '../shared/lib/client';
import { subscribeHostActions } from '../shared/lib/hostActions';
import Sidebar from '../features/conversations/Sidebar';
import ResponsiveNavigation, { navigationDrawerQuery } from '../features/conversations/ResponsiveNavigation';
import type { ConversationActionHandlers } from '../features/conversations/ConversationActionItems';
import { useConversationTitles } from '../features/conversations/useConversationTitles';
import { useConversationList } from '../features/conversations/useConversationList';
import { useTheme } from '../features/settings/useTheme';
import { useAccountPreferences } from '../features/settings/useAccountPreferences';
import Welcome from '../features/chat/Welcome';
import Topbar from './Topbar';
import EphemeralChat from '../features/chat/ephemeral/EphemeralChat';
import { useProjectSources, type ProjectSelection } from './work-composer/useProjectSources';
import WorkComposerOptions from './WorkComposerOptions';
import ModelPicker from './ModelPicker';
import { usePreferredModel } from '../features/models/usePreferredModel';
import { useBrowserSearchDraft } from './navigation/useBrowserSearchDraft';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, X } from 'lucide-react';
import { api, post, modelLabel } from '../shared/lib/api';
import { libraryAPI } from '../shared/graphql/library';
import { isCreationMode, type Message, type Session, type User, type CreationMode } from '../shared/types';
import Composer from '../features/chat/Composer';
import { usePresentationFollowUp } from '../features/chat/presentation/usePresentationFollowUp';
import GuestEntry from '../features/auth/GuestEntry';

const ScheduleWorkspace = lazy(() => import('../features/schedules/ScheduleWorkspace'));
const PluginsWorkspace = lazy(() => import('../features/plugins/PluginsWorkspace'));
const VoiceDock = lazy(() => import('../features/voice/VoiceDock'));
const WorkPlan = lazy(() => import('../features/chat/WorkPlan'));

const desktopStartingSession: Session = { user: null, models: [], configured: false, registration: false };

function App({
  visible = true,
  onModelChange,
}: { visible?: boolean; onModelChange?: (model: string) => void } = {}) {
  const route = useWorkspaceRoute();
  const { theme, setTheme } = useTheme();
  const [mode, setMode] = useState<CreationMode>('chat');
  const [reviewWorkPlan, setReviewWorkPlan] = useState(false);
  const [automaticWorkApps, setAutomaticWorkApps] = useState(false);
  const [sourceChoice, setSourceChoice] = useState<ProjectSelection>();
  const [linkedRun, setLinkedRun] = useState(() =>
    typeof location === 'undefined' ? '' : (new URLSearchParams(location.search).get('run') ?? ''),
  );
  const [workDraft, setWorkDraft] = useState(
    () =>
      typeof location !== 'undefined' &&
      new URLSearchParams(location.search).get('mode') === 'work',
  );
  const [webSearch, setWebSearch] = useState(false);
  const [searchHistory, setSearchHistory] = useState(true);
  const [disableMemory, setDisableMemory] = useState(false);
  const [selectedMessage, setSelectedMessage] = useState<Message | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [searchTarget, setSearchTarget] = useState<{ chat: string; message: string } | null>(null);
  const [findText, setFindText] = useState('');
  const [findIndex, setFindIndex] = useState(0);
  const [model, setModel] = useState('');
  const { session: accountSession, setSession, bootError, online, boot, refreshModels } = useSession(setModel);
  const desktop = isNativeClient();
  const openingSession = desktop && !accountSession;
  const session = accountSession ?? (desktop ? desktopStartingSession : null);
  const cloudAvailable = online && !openingSession;
  useEffect(() => onModelChange?.(model), [model, onModelChange]);
  const voiceOptions = useVoiceOptions(session?.user?.id);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const voiceOpenRef = useRef(false);
  const endVoice = useCallback(() => {
    voiceOpenRef.current = false;
    setVoiceOpen(false);
    void closeActiveVoice();
  }, []);
  const [projectID, setProjectID] = useState('');
  const [libraryKind, setLibraryKind] = useState<Kind>('all');
  const [projectsStart, setProjectsStart] = useState<string>();
  const [projectCreate, setProjectCreate] = useState(false);
  const skills = useSkills(session?.user?.id);
  const plugins = usePlugins(session?.user?.id);
  const [skillsPick, setSkillsPick] = useState(false);
  const [skillDraftReview, setSkillDraftReview] = useState<SkillDraftReview>();
  const projects = useProjects(session?.user?.id);
  const account = useAccountPreferences(session?.user?.id, setTheme);
  const [sidebar, setSidebar] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(() =>
    new URLSearchParams(location.search).has('settings') ? 'settings' : null,
  );
  const [settingsStart, setSettingsStart] = useState<SettingsPage | undefined>();
  const [helpStart, setHelpStart] = useState<HelpPage>('help');
  const [menu, setMenu] = useState<string | null>(null);
  const onSidebarChange = useCallback((open: boolean) => {
    setSidebar(open);
    if (!open) setMenu(null);
  }, []);
  const [toast, setToast] = useState('');
  const [away, setAway] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const notify = useCallback((message: string) => setToast(message), []);
  const {
    chats,
    setChats,
    hasMore,
    loadingMore,
    refreshChats,
    loadMore,
    clear: clearConversations,
  } = useConversationList(session?.user?.id, notify);
  const dialogReturnFocus = useRef<HTMLElement | null>(null);
  const onSearch = useCallback(() => {
    if (!session || !cloudAvailable) return;
    dialogReturnFocus.current = document.activeElement as HTMLElement | null;
    setDialog(session.user ? 'search' : 'auth');
  }, [session, cloudAvailable]);
  const closeDialog = useCallback(() => {
    setDialog(null);
    const previous = dialogReturnFocus.current;
    dialogReturnFocus.current = null;
    if (previous)
      requestAnimationFrame(() => {
        if (previous.isConnected) previous.focus();
      });
  }, []);
  const onNavigate = useCallback(() => {
    setReviewWorkPlan(false);
    setAutomaticWorkApps(false);
    setSourceChoice(undefined);
    route.leave();
    endVoice();
    setSearchHistory(true);
    dialogReturnFocus.current = null;
    setSidebar(false);
    setMenu(null);
    setAway(false);
    setSearchTarget(null);
    setFindOpen(false);
    setFindText('');
    setDialog(null);
  }, [endVoice, route.leave]);
  const onFollow = useCallback(() => {
    stick.current = true;
    setAway(false);
    setMenu(null);
  }, []);
  const onAuth = useCallback(() => {
    if (cloudAvailable && session && !session.user) setDialog('auth');
  }, [cloudAvailable, session]);
  const onSessionExpired = useCallback(async () => {
    const next = await boot();
    if (next && !next.user) notify('Your session expired. Sign in to continue.');
  }, [boot, notify]);
  const onSettings = useCallback(() => {
    dialogReturnFocus.current = document.activeElement as HTMLElement | null;
    setSettingsStart(undefined);
    setDialog('settings');
  }, []);

  const onAccountNavigate = useCallback(
    (destination: AccountDestination) => {
      if (!dialog) dialogReturnFocus.current = document.activeElement as HTMLElement | null;
      setMenu(null);
      if (destination === 'profile') {
        setDialog('profile');
        return;
      }
      if (['help', 'shortcuts', 'report', 'about'].includes(destination)) {
        setHelpStart(destination as HelpPage);
        setDialog('help');
        return;
      }
      setSettingsStart(destination as SettingsPage);
      setDialog('settings');
    },
    [dialog],
  );
  const {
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
    openChat: openConversation,
    newChat: startNewChat,
    send,
    branch,
    stop,
  } = useChat({
    onPluginSelection: plugins.restore,
    pluginIds: plugins.selected,
    disablePlugins: plugins.paused,
    selectedSkills: skills.selected,
    disableSkills: skills.automaticPaused,
    onSkills: skills.select,
    projectID,
    onProject: setProjectID,
    session,
    preferredModel: account.preferences.defaultModel,
    model,
    setModel,
    mode,
    webSearch,
    searchHistory,
    disableMemory,
    notify,
    refreshChats,
    onNavigate,
    onFollow,
    onAuth,
    onSessionExpired,
    onSettings,
  });
  const retryDraft = useRef({ draft, files });
  useEffect(() => {
    retryDraft.current = { draft, files };
  }, [draft, files]);
  useBrowserSearchDraft(setDraft);
  useEffect(() => {
    if (desktop || !accountSession) return;
    try {
      const value = sessionStorage.getItem('redchats:oauth-draft');
      if (!value) return;
      sessionStorage.removeItem('redchats:oauth-draft');
      const saved = JSON.parse(value) as { text: string; time: number };
      if (Date.now() - saved.time < 600000 && typeof saved.text === 'string') {
        setDraft((previous) => previous || saved.text);
      }
    } catch { /* Private browsing can disable session storage. */ }
  }, [accountSession, desktop, setDraft]);
  useEffect(() => {
    if (!session?.user || location.pathname !== '/' || !linkedRun) return;
    const controller = new AbortController();
    void api<{ conversationId: string }>(`/work/runs/${encodeURIComponent(linkedRun)}`, {
      signal: controller.signal,
    })
      .then(({ conversationId }) => {
        if (!controller.signal.aborted && conversationId && location.pathname === '/') {
          const params = new URLSearchParams({ mode: 'work', run: linkedRun });
          location.replace(`/c/${encodeURIComponent(conversationId)}?${params}`);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) notify('Could not open that Work run.');
      });
    return () => controller.abort();
  }, [session?.user?.id, linkedRun]);
  useEffect(() => {
    if (new URLSearchParams(location.search).get('schedule') !== 'draft') return;
    const url = new URL(location.href);
    url.searchParams.delete('schedule');
    history.replaceState(history.state, '', url.pathname + url.search);
    setDraft('Help me set up a recurring schedule. Ask what should happen and when it should run.');
  }, [setDraft]);
  useEffect(() => {
    if (!visible || !current?.id || loadingChat || !session?.user) return;
    const url = new URL(location.href);
    const retry = url.searchParams.get('retry');
    if (!retry) return;
    const controller = new AbortController();
    async function restore() {
      if (retryDraft.current.draft.trim() || retryDraft.current.files.length) {
        clearRetryLink();
        notify('Send or clear your current draft before restoring a task.');
        return;
      }
      const restored = await api<{
        conversationId: string;
        content: string;
        model: string;
        mode: string;
        fileIds: string[];
        attachmentOrder?: Array<{ id: string } | { name: string; content: string }>;
        projectSources: typeof sourceChoice;
        reviewPlan: boolean;
        requiresReview: boolean;
      }>(`/work/runs/${encodeURIComponent(retry ?? '')}/retry-draft`, {
        signal: controller.signal,
      });
      if (restored.conversationId !== current?.id) return;
      const order = restored.attachmentOrder ?? restored.fileIds.map((id) => ({ id }));
      const results = await Promise.allSettled(order.map(async (entry) => {
        if ('id' in entry) return (await libraryAPI.file(entry.id, 0, controller.signal)).file;
        return { name: entry.name, content: entry.content, mime: 'text/plain' };
      }));
      if (controller.signal.aborted) return;
      if (retryDraft.current.draft.trim() || retryDraft.current.files.length) {
        clearRetryLink();
        notify('Your current draft was kept. Clear it to restore the task.');
        return;
      }
      const available = results.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value] : [],
      );
      setFiles(available);
      setDraft(restored.content);
      setMode(isCreationMode(restored.mode) ? restored.mode : 'chat');
      if (session?.models.includes(restored.model)) setModel(restored.model);
      const original = restored.projectSources;
      setSourceChoice(original ? {
        projectId: original.projectId,
        fileIds: original.fileIds ?? [],
        includeInstructions: original.includeInstructions === true,
      } : undefined);
      setReviewWorkPlan(restored.reviewPlan);
      setAutomaticWorkApps(false);
      const notes = ['Review the restored task before running it again.'];
      if (available.length !== results.length)
        notes.push('Some original attachments are no longer available.');
      if (restored.requiresReview) notes.push('Review which apps and skills to use.');
      notify(notes.join(' '));
      clearRetryLink();
      requestAnimationFrame(() => window.dispatchEvent(new Event('chat:focus')));
    }
    function clearRetryLink() {
      const activeURL = new URL(location.href);
      if (activeURL.searchParams.get('retry') === retry) {
        activeURL.searchParams.delete('retry');
        history.replaceState(history.state, '', activeURL.pathname + activeURL.search + activeURL.hash);
      }
    }
    void restore().catch((err) => {
      if (!controller.signal.aborted) notify(err instanceof Error ? err.message : 'Could not restore the task.');
    });
    return () => controller.abort();
  }, [visible, current?.id, loadingChat, session?.user?.id]);
  const startChatDraft = useCallback(() => {
    setWorkDraft(false);
    startNewChat();
  }, [startNewChat]);
  const { openChat, newChat } = useChatNavigation({
    route,
    userId: session?.user?.id,
    currentId: current?.id,
    busy,
    openConversation,
    startNewChat: startChatDraft,
  });
  useEffect(
    () =>
      subscribeHostActions((action) => {
        if (action === 'new-chat') newChat();
        if (action === 'find') {
          if (messages.length && !route.active && !route.pluginsActive && route.schedules === null) {
            setFindOpen(true);
            setDialog(null);
          } else onSearch();
        }
        if (action === 'help' || action === 'shortcuts' || action === 'about' || action === 'report') onAccountNavigate(action);
        if (action === 'toggle-sidebar') {
          if (window.matchMedia(navigationDrawerQuery).matches) setSidebar((value) => !value);
          else setCollapsed((value) => !value);
        }
        if (action === 'settings') onSettings();
        if (action === 'back') history.back();
        if (action === 'forward') history.forward();
        if (action === 'previous-chat' || action === 'next-chat') {
          if (!chats.length) return;
          const index = chats.findIndex((chat) => chat.id === current?.id);
          const step = action === 'next-chat' ? 1 : -1;
          const target = chats[(index + step + chats.length) % chats.length];
          if (target) void openChat(target.id);
        }
      }),
    [chats, current?.id, newChat, onSettings, openChat, onAccountNavigate, onSearch,
      messages.length, route.active, route.pluginsActive, route.schedules],
  );
  const currentID = useRef(current?.id);
  currentID.current = current?.id;
  const activeLinkedRun = new URLSearchParams(location.search).get('run') === linkedRun ? linkedRun : '';
  const work = useWorkRun(
    current?.id ?? '',
    session?.user?.id ?? '',
    (chat) => {
      if (busy || loadingChat || currentID.current !== chat.conversation.id) return false;
      setCurrent(chat.conversation);
      setMessages(chat.messages);
      setChats(previous => previous.map(item =>
        item.id === chat.conversation.id ? chat.conversation : item));
      return true;
    },
    activeLinkedRun,
  );
  const recovery = work.submission.recovery;
  const draftSignature = (text: string, attachments: import("../shared/types").Attachment[]) =>
    JSON.stringify([current?.id ?? '', text, attachments.map(file => file.id ?? [file.name, file.mime, file.size, file.content])]);
  const displayRun = work.displayRun;
  const workMode = current ? !!(displayRun || work.run) : workDraft;
  const workProject = current ? current.projectId ?? '' : projectID;
  const sources = useProjectSources(session?.user?.id, workProject, workMode && !work.running, sourceChoice, setSourceChoice);
  const workBusy = work.pending || work.running;
  const contextHandoff = useContextHandoff({
    conversationId: session?.user ? current?.id : undefined,
    draft,
    blocked: busy || workBusy || work.checking || loadingChat,
    notify,
    openDraft: (next) => {
      const project = current?.projectId ?? projectID;
      route.navigate(() => {
        startNewChat();
        updateWorkDraftMode(workMode);
        setProjectID(project);
        setModel(model);
        setFiles(files);
        setDraft(next);
        notify('Review the continuation summary and add your next request.');
      });
    },
  });

  useEffect(() => {
    const restore = () => setLinkedRun(new URLSearchParams(location.search).get('run') ?? '');
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  function openWorkRun(conversationId: string, runId?: string) {
    if (busy || loadingChat || work.pending) {
      notify('Wait for the current request before opening another task.');
      return;
    }
    const ownConversation = current?.id === conversationId;
    if (!ownConversation && (draft.trim() || files.length)) {
      notify('Send or clear your current draft before opening another task.');
      return;
    }
    const show = () => {
      if (runId) {
        const url = new URL(location.href);
        url.searchParams.set('mode', 'work');
        url.searchParams.set('run', runId);
        history.replaceState(history.state, '', url.pathname + url.search + url.hash);
        setLinkedRun(runId);
        stick.current = false;
        requestAnimationFrame(() => {
          const heading = document.getElementById(`work-run-${runId}`);
          heading?.scrollIntoView({ block: 'center' });
          heading?.focus({ preventScroll: true });
        });
      }
    };
    if (ownConversation) {
      route.navigate(() => {
        route.leave();
        show();
      });
      return;
    }
    void openChat(conversationId, show);
  }

  useEffect(() => {
    if (!current || !work.run || location.pathname !== `/c/${current.id}`) return;
    const url = new URL(location.href);
    if (url.searchParams.get('mode') === 'work') return;
    url.searchParams.set('mode', 'work');
    history.replaceState(history.state, '', url.pathname + url.search);
  }, [current?.id, work.run?.id]);
  usePresentationFollowUp({
    conversationId: current?.id,
    blocked:
      workMode ||
      workBusy ||
      busy ||
      loadingChat ||
      work.checking ||
      !!dialog ||
      voiceOpen ||
      !!draft.trim() ||
      files.length > 0 ||
      !!current?.archived ||
      !session?.user ||
      !session?.configured,
    send,
  });
  function chooseWork(value: boolean) {
    if (current || loadingChat || workBusy) return;
    updateWorkDraftMode(value);
  }

  function updateWorkDraftMode(value: boolean) {
    if (!value || current) {
      setSourceChoice(undefined);
    }
    setReviewWorkPlan(false);
    setAutomaticWorkApps(false);
    setWorkDraft(value);
    setMode('chat');
    const url = new URL(location.href);
    if (value) url.searchParams.set('mode', 'work');
    else url.searchParams.delete('mode');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  }

  function openRecoveredTask() {
    if (!recovery?.run || work.pending || loadingChat || busy) return;
    const { run, attempt } = recovery;
    const submittedDraft = attempt.draft === draftSignature(draft, files);
    if (run.conversationId !== current?.id && (draft || files.length) && !submittedDraft) {
      notify('Your draft is still here. Send or clear it before opening a different task.');
      return;
    }
    if (current?.id === run.conversationId) {
      if (submittedDraft) {
        setDraft('');
        setFiles([]);
        setReviewWorkPlan(false);
        setAutomaticWorkApps(false);
        setSourceChoice(undefined);
      }
      work.submission.clear(attempt);
      work.refresh();
      openWorkRun(run.conversationId, run.id);
    } else {
      void openChat(run.conversationId, () => {
        work.submission.clear(attempt);
        setLinkedRun(run.id);
        const url = new URL(location.href);
        url.searchParams.set('mode', 'work');
        url.searchParams.set('run', run.id);
        history.replaceState(history.state, '', url.pathname + url.search + url.hash);
      });
    }
  }

  async function submitWork() {
    if (!session?.user || !session.configured || !model || loadingChat || busy || workBusy) return;
    if (sources.blocked) {
      notify('Review the project sources before starting Work.');
      return;
    }
    const content = draft.trim();
    if (!content && !files.length) return;
    if (!composerCanUseTools && !plugins.paused && plugins.selected.length) {
      notify('Remove the selected apps or choose a model with app support.');
      return;
    }
    if (mode === 'image') {
      if (!content || files.some((file) => !file.mime?.startsWith('image/'))) {
        notify('Describe the image and attach only image references.');
        return;
      }
      if ((!plugins.paused && plugins.selected.length) || skills.selected.some((skill) => !skill.automatic)) {
        notify('Switch back to Chat response and remove selected apps and skills first.');
        return;
      }
    }
    const automaticApps = mode !== 'image' && automaticWorkApps && !plugins.paused && composerCanUseTools;
    try {
      const submitted = draftSignature(draft, files);
      const next = await work.start({
        content,
        model,
        attachments: files,
        projectId: workProject,
        reviewPlan: reviewWorkPlan,
        mode: mode === 'chat' ? undefined : mode,
        projectSources: sources.selection,
        pluginIds: plugins.paused ? [] : plugins.selected,
        automaticApps,
        disableApps: plugins.paused || (!automaticApps && !plugins.selected.length),
        skillIds: skills.selected.filter((skill) => !skill.automatic).map((skill) => skill.id),
      }, submitted);
      if (!next || currentID.current !== current?.id) return;
      const accepted = work.submission.accepted();
      if (!accepted || draftSignature(retryDraft.current.draft, retryDraft.current.files) !== submitted) return;
      if (!current) {
        void openChat(next.conversationId, () => work.submission.clear(accepted));
        return;
      }
      work.submission.clear(accepted);
      setDraft('');
      setFiles([]);
      setReviewWorkPlan(false);
      setAutomaticWorkApps(false);
      setSourceChoice(undefined);
      setLinkedRun('');
      const url = new URL(location.href);
      if (url.searchParams.has('run')) {
        url.searchParams.delete('run');
        history.replaceState(history.state, '', url.pathname + url.search + url.hash);
      }
      onFollow();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Couldn’t start Work.');
    }
  }
  const { target, setTarget, title, setTitle, mutationBusy, pin, archive, mutate } =
    useConversationActions({
      current,
      setCurrent,
      setChats,
      newChat,
      notify,
      onClose: closeDialog,
    });
  const responseCompleted = messages.some((message) => message.role === 'assistant' && message.status === 'complete');
  useConversationTitles(session?.user?.id, chats, current, responseCompleted, setChats, setCurrent);
  useHistorySync({
    userID: session?.user?.id,
    current,
    setCurrent,
    refreshChats,
    onDeleted: newChat,
  });
  const onLibraryPicker = useCallback((kind: Kind = 'all') => {
    dialogReturnFocus.current = document.activeElement as HTMLElement | null;
    setLibraryKind(kind);
    setMenu(null);
    setDialog('library');
  }, []);
  const onLibrary = useCallback(
    (kind: Kind = 'all') =>
      route.navigate(() => {
        endVoice();
        setDialog(null);
        setMenu(null);
        setSidebar(false);
        route.openLibrary(kind);
      }),
    [route.navigate, route.openLibrary, endVoice],
  );
  const { onLibrarySource, onLibraryCreate, onLibraryAttach } = useLibraryActions({
    busy,
    loadingChat,
    files,
    setFiles,
    setDraft,
    newChat,
    setMode,
    openChat,
    closeDialog: () => {
      closeDialog();
      route.leave();
    },
    notify,
    onTarget: (chat, message) => setSearchTarget({ chat, message }),
    onHistory: (message) => {
      setSelectedMessage(message);
      setDialog('history');
    },
  });
  const onPlugins = useCallback(
    () =>
      route.navigate(() => {
        endVoice();
        setDialog(null);
        setMenu(null);
        setSidebar(false);
        route.openPlugins();
      }),
    [route.navigate, route.openPlugins, endVoice],
  );
  const onSchedules = (search?: string) =>
    route.navigate(() => {
      endVoice();
      setDialog(null);
      setMenu(null);
      setSidebar(false);
      route.openSchedules(search);
    });
  const usePlugin = (id: string, command?: string) => {
    plugins.select([id]);
    setMode('chat');
    route.leave();
    if (command) setDraft(command + draft);
    requestAnimationFrame(() =>
      document.querySelector<HTMLTextAreaElement>('.app > main:not([hidden]) textarea')?.focus(),
    );
  };
  const onSkills = useCallback((picking = false) => {
    dialogReturnFocus.current = document.activeElement as HTMLElement | null;
    setSkillsPick(picking);
    setSkillDraftReview(undefined);
    setMenu(null);
    setDialog('skills');
  }, []);
  useEffect(() => {
    if (!session?.user) return;
    const review = (event: Event) => {
      if (dialog) return;
      if (busy || workBusy) {
        notify('Finish the current response before opening this skill.');
        return;
      }
      dialogReturnFocus.current = document.activeElement as HTMLElement | null;
      setSkillDraftReview((event as CustomEvent<SkillDraftReview>).detail);
      setSkillsPick(false);
      setDialog('skills');
    };
    window.addEventListener(skillDraftEvent, review);
    return () => window.removeEventListener(skillDraftEvent, review);
  }, [session?.user, busy, workBusy, dialog, notify]);
  const onCreateSkillWithChat = () => {
    if (busy || workBusy) return;
    newChat();
    setWorkDraft(false);
    setMode('chat');
    setDraft(
      'Help me create a reusable skill. Ask what workflow I want to repeat and what the result should look like. Once we agree, use the skill draft tool if available, or draft it in a single fenced Markdown code block. Start with YAML front matter containing a lowercase hyphenated name and a description, then write the instructions. Let me review the draft before saving.',
    );
  };
  const onSkillChat = (skill: SkillSummary) => {
    if (busy) return;
    newChat();
    skills.select([skill]);
    setMode(
      skill.slug === 'word-documents' ? 'docx' : skill.slug === 'spreadsheets' ? 'xlsx' : 'chat',
    );
    if (skill.slug === 'skill-creator')
      setDraft('Help me create a reusable skill. Start by asking what I want it to do.');
  };
  const onProjects = useCallback((id?: string, creating = false) => {
    if (!dialogReturnFocus.current?.isConnected)
      dialogReturnFocus.current = document.activeElement as HTMLElement | null;
    setProjectsStart(id);
    setProjectCreate(creating);
    setMenu(null);
    setDialog('projects');
  }, []);
  useEffect(() => subscribeHostActions((action) => {
    if (action === 'new-project') {
      if (session?.user) route.navigate(() => onProjects(undefined, true));
      else onAuth();
    }
  }), [session?.user, route.navigate, onProjects, onAuth]);
  const onProjectChat = (id: string, input: { prompt: string; work: boolean }) => {
    if (busy || workBusy || loadingChat) return false;
    if (!session?.configured || !model) {
      notify('Choose an available model before starting a project conversation.');
      return false;
    }
    if (draft.trim() || files.length) {
      notify('Send or clear your current draft before starting a project conversation.');
      return false;
    }
    newChat();
    setModel(model);
    setProjectID(id);
    setWorkDraft(input.work);
    setMode('chat');
    setDraft(input.prompt);
    if (!input.work) {
      void send(false, {
        freshProject: id,
        content: input.prompt,
        mode: 'chat',
        attachments: [],
        skills: [],
        plugins: [],
        pluginsPaused: true,
      });
    }
    return true;
  };
  useProjectSync({
    userId: session?.user?.id,
    current,
    setCurrent,
    projectId: projectID,
    setProjectId: setProjectID,
    refreshChats,
  });
  useEffect(() => {
    setProjectID('');
    setSearchHistory(true);
  }, [session?.user?.id]);
  const chooseModel = usePreferredModel({
    session,
    account,
    hasConversation: !!current,
    busy,
    setModel,
  });
  const closeVoice = useCallback(() => {
    stop();
    setDialog(null);
  }, [stop]);
  useEffect(() => {
    if (dialog) endVoice();
  }, [dialog, endVoice]);
  useEffect(() => {
    stopPlayback();
    endVoice();
  }, [session?.user?.id, endVoice]);
  useEffect(() => {
    if (!session) return;
    const url = new URL(location.href);
    const result = url.searchParams.get('auth');
    if (!result) return;
    url.searchParams.delete('auth');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
    notify(authResultMessages[result] || 'Sign-in could not be completed.');
    if (result === 'verified') {
      setSettingsStart('security');
      setDialog('settings');
    } else if (result !== 'success' && !session.user) setDialog('auth');
  }, [notify, session]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 6000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (route.active || route.pluginsActive || route.schedules !== null || !stick.current) return;
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy, route.active, route.pluginsActive, route.schedules]);
  useEffect(() => {
    if (!visible) return;
    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      if (dialog || route.active || route.pluginsActive || route.schedules !== null) return;
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        onSearch();
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        newChat();
      }
      if (e.key === 'Escape') {
        setSidebar(false);
        setMenu(null);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [visible, newChat, dialog, onSearch, route.active, route.pluginsActive, route.schedules]);
  async function openSearchHit(hit: SearchHit) {
    if (busy) return;
    await openChat(hit.conversation.id);
    if (hit.messageId) setSearchTarget({ chat: hit.conversation.id, message: hit.messageId });
  }
  useEffect(() => {
    if (loadingChat || !searchTarget || current?.id !== searchTarget.chat) return;
    stick.current = false;
    const element = document.getElementById(`message-${searchTarget.message}`);
    if (element) {
      element.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  }, [searchTarget, current?.id, loadingChat, messages]);
  function onUser(user: User) {
    setSession((s) => (s ? { ...s, user } : s));
  }
  async function logout() {
    if (busy) return;
    await closeActiveVoice();
    endVoice();
    stopPlayback();
    try {
      await api('/auth/logout', post({}));
      setSession((s) => (s ? { ...s, user: null } : s));
      clearConversations();
      newChat();
      setDialog(null);
      notify('You’re signed out.');
    } catch (e) {
      notify((e as Error).message);
    }
  }
  function exportChat() {
    if (!current) return;
    exportConversation(current, messages);
    notify('Conversation exported.');
  }
  const empty = messages.length === 0 && !workBusy;
  const matches = useMemo(
    () =>
      findText.trim()
        ? messages.filter((m) => m.content.toLowerCase().includes(findText.trim().toLowerCase()))
        : [],
    [messages, findText],
  );
  useEffect(() => {
    if (!findOpen || !matches.length) return;
    const selected = matches[Math.min(findIndex, matches.length - 1)];
    stick.current = false;
    document
      .getElementById(`message-${selected.id}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [matches, findIndex, findOpen]);
  function jumpToMatch(index: number) {
    if (matches.length) setFindIndex((index + matches.length) % matches.length);
  }
  useEffect(() => {
    dismissDetail();
  }, [current?.id, session?.user?.id]);
  useEffect(() => {
    const show = () => {
      if (dialog === 'history') setDialog(null);
    };
    window.addEventListener('chat:open-details', show);
    return () => window.removeEventListener('chat:open-details', show);
  }, [dialog]);
  const conversationActions: ConversationActionHandlers = {
    onPin: (chat) => {
      setMenu(null);
      void pin(chat);
    },
    onArchive: (chat) => {
      setMenu(null);
      void archive(chat);
    },
    onMove: (chat) => {
      setTarget(chat);
      setDialog('move-project');
      setMenu(null);
    },
    onRename: (chat) => {
      setTarget(chat);
      setTitle(chat.title);
      setDialog('rename');
      setMenu(null);
    },
    onDelete: (chat) => {
      setTarget(chat);
      setDialog('delete');
      setMenu(null);
    },
  };
  const composerCanUseTools = session?.modelCatalog?.find((m) => m.id === model)?.tools !== false;
  const selectComposerSkill = (skill: import('../shared/types').SkillUse) => {
    if (skills.selected.some((selected) => selected.id === skill.id)) return true;
    if (skills.selected.length >= 3) {
      notify('Remove one selected skill before adding another.');
      return false;
    }
    skills.select([...skills.selected, skill]);
    return true;
  };
  const composerFeatures = {
    commandContext: {
      plugins: plugins.installed.filter(usablePlugin).map((p) => ({
        id: p.id,
        slug: p.manifest.slug,
        name: p.manifest.name,
        description: p.manifest.description,
        skills: p.manifest.skills,
      })),
      onPlugins,
      onSelectPlugin: (id: string) => {
        if (!composerCanUseTools) {
          notify('Select a model with tool support to use this plugin.');
          return false;
        }
        if (plugins.selected.includes(id)) {
          if (plugins.paused) plugins.pause(false);
          return true;
        }
        if (plugins.selected.length >= 3) {
          notify('Choose up to three plugins for a response.');
          return false;
        }
        plugins.select([...plugins.selected, id]);
        setMode('chat');
        return true;
      },
      skills: skills.items,
      selectedSkills: skills.selected,
      skillsLoading: skills.loading,
      skillsError: skills.error,
      onSelectSkill: selectComposerSkill,
      models: (session?.models ?? []).map((id) => {
        const info = session?.modelCatalog?.find((entry) => entry.id === id);
        return {
          id,
          label: info?.label && info.label !== id ? info.label : modelLabel(id),
          configured: info?.configured !== false,
          vision: info?.vision,
        };
      }),
      model,
      onModel: setModel,
      onProjects: () => (session?.user ? onProjects() : onAuth()),
      projects: session?.user
        ? projects.items.map((project) => ({ id: project.id, name: project.name }))
        : undefined,
      projectId: projectID,
      onProject: (id: string) => setProjectID(id),
      onSettings,
      canGenerateFiles: !!session?.capabilities?.fileGeneration,
    },
    appsMenu:
      session?.user && plugins.supported ? (
        <ComposerAppsMenu
          state={plugins}
          canUse={composerCanUseTools}
          workMode={workMode}
          automaticWorkApps={automaticWorkApps}
          onAutomaticWorkApps={setAutomaticWorkApps}
          onManage={onPlugins}
          onBundledSkill={(id, slug, name) => {
            plugins.select([...plugins.selected, id]);
            setDraft((current) => {
              const command = `/${slug}:${name} `;
              return current.startsWith(command) ? current : command + current;
            });
          }}
        />
      ) : null,
    skillsMenu: session?.user ? (
      <ComposerSkillsMenu
        state={skills}
        automaticSupported={!workMode && composerCanUseTools && hasServerFeature('skill-runtime')}
        onSelectSkill={selectComposerSkill}
        onManage={() => onSkills()}
      />
    ) : null,
    pluginsSlot: session?.user ? (
      <SelectedPlugins
        state={plugins}
        busy={busy || workBusy}
        onRemoveAutomatic={
          workMode && automaticWorkApps && !plugins.paused
            ? () => setAutomaticWorkApps(false)
            : undefined
        }
        onRemove={(slug) => setDraft((value) => removeAppMentions(value, slug))}
      />
    ) : null,
    onSkills: () => (session?.user ? onSkills(true) : onAuth()),
    onLibrary: () => (session?.user ? onLibraryPicker() : onAuth()),
    skillsSlot: <SkillSelection state={skills} disabled={busy || loadingChat} />,
    sendWithEnter: account.preferences.sendWithEnter,
    setDisableMemory,
    searchHistory,
    setSearchHistory,
    webSearch,
    disableMemory: disableMemory || !!projectID,
    memoryLocked: !!projectID,
    setWebSearch,
    canSearch:
      session?.modelCatalog?.find((m) => m.id === model)?.webSearch ??
      !!session?.capabilities?.webSearch,
    canPDF:
      hasServerFeature('pdf-text-input') ||
      (session?.modelCatalog?.find((item) => item.id === model)?.pdf ?? !!session?.capabilities?.pdf),
    canNativeAudio: !!session?.modelCatalog?.find((item) => item.id === model)?.audio,
    canVideo: !!session?.modelCatalog?.find((item) => item.id === model)?.video,
    maxImages: session?.modelCatalog?.find((item) => item.id === model)?.maxImages ?? 20,
    canVision:
      session?.modelCatalog?.find((item) => item.id === model)?.vision ??
      !!session?.capabilities?.images,
    canUpload: cloudAvailable && !!session?.user,
    onLogin: onAuth,
    mode,
    setMode,
    canImage: !!session?.capabilities?.imageGeneration,
    canTranscribe: voiceOptions.dictation,
    canVoice: cloudAvailable && !workMode && !workBusy && (voiceOptions.realtime || voiceOptions.standard || deviceVoice()),
    onVoice: () => {
      if (!session?.user) {
        onAuth();
        return;
      }
      voiceOpenRef.current = true;
      setVoiceOpen(true);
    },
    onDictate: () => setDialog('dictate' as const),
  };
  const voiceDock = (
    <Suspense
      fallback={
        <div className="voice-dock" role="status">
          Opening voice…
        </div>
      }
    >
      <VoiceDock
        conversation={current}
        model={model}
        projectId={projectID}
        disableMemory={disableMemory}
        onEnd={endVoice}
        onWork={(text) => {
          endVoice();
          newChat();
          setWorkDraft(true);
          setDraft(text);
          notify('Review the task in Work before starting it.');
          requestAnimationFrame(() => window.dispatchEvent(new Event('chat:focus')));
        }}
        onStopTurn={stop}
        onTurn={(text) =>
          send(false, { content: text, attachments: [], mode: 'chat', voice: true })
        }
        onConversation={(conversation) => {
          if (!voiceOpenRef.current) return;
          currentID.current = conversation.id;
          setCurrent(conversation);
          history.replaceState(null, '', `#${conversation.id}`);
          void refreshChats();
        }}
        onSaved={(conversation, saved) => {
          if (currentID.current !== conversation.id) return;
          setCurrent(conversation);
          setMessages((previous) => {
            const byID = new Map(previous.map((message) => [message.id, message]));
            saved.forEach((message) => byID.set(message.id, message));
            return [...byID.values()].sort((a, b) => a.createdAt - b.createdAt);
          });
          void refreshChats();
        }}
      />
    </Suspense>
  );
  const composer =
    !visible ? null : accountSession && !accountSession.user ? (
      <EphemeralChat mode="guest" initialDraft={draft} canSend={cloudAvailable} onLogin={onAuth} />
    ) : current?.archived ? (
      <ArchivedNotice key={current.id} id={current.id} />
    ) : (
      <>
        {projectID && !workMode && (
          <ProjectContextBanner
            name={projects.items.find((p) => p.id === projectID)?.name}
            busy={busy}
            onOpen={() => onProjects(projectID)}
            onLeave={!current ? newChat : undefined}
          />
        )}
        {recovery && !work.pending && (
          <WorkRecovery
            key={recovery.attempt.key}
            recovery={recovery}
            disabled={busy || loadingChat}
            onCheck={() => void work.submission.check(recovery.attempt)}
            onOpen={openRecoveredTask}
            onDismiss={() => work.submission.clear(recovery.attempt)}
          />
        )}
        <Composer
          {...composerFeatures}
          key={`${session?.user?.id ?? 'guest'}:${current?.id ?? 'new-chat'}`}
          messages={messages}
          draft={draft}
          setDraft={setDraft}
          files={files}
          setFiles={setFiles}
          busy={busy || workBusy}
          canSend={cloudAvailable && !work.checking && !sources.blocked &&
            (!workMode || !recovery || (recovery.state === 'missing' && !!recovery.attempt.body && !recovery.attempt.stopRequested))}
          workMode={workMode}
          submittingWork={work.pending}
          modelControl={
            workMode && (
              <ModelPicker
                session={session}
                model={model}
                disabled={busy || workBusy}
                onChange={(value) => void chooseModel(value)}
                onRefresh={refreshModels}
              />
            )
          }
          stopping={work.stopping || !!work.run?.cancelRequested && work.running}
          workControls={
            workMode && !work.running && (
              <WorkComposerOptions
                disabled={busy || workBusy}
                projectId={workProject}
                sources={sources}
                projects={current ? undefined : projects.items}
                onProject={(id) => {
                  if (id !== projectID) setSourceChoice(undefined);
                  setProjectID(id);
                }}
                onNewProject={() => onProjects(undefined, true)}
                files={files}
                onFile={onLibraryAttach}
                onLibrary={session?.user ? onLibraryPicker : undefined}
                reviewPlan={reviewWorkPlan}
                onReviewPlan={setReviewWorkPlan}
              />
            )
          }
          onSend={() => void (workMode ? submitWork() : send())}
          onStop={() => (workBusy ? void work.stop() : stop())}
          onError={notify}
        />
      </>
    );
  if (!session || (!desktop && !session.user && visible && !route.pluginsActive && !route.schedules)) {
    return (
      <GuestEntry
        ready={!!session && cloudAvailable}
        registration={!!session?.registration}
        draft={draft}
        setDraft={setDraft}
        auth={dialog === 'auth'}
        setAuth={(open) => setDialog(open ? 'auth' : null)}
        onSuccess={(user) => {
          onUser(user);
          setDialog(null);
        }}
        error={bootError}
        retry={() => void boot()}
      />
    );
  }

  const chatWork =
    visible && (work.pending || displayRun || ((workMode || activeLinkedRun) && work.error))
      ? {
          assistantId: work.pending ? undefined : displayRun?.assistantId,
          panel: (
            <WorkRunStatus
              key={displayRun?.id ?? 'submitting'}
              pending={work.pending}
              stopping={work.stopping}
              run={displayRun}
              focusRun={!!activeLinkedRun && activeLinkedRun === displayRun?.id}
              onApprovalChange={work.refresh}
              error={work.error}
            >
              {displayRun?.planPhase && (
                <div className="chat-work-plan">
                  <Suspense fallback={<p role="status">Loading plan…</p>}>
                    <WorkPlan key={displayRun.id} run={displayRun} onControl={work.refresh} />
                  </Suspense>
                </div>
              )}
            </WorkRunStatus>
          ),
        }
      : undefined;

  return (
    <div className={`app ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <DetailPanelHost
        hidden={!visible || !!dialog || route.active || route.pluginsActive || route.schedules !== null}
        onSuggest={current ? (file, suggestion) => {
          setDraft((draft) => {
            const location = `${suggestion.file}, line ${suggestion.line}`;
            const reference = JSON.stringify(suggestion.text);
            const next = `In ${location} (current line ${reference}), please ${suggestion.request}`;
            return draft.trim() ? `${draft}\n\n${next}` : next;
          });
          setFiles((files) => files.some((item) => item.id === file.id) ? files : [...files, file]);
          dismissDetail();
          requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus());
        } : undefined}
      />
      <ResponsiveNavigation open={visible && sidebar} dialogOpen={!!dialog} onOpenChange={onSidebarChange}>
        <Sidebar
          libraryActive={
            route.active ? (route.library.filters.kind === 'images' ? 'images' : 'all') : undefined
          }
          onLibrary={onLibrary}
          onSkills={() => onSkills()}
          onPlugins={onPlugins}
          pluginsActive={route.pluginsActive}
          schedulesActive={route.schedules !== null}
          onSchedules={() => onSchedules()}
          onOpenWorkRun={openWorkRun}
          projects={projects}
          onProjects={onProjects}
          onCreateProject={() => onProjects(undefined, true)}
          onMove={conversationActions.onMove}
          sidebar={sidebar}
          dialogOpen={!!dialog}
          busy={busy || voiceOpen}
          session={session}
          cloudAvailable={cloudAvailable}
          chats={chats}
          current={current}
          onSearch={onSearch}
          menu={menu}
          setMenu={setMenu}
          hasMore={hasMore}
          loadingMore={loadingMore}
          newChat={newChat}
          openChat={openChat}
          archive={conversationActions.onArchive}
          pin={conversationActions.onPin}
          loadMore={loadMore}
          logout={logout}
          onCollapse={() => {
            setCollapsed(true);
            setSidebar(false);
          }}
          onSettings={onSettings}
          onAccountNavigate={onAccountNavigate}
          onLogin={onAuth}
          onRename={conversationActions.onRename}
          onDelete={conversationActions.onDelete}
        />
      </ResponsiveNavigation>
      <main
        className={`main ${empty ? 'empty-main' : ''}`}
        hidden={route.active || route.pluginsActive || route.schedules !== null}
        inert={
          !!dialog || route.active || route.pluginsActive || route.schedules !== null
        }
      >
        <Topbar
          onRefreshModels={refreshModels}
          onSchedule={onSchedules}
          session={session}
          messages={messages}
          actions={conversationActions}
          onNewChat={newChat}
          model={model}
          setModel={(value) => void chooseModel(value)}
          busy={busy || voiceOpen || workBusy}
          current={current}
          projectId={projectID}
          empty={empty}
          workMode={workMode}
          showLocalModes={openingSession}
          onWorkMode={chooseWork}
          theme={theme}
          exportChat={exportChat}
          onFind={() => setFindOpen((v) => !v)}
          onOpenSidebar={() => {
            setCollapsed(false);
            setSidebar(true);
          }}
          onSettings={onSettings}
          onTheme={() =>
            (() => {
              const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
              setTheme(next);
              if (session?.user)
                void account
                  .save({ ...account.preferences, theme: next })
                  .catch((error) => notify(error.message));
            })()
          }
        />
        {desktop && (!cloudAvailable || bootError) && (
          <div className="desktop-connection" role="status">
            <span>{!online ? 'Offline. You can still write a draft or open Code.' :
              bootError ? 'Redchats couldn’t connect. Your workspace is still open.' :
                'Connecting to Redchats…'}</span>
            {bootError && online && <button type="button" onClick={() => void boot()}>Reconnect</button>}
          </div>
        )}
        {findOpen && !empty && (
          <Findbar
            text={findText}
            onText={(text) => {
              setFindText(text);
              setFindIndex(0);
            }}
            index={findIndex}
            count={matches.length}
            onJump={jumpToMatch}
            onClose={() => setFindOpen(false)}
          />
        )}
        <div className="work-conversation-layout">
          <div
            className={`workspace ${empty ? 'welcome-workspace' : ''}`}
            ref={scroller}
            onScroll={() => {
              const el = scroller.current!;
              const near = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
              stick.current = near;
              setAway(!near);
            }}
          >
            {loadingChat ? (
              <div className="loading-chat" role="status">
                <span className="sr-only">Loading conversation</span>
                <div className="conversation-placeholder" aria-hidden />
              </div>
            ) : empty ? (
              <Welcome
                name={session?.user?.name}
                workMode={(!!session.user || openingSession) && workMode}
                onImage={
                  !!session.user && !voiceOpen && composerFeatures.canImage
                    ? () => {
                        setMode('image');
                        setWebSearch(false);
                        window.dispatchEvent(new Event('chat:focus'));
                      }
                    : undefined
                }
                onSearch={
                  !!session.user && !voiceOpen && composerFeatures.canSearch
                    ? () => {
                        setMode('chat');
                        setWebSearch(true);
                        window.dispatchEvent(new Event('chat:focus'));
                      }
                    : undefined
                }
                onPrompt={(prompt) => {
                  setDraft(prompt);
                  window.dispatchEvent(new Event('chat:focus'));
                }}
              >
                {voiceOpen ? null : composer}
              </Welcome>
            ) : (
              <ConversationView
                conversationId={current?.id}
                messages={messages}
                readOnly={!!current?.archived}
                busy={busy || workBusy || work.checking}
                chatStreaming={busy}
                work={chatWork}
                trimmed={trimmed}
                handoffBusy={contextHandoff.loading}
                onContextHandoff={
                  session.user && current?.id && hasServerFeature('context-handoff')
                    ? contextHandoff.start
                    : undefined
                }
                canSpeak={!!session?.capabilities?.speech || deviceSpeech()}
                highlightedID={
                  findOpen
                    ? matches[Math.min(findIndex, matches.length - 1)]?.id
                    : searchTarget?.chat === current?.id
                      ? searchTarget?.message
                      : undefined
                }
                onRetry={workMode || work.checking ? undefined : () => void send(true)}
                onEdit={(message) => {
                  setSelectedMessage(message);
                  setDialog('edit');
                }}
                onHistory={(message) => {
                  setSelectedMessage(message);
                  setDialog('history');
                }}
                onFork={(message) => void branch(message).catch((e) => notify(e.message))}
                onWorkDraft={session.user && !workMode && !current?.archived ? (message) => {
                  if (busy || workBusy || loadingChat || work.checking) return;
                  const next = draftWorkFromReply(messages, message.id, draft, files);
                  if (!next) return;
                  const project = current?.projectId ?? projectID;
                  route.navigate(() => {
                    startNewChat();
                    updateWorkDraftMode(true);
                    setProjectID(project);
                    setModel(model);
                    setDraft(next.draft);
                    setFiles(next.files);
                    notify(next.skipped ? 'Review the Work draft. Some source files exceeded the attachment limit.' : 'Review the Work draft before starting it.');
                    requestAnimationFrame(() => window.dispatchEvent(new Event('chat:focus')));
                  });
                } : undefined}
                onContinue={
                  work.checking
                    ? undefined
                    : () => {
                        const content =
                          'Continue your previous response from where it stopped. Avoid repeating what you already wrote.';
                        if (workMode) {
                          setDraft(content);
                          requestAnimationFrame(() =>
                            window.dispatchEvent(new Event('chat:focus')),
                          );
                        } else {
                          void send(false, { content });
                        }
                      }
                }
              />
            )}
            <div ref={bottom}>
              {empty && chatWork?.panel}
              <PluginActions
                userId={session?.user?.id}
                conversationId={current?.id}
                busy={busy || workBusy}
                onUse={(action) => {
                  if (draft || files.length) {
                    notify('Send or clear your draft before using an app result.');
                    return;
                  }
                  if (!plugins.installed.some(
                    plugin => plugin.id === action.pluginId && usablePlugin(plugin)
                  )) {
                    notify('Reconnect the app before using this result.');
                    return;
                  }
                  plugins.select([action.pluginId]);
                  setMode('chat');
                  setDraft(
                    `Use read_app_action to check action ${action.id} and summarize the confirmed result.`,
                  );
                  requestAnimationFrame(() =>
                    document
                      .querySelector<HTMLTextAreaElement>('.app > main:not([hidden]) textarea')
                      ?.focus(),
                  );
                }}
              />
            </div>
          </div>
        </div>
        {streamError && (
          <div className="stream-error" role="alert">
            <span>{streamError}</span>
            <button
              className="icon-button"
              aria-label="Dismiss error"
              onClick={() => setStreamError('')}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {(!empty || voiceOpen) && (
          <div className="bottom-composer">
            {away && (
              <button
                className="jump-bottom"
                aria-label="Scroll to latest message"
                onClick={() => {
                  stick.current = true;
                  bottom.current?.scrollIntoView({ behavior: 'smooth' });
                }}
              >
                <ArrowDown size={17} />
              </button>
            )}
            {voiceOpen ? voiceDock : composer}
          </div>
        )}
      </main>
      <LibraryScreen
        route={route}
        session={session}
        busy={busy}
        dialogOpen={!!dialog}
        onCreate={onLibraryCreate}
        onSource={onLibrarySource}
        onAttach={onLibraryAttach}
        onProject={onProjects}
        onLogin={onAuth}
        onSidebar={() => {
          setCollapsed(false);
          setSidebar(true);
        }}
      />
      {route.schedules !== null && (
        <Suspense fallback={<p role="status">Loading schedules…</p>}>
          <ScheduleWorkspace
            key={`${session.user?.id ?? ''}:${route.schedules}`}
            session={session}
            projectId={new URLSearchParams(route.schedules).get('project') ?? ''}
            conversationId={new URLSearchParams(route.schedules).get('conversation') ?? ''}
            model={new URLSearchParams(route.schedules).get('model') || model}
            onLogin={onAuth}
            onSidebar={() => {
              setCollapsed(false);
              setSidebar(true);
            }}
            onOpenChat={openWorkRun}
          />
        </Suspense>
      )}
      {route.pluginsVisited && (
        <div
          className="plugins-screen-host"
          hidden={!route.pluginsActive}
          inert={!!dialog || !route.pluginsActive}
        >
          {session?.user ? (
            <Suspense
              fallback={
                <p className="plugins-empty" role="status">
                  Opening plugins…
                </p>
              }
            >
              <PluginsWorkspace
                key={session.user.id}
                state={plugins}
                busy={busy}
                onSidebar={() => {
                  setCollapsed(false);
                  setSidebar(true);
                }}
                onClose={route.leave}
                onSkills={() => onSkills()}
                onUse={usePlugin}
                skills={skills}
                skillsBusy={busy}
                userId={session.user.id}
                onSkillUse={(skill) => skills.select([skill])}
                onCreateWithChat={onCreateSkillWithChat}
              />
            </Suspense>
          ) : (
            <main className="plugins-empty">
              <h1>Plugins</h1>
              <p>Sign in to install workflows and connect your tools.</p>
              <button className="primary-button" onClick={onAuth}>
                Sign in
              </button>
              <button onClick={route.leave}>Back to chat</button>
            </main>
          )}
        </div>
      )}
      <SpeechPlayer />
      {session.user && (
        <GoogleProfileSetup key={session.user.id} userId={session.user.id}
          active={visible && !dialog} onSaved={onUser} />
      )}
      {toast && (
        <div className="toast" role="status">
          <span>{toast}</span>
          <button
            className="icon-button"
            aria-label="Dismiss notification"
            onClick={() => setToast('')}
          >
            <X size={15} />
          </button>
        </div>
      )}
      {visible && <WorkspaceDialogs
        libraryKind={libraryKind}
        onLibrary={onLibraryPicker}
        onLibrarySource={onLibrarySource}
        onLibraryCreate={onLibraryCreate}
        onLibraryAttach={onLibraryAttach}
        onProjectOpen={onProjects}
        skills={skills}
        skillsPick={skillsPick}
        skillDraftReview={skillDraftReview}
        onCreateSkillWithChat={onCreateSkillWithChat}
        onSkillChat={onSkillChat}
        projects={projects}
        projectsStart={projectsStart}
        projectCreate={projectCreate}
        onProjectChat={onProjectChat}
        settingsStart={settingsStart}
        helpStart={helpStart}
        onAccountNavigate={onAccountNavigate}
        onSearchOpen={openSearchHit}
        newChat={newChat}
        openChat={openChat}
        dialog={dialog}
        setDialog={setDialog}
        selectedMessage={selectedMessage}
        current={current}
        messages={messages}
        busy={busy}
        session={session}
        account={account}
        onDeleted={() => {
          setSession((value) => (value ? { ...value, user: null } : value));
          clearConversations();
          newChat();
          setDialog(null);
          notify('Your account has been deleted.');
        }}
        theme={theme}
        setTheme={setTheme}
        closeVoice={closeVoice}
        closeDialog={closeDialog}
        setDraft={setDraft}
        branch={branch}
        setMessages={setMessages}
        notify={notify}
        onUser={onUser}
        target={target}
        title={title}
        setTitle={setTitle}
        mutationBusy={mutationBusy}
        mutate={() => mutate(dialog === 'delete' ? 'delete' : 'rename')}
      />}
    </div>
  );
}
export default App;
