import { Check, Star } from 'lucide-react';
import type { ModelInfo } from '../../shared/types';
import { tokenCount } from './catalog';
export default function ModelOption({
  model,
  disabled,
  selected,
  favorite,
  onSelect,
  onFavorite,
}: {
  model: ModelInfo;
  disabled: boolean;
  selected: boolean;
  favorite: boolean;
  onSelect: () => void;
  onFavorite: () => void;
}) {
  return (
    <li className={`model-browser-option ${selected ? 'is-selected' : ''}`}>
      <button
        type="button"
        className="model-browser-select"
        disabled={disabled || !model.configured}
        aria-pressed={selected}
        onClick={onSelect}
      >
        <span className="model-option-copy">
          <span className="model-option-heading">
            <strong>{model.label}</strong>
            {selected && <Check size={17} aria-hidden="true" />}
          </span>
          <small>
            {model.providerLabel || model.provider || 'Model'}
            {!model.configured && ' · Unavailable'}
          </small>
          <p>
            {!model.configured
              ? model.unavailableReason || 'Provider setup required'
              : model.description ||
                (model.vision ? 'Conversations with text and images' : 'Text conversations')}
          </p>
          <span className="model-option-capabilities">
            {model.vision && <span>Images</span>}
            {model.audio && <span>Audio</span>}
            {model.video && <span>Video</span>}
            {model.pdf && <span>PDF</span>}
            {model.tools && <span>Tools</span>}
            {model.webSearch && <span>Web search</span>}
            {!!model.contextWindow && <span>{tokenCount(model.contextWindow)} context</span>}
            {!!model.maxOutputTokens && <span>{tokenCount(model.maxOutputTokens)} output</span>}
          </span>
        </span>
      </button>
      <button
        type="button"
        className="model-favorite-button icon-button"
        aria-label={`${favorite ? 'Remove' : 'Add'} ${model.label} ${favorite ? 'from' : 'to'} favorites`}
        aria-pressed={favorite}
        onClick={onFavorite}
      >
        <Star size={17} fill={favorite ? 'currentColor' : 'none'} />
      </button>
    </li>
  );
}
