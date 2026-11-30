import { X } from 'lucide-react';

const messages = {
  connected:
    'Account connected. You can now use this app in chat. Manage its tool permissions below.',
  denied: 'Account access was declined. You can connect again when you’re ready.',
  expired: 'The sign-in request expired. Start the connection again.',
  'verifier-required':
    'Composio account verification needs administrator setup. Ask the administrator to set the Redchats OAuth callback verifier in Composio, then reconnect.',
  failed: 'Account connection failed. Try connecting again.',
};

export type PluginOAuthResult = { status: keyof typeof messages; pluginId: string };

export function readPluginOAuthResult(): PluginOAuthResult | null {
  const params = new URLSearchParams(location.search);
  const status = params.get('connection');
  if (!status || !Object.hasOwn(messages, status)) return null;
  return { status: status as keyof typeof messages, pluginId: params.get('plugin') ?? '' };
}

export default function PluginOAuthNotice({
  result,
  onDismiss,
}: {
  result: PluginOAuthResult;
  onDismiss: () => void;
}) {
  return (
    <div className="plugin-connection-notice">
      <p role="status">{messages[result.status]}</p>
      <button
        type="button"
        className="icon-button"
        aria-label="Dismiss connection update"
        onClick={onDismiss}
      >
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}
