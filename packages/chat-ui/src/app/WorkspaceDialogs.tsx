import { lazy, Suspense } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { Check, LoaderCircle } from 'lucide-react';
import Modal from '../shared/ui/Modal';
import type { Attachment, Conversation, Message, Session, User } from '../shared/types';
import type { AccountDestination } from '../features/account/types';
import type { HelpPage } from '../features/help/types';
import type { SettingsPage } from '../features/settings/types';
import type { Theme } from '../features/settings/types';
import type { PreferencesState } from '../features/settings/types';
import type { SearchHit } from '../features/search/useConversationSearch';
import type { useChat } from '../features/chat/useChat';
import type { ProjectsState } from '../features/projects/state';
import type { SkillsState, SkillSummary } from '../features/skills/state';
import type { SkillDraftReview } from '../features/skills/SkillDraftCard';
import type { Kind, LibrarySource } from '../features/library/types';
const LibraryWorkspace = lazy(() => import('../features/library/LibraryWorkspace'));
const SkillsWorkspace = lazy(() => import('../features/skills/SkillsWorkspace'));
const ProjectsWorkspace = lazy(() => import('../features/projects/ProjectsWorkspace'));
const MoveToProject = lazy(() => import('../features/projects/MoveToProject'));
const ProfileDialog = lazy(() => import('../features/account/ProfileDialog'));
const HelpDialog = lazy(() => import('../features/help/HelpDialog'));
const SearchDialog = lazy(() => import('../features/search/SearchDialog'));
const Auth = lazy(() => import('../features/auth/Auth'));
const Settings = lazy(() => import('../features/settings/Settings'));
const ResponseHistory = lazy(() => import('../features/chat/ResponseHistory'));
const EditPrompt = lazy(() => import('../features/chat/EditPrompt'));
const Dictation = lazy(() => import('../features/voice/Dictation'));
export type Dialog =
  | 'library'
  | 'skills'
  | 'plugin-picker'
  | 'projects'
  | 'move-project'
  | 'profile'
  | 'help'
  | 'search'
  | 'auth'
  | 'settings'
  | 'rename'
  | 'delete'
  | 'history'
  | 'edit'
  | 'dictate'
  | null;
interface Props {
  libraryKind: Kind;
  onLibrary: (kind?: Kind) => void;
  onLibrarySource: (source: LibrarySource) => void;
  onLibraryCreate: (mode: import('../shared/types').CreationMode) => void;
  onLibraryAttach: (file: Attachment) => void;
  onProjectOpen: (id: string) => void;
  skills: SkillsState;
  skillsPick: boolean;
  skillDraftReview?: SkillDraftReview;
  onCreateSkillWithChat: () => void;
  onSkillChat: (skill: SkillSummary) => void;
  projects: ProjectsState;
  projectsStart?: string;
  projectCreate: boolean;
  onProjectChat: (
    id: string,
    input: import('../features/projects/ProjectComposer').ProjectStart,
  ) => boolean;
  settingsStart?: SettingsPage;
  helpStart: HelpPage;
  onAccountNavigate: (destination: AccountDestination) => void;
  onSearchOpen: (hit: SearchHit) => Promise<void>;
  newChat: () => void;
  openChat: (id: string) => Promise<void>;
  account: PreferencesState;
  onDeleted: () => void;
  dialog: Dialog;
  setDialog: (dialog: Dialog) => void;
  selectedMessage: Message | null;
  current: Conversation | null;
  messages: Message[];
  busy: boolean;
  session: Session | null;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  closeVoice: () => void;
  closeDialog: () => void;
  setDraft: Dispatch<SetStateAction<string>>;
  branch: ReturnType<typeof useChat>['branch'];
  setMessages: Dispatch<SetStateAction<Message[]>>;
  notify: (text: string) => void;
  onUser: (user: User) => void;
  target: Conversation | null;
  title: string;
  setTitle: (title: string) => void;
  mutationBusy: boolean;
  mutate: () => Promise<void>;
}
export default function WorkspaceDialogs({
  libraryKind,
  onLibrary,
  onLibrarySource,
  onLibraryCreate,
  onLibraryAttach,
  onProjectOpen,
  skills,
  skillsPick,
  skillDraftReview,
  onCreateSkillWithChat,
  onSkillChat,
  projects,
  projectsStart,
  projectCreate,
  onProjectChat,
  settingsStart,
  helpStart,
  onAccountNavigate,
  onSearchOpen,
  newChat,
  openChat,
  account,
  onDeleted,
  dialog,
  setDialog,
  selectedMessage,
  current,
  messages,
  busy,
  session,
  theme,
  setTheme,
  closeVoice,
  closeDialog,
  setDraft,
  branch,
  setMessages,
  notify,
  onUser,
  target,
  title,
  setTitle,
  mutationBusy,
  mutate,
}: Props) {
  return (
    <>
      <Suspense
        fallback={
          <div className="modal-backdrop">
            <LoaderCircle className="spin" aria-label="Loading dialog" />
          </div>
        }
      >
        {dialog === 'library' && session?.user && (
          <LibraryWorkspace
            key={session.user.id}
            userId={session.user.id}
            busy={busy}
            initialKind={libraryKind}
            onClose={closeDialog}
            onCreate={onLibraryCreate}
            onSource={onLibrarySource}
            onProject={onProjectOpen}
            onAttach={onLibraryAttach}
            canImage={!!session.capabilities?.imageGeneration}
          />
        )}
        {dialog === 'skills' && session?.user && (
          <SkillsWorkspace
            key={session.user.id}
            state={skills}
            userId={session.user.id}
            busy={busy}
            picking={skillsPick}
            onClose={closeDialog}
            onUse={onSkillChat}
            onCreateWithChat={onCreateSkillWithChat}
            initialReview={skillDraftReview}
          />
        )}
        {dialog === 'projects' && session?.user && (
          <ProjectsWorkspace
            key={session.user.id}
            state={projects}
            initialId={projectsStart}
            startCreating={projectCreate}
            userId={session.user.id}
            busy={busy}
            onClose={closeDialog}
            onNew={onProjectChat}
            onOpen={openChat}
          />
        )}
        {dialog === 'move-project' && session?.user && target && (
          <MoveToProject
            key={target.id}
            conversation={target}
            state={projects}
            userId={session.user.id}
            busy={busy}
            onClose={closeDialog}
          />
        )}
        {dialog === 'profile' && session?.user && (
          <ProfileDialog
            user={session.user}
            onUser={onUser}
            onClose={closeDialog}
            onAccount={() => onAccountNavigate('account')}
          />
        )}
        {dialog === 'help' && session && (
          <HelpDialog
            key={helpStart}
            initialPage={helpStart}
            session={session}
            sendWithEnter={account.preferences.sendWithEnter}
            onNavigate={onAccountNavigate}
            onClose={closeDialog}
          />
        )}
        {dialog === 'search' && session?.user && (
          <SearchDialog
            onClose={closeDialog}
            onOpen={(hit) => void onSearchOpen(hit)}
            onNew={newChat}
            busy={busy}
          />
        )}
        {dialog === 'dictate' && (
          <Dictation
            onClose={closeVoice}
            onText={(text) => setDraft((previous) => [previous, text].filter(Boolean).join('\n\n'))}
          />
        )}
        {dialog === 'edit' && selectedMessage && (
          <EditPrompt
            message={selectedMessage}
            onClose={closeDialog}
            onSave={(text) => branch(selectedMessage, text)}
          />
        )}
        {dialog === 'history' && selectedMessage && current && (
          <ResponseHistory
            chatId={current.id}
            message={selectedMessage}
            canRestore={selectedMessage.id === messages.at(-1)?.id && !busy && !current.archived}
            onClose={closeDialog}
            onRestore={(message) => {
              setMessages((list) => list.map((m) => (m.id === message.id ? message : m)));
              notify('Previous response restored.');
            }}
          />
        )}
        {dialog === 'auth' && session && !session.user && (
          <Auth
            registration={session.registration}
            onClose={closeDialog}
            onSuccess={(user) => {
              onUser(user);
              setDialog(null);
              notify('You’re in. Your space is ready.');
            }}
          />
        )}
        {dialog === 'settings' && session && (
          <Settings
            busy={busy}
            onOpenLibrary={() => onLibrary()}
            onOpenConversation={openChat}
            initialPage={settingsStart}
            account={account}
            onDeleted={onDeleted}
            session={session}
            theme={theme}
            setTheme={setTheme}
            onClose={closeDialog}
            onUser={onUser}
            onLogin={() => {
              if (!session.user) setDialog('auth');
            }}
          />
        )}
      </Suspense>
      {(dialog === 'rename' || dialog === 'delete') && (
        <Modal
          title={dialog === 'rename' ? 'Rename conversation' : 'Delete this conversation?'}
          onClose={closeDialog}
        >
          {dialog === 'rename' ? (
            <form
              className="form-stack"
              onSubmit={(e) => {
                e.preventDefault();
                void mutate();
              }}
            >
              <label>
                Title
                <input
                  data-autofocus
                  value={title}
                  maxLength={100}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </label>
              <button className="primary-button" disabled={mutationBusy || !title.trim()}>
                <Check size={17} />
                {mutationBusy ? 'Saving…' : 'Save title'}
              </button>
            </form>
          ) : (
            <>
              <p className="modal-description">
                “{target?.title}” and its messages will be permanently deleted from this account.
              </p>
              <div className="dialog-actions">
                <button className="secondary-button" onClick={closeDialog}>
                  Keep conversation
                </button>
                <button
                  className="danger-button"
                  disabled={mutationBusy}
                  onClick={() => void mutate()}
                >
                  {mutationBusy ? 'Deleting…' : 'Delete conversation'}
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
