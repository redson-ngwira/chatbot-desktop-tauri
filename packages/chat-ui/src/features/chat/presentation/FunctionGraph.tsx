import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { api, post } from '../../../shared/lib/api';
import {
  curveSchema,
  type PresentationBlock,
  type PresentationCurve,
} from '../../../shared/lib/presentation';
import { evaluateMath } from '../../../shared/lib/presentation/math';
import { useInteraction } from './InteractionContext';
import GraphExpressions from './GraphExpressions';
const noHidden: number[] = [];
const GraphCanvas = lazy(() => import('./GraphCanvas'));
import { curveColors } from './graphColors';
export default function FunctionGraph({ block }: { block: PresentationBlock }) {
  const { state, update } = useInteraction(),
    id = block.id!,
    stored = state.blocks[id] ?? {},
    expressions = stored.expressions ?? [],
    hidden = stored.hidden ?? noHidden;
  const [extra, setExtra] = useState<Record<string, PresentationCurve>>({}),
    [editing, setEditing] = useState<number | null>(null),
    [source, setSource] = useState(''),
    [error, setError] = useState(''),
    [adding, setAdding] = useState(false),
    [probe, setProbe] = useState<number | null>(null),
    [visible, setVisible] = useState(false);
  const root = useRef<HTMLDivElement>(null),
    base = block.curves ?? [],
    expressionKey = JSON.stringify([expressions, stored.overrides ?? {}]);
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    if (!('IntersectionObserver' in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '400px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) return;
    const abort = new AbortController();
    let active = true;
    for (const expression of [...expressions, ...Object.values(stored.overrides ?? {})]) {
      if (extra[expression]) continue;
      void api<unknown>('/presentation/expressions', {
        ...post({ expression }),
        signal: abort.signal,
      })
        .then((raw) => {
          const curve = curveSchema.parse(raw);
          if (active) setExtra((current) => ({ ...current, [expression]: curve }));
        })
        .catch((e) => {
          if (active && e.name !== 'AbortError')
            setError(
              'A saved equation could not be loaded. Remove it or reopen the conversation to retry.',
            );
        });
    }
    return () => {
      active = false;
      abort.abort();
    };
    // Serialized expressions keep network requests independent of cursor and viewport changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expressionKey, visible]);
  const curves = useMemo(
    () => [
      ...base.map((curve, i) => {
        const override = stored.overrides?.[String(i)];
        return override ? (extra[override] ?? null) : curve;
      }),
      ...expressions.map((expression) => extra[expression] ?? null),
    ],
    [base, expressionKey, extra],
  );
  const save = (patch: Partial<typeof stored>) =>
    update(id, (previous) => ({ ...previous, ...patch }));
  async function add() {
    if (!source.trim() || adding) return;
    if (
      editing === null &&
      (expressions.length >= 4 ||
        Object.values(state.blocks).reduce(
          (sum, blockState) => sum + (blockState.expressions?.length ?? 0),
          0,
        ) >= 8)
    ) {
      setError(
        'This response has reached its added-equation limit. Remove one before adding another.',
      );
      return;
    }
    setAdding(true);
    setError('');
    try {
      const curve = curveSchema.parse(
        await api<unknown>('/presentation/expressions', post({ expression: source.trim() })),
      );
      setExtra((current) => ({ ...current, [curve.expression]: curve }));
      update(id, (previous) => {
        if (editing !== null && editing < base.length)
          return {
            ...previous,
            overrides: { ...previous.overrides, [String(editing)]: curve.expression },
          };
        if (editing !== null)
          return {
            ...previous,
            expressions: (previous.expressions ?? []).map((expression, i) =>
              i === editing - base.length ? curve.expression : expression,
            ),
          };
        return { ...previous, expressions: [...(previous.expressions ?? []), curve.expression] };
      });
      setEditing(null);
      setSource('');
    } catch (e) {
      setError((e as Error).message || 'The equation could not be added.');
    } finally {
      setAdding(false);
    }
  }
  return (
    <section className="visual-function" aria-label={block.title} ref={root}>
      <div className="graph-heading">
        <h3>{block.title}</h3>
        <button
          type="button"
          className="icon-button"
          aria-label="Expand graph"
          onClick={() => {
            if (!root.current?.requestFullscreen) {
              setError('Fullscreen is unavailable in this browser.');
              return;
            }
            void root.current
              .requestFullscreen()
              .catch(() => setError('Fullscreen is unavailable in this browser.'));
          }}
        >
          <Maximize2 size={16} />
        </button>
      </div>
      <div className="graph-layout">
        <GraphExpressions
          curves={curves}
          baseCount={base.length}
          stored={stored}
          expressions={expressions}
          hidden={hidden}
          editing={editing}
          setEditing={setEditing}
          source={source}
          setSource={setSource}
          adding={adding}
          onAdd={add}
          onPatch={save}
        />
        <div className="graph-plot">
          <Suspense
            fallback={
              <div className="graph-loading" role="status">
                Loading interactive graph…
              </div>
            }
          >
            {visible && (
              <GraphCanvas
                curves={curves}
                hidden={hidden}
                bounds={stored.bounds ?? block.bounds!}
                initialBounds={block.bounds!}
                onBounds={(bounds) => save({ bounds })}
                onProbe={setProbe}
              />
            )}
          </Suspense>
        </div>
      </div>
      {error && (
        <p className="field-help" role="status">
          {error}
        </p>
      )}
      <div className="graph-probe">
        <label>
          Inspect x
          <input
            type="number"
            step="any"
            value={probe ?? ''}
            placeholder="Move across the plot"
            onChange={(event) => {
              const value = event.target.valueAsNumber;
              setProbe(Number.isFinite(value) && Math.abs(value) <= 1e6 ? value : null);
            }}
          />
        </label>
        {probe !== null && (
          <ul>
            {curves.map((curve, i) => {
              if (!curve || hidden.includes(i)) return null;
              const value = evaluateMath(curve.tree, probe);
              return (
                <li key={i}>
                  <span
                    className="curve-dot"
                    style={{ backgroundColor: curveColors[i % curveColors.length] }}
                  />
                  {curve.label}:{' '}
                  <strong>
                    ({probe.toPrecision(5)},{' '}
                    {Number.isFinite(value) ? value.toPrecision(6) : 'undefined'})
                  </strong>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
