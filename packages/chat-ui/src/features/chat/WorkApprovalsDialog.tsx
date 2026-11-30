'use client';

import { useEffect, useState } from 'react';
import { api, post } from '../../shared/lib/api';
import Modal from '../../shared/ui/Modal';

type Approval = {
  id: string;
  pluginName: string;
  tool: string;
  status: string;
  arguments: Record<string, unknown>;
};

export default function WorkApprovalsDialog({
  runId,
  onClose,
}: {
  runId: string;
  onClose: () => void;
}) {
  const [items, setItems] = useState<Approval[] | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    api<Approval[]>(`/work/approvals?run=${encodeURIComponent(runId)}`, {
      signal: controller.signal,
    })
      .then((data) => {
        if (!controller.signal.aborted) setItems(data);
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => controller.abort();
  }, [runId]);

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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record the decision.');
    } finally {
      setBusy('');
    }
  }

  return (
    <Modal title="Connector approvals" onClose={onClose} wide className="work-approvals-dialog">
      {error && <p role="alert">{error}</p>}
      {!items && !error && <p role="status">Loading approvals…</p>}
      {items?.length === 0 && <p>No actions need approval.</p>}
      {!!items?.length && (
        <ul className="work-approval-list">
          {items.map((item) => {
            const settled = item.status !== 'pending' && item.status !== 'running';
            return (
              <li key={item.id}>
                <strong>{item.pluginName}</strong>
                <span>{item.tool.replaceAll('_', ' ')}</span>
                <pre>{JSON.stringify(item.arguments, null, 2)}</pre>
                {settled ? (
                  <span className="work-muted">Decision recorded: {item.status}</span>
                ) : (
                  <div className="work-approval-actions">
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => void decide(item.id, 'approve')}
                    >
                      Approve once
                    </button>
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => void decide(item.id, 'reject')}
                    >
                      Reject
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
