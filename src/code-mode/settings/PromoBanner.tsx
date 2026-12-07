import { useState } from 'react';
import { Bot, X } from 'lucide-react';
import { Button } from '../ui/index.ts';
import './promo.css';

/**
 * Dismissible promo banner shown at the top of Customize and the
 * Marketplace (screenshots 00_07_29+). The call-to-action is honestly
 * disabled in this preview; dismissing is local state.
 */
export default function PromoBanner() {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <div className="cm-promo" role="region" aria-label="Redchats Bot promotion">
      <span className="cm-promo-icon" aria-hidden="true">
        <Bot size={17} />
      </span>
      <span className="cm-promo-text">
        <span className="cm-promo-title">Meet Redchats Bot</span>
        <span className="cm-promo-sub">AI teammates you can give real work to</span>
      </span>
      <Button
        variant="outline"
        size="sm"
        className="cm-promo-cta"
        aria-disabled="true"
        title="Bot signup isn't available in this preview"
        onClick={(event) => event.preventDefault()}
      >
        Get Redchats Bot
      </Button>
      <button
        type="button"
        className="cm-promo-dismiss"
        aria-label="Dismiss promotion"
        onClick={() => setDismissed(true)}
      >
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
