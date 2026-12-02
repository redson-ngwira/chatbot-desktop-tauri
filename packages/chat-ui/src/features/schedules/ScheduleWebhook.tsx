'use client';

import { Copy } from 'lucide-react';
import { useState } from 'react';
import { isNativeClient } from '../../shared/lib/client';
import { triggerPath } from './schedule';

export default function ScheduleWebhook({ token, origin }: { token: string; origin?: string }) {
  const [feedback, setFeedback] = useState('');
  const base = origin || (isNativeClient() ? '' : location.origin);
  const url = base ? base.replace(/\/$/, '') + triggerPath(token) : '';

  async function copyURL() {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback('URL copied.');
    } catch {
      setFeedback('Select and copy the URL from the field.');
    }
  }

  return (
    <section className="scheduled-webhook">
      <label className="work-field">
        <span>Webhook URL</span>
        <input value={url} readOnly onFocus={(event) => event.target.select()} autoComplete="off" />
      </label>
      <div className="work-run-actions">
        <button
          type="button"
          className="work-text-action"
          disabled={!url}
          onClick={() => void copyURL()}
        >
          <Copy size={15} aria-hidden /> Copy URL
        </button>
        <span role="status">{feedback}</span>
      </div>
      <p className="work-muted">
        {url
          ? 'Send an HTTP POST with a JSON payload. Keep this URL private.'
          : 'Open this task on the website to copy its webhook URL.'}
      </p>
    </section>
  );
}
