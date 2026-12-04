'use client';

import { useEffect, useState } from 'react';
import { api, post } from '../../shared/lib/api';
import Modal from '../../shared/ui/Modal';
import PluginActionArguments, { actionLabel } from '../plugins/PluginActionArguments';
import PluginResult from '../plugins/PluginResult';

type Approval = {
  id: string;
  pluginName: string;
  tool: string;
  status: string;
  result?: string;
  arguments: Record<string, unknown>;
};

export default function WorkApprovalsDialog({
  runId,
  onChange,
  onClose,
}: {
  runId: string;
  onChange: () => void;
  onClose: () => void;
}) {
  const [items, setItems] = useState<Approval[] | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api<Approval[]>(`/work/approvals?run=${encodeURIComponent(runId)}`, {
      signal: controller.signal,
    })
      .then((data) => {
        if (!controller.signal.aborted) {
          setItems(data);
          setError('');
        }
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => controller.abort();
  }, [runId, refresh]);

  async function decide(id: string, decision: 'approve' | 'reject') {
    if (busy) return;
    setBusy(id);
    setError('');
    try {
      const result = await api<Approval>(`/plugins/actions/${encodeURIComponent(id)}/decision`, {
        method: 'POST',
        ...post({ decision }),
      });
      setItems(
        (previous) =>
          previous?.map((item) => (item.id === id ? { ...item, ...result } : item)) ?? null,
      );
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record the decision.');
    } finally {
      setBusy('');
    }
  }

  return (
    <Modal title="Connector approvals" onClose={onClose} wide className="work-approvals-dialog">
      {error && (
        <p role="alert">
          {error}{' '}
          <button type="button" onClick={() => setRefresh((value) => value + 1)}>
            Refresh approvals
          </button>
        </p>
      )}
      {!items && !error && <p role="status">Loading approvals…</p>}
      {items?.length === 0 && <p>No actions need approval.</p>}
      {!!items?.length && (
        <ul className="work-approval-list">
          {items.map((item) => {
            return (
              <li key={item.id}>
                <strong>{item.pluginName}</strong>
                <span className="plugin-action-title">{actionLabel(item.tool)}</span>
                <PluginActionArguments action={item} />
                {item.status === 'pending' ? (
                  <div className="work-approval-actions">
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => void decide(item.id, 'approve')}
                    >
                      Allow once
                    </button>
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => void decide(item.id, 'reject')}
                    >
                      Decline
                    </button>
                  </div>
                ) : item.result && item.status === 'complete' ? (
                  <PluginResult result={item.result} />
                ) : item.result ? (
                  <p className="plugin-action-outcome" role="status">
                    {item.result}
                  </p>
                ) : (
                  <span className="work-muted">
                    {item.status === 'running'
                      ? 'Action in progress'
                      : `Decision recorded: ${item.status}`}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
