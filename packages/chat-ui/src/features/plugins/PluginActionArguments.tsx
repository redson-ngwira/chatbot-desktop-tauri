import type { PluginAction } from './types';
export default function PluginActionArguments({ action }: { action: PluginAction }) {
  const args = action.arguments;
  if (
    action.tool === 'send_message' &&
    typeof args.to === 'string' &&
    typeof args.subject === 'string' &&
    typeof args.body === 'string'
  )
    return (
      <div className="plugin-email-preview">
        <dl>
          <div>
            <dt>To</dt>
            <dd>{args.to}</dd>
          </div>
          <div>
            <dt>Subject</dt>
            <dd>{args.subject || '(No subject)'}</dd>
          </div>
        </dl>
        <pre>{args.body}</pre>
      </div>
    );
  return (
    <details open={action.status === 'pending'}>
      <summary>Review what will be sent to the service</summary>
      <pre>{JSON.stringify(args, null, 2)}</pre>
    </details>
  );
}
