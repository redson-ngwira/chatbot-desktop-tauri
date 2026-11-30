import { useEffect, useRef, useState } from 'react';
import HistoryControls from '../../history/HistoryControls';
import { subscribeHistory } from '../../history/events';
import { Download } from 'lucide-react';
import { accountAPI } from '../api';
import { fileSize } from '../../files/FileLibrary';
import { SettingsNotice, SettingsSection } from '../components/SettingsSection';
export default function DataPage({
  onArchived,
  busy: chatBusy = false,
}: {
  onArchived: () => void;
  busy?: boolean;
}) {
  const [stats, setStats] = useState<{
    conversations: number;
    messages: number;
    files: number;
    fileBytes: number;
    memories: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const controller = useRef<AbortController | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => subscribeHistory(() => setRevision((value) => value + 1)), []);
  useEffect(() => {
    const abort = new AbortController();
    setError('');
    accountAPI
      .stats(abort.signal)
      .then((value) => {
        if (!abort.signal.aborted) setStats(value);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message);
      });
    return () => {
      abort.abort();
      controller.current?.abort();
    };
  }, [revision]);
  async function download() {
    setBusy(true);
    setError('');
    setNotice('');
    const abort = new AbortController();
    controller.current = abort;
    try {
      const blob = await accountAPI.export(abort.signal);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'account-export.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice('Your export has been downloaded.');
    } catch (e) {
      if (!abort.signal.aborted) setError((e as Error).message);
    } finally {
      if (!abort.signal.aborted) setBusy(false);
    }
  }
  return (
    <>
      <SettingsSection title="Your data" description="A summary of what is stored in this account.">
        {stats ? (
          <dl className="account-stats">
            <div>
              <dt>Conversations</dt>
              <dd>{stats.conversations}</dd>
            </div>
            <div>
              <dt>Messages</dt>
              <dd>{stats.messages}</dd>
            </div>
            <div>
              <dt>Uploaded files</dt>
              <dd>{stats.files}</dd>
            </div>
            <div>
              <dt>File storage</dt>
              <dd>{fileSize(stats.fileBytes)} of 100 MB</dd>
            </div>
            <div>
              <dt>Saved memories</dt>
              <dd>{stats.memories}</dd>
            </div>
          </dl>
        ) : (
          !error && <p role="status">Loading your data…</p>
        )}
      </SettingsSection>
      <HistoryControls busy={chatBusy} onArchived={onArchived} />
      <SettingsSection
        title="Export your data"
        description="Download a JSON copy of your profile, preferences, conversations, response history, files and saved memories."
      >
        <p className="settings-description">
          Files are included as base64 data. Authentication tokens and passwords are never included.
        </p>
        <button className="secondary-button small" disabled={busy} onClick={() => void download()}>
          <Download size={16} />
          {busy ? 'Preparing export…' : 'Export account data'}
        </button>
        <SettingsNotice error={error} notice={notice} />
      </SettingsSection>
      <SettingsSection
        title="Privacy"
        description="Your conversations and uploads are private to your account on this server."
      >
        <p className="settings-description">
          Messages and relevant attachments are sent to the model and tools you use. Memory and
          custom instructions can add context to those requests. Provider retention and server
          backups are managed separately.
        </p>
      </SettingsSection>
    </>
  );
}
