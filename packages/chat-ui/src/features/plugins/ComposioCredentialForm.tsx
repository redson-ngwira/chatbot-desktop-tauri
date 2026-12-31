import { useEffect, useState } from 'react';
import { pluginAPI } from './api';
import type { CredentialField } from './types';

export default function ComposioCredentialForm({
  pluginId,
  working,
  connect,
}: {
  pluginId: string;
  working: boolean;
  connect: (values: Record<string, string>) => void;
}) {
  const [fields, setFields] = useState<CredentialField[]>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void pluginAPI
      .credentialFields(pluginId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setFields(result);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [pluginId, attempt]);

  if (error)
    return (
      <div>
        <p className="form-error" role="alert">
          {error}
        </p>
        <button
          type="button"
          className="secondary-button"
          onClick={() => {
            setError('');
            setAttempt((current) => current + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  if (!fields) return <p role="status">Loading credential fields…</p>;
  if (!fields.length) return <p role="status">Credential setup is unavailable for this plugin.</p>;

  return (
    <form
      className="form-stack"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const values = Object.fromEntries(
          fields.map(({ name }) => [name, String(data.get(name) ?? '')]),
        );
        form.reset();
        connect(values);
      }}
    >
      {fields.map((field) => (
        <label key={field.name}>
          {field.displayName || field.name.replace(/_/g, ' ')}
          <input
            name={field.name}
            type="password"
            autoComplete="off"
            required={field.required}
            maxLength={4096}
            disabled={working}
          />
        </label>
      ))}
      <p className="plugin-help">
        Composio stores these service credentials for your connected account.
      </p>
      <button type="submit" className="primary-button" disabled={working}>
        {working ? 'Connecting…' : 'Connect account'}
      </button>
    </form>
  );
}
