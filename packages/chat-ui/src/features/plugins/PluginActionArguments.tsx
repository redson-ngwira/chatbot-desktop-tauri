import type { PluginAction } from './types';

export function actionLabel(tool: string) {
  const name = tool
    .replace(/^[A-Z0-9]+_(?=[A-Z])/, '')
    .replaceAll('_', ' ')
    .trim();
  return name ? name[0].toUpperCase() + name.slice(1).toLowerCase() : 'App action';
}

function fieldLabel(value: string) {
  const name = value.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ');
  return name[0]?.toUpperCase() + name.slice(1);
}

export default function PluginActionArguments({
  action,
}: {
  action: Pick<PluginAction, 'arguments'>;
}) {
  const fields = Object.entries(action.arguments);
  if (!fields.length) return null;
  return (
    <div className="plugin-action-fields">
      <dl>
        {fields.map(([key, value]) => (
          <div key={key}>
            <dt>{fieldLabel(key)}</dt>
            <dd>
              {value === null ? (
                'Empty'
              ) : typeof value === 'string' ? (
                value || 'Empty'
              ) : typeof value === 'boolean' ? (
                value ? (
                  'Yes'
                ) : (
                  'No'
                )
              ) : typeof value === 'number' ? (
                value
              ) : Array.isArray(value) && value.every((item) => typeof item === 'string') ? (
                value.join(', ') || 'Empty list'
              ) : (
                <details>
                  <summary>View value</summary>
                  <pre>{JSON.stringify(value, null, 2)}</pre>
                </details>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
