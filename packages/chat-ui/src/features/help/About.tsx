import Mark from '../../shared/ui/Mark';
import type { Session } from '../../shared/types';
export default function About({ session }: { session: Session }) {
  const models =
    session.modelCatalog ??
    session.models.map((id) => ({ id, label: id, configured: session.configured, provider: '' }));
  return (
    <div className="help-about">
      <Mark />
      <h3>Redchats</h3>
      <p>Talk it through. Your AI assistant for conversations, files and everyday work.</p>
      <dl>
        <div>
          <dt>Workspace</dt>
          <dd>{session.user ? 'Personal account' : 'Signed out'}</dd>
        </div>
        <div>
          <dt>Model access</dt>
          <dd>{session.configured ? 'Configured' : 'Provider setup needed'}</dd>
        </div>
      </dl>
      <h4>Models on this server</h4>
      <ul>
        {models.map((model) => (
          <li key={model.id}>
            <span>
              {model.label}
              <small>{model.provider}</small>
            </span>
            <span>{model.configured ? 'Configured' : 'Setup needed'}</span>
          </li>
        ))}
      </ul>
      <p>
        Model availability and tools depend on this server’s configuration. A configured connection
        does not guarantee provider availability.
      </p>
    </div>
  );
}
