import type { ReactNode } from 'react';
import BrandMark from '../../shared/brand/BrandMark';

export default function Welcome({
  children,
  name,
  onPrompt,
  onImage,
  onSearch,
  workMode = false,
}: {
  children: ReactNode;
  name?: string;
  onPrompt: (text: string) => void;
  onImage?: () => void;
  onSearch?: () => void;
  workMode?: boolean;
}) {
  const firstName = name?.trim().split(/\s+/)[0];
  return (
    <section
      className={workMode ? 'welcome work-welcome' : 'welcome'}
      aria-labelledby="welcome-heading"
    >
      <div className="welcome-brand" aria-hidden="true">
        <BrandMark size={44} decorative />
      </div>
      <h1 id="welcome-heading">
        {workMode
          ? 'What would you like to get done?'
          : firstName
            ? `What’s on your mind, ${firstName}?`
            : 'Talk it through.'}
      </h1>
      <div className="welcome-composer">{children}</div>
      {!workMode && (
        <div className="starters" aria-label="Suggested prompts">
          {onImage && (
            <button className="starter" onClick={onImage}>
              <span>Create an image</span>
            </button>
          )}
          <button className="starter" onClick={() => onPrompt('Help me write or edit something.')}>
            <span>Write or edit</span>
          </button>
          {onSearch && (
            <button className="starter" onClick={onSearch}>
              <span>Search the web</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
