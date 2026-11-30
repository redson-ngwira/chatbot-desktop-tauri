import { LoaderCircle } from 'lucide-react';
import BrandMark from '../shared/brand/BrandMark';
import './workspace-startup.css';

export default function WorkspaceStartup({ error, retry }: { error: string; retry: () => void }) {
  return (
    <main className="workspace-startup">
      <div className="workspace-startup-brand">
        <BrandMark size={26} decorative />
        Redchats
      </div>
      <section className="workspace-startup-status">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button className="secondary-button" onClick={retry}>
              Try again
            </button>
          </>
        ) : (
          <p role="status">
            <LoaderCircle className="spin" size={16} aria-hidden="true" />
            Opening your workspace…
          </p>
        )}
      </section>
    </main>
  );
}
