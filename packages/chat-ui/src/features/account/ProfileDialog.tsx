import { useEffect, useState } from 'react';
import { LockKeyhole, Pencil, LoaderCircle } from 'lucide-react';
import Modal from '../../shared/ui/Modal';
import type { User } from '../../shared/types';
import { profileAPI } from './api';
import type { ProfileOverview } from './types';
import ActivityCalendar from './ActivityCalendar';
import './account.css';
export default function ProfileDialog({
  user,
  onUser,
  onClose,
  onAccount,
}: {
  user: User;
  onUser: (user: User) => void;
  onClose: () => void;
  onAccount: () => void;
}) {
  const [overview, setOverview] = useState<ProfileOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    profileAPI
      .overview(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setOverview(value);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setLoadError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [user.id, attempt]);
  async function saveName() {
    if (saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      onUser(await profileAPI.saveName(name));
      setEditing(false);
      setNotice('Your profile has been updated.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal title="Your profile" onClose={onClose} wide>
      <div className="profile-overview">
        <div className="profile-privacy">
          <LockKeyhole size={13} />
          Private · Only you can see this profile
        </div>
        <div className="profile-avatar">
          {user.name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => Array.from(part)[0])
            .join('')
            .toUpperCase()}
        </div>
        <h3 className="profile-name">{user.name}</h3>
        <p className="profile-email">{user.email}</p>
        {editing ? (
          <form
            className="form-stack"
            onSubmit={(event) => {
              event.preventDefault();
              void saveName();
            }}
          >
            <label>
              Display name
              <input
                data-autofocus
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={60}
                required
                disabled={saving}
              />
            </label>
            <div className="dialog-actions">
              <button
                type="button"
                className="secondary-button"
                disabled={saving}
                onClick={() => {
                  setEditing(false);
                  setError('');
                }}
              >
                Cancel
              </button>
              <button className="primary-button" disabled={saving || !name.trim()}>
                {saving ? 'Saving…' : 'Save name'}
              </button>
            </div>
          </form>
        ) : (
          <button
            className="secondary-button profile-edit"
            onClick={() => {
              setName(user.name);
              setNotice('');
              setEditing(true);
            }}
          >
            <Pencil size={14} />
            Edit profile
          </button>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="settings-success">
            {notice}
          </p>
        )}
        {loading ? (
          <p className="profile-loading" role="status">
            <LoaderCircle size={18} className="spin" />
            Loading your activity…
          </p>
        ) : loadError ? (
          <div role="alert" className="profile-load-error">
            <p>{loadError}</p>
            <button className="secondary-button" onClick={() => setAttempt((value) => value + 1)}>
              Try again
            </button>
          </div>
        ) : (
          overview && (
            <>
              <p className="profile-member">
                Member since{' '}
                {new Date(overview.createdAt * 1000).toLocaleDateString(undefined, {
                  month: 'long',
                  year: 'numeric',
                })}
              </p>
              <dl className="profile-statistics">
                {[
                  ['Conversations', overview.conversations],
                  ['Messages', overview.messages],
                  ['Files', overview.files],
                  ['Memories', overview.memories],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{Number(value).toLocaleString()}</dd>
                  </div>
                ))}
              </dl>
              <ActivityCalendar activity={overview.activity} />
              <dl className="profile-streaks">
                <div>
                  <dt>Active days this year</dt>
                  <dd>{overview.activeDays}</dd>
                </div>
                <div>
                  <dt>Current streak</dt>
                  <dd>{overview.currentStreak} days</dd>
                </div>
                <div>
                  <dt>Longest streak this year</dt>
                  <dd>{overview.longestStreak} days</dd>
                </div>
              </dl>
            </>
          )
        )}
        <button className="profile-manage" onClick={onAccount}>
          Manage account details and privacy
        </button>
      </div>
    </Modal>
  );
}
