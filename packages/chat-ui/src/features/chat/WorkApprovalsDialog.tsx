'use client';

import Modal from '../../shared/ui/Modal';
import { ActionList } from '../plugins/PluginActions';

export default function WorkApprovalsDialog({ conversationId, runId, onChange, onClose }: {
  conversationId: string;
  runId: string;
  onChange: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title="Review app actions" onClose={onClose} wide className="work-approvals-dialog">
      <ActionList key={runId} runId={runId} conversationId={conversationId} busy={false} onChange={onChange} />
    </Modal>
  );
}
