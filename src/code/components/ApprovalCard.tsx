import { useState } from 'react';
import { CornerDownLeft } from 'lucide-react';
import type { ApprovalChoice, ApprovalRequest } from '../types';

interface Props {
  request: ApprovalRequest;
  onSubmit: (choice: ApprovalChoice, reason: string) => void;
}

const CHOICES: ApprovalChoice[] = ['yes', 'always', 'no', 'skip'];

export default function ApprovalCard({ request, onSubmit }: Props) {
  const [selected, setSelected] = useState(0);
  const [reason, setReason] = useState('');

  const choices: ApprovalChoice[] = request.call.name === 'create_directory' ? ['yes', 'no', 'skip'] : CHOICES;
  function submit() {
    const choice = choices[selected];
    onSubmit(choice, choice === 'no' ? reason : '');
  }

  return (
    <div className="approval-card" role="group" aria-label="Approval required">
      <p className="approval-title">{request.prompt}</p>
      <p className="approval-detail">{request.detail}</p>
      {request.command
        ? <pre className="approval-command approval-command-args">{request.command}</pre>
        : <code className="approval-command">{request.call.name}</code>}
      <div className="approval-options">
        {request.options.map((option, index) => (
          <label key={option} className={selected === index ? 'is-selected' : ''}>
            <input
              type="radio"
              name={`approval-${request.call.id}`}
              checked={selected === index}
              onChange={() => setSelected(index)}
            />
            <span>
              {index + 1}. {option}
            </span>
          </label>
        ))}
      </div>
      {choices[selected] === 'no' && (
        <textarea
          aria-label="Reason for rejection"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Tell the agent what to change"
        />
      )}
      <div className="approval-actions">
        <button onClick={() => onSubmit('skip', '')}>Skip</button>
        <button className="approval-submit" onClick={submit}>
          Submit <CornerDownLeft size={13} />
        </button>
      </div>
    </div>
  );
}
