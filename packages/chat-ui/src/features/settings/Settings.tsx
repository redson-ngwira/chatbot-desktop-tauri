import { useEffect, useRef, useState, lazy, Suspense } from 'react';
import { ArrowLeft, Search, LoaderCircle } from 'lucide-react';
import type { SettingsProps } from './types';
import SettingsNavigation, { matchingPages, settingsPage, settingsPages } from './components/SettingsNavigation';
import type { SettingsPage } from './components/SettingsNavigation';
const GeneralPage = lazy(() => import('./pages/GeneralPage'));
const AppearancePage = lazy(() => import('./pages/AppearancePage'));
const PersonalizationPage = lazy(() => import('./pages/PersonalizationPage'));
const SecurityPage = lazy(() => import('./pages/SecurityPage'));
const DataPage = lazy(() => import('./pages/DataPage'));
const AccountPage = lazy(() => import('./pages/AccountPage'));
const ArchivedChatsPage = lazy(() => import('../history/ArchivedChatsPage'));
const FileLibrary = lazy(() => import('../files/FileLibrary'));
export type { Theme } from './types';
export default function Settings({
  onOpenLibrary,
  busy,
  onOpenConversation,
  initialPage,
  session,
  theme,
  setTheme,
  account,
  onClose,
  onUser,
  onLogin,
  onDeleted,
}: SettingsProps) {
  const [page, setPage] = useState<SettingsPage>(
    () => initialPage ?? settingsPage(new URLSearchParams(location.search).get('settings')),
  );
  const [query, setQuery] = useState('');
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    root.current?.querySelector<HTMLElement>('[data-settings-close]')?.focus();
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
      if (event.key === 'Tab') {
        const items = Array.from(
          root.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]',
          ) || [],
        ).filter((item) => item.getClientRects().length > 0);
        const first = items[0],
          last = items.at(-1);
        if (
          event.shiftKey &&
          (document.activeElement === first || !root.current?.contains(document.activeElement))
        ) {
          event.preventDefault();
          last?.focus();
        } else if (
          !event.shiftKey &&
          (document.activeElement === last || !root.current?.contains(document.activeElement))
        ) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', handler);
    return () => {
      document.removeEventListener('keydown', handler);
      const url = new URL(location.href);
      url.searchParams.delete('settings');
      history.replaceState(null, '', url);
      previous?.focus();
    };
  }, [onClose]);
  useEffect(() => {
    const url = new URL(location.href);
    url.searchParams.set('settings', page);
    history.replaceState(null, '', url);
    root.current?.querySelector('.settings-content')?.scrollTo(0, 0);
  }, [page]);
  function navigate(next: SettingsPage) {
    setPage(next);
    setQuery('');
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('.settings-page-header h2')?.focus());
  }
  const signedIn = !!session.user;
  const privatePage = !['general', 'appearance'].includes(page);
  return (
    <div
      ref={root}
      className="settings-workspace"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
    >
      <aside className="settings-sidebar">
        <button data-settings-close className="settings-back" onClick={onClose}>
          <ArrowLeft size={18} />
          Back to chat
        </button>
        <h1>Settings</h1>
        <label className="settings-search">
          <Search size={16} />
          <input
            type="search"
            aria-label="Search settings"
            placeholder="Search settings"
            onKeyDown={event => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === 'Escape' && query) {
                event.stopPropagation();
                event.preventDefault();
                setQuery('');
              }
              if (event.key === 'Enter') {
                const first = matchingPages(query)[0];
                if (first) navigate(first.id);
              }
            }}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <SettingsNavigation page={page} onPage={navigate} query={query} signedIn={signedIn} />
      </aside>
      <div className="settings-content">
        <header className="settings-page-header">
          <h2 tabIndex={-1}>{settingsPages.find((item) => item.id === page)?.label}</h2>
        </header>
        <div className="settings-page-body" key={page}>
          <Suspense
            fallback={
              <p className="settings-loading" role="status">
                Loading settings…
              </p>
            }
          >
            {signedIn && account.loading ? (
              <p className="settings-loading" role="status">
                <LoaderCircle size={18} className="spin" />
                Loading your preferences…
              </p>
            ) : signedIn && account.error ? (
              <div role="alert" className="settings-load-error">
                <p>{account.error}</p>
                <button className="secondary-button" onClick={account.reload}>
                  Try again
                </button>
              </div>
            ) : !signedIn && privatePage ? (
              <div className="settings-signin">
                <h3>Make this space yours</h3>
                <p>
                  Sign in to manage your{' '}
                  {settingsPages.find((item) => item.id === page)?.label.toLowerCase()}.
                </p>
                <button className="primary-button" onClick={onLogin}>
                  Sign in
                </button>
              </div>
            ) : (
              <>
                {page === 'general' && (
                  <GeneralPage session={session} account={account} onLogin={onLogin} />
                )}
                {page === 'appearance' && (
                  <AppearancePage
                    account={account}
                    theme={theme}
                    setTheme={setTheme}
                    signedIn={signedIn}
                  />
                )}
                {page === 'personalization' && session.user && (
                  <PersonalizationPage user={session.user} onUser={onUser} />
                )}
                {page === 'files' && (
                  <div className="settings-files">
                    <FileLibrary onOpenLibrary={onOpenLibrary} />
                  </div>
                )}
                {page === 'security' && <SecurityPage />}
                {page === 'data' && <DataPage busy={busy} onArchived={() => setPage('archived')} />}
                {page === 'archived' && (
                  <ArchivedChatsPage busy={busy} onOpen={onOpenConversation} />
                )}
                {page === 'account' && session.user && (
                  <AccountPage user={session.user} onUser={onUser} onDeleted={onDeleted} />
                )}
              </>
            )}
          </Suspense>
        </div>
      </div>
    </div>
  );
}
