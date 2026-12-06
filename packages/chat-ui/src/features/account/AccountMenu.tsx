import { useEffect } from 'react';
import {
  Archive,
  ArrowLeft,
  BookOpen,
  SlidersHorizontal,
  Check,
  ChevronRight,
  CircleHelp,
  FileQuestion,
  Info,
  Keyboard,
  LogOut,
  Settings2,
  ShieldCheck,
  UserRound,
  Database,
} from 'lucide-react';
import type { User } from '../../shared/types';
import type { AccountDestination } from './types';
import { useAccountMenu } from './useAccountMenu';
import './account.css';

interface Props {
  user: User;
  busy: boolean;
  hidden: boolean;
  onNavigate: (destination: AccountDestination) => void;
  onLogout: () => Promise<void>;
  onSkills?: () => void;
}
export default function AccountMenu({ user, busy, hidden, onNavigate, onLogout, onSkills }: Props) {
  const menu = useAccountMenu();
  useEffect(() => {
    if (hidden) menu.close();
  }, [hidden, menu.close]);
  function navigate(destination: AccountDestination) {
    menu.close(true);
    onNavigate(destination);
  }
  return (
    <div className="account-menu-container" ref={menu.container}>
      <button
        ref={menu.trigger}
        className="account-profile account-menu-trigger"
        aria-label={`Account menu for ${user.name}`}
        aria-haspopup="menu"
        aria-expanded={menu.open}
        aria-controls={menu.open ? 'account-popup' : undefined}
        onClick={() => (menu.open ? menu.close(true) : menu.show())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            menu.show();
          }
        }}
      >
        <span className="avatar">
          {user.name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => Array.from(part)[0])
            .join('')
            .toUpperCase()}
        </span>
        <span>
          <strong>{user.name}</strong>
          <small>Personal account</small>
        </span>
        <ChevronRight size={15} aria-hidden="true" />
      </button>
      {menu.open && (
        <div
          id="account-popup"
          ref={menu.panel}
          role="menu"
          aria-label={
            menu.page === 'main'
              ? 'Account menu'
              : menu.page === 'account'
                ? 'Your account'
                : 'Help menu'
          }
          className="account-popup"
          onKeyDown={menu.onKeyDown}
        >
          {menu.page === 'main' ? (
            <>
              <button
                role="menuitem"
                tabIndex={-1}
                data-menu-item="account"
                data-submenu="account"
                aria-haspopup="menu"
                aria-expanded="false"
                className="account-popup-identity"
                onClick={() => menu.enter('account')}
              >
                <span className="avatar">{Array.from(user.name.trim())[0]?.toUpperCase()}</span>
                <span>
                  <strong>{user.name}</strong>
                  <small>{user.email}</small>
                </span>
                <ChevronRight size={15} />
              </button>
              <div role="separator" />
              <button role="menuitem" tabIndex={-1} onClick={() => navigate('personalization')}>
                <SlidersHorizontal size={17} />
                Personalization
              </button>
              {onSkills && (
                <button
                  role="menuitem"
                  tabIndex={-1}
                  onClick={() => {
                    menu.close(true);
                    onSkills();
                  }}
                >
                  <BookOpen size={17} />
                  Skills
                </button>
              )}
              <button role="menuitem" tabIndex={-1} onClick={() => navigate('profile')}>
                <UserRound size={17} />
                Profile
              </button>
              <button role="menuitem" tabIndex={-1} onClick={() => navigate('general')}>
                <Settings2 size={17} />
                Settings
              </button>
              <div role="separator" />
              <button
                role="menuitem"
                tabIndex={-1}
                data-menu-item="help"
                data-submenu="help"
                aria-haspopup="menu"
                aria-expanded="false"
                onClick={() => menu.enter('help')}
              >
                <CircleHelp size={17} />
                Help
                <ChevronRight className="account-menu-chevron" size={15} />
              </button>
              <button
                role="menuitem"
                tabIndex={-1}
                disabled={busy}
                onClick={() => {
                  menu.close(true);
                  void onLogout();
                }}
              >
                <LogOut size={17} />
                Log out
              </button>
              {busy && (
                <p className="account-menu-note">Stop the active response before logging out.</p>
              )}
            </>
          ) : (
            <>
              <button
                role="menuitem"
                tabIndex={-1}
                className="account-popup-back"
                onClick={menu.back}
              >
                <ArrowLeft size={16} />
                Back
              </button>
              <div role="separator" />
              {menu.page === 'account' ? (
                <>
                  <div className="account-popup-current">
                    <Check size={16} />
                    <span>
                      <strong>{user.name}</strong>
                      <small>{user.email}</small>
                      <small>Current account</small>
                    </span>
                  </div>
                  <button role="menuitem" tabIndex={-1} onClick={() => navigate('account')}>
                    <UserRound size={17} />
                    Manage account
                  </button>
                  <button role="menuitem" tabIndex={-1} onClick={() => navigate('security')}>
                    <ShieldCheck size={17} />
                    Security & devices
                  </button>
                  <button role="menuitem" tabIndex={-1} onClick={() => navigate('archived')}>
                    <Archive size={17} />
                    Archived chats
                  </button>
                  <button role="menuitem" tabIndex={-1} onClick={() => navigate('data')}>
                    <Database size={17} />
                    Data controls
                  </button>
                </>
              ) : (
                <>
                  <button role="menuitem" tabIndex={-1} onClick={() => navigate('help')}>
                    <BookOpen size={17} />
                    Documentation
                  </button>
                  <button role="menuitem" tabIndex={-1} onClick={() => navigate('shortcuts')}>
                    <Keyboard size={17} />
                    Keyboard shortcuts
                  </button>
                  <button role="menuitem" tabIndex={-1} onClick={() => navigate('report')}>
                    <FileQuestion size={17} />
                    Report a problem
                  </button>
                  <button role="menuitem" tabIndex={-1} onClick={() => navigate('about')}>
                    <Info size={17} />
                    About Redchats
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
