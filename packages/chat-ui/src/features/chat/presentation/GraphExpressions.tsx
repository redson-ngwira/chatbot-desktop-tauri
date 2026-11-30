import { Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import type { PresentationCurve, WidgetState } from '../../../shared/lib/presentation';
import { curveColors } from './graphColors';
interface Props {
  curves: (PresentationCurve | null)[];
  baseCount: number;
  stored: WidgetState;
  expressions: string[];
  hidden: number[];
  editing: number | null;
  setEditing: (index: number | null) => void;
  source: string;
  setSource: (value: string) => void;
  adding: boolean;
  onAdd: () => Promise<void>;
  onPatch: (patch: Partial<WidgetState>) => void;
}
export default function GraphExpressions({
  curves,
  baseCount,
  stored,
  expressions,
  hidden,
  editing,
  setEditing,
  source,
  setSource,
  adding,
  onAdd,
  onPatch,
}: Props) {
  return (
    <div className="graph-expressions">
      <ul>
        {curves.map((curve, index) => (
          <li key={`${index}-${curve?.expression ?? expressions[index - baseCount]}`}>
            <span
              className="curve-dot"
              style={{ backgroundColor: curveColors[index % curveColors.length] }}
            />
            <button
              type="button"
              className="curve-expression curve-edit"
              disabled={adding}
              aria-label={`Edit equation ${index + 1}`}
              onClick={() => {
                setEditing(index);
                setSource(
                  curve?.expression ??
                    stored.overrides?.[String(index)] ??
                    expressions[index - baseCount] ??
                    '',
                );
              }}
            >
              <span>{curve?.label ?? 'Loading equation…'}</span>
              <code>y = {curve?.expression ?? expressions[index - baseCount]}</code>
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={`${hidden.includes(index) ? 'Show' : 'Hide'} curve ${index + 1}`}
              aria-pressed={!hidden.includes(index)}
              onClick={() =>
                onPatch({
                  hidden: hidden.includes(index)
                    ? hidden.filter((i) => i !== index)
                    : [...hidden, index],
                })
              }
            >
              {hidden.includes(index) ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
            {index >= baseCount && (
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove added equation ${index - baseCount + 1}`}
                disabled={adding}
                onClick={() => {
                  setEditing(null);
                  setSource('');
                  onPatch({
                    expressions: expressions.filter((_, i) => i !== index - baseCount),
                    hidden: hidden.filter((i) => i !== index).map((i) => (i > index ? i - 1 : i)),
                  });
                }}
              >
                <Trash2 size={15} />
              </button>
            )}
          </li>
        ))}
      </ul>
      <form
        className="graph-add"
        onSubmit={(event) => {
          event.preventDefault();
          void onAdd();
        }}
      >
        <label>
          {editing === null ? 'Add an equation' : `Edit equation ${editing + 1}`}
          <input
            value={source}
            disabled={adding}
            maxLength={240}
            placeholder="x^2 + 2*x - 1"
            onChange={(event) => setSource(event.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <button
          type="submit"
          className="icon-button"
          disabled={adding || !source.trim()}
          aria-label={editing === null ? 'Add equation' : 'Save equation'}
        >
          <Plus size={17} />
        </button>
      </form>
      {editing !== null && (
        <button
          type="button"
          className="graph-cancel-edit"
          disabled={adding}
          onClick={() => {
            setEditing(null);
            setSource('');
          }}
        >
          Cancel editing
        </button>
      )}
      {(expressions.length > 0 || Object.keys(stored.overrides ?? {}).length > 0) && (
        <button
          type="button"
          className="graph-cancel-edit"
          disabled={adding}
          onClick={() => {
            setEditing(null);
            setSource('');
            onPatch({ overrides: {}, expressions: [], hidden: [] });
          }}
        >
          Reset equations
        </button>
      )}
      <p className="graph-help">
        Use x, explicit multiplication (*), powers (^), and functions such as sin(x). Angles use
        radians.
      </p>
    </div>
  );
}
