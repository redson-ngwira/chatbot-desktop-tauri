import { useState } from 'react';
import { ArrowUp, ChevronDown, Plus } from 'lucide-react';

export type ProjectStart = { prompt: string; work: boolean };

export default function ProjectComposer({
  name,
  disabled,
  onStart,
  onSources,
}: {
  name: string;
  disabled: boolean;
  onStart: (input: ProjectStart) => boolean;
  onSources: () => void;
}) {
  const [prompt, setPrompt] = useState('');
  const [work, setWork] = useState(false);
  return (
    <form
      className="project-composer"
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled && prompt.trim() && onStart({ prompt: prompt.trim(), work })) setPrompt('');
      }}
    >
      <textarea
        aria-label={`New conversation in ${name}`}
        placeholder={`New conversation in ${name}`}
        value={prompt}
        maxLength={8000}
        rows={1}
        disabled={disabled}
        onChange={(event) => setPrompt(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
      <div className="project-composer-actions">
        <button
          type="button"
          className="icon-button"
          title="Add project sources"
          aria-label="Add project sources"
          onClick={onSources}
          disabled={disabled}
        >
          <Plus size={17} />
        </button>
        <label className="project-composer-mode">
          <select
            aria-label="Conversation mode"
            disabled={disabled}
            value={work ? 'work' : 'chat'}
            onChange={(event) => setWork(event.target.value === 'work')}
          >
            <option value="chat">Chat</option>
            <option value="work">Work</option>
          </select>
          <ChevronDown size={13} aria-hidden />
        </label>
        <button
          type="submit"
          className="project-composer-send"
          aria-label={work ? 'Continue in Work' : 'Send'}
          title={work ? 'Continue in Work' : 'Send'}
          disabled={disabled || !prompt.trim()}
        >
          <ArrowUp size={17} />
        </button>
      </div>
    </form>
  );
}
