import { ChevronDown } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { catalogModels } from '../features/models/catalog';
import { modelLabel } from '../shared/lib/api';
import ModelBrowser from '../features/models/ModelBrowser';
import QuickModelMenu from '../features/models/QuickModelMenu';
import NavigationGlyph from '../shared/brand/NavigationGlyph';
import type { Session } from '../shared/types';
export default function ModelPicker({
  session,
  model,
  disabled,
  onChange,
  onRefresh,
}: {
  session: Session | null;
  model: string;
  disabled: boolean;
  onChange: (value: string) => void;
  onRefresh?: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const models = useMemo(() => catalogModels(session), [session]);
  const selected = models.find((entry) => entry.id === model);
  const label = selected?.label || modelLabel(model) || 'Choose a model';
  const unavailable = !!model && !selected?.configured;
  return (
    <>
      <QuickModelMenu
        models={models}
        current={model}
        userID={session?.user?.id}
        onSelect={onChange}
        onBrowse={() => setOpen(true)}
        trigger={
          <button
            type="button"
            ref={trigger}
            className="model-trigger model-browser-trigger"
            disabled={disabled || !session}
            aria-label={`Choose model: ${label}${unavailable ? ' (unavailable)' : ''}`}
          >
            <NavigationGlyph name="models" size={18} />
            <span className="model-trigger-name">{label}</span>
            {unavailable && <span className="model-unavailable-dot" aria-hidden="true" />}
            <ChevronDown size={14} />
          </button>
        }
      />
      {open && (
        <ModelBrowser
          models={models}
          model={model}
          userID={session?.user?.id}
          disabled={disabled}
          onChange={onChange}
          onClose={() => {
            setOpen(false);
            requestAnimationFrame(() => trigger.current?.focus());
          }}
          onRefresh={onRefresh}
        />
      )}
    </>
  );
}
