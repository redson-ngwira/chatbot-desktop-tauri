import { lazy, Suspense, useState } from 'react';
import Modal from '../../shared/ui/Modal';
import type { Session } from '../../shared/types';
import type { AccountDestination } from '../account/types';
import type { HelpPage } from './types';
import HelpCenter from './HelpCenter';
import KeyboardShortcuts from './KeyboardShortcuts';
import About from './About';
import './help.css';
const ReportProblem = lazy(() => import('./ReportProblem'));
const ReportHistory = lazy(() => import('./ReportHistory'));
const pages: { id: HelpPage; label: string }[] = [
  { id: 'help', label: 'Documentation' },
  { id: 'shortcuts', label: 'Shortcuts' },
  { id: 'report', label: 'Report a problem' },
  { id: 'about', label: 'About' },
];
export default function HelpDialog({
  initialPage,
  session,
  sendWithEnter,
  onNavigate,
  onClose,
}: {
  initialPage: HelpPage;
  session: Session;
  sendWithEnter: boolean;
  onNavigate: (destination: AccountDestination) => void;
  onClose: () => void;
}) {
  const [page, setPage] = useState(initialPage);
  const [reportVersion, setReportVersion] = useState(0);
  return (
    <Modal title={pages.find((item) => item.id === page)?.label ?? 'Help'} onClose={onClose} wide>
      <div className="help-workspace">
        <nav className="help-navigation" aria-label="Help pages">
          {pages.map((item) => (
            <button
              key={item.id}
              aria-current={page === item.id ? 'page' : undefined}
              onClick={() => setPage(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
        {page === 'help' && (
          <HelpCenter onNavigate={onNavigate} onReport={() => setPage('report')} />
        )}
        {page === 'shortcuts' && <KeyboardShortcuts sendWithEnter={sendWithEnter} />}
        {page === 'about' && <About session={session} />}
        {page === 'report' && (
          <Suspense fallback={<p role="status">Loading reports…</p>}>
            {session.user ? (
              <>
                <ReportProblem onSaved={() => setReportVersion((value) => value + 1)} />
                <ReportHistory refresh={reportVersion} />
              </>
            ) : (
              <p>Sign in to save a problem report.</p>
            )}
          </Suspense>
        )}
      </div>
    </Modal>
  );
}
