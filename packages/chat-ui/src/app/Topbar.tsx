import type { ConversationActionHandlers } from '../features/conversations/ConversationActionItems';
import { PanelLeftOpen, SquarePen, EyeOff } from 'lucide-react';
import type { Session, Conversation, Message } from '../shared/types';
import type { Theme } from '../features/settings/types';
import ShareConversation from '../features/conversations/ShareConversation';
import ModelPicker from './ModelPicker';
import ConversationMenu from './ConversationMenu';
import { isNativeClient } from '../shared/lib/client';
interface Props {
  savingModel?: boolean;
  onRefreshModels?: () => Promise<void>;
  session: Session | null;
  messages: Message[];
  actions: ConversationActionHandlers;
  onNewChat: () => void;
  model: string;
  setModel: (model: string) => void;
  busy: boolean;
  current: Conversation | null;
  projectId?: string;
  empty: boolean;
  workMode: boolean;
  showLocalModes?: boolean;
  onWorkMode: (value: boolean) => void;
  theme: Theme;
  exportChat: () => void;
  onFind: () => void;
  onOpenSidebar: () => void;
  onSettings: () => void;
  onTheme: () => void;
  onSchedule: (search: string) => void;
}
export default function Topbar({
  savingModel = false,
  onRefreshModels,
  session,
  messages,
  actions,
  onNewChat,
  model,
  setModel,
  busy,
  current,
  projectId,
  empty,
  workMode,
  showLocalModes = false,
  onWorkMode,
  theme,
  exportChat,
  onFind,
  onOpenSidebar,
  onSettings,
  onTheme,
  onSchedule,
}: Props) {
  const workParams = new URLSearchParams();
  if (current) workParams.set('conversation', current.id);
  if (projectId) workParams.set('project', projectId);
  if (model) workParams.set('model', model);
  const scheduleFromChat =
    session?.user && !workMode && current && !empty && !current.archived
      ? () => onSchedule(workParams.toString())
      : undefined;

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          className="icon-button sidebar-open-button"
          aria-label="Open sidebar"
          onClick={onOpenSidebar}
        >
          <PanelLeftOpen size={20} />
        </button>
        {session?.user && !current && !workMode && !isNativeClient() && (
          <a
            className="icon-button"
            href={`/temporary?model=${encodeURIComponent(model)}`}
            aria-label="Temporary chat"
            title="Temporary chat"
          >
            <EyeOff size={17} />
          </a>
        )}
        {!workMode && (
          <ModelPicker
            session={session}
            model={model}
            disabled={busy || savingModel}
            onChange={setModel}
            onRefresh={onRefreshModels}
          />
        )}
      </div>
      {(session?.user || showLocalModes) && !current && (
        <div className="chat-mode-switch" role="group" aria-label="Conversation mode">
          <button
            type="button"
            disabled={busy}
            aria-pressed={!workMode}
            onClick={() => onWorkMode(false)}
          >
            Chat
          </button>
          <button
            type="button"
            disabled={busy}
            aria-pressed={workMode}
            onClick={() => onWorkMode(true)}
          >
            Work
          </button>
        </div>
      )}
      <div className="topbar-right">
        <button
          className="icon-button mobile-new-chat"
          onClick={onNewChat}
          disabled={busy}
          aria-label="New conversation"
          title="New conversation"
        >
          <SquarePen size={19} />
        </button>
        <ConversationMenu
          empty={empty}
          current={current}
          actions={actions}
          busy={busy}
          dark={theme === 'dark'}
          configured={!!session?.configured}
          onFind={onFind}
          onExport={exportChat}
          onSettings={onSettings}
          onTheme={onTheme}
          onSchedule={scheduleFromChat}
        />
        {current && !empty && (
          <ShareConversation
            conversation={current}
            messages={messages}
            disabled={busy}
            onExport={exportChat}
          />
        )}
      </div>
    </header>
  );
}
